// LAPORAN INSIDER / ALPHA (28 Sep 2026, perintah laptop P2 — PRIORITAS BOSS: "insider perlu ditambah pengecekan harus semakin
// banyak, kelihatannya berguna"). Dipanggil dari job `dompet-sinyal` (tiap 60 dtk, sudah di hanyaData.jobIzin) — TIDAK ada
// job baru. Semua kartu ke topik conviction, PAPER / pantauan: tidak membuka posisi, tidak menyentuh live.
//
//   c) SUSULAN — wallet INSIDER/ALPHA (atau pilihan boss) MENAMBAH / MENJUAL token yang sudah berkartu 🧬 (≤ 72 jam sesudah
//      kartu) → satu kartu ringkas per token (siapa, beli/jual, USD, MC, bersih terlihat). Maks `SUSUL_MAKS_PER_JAM` kartu/jam,
//      jeda per token 15 mnt; antrean > 2 jam dilewati. Batas data: cepat_deteksi hanya merekam BELI → JUAL Solana hanya
//      terlihat bila wallet juga ada di dt_tape/wb_tape.
//   c) RINGKASAN HARIAN (sekali sesudah 07:00 WIB) per wallet INSIDER/ALPHA/pilihan: token dibeli 24 jam, USD, MC masuk
//      rata-rata, nilai kini (bila masih dipegang), untung/rugi, jual terlihat, hit rate; + kandidat hampir lolos + paper bayangan.
//   d) PAPER BAYANGAN — SEMUA sinyal dompet_sinyal dinilai $10/sinyal tanpa batas rekening (rekening dompet_alpha habis sejak
//      27 Sep 13:46 → 44/59 baris uji_kertas "tidak_terisi", tak pernah dinilai). Dua varian: ATURAN GRUP (jalankanExit/nilaiHasil
//      uji kertas dengan tpModalX/moonbagX grup dompet_alpha) dan TAHAN 7 hari; realisasi + nilai terbuka, dengan & tanpa
//      pemenang terbesar. Harga masuk = uji_kertas (GMGN saat sinyal) / snapshot. Lilin: token_snapshots dulu; cadangan GMGN
//      1 jam ≤ BAYANGAN_MAKS_PER_GILIRAN baris tiap 5 mnt, tiap baris dinilai ulang tiap 12 jam (≤ 0,4 panggilan/mnt terburuk).
//      Penilaian basi (> 26 jam, belum selesai) → nilai terbuka 0 (konservatif).
//   e) WALLET PILIHAN BOSS (config dompetPilihan + kv `dompet_pilihan`) → kartu ⭐ bila beli ≥ minUsd ATAU bersamaan
//      (≤ jendelaMenit) dengan wallet INSIDER/ALPHA lain.
//      3 Okt 2026 (boss: "top tier trader itu wallet bagus kalo beli yang dikirim ke sana"): roster leaderboard Fomo (kv dompet_roster)
//      ikut (dompetPilihan.sertakanRoster); kartu ⭐ dikirim lewat `kirimPilihan` (topik dompetPilihan.topik, bawaan 🏆 TOP TIER), lewat
//      saringan pertama conviction bila diberikan (opsi.saring), memuat MC kini + floating + wallet bagus lain, dan anti-dobel dengan
//      kartu 🏆 jalur handle (penilaiWalletTelegram.sudahTopTier/tandaiTopTier).
//      3 Okt 2026 (satu sumber kualitas): leaderboard Fomo hanya ikut bila wallet-nya BAGUS di chain itu (vonis UNTUNG NILAI-POSISI-1);
//      kartu menulis vonis kualitas per chain wallet itu (pilihan boss tetap dikirim, vonisnya tetap ditampilkan).
//      3 Okt 2026 (temuan peninjau P1): "INSIDER/ALPHA" di kartu 🧬/⭐ kini hanya wallet ber-vonis NILAI-POSISI-1 UNTUNG di chain itu
//      (bukuPraPump.kelasDompet; dulu dompet_pnl). Kelas & skor pra-pump ditulis sebagai STATISTIK; tiap wallet memuat label vonisnya.
import type Database from "better-sqlite3";
import { gerbangBeli, tandaiKartu } from "./gerbangBeli.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { kvGetJson, kvSetJson } from "../db/database.js";
import { logger } from "../util/logger.js";
import { jalankanExit, nilaiHasil } from "./ujiKertas.js";
import { teksStatusSaringan, type HasilSaringan } from "./conviction.js";
import { penilaianDompet, type PenilaianDompet } from "./nilaiDompetChain.js";
import {
  bacaJejakBahayaDb, bahayaUntukChain, cariBahaya, daftarDompetBahaya, normBahaya, peringatanBahayaKartu, teksPeringatanBahaya, temuanBahayaDiToken, usdBahaya, type TemuanBahaya,
} from "./dompetBahaya.js";
import { barisPilihanBoss, normDompet, posisiWalletBagus, rosterBagus, rosterKandidat, sudahTopTier, suplaiDari, tambahDariBot, tandaiTopTier, teksPosisiWallet, urutPosisi, type PosisiWallet } from "./penilaiWalletTelegram.js";
import {
  AMBANG_PRA_PUMP, barisKandidat, hargaKini, hargaPada, hargaRingkas, kelasDompet, laporanKandidat, normAlamat, rataTertimbangUsd, usdRingkas,
} from "./bukuPraPump.js";

const MENIT = 60_000, JAM = 60 * MENIT, HARI = 24 * JAM;
export const SUSUL_MAKS_PER_JAM = 6;
const SUSUL_JEDA_TOKEN_MS = 15 * MENIT;
const SUSUL_KEDALUWARSA_MS = 2 * JAM;
const HARGA_BASI_MS = 12 * JAM;
const BAYANGAN_HORIZON_MS = 7 * HARI;
const BAYANGAN_ULANG_MS = 12 * JAM;
const BAYANGAN_BASI_MS = 26 * JAM;
const BAYANGAN_GILIRAN_MS = 5 * MENIT;
export const BAYANGAN_MAKS_PER_GILIRAN = 2;
const HARIAN_JAM_WIB = 7;
const MAKS_WALLET_HARIAN = 12;
const MODAL_BAYANGAN = 10;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const pendek = (w: string) => (w.length > 12 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w);
const hariWib = (ms: number) => new Date(ms + 7 * JAM).toISOString().slice(0, 10);
const jamWib = (ms: number) => new Date(ms + 7 * JAM).getUTCHours();
const simbol = (db: Database.Database, chain: string, ca: string) =>
  (db.prepare("SELECT symbol FROM tokens WHERE chain = ? AND address = ?").get(chain, ca) as { symbol: string | null } | undefined)?.symbol || ca.slice(0, 6);
const logPerJam = (kunci: string, nowMs: number) => kvGetJson<number[]>(kunci, []).filter((t) => nowMs - t < JAM);

// ---------------------------------------------------------------------------------------------------------------------
// e) WALLET PILIHAN BOSS
// ---------------------------------------------------------------------------------------------------------------------
export interface WalletPilihan { chain: string; wallet: string; label: string; minUsd: number;
  /** 3 Okt 2026: nama & kategori (🌱🔁💎⚡) dari kv; sumber 'pilihan' (boss) / 'fomo' (kv dompet_roster, leaderboard Fomo). */
  nama?: string; kategori: string; sumber: "pilihan" | "riset" | "fomo"; skor5?: number | null }

type BarisKvDompet = { chain?: string; wallet?: string; label?: string; nama?: string; kategori?: string; minUsd?: number; skor5?: number };
const daftarKvDompet = (kunci: string): BarisKvDompet[] => {
  const v = kvGetJson<unknown>(kunci, []);
  return (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v as Record<string, unknown>) : []).filter((x): x is BarisKvDompet => !!x && typeof x === "object");
};

/** Daftar pilihan: [kv `dompet_roster` bila sertakanRoster] ∪ config `dompetPilihan.wallets` ∪ kv `dompet_pilihan` (kunci `chain|wallet`;
 *  pilihan boss menimpa leaderboard). Kosong bila dimatikan. */
export function dompetPilihan(_db?: Database.Database): Map<string, WalletPilihan> {
  const cfg = getConfig().dompetPilihan;
  const out = new Map<string, WalletPilihan>();
  if (!cfg.aktif) return out;
  const tanpaFomo = (x: string | undefined) => (x ? x.replace(/\s*\(Fomo\)\s*$/i, "").trim() || x : x); // "<handle> (Fomo)" → "<handle>"
  const pasang = (w: BarisKvDompet, sumber: "pilihan" | "riset" | "fomo") => {
    if (!w?.wallet || !w.chain) return;
    const wallet = normAlamat(w.chain, w.wallet);
    const k = `${w.chain}|${wallet}`, lama = out.get(k);
    out.set(k, { chain: w.chain, wallet, label: tanpaFomo(w.label || w.nama) || lama?.label || pendek(wallet), minUsd: w.minUsd ?? lama?.minUsd ?? cfg.minUsd,
      nama: tanpaFomo(w.nama) ?? lama?.nama, kategori: w.kategori ?? lama?.kategori ?? "", sumber, skor5: w.skor5 ?? lama?.skor5 ?? null });
  };
  // leaderboard: hanya wallet yang lolos roster penilai (blokir uji.handleBlokir / fomoWallet.walletBlokir sudah dibuang di sana)
  if (cfg.sertakanRoster) for (const w of daftarKvDompet("dompet_roster")) if (w?.wallet && w.chain && rosterBagus(w.chain).has(normDompet(w.chain, w.wallet))) pasang(w, "fomo");
  // 3 Okt 2026 (boss: "Saya ga pernah pilih itu"): kv dompet_pilihan TANPA grupBoss = riset bot → hanya bila lolos roster (vonis UNTUNG)
  for (const w of daftarKvDompet("dompet_pilihan")) if (!barisPilihanBoss(w as { grupBoss?: unknown }) && w?.wallet && w.chain && rosterBagus(w.chain).has(normDompet(w.chain, w.wallet))) pasang(w, "riset");
  for (const w of [...cfg.wallets, ...daftarKvDompet("dompet_pilihan").filter((x) => barisPilihanBoss(x as { grupBoss?: unknown }))]) pasang(w, "pilihan");
  // 3 Okt 2026: wallet bahaya (kv dompet_bahaya, rugger daftar boss) tidak pernah dikartu ⭐ sebagai pilihan/wallet bagus
  const bahaya = daftarDompetBahaya(_db);
  if (bahaya.length) for (const [k, w] of out) if (cariBahaya(w.chain, w.wallet, _db, bahaya)) out.delete(k);
  return out;
}

/** Wallet INSIDER/ALPHA yang membeli bersamaan — hanya yang KINI bagus (vonis UNTUNG di chain itu); `penilaian` = label kartu. */
export interface BersamaPilihan { wallet: string; kelas: string; usd: number | null; penilaian?: PenilaianDompet | null }

/** FUNGSI MURNI: alasan kartu ⭐ atau null. */
export function alasanPilihan(o: { usd: number | null; minUsd: number; bersama: BersamaPilihan[] }): string | null {
  if ((o.usd ?? 0) >= o.minUsd) return `beli ≥ ${usdRingkas(o.minUsd)}`;
  if (o.bersama.length) return `bersamaan ${o.bersama.length} wallet bagus (INSIDER/ALPHA, untung beli sendiri di chain ini)`;
  return null;
}

export function susunKartuPilihan(o: {
  label: string; sym: string; chain: string; ca: string; wallet: string; usd: number | null; mc: number | null; ts: number; nowMs: number; alasan: string;
  kelas: string | null; skor: number | null; hitN: number | null; trialN: number | null; bersama: BersamaPilihan[];
  /** 3 Okt 2026 (opsional): identitas roster, MC kini & floating, hasil saringan, wallet bagus lain */
  nama?: string; kategori?: string; sumber?: "pilihan" | "riset" | "fomo"; mcKini?: number | null;
  saringan?: { lolos: boolean; label: string[]; umurMenit: number | null; takTerbaca?: string[]; tradersGagal?: string | null } | null;
  lain?: PosisiWallet[];
  /** 3 Okt 2026: vonis kualitas NILAI-POSISI-1 wallet ini di chain ini */
  penilaian?: PenilaianDompet | null;
  /** 3 Okt 2026: alasan wallet leaderboard lolos roster (rosterKandidat.alasanBagus) — "pilihan boss (kolIkut @h)" bila lewat pengecualian */
  alasanBagus?: string | null;
  /** 3 Okt 2026: baris "⛔ WALLET RUGGER (daftar boss) ada di token ini — …" (dompetBahaya) — tepat sesudah judul */
  peringatanBahaya?: string | null;
}): string {
  const kat = o.kategori ? ` ${o.kategori}` : "";
  const fl = o.mc && o.mcKini ? (o.mcKini / o.mc - 1) * 100 : null;
  // leaderboard yang lolos lewat pengecualian pemilik (kolIkut / topTier.tambahan) BUKAN "wallet bagus" — judul jujur
  const lewatPemilik = o.sumber === "fomo" && !o.penilaian?.bagus && !!o.alasanBagus?.startsWith("pilihan boss");
  const baris = [
    o.sumber === "riset"
      ? `🏆 TOP TIER · ⭐ <b>WALLET BAGUS ${esc(o.nama ?? o.label)}</b>${kat} (riset bot) BELI <b>$${esc(o.sym)}</b> · ${o.chain}`
      : o.sumber === "fomo"
      ? `🏆 TOP TIER · ⭐ <b>${lewatPemilik ? "PILIHAN BOSS" : "WALLET BAGUS"} ${esc(o.nama ?? o.label)}</b>${kat} (leaderboard Fomo) BELI <b>$${esc(o.sym)}</b> · ${o.chain}`
      : `🏆 TOP TIER · ⭐ <b>PILIHAN BOSS ${esc(o.label)}</b>${kat} BELI <b>$${esc(o.sym)}</b> · ${o.chain}`,
    ...(o.peringatanBahaya ? [o.peringatanBahaya] : []),
    `<i>PAPER / pantauan, bukan saran</i> · ${esc(o.alasan)}`,
    ...(o.penilaian ? [`kualitas ${o.chain}: ${esc(o.penilaian.label)}${!o.penilaian.bagus && (o.sumber === "pilihan" || lewatPemilik) ? ` · lolos sebagai ${esc(lewatPemilik ? o.alasanBagus! : "pilihan boss")}` : ""}`] : []),
    `<code>${pendek(o.wallet)}</code> ${o.usd ? usdRingkas(o.usd) : "$?"}${o.mc ? ` @MC ${usdRingkas(o.mc)}` : ""} · ${Math.round((o.nowMs - o.ts) / MENIT)} mnt lalu` +
      (o.kelas ? ` · statistik pra-pump: ${o.kelas}${o.skor !== null ? ` skor ${o.skor.toFixed(2)} (hit ${o.hitN ?? 0}/${o.trialN ?? 0}, bukan bukti untung)` : ""}` : ""),
  ];
  const umur = o.saringan?.umurMenit;
  const kini = [o.mcKini ? `MC kini ${usdRingkas(o.mcKini)}` : null, fl !== null ? `floating ${fl >= 0 ? "+" : "−"}${Math.abs(Math.round(fl))}%` : null,
    o.saringan ? (o.saringan.lolos ? teksStatusSaringan({ lolos: true, label: o.saringan.label, takTerbaca: o.saringan.takTerbaca }, 3) : "⛔ tidak lolos saringan") : null,
    umur !== null && umur !== undefined ? `umur ${umur < 120 ? `${Math.round(umur)} mnt` : `${(umur / 60).toFixed(1).replace(".", ",")} j`}` : null].filter(Boolean);
  if (kini.length) baris.push(kini.join(" · "));
  for (const b of o.bersama.slice(0, 5)) baris.push(`• bersama <b>${b.kelas}</b> <code>${pendek(b.wallet)}</code>${b.usd ? ` ${usdRingkas(b.usd)}` : ""} · ${esc(b.penilaian?.label ?? `❔ belum dinilai di ${o.chain}`)}`);
  if (o.lain?.length) { baris.push(`⭐ wallet bagus lain di token ini: ${o.lain.length}`); for (const p of urutPosisi(o.lain).slice(0, 4)) baris.push(`   ${teksPosisiWallet(p)}`); }
  if (o.saringan?.tradersGagal) baris.push(`❔ wallet bagus lain di top trader belum diketahui (top trader GMGN gagal: ${esc(o.saringan.tradersGagal)})`);
  baris.push(`<code>${o.ca}</code>`);
  return baris.join("\n");
}

export type SaringPilihan = (chain: string, ca: string, nowMs: number) => Promise<HasilSaringan>;

async function prosesPilihan(db: Database.Database, nowMs: number, kirim: (t: string) => void, saring?: SaringPilihan): Promise<number> {
  const cfg = getConfig().dompetPilihan;
  const pilihan = dompetPilihan(db);
  if (!pilihan.size) return 0;
  const jendela = cfg.jendelaMenit * MENIT;
  const sudah = kvGetJson<Record<string, number>>("dompet_pilihan_kirim", {});
  for (const k of Object.keys(sudah)) if (nowMs - sudah[k]! > 7 * HARI) delete sudah[k];
  // 3 Okt 2026 (temuan peninjau): kuota TERPISAH — pilihan boss memakai maksKartuPerJam (kv dompet_pilihan_log), leaderboard Fomo
  // maksKartuRosterPerJam (kv dompet_pilihan_log_roster); beli pilihan boss diproses lebih dulu, jadi tidak pernah tersisih roster ±80 wallet.
  let log = logPerJam("dompet_pilihan_log", nowMs);
  let logR = logPerJam("dompet_pilihan_log_roster", nowMs);
  let n = 0, nSaring = 0;
  const bersamaQ = db.prepare(`SELECT wallet, kelas, usd FROM dompet_beli_alpha WHERE chain = ? AND ca = ? AND wallet != ? AND kelas IN ('INSIDER','ALPHA')
    AND ts BETWEEN ? AND ? ORDER BY ts`);
  // SATU kueri berindeks ts (idx_dompet_beli_alpha_ts) lalu disaring Map — dulu satu kueri per wallet tanpa indeks wallet (roster ±111 wallet)
  const semua = db.prepare("SELECT chain, ca, wallet, ts, usd FROM dompet_beli_alpha WHERE ts >= ? ORDER BY ts").all(nowMs - jendela) as Array<{ chain: string; ca: string; wallet: string; ts: number; usd: number | null }>;
  const simpan = () => { kvSetJson("dompet_pilihan_kirim", sudah); kvSetJson("dompet_pilihan_log", log); kvSetJson("dompet_pilihan_log_roster", logR); };
  const antrean = semua.map((r) => ({ r, p: pilihan.get(`${r.chain}|${r.wallet}`) })).filter((x): x is { r: typeof semua[number]; p: WalletPilihan } => !!x.p)
    .sort((a, b) => Number(a.p.sumber !== "pilihan") - Number(b.p.sumber !== "pilihan") || a.r.ts - b.r.ts); // pilihan boss dulu, lalu urut waktu
  for (const { r, p } of antrean) {
    const kunci = `${p.chain}|${p.wallet}|${r.ca}`;
    if (sudah[kunci]) continue;
    // anti-dobel: beli pertama wallet ini sudah dikirim kartu 🏆 jalur handle (topTier.ts)
    if (sudahTopTier(p.chain, p.wallet, r.ca, nowMs)) { sudah[kunci] = nowMs; simpan(); continue; }
    // kelas kini dipakai: wallet yang turun kelas sesudah beli tercatat tidak dihitung "bersama"
    // 3 Okt: kelasDompet = INSIDER/ALPHA hanya bila vonis NILAI-POSISI-1 UNTUNG di chain ini; penilaiannya dibawa ke kartu
    const bersama: BersamaPilihan[] = (bersamaQ.all(p.chain, r.ca, p.wallet, r.ts - jendela, r.ts + jendela) as Array<{ wallet: string; kelas: string; usd: number | null }>)
      .map((b) => { const i = kelasDompet(p.chain, b.wallet, db); return { ...b, kelasKini: i?.kelas, penilaian: i?.penilaian ?? null }; })
      .filter((b) => b.kelasKini === "INSIDER" || b.kelasKini === "ALPHA").map(({ kelasKini: _k, ...b }) => b);
    const alasan = alasanPilihan({ usd: r.usd, minUsd: p.minUsd, bersama });
    if (!alasan) continue;
    // 13 Okt 2026: SATU gerbang beli — transaksi spam Solana (saldo wallet 0, kasus Judge), trader rugi di chain ini, honeypot RH
    const gb = await gerbangBeli({ chain: p.chain, ca: r.ca, handle: p.label ?? null, wallets: [p.wallet], sumber: "dompet" }, nowMs);
    if (!gb.lolos) { sudah[kunci] = nowMs; simpan(); continue; }
    const roster = p.sumber !== "pilihan";
    if ((roster ? logR.length : log.length) >= (roster ? cfg.maksKartuRosterPerJam : cfg.maksKartuPerJam)) continue; // kuota sumber ini penuh: menunggu (masih dalam jendela)
    // saringan pertama conviction (3 Okt 2026): token yang ditolak (rug/bundler/scam …) tidak dikartu ⭐ — hanya dihitung.
    // Maks maksSaringPerTick panggilan per tick (3 panggilan GMGN tiap saringan; job dompet-sinyal 60 dtk) — sisanya tick berikutnya.
    let s: HasilSaringan | null = null;
    if (saring) {
      if (nSaring >= cfg.maksSaringPerTick) break;
      nSaring++;
      try { s = await saring(p.chain, r.ca, nowMs); } catch (err) { logger.debug({ err: String(err), ca: r.ca }, "pilihan: saringan gagal"); }
      if (s && !s.lolos && cfg.saringan) {
        sudah[kunci] = nowMs; simpan();
        const k = `dompet_pilihan_tolak_${hariWib(nowMs)}`; kvSetJson(k, kvGetJson<number>(k, 0) + 1);
        continue;
      }
    }
    const info = kelasDompet(p.chain, p.wallet, db);
    // wallet bagus lain di token ini: roster di top trader GMGN (bila saringan jalan) + beli roster terekam bot
    const rosterB = rosterBagus(p.chain);
    const suplai = s ? s.suplai ?? suplaiDari(s.mcap, s.harga ?? null, null) : null;
    const lain = tambahDariBot(db, p.chain, r.ca, rosterB, s ? posisiWalletBagus(p.chain, rosterB, s.traders, suplai, s.harga ?? null) : [])
      .filter((x) => normDompet(p.chain, x.wallet) !== normDompet(p.chain, p.wallet));
    kirim(tandaiKartu(susunKartuPilihan({
      label: p.label, sym: simbol(db, p.chain, r.ca), chain: p.chain, ca: r.ca, wallet: p.wallet, usd: r.usd, mc: hargaPada(db, p.chain, r.ca, r.ts)?.mc ?? null,
      ts: r.ts, nowMs, alasan, kelas: info?.kelas ?? null, skor: info?.skor ?? null, hitN: info?.hitN ?? null, trialN: info?.trialN ?? null, bersama,
      nama: p.nama, kategori: p.kategori, sumber: p.sumber, mcKini: s?.mcap ?? null,
      saringan: s ? { lolos: s.lolos, label: s.label, umurMenit: s.umurMenit, takTerbaca: s.takTerbaca ?? [], tradersGagal: s.tradersGagal ?? null } : null, lain,
      penilaian: rosterKandidat(p.chain).get(normDompet(p.chain, p.wallet))?.penilaian ?? penilaianDompet(p.chain, p.wallet, db),
      alasanBagus: rosterKandidat(p.chain).get(normDompet(p.chain, p.wallet))?.alasanBagus ?? null,
      // ⛔ wallet rugger daftar boss (3 Okt 2026): top trader GMGN dari saringan (bila jalan) + beli terekam bot/degentape (DB)
      peringatanBahaya: peringatanBahayaKartu(db, p.chain, r.ca, { top: s?.traders ?? [] }),
    }), gb));
    tandaiTopTier(p.chain, p.wallet, r.ca, nowMs);
    sudah[kunci] = nowMs; n++;
    if (roster) logR = [...logR, nowMs]; else log = [...log, nowMs];
    simpan();
  }
  return n;
}

// ---------------------------------------------------------------------------------------------------------------------
// c) SUSULAN
// ---------------------------------------------------------------------------------------------------------------------
export interface BarisSusul { wallet: string; arah: "BELI" | "JUAL"; usd: number | null; mc: number | null; kelas: string | null; handle: string | null; bersihUsd: number | null;
  /** 3 Okt 2026: vonis NILAI-POSISI-1 wallet ini di chain token (label kartu) */
  penilaian?: PenilaianDompet | null }

/** FUNGSI MURNI: kartu susulan satu token. Baris per wallet+arah sudah digabung pemanggil. */
export function susunKartuSusulan(o: { sym: string; chain: string; ca: string; menitSejakKartu: number; baris: BarisSusul[];
  /** 3 Okt 2026: baris "⛔ WALLET RUGGER (daftar boss) ada di token ini — …" — tepat sesudah judul (lihat peringatanSusulan) */
  peringatanBahaya?: string | null }): string {
  const out = [
    `🧬 <b>SUSULAN $${esc(o.sym)}</b> · ${o.chain} · kartu ${o.menitSejakKartu >= 120 ? `${Math.round(o.menitSejakKartu / 60)} jam` : `${Math.round(o.menitSejakKartu)} mnt`} lalu`,
    ...(o.peringatanBahaya ? [o.peringatanBahaya] : []),
    `<i>PAPER / pantauan, bukan saran</i>`,
  ];
  for (const b of o.baris.slice(0, 8)) {
    out.push(`• <b>${b.kelas ?? "?"}</b> <code>${pendek(b.wallet)}</code>${b.handle ? ` @${esc(b.handle)}` : ""} ${b.arah === "BELI" ? "MENAMBAH" : "MENJUAL"} ` +
      `${b.usd ? usdRingkas(b.usd) : "$?"}${b.mc ? ` @MC ${usdRingkas(b.mc)}` : ""}` + (b.bersihUsd !== null ? ` · bersih terlihat ${usdRingkas(b.bersihUsd)}` : "") +
      (b.arah === "JUAL" ? " (porsi tak diketahui — jual sebagian ≠ keluar)" : "") + ` · ${esc(b.penilaian?.label ?? `❔ belum dinilai di ${o.chain}`)}`);
  }
  if (o.baris.length > 8) out.push(`… +${o.baris.length - 8} lagi`);
  out.push(`<code>${o.ca}</code>`);
  return out.join("\n");
}

/** 3 Okt 2026 (boss: wallet rugger "harus diketahui"): wallet bahaya (kv dompet_bahaya) di kartu susulan — wallet baris susulan itu sendiri
 *  (MENAMBAH/MENJUAL) + jejak DB token (dompet_beli_alpha, degentape). Peringatan HTML atau null. Tanpa jaringan, tidak melempar. */
export function peringatanSusulan(db: Database.Database, chain: string, ca: string, baris: BarisSusul[]): string | null {
  try {
    const daftar = bahayaUntukChain(chain, db);
    if (!daftar.length) return null;
    const temuan: TemuanBahaya[] = temuanBahayaDiToken(chain, { jejakDb: bacaJejakBahayaDb(db, chain, ca, daftar) }, daftar);
    for (const b of baris) {
      const e = cariBahaya(chain, b.wallet, db, daftar);
      if (!e) continue;
      const ket = b.arah === "BELI" ? `MENAMBAH ${usdBahaya(b.usd)}` : `MENJUAL ${usdBahaya(b.usd)} (porsi tak diketahui)`;
      const ada = temuan.find((t) => normBahaya(t.wallet) === e.kunci);
      if (ada) { ada.keterangan = ada.keterangan && ada.sumber.includes("kartu") ? `${ada.keterangan}, ${ket}` : ket; if (!ada.sumber.includes("kartu")) ada.sumber.push("kartu"); }
      else temuan.push({ chain, wallet: e.wallet, label: e.label, sejak: e.sejak, chainDaftar: e.chain, status: "tak-tahu", sumber: ["kartu"], nilaiKiniUsd: null, beliUsd: null, jualUsd: null, keterangan: ket });
    }
    return teksPeringatanBahaya(temuan, { html: true });
  } catch { return null; }
}

function kirimSusulan(db: Database.Database, nowMs: number, kirim: (t: string) => void): number {
  db.prepare("UPDATE dompet_susul SET dikirim = 2 WHERE dikirim = 0 AND dicatat_pada < ?").run(nowMs - SUSUL_KEDALUWARSA_MS);
  const antre = db.prepare("SELECT chain, ca, wallet, ts, arah, usd, kelas, mc FROM dompet_susul WHERE dikirim = 0 ORDER BY ts").all() as
    Array<{ chain: string; ca: string; wallet: string; ts: number; arah: "BELI" | "JUAL"; usd: number | null; kelas: string | null; mc: number | null }>;
  if (!antre.length) return 0;
  const jedaToken = kvGetJson<Record<string, number>>("dompet_susul_jeda", {});
  for (const k of Object.keys(jedaToken)) if (nowMs - jedaToken[k]! > HARI) delete jedaToken[k];
  let log = logPerJam("dompet_susul_log", nowMs);
  const perToken = new Map<string, typeof antre>();
  for (const r of antre) { const k = `${r.chain}|${r.ca}`; perToken.set(k, [...(perToken.get(k) ?? []), r]); }
  const tandai = db.prepare("UPDATE dompet_susul SET dikirim = 1 WHERE chain = ? AND ca = ? AND dikirim = 0 AND ts <= ?");
  const tKartuQ = db.prepare("SELECT ts FROM dompet_sinyal WHERE chain = ? AND ca = ?");
  const beliAwalQ = db.prepare("SELECT usd FROM dompet_beli_alpha WHERE chain = ? AND ca = ? AND wallet = ?");
  const susulQ = db.prepare("SELECT arah, SUM(usd) u FROM dompet_susul WHERE chain = ? AND ca = ? AND wallet = ? GROUP BY arah");
  let n = 0;
  for (const [k, rows] of perToken) {
    if (log.length >= SUSUL_MAKS_PER_JAM) break;
    if (nowMs - (jedaToken[k] ?? 0) < SUSUL_JEDA_TOKEN_MS) continue;
    const { chain, ca } = rows[0]!;
    // gabung per wallet + arah
    const g = new Map<string, BarisSusul>();
    for (const r of rows) {
      const kk = `${r.wallet}|${r.arah}`;
      const x = g.get(kk) ?? { wallet: r.wallet, arah: r.arah, usd: 0, mc: r.mc ?? hargaPada(db, chain, ca, r.ts)?.mc ?? null, kelas: r.kelas, handle: null, bersihUsd: null };
      x.usd = (x.usd ?? 0) + (r.usd ?? 0);
      g.set(kk, x);
    }
    for (const b of g.values()) {
      if (!b.usd) b.usd = null;
      const info = kelasDompet(chain, b.wallet, db);
      b.handle = info?.handle ?? null;
      b.penilaian = info?.penilaian ?? penilaianDompet(chain, b.wallet, db);
      const awal = (beliAwalQ.get(chain, ca, b.wallet) as { usd: number | null } | undefined)?.usd ?? 0;
      const s = susulQ.all(chain, ca, b.wallet) as Array<{ arah: string; u: number | null }>;
      const beli = awal + (s.find((x) => x.arah === "BELI")?.u ?? 0), jual = s.find((x) => x.arah === "JUAL")?.u ?? 0;
      b.bersihUsd = beli || jual ? beli - jual : null;
    }
    const tKartu = (tKartuQ.get(chain, ca) as { ts: number } | undefined)?.ts ?? rows[0]!.ts;
    kirim(susunKartuSusulan({ sym: simbol(db, chain, ca), chain, ca, menitSejakKartu: (nowMs - tKartu) / MENIT, baris: [...g.values()], peringatanBahaya: peringatanSusulan(db, chain, ca, [...g.values()]) }));
    tandai.run(chain, ca, rows[rows.length - 1]!.ts);
    jedaToken[k] = nowMs; log = [...log, nowMs]; n++;
  }
  kvSetJson("dompet_susul_jeda", jedaToken);
  kvSetJson("dompet_susul_log", log);
  return n;
}

// ---------------------------------------------------------------------------------------------------------------------
// d) PAPER BAYANGAN
// ---------------------------------------------------------------------------------------------------------------------
export interface NilaiBayangan { sym: string; modal: number; tahan: number; grupRealisasi: number; grupTerbuka: number; basi: boolean }

/** FUNGSI MURNI: nilai satu sinyal $modal. terakhirX = harga terakhir / masuk (null = basi → terbuka 0). Varian grup mengikuti
 *  nilaiHasil uji kertas: moonbag kena = keluar penuh (realisasi); TP saja = 50 % terealisasi di tpX, 50 % terbuka. */
export function nilaiSatuBayangan(o: { sym: string; terakhirX: number | null; kenaTp: boolean; kenaMoon: boolean; tpX: number; moonX: number; modal?: number }): NilaiBayangan {
  const modal = o.modal ?? MODAL_BAYANGAN;
  const tahan = o.terakhirX !== null ? modal * o.terakhirX : 0;
  if (o.kenaMoon) return { sym: o.sym, modal, tahan, grupRealisasi: modal * nilaiHasil(true, true, o.terakhirX ?? 0, o.tpX, o.moonX), grupTerbuka: 0, basi: o.terakhirX === null };
  if (o.kenaTp) return { sym: o.sym, modal, tahan, grupRealisasi: modal * 0.5 * o.tpX, grupTerbuka: modal * 0.5 * (o.terakhirX ?? 0), basi: o.terakhirX === null };
  return { sym: o.sym, modal, tahan, grupRealisasi: 0, grupTerbuka: tahan, basi: o.terakhirX === null };
}

export interface RingkasBayangan {
  n: number; tanpaHarga: number; belumDinilai: number; basi: number; modal: number; tpX: number; moonX: number;
  tahan: number; grupRealisasi: number; grupTerbuka: number;
  tanpaTerbesar: { symTahan: string; tahan: number; symGrup: string; grup: number } | null;
}
/** FUNGSI MURNI: jumlahkan; "tanpa pemenang terbesar" membuang sinyal bernilai terbesar (per varian). */
export function ringkasBayangan(v: NilaiBayangan[], o: { tanpaHarga: number; belumDinilai: number; tpX: number; moonX: number }): RingkasBayangan {
  const jml = (f: (x: NilaiBayangan) => number) => v.reduce((a, x) => a + f(x), 0);
  const grup = (x: NilaiBayangan) => x.grupRealisasi + x.grupTerbuka;
  const maksT = v.reduce<NilaiBayangan | null>((m, x) => (!m || x.tahan > m.tahan ? x : m), null);
  const maksG = v.reduce<NilaiBayangan | null>((m, x) => (!m || grup(x) > grup(m) ? x : m), null);
  return {
    n: v.length, tanpaHarga: o.tanpaHarga, belumDinilai: o.belumDinilai, basi: v.filter((x) => x.basi).length, modal: jml((x) => x.modal), tpX: o.tpX, moonX: o.moonX,
    tahan: jml((x) => x.tahan), grupRealisasi: jml((x) => x.grupRealisasi), grupTerbuka: jml((x) => x.grupTerbuka),
    tanpaTerbesar: maksT && maksG ? { symTahan: maksT.sym, tahan: jml((x) => x.tahan) - maksT.tahan, symGrup: maksG.sym, grup: jml(grup) - grup(maksG) } : null,
  };
}

const aturanGrup = () => {
  const g = getConfig().ujiKertas.grup.find((x) => x.nama === "dompet_alpha");
  return { tpX: g?.tpModalX ?? 3, moonX: g?.moonbagX ?? 3 };
};

export function paperBayangan(db: Database.Database, nowMs: number): RingkasBayangan {
  const { tpX, moonX } = aturanGrup();
  const rows = db.prepare(`SELECT s.chain, s.ca, b.harga_masuk hm, b.dinilai_sampai ds, b.kena_tp tp, b.kena_moon moon, b.harga_terakhir ht, b.selesai sel
    FROM dompet_sinyal s LEFT JOIN dompet_bayangan b ON b.chain = s.chain AND b.ca = s.ca ORDER BY s.ts`).all() as
    Array<{ chain: string; ca: string; hm: number | null; ds: number | null; tp: number | null; moon: number | null; ht: number | null; sel: number | null }>;
  const v: NilaiBayangan[] = [];
  let tanpaHarga = 0, belumDinilai = 0;
  for (const r of rows) {
    if (r.hm === null && r.ds !== null) { tanpaHarga++; continue; }
    if (r.hm === null || r.ds === null || r.ht === null) { belumDinilai++; continue; }
    const basi = !r.sel && nowMs - r.ds > BAYANGAN_BASI_MS;
    v.push(nilaiSatuBayangan({ sym: simbol(db, r.chain, r.ca), terakhirX: basi ? null : r.ht / r.hm, kenaTp: !!r.tp, kenaMoon: !!r.moon, tpX, moonX }));
  }
  return ringkasBayangan(v, { tanpaHarga, belumDinilai, tpX, moonX });
}

export function teksBayangan(r: RingkasBayangan): string {
  if (!r.n) return `Paper bayangan: belum ada sinyal ternilai (belum dinilai ${r.belumDinilai}, tanpa harga masuk ${r.tanpaHarga}).`;
  const pct = (x: number, m = r.modal) => `${x >= m ? "+" : ""}${(((x - m) / m) * 100).toFixed(0)} %`;
  const grup = r.grupRealisasi + r.grupTerbuka;
  const t = r.tanpaTerbesar;
  const m1 = r.modal - MODAL_BAYANGAN;
  return [
    `Paper bayangan (SEMUA ${r.n} sinyal ternilai, $${MODAL_BAYANGAN}/sinyal, tanpa batas rekening): modal ${usdRingkas(r.modal)}`,
    `  aturan grup (TP ${r.tpX}× / moonbag ${r.moonX}×): realisasi ${usdRingkas(r.grupRealisasi)} + terbuka ${usdRingkas(r.grupTerbuka)} = ${usdRingkas(grup)} (${pct(grup)})`,
    `  tahan 7 hari: ${usdRingkas(r.tahan)} (${pct(r.tahan)})`,
    t && m1 > 0 ? `  tanpa pemenang terbesar: aturan grup ${usdRingkas(t.grup)} (${pct(t.grup, m1)}, tanpa $${t.symGrup}) · tahan ${usdRingkas(t.tahan)} (${pct(t.tahan, m1)}, tanpa $${t.symTahan})` : "",
    `  penilaian basi > 26 jam dinilai 0: ${r.basi} · belum dinilai: ${r.belumDinilai} · tanpa harga masuk: ${r.tanpaHarga}`,
  ].filter(Boolean).join("\n");
}

/** Sumber lilin bayangan (bisa diganti uji). null = tidak boleh memanggil (kunci/ban/rank ditahan/order live) atau gagal. */
export type AmbilLilin = (chain: Chain, ca: string, dariMs: number, sampaiMs: number) => Promise<Array<{ ts: number; high: number; close: number }> | null>;
let lilinUji: AmbilLilin | null = null;
export function _pakaiLilinBayanganUntukUji(f: AmbilLilin | null): void { lilinUji = f; }

async function lilinGmgnAsli(chain: Chain, ca: string, dariMs: number, sampaiMs: number): Promise<Array<{ ts: number; high: number; close: number }> | null> {
  const [{ fetchKlineOpenRentang, kunciOpenApi, rankDitahan }, { isHostBanned }, { dataGmgnDitahan }] = await Promise.all([
    import("../collectors/gmgnOpen.js"), import("../util/http.js"), import("../util/jalurLive.js"),
  ]);
  if (!kunciOpenApi() || isHostBanned("openapi.gmgn.ai") || rankDitahan() || dataGmgnDitahan()) return null;
  return fetchKlineOpenRentang(chain, ca, "1h", dariMs, sampaiMs, 0);
}

/** Lilin [dari, sampai]: token_snapshots (gratis) dulu, cadangan GMGN 1 jam. ts dalam ms. */
async function lilinBayangan(db: Database.Database, chain: string, ca: string, dari: number, sampai: number): Promise<{ lilin: Array<{ ts: number; high: number; close: number }>; sumber: string } | null> {
  const tok = db.prepare("SELECT id FROM tokens WHERE chain = ? AND address = ?").get(chain, ca) as { id: number } | undefined;
  if (tok) {
    const sn = db.prepare("SELECT ts, price_usd h FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd > 0 ORDER BY ts").all(tok.id, dari, sampai) as Array<{ ts: number; h: number }>;
    if (sn.length) return { lilin: sn.map((x) => ({ ts: x.ts, high: x.h, close: x.h })), sumber: "snapshot" };
  }
  try {
    const l = await (lilinUji ?? lilinGmgnAsli)(chain as Chain, ca, dari, sampai);
    return l ? { lilin: l.map((c) => ({ ts: c.ts < 1e12 ? c.ts * 1000 : c.ts, high: c.high, close: c.close })), sumber: "gmgn" } : null;
  } catch (err) { logger.debug({ err: String(err), ca }, "bayangan: lilin gagal"); return null; }
}

/** Satu giliran penilaian bayangan (tiap ≥ 5 mnt): isi baris baru dari dompet_sinyal, lalu nilai ≤ 2 baris yang jatuh tempo. */
export async function bayanganTick(db: Database.Database, nowMs: number, paksa = false): Promise<number> {
  if (!paksa && nowMs - kvGetJson<number>("dompet_bayangan_giliran", 0) < BAYANGAN_GILIRAN_MS) return 0;
  kvSetJson("dompet_bayangan_giliran", nowMs);
  // baris baru: harga masuk dari uji kertas dompet_alpha (GMGN saat sinyal), cadangan snapshot terdekat
  const baru = db.prepare(`SELECT s.chain, s.ca, s.ts, u.harga_masuk hu FROM dompet_sinyal s LEFT JOIN dompet_bayangan b ON b.chain = s.chain AND b.ca = s.ca
    LEFT JOIN uji_kertas u ON u.grup = 'dompet_alpha' AND u.ca = s.ca WHERE b.ca IS NULL`).all() as Array<{ chain: string; ca: string; ts: number; hu: number | null }>;
  const ins = db.prepare("INSERT OR IGNORE INTO dompet_bayangan (chain, ca, pada, harga_masuk, sumber_masuk, dinilai_sampai) VALUES (?, ?, ?, ?, ?, ?)");
  for (const r of baru) {
    const hs = r.hu && r.hu > 0 ? null : hargaPada(db, r.chain, r.ca, r.ts);
    const hm = r.hu && r.hu > 0 ? r.hu : hs?.harga ?? null;
    // tanpa harga masuk: dinilai_sampai diisi supaya terhitung "tanpa harga" (bukan "belum dinilai") dan tidak dicoba terus
    ins.run(r.chain, r.ca, r.ts, hm, r.hu && r.hu > 0 ? "uji_kertas" : hm ? "snapshot" : null, hm ? null : nowMs);
  }
  const { tpX, moonX } = aturanGrup();
  const jatuh = db.prepare(`SELECT chain, ca, pada, harga_masuk hm, dinilai_sampai ds, puncak_x px, kena_tp tp, kena_moon moon, harga_terakhir ht FROM dompet_bayangan
    WHERE selesai = 0 AND harga_masuk > 0 AND (dinilai_sampai IS NULL OR dinilai_sampai <= ?) ORDER BY dinilai_sampai IS NOT NULL, dinilai_sampai LIMIT ?`)
    .all(nowMs - BAYANGAN_ULANG_MS, BAYANGAN_MAKS_PER_GILIRAN) as Array<{ chain: string; ca: string; pada: number; hm: number; ds: number | null; px: number | null; tp: number; moon: number; ht: number | null }>;
  const upd = db.prepare("UPDATE dompet_bayangan SET dinilai_sampai = ?, puncak_x = ?, kena_tp = ?, kena_moon = ?, harga_terakhir = ?, selesai = ?, sumber_lilin = ? WHERE chain = ? AND ca = ?");
  let n = 0;
  for (const r of jatuh) {
    const dari = r.ds ?? r.pada, sampai = Math.min(nowMs, r.pada + BAYANGAN_HORIZON_MS);
    const l = await lilinBayangan(db, r.chain, r.ca, dari, sampai);
    if (!l) continue; // GMGN tidak boleh/gagal: coba lagi giliran berikutnya (tanpa menandai)
    const st = jalankanExit({ puncakX: r.px, kenaTp: !!r.tp, kenaMoon: !!r.moon }, l.lilin.filter((c) => c.ts >= r.pada), r.hm, tpX, moonX);
    const ht = st.terakhirX !== null ? st.terakhirX * r.hm : r.ht;
    const selesai = st.kenaMoon || sampai >= r.pada + BAYANGAN_HORIZON_MS ? 1 : 0;
    upd.run(sampai, st.puncakX, st.kenaTp ? 1 : 0, st.kenaMoon ? 1 : 0, ht, selesai, l.sumber, r.chain, r.ca);
    n++;
  }
  return n;
}

// ---------------------------------------------------------------------------------------------------------------------
// c) RINGKASAN HARIAN PER WALLET
// ---------------------------------------------------------------------------------------------------------------------
export interface BarisHarianWallet {
  wallet: string; kelas: string; handle: string | null; nToken: number; usd: number; mcRata: number | null;
  /** false = wallet ini tak punya satu pun jual di dt_tape/wb_tape/rh_tape → untung/rugi TIDAK diketahui (jangan ditebak). */
  jualTerlihat: boolean;
  /** token tanpa jual terlihat: modal & nilai kini (harga kini/harga masuk); null bila tak ada harga. */
  pegangUsd: number; pegangNilai: number | null; nPegang: number;
  jualUsd: number; nJual: number; hitN: number | null; trialN: number | null;
  /** 3 Okt 2026: label vonis NILAI-POSISI-1 di chain wallet (kelas = statistik pra-pump, bukan bukti untung) */
  kualitas?: string;
}

export function susunRingkasHarian(o: { tanggal: string; kandidat: string; bayangan: string; wallet: BarisHarianWallet[]; nTanpaBeli: number }): string {
  const baris = [`📒 <b>RINGKAS HARIAN DOMPET INSIDER/ALPHA</b> · ${o.tanggal} (24 jam)`, `<i>PAPER / pantauan, bukan saran</i>`, esc(o.kandidat), esc(o.bayangan), ""];
  if (!o.wallet.length) baris.push("Tidak ada beli wallet INSIDER/ALPHA/pilihan dalam 24 jam.");
  for (const w of o.wallet.slice(0, MAKS_WALLET_HARIAN)) {
    const pnl = w.pegangNilai !== null ? w.pegangNilai - w.pegangUsd : null;
    const hasil = !w.jualTerlihat ? " · untung/rugi tak diketahui (jual wallet ini tak terlihat di tape)"
      : (w.nJual ? ` · jual terlihat ${usdRingkas(w.jualUsd)} di ${w.nJual} token` : "") +
        (w.nPegang && pnl !== null ? ` · ${w.nPegang} token tanpa jual: modal ${usdRingkas(w.pegangUsd)} → kini ≈ ${usdRingkas(w.pegangNilai)} (${pnl >= 0 ? "+" : ""}${usdRingkas(pnl)})` : "");
    baris.push(`• <b>${w.kelas}</b> <code>${pendek(w.wallet)}</code>${w.handle ? ` @${esc(w.handle)}` : ""} · ${w.nToken} token · ${usdRingkas(w.usd)}` +
      (w.mcRata ? ` · MC masuk rata-rata ${usdRingkas(w.mcRata)}` : "") + hasil + (w.trialN ? ` · hit pra-pump ${w.hitN ?? 0}/${w.trialN} (statistik)` : "") +
      (w.kualitas ? ` · ${esc(w.kualitas)}` : ""));
  }
  if (o.wallet.length > MAKS_WALLET_HARIAN) baris.push(`… +${o.wallet.length - MAKS_WALLET_HARIAN} wallet lain`);
  if (o.nTanpaBeli) baris.push(`${o.nTanpaBeli} wallet INSIDER/ALPHA tanpa beli terlihat 24 jam.`);
  baris.push(`<i>USD = beli pertama per token (dompet_beli_alpha). Nilai kini hanya untuk token TANPA jual terlihat pada wallet yang jualnya memang terekam (dt_tape/wb_tape/rh_tape); harga basi > 12 j / pool < $1K = 0</i>`);
  return baris.join("\n");
}

/** Wallet ini punya jual terekam di tape mana pun? (cepat_deteksi hanya merekam beli.) Query berindeks wallet. */
function adaJualTerekam(db: Database.Database, chain: string, wallet: string): boolean {
  if (db.prepare("SELECT 1 FROM dt_tape WHERE wallet_chain = ? AND side = 'sell' LIMIT 1").get(wallet)) return true;
  if (db.prepare("SELECT 1 FROM wb_tape WHERE chain = ? AND wallet = ? AND side = 'SELL' LIMIT 1").get(chain, wallet)) return true;
  return chain === "robinhood" && !!db.prepare("SELECT 1 FROM rh_tape WHERE lower(wallet) = ? AND side = 'sell' LIMIT 1").get(wallet.toLowerCase());
}
/** Jumlah USD jual wallet atas token sesudah `sejak` (null = tak ada jual terlihat). */
function jualSesudah(db: Database.Database, chain: string, wallet: string, ca: string, sejak: number): number | null {
  const rows = [
    ...(db.prepare("SELECT usd FROM dt_tape WHERE wallet_chain = ? AND ts >= ? AND token = ? AND side = 'sell' AND kind = 'swap'").all(wallet, sejak, ca) as Array<{ usd: number | null }>),
    ...(db.prepare("SELECT usd FROM wb_tape WHERE chain = ? AND wallet = ? AND token_address = ? AND ts_ms >= ? AND side = 'SELL'").all(chain, wallet, ca, sejak) as Array<{ usd: number | null }>),
    ...(chain === "robinhood" ? db.prepare("SELECT usd FROM rh_tape WHERE lower(wallet) = ? AND lower(token) = ? AND ts_ms >= ? AND side = 'sell'").all(wallet.toLowerCase(), ca.toLowerCase(), sejak) as Array<{ usd: number | null }> : []),
  ];
  return rows.length ? rows.reduce((a, r) => a + (r.usd ?? 0), 0) : null;
}

export function hitungHarianWallet(db: Database.Database, nowMs: number): { wallet: BarisHarianWallet[]; nTanpaBeli: number } {
  const sejak = nowMs - HARI;
  const pilihan = dompetPilihan(db);
  const daftar = new Map<string, { chain: string; wallet: string; kelas: string }>();
  for (const r of db.prepare("SELECT chain, wallet, kelas FROM dompet_skor WHERE kelas IN ('INSIDER','ALPHA')").all() as Array<{ chain: string; wallet: string; kelas: string }>) daftar.set(`${r.chain}|${r.wallet}`, r);
  for (const [k, p] of pilihan) if (!daftar.has(k)) daftar.set(k, { chain: p.chain, wallet: p.wallet, kelas: "PILIHAN" });
  const beliQ = db.prepare("SELECT ca, ts, usd FROM dompet_beli_alpha WHERE chain = ? AND wallet = ? AND ts >= ?");
  const out: BarisHarianWallet[] = [];
  let nTanpaBeli = 0;
  for (const d of daftar.values()) {
    const beli = beliQ.all(d.chain, d.wallet, sejak) as Array<{ ca: string; ts: number; usd: number | null }>;
    if (!beli.length) { nTanpaBeli++; continue; }
    const info = kelasDompet(d.chain, d.wallet, db);
    const jualTerlihat = adaJualTerekam(db, d.chain, d.wallet);
    const mcs: Array<{ usd: number | null; x: number | null }> = [];
    let usd = 0, pegangUsd = 0, pegangNilai = 0, adaNilai = false, nPegang = 0, jualUsd = 0, nJual = 0;
    for (const b of beli) {
      usd += b.usd ?? 0;
      const m = hargaPada(db, d.chain, b.ca, b.ts);
      mcs.push({ usd: b.usd, x: m?.mc ?? null });
      if (!jualTerlihat) continue;
      const j = jualSesudah(db, d.chain, d.wallet, b.ca, b.ts);
      if (j !== null) { jualUsd += j; nJual++; continue; }
      if (!m || !b.usd) continue;
      const k = hargaKini(db, d.chain, b.ca, b.ts);
      const segar = !!k && nowMs - k.tKini <= HARGA_BASI_MS && !(k.liq !== null && k.liq < AMBANG_PRA_PUMP.minLiqUsd);
      pegangUsd += b.usd; pegangNilai += segar ? b.usd * (k!.kini / m.harga) : 0; nPegang++; adaNilai = true;
    }
    out.push({
      wallet: d.wallet, kelas: pilihan.has(`${d.chain}|${d.wallet}`) ? `${d.kelas}⭐` : d.kelas, handle: info?.handle ?? pilihan.get(`${d.chain}|${d.wallet}`)?.label ?? null,
      nToken: new Set(beli.map((b) => b.ca)).size, usd, mcRata: rataTertimbangUsd(mcs), jualTerlihat,
      pegangUsd, pegangNilai: adaNilai ? pegangNilai : null, nPegang, jualUsd, nJual, hitN: info?.hitN ?? null, trialN: info?.trialN ?? null,
      kualitas: (info?.penilaian ?? penilaianDompet(d.chain, d.wallet, db)).label,
    });
  }
  return { wallet: out.sort((a, b) => b.usd - a.usd), nTanpaBeli };
}

function ringkasHarian(db: Database.Database, nowMs: number, kirim: (t: string) => void): number {
  const hari = hariWib(nowMs);
  if (jamWib(nowMs) < HARIAN_JAM_WIB || kvGetJson<string>("insider_harian_hari", "") === hari) return 0;
  kvSetJson("insider_harian_hari", hari); // tandai dulu: gagal di tengah tidak mengulang tiap menit
  const h = hitungHarianWallet(db, nowMs);
  kirim(susunRingkasHarian({ tanggal: hari, kandidat: barisKandidat(laporanKandidat(db)), bayangan: teksBayangan(paperBayangan(db, nowMs)), ...h }));
  return 1;
}

// ---------------------------------------------------------------------------------------------------------------------
// TICK (dari dompet-sinyal)
// ---------------------------------------------------------------------------------------------------------------------
/** `kirimPilihan` (3 Okt 2026) = kartu ⭐ (bawaan sama dengan `kirim`); susulan 🧬 & ringkasan harian tetap lewat `kirim` (conviction).
 *  `opsi.saring` = saringan pertama conviction untuk kartu ⭐ (tanpa → tanpa saringan, uji offline). */
export async function laporanInsiderTick(nowMs: number, db: Database.Database, kirim: (t: string) => void, kirimPilihan: (t: string) => void = kirim,
  opsi: { saring?: SaringPilihan } = {}): Promise<{ susulan: number; pilihan: number; bayangan: number; harian: number }> {
  const susulan = kirimSusulan(db, nowMs, kirim);
  const pilihan = await prosesPilihan(db, nowMs, kirimPilihan, opsi.saring);
  const bayangan = await bayanganTick(db, nowMs);
  const harian = ringkasHarian(db, nowMs, kirim);
  return { susulan, pilihan, bayangan, harian };
}

/** CLI / perintah: teks ringkasan harian sekarang (tanpa mengirim, tanpa menandai). */
export function teksRingkasHarianSekarang(nowMs = Date.now(), db: Database.Database): string {
  const h = hitungHarianWallet(db, nowMs);
  return susunRingkasHarian({ tanggal: hariWib(nowMs), kandidat: barisKandidat(laporanKandidat(db)), bayangan: teksBayangan(paperBayangan(db, nowMs)), ...h });
}
