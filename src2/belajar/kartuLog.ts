// LOG KARTU TELEGRAM (3 Okt 2026) — tabel kartu_log (migrasi 167).
//
// Peninjau Astra: "satu tempat utama per kejadian" (Top Tier untuk beli wallet berkualitas, Conviction hanya perubahan bermakna) dan
// "jual sebagian ≠ keluar". Untuk bisa memeriksa itu, setiap kartu topik yang DICOBA dikirim (dicatat saat event dipancarkan, sebelum
// Telegram menjawab; kirim yang gagal / chat belum dipasang tetap tercatat) dicatat SATU baris: jenis, topik,
// chain, CA, simbol, judul, ringkas, aksi, pemicu, MC, tautan sumber, teks (≤ 2000 huruf, tanpa HTML).
//
// Dipanggil dari SATU titik kirim: events.notifyPipa (semua kartu topik grup pipa) dan events.notifySinyal (penerima sinyal).
// Pemanggil kartu TIDAK diubah: jenis/aksi/CA/chain diturunkan dari topik + teks kartu bila pemanggil tidak memberi `meta`.
// Gagal tulis log TIDAK menggagalkan kirim (try/catch di events.ts dan di sini). Pangkas > 14 hari paling sering 1×/jam (berindeks pada).
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { logger } from "../util/logger.js";

import { siarkan } from "../util/siaran.js";
export type AksiKartu = "beli" | "tambah" | "jual_sebagian" | "keluar" | "ambigu" | "info";
export const AKSI_KARTU: AksiKartu[] = ["beli", "tambah", "jual_sebagian", "keluar", "ambigu", "info"];

/** Keterangan opsional dari pemanggil — mengalahkan hasil urai teks. */
export interface MetaKartu {
  jenis?: string; aksi?: AksiKartu; chain?: string | null; ca?: string | null; simbol?: string | null; mc?: number | null; pemicu?: string | null; sumberUrl?: string | null;
  /** 3 Okt 2026: bagian lanjutan satu kartu yang dipecah (pecahTeksTelegram) — tidak dicatat lagi (satu baris per kartu) */
  tanpaLog?: boolean;
}
export interface BarisKartu {
  pada: number; jenis: string; topik: string | null; chain: string | null; ca: string | null; simbol: string | null; judul: string | null; ringkas: string | null;
  aksi: AksiKartu; pemicu: string | null; mc: number | null; sumber_url: string | null; teks: string;
}

export const RETENSI_KARTU_MS = 14 * 86_400_000;
export const JEDA_PANGKAS_MS = 3_600_000;
export const TEKS_MAKS = 2000;

const CHAIN_DARI_GMGN: Record<string, string> = { sol: "solana", solana: "solana", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" };
const RE_EVM = /\b0x[0-9a-fA-F]{40}\b/;
// base58 32–44 huruf, tidak menempel pada huruf base58 lain (hash tx Solana 87–88 huruf tidak ikut)
const RE_SOL = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/;

/** CA dinormalkan: EVM huruf kecil, Solana apa adanya. */
export const normCa = (ca: string): string => (/^0x[0-9a-fA-F]{40}$/i.test(ca) ? ca.toLowerCase() : ca);

/** Buang tag HTML & entitas dasar (kartu pipa berformat HTML). */
export function tanpaHtml(teks: string): string {
  return teks.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&");
}

/** Angka MC dari teks kartu: "MC 76k", "MC $1.20M", "MC kini $1,2 jt", "MC $45K", "MC $1.5 rb". null bila tidak ada. */
export function mcDariTeks(teks: string): number | null {
  const m = teks.match(/\bMC(?:\s+kini)?\s*:?\s*\$?\s*([0-9][0-9.,]*)\s*(k|K|M|jt|rb|B)?\b/);
  if (!m) return null;
  const angka = m[1]!, akhiran = m[2] ?? "";
  let n: number;
  if (akhiran) n = Number(angka.includes(".") ? angka.replace(/,/g, "") : angka.replace(",", "."));
  else n = Number(angka.replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", "."));
  if (!Number.isFinite(n)) return null;
  const kali = { k: 1e3, K: 1e3, rb: 1e3, M: 1e6, jt: 1e6, B: 1e9 }[akhiran] ?? 1;
  return n * kali;
}

/** Jenis kartu dari awalan teks (judul), jatuh ke nama topik. */
export function jenisDari(topik: string, judul: string): string {
  const j = judul.toUpperCase();
  // 5 Okt 2026 (boss: "conviction dan konfluensi kok ga ada"): 🧲 KONFLUENSI dulu jatuh ke jenis topik "sinyal", 🔁 PEMIMPIN NARASI
  // BANGKIT ke "conviction_lain" (tampil sebagai Conviction padahal bukan), 👑 ELIT GLOBAL ke "sinyal" — kini jenis sendiri.
  // 5 Okt 2026: kartu 🧭 FUNDAMENTAL (topik topTier) dulu jatuh ke top_tier_lain → tampil "Top Tier"
  if (/FUNDAMENTAL/.test(j)) return "fundamental";
  if (/CALL BADI/.test(j)) return "call_badi"; // 5 Okt 2026: kartu 📣 CALL BADI (topik early)
  if (/PHOENIX ·/.test(j)) return "phoenix";
  if (/CHAIN LAIN ·/.test(j)) return "chain_lain"; // 5 Okt 2026: alert KOL di chain yang belum didukung (topik conviction)
  if (/TEST TRADER INTI 2/.test(j)) return "test_inti2"; // 8 Okt 2026: 🧪² trader Fomo > 18rb follower
  if (/TEST TRADER INTI/.test(j)) return "test_inti"; // 7 Okt 2026: 🧪 calon trader inti + ➕ PENDUKUNG
  if (/KONFLUENSI TOP TRADER/.test(j)) return "konfluensi_top"; // 5 Okt 2026: 🤝 ≥ 2 top trader beli CA yang sama
  if (/KONFLUENSI/.test(j)) return "konfluensi";
  if (/PEMIMPIN NARASI BANGKIT/.test(j)) return "pemimpin_bangkit";
  if (/ELIT GLOBAL/.test(j)) return "elit_global";
  if (/UPDATE CONVICTION/.test(j)) return "conviction_update";
  if (/UPDATE TRADER/.test(j)) return "top_tier_update";
  if (/TOP TIER\b/.test(j) || /^\W*TRADER ·/.test(j)) return "top_tier";
  if (/RISET X ·/.test(j)) return "riset_x";
  if (/NARASI MELEDAK/.test(j)) return "narasi";
  if (/X MONEY ·/.test(j)) return "x_money";
  if (/CALL MASUK|TP\/KELUAR/.test(j)) return "call_kol";
  if (/CONVICTION ·/.test(j)) return "conviction";
  if (/\bEARLY\b/.test(j)) return "early";
  if (/CEK CA DARI DASHBOARD/.test(j)) return "cek";
  // 3 Okt 2026 (temuan peninjau): kartu 🧬 & 📒 di topik conviction dulu jatuh ke jenis "conviction" (aksi bawaan "beli")
  if (/DOMPET ALPHA/.test(j)) return "dompet_alpha";
  if (/\bSUSULAN \$/.test(j)) return "dompet_susulan";
  if (/RINGKAS HARIAN/.test(j)) return "ringkas_harian";
  // judul tak dikenal di topik conviction / top tier = kartu lain di topik itu (BUKAN kartu awal → aksi bawaan "info", bukan "beli")
  const peta: Record<string, string> = { conviction: "conviction_lain", topTier: "top_tier_lain", early: "early", forensik: "forensik", pascaEntry: "pasca_entry", siapEntry: "siap_entry", deteksiRunner: "deteksi_runner", cekStandar: "cek_standar", alpha: "alpha", riset: "riset", sinyal: "sinyal" };
  return peta[topik] ?? (topik.replace(/[A-Z]/g, (h) => "_" + h.toLowerCase()).replace(/[^a-z0-9_]/g, "") || "lain");
}

/**
 * Aksi kartu dari teks (tanpa HTML). Kartu UPDATE dibaca per baris: ➕ "BARU masuk" = beli, "tambah posisi" = tambah, 🔴 JUAL dengan
 * "HABIS (jual semua)" = keluar, JUAL dengan sisa/porsi = jual_sebagian, JUAL tanpa porsi = ambigu; beli & jual dalam satu kartu = ambigu.
 * "TP/KELUAR" KOL tidak memberi porsi → ambigu (jual sebagian ≠ keluar). Kartu awal conviction/top tier/early/call masuk = beli.
 */
export function aksiDari(jenis: string, teks: string): AksiKartu {
  const baris = teks.split("\n");
  const ada = new Set<AksiKartu>();
  for (const b of baris) {
    if (/HABIS \(jual semua\)|\bjual semua\b|keluar penuh/i.test(b)) ada.add("keluar");
    else if (/\bJUAL\b|\bMENJUAL\b/.test(b)) ada.add(/sisa ±?\d|jual \d+\s*%|\d+\s*% bag/i.test(b) ? "jual_sebagian" : "ambigu");
    else if (/TP\/KELUAR|🔴\s*KELUAR\b|\bKELUAR\b/.test(b)) ada.add(/semua|penuh|100\s*%/i.test(b) ? "keluar" : "ambigu");
    if (/tambah posisi|\bMENAMBAH\b/i.test(b)) ada.add("tambah");
    if (/BARU masuk|CALL MASUK|\bMASUK\b|ENTRY ✅/.test(b)) ada.add("beli");
  }
  const jual = ["keluar", "jual_sebagian", "ambigu"].filter((a) => ada.has(a as AksiKartu)) as AksiKartu[];
  const beli = (["beli", "tambah"] as AksiKartu[]).filter((a) => ada.has(a));
  if (jual.length && beli.length) return "ambigu";
  if (jual.length) return jual.length === 1 ? jual[0]! : "ambigu";
  if (beli.length) return beli.length === 1 ? beli[0]! : "tambah";
  // bawaan "beli" hanya untuk KARTU AWAL (judul dikenali); 🧬 dompet alpha / susulan / 📒 ringkas harian / kartu lain = info
  return ["conviction", "top_tier", "early", "call_kol"].includes(jenis) ? "beli" : "info";
}

/** Murni: urai kartu (topik + teks HTML) menjadi baris log. `meta` mengalahkan hasil urai. */
export function uraiKartu(topik: string, teksAsli: string, meta: MetaKartu = {}, pada = Date.now()): BarisKartu {
  const polos = tanpaHtml(teksAsli).replace(/\r/g, "");
  const garis = polos.split("\n").map((x) => x.trim()).filter(Boolean);
  const judul = (garis[0] ?? "").slice(0, 200) || null;
  const ringkas = garis.slice(1, 4).join(" · ").slice(0, 300) || null;
  // CA & chain: tautan GMGN (chain + CA pasti) → isi <code>…</code> → pola EVM → pola Solana
  let chain: string | null = null, ca: string | null = null;
  // 5 Okt 2026: tautan GMGN ber-referral boss (…/token/0xalpha_<CA>) — awalan kode_ dilewati
  const g = teksAsli.match(/gmgn\.ai\/([a-z]+)\/token\/(?:[A-Za-z0-9]+_)?([A-Za-z0-9]{32,44})/);
  if (g) { chain = CHAIN_DARI_GMGN[g[1]!] ?? null; ca = g[2]!; }
  if (!ca) {
    for (const m of teksAsli.matchAll(/<code>([^<]{20,80})<\/code>/g)) {
      const isi = m[1]!.trim();
      if (/^0x[0-9a-fA-F]{40}$/.test(isi) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(isi)) { ca = isi; break; }
    }
  }
  if (!ca) ca = polos.match(RE_EVM)?.[0] ?? polos.replace(/https?:\/\/\S+/g, " ").match(RE_SOL)?.[0] ?? null;
  if (!chain && judul) {
    const c = judul.match(/\b(SOLANA|BSC|BASE|ROBINHOOD|ARC)\b/);
    if (c) chain = c[1]!.toLowerCase();
  }
  if (!chain && ca && !ca.startsWith("0x")) chain = "solana";
  const simbol = (judul?.match(/\$([A-Za-z][A-Za-z0-9_.]{0,19})/)?.[1]) ?? polos.match(/\$([A-Za-z][A-Za-z0-9_.]{0,19})/)?.[1] ?? null;
  const pemicuGaris = garis.find((x) => /^\W{0,3}pemicu\b/i.test(x));
  const pemicu = pemicuGaris ? pemicuGaris.replace(/^\W{0,3}pemicu\s*:?\s*/i, "").slice(0, 200) : null;
  const x = polos.match(/(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]+\/status\/\d+/)?.[0];
  const url = x ? (x.startsWith("http") ? x : `https://${x}`) : polos.match(/https?:\/\/[^\s<>"]+/)?.[0] ?? null;
  const jenis = meta.jenis ?? jenisDari(topik, judul ?? "");
  const caAkhir = meta.ca !== undefined ? meta.ca : ca;
  return {
    pada, jenis, topik: topik || null,
    chain: meta.chain !== undefined ? meta.chain : chain,
    ca: caAkhir ? normCa(caAkhir) : null,
    simbol: meta.simbol !== undefined ? meta.simbol : simbol,
    judul, ringkas,
    aksi: meta.aksi ?? aksiDari(jenis, polos),
    pemicu: meta.pemicu !== undefined ? meta.pemicu : pemicu,
    mc: meta.mc !== undefined ? meta.mc : mcDariTeks(polos),
    sumber_url: meta.sumberUrl !== undefined ? meta.sumberUrl : url,
    teks: polos.slice(0, TEKS_MAKS),
  };
}

let terakhirPangkas = 0;
let tabelAda: boolean | null = null;
let dbTerakhir: Database.Database | null = null;

/** Hapus baris > 14 hari (berindeks pada). Mengembalikan jumlah baris terhapus. */
export function pangkasKartuLog(db: Database.Database = getDb(), nowMs = Date.now()): number {
  return db.prepare("DELETE FROM kartu_log WHERE pada < ?").run(nowMs - RETENSI_KARTU_MS).changes;
}

/** Catat satu kartu terkirim. Tidak pernah melempar (gagal = log peringatan, kirim kartu jalan terus). */
export function catatKartu(topik: string, teks: string, meta: MetaKartu = {}, db?: Database.Database, nowMs = Date.now()): number | null {
  try {
    if (process.env.HUNTER_KARTU_LOG === "0") return null;
    const d = db ?? getDb();
    if (d !== dbTerakhir) { dbTerakhir = d; tabelAda = null; terakhirPangkas = 0; }
    if (tabelAda === null) tabelAda = !!d.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'kartu_log'").get();
    if (!tabelAda) return null;
    const b = uraiKartu(topik, teks, meta, nowMs);
    const r = d.prepare(
      `INSERT INTO kartu_log (pada, jenis, topik, chain, ca, simbol, judul, ringkas, aksi, pemicu, mc, sumber_url, teks)
       VALUES (@pada, @jenis, @topik, @chain, @ca, @simbol, @judul, @ringkas, @aksi, @pemicu, @mc, @sumber_url, @teks)`,
    ).run(b);
    if (nowMs - terakhirPangkas >= JEDA_PANGKAS_MS) { terakhirPangkas = nowMs; pangkasKartuLog(d, nowMs); }
    const id = Number(r.lastInsertRowid);
    siarkan({ jenis: "kartu", id, pada: b.pada, chain: b.chain, ca: b.ca, jenisKartu: b.jenis }); // 5 Okt 2026: dashboard terima seketika (SSE)
    return id;
  } catch (err) {
    logger.warn({ err: String(err), topik }, "kartu_log: gagal mencatat kartu (kirim tetap jalan)");
    return null;
  }
}

/** saring (3 Okt 2026, aditif) = saringan panel "Sinyal terbaru" dashboard di SERVER (dulu disaring di browser dari 150 baris terakhir →
 *  nol palsu bila kartu lain memenuhi 150 baris): early = jenis early; top = jenis top_tier*; keluar = aksi keluar/jual_sebagian/ambigu
 *  selain kartu Cek CA. 5 Okt 2026: conviction = jenis conviction / conviction_update; konfluensi = jenis konfluensi + baris lama
 *  (sebelum 5 Okt) berjenis "sinyal" yang judulnya KONFLUENSI. */
export const SARING_KARTU = ["early", "top", "conviction", "konfluensi", "toptrader", "testinti", "testinti2", "fundamental", "phoenix", "keluar"] as const;
export type SaringKartu = (typeof SARING_KARTU)[number];
export interface FilterKartu { jenis?: string; chain?: string; ca?: string; aksi?: string; jam?: number; limit?: number; saring?: SaringKartu }

/** Baris tertua di kartu_log (seluruh tabel, tanpa saring) — "terekam sejak": nol kartu sebelum waktu ini BUKAN bukti tidak ada sinyal
 *  (log mulai merekam 3 Okt 2026; retensi 14 hari). null = tabel kosong. Memakai indeks (pada). */
export function kartuTerekamSejak(db: Database.Database = getDb()): number | null {
  const r = db.prepare("SELECT MIN(pada) AS p FROM kartu_log").get() as { p: number | null } | undefined;
  return r?.p ?? null;
}

/** Daftar kartu terbaru (GET /api/v2/kartu). Kueri memakai indeks (ca,pada) / (jenis,pada) / (pada).
 *  terekamSejak (3 Okt 2026, aditif) = baris tertua seluruh log, untuk tampilan "terekam sejak …". */
export function daftarKartu(q: FilterKartu, db: Database.Database = getDb(), nowMs = Date.now()): { pada: number; jam: number; n: number; kartu: Array<BarisKartu & { id: number }>; perJenis: Record<string, number>; perAksi: Record<string, number>; terekamSejak: number | null } {
  const jam = Number.isFinite(q.jam) && (q.jam ?? 0) > 0 ? Math.min(q.jam!, 14 * 24) : 24;
  const limit = Number.isFinite(q.limit) && (q.limit ?? 0) > 0 ? Math.min(Math.floor(q.limit!), 500) : 100;
  const syarat = ["pada >= ?"], nilai: unknown[] = [nowMs - jam * 3_600_000];
  if (q.ca) { syarat.push("ca = ?"); nilai.push(normCa(q.ca.trim())); }
  if (q.jenis) { syarat.push("jenis = ?"); nilai.push(q.jenis); }
  if (q.chain) { syarat.push("chain = ?"); nilai.push(q.chain); }
  if (q.aksi) { syarat.push("aksi = ?"); nilai.push(q.aksi); }
  if (q.saring === "early") syarat.push("jenis IN ('early', 'call_badi')"); // 5 Okt 2026: call Badi masuk tab Early
  else if (q.saring === "top") syarat.push("jenis GLOB 'top_tier*'"); // GLOB: garis bawah literal (LIKE menganggap _ sebarang huruf)
  else if (q.saring === "conviction") syarat.push("jenis IN ('conviction', 'conviction_update')");
  else if (q.saring === "konfluensi") syarat.push("(jenis = 'konfluensi' OR (jenis = 'sinyal' AND instr(judul, 'KONFLUENSI') > 0))");
  else if (q.saring === "phoenix") syarat.push("jenis = 'phoenix'");
  else if (q.saring === "toptrader") syarat.push("jenis = 'konfluensi_top'");
  else if (q.saring === "testinti") syarat.push("jenis = 'test_inti'");
  else if (q.saring === "testinti2") syarat.push("jenis = 'test_inti2'");
  else if (q.saring === "fundamental") syarat.push("(jenis = 'fundamental' OR instr(judul, 'FUNDAMENTAL') > 0)"); // 5 Okt 2026: baris lama berjenis top_tier_lain ikut
  else if (q.saring === "keluar") syarat.push("aksi IN ('keluar', 'jual_sebagian', 'ambigu') AND jenis <> 'cek'");
  const where = syarat.join(" AND ");
  const kartu = db.prepare(`SELECT id, pada, jenis, topik, chain, ca, simbol, judul, ringkas, aksi, pemicu, mc, sumber_url, teks FROM kartu_log WHERE ${where} ORDER BY pada DESC, id DESC LIMIT ?`).all(...nilai, limit) as Array<BarisKartu & { id: number }>;
  const perJenis: Record<string, number> = {}, perAksi: Record<string, number> = {};
  for (const r of db.prepare(`SELECT jenis, aksi, COUNT(*) n FROM kartu_log WHERE ${where} GROUP BY jenis, aksi`).all(...nilai) as Array<{ jenis: string; aksi: string; n: number }>) {
    perJenis[r.jenis] = (perJenis[r.jenis] ?? 0) + r.n;
    perAksi[r.aksi] = (perAksi[r.aksi] ?? 0) + r.n;
  }
  return { pada: nowMs, jam, n: Object.values(perJenis).reduce((a, b) => a + b, 0), kartu, perJenis, perAksi, terekamSejak: kartuTerekamSejak(db) };
}

/** UJI: lupakan cache tabel/pangkas (DB uji berganti). */
export function _resetKartuLogUntukUji(): void { tabelAda = null; terakhirPangkas = 0; dbTerakhir = null; }
