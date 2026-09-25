// ============================================================================
// VARIAN LIVE CV — kartu CONVICTION Solana dengan uang nyata (24 Sep 2026). SAKLAR BAKU MATI (gmgnTrade.cv.aktif).
//
// Dasar: backtest docs/riset/skrip/konviksi-bt/HASIL.md (+ HASIL-PROBE/-KOLJUAL/-KEJAR): masuk di harga kartu, tahan tanpa
// stop sampai 3× → matang +73 %/posisi; stop, potong cepat, dan ikut jual KOL semuanya memperburuk. Kembar paper yang sudah
// berjalan = ujiKertas grup "conv_kartu3x" (dicatat convictionTick untuk kartu yang sama, harga GMGN saat kartu).
//
// ── MASUK ─────────────────────────────────────────────────────────────────────────────────────────────────────────
//   convictionTick mengirim kartu → cvSetelahKartu(). Urutan gerbang (murah → mahal, TIDAK ada efek sebelum klaim):
//     1. saklar: cv.aktif, !hanyaData.aktif, liveAktif() (gmgnTrade.aktif & tidak dijeda), chain ∈ cv.chains ∩ gmgnTrade.chains,
//        !gmgnTrade.konfirmasi (tombol konfirmasi belum didukung CV → tidak beli) — gagal = diam, tanpa baris.
//     2. KLAIM atomik: INSERT OR IGNORE live_cv (UNIQUE chain+ca) → maks SATU keputusan beli per token, selamanya; tick ganda,
//        restart, atau kartu ulang untuk token yang sama berhenti di sini.
//     3. kartu ulang: kembar paper sudah tercatat di kartu SEBELUMNYA (harga paper lama) → LEWAT (live = kembar paper).
//     4. rem CV (rugi terealisasi + belum ≤ −batasRugiTotalUsd → cv.aktif dimatikan + notify), maksPosisi CV (termasuk klaim yang
//        sedang berjalan), batas & rem UMUM live (alasanBatasLive: maks posisi total/chain, beli per jam, rem harian/7 hari chain).
//     5. saklar dibaca ULANG, lalu beliLive() — jalur eksekusi yang SAMA dengan varian lain (honeypot/pajak segar, mcap, likuiditas,
//        top-10, rute, gas, quote rugi, saldo). posId null → gerbang v2/anti-kejar-trader (butuh posisi paper) tidak berlaku.
//
// ── KELUAR (tanpa stop) ─────────────────────────────────────────────────────────────────────────────────────────────
//   Order kondisi GMGN ditempel ke swap beli (kondisiPengaman cabang CV, relatif ke harga beli live, jalan walau bot mati):
//     profit_stop +(tpModalX−1)×100 % jual 1/tpModalX (= modal kembali), profit_stop +(moonbagX−1)×100 % jual 100 % sisa;
//     trailing hanya bila cv.moonbagTrailingPct diisi. TIDAK ada loss_stop.
//   Bot (cvTick, 30 dtk) = CADANGAN + horizon: saldo token on-chain DIBACA (tanpa menulis — pembukuan penjualan GMGN tetap satu
//   penulis, rekonsiliasiPosisiLive di liveTick, supaya usd_out tidak tercatat ganda), lalu bila harga ≥ target pada DUA tick
//   berturut dan saldo belum berkurang → GMGN gagal → bot menjual sendiri (TP modal: order GMGN lalu dibatalkan, sisa dipegang
//   bot). Hari ke-7 sejak beli → jual 100 % sisa (= nilai akhir hari ke-7 kembar paper).
//
// ── EKSEKUTOR (24 Sep 2026) ───────────────────────────────────────────────────────────────────────────────────────
//   gmgnTrade.cv.eksekutor: "gmgn" (baku, jalur di atas tidak berubah) | "jupiter" (src2/dagang/eksekutorJupiter.ts: swap dari
//   wallet sendiri, dibukukan ke live_positions/live_trades yang sama; TANPA order di server → TP 3× dijual bot sesudah 2 tick,
//   moonbag/hari ke-7 sama; batalkanPengaman GMGN tidak dipanggil; saldo = wallet Jupiter) | "jupiter-simulasi" (gerbang yang
//   sama + simulateTransaction, TIDAK mengirim; klaim ditandai SIMULASI). Beli PERLU_CEK Jupiter dituntaskan pulihkanJupiter()
//   di awal cvTick.
//
// Dependensi jaringan/eksekusi lewat `deps` supaya uji (src2/alat/uji-live-cv.ts) berjalan tanpa jaringan & tanpa order.
// ============================================================================
import { getConfig, saveConfig, type Config } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getLivePosition, gasLivePosisi, type LivePositionRow } from "../db/live.js";
import { getTokenByAddress } from "../db/repos.js";
import type { Chain } from "../collectors/types.js";
import { fetchTokenInfo } from "../collectors/gmgnOpen.js";
import { notifyPenting as notify } from "../events.js"; // uang nyata / laporan profit → tetap masuk chat utama mode ringkas
import { logger } from "../util/logger.js";
import { alasanBatasLive, batalkanPengamanServer, beliLive, jualLive, liveAktif, porsiSaldoLive, posisiJupiter, VARIAN_LIVE_CV, type PermintaanBeli } from "./eksekutorLive.js";
import { beliJupiter, pulihkanJupiter, simulasiBeliJupiter } from "./eksekutorJupiter.js";
import { modeEksekutorCv } from "./jupiterSolana.js";
import { kunciApiTrade } from "./gmgnTrade.js";
import { hargaIndependen } from "./penjagaHarga.js";
import { desimalMintSolanaRpc } from "./solanaRpc.js";
import { dalamJamWib } from "../belajar/conviction.js";

// Kembar paper = aturan yang TERBUKTI di backtest (konviksi-bt c_tp3: jual SEMUA di 3×, tanpa stop, horizon 7 hari) — direktur 24 Sep.
export const GRUP_KEMBAR_CV = "conv_kartu3x_semua";
export const HORIZON_CV_MS = 7 * 86_400_000;          // = TUJUH_HARI ujiKertas
const MOONBAG_X_BAWAAN = 14;                          // bila grup kembar tidak ada di config
const KLAIM_BASI_MS = 10 * 60_000;                    // KLAIM tanpa hasil > 10 mnt = proses berhenti di tengah beli
const TUNGGAL_KONFIRMASI = 2;                         // tick berturut di atas target sebelum bot menjual sendiri
const SISA_TP1_BPS = 7_500;                           // sisa ≤ 75 % = TP modal sudah terjual (GMGN 33 % atau bot)

// ---------------------------------------------------------------------------
// Dependensi (diganti uji)
// ---------------------------------------------------------------------------
export interface DepsCv {
  sekarang: () => number;
  liveAktif: () => boolean;
  adaKunciApi: () => boolean;
  beliLive: (p: PermintaanBeli) => Promise<LivePositionRow | null>;
  /** eksekutor "jupiter": beli lewat Jupiter (melempar bila status tidak pasti → PERLU_CEK) */
  beliJupiter: (p: PermintaanBeli) => Promise<LivePositionRow | null>;
  /** eksekutor "jupiter-simulasi": gerbang + simulateTransaction, tanpa kirim */
  simulasiBeli: (p: PermintaanBeli) => Promise<{ ok: boolean; ringkas: string }>;
  /** tuntaskan order Jupiter JUP_KIRIM/PERLU_CEK dari signature */
  pulihkanJupiter: () => Promise<number>;
  /** posisi ini dibeli lewat Jupiter (wallet sendiri, tanpa order GMGN)? */
  posisiJupiter: (lpId: number) => boolean;
  jualLive: (lp: LivePositionRow, fraction: number, alasan: string) => Promise<boolean>;
  /** porsi token yang masih di wallet (0–1), HANYA baca; null = tak terbaca */
  porsiSaldo: (lp: LivePositionRow) => Promise<number | null>;
  batalkanPengaman: (lp: LivePositionRow) => Promise<void>;
  hargaKini: (chain: string, ca: string) => Promise<number | null>;
  desimal: (chain: string, ca: string) => Promise<number | null>;
  batasLive: (chain: string, ca: string) => string | null;
  simpanConfig: (c: Config) => void;
  notify: (teks: string) => void;
}

async function hargaKiniAsli(chain: string, ca: string): Promise<number | null> {
  const tok = getTokenByAddress(chain, ca);
  if (tok) { try { const h = await hargaIndependen(tok); if (h && h.harga > 0) return h.harga; } catch { /* lanjut */ } }
  try { const info = await fetchTokenInfo(chain as Chain, ca, 15_000); if (info?.price && info.price > 0) return info.price; } catch { /* null */ }
  return null;
}
async function desimalAsli(chain: string, ca: string): Promise<number | null> {
  if (chain !== "solana") return 18;
  const c = kvGet(`sol_desimal_${ca}`);
  if (c !== null && c !== "" && Number.isInteger(Number(c))) return Number(c);
  const d = await desimalMintSolanaRpc(ca).catch(() => null);
  if (d !== null) kvSet(`sol_desimal_${ca}`, String(d));
  return d;
}
const DEPS_ASLI: DepsCv = {
  sekarang: () => Date.now(), liveAktif, adaKunciApi: () => !!kunciApiTrade(), beliLive, beliJupiter, simulasiBeli: simulasiBeliJupiter, pulihkanJupiter, posisiJupiter, jualLive, porsiSaldo: porsiSaldoLive,
  batalkanPengaman: batalkanPengamanServer, hargaKini: hargaKiniAsli, desimal: desimalAsli, batasLive: alasanBatasLive, simpanConfig: (c) => { saveConfig(c); }, notify,
};
let deps: DepsCv = DEPS_ASLI;
/** UJI SAJA: ganti sebagian dependensi (eksekusi di-mock). `null` = kembali ke asli. Jangan dipanggil dari bot. */
export function _pakaiDepsCvUntukUji(d: Partial<DepsCv> | null): void { deps = d ? { ...DEPS_ASLI, ...d } : DEPS_ASLI; }

// ---------------------------------------------------------------------------
// Aturan exit (murni) & keadaan
// ---------------------------------------------------------------------------
export interface AturanCv { tpX: number; tpPorsi: number; moonX: number; trailingPct: number | null }
export function aturanCv(): AturanCv {
  const cv = getConfig().gmgnTrade.cv;
  const g = getConfig().ujiKertas.grup.find((x) => x.nama === GRUP_KEMBAR_CV);
  // grup kembar dengan moonbagX ≤ tpModalX = "jual semua di TP" (sama dengan backtest); selain itu jual 1/tpX (modal kembali) + moonbag
  const semua = !!g && g.moonbagX <= cv.tpModalX;
  return { tpX: cv.tpModalX, tpPorsi: semua ? 1 : 1 / cv.tpModalX, moonX: semua ? cv.tpModalX : (g?.moonbagX ?? MOONBAG_X_BAWAAN), trailingPct: cv.moonbagTrailingPct };
}
/** Order TP untuk beliLive/kondisiPengaman (persen naik dari harga beli live; porsi dari sisa yang dipegang). */
export function tpsCv(a: AturanCv): Array<{ naikPct: number; jualPorsi: number }> {
  if (a.tpPorsi >= 1 || a.moonX <= a.tpX) return [{ naikPct: (a.tpX - 1) * 100, jualPorsi: 1 }];
  return [{ naikPct: (a.tpX - 1) * 100, jualPorsi: a.tpPorsi }, { naikPct: (a.moonX - 1) * 100, jualPorsi: 1 }];
}

/** FUNGSI MURNI: nilai kembar paper per 1 modal dengan PORSI TP tertentu (paper ujiKertas memakai 0,5; live CV 1/tpX). */
export function nilaiKembar(kenaTp: boolean, kenaMoon: boolean, terakhirX: number, tpX: number, moonX: number, porsi: number): number {
  if (kenaMoon) return porsi * tpX + (1 - porsi) * moonX;
  if (kenaTp) return porsi * tpX + (1 - porsi) * terakhirX;
  return terakhirX;
}

/** Harga isi NYATA posisi live: usd masuk ÷ token diterima (desimal mint); cadangan price_usd laporan GMGN. */
async function hargaIsi(lp: LivePositionRow): Promise<number | null> {
  const k = `live_cv_isi_${lp.id}`;
  const c = Number(kvGet(k) ?? NaN);
  if (Number.isFinite(c) && c > 0) return c;
  const tr = getDb().prepare("SELECT token_amount, price_usd FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND status = 'SUKSES' ORDER BY id LIMIT 1").get(lp.id) as { token_amount: string | null; price_usd: number | null } | undefined;
  let h: number | null = null;
  if (tr?.token_amount && lp.usd_in > 0) {
    const des = await deps.desimal(lp.chain, lp.token_address);
    const jml = Number(String(tr.token_amount).split(".")[0]);
    if (des !== null && Number.isFinite(jml) && jml > 0) h = lp.usd_in / (jml / 10 ** des);
  }
  if (!(h && h > 0) && tr?.price_usd && tr.price_usd > 0) h = tr.price_usd;
  if (h && h > 0) kvSet(k, String(h));
  return h && h > 0 ? h : null;
}

const cvTerbuka = (): LivePositionRow[] => getDb().prepare("SELECT * FROM live_positions WHERE varian = ? AND status = 'OPEN' ORDER BY opened_at").all(VARIAN_LIVE_CV) as LivePositionRow[];

/**
 * PnL CV total sejak titik rem terakhir (kv live_cv_rem_sejak): terealisasi (posisi tutup) + belum terealisasi (posisi terbuka,
 * pada kelipatan harga terakhir yang dibaca cvTick; belum pernah dibaca = dinilai di harga isi). Satuan USD, sudah dikurangi gas.
 */
export function pnlCvTotal(): { terealisasi: number; belum: number; total: number; nTutup: number; nBuka: number } {
  const db = getDb();
  const sejak = Number(kvGet("live_cv_rem_sejak") ?? 0);
  const tutup = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(pnl_usd), 0) pnl FROM live_positions WHERE varian = ? AND status = 'CLOSED' AND opened_at >= ?").get(VARIAN_LIVE_CV, sejak) as { n: number; pnl: number };
  let belum = 0, nBuka = 0;
  for (const lp of cvTerbuka()) {
    if (lp.opened_at < sejak) continue;
    nBuka++;
    const x = kvGetJson<{ x: number } | null>(`live_cv_x_${lp.id}`, null)?.x ?? 1;
    belum += lp.usd_out + (lp.sisa_bps / 10_000) * lp.usd_in * x - lp.usd_in - gasLivePosisi(lp.id);
  }
  return { terealisasi: tutup.pnl, belum, total: tutup.pnl + belum, nTutup: tutup.n, nBuka };
}

/** Rem CV: total ≤ −batas → cv.aktif dimatikan (config), titik rem baru dicatat, notify. Mengembalikan alasan atau null. */
export function remCv(): string | null {
  const cfg = getConfig();
  const cv = cfg.gmgnTrade.cv;
  const p = pnlCvTotal();
  if (p.total > -cv.batasRugiTotalUsd) return null;
  const alasan = `rugi live conviction $${(-p.total).toFixed(2)} (terealisasi ${p.terealisasi.toFixed(2)}, belum ${p.belum.toFixed(2)}) ≥ batas $${cv.batasRugiTotalUsd}`;
  if (cv.aktif) {
    cfg.gmgnTrade.cv.aktif = false;
    deps.simpanConfig(cfg);
    // titik baru: bila pemilik menyalakan lagi sesudah meninjau, anggaran rugi dihitung dari nol (posisi lama tetap dijaga exit-nya)
    kvSet("live_cv_rem_sejak", String(deps.sekarang() + 1));
    deps.notify(`⛔ REM LIVE CONVICTION: ${alasan}. Saklar gmgnTrade.cv.aktif DIMATIKAN otomatis — tidak ada beli conviction baru. Posisi live conviction terbuka tetap dijaga (TP/moonbag/hari ke-7). Nyalakan lagi hanya setelah ditinjau pemilik.`);
    logger.warn(`CV: live dimatikan — ${alasan}`);
  }
  return alasan;
}

// ---------------------------------------------------------------------------
// MASUK
// ---------------------------------------------------------------------------
export interface KartuCv { chain: string; ca: string; symbol: string | null; kartuPada: number; alasan: string }

/** Saklar murah (tanpa efek). null = boleh lanjut. */
export function saklarCv(chain: string): string | null {
  const cfg = getConfig();
  const cv = cfg.gmgnTrade.cv;
  if (!cv.aktif) return "saklar cv mati";
  // MODE HANYA DATA: live conviction hanya boleh bila pemilik mencantumkan "CV" di hanyaData.varianIzin (varian lain tetap mati)
  if (cfg.hanyaData.aktif && !cfg.hanyaData.varianIzin.includes("CV")) return "MODE HANYA DATA aktif";
  if (!deps.liveAktif()) return "live mati/dijeda";
  if (!cv.chains.includes(chain as never)) return `chain ${chain} bukan chain CV`;
  if (!cfg.gmgnTrade.chains.includes(chain as never)) return `chain ${chain} tidak di gmgnTrade.chains`;
  if (cfg.gmgnTrade.konfirmasi) return "mode konfirmasi tombol belum didukung CV";
  // JAM WIB (24 Sep, docs/riset/skrip/konviksi-bt/HASIL-JAM-TAMBAH.md): null = semua jam, perilaku baku tidak berubah.
  if (!dalamJamWib(deps.sekarang(), cv.jamWib)) return "di luar jam";
  return null;
}

function tandai(id: number, status: string, alasan: string | null, lpId: number | null = null): void {
  getDb().prepare("UPDATE live_cv SET status = ?, alasan = ?, live_position_id = COALESCE(?, live_position_id) WHERE id = ?").run(status, alasan?.slice(0, 300) ?? null, lpId, id);
}

/**
 * Kartu conviction baru → beli live CV bila semua gerbang lolos. Mengembalikan hasil ringkas (untuk log & uji).
 * Idempoten: klaim UNIQUE (chain, ca) sebelum efek apa pun.
 */
export async function cvSetelahKartu(k: KartuCv): Promise<{ hasil: "diam" | "sudah" | "lewat" | "beli" | "gagal"; alasan: string | null }> {
  const s = saklarCv(k.chain);
  if (s) return { hasil: "diam", alasan: s };
  const db = getDb();
  const cv = getConfig().gmgnTrade.cv;
  const now = deps.sekarang();
  const klaim = db.prepare("INSERT OR IGNORE INTO live_cv (chain, ca, symbol, kartu_pada, pada, status, usd, uji_grup) VALUES (?, ?, ?, ?, ?, 'KLAIM', ?, ?)")
    .run(k.chain, k.ca, k.symbol, k.kartuPada, now, cv.modalUsd, GRUP_KEMBAR_CV);
  if (klaim.changes !== 1) return { hasil: "sudah", alasan: "token ini sudah pernah diputuskan CV" };
  const id = Number(klaim.lastInsertRowid);
  const lewat = (alasan: string) => {
    tandai(id, "LEWAT", alasan);
    logger.info(`CV lewat $${k.symbol ?? "?"} ${k.ca.slice(0, 8)}…: ${alasan}`);
    return { hasil: "lewat" as const, alasan };
  };
  try {
    // kembar paper: kartu ULANG (paper sudah mencatat token ini di kartu sebelumnya, harga lama) → live bukan kembar lagi
    const lama = db.prepare("SELECT pada FROM uji_kertas WHERE grup = ? AND chain = ? AND ca = ? AND pada < ?").get(GRUP_KEMBAR_CV, k.chain, k.ca, k.kartuPada - 60_000) as { pada: number } | undefined;
    if (lama) return lewat("kartu ulang — kembar paper sudah tercatat di kartu sebelumnya");
    const rem = remCv();
    if (rem) return lewat(`rem CV: ${rem}`);
    const sedang = (db.prepare("SELECT COUNT(*) n FROM live_cv WHERE status = 'KLAIM' AND id <> ? AND pada >= ?").get(id, now - KLAIM_BASI_MS) as { n: number }).n;
    const buka = cvTerbuka().length;
    if (buka + sedang >= cv.maksPosisi) return lewat(`posisi CV penuh (${buka} terbuka + ${sedang} sedang dibeli ≥ ${cv.maksPosisi})`);
    const batas = deps.batasLive(k.chain, k.ca);
    if (batas) return lewat(batas);
    // baca ULANG saklar tepat sebelum efek (pemilik bisa mematikan di antara kartu & beli)
    const s2 = saklarCv(k.chain);
    if (s2) return lewat(`saklar berubah: ${s2}`);
    const a = aturanCv();
    const mode = modeEksekutorCv();
    const permintaan: PermintaanBeli = {
      posId: null, chain: k.chain as Chain, address: k.ca, symbol: k.symbol, usd: cv.modalUsd, varian: VARIAN_LIVE_CV,
      alasan: `kartu ${k.alasan} · TP ${a.tpX}× jual ${Math.round(a.tpPorsi * 100)}% · moonbag ${a.moonX}× · 7 hari · tanpa SL${mode === "gmgn" ? "" : " · Jupiter"}`,
      slPct: null, tps: tpsCv(a), ...(cv.mcapMaksMasukUsd !== null ? { mcapMaksUsd: cv.mcapMaksMasukUsd } : {}),
    };
    if (mode === "jupiter-simulasi") {
      // uji tanpa uang bergerak: gerbang & saringan sama, simulateTransaction, TIDAK dikirim; klaim tetap (token ini tidak dicoba lagi)
      const sim = await deps.simulasiBeli(permintaan);
      tandai(id, "SIMULASI", sim.ringkas);
      return { hasil: "lewat", alasan: `simulasi Jupiter: ${sim.ringkas}` };
    }
    const lp = mode === "jupiter" ? await deps.beliJupiter(permintaan) : await deps.beliLive(permintaan);
    if (!lp) { tandai(id, "GAGAL", "beli live ditolak/gagal (lihat pesan LIVE)"); return { hasil: "gagal", alasan: "beliLive null" }; }
    tandai(id, "BELI", null, lp.id);
    tautkanKembar();
    return { hasil: "beli", alasan: null };
  } catch (err) {
    // status beli TIDAK pasti (swap mungkin terkirim) → jangan pernah dicoba ulang otomatis; liveTick memulihkan dari saldo on-chain
    tandai(id, "PERLU_CEK", `galat: ${String(err).slice(0, 200)}`);
    deps.notify(`🔴 LIVE CONVICTION PERLU_CEK $${k.symbol ?? "?"}: galat saat beli live (${String(err).slice(0, 160)}). Tidak diulang otomatis — cek wallet.\n${k.ca}`);
    logger.error({ err: String(err) }, "CV: beli live galat");
    return { hasil: "gagal", alasan: String(err) };
  }
}

/** Isi uji_kertas_id kembar paper (baris paper dicatat asinkron sesudah kartu) & tautkan posisi CV hasil pemulihan liveTick. */
export function tautkanKembar(): void {
  const db = getDb();
  db.prepare(`UPDATE live_cv SET uji_kertas_id = (SELECT u.id FROM uji_kertas u WHERE u.grup = live_cv.uji_grup AND u.chain = live_cv.chain AND u.ca = live_cv.ca AND ABS(u.pada - live_cv.kartu_pada) <= 60000)
    WHERE uji_kertas_id IS NULL AND status IN ('BELI', 'LEWAT', 'GAGAL', 'PERLU_CEK')`).run();
  // posisi CV tanpa baris BELI (dipulihkan liveTick dari order terputus) → tautkan ke klaim token yang sama
  for (const lp of cvTerbuka()) {
    db.prepare("UPDATE live_cv SET status = 'BELI', live_position_id = ?, alasan = COALESCE(alasan, '') || ' · dipulihkan dari saldo on-chain' WHERE chain = ? AND ca = ? AND live_position_id IS NULL AND status IN ('KLAIM', 'PERLU_CEK', 'GAGAL')")
      .run(lp.id, lp.chain, lp.token_address);
  }
  // KLAIM basi tanpa posisi: proses berhenti di tengah beli dan tidak ada saldo yang dipulihkan → GAGAL (tidak diulang)
  db.prepare("UPDATE live_cv SET status = 'GAGAL', alasan = 'klaim basi (proses berhenti sebelum hasil beli tercatat)' WHERE status = 'KLAIM' AND pada < ?").run(deps.sekarang() - KLAIM_BASI_MS);
}

// ---------------------------------------------------------------------------
// KELUAR (job live-cv)
// ---------------------------------------------------------------------------
let jalan = false;
export async function cvTick(): Promise<void> {
  if (jalan) return;
  jalan = true;
  try { await cvTickInti(); } finally { jalan = false; }
}

async function jualCv(lp: LivePositionRow, fraction: number, alasan: string): Promise<boolean> {
  logger.info(`CV #${lp.id} $${lp.symbol ?? "?"}: ${alasan}`);
  return deps.jualLive(lp, fraction, alasan);
}

/** Hitung tick berturut di atas syarat (kv); true = sudah cukup tick → bertindak. Syarat palsu mereset hitungan. */
function konfirmasi(kunci: string, syarat: boolean): boolean {
  if (!syarat) { if (kvGet(kunci)) kvSet(kunci, ""); return false; }
  const n = Number(kvGet(kunci) || 0) + 1;
  kvSet(kunci, String(n));
  return n >= TUNGGAL_KONFIRMASI;
}

async function cvTickInti(): Promise<void> {
  // order Jupiter yang statusnya belum pasti (proses mati / batas waktu konfirmasi) → tuntaskan dari signature dulu
  try { await deps.pulihkanJupiter(); } catch (err) { logger.warn({ err: String(err) }, "CV: pemulihan Jupiter gagal"); }
  tautkanKembar();
  if (getConfig().gmgnTrade.cv.aktif) remCv();
  const buka = cvTerbuka();
  if (!buka.length) return;
  const adaKunciGmgn = deps.adaKunciApi();
  const a = aturanCv();
  const now = deps.sekarang();
  for (const lp0 of buka) {
    try {
      const lp = getLivePosition(lp0.id);
      if (!lp || lp.status !== "OPEN" || lp.sisa_bps <= 0) continue;
      const jup = deps.posisiJupiter(lp.id); // Jupiter: wallet sendiri, tanpa order server, tidak butuh kunci API GMGN
      if (!jup && !adaKunciGmgn) continue;
      // 1) HORIZON 7 hari = nilai akhir hari ke-7 kembar paper
      if (now - lp.opened_at >= HORIZON_CV_MS) {
        const kN = `live_cv_horizon_n_${lp.id}`;
        const n = Number(kvGet(kN) || 0);
        if (n < 3) { kvSet(kN, String(n + 1)); await jualCv(lp, 1, "CV_HORIZON 7 hari (kembar paper: harga hari ke-7)"); }
        continue;
      }
      const isi = await hargaIsi(lp);
      if (!isi) {
        if (!kvGet(`live_cv_tanpa_isi_${lp.id}`)) { kvSet(`live_cv_tanpa_isi_${lp.id}`, "1"); deps.notify(`⚠️ Live conviction #${lp.id} $${lp.symbol ?? "?"}: harga isi tidak diketahui — exit hanya lewat ${jup ? "hari ke-7 (Jupiter: tidak ada order server)" : "order GMGN & hari ke-7"}.`); }
        continue;
      }
      const harga = await deps.hargaKini(lp.chain, lp.token_address);
      if (!harga || !(harga > 0)) continue;
      const x = harga / isi;
      kvSetJson(`live_cv_x_${lp.id}`, { x, pada: now });
      // saldo on-chain (baca saja; Jupiter = wallet Jupiter): 0 = terjual di luar bot → biar liveTick (rekonsiliasi) membukukan & menutup
      const porsi = await deps.porsiSaldo(lp);
      if (porsi !== null && porsi <= 0.02) continue;
      const kTp = `live_cv_tp1_${lp.id}`;
      const tp1Selesai = lp.sisa_bps <= SISA_TP1_BPS || kvGet(kTp) === "jual" || (porsi !== null && porsi * 10_000 <= SISA_TP1_BPS);
      if (!tp1Selesai) {
        // 2) TP MODAL: GMGN seharusnya sudah menjual; saldo masih penuh 2 tick berturut di ≥ tpX → bot menjual 1/tpX sendiri
        if (!konfirmasi(`live_cv_tp1_n_${lp.id}`, x >= a.tpX)) continue;
        const porsi2 = await deps.porsiSaldo(lp); // baca ULANG tepat sebelum jual: GMGN bisa saja baru mengisi
        const segar = getLivePosition(lp.id);
        if (!segar || segar.status !== "OPEN" || segar.sisa_bps <= SISA_TP1_BPS || (porsi2 !== null && porsi2 * 10_000 <= SISA_TP1_BPS)) { kvSet(`live_cv_tp1_n_${lp.id}`, ""); continue; }
        kvSet(kTp, "jual"); // tanda SEBELUM swap: restart di tengah jual tidak menjual TP modal dua kali
        const ok = await jualCv(segar, a.tpPorsi, jup ? `CV_TP1 ${a.tpX}× (harga ${x.toFixed(2)}× isi; Jupiter — dijual bot)` : `CV_TP1 ${a.tpX}× (harga ${x.toFixed(2)}× isi; order GMGN tidak terisi — bot menjual)`);
        if (ok) {
          // GMGN: order (TP & moonbag) dibatalkan supaya tidak menjual ganda; Jupiter: tidak ada order server → tidak ada yang dibatalkan
          if (!jup) await deps.batalkanPengaman(segar);
          deps.notify(`💎 Live conviction #${lp.id} $${lp.symbol ?? "?"}: TP modal ${a.tpX}× dijual bot (${Math.round(a.tpPorsi * 100)}%${jup ? ", Jupiter" : ""}).${jup ? "" : " Order GMGN dibatalkan;"} ${a.tpPorsi >= 1 ? "Posisi selesai." : `Moonbag dijaga bot sampai ${a.moonX}× / hari ke-7.`}`);
        } else kvSet(kTp, ""); // jual tidak terjadi → boleh dicoba lagi (Jupiter: ditahan jualJupiter selama order sebelumnya belum tuntas)
        kvSet(`live_cv_tp1_n_${lp.id}`, "");
        continue;
      }
      // 3) MOONBAG: ≥ moonX dua tick berturut dan token masih di wallet → jual semua sisa
      if (konfirmasi(`live_cv_moon_n_${lp.id}`, x >= a.moonX)) {
        const porsi2 = await deps.porsiSaldo(lp);
        const segar = getLivePosition(lp.id);
        if (segar && segar.status === "OPEN" && segar.sisa_bps > 0 && !(porsi2 !== null && porsi2 <= 0.02)) await jualCv(segar, 1, `CV_MOON ${a.moonX}× (harga ${x.toFixed(2)}× isi)`);
        kvSet(`live_cv_moon_n_${lp.id}`, "");
        continue;
      }
      // 4) TRAILING moonbag (hanya bila dikonfigurasi): turun trailingPct % dari puncak sesudah TP modal
      if (a.trailingPct !== null) {
        const kP = `live_cv_puncak_${lp.id}`;
        const puncak = Math.max(Number(kvGet(kP) || 0), x);
        kvSet(kP, String(puncak));
        if (konfirmasi(`live_cv_trail_n_${lp.id}`, puncak >= a.tpX && x <= puncak * (1 - a.trailingPct / 100))) {
          await jualCv(lp, 1, `CV_TRAILING −${a.trailingPct}% dari puncak ${puncak.toFixed(2)}×`);
        }
      }
    } catch (err) {
      logger.warn({ err: String(err), lp: lp0.id }, "CV: tick posisi gagal");
    }
  }
}

// ---------------------------------------------------------------------------
// LAPORAN (/pm)
// ---------------------------------------------------------------------------
/** Baris /pm: saklar, n beli, terbuka, PnL terealisasi & belum, lewat per alasan, dan live vs kembar paper per kartu yang sama. */
export function barisPmCv(): string[] {
  const db = getDb();
  const cv = getConfig().gmgnTrade.cv;
  const n = db.prepare("SELECT status, COUNT(*) n FROM live_cv GROUP BY status").all() as Array<{ status: string; n: number }>;
  const hit = (s: string) => n.find((r) => r.status === s)?.n ?? 0;
  if (!cv.aktif && n.length === 0) return [`💎 Live conviction: saklar MATI · belum ada keputusan`];
  const p = pnlCvTotal();
  const u = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;
  const out = [`💎 Live conviction ($${cv.modalUsd}, TP ${cv.tpModalX}×): saklar ${cv.aktif ? "🟢" : "🔴 mati"} · beli ${hit("BELI")} · terbuka ${p.nBuka} · tutup ${p.nTutup} PnL ${u(p.terealisasi)} · belum terealisasi ≈ ${u(p.belum)} · rem −$${cv.batasRugiTotalUsd}` +
    ` · lewat ${hit("LEWAT")} · gagal ${hit("GAGAL")}${hit("PERLU_CEK") ? ` · ⚠ PERLU_CEK ${hit("PERLU_CEK")}` : ""}${hit("SIMULASI") ? ` · simulasi ${hit("SIMULASI")}` : ""} · eksekutor ${modeEksekutorCv()}`];
  const lewat = db.prepare("SELECT alasan, COUNT(*) n FROM live_cv WHERE status = 'LEWAT' GROUP BY substr(alasan, 1, 24) ORDER BY n DESC LIMIT 3").all() as Array<{ alasan: string | null; n: number }>;
  if (lewat.length) out.push(`  lewat: ${lewat.map((r) => `${(r.alasan ?? "-").slice(0, 40)} ${r.n}×`).join(" · ")}`);
  // live vs kembar paper — hanya kartu yang SAMA (uji_kertas_id tertaut). Live = (keluar + sisa×masuk×x − masuk − gas)/masuk.
  const pas = db.prepare(`SELECT lp.id, lp.status, lp.usd_in, lp.usd_out, lp.sisa_bps, lp.pnl_usd, u.hasil_x, u.kena_tp_modal, u.kena_moonbag, u.harga_terakhir, u.harga_masuk, u.tp_modal_x, u.moonbag_x
    FROM live_cv c JOIN live_positions lp ON lp.id = c.live_position_id JOIN uji_kertas u ON u.id = c.uji_kertas_id WHERE c.status = 'BELI'`).all() as Array<{ id: number; status: string; usd_in: number; usd_out: number; sisa_bps: number; pnl_usd: number | null; hasil_x: number | null; kena_tp_modal: number; kena_moonbag: number; harga_terakhir: number | null; harga_masuk: number | null; tp_modal_x: number; moonbag_x: number }>;
  const d = pas.filter((r) => r.usd_in > 0 && r.hasil_x !== null && r.harga_masuk);
  if (d.length) {
    const rata = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const live = d.map((r) => {
      if (r.status === "CLOSED" && r.pnl_usd !== null) return r.pnl_usd / r.usd_in;
      const x = kvGetJson<{ x: number } | null>(`live_cv_x_${r.id}`, null)?.x ?? 1;
      return (r.usd_out + (r.sisa_bps / 10_000) * r.usd_in * x - r.usd_in - gasLivePosisi(r.id)) / r.usd_in;
    });
    const paper = d.map((r) => r.hasil_x! - 1);
    const paperAturanLive = d.map((r) => nilaiKembar(!!r.kena_tp_modal, !!r.kena_moonbag, (r.harga_terakhir ?? r.harga_masuk!) / r.harga_masuk!, r.tp_modal_x, r.moonbag_x, 1 / cv.tpModalX) - 1);
    const pct = (v: number) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(0)}%`;
    out.push(`  vs kembar paper ${GRUP_KEMBAR_CV} (${d.length} kartu sama): live ${pct(rata(live))}/posisi · paper ${pct(rata(paper))} (paper jual 50% di TP) · paper aturan live ${pct(rata(paperAturanLive))} (jual 1/${cv.tpModalX}) — paper belum dipotong biaya`);
  } else if (hit("BELI")) out.push(`  vs kembar paper ${GRUP_KEMBAR_CV}: belum ada pasangan dinilai`);
  return out;
}
