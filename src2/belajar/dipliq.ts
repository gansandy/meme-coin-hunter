import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getPosition, getTokenById, listOpenPositions, updatePositionSl, type PositionRow, type TokenRow } from "../db/repos.js";
import { bukaPosisiUji, cancelPendingForPosition, fillTpPaper, finishPosition } from "../dagang/posisi.js";
import { executeSell } from "../dagang/eksekutor.js";
import { batalkanEntry, catatPercobaan, daftarSumber, daftarkanPosisi, denyutSumber, mintaEntry, type PermintaanEntry } from "../dagang/rekeningPaper.js";
import type { TradePlan } from "../dagang/strategi.js";
import { replaySatuRekening, type HasilPortofolio, type SinyalPortofolio } from "../alat/lib-portofolio.js";
import type { Trade } from "../alat/lib-bt.js";
import { logger } from "../util/logger.js";

// ============================================================================
// DIPLIQ (DL) — SHADOW PROSPEKTIF dari sel yang DIBEKUKAN 17 Sep 2026.
//
// Sumber kebenaran: `docs/riset/hasil-dipliq.md` (§6 baris "solana DIP-40 150-500k $38") +
// `docs/riset/RANCANGAN-DIPLIQ.md` (pra-registrasi). Arahan: Astra `astra/jawaban/20260917-1745-banting-setir.md` §B
// ("Bekukan persis sel tersebut, simpan semua sinyal baru, quote ukuran aktual tiap entry/exit, serta dua replay
// rekening pusat/stres. Kejar 30 token unik BARU secara prospektif ... Shadow tanpa kartu actionable").
//
// SEL YANG DIBEKUKAN — TIDAK SATU AMBANG PUN BOLEH DIUBAH:
//   chain      : solana
//   masuk      : alert KOL beli → jendela pantau 6 jam → puncak berjalan sejak alert → DIP ≥ 40 % dari puncak
//                → KONFIRMASI 2 bacaan berurutan tanpa low baru → TTL masuk 120 dtk (lebih tua = lewat)
//   saringan   : umur token ≥ 30 mnt saat alert · likuiditas pool $150k–$500k pada snapshot KONFIRMASI
//   exit E3    : TP +30 % jual 50 %; sisa dijual saat VOLUME 5 mnt turun 2 interval berturut < 60 % puncak volume
//                sejak masuk; SL −35 % diisi di HARGA TERBURUK; time-stop KERAS 60 mnt; lantai impas sesudah TP1
//   ukuran     : $38 (utama) dan $8 (pembanding), dua posisi kembar per sinyal
//
// KENAPA SHADOW, BUKAN LIVE DAN BUKAN KARTU: vonis riset adalah "nyaris". Sel ini lolos `evaluasi` pusat, lolos
// skenario stres (+517,4) dan mengalahkan ketiga kontrol — tetapi hanya 14 token unik terisi dan 62 % untungnya
// dari SATU token (PAID). Yang kurang adalah TOKEN UNIK BARU, bukan ambang baru. Karena itu: `kirimSinyal=false`
// (tidak ada kartu actionable), DL sengaja TIDAK ada di `pt.varianGerbang` (tidak bisa naik live otomatis).
//
// ┌──────────────────────────────────────────────────────────────────────────────────────────────────────────┐
// │ ANGGARAN BERHENTI — ditulis di muka, hari ke-7 = 24 September 2026:                                        │
// │   • ≥ 30 token unik BARU terisi  DAN  net replay PUSAT > 0  DAN  net replay STRES > 0                      │
// │        → lapor "lanjut ke paper dengan kartu".                                                             │
// │   • net ≤ 0 (pusat atau stres)  → TUTUP varian ini.                                                        │
// │   • < 30 token unik            → "belum terukur"; TIDAK diperpanjang otomatis, putuskan ulang anggarannya. │
// │ Data latihan lama TIDAK boleh digabung untuk memenuhi target; entry berulang pada token yang sama tidak    │
// │ menambah unit independen (penghitung memakai ALAMAT unik, bukan jumlah posisi).                            │
// └──────────────────────────────────────────────────────────────────────────────────────────────────────────┘
//
// Pembagian kerja exit (sengaja): SL −35 di harga terburuk & time-stop KERAS 60 mnt dijalankan pemantau posisi
// baku (`src2/dagang/posisi.ts`: `fillSlPaper` + `uji_posisi_<id>.minNaikPct = 1e9` seperti varian MP), sedangkan
// TP +30 dan exit "volume kering" dijalankan di berkas ini karena keduanya tidak ada di pemantau baku. Sesudah
// TP1 SL dinaikkan ke HARGA MASUK (lantai impas) — bukan ke lantai profit global +12 %, supaya persis sel beku.
//
// Quote roundtrip NYATA (Jupiter `lite-api.jup.ag`, dua kaki berjarak ≥ 1 dtk, tanpa kunci, hanya-baca) direkam
// pada UKURAN AKTUAL saat keputusan masuk dan saat keluar → tabel `dipliq_quote`. Ini pengganti tabel biaya
// 8 token/satu waktu (`kurva-quote.md`) yang menjadi keterbatasan nomor 1 riset. SETIAP sinyal (masuk /
// tanpa_quote / ditolak + alasan) masuk `dipliq_sinyal` supaya penyebutnya tidak pernah hilang.
//
// Uji sintetis tanpa jaringan: `npx tsx src2/alat/uji-dipliq.ts`.
// ============================================================================

export const KODE_DL = "DL";
export const kodeDl = (modal: number): string => `${KODE_DL}${Math.round(modal)}`;
/** Sumber sinyal DL untuk `eligible_from` (rekening paper $40): alert KOL + jalur snapshot harga Solana. */
export const SUMBER_DL = "dipliq:kol_alert+snapshot";
/** Kunci kebijakan DL. Exit E3 adalah SATU-SATUNYA kebijakan exit sel beku, jadi tanpa bagian lengan. */
export const KEBIJAKAN_DL = "E3";
const MINT_SOL = "So11111111111111111111111111111111111111112";
const MINT_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const JUP = "https://lite-api.jup.ag/swap/v1/quote";
const TETAP_SOL_PER_TX = 0.207;   // $/tx (priority+tip+base; sewa ATA diklaim kembali) — kurva-quote.md §1

// ═══════════════════════════ parameter (semua dari config, semua BEKU) ═══════════════════════════

export interface ParamDl {
  dipPct: number; jendelaMs: number; umurMinMs: number;
  liqMin: number; liqMaks: number; konfirmasiBacaan: number; ttlMs: number;
  tp1Pct: number; tp1Porsi: number;
  volJendelaMs: number; volKeringPct: number; volBerturut: number;
  slPct: number; timeStopMenit: number;
}

export function paramDl(): ParamDl {
  const d = getConfig().dipliq;
  return {
    dipPct: d.dipPct, jendelaMs: d.jendelaJam * 3600e3, umurMinMs: d.umurMinMenit * 60e3,
    liqMin: d.liqMin, liqMaks: d.liqMaks, konfirmasiBacaan: d.konfirmasiBacaan, ttlMs: d.ttlDetik * 1000,
    tp1Pct: d.tp1Pct, tp1Porsi: d.tp1Porsi,
    volJendelaMs: d.volJendelaMenit * 60e3, volKeringPct: d.volKeringPct, volBerturut: d.volBerturut,
    slPct: d.slPct, timeStopMenit: d.timeStopMenit,
  };
}

// ═══════════════════════════ logika murni (dikembar `src2/alat/bt-dipliq.ts`) ═══════════════════════════

export interface SnapDl { ts: number; p: number; liq: number | null; vol24: number | null }
export type TierDl = "<50k" | "50-150k" | "150-500k" | ">=500k" | "?";

export const tierDari = (liq: number | null): TierDl =>
  liq === null || !Number.isFinite(liq) ? "?" : liq < 50_000 ? "<50k" : liq < 150_000 ? "50-150k" : liq < 500_000 ? "150-500k" : ">=500k";

export interface PemicuDip { konfirmasiTs: number; iKonfirmasi: number; puncak: number; low: number; harga: number; liq: number | null; dipPct: number }

/**
 * Pemicu DIP-X (RANCANGAN-DIPLIQ §1, disalin apa adanya dari `bt-dipliq.titikDip`):
 * puncak berjalan sejak alert (dimulai dari snapshot pertama ≥ alert, BUKAN dari harga alert) → kandidat =
 * snapshot pertama dengan p/puncak − 1 ≤ −X % → KONFIRMASI: `konfirmasiBacaan` bacaan berurutan tanpa low baru
 * (low baru → `low` diperbarui dan pemindaian diteruskan). Satu pemicu per alert (dip pertama terkonfirmasi).
 */
export function cariPemicuDip(s: SnapDl[], alertPada: number, p: ParamDl): PemicuDip | null {
  let puncak = 0, low = Infinity, tunggu = -1;
  for (let i = 0; i < s.length; i++) {
    const x = s[i]!;
    if (x.ts < alertPada) continue;
    if (x.ts > alertPada + p.jendelaMs) break;
    if (x.p > puncak) puncak = x.p;
    if (tunggu >= 0) {
      if (x.p < low) { low = x.p; tunggu = 0; continue; }
      tunggu++;
      if (tunggu >= p.konfirmasiBacaan) {
        return { konfirmasiTs: x.ts, iKonfirmasi: i, puncak, low, harga: x.p, liq: x.liq, dipPct: (low / puncak - 1) * 100 };
      }
      continue;
    }
    if (puncak <= 0 || (x.p / puncak - 1) * 100 > -p.dipPct) continue;
    low = x.p; tunggu = 0;
  }
  return null;
}

/** Tier likuiditas saat sinyal harus persis $150k–$500k (batas bawah inklusif, batas atas eksklusif). */
export const tierLolos = (liq: number | null, p: ParamDl): boolean =>
  liq !== null && Number.isFinite(liq) && liq >= p.liqMin && liq < p.liqMaks;

/** Volume 5 mnt = maks(0, vol24h(t) − vol24h(t − 5 mnt)). EKSAK hanya untuk token < 24 j (warisan MP). */
export function vol5mDari(s: SnapDl[], jendelaMs: number): Array<number | null> {
  const v = new Array<number | null>(s.length).fill(null);
  let j = 0;
  for (let i = 0; i < s.length; i++) {
    const a = s[i]!.vol24; if (a === null) continue;
    while (j + 1 < i && s[j + 1]!.ts <= s[i]!.ts - jendelaMs) j++;
    if (s[j]!.ts > s[i]!.ts - jendelaMs) continue;
    const b = s[j]!.vol24; if (b === null) continue;
    v[i] = Math.max(0, a - b);
  }
  return v;
}

export interface BacaanDl { ts: number; harga: number; vol5m: number | null }
export interface PutusanDl { aksi: "tp1" | "volKering" | null; detail: string; level: number; puncakBacaan: number; hargaKini: number }

/**
 * Exit E3 pada deret bacaan SEJAK MASUK. TP1 +30 % jual 50 %; sesudah TP1 sisa dijual saat volume 5 mnt turun
 * `volBerturut` interval berturut di bawah `volKeringPct` % dari PUNCAK VOLUME SEJAK MASUK. Penghitung volume
 * berjalan sejak masuk (tidak menunggu TP1), persis `bt-dipliq.simulasiVol`; hanya pemicunya yang butuh TP1.
 * SL −35 & time-stop keras 60 mnt TIDAK di sini — dijalankan pemantau posisi baku.
 */
export function putusanKeluarDl(masuk: { harga: number; tp1Selesai: boolean }, deret: BacaanDl[], p: ParamDl): PutusanDl {
  const level = masuk.harga * (1 + p.tp1Pct / 100);
  const puncakBacaan = deret.reduce((a, b) => Math.max(a, b.harga), 0);
  const hargaKini = deret.length ? deret[deret.length - 1]!.harga : 0;
  const kosong = (aksi: PutusanDl["aksi"], detail: string): PutusanDl => ({ aksi, detail, level, puncakBacaan, hargaKini });
  if (!deret.length) return kosong(null, "belum ada bacaan");
  if (!masuk.tp1Selesai) {
    return puncakBacaan >= level
      ? kosong("tp1", `TP +${p.tp1Pct} % tersentuh (puncak ${puncakBacaan.toPrecision(4)} ≥ ${level.toPrecision(4)}), jual ${Math.round(p.tp1Porsi * 100)} %`)
      : kosong(null, `belum TP1 (puncak ${puncakBacaan.toPrecision(4)} < ${level.toPrecision(4)})`);
  }
  let puncakVol = 0, turun = 0, ada = false;
  for (const b of deret) {
    if (b.vol5m === null) continue;
    ada = true;
    if (b.vol5m > puncakVol) puncakVol = b.vol5m;
    if (puncakVol > 0 && b.vol5m < puncakVol * (p.volKeringPct / 100)) turun++; else turun = 0;
  }
  if (!ada) return kosong(null, "deret volume 5 mnt belum ada (vol24h kosong)");
  if (turun >= p.volBerturut) {
    return kosong("volKering", `volume 5 mnt turun ${turun} interval berturut < ${p.volKeringPct} % puncak (${Math.round(puncakVol).toLocaleString("en")}) sejak masuk`);
  }
  return kosong(null, `volume belum kering (${turun}/${p.volBerturut} interval di bawah ${p.volKeringPct} %)`);
}

// ═══════════════════════════ quote roundtrip NYATA (Jupiter, hanya-baca) ═══════════════════════════

export interface HasilQuote {
  modalUsd: number; solUsd: number | null; lamportMasuk: string | null;
  outBeli: string | null; outJual: string | null; impactBeli: number | null; impactJual: number | null;
  roundtripPct: number | null; msBeli: number | null; msJual: number | null; gagal: string | null;
}

const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

interface QuoteMentah { outAmount?: string; priceImpactPct?: string | number }

async function quoteJup(inputMint: string, outputMint: string, amount: string, timeoutMs: number): Promise<{ q: QuoteMentah; ms: number }> {
  const t0 = Date.now();
  const url = `${JUP}?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=100`;
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { q: (await res.json()) as QuoteMentah, ms: Date.now() - t0 };
}

let solCache: { usd: number; pada: number } | null = null;
/** Harga SOL dari quote 1 SOL → USDC (cache 5 mnt). Dipakai hanya untuk mengubah $ ke lamport. */
async function hargaSol(timeoutMs: number): Promise<number | null> {
  if (solCache && Date.now() - solCache.pada < 5 * 60e3) return solCache.usd;
  try {
    const { q } = await quoteJup(MINT_SOL, MINT_USDC, "1000000000", timeoutMs);
    const usd = Number(q.outAmount ?? 0) / 1e6;
    if (!(usd > 0)) return null;
    solCache = { usd, pada: Date.now() };
    return usd;
  } catch (err) { logger.debug({ err: String(err) }, "DIPLIQ: harga SOL dari Jupiter gagal"); return null; }
}

/**
 * Rugi putaran NYATA pada ukuran aktual: SOL → token → SOL, dua kaki berjarak ≥ `quoteJedaMs`.
 * `outAmount` Jupiter SUDAH sesudah fee AMM & platform fee — jangan menambahkan fee lagi di atasnya
 * (peringatan Astra, kurva-quote.md §1). Hanya-baca: tidak ada swap, approval, atau kunci wallet.
 */
export async function quoteRoundtrip(address: string, modalUsd: number): Promise<HasilQuote> {
  const cfg = getConfig().dipliq;
  const dasar: HasilQuote = { modalUsd, solUsd: null, lamportMasuk: null, outBeli: null, outJual: null, impactBeli: null, impactJual: null, roundtripPct: null, msBeli: null, msJual: null, gagal: null };
  if (!cfg.quoteAktif) return { ...dasar, gagal: "quote dimatikan" };
  const sol = await hargaSol(cfg.quoteTimeoutMs);
  if (sol === null) return { ...dasar, gagal: "harga SOL tidak tersedia" };
  const lamport = Math.round((modalUsd / sol) * 1e9);
  try {
    const beli = await quoteJup(MINT_SOL, address, String(lamport), cfg.quoteTimeoutMs);
    const outBeli = String(beli.q.outAmount ?? "0");
    if (!(Number(outBeli) > 0)) return { ...dasar, solUsd: sol, lamportMasuk: String(lamport), msBeli: beli.ms, gagal: "outAmount kaki beli kosong" };
    await tidur(cfg.quoteJedaMs);
    const jual = await quoteJup(address, MINT_SOL, outBeli, cfg.quoteTimeoutMs);
    const outJual = String(jual.q.outAmount ?? "0");
    const kembali = Number(outJual);
    return {
      modalUsd, solUsd: sol, lamportMasuk: String(lamport), outBeli, outJual,
      impactBeli: Number(beli.q.priceImpactPct ?? NaN), impactJual: Number(jual.q.priceImpactPct ?? NaN),
      roundtripPct: kembali > 0 ? (1 - kembali / lamport) * 100 : null,
      msBeli: beli.ms, msJual: jual.ms, gagal: kembali > 0 ? null : "outAmount kaki jual kosong",
    };
  } catch (err) {
    return { ...dasar, solUsd: sol, lamportMasuk: String(lamport), gagal: String(err).slice(0, 120) };
  }
}

function simpanQuote(sinyalId: number | null, positionId: number | null, fase: "masuk" | "keluar", address: string, h: HasilQuote): void {
  getDb().prepare(
    `INSERT INTO dipliq_quote (sinyal_id, position_id, pada, fase, chain, address, modal_usd, sol_usd, lamport_masuk,
       out_beli, out_jual, impact_beli, impact_jual, roundtrip_pct, ms_beli, ms_jual, gagal)
     VALUES (?, ?, ?, ?, 'solana', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(sinyalId, positionId, Date.now(), fase, address, h.modalUsd, h.solUsd, h.lamportMasuk, h.outBeli, h.outJual,
    Number.isFinite(h.impactBeli ?? NaN) ? h.impactBeli : null, Number.isFinite(h.impactJual ?? NaN) ? h.impactJual : null,
    h.roundtripPct, h.msBeli, h.msJual, h.gagal);
}

// ═══════════════════════════ DB pembantu ═══════════════════════════

const qSnap = `SELECT ts, price_usd p, liquidity_usd liq, vol24h_usd vol24 FROM token_snapshots
                 WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd > 0 ORDER BY ts`;
const bacaSnap = (tokenId: number, dari: number, sampai: number): SnapDl[] =>
  getDb().prepare(qSnap).all(tokenId, dari, sampai) as SnapDl[];

const posisiDl = (): PositionRow[] =>
  listOpenPositions().filter((p) => (kvGet(`varian_posisi_${p.id}`) ?? "").startsWith(KODE_DL));

interface MasukDl { harga: number; ts: number; tokenId: number; modal: number; sinyalId: number; address: string }

// ═══════════════════════════ exit: TP1 & volume kering ═══════════════════════════

function jualDl(pos: PositionRow, harga: number, porsi: number, alasan: string): boolean {
  const kini = getPosition(pos.id);
  if (!kini || kini.status !== "OPEN" || kini.tokens_qty <= 0 || !(harga > 0)) return false;
  executeSell(kini, null, harga, porsi, alasan);
  const sesudah = getPosition(pos.id)!;
  if (porsi >= 1 || sesudah.tokens_qty * harga < 0.5) {
    cancelPendingForPosition(pos.id);
    finishPosition(pos.id, "CLOSED", alasan);
    return true;
  }
  return false;
}

/** Pantau posisi DL terbuka: TP +30 jual 50 % (lalu SL → lantai impas) dan exit "volume kering". */
export function pantauExitDl(kini: number, p: ParamDl): { tp1: number; keluar: number } {
  const ring = { tp1: 0, keluar: 0 };
  for (const pos of posisiDl()) {
    const masuk = kvGetJson<MasukDl | null>(`dipliq_masuk_${pos.id}`, null);
    if (!masuk || !(masuk.harga > 0)) continue;
    // Deret dimulai satu jendela volume SEBELUM masuk supaya vol5m pada bacaan pertama sesudah masuk ada.
    const s = bacaSnap(masuk.tokenId, masuk.ts - p.volJendelaMs, kini);
    const vol = vol5mDari(s, p.volJendelaMs);
    const deret: BacaanDl[] = s.map((r, i) => ({ ts: r.ts, harga: r.p, vol5m: vol[i] ?? null })).filter((b) => b.ts >= masuk.ts);
    if (!deret.length) continue;
    const tp1Selesai = kvGet(`dipliq_tp1_${pos.id}`) !== null;
    const k = putusanKeluarDl({ harga: masuk.harga, tp1Selesai }, deret, p);
    if (k.aksi === "tp1") {
      // Fill TP paper: harus ada bacaan yang benar-benar ≥ level; isi PERSIS di level (atau di bacaan kini
      // bila sudah lebih rendah) — tidak pernah lebih baik dari level.
      const harga = fillTpPaper(k.level, k.puncakBacaan, k.hargaKini);
      if (harga === null) continue;
      if (!jualDl(pos, harga, p.tp1Porsi, `DL TP+${p.tp1Pct}%`)) {
        // Lantai impas sesudah TP1 — sengaja HARGA MASUK, bukan lantai profit global (+12 %), supaya persis sel beku.
        const sisa = getPosition(pos.id);
        if (sisa && (sisa.sl_price === null || sisa.sl_price < masuk.harga)) updatePositionSl(pos.id, masuk.harga);
      }
      kvSet(`dipliq_tp1_${pos.id}`, String(kini));
      ring.tp1++;
      logger.info(`DIPLIQ #${pos.id}: TP +${p.tp1Pct} % @ ${harga.toPrecision(4)}, jual ${Math.round(p.tp1Porsi * 100)} %, lantai impas ${masuk.harga.toPrecision(4)}`);
      continue;
    }
    if (k.aksi === "volKering") {
      if (jualDl(pos, k.hargaKini, 1, "DL: volume kering")) {
        ring.keluar++;
        logger.info(`DIPLIQ #${pos.id}: keluar — ${k.detail}`);
      }
    }
  }
  return ring;
}

/** Quote roundtrip KELUAR untuk posisi DL yang sudah tutup (jalur exit apa pun: TP/SL/volume/time-stop). */
async function quoteKeluarTertunda(): Promise<number> {
  const db = getDb();
  const pantau = kvGetJson<number[]>("dipliq_pantau", []);
  if (!pantau.length) return 0;
  const terbuka = new Set(posisiDl().map((p) => p.id));
  const sisa: number[] = [];
  let n = 0;
  for (const id of pantau) {
    if (terbuka.has(id)) { sisa.push(id); continue; }
    const masuk = kvGetJson<MasukDl | null>(`dipliq_masuk_${id}`, null);
    if (!masuk) continue;
    const ada = db.prepare("SELECT COUNT(*) n FROM dipliq_quote WHERE position_id = ? AND fase = 'keluar'").get(id) as { n: number };
    if (ada.n > 0) continue;
    simpanQuote(masuk.sinyalId, id, "keluar", masuk.address, await quoteRoundtrip(masuk.address, masuk.modal));
    n++;
  }
  kvSetJson("dipliq_pantau", sisa);
  return n;
}

// ═══════════════════════════ job ═══════════════════════════

export interface RingkasTickDl { alert: number; pemicu: number; masuk: number; ditolak: number; tanpaQuote: number; tp1: number; keluar: number }

interface BarisAlert { id: number; ca: string; chain: string; pada: number }
interface BarisTok { id: number; symbol: string | null; address: string; chain: string; lahir: number | null }

let sibuk = false;

/**
 * Job "dipliq" (30 dtk). DB + Jupiter quote (hanya-baca) + `bukaPosisiUji` (penyegaran harga masuk).
 * TIDAK mengirim kartu apa pun: `notifySinyal` sengaja tidak dipanggil (shadow, permintaan Astra §B).
 */
export async function dipliqTick(): Promise<RingkasTickDl | null> {
  const cfg = getConfig().dipliq;
  if (!cfg.aktif || sibuk) return null;
  sibuk = true;
  const ring: RingkasTickDl = { alert: 0, pemicu: 0, masuk: 0, ditolak: 0, tanpaQuote: 0, tp1: 0, keluar: 0 };
  try {
    const db = getDb();
    const p = paramDl();
    const kini = Date.now();
    // Jam nol statistik per sumber (Astra §1): lookback fitur terpanjang DL = jendela pantau 6 jam sejak alert.
    daftarSumber(SUMBER_DL, p.jendelaMs, `dipliq: jendela pantau ${cfg.jendelaJam} j sejak alert KOL`, kini);
    denyutSumber(SUMBER_DL, kini);
    const e = pantauExitDl(kini, p);
    ring.tp1 = e.tp1; ring.keluar = e.keluar;
    await quoteKeluarTertunda();

    const chains = cfg.chains.map((c) => c.toLowerCase());
    const alerts = db.prepare(
      `SELECT id, lower(ca) ca, lower(chain) chain, pada FROM kol_alert
        WHERE arah = 'beli' AND ca IS NOT NULL AND lower(chain) IN (${chains.map(() => "?").join(",")}) AND pada >= ?
        ORDER BY pada`,
    ).all(...chains, kini - p.jendelaMs) as BarisAlert[];
    ring.alert = alerts.length;

    const qTok = db.prepare("SELECT id, symbol, address, chain, COALESCE(pair_created_at, first_seen_at) lahir FROM tokens WHERE lower(chain) = ? AND lower(address) = ?");
    const maks = Math.min(cfg.maksPosisi, getConfig().uji.maksPerVarian);

    for (const a of alerts) {
      const kunci = `dipliq_alert_${a.id}`;
      if (kvGet(kunci) !== null) continue;
      const tok = qTok.get(a.chain, a.ca) as BarisTok | undefined;
      if (!tok) continue;
      if (tok.lahir !== null && a.pada - tok.lahir < p.umurMinMs) { kvSet(kunci, "umur"); continue; }
      const s = bacaSnap(tok.id, a.pada, Math.min(kini, a.pada + p.jendelaMs));
      const pemicu = s.length ? cariPemicuDip(s, a.pada, p) : null;
      if (!pemicu) {
        if (kini > a.pada + p.jendelaMs) kvSet(kunci, "jendela habis");   // jendela 6 j lewat tanpa dip terkonfirmasi
        continue;
      }
      kvSet(kunci, String(kini));                                        // satu pemicu per alert
      ring.pemicu++;

      const tier = tierDari(pemicu.liq);
      const umurMenit = tok.lahir !== null ? (a.pada - tok.lahir) / 60e3 : NaN;
      const usiaDtk = Math.round((kini - pemicu.konfirmasiTs) / 1000);
      let status: "masuk" | "ditolak" | "tanpa_quote" = "masuk";
      let alasan: string | null = null;
      if (!tierLolos(pemicu.liq, p)) { status = "ditolak"; alasan = `tier ${tier} (likuiditas ${pemicu.liq === null ? "?" : `$${Math.round(pemicu.liq).toLocaleString("en")}`}) di luar $${p.liqMin / 1000}–${p.liqMaks / 1000}k`; }
      else if (kini - pemicu.konfirmasiTs > p.ttlMs) { status = "ditolak"; alasan = `TTL masuk ${p.ttlMs / 1000} dtk lewat (konfirmasi ${usiaDtk} dtk lalu)`; }

      const info = db.prepare(
        `INSERT OR IGNORE INTO dipliq_sinyal (pada, chain, token_id, address, symbol, alert_pada, konfirmasi_ts, puncak, low, harga,
           dip_pct, liq_usd, tier, umur_menit, status, alasan)
         VALUES (?, 'solana', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(kini, tok.id, tok.address, tok.symbol, a.pada, pemicu.konfirmasiTs, pemicu.puncak, pemicu.low, pemicu.harga,
        pemicu.dipPct, pemicu.liq, tier, Number.isFinite(umurMenit) ? umurMenit : null, status, alasan);
      if (info.changes === 0) continue;                                  // alert ini sudah pernah dicatat
      const sinyalId = Number(info.lastInsertRowid);
      if (status === "ditolak") {
        ring.ditolak++;
        catatPercobaan({
          varian: KODE_DL, exit: KEBIJAKAN_DL, sumber: SUMBER_DL, chain: "solana", ca: tok.address,
          symbol: tok.symbol, aturanUsd: cfg.modalUsd[0] ?? 38, pada: kini, peluangRef: `dipliq_sinyal:${sinyalId}`,
        }, "rejected", alasan ?? "ditolak saringan sel beku");
        continue;
      }

      // ── posisi paper kembar: satu per kolom modal ($38 utama, $8 pembanding) ──
      const token = getTokenById(tok.id);
      const posId: Record<number, number | null> = {};
      // REKENING PAPER $40, kebijakan `DL:E3` (18 Sep 2026). Ukuran ATURAN = kolom modal utama (modalUsd[0]);
      // rekening tetap memotongnya ke min(aturan, 25 % kas, kas tersedia) — itulah artinya bagi modal pemilik.
      const permintaanDl: PermintaanEntry = {
        varian: KODE_DL, exit: KEBIJAKAN_DL, sumber: SUMBER_DL, chain: "solana", ca: tok.address,
        symbol: tok.symbol, aturanUsd: cfg.modalUsd[0] ?? 38, pada: kini, peluangRef: `dipliq_sinyal:${sinyalId}`,
        quote: { harga: pemicu.harga, pada: pemicu.konfirmasiTs, latensiMs: kini - pemicu.konfirmasiTs },
      };
      if (!token) catatPercobaan(permintaanDl, "error", "token tidak ada di tabel tokens");
      const izin = token ? mintaEntry(permintaanDl) : null;
      if (token) {
        const terbukaPer = new Map<string, number>();
        for (const q of posisiDl()) { const k = kvGet(`varian_posisi_${q.id}`) ?? ""; terbukaPer.set(k, (terbukaPer.get(k) ?? 0) + 1); }
        const sudahDiToken = posisiDl().some((q) => q.token_id === tok.id);
        for (const modal of cfg.modalUsd) {
          const kode = kodeDl(modal);
          if (sudahDiToken || (terbukaPer.get(kode) ?? 0) >= maks) { posId[modal] = null; continue; }
          const pos = await bukaPosisiUji(token, rencanaDl(token, modal, kini, pemicu, tier, p), kode);
          posId[modal] = pos?.id ?? null;
          if (!pos) continue;
          // Hanya kolom modal UTAMA yang dipakai rekening $40 (satu kebijakan = satu rekening); kolom pembanding
          // tetap posisi paper diagnostik dan sengaja tidak menyentuh kas rekening.
          if (izin?.boleh && modal === (cfg.modalUsd[0] ?? 38)) {
            daftarkanPosisi(izin.id, pos.id, {
              hargaFill: pos.avg_entry_price ?? token.price_usd ?? pemicu.harga, investedUsd: pos.invested_usd || modal,
              chain: token.chain, liqUsd: token.liquidity_usd ?? pemicu.liq, pairAddress: token.pair_address, tokenId: tok.id,
            }, kini);
          }
          kvSetJson(`uji_posisi_${pos.id}`, { kode, timeStopMenit: p.timeStopMenit, minNaikPct: 1e9, trailingSetelahTp: 0, lantaiProfitPct: 0 });
          const hargaMasuk = (pos.avg_entry_price ?? 0) > 0 ? pos.avg_entry_price! : (token.price_usd ?? pemicu.harga);
          kvSetJson(`dipliq_masuk_${pos.id}`, { harga: hargaMasuk, ts: kini, tokenId: tok.id, modal, sinyalId, address: tok.address } satisfies MasukDl);
          kvSetJson("dipliq_pantau", [...kvGetJson<number[]>("dipliq_pantau", []), pos.id]);
        }
      }
      const p38 = posId[38] ?? posId[cfg.modalUsd[0] ?? 38] ?? null;
      const p8 = posId[8] ?? posId[cfg.modalUsd[1] ?? 8] ?? null;
      if (p38 === null && p8 === null) {
        status = "tanpa_quote"; alasan = token ? "bukaPosisiUji menolak (harga tidak segar / penjaga harga / pajak)" : "token tidak ada di tabel tokens";
        ring.tanpaQuote++;
      } else ring.masuk++;
      // Rekening: izin yang tidak jadi terpakai harus MENGEMBALIKAN kas, kalau tidak slot & modal ikut tersandera.
      if (izin?.boleh && posId[cfg.modalUsd[0] ?? 38] == null) {
        batalkanEntry(izin.id, "no_quote", alasan ?? "posisi kolom modal utama tidak terbuka", kini);
      }

      // ── quote roundtrip NYATA pada UKURAN AKTUAL, saat keputusan masuk ──
      const rt: Record<number, number | null> = {};
      for (const modal of cfg.modalUsd) {
        const h = await quoteRoundtrip(tok.address, modal);
        rt[modal] = h.roundtripPct;
        simpanQuote(sinyalId, posId[modal] ?? null, "masuk", tok.address, h);
      }
      db.prepare("UPDATE dipliq_sinyal SET status = ?, alasan = ?, pos_38 = ?, pos_8 = ?, roundtrip_38 = ?, roundtrip_8 = ? WHERE id = ?")
        .run(status, alasan, p38, p8, rt[38] ?? null, rt[8] ?? null, sinyalId);
      logger.info(`DIPLIQ sinyal #${sinyalId} $${tok.symbol ?? "?"}: dip ${pemicu.dipPct.toFixed(1)} %, tier ${tier}, ${status}${alasan ? ` (${alasan})` : ""}, rugi putaran $38 ${rt[38] === null || rt[38] === undefined ? "?" : `${rt[38]!.toFixed(2)} %`}`);
    }
    return ring;
  } catch (err) {
    logger.warn({ err: String(err) }, "dipliqTick gagal");
    return ring;
  } finally {
    sibuk = false;
  }
}

function rencanaDl(token: TokenRow, modal: number, kini: number, pemicu: PemicuDip, tier: TierDl, p: ParamDl): TradePlan {
  return {
    capitalUsd: modal,
    rungs: [{ label: "UJI_DL", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: p.slPct, slStrukturalPrice: null,
    // tps KOSONG & trailing null dengan sengaja: TP +30 dan exit volume kering dijalankan `pantauExitDl`
    // supaya lantai sesudah TP1 = HARGA MASUK (impas), bukan lantai profit global +12 % pemantau baku.
    tps: [], trailingPct: null,
    expiresAtMs: kini + 3600e3, hargaSaatRencana: token.price_usd ?? pemicu.harga,
    catatan: [
      `Varian DL (DIPLIQ shadow, sel BEKU docs/riset/hasil-dipliq.md §6): dip ${pemicu.dipPct.toFixed(1)} % dari puncak ` +
      `${pemicu.puncak.toPrecision(4)} sejak alert KOL, konfirmasi ${p.konfirmasiBacaan} bacaan tanpa low baru, tier ${tier} ` +
      `(likuiditas ${pemicu.liq === null ? "?" : `$${Math.round(pemicu.liq).toLocaleString("en")}`}). Exit E3: TP +${p.tp1Pct} % jual ` +
      `${Math.round(p.tp1Porsi * 100)} %, sisa keluar saat volume 5 mnt turun ${p.volBerturut} interval < ${p.volKeringPct} % puncak, ` +
      `SL −${p.slPct} % (harga terburuk), time-stop KERAS ${p.timeStopMenit} mnt, lantai impas sesudah TP1. ` +
      `SHADOW: paper saja, tanpa kartu, tidak ada di pt.varianGerbang — bukan perintah beli.`,
    ],
  };
}

// ═══════════════════════════ replay dua rekening $40 (pusat & stres) ═══════════════════════════

interface BarisReplay { sinyalId: number; posId: number; address: string; symbol: string | null; masuk: number; harga: number; qtyBeli: number; modal: number; rtPct: number | null; jual: Array<{ ts: number; harga: number; qty: number }>; terbuka: boolean; hargaKini: number; tutup: number }

/** Baca posisi DL38 yang sudah punya fill, beserta seluruh penjualannya (tabel `trades`). */
function bacaBarisReplay(): BarisReplay[] {
  const db = getDb();
  const rows = db.prepare(
    `SELECT id, address, symbol, pos_38, roundtrip_38 FROM dipliq_sinyal
      WHERE status = 'masuk' AND pos_38 IS NOT NULL ORDER BY pada`,
  ).all() as Array<{ id: number; address: string; symbol: string | null; pos_38: number; roundtrip_38: number | null }>;
  const out: BarisReplay[] = [];
  for (const r of rows) {
    const pos = getPosition(r.pos_38);
    if (!pos) continue;
    const trades = db.prepare("SELECT ts, side, price, qty FROM trades WHERE position_id = ? ORDER BY ts, id").all(r.pos_38) as Array<{ ts: number; side: string; price: number; qty: number }>;
    const beli = trades.filter((t) => t.side === "BUY");
    const qtyBeli = beli.reduce((a, b) => a + b.qty, 0);
    const harga = (pos.avg_entry_price ?? 0) > 0 ? pos.avg_entry_price! : (beli[0]?.price ?? 0);
    if (!(qtyBeli > 0) || !(harga > 0)) continue;
    const jual = trades.filter((t) => t.side === "SELL").map((t) => ({ ts: t.ts, harga: t.price, qty: t.qty }));
    const hargaKini = getTokenById(pos.token_id)?.price_usd ?? harga;
    out.push({
      sinyalId: r.id, posId: r.pos_38, address: r.address, symbol: r.symbol, masuk: beli[0]?.ts ?? pos.opened_at,
      harga, qtyBeli, modal: pos.capital_usd, rtPct: r.roundtrip_38, jual,
      terbuka: pos.status === "OPEN", hargaKini, tutup: pos.closed_at ?? Date.now(),
    });
  }
  return out;
}

/**
 * Jalankan ULANG satu posisi pada ukuran `modal` yang benar-benar dialokasikan rekening. Biaya memakai RUGI
 * PUTARAN TERUKUR posisi itu sendiri (`dipliq_quote` fase masuk) — setengahnya per sisi — plus biaya tetap
 * $0,207/tx. PnL TIDAK diskalakan dari hasil $38 karena biaya tetap tidak proporsional terhadap ukuran.
 * Posisi yang MASIH TERBUKA dilaporkan `unresolved`: `netStres` menilai sisa −100 %, persis aturan riset.
 */
export function jalankanUlangDl(b: BarisReplay, modal: number): Trade {
  const pct = (b.rtPct !== null && Number.isFinite(b.rtPct) ? b.rtPct : 5.30) / 200;   // tanpa quote → tier termahal (konservatif)
  const tetap = TETAP_SOL_PER_TX;
  const qty0 = (modal - modal * pct - tetap) / b.harga;
  let kas = 0, biaya = modal * pct + tetap;
  const arus: Array<{ ts: number; kas: number }> = [];
  const tanda: Array<{ ts: number; nilai: number }> = [{ ts: b.masuk, nilai: qty0 * b.harga }];
  let sisaPorsi = 1;
  for (const j of b.jual) {
    const porsi = Math.min(sisaPorsi, j.qty / b.qtyBeli);
    if (!(porsi > 0)) continue;
    const kotor = qty0 * porsi * j.harga, bersih = kotor * (1 - pct) - tetap;
    kas += bersih; biaya += kotor - bersih; sisaPorsi -= porsi;
    arus.push({ ts: j.ts, kas: bersih });
    tanda.push({ ts: j.ts, nilai: qty0 * sisaPorsi * j.harga });
  }
  if (b.terbuka) {
    const eksposur = qty0 * sisaPorsi * b.hargaKini;
    const kasSebelum = kas;
    if (sisaPorsi > 0) {
      const kotor = eksposur, bersih = kotor * (1 - pct) - tetap;
      kas += bersih; biaya += kotor - bersih;
      arus.push({ ts: b.tutup, kas: bersih });
    }
    return { pada: b.masuk, keluar: b.tutup, net: kas - modal, netTanpaFee: 0, alasan: "unresolved (posisi masih terbuka)", status: "unresolved", netStres: kasSebelum - modal, eksposur, biaya, arus, tanda };
  }
  return { pada: b.masuk, keluar: b.tutup, net: kas - modal, netTanpaFee: 0, alasan: "selesai", status: "selesai", netStres: kas - modal, eksposur: 0, biaya, arus, tanda };
}

export interface RingkasDl {
  nSinyal: number; nMasuk: number; nTanpaQuote: number; nDitolak: number; nFill: number;
  tokenUnik: number; target: number; hari: number; hariAnggaran: number; batasIso: string;
  pusat: HasilPortofolio | null; stres: HasilPortofolio | null;
  konsentrasi: { symbol: string; net: number; share: number } | null;
  rtMedian: number | null; nTerbuka: number; vonis: string;
}

const median = (v: number[]): number | null => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };

/** Ringkasan DL untuk `/pm`: penyebut penuh, token unik BARU, dua replay rekening $40 (pusat & stres). */
export function ringkasDl(): RingkasDl | null {
  const cfg = getConfig().dipliq;
  if (!cfg.aktif) return null;
  const db = getDb();
  const mulai = Date.parse(cfg.mulaiIso);
  const st = db.prepare("SELECT status, COUNT(*) n FROM dipliq_sinyal WHERE pada >= ? GROUP BY status").all(mulai) as Array<{ status: string; n: number }>;
  const per = (k: string): number => st.find((x) => x.status === k)?.n ?? 0;
  const nSinyal = st.reduce((a, b) => a + b.n, 0);
  const tokenUnik = (db.prepare("SELECT COUNT(DISTINCT lower(address)) n FROM dipliq_sinyal WHERE status = 'masuk' AND pada >= ?").get(mulai) as { n: number }).n;
  const rt = (db.prepare("SELECT roundtrip_pct r FROM dipliq_quote WHERE fase = 'masuk' AND modal_usd >= 20 AND roundtrip_pct IS NOT NULL AND pada >= ?").all(mulai) as Array<{ r: number }>).map((x) => x.r);

  const baris = bacaBarisReplay();
  const sinyal: SinyalPortofolio[] = baris.map((b) => ({
    id: `DL${b.sinyalId}`, chain: "solana", label: b.symbol ?? b.address.slice(0, 6), waktu: b.masuk,
    jalankan: (modal: number) => jalankanUlangDl(b, modal),
  }));
  const opsi = { saldoAwal: 40, cadanganGas: 2, maksPosisiChain: 1 };
  const pusat = sinyal.length ? replaySatuRekening(sinyal, opsi) : null;
  const stres = sinyal.length ? replaySatuRekening(sinyal, { ...opsi, stres: true }) : null;

  // Konsentrasi: berapa persen untung datang dari SATU token (pembunuh sel ini di riset — PAID 62 %).
  let konsentrasi: RingkasDl["konsentrasi"] = null;
  if (pusat) {
    const per2 = new Map<string, number>();
    for (const b of pusat.baris) if (b.status === "masuk") per2.set(b.label ?? b.id, (per2.get(b.label ?? b.id) ?? 0) + b.net);
    const total = [...per2.values()].reduce((a, b) => a + b, 0);
    const top = [...per2.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) konsentrasi = { symbol: top[0], net: top[1], share: total !== 0 ? (top[1] / total) * 100 : 0 };
  }

  const hari = Math.max(0, Math.floor((Date.now() - mulai) / 86400e3)) + 1;
  const batas = new Date(mulai + cfg.hariAnggaran * 86400e3);
  const cukup = tokenUnik >= cfg.targetToken;
  const netPusat = pusat?.realized ?? 0, netStres = stres?.realized ?? 0;
  const vonis = hari < cfg.hariAnggaran
    ? `berjalan (hari ${hari}/${cfg.hariAnggaran})`
    : !cukup ? `BELUM TERUKUR — ${tokenUnik}/${cfg.targetToken} token unik; TIDAK diperpanjang otomatis, putuskan ulang anggarannya`
      : netPusat > 0 && netStres > 0 ? "LANJUT ke paper dengan kartu (≥ 30 token unik, pusat & stres positif)"
        : "TUTUP varian ini (net ≤ 0)";

  return {
    nSinyal, nMasuk: per("masuk"), nTanpaQuote: per("tanpa_quote"), nDitolak: per("ditolak"), nFill: baris.length,
    tokenUnik, target: cfg.targetToken, hari, hariAnggaran: cfg.hariAnggaran, batasIso: batas.toISOString().slice(0, 10),
    pusat, stres, konsentrasi, rtMedian: median(rt), nTerbuka: baris.filter((b) => b.terbuka).length, vonis,
  };
}

/** Baris `/pm` untuk varian DL. Tidak pernah dikirim sebagai kartu actionable. */
export function barisPmDl(): string[] {
  const r = ringkasDl();
  if (!r) return [];
  const usd = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;
  const out = [
    `\n🧊 DL DIPLIQ (shadow prospektif, sel BEKU, TANPA kartu — bukan di pt.varianGerbang): ` +
    `${r.nSinyal} sinyal (masuk ${r.nMasuk}, tanpa_quote ${r.nTanpaQuote}, ditolak ${r.nDitolak}) · fill ${r.nFill}` +
    `${r.nTerbuka ? ` (${r.nTerbuka} masih terbuka = unresolved)` : ""}`,
    `  token unik BARU sejak ${new Date(Date.parse(getConfig().dipliq.mulaiIso)).toISOString().slice(0, 10)}: ` +
    `${r.tokenUnik}/${r.target}${r.rtMedian !== null ? ` · rugi putaran terukur median $38 ${r.rtMedian.toFixed(2)} %` : ""}`,
  ];
  if (r.pusat && r.stres) {
    out.push(`  replay rekening $40 — PUSAT $40 → $${r.pusat.saldoAkhir.toFixed(2)} (${usd(r.pusat.realized)}, MDD ${r.pusat.maxDrawdownPct.toFixed(1)} %, masuk ${r.pusat.nMasuk}/${r.pusat.nSinyal}, lewat slot ${r.pusat.nDilewatiSlot}) · ` +
      `STRES $40 → $${r.stres.saldoAkhir.toFixed(2)} (${usd(r.stres.realized)}, masuk ${r.stres.nMasuk}/${r.stres.nSinyal})`);
  }
  if (r.konsentrasi) out.push(`  konsentrasi token terbesar: $${r.konsentrasi.symbol} ${usd(r.konsentrasi.net)} = ${r.konsentrasi.share.toFixed(0)} % dari net (pembunuh sel ini di riset: PAID 62 %)`);
  out.push(`  anggaran berhenti hari ke-${r.hariAnggaran} (${r.batasIso}): ${r.vonis}`);
  return out;
}
