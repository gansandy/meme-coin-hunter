// ============================================================================
// VARIAN BDY — IKUTI PILIHAN BADIDOYO (pemilik grup MEMEBADI), 26 Sep 2026. Paper SELALU jalan (bdy.aktif), live di balik saklar
// pemilik (bdy.liveAktif, tombol /bdy on). ATURAN DARI PEMILIK & PANDUAN RESMI BADIDOG — jangan diubah, jangan ditambah angka lain:
//
// ── SUMBER (dibaca dari badi_pesan, kursor id; baris backfill diabaikan) ─────────────────────────────────────────────────
//   (a) CA Solana (…pump / base58) yang DITEMPEL pengirim di bdy.pengirim (bawaan ["anggota#ba34f5"] = Badidoyo) di topik
//       "CA grade A", ATAU (b) kartu TokenScan "✨ First Call by mrbadidoyo @ <MC>" di topik "CA grade A", ATAU (c) REAKSI 👍 Badidoyo
//       pada pesan badidogbot ber-CA di topik TOKEN HOT DI X / BADI ALPHA / CA grade A (badi_reaksi, migrasi 152; uraiReaksiBdy):
//       waktu pilihan = saat 👍 TERLIHAT, acuan = MC di pesan badidog.
//   Satu posisi per token (pilihan PERTAMA saja — UNIQUE ca). ACUAN = MC "First Call by mrbadidoyo @" bila ada (kartu datang ±1 dtk
//   sesudah CA ditempel; kartu yang terbaca sesudah baris dibuat tetap mengisi acuan selama Entry 1 belum terjadi di tick lain),
//   kalau tidak MC saat pesan (MC yang ditulis di pesan itu, mis. "MC 40k"; tidak ada → MC yang dibaca saat Entry 1).
// ── MASUK (bdy.modeMasuk, dibekukan per pilihan) ───────────────────────────────────────────────────────────────────────────
//   "langsung":   modal penuh market saat pesan terbaca (job "bdy" 20 dtk).
//   "duaLangkah" (BAWAAN; panduan resmi badidog, grup 25 Sep 16:00):
//     Entry 1 = 1/3 modal market saat pesan terbaca (tiket).
//     Entry 2 = 2/3 modal bila lilin 1 m GMGN yang SUDAH TUTUP (dan tutup sesudah Entry 1) memenuhi KETIGANYA: (i) low di zona 5–20 %
//       di bawah acuan (0,80 × acuan ≤ low ≤ 0,95 × acuan), (ii) HAMMER: sumbu bawah ≥ 2 × badan (badan = |close − open|; badan 0 →
//       hammer bila sumbu bawah > 0 — pilihan desain), (iii) volume ≥ 1,5 × rata-rata volume bdy.volRataLilin lilin 1 m SEBELUMNYA sejak
//       pilihan (panjang rata-rata = PILIHAN DESAIN, bukan dari panduan; minimal 1 lilin sebelumnya) — ATAU badidogbot memposting
//       "ZONA ENTRI KONFIRMASI" dengan CA itu. Entry 2 dieksekusi market di bacaan teliti tick itu, hanya sebelum TP.
//     CUT: harga < 0,80 × acuan TANPA konfirmasi Entry 2 (dua bacaan) → jual Entry 1, posisi selesai (tidak average down).
//     Lilin: token dengan kaki live terbuka dibaca tiap tick (≤ 2 token), paper saja paling sering tiap 60 dtk.
//   Acuan dalam HARGA (anchor_harga) = MC acuan ÷ supply bacaan Entry 1 (MC ÷ harga).
//   Live: beliLive (GMGN) — anti-kejar mekanisme YANG SUDAH ADA: mcapMaksUsd = MC acuan × (1 + gmgnTrade.antiKejarPct/100), tidak
//   melebihi batas umum gmgnTrade.mcapMaksMasukUsd (dicek beliLive: MC GMGN & MC pada harga quote). Entry 2 live MENAMBAH ke posisi
//   live yang sama (tambahKeLpId).
// ── KELUAR (TANPA stop loss lain, TANPA time stop) — terhadap harga masuk RATA-RATA tiap kaki ──────────────────────────────
//   (a) harga ≥ 2× → jual 50 %; (b) sesudah (a), sisa 50 % = moonbag: jual habis bila harga ≤ harga masuk (SL impas); (c) kapan pun:
//   pesan badidogbot "END OF RUN" dengan CA yang sama → jual habis. (a)(b) & cut = DUA bacaan berturut (pola liveTj): bacaan murah
//   (DexScreener, satu panggilan untuk semua token) memicu, bacaan TELITI (penjaga harga) wajib setuju, dua tick berturut → bertindak
//   di harga teliti. −90 % sebelum 2× tetap dipegang (mode langsung, atau duaLangkah sesudah konfirmasi). Kaki live dinilai terhadap
//   harga isi live-nya sendiri.
// ── UKURAN ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
//   Paper: bdy.modalUsd ($15) tiap pilihan, tanpa batas terbuka (semua pilihan diukur). Live: bdy.liveAktif && (MODE HANYA DATA →
//   "BDY" di hanyaData.varianIzin && "bdy" di hanyaData.jobIzin) && gmgnTrade.aktif (tidak dijeda) && solana ∈ gmgnTrade.chains &&
//   !gmgnTrade.konfirmasi; maks bdy.maksTerbuka posisi live terbuka; batas & rem umum live (alasanBatasLive) tetap berlaku. Entry 1
//   live diputuskan SEKALI saat Entry 1 paper (klaim atomik) — menyalakan saklar tidak membeli pilihan lama.
//
// Kartu (notifyPenting → chat utama walau CHAT RINGKAS): 🟣 BDY BELI · 🟣 BDY ENTRY 2 · 💰 BDY TP 2× · 🏁 BDY KELUAR. Laporan:
// barisPmBdy (/pm), teksBdy (/bdy). Jaringan & eksekusi lewat `deps` → uji src2/alat/uji-bdy.ts tanpa jaringan. Replay dengan aturan
// yang SAMA (uraiPesanBdy, keputusanHargaBdy, lilinE2Ok → simulasiBdy): src2/alat/bdy-susul.ts.
// ============================================================================
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { gasLivePosisi, getLivePosition, type LivePositionRow } from "../db/live.js";
import { getTokenByAddress, upsertToken } from "../db/repos.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchKlineOpenRentang, fetchTokenInfo } from "../collectors/gmgnOpen.js";
import type { Candle } from "../collectors/types.js";
import { bacaAngkaSkala } from "../belajar/kolCall.js";
import { ekstrakCa } from "../util/ca.js";
import { notifyPenting } from "../events.js";
import { logger } from "../util/logger.js";
import { alasanBatasLive, beliLive, jualLive, liveAktif, VARIAN_LIVE_BDY, type PermintaanBeli } from "./eksekutorLive.js";
import { hargaIndependen } from "./penjagaHarga.js";
import { EMOJI_PILIH, kanalReaksi, normalEmoji, pengirimBadidog } from "../belajar/badiReaksi.js";

export const JOB_BDY = "bdy";
export { VARIAN_LIVE_BDY };
// ── Angka ATURAN (pemilik & panduan resmi badidog) — bukan parameter ──
export const TP_X = 2;              // jual 50 % saat harga ≥ 2× harga masuk rata-rata
export const PORSI_TP = 0.5;
export const SL_IMPAS_X = 1;        // moonbag: jual habis saat harga ≤ harga masuk rata-rata
export const PORSI_E1 = 1 / 3;      // duaLangkah: Entry 1 = 1/3 modal (tiket), Entry 2 = 2/3
export const ZONA_ATAS_X = 0.95;    // zona Entry 2: low 5–20 % di bawah acuan
export const ZONA_BAWAH_X = 0.8;
export const CUT_X = 0.8;           // tembus −20 % dari acuan tanpa konfirmasi → cut Entry 1
export const HAMMER_X = 2;          // sumbu bawah ≥ 2 × badan
export const VOL_X = 1.5;           // volume ≥ 1,5 × rata-rata
// ── Operasional ──
const TUNGGAL_KONFIRMASI = 2;       // dua bacaan berturut (pola liveTj)
const KLAIM_BASI_MS = 10 * 60_000;  // klaim beli live tanpa hasil > 10 mnt = proses berhenti di tengah beli (sama dengan TJ)
const JEDA_LILIN_PAPER_MS = 60_000; // token paper-saja: lilin 1 m dibaca paling sering tiap 60 dtk (kaki live: tiap tick)
const KANAL_GRADE_A = "ca grade a";
const RE_FIRST_CALL = /First\s*Call\s*by\s*@?mrbadidoyo\s*@\s*\$?\s*(\d+(?:[.,]\d+)?)\s*([KkMmBb])?/;
const RE_EOR = /END\s+OF\s+RUN/i;
const RE_ZONA = /ZONA\s+ENTRI\s+KONFIRMASI/i;
const RE_SOLANA = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MENIT = 60_000;

// ---------------------------------------------------------------------------
// 1. PENGURAI PESAN (murni — dipakai job DAN replay bdy-susul supaya aturannya persis sama)
// ---------------------------------------------------------------------------
export interface PesanBdy {
  id: number; pada_pesan: number; kanal: string | null; msg_id: number; pengirim: string | null; teks: string;
  ca_json: string | null; ticker?: string | null; mcap_saat?: number | null;
}
export type AksiBdy =
  | { jenis: "pilih"; pemicu: "badidoyo" | "first_call" | "jempol"; ca: string[]; acuanMc: number | null; acuanSumber: "first_call" | "pesan" | null; sym: string | null }
  | { jenis: "eor"; ca: string[] }
  | { jenis: "zona"; ca: string[] };

export const caSolana = (ca: string): boolean => !ca.startsWith("0x") && RE_SOLANA.test(ca);
function caPesan(p: PesanBdy): string[] {
  let ca: string[] = [];
  try { ca = JSON.parse(p.ca_json ?? "[]") as string[]; } catch { ca = []; }
  if (!Array.isArray(ca) || !ca.length) ca = ekstrakCa(p.teks);
  return [...new Set(ca.filter((c) => typeof c === "string" && caSolana(c)))];
}
/** MC "First Call by mrbadidoyo @ 15.6K" → 15600; null bila baris itu tidak ada. */
export function mcFirstCall(teks: string): number | null {
  const m = teks.match(RE_FIRST_CALL);
  if (!m) return null;
  const v = bacaAngkaSkala(m[1]!, m[2] ?? "");
  return v !== null && v > 0 ? v : null;
}

/**
 * FUNGSI MURNI: satu pesan MEMEBADI → pilihan Badidoyo / END OF RUN / ZONA ENTRI KONFIRMASI / bukan apa-apa (null).
 *   END OF RUN & ZONA: pengirim badidogbot (handle diawali "badidog"), teks memuat frasa itu, ada CA Solana — topik apa pun.
 *   Pilihan: topik "CA grade A" DAN (kartu "First Call by mrbadidoyo @" ATAU pengirim ∈ `pengirim`) DAN ada CA Solana.
 */
export function uraiPesanBdy(p: PesanBdy, pengirim: readonly string[]): AksiBdy | null {
  const ca = caPesan(p);
  if (!ca.length) return null;
  const dari = (p.pengirim ?? "").toLowerCase();
  if (/^badidog/.test(dari) && RE_EOR.test(p.teks)) return { jenis: "eor", ca };
  if (/^badidog/.test(dari) && RE_ZONA.test(p.teks)) return { jenis: "zona", ca };
  if ((p.kanal ?? "").trim().toLowerCase() !== KANAL_GRADE_A) return null;
  const fc = mcFirstCall(p.teks);
  const sym = p.ticker ? p.ticker.toUpperCase() : null;
  if (fc !== null) return { jenis: "pilih", pemicu: "first_call", ca, acuanMc: fc, acuanSumber: "first_call", sym };
  if (pengirim.some((x) => x.toLowerCase() === dari)) {
    const mc = p.mcap_saat && p.mcap_saat > 0 ? p.mcap_saat : null;
    return { jenis: "pilih", pemicu: "badidoyo", ca, acuanMc: mc, acuanSumber: mc ? "pesan" : null, sym };
  }
  return null;
}

// ---------------------------------------------------------------------------
// 1a0. LEVEL ENTRY BADIDOYO (27 Sep 2026, boss: ALX — "Waktu dikasih tau badi disuru tunggu 300k"; boss masuk ±250k jual ±400k).
//   CA polos di CA grade A BUKAN perintah beli (Badidoyo 26 Sep 19:32: "Khusus call dari ca grade A, nanti tetep sy kasih gambar
//   sebelum aped"). Ia menulis level sesudahnya ("Tidak ada entri sebelum ada reaksi di MC 300k", "Area entri 185k-210k", "Optimal
//   entri di 230k", "Entry: MC $700–800K"). Mode "level": tunggu pesan level (≤ tungguLevelJam), lalu masuk PENUH hanya saat lilin 1 m
//   tutup dengan low di zona [0,84 × atas, atas] + hammer + volume ≥ 1,5× (lilinE2Ok). Gambar tanpa teks level tidak terbaca → tidak dibeli.
// ---------------------------------------------------------------------------
const RE_LEVEL = /(entry\s*area|area\s*entr[iy]|optimal\s*entr[iy]|entr[iy]\s*:?\s*(?:di|area)?|reaksi\s*di|tunggu(?:\s*di)?|jemput(?:\s*di)?|masuk\s*di|buy\s*(?:at|di)?)\s*(?:mc\s*)?\$?\s*(\d+(?:[.,]\d+)?)\s*(k|rb|jt|m)?\b(?:\s*[-–]\s*\$?\s*(\d+(?:[.,]\d+)?)\s*(k|rb|jt|m)?\b)?/i;
const RE_LEVEL_LAMPAU = /\b(udah|sudah|dapet|dapat)\b|\b\d+(?:[.,]\d+)?\s*x\b/i;
/** FUNGSI MURNI: teks pesan → level MC {bawah, atas} (satu angka → bawah = atas). Kalimat kilas balik ("udah 2X") → null. */
export function uraiLevelBadi(teks: string): { bawah: number; atas: number } | null {
  if (!teks || RE_LEVEL_LAMPAU.test(teks)) return null;
  const m = teks.match(RE_LEVEL);
  if (!m) return null;
  const sat1 = m[3] ?? m[5] ?? "", sat2 = m[5] ?? m[3] ?? "";
  if (!sat1) return null;                                        // angka tanpa satuan (mis. "masuk di 6") → bukan level MC
  const a = bacaAngkaSkala(m[2]!, sat1), b = m[4] ? bacaAngkaSkala(m[4], sat2) : a;
  if (!a || !b || a <= 0 || b <= 0) return null;
  return { bawah: Math.min(a, b), atas: Math.max(a, b) };
}
export interface LevelBdy { bawah: number; atas: number; pada: number; pesanId: number }
/** Pesan level pengirim Badidoyo untuk pilihan ini: topik CA grade A sesudah pilihan (≤ jam); berhenti bila ia pindah ke CA lain. */
export function cariLevelBdy(db: ReturnType<typeof getDb>, r: Pick<BarisBdy, "ca" | "sym" | "pada" | "msg_id">, pengirim: readonly string[], jam: number): LevelBdy | null {
  const rows = db.prepare(`SELECT id, pada_pesan, pengirim, teks, teks_gambar, ca_json, balas_ke_msg_id FROM badi_pesan WHERE lower(kanal) = ? AND pada_pesan > ? AND pada_pesan <= ?
    ORDER BY pada_pesan LIMIT 200`).all(KANAL_GRADE_A, r.pada, r.pada + jam * 3_600_000) as Array<{ id: number; pada_pesan: number; pengirim: string | null; teks: string | null; teks_gambar: string | null; ca_json: string | null; balas_ke_msg_id: number | null }>;
  const dari = new Set(pengirim.map((x) => x.toLowerCase()));
  const symBersih = (r.sym ?? "").replace(/[^A-Za-z0-9]/g, "");
  for (const p of rows) {
    if (!dari.has((p.pengirim ?? "").toLowerCase())) continue;
    const teks = [p.teks ?? "", p.teks_gambar ?? ""].join(" ").trim(); // teks_gambar = label kuning chart (belajar/gambarBadi.ts)
    const caLain = caPesan({ id: p.id, pada_pesan: p.pada_pesan, kanal: null, msg_id: 0, pengirim: p.pengirim, teks, ca_json: p.ca_json }).filter((c) => c !== r.ca);
    const sebut = teks.includes(r.ca) || (symBersih.length >= 2 && new RegExp(`\\b${symBersih}\\b`, "i").test(teks)) || (r.msg_id !== null && p.balas_ke_msg_id === r.msg_id);
    if (caLain.length && !sebut) return null;                   // Badidoyo pindah ke CA lain → level sesudahnya bukan untuk token ini
    const lv = uraiLevelBadi(teks);
    if (lv) return { ...lv, pada: p.pada_pesan, pesanId: p.id };
  }
  return null;
}

// ---------------------------------------------------------------------------
// 1a. PILIHAN LEWAT REAKSI 👍 (26 Sep 2026, migrasi 152, belajar/badiReaksi.ts)
// ---------------------------------------------------------------------------
/** Pesan badidog yang sudah 👍 lebih tua dari ini saat 👍 TERLIHAT bukan pemicu (= jendela pindai ulang badiReaksi). */
export const JEMPOL_UMUR_PESAN_MAKS_MS = 24 * 3_600_000;
export interface ReaksiBdy { emoji: string; pemilik: number; awal: number; pada_dilihat: number }
/**
 * FUNGSI MURNI: reaksi → pilihan "jempol". Syarat SEMUA: 👍, pemberi = pemilik grup (badi_reaksi.pemilik = 1, lihat identitasReaksi),
 * bukan tumpukan pindaian pertama (awal = 0), pesan dari badidogbot di topik TOKEN HOT DI X / BADI ALPHA / CA grade A, memuat CA Solana
 * (teks, atau CA konteks/tautan yang direkam intake), dan pesan itu ≤ 24 jam saat 👍 terlihat. Acuan MC = MC yang ditulis di pesan
 * badidog (mcap_saat). WAKTU PILIHAN = r.pada_dilihat (saat kita melihat 👍), BUKAN waktu pesan — tanpa look-ahead.
 */
export function uraiReaksiBdy(r: ReaksiBdy, p: PesanBdy & { ca_konteks_json?: string | null }): Extract<AksiBdy, { jenis: "pilih" }> | null {
  if (r.pemilik !== 1 || r.awal === 1 || normalEmoji(r.emoji) !== EMOJI_PILIH) return null;
  if (!pengirimBadidog(p.pengirim) || !kanalReaksi(p.kanal)) return null;
  if (!(r.pada_dilihat >= p.pada_pesan) || r.pada_dilihat - p.pada_pesan > JEMPOL_UMUR_PESAN_MAKS_MS) return null;
  let ca = caPesan(p);
  if (!ca.length && p.ca_konteks_json) {
    try { ca = [...new Set((JSON.parse(p.ca_konteks_json) as Array<{ ca?: unknown }>).map((k) => k?.ca).filter((c): c is string => typeof c === "string" && caSolana(c)))]; } catch { ca = []; }
  }
  if (!ca.length) return null;
  const mc = p.mcap_saat && p.mcap_saat > 0 ? p.mcap_saat : null;
  return { jenis: "pilih", pemicu: "jempol", ca, acuanMc: mc, acuanSumber: mc ? "pesan" : null, sym: p.ticker ? p.ticker.toUpperCase() : null };
}

export interface PilihanJempol { aksi: Extract<AksiBdy, { jenis: "pilih" }>; pesanId: number; msgId: number; pada: number }
/**
 * Pilihan 👍 BARU sejak kursor `kunciKursor` (kv, rowid badi_reaksi; tiap pemakai punya kursor sendiri: BDY & early). Kursor pertama =
 * rowid terakhir (riwayat tidak diputar ulang). Kursor maju melewati semua baris pemilik yang dibaca, lolos atau tidak.
 */
export function bacaPilihanJempol(kunciKursor: string, db = getDb()): PilihanJempol[] {
  try {
    const k = kvGet(kunciKursor);
    if (k === null || k === "") {
      kvSet(kunciKursor, String((db.prepare("SELECT COALESCE(MAX(rowid), 0) m FROM badi_reaksi").get() as { m: number }).m));
      return [];
    }
    const rows = db.prepare(`SELECT r.rowid rid, r.emoji, r.pemilik, r.awal, r.pada_dilihat,
        p.id, p.pada_pesan, p.kanal, p.msg_id, p.pengirim, p.teks, p.ca_json, p.ticker, p.mcap_saat, p.ca_konteks_json
      FROM badi_reaksi r JOIN badi_pesan p ON p.chat_id = r.chat_id AND p.msg_id = r.msg_id
      WHERE r.rowid > ? AND r.pemilik = 1 ORDER BY r.rowid LIMIT 500`).all(Number(k)) as Array<ReaksiBdy & PesanBdy & { rid: number; ca_konteks_json: string | null }>;
    if (!rows.length) return [];
    kvSet(kunciKursor, String(rows[rows.length - 1]!.rid));
    const out: PilihanJempol[] = [];
    for (const x of rows) {
      const a = uraiReaksiBdy(x, x);
      if (a) out.push({ aksi: a, pesanId: x.id, msgId: x.msg_id, pada: x.pada_dilihat });
    }
    return out;
  } catch (err) { logger.debug({ err: String(err) }, "BDY: baca pilihan 👍 gagal (tabel badi_reaksi belum ada?)"); return []; }
}

/**
 * FUNGSI MURNI: keputusan harga satu kaki. `rata` = harga masuk rata-rata kaki itu. Sebelum TP: TP di ≥ 2×; bila `anchorCut` diisi
 * (duaLangkah, belum ada konfirmasi Entry 2) → CUT saat harga < 0,80 × anchor. Selain itu TANPA SL. Sesudah TP: SL impas ≤ 1× rata.
 */
export function keputusanHargaBdy(o: { harga: number; rata: number; sudahTp: boolean; anchorCut: number | null }): "TP" | "SL_IMPAS" | "CUT" | null {
  const { harga, rata } = o;
  if (!(harga > 0) || !(rata > 0) || !Number.isFinite(harga)) return null;
  if (o.sudahTp) return harga <= rata * SL_IMPAS_X ? "SL_IMPAS" : null;
  if (harga >= rata * TP_X) return "TP";
  if (o.anchorCut !== null && o.anchorCut > 0 && harga < o.anchorCut * CUT_X) return "CUT";
  return null;
}

/** FUNGSI MURNI: lilin HAMMER — sumbu bawah ≥ 2 × badan; badan 0 → hammer bila sumbu bawah > 0 (pilihan desain). */
export function lilinHammer(c: Candle): boolean {
  const badan = Math.abs(c.close - c.open);
  const sumbuBawah = Math.min(c.open, c.close) - c.low;
  if (badan === 0) return sumbuBawah > 0;
  return sumbuBawah >= HAMMER_X * badan;
}

/**
 * FUNGSI MURNI: syarat Entry 2 pada lilin `lilin[i]` (lilin 1 m urut waktu): (i) 0,80 × anchor ≤ low ≤ 0,95 × anchor, (ii) hammer,
 * (iii) volume ≥ 1,5 × rata-rata volume ≤ `volRata` lilin SEBELUMNYA yang dibuka sejak `mulaiMs` (minimal 1; volume lilin > 0).
 */
export function lilinE2Ok(lilin: readonly Candle[], i: number, o: { anchorHarga: number; volRata: number; mulaiMs: number }): { ok: boolean; zona: boolean; hammer: boolean; volume: boolean } {
  const c = lilin[i];
  if (!c || !(o.anchorHarga > 0)) return { ok: false, zona: false, hammer: false, volume: false };
  const zona = c.low >= o.anchorHarga * ZONA_BAWAH_X && c.low <= o.anchorHarga * ZONA_ATAS_X;
  const hammer = lilinHammer(c);
  const prev = lilin.slice(0, i).filter((k) => k.ts * 1000 >= o.mulaiMs).slice(-Math.max(1, o.volRata));
  const rata = prev.length ? prev.reduce((a, k) => a + (k.volume || 0), 0) / prev.length : NaN;
  const volume = prev.length > 0 && (c.volume || 0) > 0 && (c.volume || 0) >= VOL_X * rata;
  return { ok: zona && hammer && volume, zona, hammer, volume };
}

/** Acuan dalam harga token: MC acuan × harga ÷ MC (supply dari satu bacaan). Tanpa MC acuan → harga itu sendiri (acuan = MC saat masuk). */
export function anchorHargaDari(acuanMc: number | null, harga: number, mc: number | null, supplyCadangan: number | null = null): number | null {
  if (!(acuanMc && acuanMc > 0)) return harga;
  if (mc && mc > 0) return (harga * acuanMc) / mc;
  if (supplyCadangan && supplyCadangan > 0) return acuanMc / supplyCadangan;
  return null;
}

// ---------------------------------------------------------------------------
// 1b. SIMULASI (murni) — replay satu pilihan di lilin 1 m dengan aturan yang SAMA (dipakai bdy-susul & uji)
// ---------------------------------------------------------------------------
export interface OpsiSimBdy { mode: "langsung" | "duaLangkah"; modal: number; pickMs: number; acuanMc: number | null; supply: number | null; volRata: number; eorMs: number | null; zonaMs: number | null }
export interface HasilSimBdy {
  masuk: boolean; e1Harga: number | null; e2: "lilin" | "zona_bot" | null; e2Menit: number | null; tp: boolean; keluar: string | null;
  usdMasuk: number; usdKeluar: number; nilaiSisa: number; pnl: number; puncakX: number | null;
}
/**
 * Fill di CLOSE lilin (proksi "dua bacaan berturut" — keputusan jual/cut di close, bukan di sumbu): Entry 1 = close lilin yang memuat
 * waktu pesan; tiap lilin berikutnya: END OF RUN (pesan sebelum lilin tutup) → jual habis; duaLangkah & belum konfirmasi & belum TP:
 * syarat Entry 2 (lilinE2Ok atau pesan ZONA sebelum lilin tutup) → Entry 2 di close; lalu keputusanHargaBdy di close.
 */
export function simulasiBdy(lilin0: readonly Candle[], o: OpsiSimBdy): HasilSimBdy {
  const lilin = [...lilin0].filter((c) => c.close > 0).sort((a, b) => a.ts - b.ts);
  const kosong: HasilSimBdy = { masuk: false, e1Harga: null, e2: null, e2Menit: null, tp: false, keluar: null, usdMasuk: 0, usdKeluar: 0, nilaiSisa: 0, pnl: 0, puncakX: null };
  const i0 = lilin.findIndex((c) => c.ts * 1000 + MENIT > o.pickMs);
  if (i0 < 0) return kosong;
  if (o.eorMs !== null && o.eorMs < lilin[i0]!.ts * 1000 + MENIT) return { ...kosong, keluar: "END OF RUN sebelum masuk" };
  const e1 = lilin[i0]!.close;
  const dua = o.mode === "duaLangkah";
  const anchor = anchorHargaDari(o.acuanMc, e1, o.supply ? e1 * o.supply : null);
  const mulaiMs = Math.floor(o.pickMs / MENIT) * MENIT;
  const e1Usd = dua ? Math.round(o.modal * PORSI_E1 * 100) / 100 : o.modal;
  let tok = e1Usd / e1, usdMasuk = e1Usd, kas = 0, sisa = 1, tp = false, konf = false;
  let e2: HasilSimBdy["e2"] = null, e2Menit: number | null = null, keluar: string | null = null, puncak = e1;
  let akhir = e1;
  for (let j = i0 + 1; j < lilin.length && sisa > 0; j++) {
    const c = lilin[j]!;
    const tutupMs = c.ts * 1000 + MENIT;
    akhir = c.close;
    puncak = Math.max(puncak, c.high);
    if (o.eorMs !== null && o.eorMs < tutupMs) { kas += sisa * tok * c.close; sisa = 0; keluar = "END OF RUN"; break; }
    if (dua && !konf && !tp) {
      const zonaBot = o.zonaMs !== null && o.zonaMs < tutupMs;
      const olehLilin = anchor !== null && lilinE2Ok(lilin, j, { anchorHarga: anchor, volRata: o.volRata, mulaiMs }).ok;
      if (zonaBot || olehLilin) {
        konf = true;
        const e2Usd = Math.round((o.modal - e1Usd) * 100) / 100;
        tok += e2Usd / c.close; usdMasuk += e2Usd;
        e2 = zonaBot ? "zona_bot" : "lilin"; e2Menit = Math.round((tutupMs - o.pickMs) / MENIT);
        continue;
      }
    }
    const rata = usdMasuk / tok;
    const k = keputusanHargaBdy({ harga: c.close, rata, sudahTp: tp, anchorCut: dua && !konf ? anchor : null });
    if (k === "TP") { kas += PORSI_TP * tok * c.close; sisa = 1 - PORSI_TP; tp = true; }
    else if (k === "SL_IMPAS") { kas += sisa * tok * c.close; sisa = 0; keluar = "SL impas"; }
    else if (k === "CUT") { kas += sisa * tok * c.close; sisa = 0; keluar = "cut −20 % acuan"; }
  }
  const nilaiSisa = sisa * tok * akhir;
  return { masuk: true, e1Harga: e1, e2, e2Menit, tp, keluar, usdMasuk, usdKeluar: kas, nilaiSisa, pnl: kas + nilaiSisa - usdMasuk, puncakX: puncak / e1 };
}

// ---------------------------------------------------------------------------
// 2. DEPENDENSI (diganti uji)
// ---------------------------------------------------------------------------
export interface BacaanHarga { harga: number; mc: number | null }
export interface DepsBdy {
  sekarang: () => number;
  liveAktif: () => boolean;
  /** bacaan MURAH untuk banyak token (DexScreener, satu panggilan per 30 token) — pemicu saja */
  hargaBatch: (cas: string[]) => Promise<Map<string, BacaanHarga>>;
  /** bacaan TELITI satu token (penjaga harga: pool on-chain / GMGN, tanpa cache) — masuk, konfirmasi jual, END OF RUN */
  hargaTeliti: (ca: string) => Promise<BacaanHarga | null>;
  /** lilin 1 m GMGN [fromMs, toMs] (ts DETIK = waktu buka) — syarat Entry 2 duaLangkah */
  lilin1m: (ca: string, fromMs: number, toMs: number) => Promise<Candle[]>;
  beliLive: (p: PermintaanBeli) => Promise<LivePositionRow | null>;
  jualLive: (lp: LivePositionRow, fraction: number, alasan: string) => Promise<boolean>;
  batasLive: (chain: string, ca: string, tambah: boolean) => string | null;
  notify: (teks: string) => void;
}

const num = (v: unknown): number | null => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
async function hargaBatchAsli(cas: string[]): Promise<Map<string, BacaanHarga>> {
  const out = new Map<string, BacaanHarga>();
  if (!cas.length) return out;
  const fresh = await fetchPairsForTokens("solana", cas, 0); // cache 0: dua tick tidak boleh membaca payload yang sama
  for (const f of fresh) {
    if (!(f.priceUsd && f.priceUsd > 0)) continue;
    try { upsertToken(f); } catch { /* baris token hanya pelengkap (refresh-panas, penjaga harga, cek mcap quote live) */ }
    out.set(f.address, { harga: f.priceUsd, mc: f.mcapUsd && f.mcapUsd > 0 ? f.mcapUsd : null });
  }
  return out;
}
async function hargaTelitiAsli(ca: string): Promise<BacaanHarga | null> {
  const tok = getTokenByAddress("solana", ca);
  if (tok) {
    try {
      const h = await hargaIndependen(tok);
      if (h && h.harga > 0) {
        const supply = tok.mcap_usd && tok.price_usd && tok.price_usd > 0 ? tok.mcap_usd / tok.price_usd : null;
        return { harga: h.harga, mc: supply ? supply * h.harga : null };
      }
    } catch { /* lanjut GMGN */ }
  }
  try {
    const info = await fetchTokenInfo("solana", ca, 0);
    if (info?.price && info.price > 0) {
      const cs = num(((info.raw ?? {}) as Record<string, unknown>).circulating_supply);
      return { harga: info.price, mc: info.mcap ?? (cs ? info.price * cs : null) };
    }
  } catch { /* null */ }
  return null;
}
const DEPS_ASLI: DepsBdy = {
  sekarang: () => Date.now(), liveAktif, hargaBatch: hargaBatchAsli, hargaTeliti: hargaTelitiAsli,
  lilin1m: (ca, dari, sampai) => fetchKlineOpenRentang("solana", ca, "1m", dari, sampai, 0),
  beliLive, jualLive, batasLive: (c, a, tambah) => alasanBatasLive(c, a, { tambah }), notify: notifyPenting,
};
let deps: DepsBdy = DEPS_ASLI;
/** UJI SAJA: ganti sebagian dependensi. `null` = kembali ke asli. Jangan dipanggil dari bot. */
export function _pakaiDepsBdyUntukUji(d: Partial<DepsBdy> | null): void { deps = d ? { ...DEPS_ASLI, ...d } : DEPS_ASLI; }

// ---------------------------------------------------------------------------
// 3. BARIS & HITUNGAN
// ---------------------------------------------------------------------------
export interface BarisBdy {
  id: number; ca: string; sym: string | null; pesan_id: number | null; msg_id: number | null; pemicu: string | null; pada: number; dibuat: number;
  mode_masuk: "langsung" | "duaLangkah" | "level"; harga_acuan_mc: number | null; acuan_sumber: string | null; anchor_harga: number | null;
  modal_usd: number | null; harga_masuk: number | null; mc_masuk: number | null; masuk_pada: number | null; usd_masuk: number; tok_beli: number;
  e1_harga: number | null; e1_usd: number | null; e2_harga: number | null; e2_usd: number | null; e2_pada: number | null; e2_pemicu: string | null;
  e2_sinyal_pada: number | null; e2_sinyal_pemicu: string | null; e2_sinyal_pesan_id: number | null;
  status: string; tp_pada: number | null; sisa: number; realisasi_usd: number;
  harga_terakhir: number | null; harga_terakhir_pada: number | null; eor_pada: number | null; eor_pesan_id: number | null;
  keluar_pada: number | null; alasan_keluar: string | null;
  live_status: string | null; live_alasan: string | null; live_pada: number | null; live_position_id: number | null;
  live_e2_status: string | null; live_e2_alasan: string | null; live_e2_pada: number | null; live_tp_pada: number | null;
}
const baris = (id: number): BarisBdy | undefined => getDb().prepare("SELECT * FROM bdy_posisi WHERE id = ?").get(id) as BarisBdy | undefined;

/** PnL paper (USD, kotor): terealisasi + sisa × token dibeli × harga (bawaan harga terakhir) − USD masuk. 0 bila belum masuk. */
export function pnlPaperBdy(r: BarisBdy, harga: number | null = null): number {
  if (!r.harga_masuk || !(r.tok_beli > 0)) return 0;
  const h = harga ?? r.harga_terakhir ?? r.harga_masuk;
  return r.realisasi_usd + r.sisa * r.tok_beli * h - r.usd_masuk;
}
/** Anchor CUT kaki mana pun: hanya duaLangkah, belum ada konfirmasi Entry 2 (sinyal lilin/zona bot) — konfirmasi berlaku per token. */
const anchorCut = (r: BarisBdy): number | null => (r.mode_masuk === "duaLangkah" && r.e2_sinyal_pada === null ? r.anchor_harga : null);

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmtMc = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "?" : v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(2)}M` : v >= 1000 ? `$${(v / 1000).toFixed(1)}K` : `$${Math.round(v)}`;
const usd = (v: number): string => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;
const symOf = (r: { sym: string | null }): string => esc(r.sym ?? "?");
const pctTanda = (x: number): string => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))} %`;
/** MC pada harga `h` untuk baris ini (supply = MC Entry 1 ÷ harga Entry 1). */
const mcPada = (r: BarisBdy, h: number | null): number | null => (h && r.mc_masuk && r.e1_harga ? (h * r.mc_masuk) / r.e1_harga : null);

/** Hitung tick berturut yang memenuhi syarat (kv); true = cukup → bertindak. Syarat palsu mereset. */
function konfirmasi(kunci: string, syarat: boolean): boolean {
  if (!syarat) { if (kvGet(kunci)) kvSet(kunci, ""); return false; }
  const n = Number(kvGet(kunci) || 0) + 1;
  kvSet(kunci, String(n));
  return n >= TUNGGAL_KONFIRMASI;
}

// ---------------------------------------------------------------------------
// 4. SAKLAR LIVE & BELI LIVE
// ---------------------------------------------------------------------------
/** Saklar murah (tanpa efek). null = beli live boleh lanjut. */
export function saklarBdy(): string | null {
  const cfg = getConfig();
  if (!cfg.bdy.liveAktif) return "saklar live BDY mati (/bdy on)";
  if (cfg.hanyaData.aktif && !cfg.hanyaData.varianIzin.includes(VARIAN_LIVE_BDY)) return "MODE HANYA DATA aktif (BDY tidak di hanyaData.varianIzin)";
  if (cfg.hanyaData.aktif && !cfg.hanyaData.jobIzin.includes(JOB_BDY)) return `MODE HANYA DATA aktif (${JOB_BDY} tidak di hanyaData.jobIzin)`;
  if (!deps.liveAktif()) return "live GMGN mati/dijeda";
  if (!cfg.gmgnTrade.chains.includes("solana" as never)) return "solana tidak di gmgnTrade.chains";
  if (cfg.gmgnTrade.konfirmasi) return "mode konfirmasi tombol belum didukung BDY";
  return null;
}

const bdyLiveTerbuka = (): LivePositionRow[] => getDb().prepare("SELECT * FROM live_positions WHERE varian = ? AND status = 'OPEN' ORDER BY opened_at").all(VARIAN_LIVE_BDY) as LivePositionRow[];

/** Batas anti-kejar live (mekanisme beliLive yang sudah ada): MC acuan × (1 + antiKejarPct/100), ≤ mcapMaksMasukUsd bila diisi. */
export function mcapMaksBdy(acuanMc: number | null): number | undefined {
  const t = getConfig().gmgnTrade;
  if (!(acuanMc && acuanMc > 0)) return undefined; // tanpa acuan → batas umum beliLive (mcapMaksMasukUsd)
  const kejar = acuanMc * (1 + t.antiKejarPct / 100);
  return t.mcapMaksMasukUsd > 0 ? Math.min(t.mcapMaksMasukUsd, kejar) : kejar;
}

/** Entry 1 live — diputuskan SEKALI saat Entry 1 paper. Mengembalikan baris teks untuk kartu BELI. */
async function bukaLive(r: BarisBdy): Promise<string> {
  const db = getDb();
  const now = deps.sekarang();
  const s = saklarBdy();
  if (s) {
    db.prepare("UPDATE bdy_posisi SET live_status = 'MATI', live_alasan = ?, live_pada = ? WHERE id = ? AND live_status IS NULL").run(s, now, r.id);
    return `Live: ⚪ tidak (${esc(s)})`;
  }
  // KLAIM atomik — sesudah ini keputusan live pilihan ini final (tidak pernah diulang otomatis)
  if (db.prepare("UPDATE bdy_posisi SET live_status = 'KLAIM', live_pada = ? WHERE id = ? AND live_status IS NULL").run(now, r.id).changes !== 1) return "Live: sudah diputuskan";
  const tandai = (status: string, alasan: string | null, lpId: number | null = null): void => {
    db.prepare("UPDATE bdy_posisi SET live_status = ?, live_alasan = ?, live_position_id = COALESCE(?, live_position_id) WHERE id = ?").run(status, alasan?.slice(0, 300) ?? null, lpId, r.id);
  };
  const lewat = (alasan: string): string => { tandai("LEWAT", alasan); logger.info(`BDY live lewat $${r.sym ?? "?"}: ${alasan}`); return `Live: ⚪ lewat (${esc(alasan)})`; };
  const cfg = getConfig();
  const buka = bdyLiveTerbuka().length;
  const sedang = (db.prepare("SELECT COUNT(*) n FROM bdy_posisi WHERE live_status = 'KLAIM' AND id <> ? AND live_pada >= ?").get(r.id, now - KLAIM_BASI_MS) as { n: number }).n;
  if (buka + sedang >= cfg.bdy.maksTerbuka) return lewat(`posisi live BDY penuh (${buka} terbuka + ${sedang} sedang dibeli ≥ ${cfg.bdy.maksTerbuka})`);
  const acuan = r.harga_acuan_mc;
  const mcapMaks = mcapMaksBdy(acuan);
  if (mcapMaks !== undefined && r.mc_masuk && r.mc_masuk > mcapMaks) {
    return lewat(`anti-kejar: MC ${fmtMc(r.mc_masuk)} > batas ${fmtMc(mcapMaks)} (acuan ${fmtMc(acuan)} +${cfg.gmgnTrade.antiKejarPct}%${cfg.gmgnTrade.mcapMaksMasukUsd > 0 && mcapMaks === cfg.gmgnTrade.mcapMaksMasukUsd ? `, batas umum ${fmtMc(cfg.gmgnTrade.mcapMaksMasukUsd)}` : ""})`);
  }
  const batas = deps.batasLive("solana", r.ca, false);
  if (batas) return lewat(batas);
  const s2 = saklarBdy(); // baca ULANG tepat sebelum efek
  if (s2) return lewat(`saklar berubah: ${s2}`);
  const usdE1 = r.e1_usd ?? cfg.bdy.modalUsd;
  const permintaan: PermintaanBeli = {
    posId: null, chain: "solana", address: r.ca, symbol: r.sym, usd: usdE1, varian: VARIAN_LIVE_BDY,
    alasan: `ikuti Badidoyo (${r.pemicu ?? "?"}) · ${r.mode_masuk === "duaLangkah" ? "Entry 1 (1/3)" : "modal penuh"} · acuan ${fmtMc(acuan)} (${r.acuan_sumber ?? "?"}) · masuk MC ${fmtMc(r.mc_masuk)} · jual 50% di 2×, sisa SL impas, END OF RUN = habis`,
    slPct: null, tps: [], ...(mcapMaks !== undefined ? { mcapMaksUsd: mcapMaks } : {}),
  };
  try {
    const lp = await deps.beliLive(permintaan);
    if (!lp) { tandai("GAGAL", "beli live ditolak/gagal (lihat pesan LIVE)"); return "Live: ❌ beli ditolak/gagal (lihat pesan LIVE)"; }
    tandai("BELI", null, lp.id);
    return `Live: 🟢 #${lp.id} beli $${lp.usd_in.toFixed(2)} (GMGN)`;
  } catch (err) {
    // status beli TIDAK pasti (swap mungkin terkirim) → jangan pernah diulang otomatis
    tandai("PERLU_CEK", `galat: ${String(err).slice(0, 200)}`);
    logger.error({ err: String(err) }, "BDY: beli live galat");
    return `Live: 🔴 PERLU_CEK — galat saat beli (${esc(String(err).slice(0, 120))}); tidak diulang, cek wallet`;
  }
}

/** Entry 2 live — menambah ke posisi live Entry 1 (sekali, klaim atomik live_e2_status). Teks untuk kartu ENTRY 2. */
async function bukaLiveE2(r: BarisBdy): Promise<string> {
  if (!r.live_position_id) return "";
  const db = getDb();
  const now = deps.sekarang();
  const lp = getLivePosition(r.live_position_id);
  if (!lp || lp.status !== "OPEN" || lp.sisa_bps <= 0) {
    db.prepare("UPDATE bdy_posisi SET live_e2_status = 'LEWAT', live_e2_alasan = 'posisi live Entry 1 sudah tutup', live_e2_pada = ? WHERE id = ? AND live_e2_status IS NULL").run(now, r.id);
    return "Live Entry 2: ⚪ posisi live sudah tutup";
  }
  if (r.live_tp_pada !== null) {
    db.prepare("UPDATE bdy_posisi SET live_e2_status = 'LEWAT', live_e2_alasan = 'kaki live sudah TP' , live_e2_pada = ? WHERE id = ? AND live_e2_status IS NULL").run(now, r.id);
    return "Live Entry 2: ⚪ kaki live sudah TP";
  }
  if (db.prepare("UPDATE bdy_posisi SET live_e2_status = 'KLAIM', live_e2_pada = ? WHERE id = ? AND live_e2_status IS NULL").run(now, r.id).changes !== 1) return "Live Entry 2: sudah diputuskan";
  const tandai = (status: string, alasan: string | null): void => { db.prepare("UPDATE bdy_posisi SET live_e2_status = ?, live_e2_alasan = ? WHERE id = ?").run(status, alasan?.slice(0, 300) ?? null, r.id); };
  const lewat = (alasan: string): string => { tandai("LEWAT", alasan); logger.info(`BDY live Entry 2 lewat $${r.sym ?? "?"}: ${alasan}`); return `Live Entry 2: ⚪ lewat (${esc(alasan)})`; };
  const s = saklarBdy();
  if (s) return lewat(s);
  const batas = deps.batasLive("solana", r.ca, true);
  if (batas) return lewat(batas);
  const usdE2 = Math.round(((r.modal_usd ?? getConfig().bdy.modalUsd) - (r.e1_usd ?? 0)) * 100) / 100;
  if (!(usdE2 > 0)) return lewat("porsi Entry 2 = 0");
  const mcapMaks = mcapMaksBdy(r.harga_acuan_mc);
  const permintaan: PermintaanBeli = {
    posId: null, chain: "solana", address: r.ca, symbol: r.sym, usd: usdE2, varian: VARIAN_LIVE_BDY, tambahKeLpId: lp.id,
    alasan: `ikuti Badidoyo · Entry 2 (2/3) konfirmasi ${r.e2_sinyal_pemicu ?? "?"} · acuan ${fmtMc(r.harga_acuan_mc)}`,
    slPct: null, tps: [], ...(mcapMaks !== undefined ? { mcapMaksUsd: mcapMaks } : {}),
  };
  try {
    const hasil = await deps.beliLive(permintaan);
    if (!hasil) { tandai("GAGAL", "beli live Entry 2 ditolak/gagal"); return "Live Entry 2: ❌ ditolak/gagal (lihat pesan LIVE)"; }
    tandai("BELI", null);
    return `Live Entry 2: 🟢 #${lp.id} tambah $${usdE2.toFixed(2)} (total masuk $${(getLivePosition(lp.id)?.usd_in ?? hasil.usd_in).toFixed(2)})`;
  } catch (err) {
    tandai("PERLU_CEK", `galat: ${String(err).slice(0, 200)}`);
    logger.error({ err: String(err) }, "BDY: beli live Entry 2 galat");
    return `Live Entry 2: 🔴 PERLU_CEK — galat saat beli (${esc(String(err).slice(0, 120))}); tidak diulang, cek wallet`;
  }
}

/** KLAIM basi (proses berhenti di tengah beli): Entry 1 → posisi live BDY token itu ada → ditautkan; selain itu PERLU_CEK + notify sekali. */
function bereskanKlaimBasi(): void {
  const db = getDb();
  const batas = deps.sekarang() - KLAIM_BASI_MS;
  for (const b of db.prepare("SELECT * FROM bdy_posisi WHERE live_status = 'KLAIM' AND live_pada < ?").all(batas) as BarisBdy[]) {
    const lp = db.prepare("SELECT id FROM live_positions WHERE varian = ? AND status = 'OPEN' AND token_address = ? ORDER BY id LIMIT 1").get(VARIAN_LIVE_BDY, b.ca) as { id: number } | undefined;
    if (lp) { db.prepare("UPDATE bdy_posisi SET live_status = 'BELI', live_position_id = ?, live_alasan = 'klaim basi — posisi live ditemukan & ditautkan' WHERE id = ? AND live_status = 'KLAIM'").run(lp.id, b.id); continue; }
    const r = db.prepare("UPDATE bdy_posisi SET live_status = 'PERLU_CEK', live_alasan = 'klaim basi (proses berhenti sebelum hasil beli tercatat)' WHERE id = ? AND live_status = 'KLAIM'").run(b.id);
    if (r.changes === 1) deps.notify(`🔴 BDY LIVE $${symOf(b)}: proses berhenti di tengah beli Entry 1 — status tidak diketahui, TIDAK diulang. Cek wallet manual.\n<code>${b.ca}</code>`);
  }
  for (const b of db.prepare("SELECT * FROM bdy_posisi WHERE live_e2_status = 'KLAIM' AND live_e2_pada < ?").all(batas) as BarisBdy[]) {
    const r = db.prepare("UPDATE bdy_posisi SET live_e2_status = 'PERLU_CEK', live_e2_alasan = 'klaim basi (proses berhenti sebelum hasil beli tercatat)' WHERE id = ? AND live_e2_status = 'KLAIM'").run(b.id);
    if (r.changes === 1) deps.notify(`🔴 BDY LIVE $${symOf(b)}: proses berhenti di tengah beli Entry 2 — status tidak diketahui, TIDAK diulang. Cek wallet manual.\n<code>${b.ca}</code>`);
  }
}

// ---------------------------------------------------------------------------
// 5. PINDAI PESAN (kursor id badi_pesan)
// ---------------------------------------------------------------------------
const KURSOR = "bdy_kursor";
/** Pesan baru → baris MENUNGGU / acuan First Call / tanda END OF RUN / ZONA ENTRI KONFIRMASI. Kursor pertama = id terakhir. */
export function pindaiPesanBdy(): { pilih: number; eor: number; zona: number } {
  const db = getDb();
  const cfg = getConfig().bdy;
  const hasil = { pilih: 0, eor: 0, zona: 0 };
  const k = kvGet(KURSOR);
  if (k === null || k === "") {
    const m = (db.prepare("SELECT COALESCE(MAX(id), 0) m FROM badi_pesan").get() as { m: number }).m;
    kvSet(KURSOR, String(m));
    logger.info(`BDY: kursor pesan dimulai di id ${m} (riwayat tidak diputar ulang — replay: src2/alat/bdy-susul.ts)`);
    return hasil;
  }
  const rows = db.prepare(`SELECT id, pada_pesan, kanal, msg_id, pengirim, teks, ca_json, ticker, mcap_saat FROM badi_pesan
    WHERE id > ? AND COALESCE(backfill, 0) = 0 ORDER BY id LIMIT 500`).all(Number(k)) as PesanBdy[];
  if (!rows.length) return hasil;
  const now = deps.sekarang();
  for (const p of rows) {
    const a = uraiPesanBdy(p, cfg.pengirim);
    if (!a) continue;
    for (const ca of a.ca) {
      if (a.jenis === "eor") {
        hasil.eor += db.prepare("UPDATE bdy_posisi SET eor_pada = ?, eor_pesan_id = ? WHERE ca = ? AND eor_pada IS NULL").run(p.pada_pesan, p.id, ca).changes;
        continue;
      }
      if (a.jenis === "zona") {
        hasil.zona += db.prepare("UPDATE bdy_posisi SET e2_sinyal_pada = ?, e2_sinyal_pemicu = 'zona_bot', e2_sinyal_pesan_id = ? WHERE ca = ? AND mode_masuk = 'duaLangkah' AND e2_sinyal_pada IS NULL AND status IN ('MENUNGGU', 'TERBUKA')")
          .run(p.pada_pesan, p.id, ca).changes;
        continue;
      }
      if (!cfg.aktif) continue; // paper mati: tidak ada pilihan baru (posisi yang ada tetap dijaga)
      const ins = db.prepare(`INSERT OR IGNORE INTO bdy_posisi (ca, sym, pesan_id, msg_id, pemicu, pada, dibuat, mode_masuk, modal_usd, harga_acuan_mc, acuan_sumber, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MENUNGGU')`).run(ca, a.sym, p.id, p.msg_id, a.pemicu, p.pada_pesan, now, cfg.modeMasuk, cfg.modalUsd, a.acuanMc, a.acuanSumber);
      if (ins.changes === 1) { hasil.pilih++; logger.info(`BDY: pilihan baru ${a.sym ?? ca.slice(0, 6)} (${a.pemicu}, pesan ${p.msg_id}, ${cfg.modeMasuk})`); continue; }
      // sudah ada: kartu First Call yang datang sesudahnya melengkapi acuan (dan simbol) SELAMA Entry 1 belum terjadi (anchor beku saat E1)
      if (a.pemicu === "first_call" && a.acuanMc) {
        db.prepare("UPDATE bdy_posisi SET harga_acuan_mc = ?, acuan_sumber = 'first_call', sym = COALESCE(sym, ?) WHERE ca = ? AND status = 'MENUNGGU' AND COALESCE(acuan_sumber, '') <> 'first_call'").run(a.acuanMc, a.sym, ca);
        db.prepare("UPDATE bdy_posisi SET sym = COALESCE(sym, ?) WHERE ca = ?").run(a.sym, ca);
      }
    }
  }
  kvSet(KURSOR, String(rows[rows.length - 1]!.id));
  return hasil;
}

/** Pilihan 👍 Badidoyo (badi_reaksi) → baris MENUNGGU. `pada` = saat 👍 terlihat. Token yang sudah punya baris: diabaikan (satu posisi per token). */
export function pindaiReaksiBdy(): number {
  const cfg = getConfig().bdy;
  const db = getDb();
  const now = deps.sekarang();
  let n = 0;
  for (const j of bacaPilihanJempol("bdy_reaksi_kursor", db)) {
    if (!cfg.aktif) continue;
    for (const ca of j.aksi.ca) {
      const ins = db.prepare(`INSERT OR IGNORE INTO bdy_posisi (ca, sym, pesan_id, msg_id, pemicu, pada, dibuat, mode_masuk, modal_usd, harga_acuan_mc, acuan_sumber, status)
        VALUES (?, ?, ?, ?, 'jempol', ?, ?, ?, ?, ?, ?, 'MENUNGGU')`).run(ca, j.aksi.sym, j.pesanId, j.msgId, j.pada, now, cfg.modeMasuk, cfg.modalUsd, j.aksi.acuanMc, j.aksi.acuanSumber);
      if (ins.changes === 1) { n++; logger.info(`BDY: pilihan baru ${j.aksi.sym ?? ca.slice(0, 6)} (👍 Badidoyo pada pesan badidog ${j.msgId}, ${cfg.modeMasuk})`); }
    }
  }
  return n;
}

// ---------------------------------------------------------------------------
// 6. KARTU (fungsi murni)
// ---------------------------------------------------------------------------
export function teksBeliBdy(r: BarisBdy, barisLive: string): string {
  const selisih = r.harga_acuan_mc && r.mc_masuk ? ` (${pctTanda(r.mc_masuk / r.harga_acuan_mc - 1)} dari acuan)` : "";
  const acuan = r.acuan_sumber === "level" ? `level entri Badidoyo ${fmtMc(r.harga_acuan_mc)}` : r.acuan_sumber === "first_call" ? `First Call ${fmtMc(r.harga_acuan_mc)}` : r.acuan_sumber === "pesan" ? `MC di pesan ${fmtMc(r.harga_acuan_mc)}` : `MC saat masuk ${fmtMc(r.harga_acuan_mc)}`;
  const dua = r.mode_masuk === "duaLangkah";
  const acMc = r.harga_acuan_mc;
  return [
    `🟣 <b>BDY BELI $${symOf(r)}</b> · SOLANA · MC masuk ${fmtMc(r.mc_masuk)} · acuan ${acuan}${selisih} · paper ${dua ? `Entry 1 (1/3) $${(r.e1_usd ?? 0).toFixed(2)} dari $${(r.modal_usd ?? 0).toFixed(2)}` : `$${(r.e1_usd ?? 0).toFixed(2)}`}`,
    dua
      ? `Entry 2 (2/3 = $${((r.modal_usd ?? 0) - (r.e1_usd ?? 0)).toFixed(2)}) bila lilin 1 m tutup: low di MC ${fmtMc(acMc ? acMc * ZONA_BAWAH_X : null)}–${fmtMc(acMc ? acMc * ZONA_ATAS_X : null)}, hammer, volume ≥ 1,5× rata-rata — atau ZONA ENTRI KONFIRMASI badidog. Tembus MC < ${fmtMc(acMc ? acMc * CUT_X : null)} tanpa konfirmasi → cut.`
      : r.mode_masuk === "level" ? `Masuk penuh sesudah REAKSI di level Badidoyo: lilin 1 m tutup dengan low di MC ${fmtMc(acMc ? acMc * 0.84 : null)}–${fmtMc(acMc)}, hammer, volume ≥ 1,5× rata-rata.`
      : `Ikuti pilihan Badidoyo (${r.pemicu === "first_call" ? "kartu First Call" : r.pemicu === "jempol" ? "👍 pada pesan badidog" : "CA di CA grade A"}), modal penuh.`,
    `Keluar: 50 % di 2× harga masuk rata-rata${dua ? "" : ` (MC ≈ ${fmtMc(r.mc_masuk ? r.mc_masuk * TP_X : null)})`}, sisa moonbag SL impas; END OF RUN = jual habis. Tanpa SL lain, tanpa time stop.`,
    barisLive,
    `<code>${r.ca}</code>`,
  ].join("\n");
}
export function teksE2Bdy(r: BarisBdy, barisLive: string): string {
  return [
    `🟣 <b>BDY ENTRY 2 $${symOf(r)}</b> · ${r.e2_pemicu === "zona_bot" ? "ZONA ENTRI KONFIRMASI badidog" : "lilin 1 m: zona 5–20 % di bawah acuan + hammer + volume"} · MC ${fmtMc(mcPada(r, r.e2_harga))} · paper +$${(r.e2_usd ?? 0).toFixed(2)}`,
    `Masuk total $${r.usd_masuk.toFixed(2)} · rata-rata MC ${fmtMc(mcPada(r, r.harga_masuk))} → TP 50 % di MC ≈ ${fmtMc(mcPada(r, r.harga_masuk ? r.harga_masuk * TP_X : null))}, moonbag SL impas di rata-rata. Tidak ada cut lagi.`,
    ...(barisLive ? [barisLive] : []),
    `<code>${r.ca}</code>`,
  ].join("\n");
}
export function teksTpBdy(o: { sym: string | null; ca: string; kaki: string; x: number; terima: number | null; mcRata: number | null }): string {
  return [
    `💰 <b>BDY TP 2× $${esc(o.sym ?? "?")}</b> · ${o.kaki} · harga ${o.x.toFixed(2)}× masuk rata-rata${o.terima !== null ? ` · terima $${o.terima.toFixed(2)}` : ""}`,
    `Jual 50 %; sisa 50 % = moonbag, jual habis bila harga kembali ke harga masuk rata-rata${o.mcRata ? ` (MC ≈ ${fmtMc(o.mcRata)})` : ""} atau END OF RUN.`,
    `<code>${o.ca}</code>`,
  ].join("\n");
}
export function teksKeluarBdy(o: { sym: string | null; ca: string; kaki: string; alasan: string; x: number | null; pnl: number | null; masuk: number | null; kembali: number | null }): string {
  return [
    `🏁 <b>BDY KELUAR $${esc(o.sym ?? "?")}</b> · ${o.kaki} · ${esc(o.alasan)}${o.x !== null ? ` · harga ${o.x.toFixed(2)}× masuk rata-rata` : ""}`,
    o.pnl !== null ? `PnL posisi ${usd(o.pnl)}${o.masuk !== null && o.kembali !== null ? ` (masuk $${o.masuk.toFixed(2)}, kembali $${o.kembali.toFixed(2)})` : ""}` : `PnL posisi: menunggu nilai jual`,
    `<code>${o.ca}</code>`,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// 7. TICK
// ---------------------------------------------------------------------------
interface Harga { batch: Map<string, BacaanHarga>; teliti: Map<string, Promise<BacaanHarga | null>> }
function teliti(h: Harga, ca: string): Promise<BacaanHarga | null> {
  let p = h.teliti.get(ca);
  if (!p) { p = deps.hargaTeliti(ca).catch(() => null); h.teliti.set(ca, p); } // satu bacaan teliti per token per tick
  return p;
}
/** Bacaan pemicu: batch (murah); token yang tidak ada di batch → bacaan teliti. */
async function bacaan(h: Harga, ca: string): Promise<BacaanHarga | null> {
  return h.batch.get(ca) ?? (await teliti(h, ca));
}

type Keputusan = "TP" | "SL_IMPAS" | "CUT";
/**
 * Keputusan harga dua bacaan: bacaan murah memicu, bacaan teliti WAJIB memberi keputusan yang sama; dua tick berturut → keputusan
 * + harga teliti. null = tidak bertindak tick ini.
 */
async function putuskan(h: Harga, ca: string, o: { rata: number; sudahTp: boolean; anchorCut: number | null }, kunci: string): Promise<{ k: Keputusan; harga: number } | null> {
  const b = await bacaan(h, ca);
  if (!b) return null; // tak terbaca → hitungan tidak disentuh (pola liveTj)
  const k = keputusanHargaBdy({ harga: b.harga, ...o });
  if (!k) { konfirmasi(kunci, false); return null; }
  const t = await teliti(h, ca);
  if (!t) return null;
  if (keputusanHargaBdy({ harga: t.harga, ...o }) !== k) { konfirmasi(kunci, false); return null; }
  if (!konfirmasi(kunci, true)) return null;
  kvSet(kunci, "");
  return { k, harga: t.harga };
}

async function masuk(r: BarisBdy, h: Harga): Promise<void> {
  const db = getDb();
  const now = deps.sekarang();
  if (r.eor_pada) {
    db.prepare("UPDATE bdy_posisi SET status = 'TUTUP', keluar_pada = ?, alasan_keluar = 'END OF RUN sebelum masuk (tidak dibeli)', sisa = 0 WHERE id = ? AND status = 'MENUNGGU'").run(now, r.id);
    return;
  }
  if (getConfig().bdy.tungguLevel && (r.pemicu === "badidoyo" || r.pemicu === "first_call")) { await masukLevel(r, h); return; }
  const t = (await teliti(h, r.ca)) ?? h.batch.get(r.ca) ?? null;
  if (!t) return; // harga belum terbaca → dicoba lagi tick berikutnya
  const modal = r.modal_usd ?? getConfig().bdy.modalUsd;
  const e1Usd = r.mode_masuk === "duaLangkah" ? Math.round(modal * PORSI_E1 * 100) / 100 : modal;
  const tok = getTokenByAddress("solana", r.ca);
  const sym = r.sym ?? tok?.symbol ?? null;
  const supplyDb = tok?.mcap_usd && tok.price_usd && tok.price_usd > 0 ? tok.mcap_usd / tok.price_usd : null;
  const anchor = anchorHargaDari(r.harga_acuan_mc, t.harga, t.mc, supplyDb);
  const u = db.prepare(`UPDATE bdy_posisi SET status = 'TERBUKA', harga_masuk = ?, mc_masuk = ?, masuk_pada = ?, modal_usd = ?, usd_masuk = ?, tok_beli = ?,
      e1_harga = ?, e1_usd = ?, anchor_harga = ?, sisa = 1, realisasi_usd = 0, harga_terakhir = ?, harga_terakhir_pada = ?, sym = ?,
      harga_acuan_mc = COALESCE(harga_acuan_mc, ?), acuan_sumber = COALESCE(acuan_sumber, CASE WHEN ? IS NULL THEN NULL ELSE 'baca' END)
    WHERE id = ? AND status = 'MENUNGGU'`).run(t.harga, t.mc, now, modal, e1Usd, e1Usd / t.harga, t.harga, e1Usd, anchor, t.harga, now, sym, t.mc, t.mc, r.id);
  if (u.changes !== 1) return;
  const segar = baris(r.id)!;
  logger.info(`BDY paper Entry 1 $${sym ?? "?"} $${e1Usd} harga ${t.harga} MC ${fmtMc(t.mc)} (acuan ${fmtMc(segar.harga_acuan_mc)}, ${segar.mode_masuk})`);
  let barisLive: string;
  try { barisLive = await bukaLive(segar); } catch (err) { barisLive = `Live: galat ${esc(String(err).slice(0, 120))}`; logger.warn({ err: String(err) }, "BDY: bukaLive galat"); }
  deps.notify(teksBeliBdy(baris(r.id)!, barisLive));
}

/** Mode "level": tunggu pesan level Badidoyo, lalu masuk penuh pada reaksi hammer + volume di zona level (lihat 1a0). */
async function masukLevel(r: BarisBdy, h: Harga): Promise<void> {
  const db = getDb(), now = deps.sekarang(), cfg = getConfig().bdy;
  const tutup = (alasan: string) => db.prepare("UPDATE bdy_posisi SET status = 'TUTUP', keluar_pada = ?, alasan_keluar = ?, sisa = 0 WHERE id = ? AND status = 'MENUNGGU'").run(now, alasan, r.id);
  const lv = cariLevelBdy(db, r, cfg.pengirim, cfg.tungguLevelJam);
  if (!lv) { if (now - r.pada > cfg.tungguLevelJam * 3_600_000) tutup(`tanpa level entri Badidoyo ${cfg.tungguLevelJam} j (tidak dibeli)`); return; }
  if (now - lv.pada > cfg.tungguReaksiJam * 3_600_000) { tutup(`level MC ${fmtMc(lv.atas)} tanpa reaksi hammer + volume ${cfg.tungguReaksiJam} j (tidak dibeli)`); return; }
  const kCek = `bdy_lv_cek_${r.id}`;
  if (now - Number(kvGet(kCek) || 0) < JEDA_LILIN_PAPER_MS) return;
  kvSet(kCek, String(now));
  if (r.harga_acuan_mc !== lv.atas || r.acuan_sumber !== "level") {
    db.prepare("UPDATE bdy_posisi SET harga_acuan_mc = ?, acuan_sumber = 'level', mode_masuk = 'level' WHERE id = ? AND status = 'MENUNGGU'").run(lv.atas, r.id);
    logger.info(`BDY ${r.sym ?? r.ca.slice(0, 6)}: level Badidoyo MC ${fmtMc(lv.bawah)}–${fmtMc(lv.atas)} (pesan ${lv.pesanId}) → tunggu reaksi hammer + volume`);
  }
  const t = (await teliti(h, r.ca)) ?? h.batch.get(r.ca) ?? null;
  if (!t || !t.mc) return;
  const anchor = anchorHargaDari(lv.atas / ZONA_ATAS_X, t.harga, t.mc); // zona lilinE2Ok = [0,8; 0,95] × anchor = [0,84 × atas, atas]
  if (!anchor) return;
  const volRata = cfg.volRataLilin;
  const kTs = `bdy_lv_ts_${r.id}`, lastTs = Number(kvGet(kTs) || 0);
  const mulaiMs = lv.pada - volRata * MENIT;
  let lilin: Candle[];
  try { lilin = [...(await deps.lilin1m(r.ca, lastTs > 0 ? Math.max(mulaiMs, lastTs * 1000 - volRata * MENIT) : mulaiMs, now))].sort((a, b) => a.ts - b.ts); }
  catch (err) { logger.debug({ err: String(err), ca: r.ca }, "BDY level: lilin 1 m gagal"); return; }
  let reaksi: Candle | null = null, terakhir = lastTs;
  for (let i = 0; i < lilin.length; i++) {
    const c = lilin[i]!;
    if (c.ts * 1000 + MENIT > now) break;
    if (c.ts <= lastTs) continue;
    terakhir = c.ts;
    if (c.ts * 1000 < lv.pada) continue;
    if (lilinE2Ok(lilin, i, { anchorHarga: anchor, volRata, mulaiMs }).ok) { reaksi = c; break; }
  }
  if (terakhir > lastTs) kvSet(kTs, String(terakhir));
  if (!reaksi) return;
  if (t.mc > lv.atas * 1.1) { logger.info(`BDY ${r.sym ?? "?"}: reaksi di level tetapi harga sudah MC ${fmtMc(t.mc)} (> 1,1× level) — tidak dikejar`); return; }
  const modal = r.modal_usd ?? cfg.modalUsd;
  const tok = getTokenByAddress("solana", r.ca);
  const u = db.prepare(`UPDATE bdy_posisi SET status = 'TERBUKA', mode_masuk = 'level', harga_masuk = ?, mc_masuk = ?, masuk_pada = ?, modal_usd = ?, usd_masuk = ?, tok_beli = ?,
      e1_harga = ?, e1_usd = ?, anchor_harga = ?, sisa = 1, realisasi_usd = 0, harga_terakhir = ?, harga_terakhir_pada = ?, sym = COALESCE(sym, ?),
      harga_acuan_mc = ?, acuan_sumber = 'level', e2_sinyal_pada = ?, e2_sinyal_pemicu = 'level'
    WHERE id = ? AND status = 'MENUNGGU'`).run(t.harga, t.mc, now, modal, modal, modal / t.harga, t.harga, modal, anchor, t.harga, now, tok?.symbol ?? null, lv.atas, reaksi.ts * 1000 + MENIT, r.id);
  if (u.changes !== 1) return;
  logger.info(`BDY paper MASUK LEVEL $${r.sym ?? "?"} $${modal} MC ${fmtMc(t.mc)} (level ${fmtMc(lv.bawah)}–${fmtMc(lv.atas)}, reaksi lilin ${new Date(reaksi.ts * 1000).toISOString().slice(11, 16)})`);
  let barisLive: string;
  try { barisLive = await bukaLive(baris(r.id)!); } catch (err) { barisLive = `Live: galat ${esc(String(err).slice(0, 120))}`; logger.warn({ err: String(err) }, "BDY: bukaLive galat"); }
  deps.notify(teksBeliBdy(baris(r.id)!, barisLive));
}

/**
 * DETEKSI Entry 2 dari lilin 1 m (duaLangkah, TERBUKA, belum ada konfirmasi): lilin yang SUDAH TUTUP, tutup sesudah Entry 1, belum
 * pernah dinilai (kv bdy_e2_ts_<id>) → lilinE2Ok. Terpenuhi → e2_sinyal (pemicu 'lilin'); eksekusi di eksekusiE2 (tick yang sama).
 */
async function deteksiE2(r: BarisBdy, adaLive: boolean): Promise<void> {
  if (r.mode_masuk !== "duaLangkah" || r.status !== "TERBUKA" || r.e2_sinyal_pada !== null || r.eor_pada || !r.anchor_harga || !r.masuk_pada) return;
  const now = deps.sekarang();
  const kCek = `bdy_e2_cek_${r.id}`;
  if (!adaLive && now - Number(kvGet(kCek) || 0) < JEDA_LILIN_PAPER_MS) return;
  kvSet(kCek, String(now));
  const volRata = getConfig().bdy.volRataLilin;
  const kTs = `bdy_e2_ts_${r.id}`;
  const lastTs = Number(kvGet(kTs) || 0);
  const mulaiMs = Math.floor(r.pada / MENIT) * MENIT;
  const dari = lastTs > 0 ? Math.max(mulaiMs, lastTs * 1000 - volRata * MENIT) : mulaiMs;
  let lilin: Candle[];
  try { lilin = [...(await deps.lilin1m(r.ca, dari, now))].sort((a, b) => a.ts - b.ts); } catch (err) { logger.debug({ err: String(err), ca: r.ca }, "BDY: lilin 1 m gagal"); return; }
  let terakhir = lastTs;
  for (let i = 0; i < lilin.length; i++) {
    const c = lilin[i]!;
    const tutupMs = c.ts * 1000 + MENIT;
    if (tutupMs > now) break;                 // belum tutup
    if (c.ts <= lastTs) continue;             // sudah dinilai
    terakhir = c.ts;
    if (tutupMs <= r.masuk_pada) continue;    // tutup sebelum Entry 1
    const e = lilinE2Ok(lilin, i, { anchorHarga: r.anchor_harga, volRata, mulaiMs });
    if (e.ok) {
      getDb().prepare("UPDATE bdy_posisi SET e2_sinyal_pada = ?, e2_sinyal_pemicu = 'lilin' WHERE id = ? AND e2_sinyal_pada IS NULL").run(tutupMs, r.id);
      logger.info(`BDY $${r.sym ?? "?"}: konfirmasi Entry 2 lilin ${new Date(c.ts * 1000).toISOString().slice(11, 16)} (low ${c.low}, anchor ${r.anchor_harga})`);
      break;
    }
  }
  if (terakhir > lastTs) kvSet(kTs, String(terakhir));
}

/** EKSEKUSI Entry 2 paper (+ live) saat ada konfirmasi (lilin / ZONA ENTRI KONFIRMASI), market di bacaan teliti, hanya sebelum TP. */
async function eksekusiE2(r: BarisBdy, h: Harga): Promise<void> {
  if (r.mode_masuk !== "duaLangkah" || r.status !== "TERBUKA" || r.e2_sinyal_pada === null || r.e2_pada !== null || r.eor_pada) return;
  const t = (await teliti(h, r.ca)) ?? h.batch.get(r.ca) ?? null;
  if (!t) return;
  const now = deps.sekarang();
  const e2Usd = Math.round(((r.modal_usd ?? 0) - (r.e1_usd ?? 0)) * 100) / 100;
  if (!(e2Usd > 0)) return;
  const tokBaru = r.tok_beli + e2Usd / t.harga;
  const usdBaru = r.usd_masuk + e2Usd;
  const u = getDb().prepare(`UPDATE bdy_posisi SET e2_harga = ?, e2_usd = ?, e2_pada = ?, e2_pemicu = e2_sinyal_pemicu, usd_masuk = ?, tok_beli = ?, harga_masuk = ?,
      harga_terakhir = ?, harga_terakhir_pada = ? WHERE id = ? AND status = 'TERBUKA' AND e2_pada IS NULL`).run(t.harga, e2Usd, now, usdBaru, tokBaru, usdBaru / tokBaru, t.harga, now, r.id);
  if (u.changes !== 1) return;
  kvSet(`bdy_n_p_${r.id}`, ""); // rata-rata berubah → hitungan keputusan mulai ulang
  const segar = baris(r.id)!;
  let barisLive = "";
  if (segar.live_position_id && segar.live_status === "BELI") {
    try { barisLive = await bukaLiveE2(segar); } catch (err) { barisLive = `Live Entry 2: galat ${esc(String(err).slice(0, 120))}`; }
    if (segar.live_position_id) kvSet(`bdy_n_l_${segar.live_position_id}`, "");
  }
  deps.notify(teksE2Bdy(baris(r.id)!, barisLive));
}

async function keluarPaper(r: BarisBdy, h: Harga): Promise<void> {
  if (!r.harga_masuk || !(r.tok_beli > 0)) return;
  const db = getDb();
  const now = deps.sekarang();
  const hm = r.harga_masuk;
  const tutup = (harga: number, alasan: string): void => {
    const terima = r.sisa * r.tok_beli * harga;
    const u = db.prepare("UPDATE bdy_posisi SET status = 'TUTUP', sisa = 0, realisasi_usd = realisasi_usd + ?, keluar_pada = ?, alasan_keluar = ?, harga_terakhir = ?, harga_terakhir_pada = ? WHERE id = ? AND status IN ('TERBUKA', 'TP')")
      .run(terima, now, alasan, harga, now, r.id);
    if (u.changes !== 1) return;
    const s = baris(r.id)!;
    deps.notify(teksKeluarBdy({ sym: s.sym, ca: s.ca, kaki: "paper", alasan, x: harga / hm, pnl: s.realisasi_usd - s.usd_masuk, masuk: s.usd_masuk, kembali: s.realisasi_usd }));
  };
  // (c) END OF RUN → jual habis kapan pun (bacaan teliti dulu, cadangan batch)
  if (r.eor_pada) {
    const t = (await teliti(h, r.ca)) ?? h.batch.get(r.ca) ?? null;
    if (t) tutup(t.harga, "END OF RUN");
    return;
  }
  const b = await bacaan(h, r.ca);
  if (b) db.prepare("UPDATE bdy_posisi SET harga_terakhir = ?, harga_terakhir_pada = ? WHERE id = ?").run(b.harga, now, r.id);
  const d = await putuskan(h, r.ca, { rata: hm, sudahTp: r.status === "TP", anchorCut: anchorCut(r) }, `bdy_n_p_${r.id}`);
  if (!d) return;
  if (d.k === "TP") {
    const terima = PORSI_TP * r.tok_beli * d.harga;
    const u = db.prepare("UPDATE bdy_posisi SET status = 'TP', tp_pada = ?, sisa = sisa - ?, realisasi_usd = realisasi_usd + ?, harga_terakhir = ?, harga_terakhir_pada = ? WHERE id = ? AND status = 'TERBUKA'")
      .run(now, PORSI_TP, terima, d.harga, now, r.id);
    if (u.changes === 1) deps.notify(teksTpBdy({ sym: r.sym, ca: r.ca, kaki: "paper", x: d.harga / hm, terima, mcRata: mcPada(r, hm) }));
  } else if (d.k === "SL_IMPAS") {
    tutup(d.harga, "SL impas (moonbag kembali ke harga masuk rata-rata)");
  } else {
    tutup(d.harga, "cut −20 % acuan tanpa konfirmasi Entry 2");
  }
}

/** Harga masuk rata-rata kaki live = Σ USD ÷ Σ (USD ÷ harga isi) dari beli SUKSES ber-price_usd; tidak ada → null (pakai paper). */
function hargaMasukLive(lpId: number): number | null {
  const rows = getDb().prepare("SELECT usd, price_usd p FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND status = 'SUKSES' AND price_usd > 0 AND usd > 0").all(lpId) as Array<{ usd: number; p: number }>;
  if (!rows.length) return null;
  let u = 0, tok = 0;
  for (const r of rows) { u += r.usd; tok += r.usd / r.p; }
  return tok > 0 ? u / tok : null;
}

async function keluarLive(r: BarisBdy, h: Harga): Promise<void> {
  if (!r.live_position_id) return;
  const lp = getLivePosition(r.live_position_id);
  if (!lp || lp.status !== "OPEN" || lp.sisa_bps <= 0) return;
  const now = deps.sekarang();
  const kaki = `LIVE #${lp.id}`;
  const gagalSekali = (jenis: string): void => {
    const kG = `bdy_live_gagal_${lp.id}_${jenis}`;
    if (!kvGet(kG)) { kvSet(kG, String(now)); deps.notify(`⚠️ BDY ${kaki} $${symOf(r)}: jual ${jenis} gagal — dicoba lagi otomatis. Bisa jual manual: /live_jual ${lp.id} 100\n<code>${r.ca}</code>`); }
  };
  const kartuKeluar = (alasan: string, x: number | null): void => {
    const s = getLivePosition(lp.id);
    const tutup = !!s && s.status === "CLOSED";
    deps.notify(teksKeluarBdy({ sym: r.sym, ca: r.ca, kaki, alasan, x, pnl: tutup && s!.pnl_usd !== null ? s!.pnl_usd : null, masuk: s?.usd_in ?? null, kembali: s?.usd_out ?? null }));
  };
  if (r.eor_pada) {
    if (await deps.jualLive(lp, 1, `BDY_END_OF_RUN pesan badidogbot #${r.eor_pesan_id ?? "?"}`)) kartuKeluar("END OF RUN", null);
    else gagalSekali("END OF RUN");
    return;
  }
  const hm = hargaMasukLive(lp.id) ?? r.harga_masuk;
  if (!hm) return;
  const b = h.batch.get(r.ca) ?? null;
  if (b) kvSetJson(`bdy_live_x_${lp.id}`, { x: b.harga / hm, pada: now });
  const d = await putuskan(h, r.ca, { rata: hm, sudahTp: r.live_tp_pada !== null, anchorCut: anchorCut(r) }, `bdy_n_l_${lp.id}`);
  if (!d) return;
  const x = d.harga / hm;
  kvSetJson(`bdy_live_x_${lp.id}`, { x, pada: now });
  if (d.k === "TP") {
    if (await deps.jualLive(lp, PORSI_TP, `BDY_TP2X harga ${x.toFixed(2)}× harga isi live rata-rata ${hm.toPrecision(4)} · jual 50%`)) {
      getDb().prepare("UPDATE bdy_posisi SET live_tp_pada = ? WHERE id = ? AND live_tp_pada IS NULL").run(now, r.id);
      const s = getLivePosition(lp.id);
      deps.notify(teksTpBdy({ sym: r.sym, ca: r.ca, kaki, x, terima: s ? s.usd_out - lp.usd_out : null, mcRata: mcPada(r, hm) }));
    } else gagalSekali("TP 2×");
  } else {
    const alasan = d.k === "SL_IMPAS" ? "SL impas (moonbag kembali ke harga masuk rata-rata)" : "cut −20 % acuan tanpa konfirmasi Entry 2";
    if (await deps.jualLive(lp, 1, `BDY_${d.k} harga ${x.toFixed(2)}× harga isi live rata-rata ${hm.toPrecision(4)}`)) kartuKeluar(alasan, x);
    else gagalSekali(d.k === "SL_IMPAS" ? "SL impas" : "cut");
  }
}

const liveTerbukaUntuk = (r: BarisBdy): boolean => {
  if (!r.live_position_id) return false;
  const lp = getLivePosition(r.live_position_id);
  return !!lp && lp.status === "OPEN" && lp.sisa_bps > 0;
};

let jalan = false;
export async function bdyTick(): Promise<void> {
  if (jalan) return;
  jalan = true;
  try {
    pindaiPesanBdy();
    pindaiReaksiBdy();
    bereskanKlaimBasi();
    const db = getDb();
    const rows = db.prepare(`SELECT * FROM bdy_posisi WHERE status IN ('MENUNGGU', 'TERBUKA', 'TP')
      OR (live_position_id IS NOT NULL AND live_position_id IN (SELECT id FROM live_positions WHERE status = 'OPEN')) ORDER BY id`).all() as BarisBdy[];
    if (!rows.length) return;
    const h: Harga = { batch: new Map(), teliti: new Map() };
    try { h.batch = await deps.hargaBatch([...new Set(rows.map((r) => r.ca))]); } catch (err) { logger.warn({ err: String(err) }, "BDY: bacaan batch gagal — pakai bacaan teliti"); }
    for (const r0 of rows) {
      try {
        let r = r0;
        if (r.status === "MENUNGGU") { await masuk(r, h); continue; }
        if (r.status !== "TERBUKA" && r.status !== "TP") continue;
        await deteksiE2(r, liveTerbukaUntuk(r));
        r = baris(r.id)!;
        await eksekusiE2(r, h);
        await keluarPaper(baris(r.id)!, h);
      } catch (err) { logger.warn({ err: String(err), id: r0.id }, "BDY: paper gagal"); }
    }
    for (const r0 of rows) {
      const r = baris(r0.id);
      if (!r?.live_position_id) continue;
      try { await keluarLive(r, h); } catch (err) { logger.warn({ err: String(err), id: r.id }, "BDY: live gagal"); }
    }
  } finally { jalan = false; }
}

// ---------------------------------------------------------------------------
// 8. LAPORAN (/pm & /bdy)
// ---------------------------------------------------------------------------
export interface RingkasBdy { n: number; menunggu: number; terbuka: number; tp: number; tutup: number; e2: number; cut: number; realisasi: number; belum: number; liveBuka: number; liveTutup: number; livePnl: number; liveBelum: number }
/** Ringkasan PnL: paper terealisasi (posisi tutup) + belum (posisi terbuka, harga terakhir); live tutup (pnl_usd) + belum (x terakhir). */
export function ringkasBdy(): RingkasBdy {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM bdy_posisi").all() as BarisBdy[];
  const o: RingkasBdy = { n: rows.length, menunggu: 0, terbuka: 0, tp: 0, tutup: 0, e2: 0, cut: 0, realisasi: 0, belum: 0, liveBuka: 0, liveTutup: 0, livePnl: 0, liveBelum: 0 };
  for (const r of rows) {
    if (r.e2_pada) o.e2++;
    if (r.status === "MENUNGGU") { o.menunggu++; continue; }
    if (r.status === "TUTUP") { o.tutup++; if (/^cut/.test(r.alasan_keluar ?? "")) o.cut++; o.realisasi += r.realisasi_usd - r.usd_masuk; continue; }
    if (r.status === "TP") o.tp++; else o.terbuka++;
    o.belum += pnlPaperBdy(r);
  }
  for (const lp of db.prepare("SELECT * FROM live_positions WHERE varian = ?").all(VARIAN_LIVE_BDY) as LivePositionRow[]) {
    if (lp.status === "OPEN") { o.liveBuka++; o.liveBelum += pnlLiveTerbuka(lp); }
    else { o.liveTutup++; o.livePnl += lp.pnl_usd ?? 0; }
  }
  return o;
}
function pnlLiveTerbuka(lp: LivePositionRow): number {
  const x = kvGetJson<{ x: number } | null>(`bdy_live_x_${lp.id}`, null)?.x ?? 1;
  return lp.usd_out + (lp.sisa_bps / 10_000) * lp.usd_in * x - lp.usd_in - gasLivePosisi(lp.id);
}

/** Baris /pm (seperti barisPmTj). */
export function barisPmBdy(): string[] {
  const c = getConfig().bdy;
  const o = ringkasBdy();
  if (!o.n && !o.liveBuka && !o.liveTutup) return [`🟣 BDY ikuti Badidoyo (${c.modeMasuk}): paper ${c.aktif ? "🟢" : "🔴 mati"} · live ${c.liveAktif ? "🟢" : "🔴 mati"} · belum ada pilihan`];
  const s = saklarBdy();
  return [
    `🟣 BDY ikuti Badidoyo (${c.modeMasuk}, paper $${c.modalUsd}/pilihan, 50 % di 2×, sisa SL impas, END OF RUN): ${o.n} pilihan · terbuka ${o.terbuka} · sudah TP ${o.tp} · tutup ${o.tutup}${o.cut ? ` (cut ${o.cut})` : ""}${o.e2 ? ` · Entry 2 ${o.e2}` : ""}${o.menunggu ? ` · menunggu harga ${o.menunggu}` : ""} · PnL paper terealisasi ${usd(o.realisasi)} + belum ${usd(o.belum)} = ${usd(o.realisasi + o.belum)}`,
    `   live ${c.liveAktif ? (s ? `⚠️ tertahan: ${s}` : "🟢") : "🔴 mati"} (maks ${c.maksTerbuka}): terbuka ${o.liveBuka} · tutup ${o.liveTutup} PnL ${usd(o.livePnl)} · belum ≈ ${usd(o.liveBelum)} · total ${usd(o.livePnl + o.liveBelum)}`,
  ];
}

/** Teks /bdy: aturan, saklar, semua posisi paper & live (terbaru dulu), total PnL. */
export function teksBdy(maksBaris = 40): string {
  const db = getDb();
  const c = getConfig().bdy;
  const rows = db.prepare("SELECT * FROM bdy_posisi ORDER BY pada DESC, id DESC").all() as BarisBdy[];
  const s = saklarBdy();
  const kepala = [
    `🟣 BDY — ikuti pilihan Badidoyo (CA grade A / First Call / 👍 pada pesan badidog), Solana · mode ${c.modeMasuk}`,
    c.modeMasuk === "duaLangkah"
      ? `Masuk: 1/3 saat pilihan terbaca; 2/3 bila lilin 1 m tutup di zona 5–20 % di bawah acuan + hammer + volume ≥ 1,5× rata-rata ${c.volRataLilin} lilin (atau ZONA ENTRI KONFIRMASI badidog); tembus −20 % tanpa konfirmasi → cut.`
      : `Masuk: modal penuh market saat pilihan terbaca.`,
    `Keluar: 50 % di 2× harga masuk rata-rata · sisa SL impas · END OF RUN badidogbot = jual habis · tanpa SL lain / time stop.`,
    `Paper ${c.aktif ? "🟢" : "🔴 mati"} $${c.modalUsd}/pilihan · Live ${c.liveAktif ? (s ? `⚠️ tertahan: ${s}` : "🟢 MENYALA") : "🔴 mati"} $${c.modalUsd}, maks ${c.maksTerbuka} terbuka${c.liveAktif ? " · /bdy off" : " · nyalakan: /bdy on"}`,
    ...barisPmBdy(),
    "",
  ];
  const isi: string[] = [];
  for (const r of rows.slice(0, maksBaris)) {
    const x = r.harga_masuk && r.harga_terakhir ? r.harga_terakhir / r.harga_masuk : null;
    const pnl = r.status === "MENUNGGU" ? null : pnlPaperBdy(r);
    let live = "";
    if (r.live_position_id) {
      const lp = getLivePosition(r.live_position_id);
      if (lp) live = ` · live #${lp.id} $${lp.usd_in.toFixed(0)} ${lp.status === "OPEN" ? `${Math.round(lp.sisa_bps / 100)}% ≈ ${usd(pnlLiveTerbuka(lp))}` : `tutup ${usd(lp.pnl_usd ?? 0)}`}`;
    } else if (r.live_status && r.live_status !== "MATI") live = ` · live ${r.live_status}`;
    const st = r.status === "TUTUP" ? `tutup (${r.alasan_keluar ?? "?"})` : r.status === "TP" ? "TP✓ moonbag" : r.status === "TERBUKA" ? "terbuka" : "menunggu harga";
    const e = r.mode_masuk === "duaLangkah" && r.status !== "MENUNGGU" ? (r.e2_pada ? ` · E1+E2 $${r.usd_masuk.toFixed(0)}` : ` · E1 $${r.usd_masuk.toFixed(0)}`) : "";
    isi.push(`• $${r.sym ?? r.ca.slice(0, 6)} MC ${fmtMc(r.mc_masuk)}${e}${x !== null ? ` · ${x.toFixed(2)}×` : ""} · ${st}${pnl !== null ? ` · ${usd(pnl)}` : ""}${live}`);
  }
  if (rows.length > maksBaris) isi.push(`… ${rows.length - maksBaris} pilihan lebih lama tidak ditampilkan`);
  if (!rows.length) isi.push("Belum ada pilihan sejak job bdy berjalan.");
  return [...kepala, ...isi].join("\n").slice(0, 3900);
}
