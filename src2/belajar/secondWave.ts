import { getConfig } from "../config.js";
import { getDb, kvDel, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getTokenById, listOpenPositions, type TokenRow } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import type { TradePlan } from "../dagang/strategi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { catatSinyal } from "./sinyal.js";
import { binTertutup, median, type BarisArus } from "./arusBin.js";
import { catatObservasi, HORIZON_BEKU } from "./observasiLedger.js";

// ============================================================================
// SECOND WAVE (SW) — varian paper dari PDF `mage-cli_Solana_Second_Wave_Hunter.pdf` (mage, x.com/magersih).
// Aturan diekstrak apa adanya di `docs/riset/RANCANGAN-SW.md` (kutipan per halaman); hasil uji setia ada di
// `docs/riset/hasil-sw.md` + `hasil-sw.json` (alat: `src2/alat/bt-sw.ts`).
//
// ⚠ VONIS UJI 17 Sep 2026: **TIDAK LOLOS**. 98 kandidat / 98 token unik Solana (15 hari), n 89, menang 7 %,
//   total −$96,7 pada modal $8 (−$300,8 pada $38); replay satu rekening $40 → $7,17 (MDD −82 %). Tidak ada satu
//   pun dari 36 exit grid baku, 3 jendela basis, 2 mode entry, atau 30 varian sensitivitas ±20 % yang positif.
//   Karena itu varian ini dipasang dengan **`sw.aktif = false`** — MEREKAM & MENGIRIM KARTU saja (`sw.pindai`),
//   tidak membuka posisi. SW juga TIDAK ada di `pt.varianGerbang`, jadi tidak bisa naik ke live otomatis.
//   Menyalakan: `sw.aktif = true` — hanya setelah uji ulang itu positif.
//
// ── PERBAIKAN FIDELITY 17 Sep 2026 (review Astra `astra/usulan/20260917-pdf-fidelity-profit.md` §2) ──
//   1. VOLUME: `vol24h_usd` adalah jendela ROLLING 24 jam — ia TIDAK bisa membuktikan "penjualan mereda lalu
//      permintaan kembali" (PDF hal. 2–3), karena perubahannya juga berasal dari volume lama yang keluar jendela.
//      Sekarang stage 6 memakai VOLUME BIN TERTUTUP (5 mnt) dari tape swap: `wb_tape` (whobought) atau `rh_swap`.
//      `token_snapshots` TIDAK punya kolom volume per interval (hanya `vol24h_usd`/`vol1h_usd`, keduanya rolling),
//      jadi selisih antar-snapshot sengaja TIDAK dipakai sebagai proksi. Tanpa tape → fitur D = **UNKNOWN**
//      (null, bukan 0/1) dan kandidat berstatus **"observasi"**, bukan "lulus".
//   2. HOLDER ≠ QUALITY WALLET: holder count datar/naik sekarang menjadi fitur E ("holder") sendiri. Fitur
//      kualitas wallet Q hanya dihitung bila ada TAPE BERLABEL (handle KOL/trader terpantau di `wb_tape`);
//      tanpa itu Q = UNKNOWN dan tidak pernah menaikkan skor.
//   3. SAFETY: tanpa `security_json`/`gmgn_json` hasilnya **UNKNOWN** (skor null), bukan `tolak:null, skor 1` yang
//      terbaca seperti "lulus dengan risiko yang sudah diverifikasi". Hard-safety (honeypot/pajak/mint/freeze/
//      top-10/bundle/sniper/wash yang TERBACA) tetap menolak; soft-unknown hanya menurunkan status ke observasi.
//   4. DUA ENTRY PDF hal. 5 menjadi DUA LENGAN TERPISAH dengan definisi observable yang DIBEKUKAN (AMBANG_ENTRY_SW):
//      • BASE-DIP  = tekanan jual USD per bin turun ≥ `jualTurunMinPct` % vs median `medianJam` jam
//                    DAN harga tidak membuat low baru selama `binTanpaLowBaru` bin
//                    DAN harga masih ≤ lantai basis × `dipAtas`.
//      • RECLAIM   = `reclaimBar` bar berturut-turut TUTUP di atas level (atap basis & atap periode sebelumnya)
//                    DAN volume bin terakhir ≥ median volume bin basis.
//      Keduanya butuh volume/tekanan jual TERUKUR; bila UNKNOWN, lengan itu tidak bisa menyala (bukan "lolos").
//
// Job "second-wave" 60 dtk, DB SAJA (tanpa RPC/HTTP kecuali bukaPosisiUji saat sw.aktif).
// Pipeline per token (13 stage PDF, kausal — hanya data ≤ sekarang):
//   1 universe (mcap 80k–3M · liq ≥25k · umur ≥24 j) → 2 prior run (ekspansi terverifikasi) → 3 pullback 50–85 %
//   → 4 hard safety (honeypot/pajak>5 %/mint/freeze/top-10/bundle) → 5 struktur → 6 volume bin → 7 holder
//   → 7b kualitas wallet (tape berlabel) → 8 likuiditas (peringkat) → 9 skor → 12 ambang → 10 rank, maks 8
//   → 11 entry base-dip/reclaim → 12 invalidation = lantai basis → 13 TP1 resistance, TP2 prior high.
//
// Logika penilaian di berkas ini adalah KEMBARAN dari `src2/alat/bt-sw.ts`. bt-sw BELUM dipindahkan ke volume bin
// karena tape swap historis per token (Solana, 15 hari) TIDAK ADA di DB — lihat catatan di kepala bt-sw.ts.
// Uji sintetis tanpa jaringan: `npx tsx src2/alat/uji-sw.ts` + `npx tsx src2/alat/uji-semantik-data.ts`.
// ============================================================================

export const KODE_VARIAN_SW = "SW";

/** Definisi observable DUA ENTRY PDF hal. 5 — DIBEKUKAN 17 Sep 2026, jangan digoyang tanpa uji ulang. */
/**
 * Metadata pembekuan (rationale/versi/waktu/universe/kasus desain yang SUDAH dilihat: ARGUS/OPTIMUS/MUSEBOOK)
 * ada di `src2/keputusan/aturanVersi.ts` → `SW-ENTRY-1`; tiap kandidat mencatat versi itu di shadow ledger.
 */
export const AMBANG_ENTRY_SW = {
  binMenit: 5,            // lebar bin tertutup untuk volume & tekanan jual
  medianJam: 6,           // baseline token SENDIRI (bukan ambang lintas token)
  jualTurunMinPct: 40,    // X: tekanan jual USD per bin turun ≥ 40 % vs median 6 jam
  binTanpaLowBaru: 6,     // N: harga tidak membuat low baru selama 6 bin (30 mnt)
  reclaimBar: 2,          // tutup 2 bar di atas level
} as const;

export interface ParamSW {
  mcapMin: number; mcapMaks: number; liqMin: number; umurJamMin: number;
  ddMin: number; ddMaks: number; ddSehatAtas: number; skorMin: number;
  runNone: number; runModerat: number; runJelas: number; top10Maks: number; bundleMaks: number;
  basisMenit: number; kompresiMaks: number; volKeringMaks: number; volKembaliMin: number;
  holderJatuhMaks: number; dipAtas: number; bufferSlPct: number;
}
export function paramDariConfig(): ParamSW {
  const s = getConfig().sw;
  return {
    mcapMin: s.mcapMin, mcapMaks: s.mcapMaks, liqMin: s.liqMin, umurJamMin: s.umurJamMin,
    ddMin: s.ddMin / 100, ddMaks: s.ddMaks / 100, ddSehatAtas: s.ddSehatAtas / 100, skorMin: s.skorMin,
    runNone: s.runNone, runModerat: s.runModerat, runJelas: s.runJelas, top10Maks: s.top10Maks, bundleMaks: s.bundleMaks,
    basisMenit: s.basisMenit, kompresiMaks: s.kompresiMaks / 100, volKeringMaks: s.volKeringMaks / 100,
    volKembaliMin: s.volKembaliMin, holderJatuhMaks: s.holderJatuhPct / 100, dipAtas: 1 + s.dipAtasPct / 100,
    bufferSlPct: s.bufferSlPct,
  };
}

/** Kualitas wallet dari TAPE BERLABEL saja (handle KOL / trader terpantau). null = tidak ada tape berlabel. */
export interface KualitasTape { beliUsd: number; jualUsd: number; wallet: number; label: number }

export interface Deret {
  ts: number[]; p: number[]; mc: Array<number | null>; liq: Array<number | null>; hold: Array<number | null>;
  /** rolling 24 jam DexScreener — DIAGNOSTIK SAJA, tidak pernah menilai stage 6. */
  vol24h: Array<number | null>;
  /** USD swap pada bin TERTUTUP yang berakhir di ts[i]; null = tidak terukur untuk bin itu. */
  volBin: Array<number | null>;
  beliBin: Array<number | null>;
  jualBin: Array<number | null>;
  /** "wb_tape" | "rh_swap" | null. null = UNKNOWN untuk chain/token ini (BUKAN nol volume). */
  sumberBin: string | null;
  /**
   * 0–1 cakupan nominal swap pada bin; null/undefined = tidak terukur (UNKNOWN, bukan 0). Opsional supaya alat
   * uji lama yang merakit `Deret` sendiri tetap kompilasi.
   */
  cakupanUsd?: number | null;
  binMenit: number;
  /** kualitas wallet dari tape berlabel di jendela basis; null = UNKNOWN. */
  kualitas: KualitasTape | null;
}

export type StatusSW = "lulus" | "observasi" | "tolak";
export interface LenganSW { nyala: boolean; unknown: boolean; alasan: string }
export interface HasilSW {
  lolos: boolean;                 // status === "lulus" (gate lengkap, tanpa UNKNOWN pada fitur wajib)
  status: StatusSW;
  tolak: string | null;
  skor: number; skorMaks: number; // skor dihitung dari FITUR YANG DIKETAHUI saja
  A: number; B: number; C: number; E: number;
  D: number | null;               // volume bin — null = UNKNOWN
  Q: number | null;               // kualitas wallet — null = UNKNOWN
  F: number | null;               // safety — null = UNKNOWN
  skorLiq: number;
  unknown: string[];
  dd: number; priorHigh: number; rasioRun: number; lantai: number; tp1: number; tp2: number;
  mode: "base-dip" | "reclaim" | null;
  lengan: { baseDip: LenganSW; reclaim: LenganSW };
  alasan: string[];
}
const gagal = (t: string): HasilSW => ({
  lolos: false, status: "tolak", tolak: t, skor: 0, skorMaks: 0,
  A: 0, B: 0, C: 0, E: 0, D: null, Q: null, F: null, skorLiq: 0, unknown: [],
  dd: 0, priorHigh: 0, rasioRun: 0, lantai: 0, tp1: 0, tp2: 0, mode: null,
  lengan: { baseDip: { nyala: false, unknown: true, alasan: "tidak dinilai" }, reclaim: { nyala: false, unknown: true, alasan: "tidak dinilai" } },
  alasan: [],
});

const at = (a: Array<number | null>, i: number): number | null => a[i] ?? null;
const minR = (a: number[], i0: number, i1: number): number => { let v = Infinity; for (let i = i0; i <= i1; i++) v = Math.min(v, a[i]!); return v; };
const maksR = (a: number[], i0: number, i1: number): number => { let v = -Infinity; for (let i = i0; i <= i1; i++) v = Math.max(v, a[i]!); return v; };
const idxSampai = (ts: number[], batas: number): number => { let lo = 0, hi = ts.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m]! <= batas) { r = m; lo = m + 1; } else hi = m - 1; } return r; };

export interface HasilSafetySW {
  /** hard gate TERBACA dan dilanggar → tolak (bukan unknown). */
  tolak: string | null;
  /** 0–2, atau null = UNKNOWN (tidak ada data sama sekali). */
  skor: 0 | 1 | 2 | null;
  unknown: boolean;
  catatan: string;
}

/**
 * STAGE 4 (hal. 2 PDF) — HARD SAFETY vs SOFT UNKNOWN (koreksi Astra §2/§3).
 * • Field terbaca yang melanggar (honeypot/pajak/mint/freeze/top-10/bundle/sniper/wash) → `tolak`.
 * • Data lengkap & bersih → skor 2. Data ada tetapi tidak lengkap → skor 1.
 * • TIDAK ADA data sama sekali → `skor: null, unknown: true`. Ini BUKAN "acceptable risk terverifikasi";
 *   PDF hal. 7 memang mengizinkan skor 1 untuk FLOW yang unknown, bukan menjadikan hard gate keselamatan lulus.
 */
export function nilaiSafetySW(token: TokenRow, p: ParamSW): HasilSafetySW {
  const baca = (raw: unknown): Record<string, unknown> | null => {
    if (typeof raw !== "string" || raw.length === 0) return null;
    try { return JSON.parse(raw) as Record<string, unknown>; } catch { return null; }
  };
  const s = baca((token as unknown as { security_json?: unknown }).security_json);
  const g = baca((token as unknown as { gmgn_json?: unknown }).gmgn_json);
  if (!s && !g) return { tolak: null, skor: null, unknown: true, catatan: "tidak ada security_json/gmgn_json — keselamatan UNKNOWN" };
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : null);
  const keras = (t: string): HasilSafetySW => ({ tolak: t, skor: 0, unknown: false, catatan: `hard gate terbaca & dilanggar: ${t}` });
  if (bool(s?.["isHoneypot"]) === true || bool(g?.["isHoneypot"]) === true) return keras("honeypot");
  const bt = num(s?.["buyTaxPct"]) ?? num(g?.["buyTax"]), st = num(s?.["sellTaxPct"]) ?? num(g?.["sellTax"]);
  if ((bt !== null && bt > 5) || (st !== null && st > 5)) return keras("pajak > 5 %");
  if (bool(s?.["mintAuthority"]) === true || bool(s?.["isMintable"]) === true) return keras("mint authority aktif");
  if (bool(s?.["freezeAuthority"]) === true) return keras("freeze authority aktif");
  const top10r = num(g?.["top10HolderRate"]);
  const top10 = num(s?.["top10HolderPct"]) ?? (top10r !== null ? top10r * 100 : null);
  const bundR = num(g?.["bundlerRate"]), snipR = num(g?.["sniperRate"]);
  const bundle = bundR !== null ? bundR * 100 : null, sniper = snipR !== null ? snipR * 100 : null;
  if (top10 !== null && top10 > p.top10Maks) return keras(`top-10 ${top10.toFixed(0)} %`);
  if (bundle !== null && bundle > p.bundleMaks) return keras(`bundle ${bundle.toFixed(0)} %`);
  if (sniper !== null && sniper > p.bundleMaks) return keras(`sniper ${sniper.toFixed(0)} %`);
  if (bool(g?.["isWashTrading"]) === true) return keras("wash trading");
  const bersih = bool(s?.["dataLengkap"]) === true && top10 !== null && top10 <= 30 && (bundle === null || bundle <= 30);
  return bersih
    ? { tolak: null, skor: 2, unknown: false, catatan: "data lengkap, tidak ada pelanggaran" }
    : { tolak: null, skor: 1, unknown: false, catatan: "sebagian field keselamatan terbaca, sisanya tidak" };
}

/** Swing low bermakna (kedalaman ≥ 5 %) — hal. 2 Stage 5 (higher lows / lower lows). */
function swingLows(p: number[], i0: number, i1: number): number[] {
  const out: number[] = [];
  for (let i = i0 + 3; i <= i1 - 3; i++) {
    let lokal = true;
    for (let k = i - 3; k <= i + 3; k++) if (p[k]! < p[i]!) { lokal = false; break; }
    if (!lokal) continue;
    const kiri = maksR(p, Math.max(i0, i - 20), i), kanan = maksR(p, i, Math.min(i1, i + 20));
    if (Math.min(kiri, kanan) >= p[i]! * 1.05 && (out.length === 0 || i - out[out.length - 1]! > 5)) out.push(i);
  }
  return out;
}

/** Pipeline 13 stage PDF pada titik terakhir `d`. Hanya memakai data ≤ indeks itu (kausal). */
export function nilaiSW(d: Deret, lahir: number, safety: HasilSafetySW, p: ParamSW): HasilSW {
  const i = d.ts.length - 1;
  if (i < 20) return gagal("jalur terlalu pendek (< 21 snapshot)");
  const harga = d.p[i]!, t = d.ts[i]!;
  const alasan: string[] = [];
  const unknown: string[] = [];
  // STAGE 1 UNIVERSE
  const mcap = at(d.mc, i), liq = at(d.liq, i);
  if (mcap === null || mcap < p.mcapMin || mcap > p.mcapMaks) return gagal(`mcap ${mcap === null ? "?" : Math.round(mcap)} di luar ${p.mcapMin}–${p.mcapMaks}`);
  if (liq === null || liq < p.liqMin) return gagal(`likuiditas ${liq === null ? "?" : Math.round(liq)} < ${p.liqMin}`);
  const umurJam = (t - lahir) / 3600e3;
  if (umurJam < p.umurJamMin) return gagal(`umur ${umurJam.toFixed(1)} j < ${p.umurJamMin} j (first-wave)`);
  // STAGE 2 PRIOR RUN
  let iHigh = 0; for (let k = 0; k <= i; k++) if (d.p[k]! > d.p[iHigh]!) iHigh = k;
  if (iHigh === 0 || iHigh >= i - 5) return gagal("puncak sebelumnya belum lewat");
  const priorHigh = d.p[iHigh]!, dasar = minR(d.p, 0, iHigh);
  const rasioRun = dasar > 0 ? priorHigh / dasar : 0;
  if (rasioRun < p.runNone) return gagal(`prior run ${rasioRun.toFixed(2)}× = NONE`);
  const liqHigh = at(d.liq, iHigh), holdHigh = at(d.hold, iHigh);
  let liqDasar: number | null = null;
  for (let k = 0; k <= iHigh; k++) { const v = at(d.liq, k); if (v !== null && v > 0 && (liqDasar === null || v < liqDasar)) liqDasar = v; }
  const A = rasioRun >= p.runJelas && liqHigh !== null && liqDasar !== null && liqHigh >= liqDasar * 1.5 ? 2 : rasioRun >= p.runModerat ? 1 : 0;
  alasan.push(`prior run ${rasioRun.toFixed(1)}× (A${A})`);
  // STAGE 4 HARD SAFETY (hard gate menolak; unknown hanya menurunkan status)
  if (safety.tolak !== null) return gagal(`safety: ${safety.tolak}`);
  const F = safety.skor;
  if (F === null) unknown.push("safety: tidak ada data keamanan (UNKNOWN, bukan aman)");
  // jendela basis
  const iB0 = Math.max(iHigh + 1, idxSampai(d.ts, t - p.basisMenit * 60e3));
  const iP0 = Math.max(iHigh + 1, idxSampai(d.ts, t - 2 * p.basisMenit * 60e3));
  if (iB0 >= i - 3) return gagal("jendela basis terlalu tipis");
  const lantaiBasis = minR(d.p, iB0, i), atap = maksR(d.p, iB0, i - 1);
  const lantaiSblm = iP0 < iB0 ? minR(d.p, iP0, iB0) : lantaiBasis, atapSblm = iP0 < iB0 ? maksR(d.p, iP0, iB0) : atap;
  // STAGE 5 STRUCTURE
  const sw = swingLows(d.p, iHigh + 1, i);
  const hl = sw.length >= 2 && d.p[sw[sw.length - 1]!]! > d.p[sw[sw.length - 2]!]! * 1.02;
  const ll = sw.length >= 2 && d.p[sw[sw.length - 1]!]! < d.p[sw[sw.length - 2]!]! * 0.98;
  let jml = 0, sum = 0; for (let k = iB0; k <= i; k++) { jml++; sum += d.p[k]!; }
  const kompresi = jml > 0 && (maksR(d.p, iB0, i) - lantaiBasis) / (sum / jml) <= p.kompresiMaks;
  const reclaimStruk = harga > atapSblm && harga > atap;
  const jebol = harga < lantaiSblm * 0.97;
  const C = jebol || (ll && !reclaimStruk) ? 0 : hl || kompresi || reclaimStruk ? 2 : 1;
  alasan.push(`struktur ${C === 2 ? (reclaimStruk ? "reclaim" : hl ? "higher-low" : "kompresi") : C === 1 ? "tidak jelas" : "jebol/lower-low"} (C${C})`);
  // STAGE 6 VOLUME — BIN TERTUTUP, bukan rolling 24 jam
  let D: number | null = null;
  const volHigh = at(d.volBin, iHigh), volNow = at(d.volBin, i);
  if (d.sumberBin === null) {
    unknown.push("volume: tidak ada tape swap untuk chain ini → volume interval UNKNOWN (vol24h rolling TIDAK dipakai)");
    alasan.push("volume UNKNOWN (D—)");
  } else if (volHigh === null || volNow === null) {
    unknown.push(`volume: bin puncak/terkini tidak tercakup tape ${d.sumberBin}`);
    alasan.push("volume UNKNOWN pada puncak/terkini (D—)");
  } else {
    let volMin = Infinity; for (let k = iHigh; k <= i; k++) { const v = at(d.volBin, k); if (v !== null) volMin = Math.min(volMin, v); }
    if (!Number.isFinite(volMin) || volMin <= 0) { D = 0; }
    else if (volNow < volHigh * 0.05) D = 0;
    else if (volMin <= volHigh * p.volKeringMaks && volNow >= volMin * p.volKembaliMin) D = 2;
    else if (volNow <= volMin * 1.02) D = 0;
    else D = 1;
    alasan.push(`volume bin ${d.binMenit} mnt ${D === 2 ? "kering lalu permintaan kembali" : D === 1 ? "campur" : "hilang/distribusi"} (D${D}, sumber ${d.sumberBin})`);
  }
  // STAGE 7 HOLDER COUNT — fitur SENDIRI, BUKAN bukti quality wallet (koreksi Astra §2)
  const holdNow = at(d.hold, i), iH60 = idxSampai(d.ts, t - p.basisMenit * 60e3);
  const hold60 = iH60 >= 0 ? at(d.hold, iH60) : null;
  let E: number;
  if (holdNow === null || holdHigh === null || holdHigh <= 0) { E = 1; unknown.push("holder count tidak tersedia (dinilai netral E1)"); }
  else if (holdNow < holdHigh * p.holderJatuhMaks) E = 0;
  else if (holdNow >= holdHigh * 0.98 && (hold60 === null || holdNow >= hold60)) E = 2;
  else E = 1;
  alasan.push(`holder count ${E === 2 ? "datar-ke-naik" : E === 1 ? "campur" : "ambruk"} (E${E}) — jumlah alamat, BUKAN kualitas wallet`);
  // STAGE 7b QUALITY WALLET — hanya dari tape BERLABEL
  let Q: number | null = null;
  if (d.kualitas === null || d.kualitas.label === 0) {
    unknown.push("quality-wallet: tidak ada tape berlabel (handle/trader terpantau) → UNKNOWN");
    alasan.push("quality-wallet UNKNOWN (Q—)");
  } else {
    const k = d.kualitas;
    Q = k.beliUsd > k.jualUsd * 1.5 && k.wallet >= 2 ? 2 : k.beliUsd >= k.jualUsd ? 1 : 0;
    alasan.push(`quality-wallet ${k.wallet} wallet berlabel, beli $${Math.round(k.beliUsd)} vs jual $${Math.round(k.jualUsd)} (Q${Q})`);
  }
  // STAGE 3 PULLBACK QUALITY
  const dd = 1 - harga / priorHigh;
  let B: number;
  if (dd > p.ddMaks) { if (!(C === 2 && E === 2)) return gagal(`drawdown ${(dd * 100).toFixed(0)} % > ${(p.ddMaks * 100).toFixed(0)} % tanpa re-akumulasi luar biasa`); B = 1; }
  else if (dd >= p.ddSehatAtas) B = C === 2 && E === 2 ? 2 : 1;
  else if (dd >= p.ddMin) B = C === 2 || E === 2 ? 2 : 1;
  else B = 1;
  alasan.push(`drawdown ${(dd * 100).toFixed(0)} % (B${B})`);
  // STAGE 8 LIQUIDITY (peringkat)
  const liq60 = at(d.liq, Math.max(0, idxSampai(d.ts, t - p.basisMenit * 60e3)));
  const skorLiq = liqHigh !== null && liq < liqHigh * 0.5 ? 0 : liqHigh !== null && liq >= liqHigh * 0.8 && (liq60 === null || liq >= liq60 * 0.95) ? 2 : 1;
  // STAGE 9 & 12 — skor dari ENAM dimensi PDF (hal. 4) yang DIKETAHUI saja; ambang diskalakan ke skorMaks.
  // Q (quality wallet) sengaja TIDAK masuk skor: ia fitur pemisah dari E, dan bila UNKNOWN ia hanya
  // menurunkan status ke "observasi" — tidak boleh menggelembungkan maupun mengempiskan skor PDF.
  const fitur: Array<number | null> = [A, B, C, D, E, F];
  let skor = 0, nTahu = 0;
  for (const v of fitur) if (v !== null) { skor += v; nTahu++; }
  const skorMaks = nTahu * 2;
  const ambang = Math.ceil((p.skorMin / 12) * skorMaks);   // 6 dimensi × 2 = 12 bila semua diketahui
  const lengan = nilaiLengan(d, i, iB0, harga, lantaiBasis, Math.max(atap, atapSblm), p);
  const dasarHasil = {
    skor, skorMaks, A, B, C, D, E, Q, F, skorLiq, unknown, dd, priorHigh, rasioRun, lengan, alasan,
  };
  if (skor < ambang) return { ...gagal(`skor ${skor}/${skorMaks} < ${ambang}`), ...dasarHasil, status: "tolak" as const, tolak: `skor ${skor}/${skorMaks} < ${ambang}` };
  // STAGE 11 ENTRY — dua lengan terpisah.
  // Bila kedua lengan TERUKUR tetapi tidak menyala → TOLAK (memang belum ada pemicu).
  // Bila kedua lengan UNKNOWN → kandidat OBSERVASI: gate lain yang terukur sudah lulus, pemicunya yang
  // tidak bisa diukur. Tidak pernah membuka posisi; hanya boleh menjadi kartu berlabel (keputusan direktur
  // 17 Sep: ketat untuk POSISI, kartu observasi boleh untuk trading manual pemilik).
  const mode: HasilSW["mode"] = lengan.reclaim.nyala ? "reclaim" : lengan.baseDip.nyala ? "base-dip" : null;
  if (mode === null) {
    if (!(lengan.reclaim.unknown && lengan.baseDip.unknown)) {
      const t2 = "belum ada pemicu entry (bukan reclaim, bukan base-dip)";
      return { ...gagal(t2), ...dasarHasil, status: "tolak" as const, tolak: t2 };
    }
    unknown.push("pemicu entry: UNKNOWN (tekanan jual/volume per bin tidak terukur)");
  }
  // STAGE 12 & 13
  const lantai = lantaiBasis * (1 - p.bufferSlPct / 100);
  let tp1 = Infinity;
  for (let k = iHigh + 1; k <= i - 3; k++) {
    let lokal = true; for (let q = Math.max(iHigh + 1, k - 3); q <= Math.min(i, k + 3); q++) if (d.p[q]! > d.p[k]!) { lokal = false; break; }
    if (lokal && d.p[k]! > harga * 1.05) tp1 = Math.min(tp1, d.p[k]!);
  }
  if (!Number.isFinite(tp1) || tp1 >= priorHigh) tp1 = harga + (priorHigh - harga) / 2;
  // "lulus" hanya bila SELURUH fitur wajib terukur (volume bin & safety) — selain itu OBSERVASI.
  const status: StatusSW = unknown.length === 0 ? "lulus" : "observasi";
  return { ...dasarHasil, lolos: status === "lulus", status, tolak: null, lantai, tp1, tp2: priorHigh, mode };
}

/**
 * DUA LENGAN ENTRY PDF hal. 5 dengan definisi observable BEKU (AMBANG_ENTRY_SW).
 * Keduanya butuh data terukur; `unknown: true` berarti lengan TIDAK bisa dinyatakan menyala maupun mati.
 */
export function nilaiLengan(
  d: Deret, i: number, iB0: number, harga: number, lantaiBasis: number, level: number, p: ParamSW,
): { baseDip: LenganSW; reclaim: LenganSW } {
  const A = AMBANG_ENTRY_SW;
  // ── BASE-DIP ──
  let baseDip: LenganSW;
  if (d.sumberBin === null) baseDip = { nyala: false, unknown: true, alasan: `tekanan jual per bin UNKNOWN (tidak ada tape swap)` };
  else {
    const nBin = A.binTanpaLowBaru;
    const iMedian = idxSampai(d.ts, d.ts[i]! - A.medianJam * 3600e3);
    const seriJual: number[] = [];
    for (let k = Math.max(0, iMedian); k <= i; k++) { const v = at(d.jualBin, k); if (v !== null) seriJual.push(v); }
    const jualTerkini: number[] = [];
    for (let k = Math.max(0, i - nBin + 1); k <= i; k++) { const v = at(d.jualBin, k); if (v !== null) jualTerkini.push(v); }
    const medBaseline = median(seriJual), medTerkini = median(jualTerkini);
    if (medBaseline === null || medTerkini === null || seriJual.length < nBin * 2 || jualTerkini.length < nBin) {
      baseDip = { nyala: false, unknown: true, alasan: `tekanan jual per bin UNKNOWN (${seriJual.length} bin baseline, ${jualTerkini.length}/${nBin} bin terkini)` };
    } else {
      const turunPct = medBaseline > 0 ? (1 - medTerkini / medBaseline) * 100 : 0;
      const jualMereda = turunPct >= A.jualTurunMinPct;
      const iN = Math.max(iB0, i - nBin + 1);
      const lowSebelum = iN - 1 >= iB0 ? minR(d.p, iB0, iN - 1) : lantaiBasis;
      const lowTerkini = minR(d.p, iN, i);
      const tanpaLowBaru = lowTerkini >= lowSebelum;
      const diZona = harga <= lantaiBasis * p.dipAtas;
      baseDip = {
        nyala: jualMereda && tanpaLowBaru && diZona, unknown: false,
        alasan: `jual/bin ${medTerkini.toFixed(0)} vs median ${A.medianJam} j ${medBaseline.toFixed(0)} (−${turunPct.toFixed(0)} %, butuh ≥ ${A.jualTurunMinPct} %)` +
          ` · low ${nBin} bin ${tanpaLowBaru ? "tidak baru" : "BARU"} · ${diZona ? "di zona dasar" : "di luar zona dasar"}`,
      };
    }
  }
  // ── RECLAIM ──
  let reclaim: LenganSW;
  let tutupDiAtas = true;
  for (let k = i - A.reclaimBar + 1; k <= i; k++) { if (k < 0 || d.p[k]! <= level) { tutupDiAtas = false; break; } }
  if (d.sumberBin === null) reclaim = { nyala: false, unknown: true, alasan: `${A.reclaimBar} bar di atas level ${tutupDiAtas ? "YA" : "tidak"}, tetapi volume bin UNKNOWN` };
  else {
    const volBasis: number[] = [];
    for (let k = iB0; k <= i; k++) { const v = at(d.volBin, k); if (v !== null) volBasis.push(v); }
    const medVol = median(volBasis), volNow = at(d.volBin, i);
    if (medVol === null || volNow === null || volBasis.length < 4) reclaim = { nyala: false, unknown: true, alasan: `${A.reclaimBar} bar di atas level ${tutupDiAtas ? "YA" : "tidak"}, volume bin tidak tercakup` };
    else reclaim = {
      nyala: tutupDiAtas && volNow >= medVol, unknown: false,
      alasan: `${A.reclaimBar} bar tutup di atas ${level.toPrecision(4)}: ${tutupDiAtas ? "YA" : "tidak"} · volume bin ${volNow.toFixed(0)} vs median basis ${medVol.toFixed(0)}`,
    };
  }
  return { baseDip, reclaim };
}

// ═══════════════════════════════ pemuatan data ═══════════════════════════════
const qDeret = `SELECT ts, price_usd p, mcap_usd mc, liquidity_usd liq, vol24h_usd vol, holder_count hold
                  FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd > 0 ORDER BY ts`;

interface BarisTape extends BarisArus { label: string | null }

/**
 * Tape SWAP untuk satu token. SATU sumber per chain (tidak dicampur agar tidak dobel-hitung).
 * `wb_tape` = tape whobought (Solana/BSC/RH/Base) dengan label handle; `rh_swap` = indexer V4 Robinhood.
 * `token_snapshots` TIDAK punya volume per interval, jadi tidak dipakai di sini.
 */
export function muatTape(token: TokenRow, dari: number, sampai: number): { rows: BarisTape[]; sumber: string | null } {
  const db = getDb();
  const chain = (token.chain ?? "").toLowerCase();
  const alamat = token.address ?? "";
  if (!alamat) return { rows: [], sumber: null };
  if (chain === "robinhood") {
    const rh = db.prepare(
      // `token` di rh_swap SELALU disimpan huruf kecil (rhSwap.ts: l.address.toLowerCase()), diperiksa di produksi:
      // 0 baris dengan token <> lower(token). `lower(token)` di sisi KOLOM membuat indeks idx_rh_swap_token_pada
      // tak terpakai — SQLite malah memindai idx_rh_swap_wallet_pada seluruhnya: 92.834 ms untuk SATU panggilan,
      // yaitu 93 detik event loop mati (better-sqlite3 sinkron). Dengan `token = lower(?)`: 6 ms. (18 Sep 2026)
      "SELECT pada ts, arah, usd, wallet FROM rh_swap WHERE token = lower(?) AND pada BETWEEN ? AND ?",
    ).all(alamat, dari, sampai) as Array<{ ts: number; arah: number | null; usd: number | null; wallet: string | null }>;
    if (rh.length === 0) return { rows: [], sumber: null };
    return {
      sumber: "rh_swap",
      rows: rh.map((r) => ({
        ts: r.ts, jenis: "swap" as const,
        arah: r.arah === 1 ? ("beli" as const) : r.arah === 0 ? ("jual" as const) : null,
        usd: typeof r.usd === "number" && Number.isFinite(r.usd) ? r.usd : null,
        wallet: r.wallet ?? null, label: null,
      })),
    };
  }
  const wb = db.prepare(
    "SELECT ts_ms ts, side, usd, wallet, handle FROM wb_tape WHERE chain = ? AND lower(token_address) = lower(?) AND ts_ms BETWEEN ? AND ?",
  ).all(chain, alamat, dari, sampai) as Array<{ ts: number; side: string; usd: number | null; wallet: string | null; handle: string | null }>;
  if (wb.length === 0) return { rows: [], sumber: null };
  return {
    sumber: "wb_tape",
    rows: wb.map((r) => ({
      ts: r.ts, jenis: "swap" as const,
      arah: r.side === "BUY" ? ("beli" as const) : r.side === "SELL" ? ("jual" as const) : null,
      usd: typeof r.usd === "number" && Number.isFinite(r.usd) ? r.usd : null,
      wallet: r.wallet ?? null, label: r.handle ?? null,
    })),
  };
}

/** Deret snapshot + volume/tekanan jual per bin TERTUTUP + kualitas wallet dari tape berlabel. */
export function muatDeret(token: TokenRow, sejak: number, kini = Date.now()): Deret {
  const rows = getDb().prepare(qDeret).all(token.id, sejak) as Array<{ ts: number; p: number; mc: number | null; liq: number | null; vol: number | null; hold: number | null }>;
  const d: Deret = {
    ts: rows.map((r) => r.ts), p: rows.map((r) => r.p), mc: rows.map((r) => r.mc), liq: rows.map((r) => r.liq),
    hold: rows.map((r) => r.hold), vol24h: rows.map((r) => r.vol),
    volBin: rows.map(() => null), beliBin: rows.map(() => null), jualBin: rows.map(() => null),
    sumberBin: null, cakupanUsd: null, binMenit: AMBANG_ENTRY_SW.binMenit, kualitas: null,
  };
  if (!rows.length) return d;
  const tape = muatTape(token, sejak, kini);
  if (tape.sumber === null) return d;                  // UNKNOWN — bukan nol
  const binMs = AMBANG_ENTRY_SW.binMenit * 60e3;
  const ring = binTertutup(tape.rows, sejak, kini, binMs);
  const peta = new Map<number, { vol: number; beli: number; jual: number; terukur: boolean }>();
  for (const b of ring.bin) peta.set(b.t1, { vol: b.beliUsd + b.jualUsd, beli: b.beliUsd, jual: b.jualUsd, terukur: b.terukur });
  for (let i = 0; i < d.ts.length; i++) {
    const akhirBin = Math.floor(d.ts[i]! / binMs) * binMs;   // bin TERTUTUP terakhir yang selesai sebelum ts[i]
    const b = peta.get(akhirBin);
    if (b && b.terukur) { d.volBin[i] = b.vol; d.beliBin[i] = b.beli; d.jualBin[i] = b.jual; }
  }
  d.cakupanUsd = ring.cakupanUsd;
  d.sumberBin = ring.cakupanUsd > 0 ? `${tape.sumber} (cakupan USD ${(ring.cakupanUsd * 100).toFixed(0)} %)` : null;
  // kualitas wallet: HANYA baris berlabel
  const berlabel = tape.rows.filter((r) => r.label !== null && r.label !== "" && r.usd !== null && r.arah !== null);
  if (berlabel.length) {
    const w = new Set<string>();
    let beliUsd = 0, jualUsd = 0;
    for (const r of berlabel) { if (r.wallet) w.add(r.wallet.toLowerCase()); if (r.arah === "beli") beliUsd += r.usd!; else jualUsd += r.usd!; }
    d.kualitas = { beliUsd, jualUsd, wallet: w.size, label: berlabel.length };
  }
  return d;
}

/** Maks kartu OBSERVASI per varian per jam (keputusan direktur 17 Sep). */
export const MAKS_KARTU_OBSERVASI = 4;

/**
 * Kuota kartu OBSERVASI: mengembalikan true (dan memakai satu jatah) bila jam berjalan masih punya sisa.
 * Kunci kv menyimpan jam UTC agar jatah otomatis mengatur ulang tiap jam, tanpa job pembersih.
 */
export function ambilJatahKartuObservasi(kunci: string, maks: number, kini: number): boolean {
  const jam = Math.floor(kini / 3600e3);
  const s = kvGetJson<{ jam: number; n: number }>(kunci, { jam: 0, n: 0 });
  const n = s.jam === jam ? s.n : 0;
  if (n >= maks) return false;
  kvSetJson(kunci, { jam, n: n + 1 });
  return true;
}


/**
 * SHADOW LEDGER SW (18 Sep 2026, Astra §3) — "memenuhi definisi beku" = kandidat sudah melewati gerbang
 * universe/safety/struktur dan dinilai skornya, jadi TERMASUK yang akhirnya ditolak di gerbang PEMICU ENTRY dan
 * yang kartunya tidak pernah dikirim (kuota observasi / throttle). Kandidat yang gugur di stage universe bukan
 * kandidat, jadi tidak dicatat — `priorHigh > 0` menandai kandidat yang sudah sampai tahap penilaian.
 */
export const kandidatBekuSW = (h: HasilSW): boolean => h.status !== "tolak" || h.priorHigh > 0;

export function rekamObservasiSw(token: TokenRow, h: HasilSW, d: Deret, kini: number, kartu: boolean, posisi: boolean): void {
  const hilang: Array<"harga" | "tape" | "holder"> = [];
  const harga = token.price_usd ?? null;
  if (!(harga !== null && harga > 0)) hilang.push("harga");
  if (d.sumberBin === null) hilang.push("tape");
  if (!d.hold.some((x) => x !== null)) hilang.push("holder");
  const wajibUnknown: string[] = [];
  if (h.D === null) wajibUnknown.push("volume interval (D)");
  if (h.F === null) wajibUnknown.push("safety (F)");
  if (h.mode === null) wajibUnknown.push("pemicu entry");
  catatObservasi({
    varian: "SW", aturan: "SW_ENTRY", nilaiAmbang: { ...AMBANG_ENTRY_SW }, pada: kini,
    chain: token.chain, ca: token.address, tokenId: token.id, symbol: token.symbol ?? null,
    status: h.status === "tolak" ? "ditolak" : h.status,
    missingRequired: wajibUnknown, hilang,
    alasan: [h.tolak ?? "", ...h.alasan, ...h.unknown].filter(Boolean).join("; ") || "-",
    observedScore: h.skor, observedMax: h.skorMaks, coverage: d.cakupanUsd ?? null,
    entryHarga: harga, entrySumber: "token.price_usd (snapshot terakhir)",
    quotePada: d.ts.length ? d.ts[d.ts.length - 1]! : null, pemicuPada: kini, alertDilihatPada: null,
    horizonJam: HORIZON_BEKU.SW,
    invalidasiHarga: h.lantai > 0 ? h.lantai : null,
    tp1Harga: Number.isFinite(h.tp1) && h.tp1 > 0 ? h.tp1 : null,
    tp2Harga: Number.isFinite(h.tp2) && h.tp2 > 0 ? h.tp2 : null,
    kartuDikirim: kartu, posisiDibuka: posisi,
    catatan: `lengan base-dip ${h.lengan.baseDip.unknown ? "UNKNOWN" : h.lengan.baseDip.nyala ? "NYALA" : "mati"} · reclaim ${h.lengan.reclaim.unknown ? "UNKNOWN" : h.lengan.reclaim.nyala ? "NYALA" : "mati"}`,
  });
}

export interface KandidatSW { token: TokenRow; hasil: HasilSW; deret?: Deret }
const posisiSwTerbuka = (): number => listOpenPositions().filter((pos) => kvGetJson<{ kode?: string }>(`uji_posisi_${pos.id}`, {}).kode === KODE_VARIAN_SW).length;

/** Pindai semesta & kembalikan kandidat terurut (Stage 10: skor → flow → struktur → likuiditas), maks `sw.maksKandidat`. */
export function pindaiSW(kini = Date.now()): KandidatSW[] {
  const cfg = getConfig().sw;
  const p = paramDariConfig();
  const sejak = kini - cfg.jendelaJam * 3600e3;
  const chains = cfg.chains.map((c) => c.toLowerCase());
  const ids = getDb().prepare(
    `SELECT DISTINCT t.id FROM tokens t JOIN token_snapshots s ON s.token_id = t.id
      WHERE lower(t.chain) IN (${chains.map(() => "?").join(",")}) AND s.ts >= ?`,
  ).all(...chains, kini - 30 * 60e3) as Array<{ id: number }>;
  const out: KandidatSW[] = [];
  for (const { id } of ids) {
    const token = getTokenById(id);
    if (!token) continue;
    const lahir = token.pair_created_at ?? token.first_seen_at ?? 0;
    if (lahir === 0) continue;
    const d = muatDeret(token, sejak, kini);
    if (d.ts.length < 21) continue;
    const h = nilaiSW(d, lahir, nilaiSafetySW(token, p), p);
    // Ledger lebih dulu, kartu belakangan: kartu adalah SUBSET ledger (kuota 4/jam mengendalikan spam, bukan
    // bias rekomendasi). Kandidat yang ditolak di gerbang pemicu tetap masuk sebagai 'ditolak'.
    if (kandidatBekuSW(h)) rekamObservasiSw(token, h, d, kini, false, false);
    if (h.status !== "tolak") out.push({ token, hasil: h, deret: d });
  }
  // lulus (tanpa UNKNOWN) selalu di atas observasi
  out.sort((a, b) =>
    Number(b.hasil.status === "lulus") - Number(a.hasil.status === "lulus")
    || b.hasil.skor / Math.max(1, b.hasil.skorMaks) - a.hasil.skor / Math.max(1, a.hasil.skorMaks)
    || b.hasil.C - a.hasil.C || b.hasil.skorLiq - a.hasil.skorLiq);
  return out.slice(0, cfg.maksKandidat);
}

/** Ringkasan fitur yang UNKNOWN untuk baris pertama kartu — sengaja pendek dan eksplisit. */
export function labelUnknownSW(h: HasilSW): string {
  const u: string[] = [];
  if (h.D === null) u.push("volume interval: UNKNOWN");
  if (h.F === null) u.push("safety: UNKNOWN");
  if (h.Q === null) u.push("quality-wallet: UNKNOWN");
  if (h.mode === null) u.push("pemicu entry: UNKNOWN");
  return u.join("; ");
}

const kartuMasuk = (k: KandidatSW, modal: number | null, posId: number | null): string => {
  const t = k.token, h = k.hasil;
  const f = (v: number | null): string => (v === null ? "—" : String(v));
  const kepala = posId !== null
    ? `(paper #${posId})`
    : h.status === "lulus" ? "(pantau)" : `— OBSERVASI (${labelUnknownSW(h)})`;
  const baris = [
    `🌊 SECOND WAVE ${kepala} $${t.symbol ?? "?"} · ${t.chain}`,
    `CA: ${t.address}`,
    `status: ${h.status.toUpperCase()} · skor ${h.skor}/${h.skorMaks} (prior ${h.A} · drawdown ${h.B} · struktur ${h.C} · volume ${f(h.D)} · holder ${h.E} · quality-wallet ${f(h.Q)} · safety ${f(h.F)}), likuiditas ${h.skorLiq}/2`,
    h.mode === null
      ? `entry: BELUM ADA PEMICU TERUKUR (kartu ini bukan ajakan masuk — gate lain yang terukur lulus, pemicunya tidak bisa diukur)`
      : `entry ${h.mode === "reclaim" ? "RECLAIM" : "BASE-DIP"} @ ${(t.price_usd ?? 0).toPrecision(4)}${modal !== null ? ` · $${modal}` : ""}`,
    `  • base-dip: ${h.lengan.baseDip.unknown ? "UNKNOWN" : h.lengan.baseDip.nyala ? "NYALA" : "mati"} — ${h.lengan.baseDip.alasan}`,
    `  • reclaim : ${h.lengan.reclaim.unknown ? "UNKNOWN" : h.lengan.reclaim.nyala ? "NYALA" : "mati"} — ${h.lengan.reclaim.alasan}`,
    `prior run ${h.rasioRun.toFixed(1)}× ke ${h.priorHigh.toPrecision(4)} · drawdown ${(h.dd * 100).toFixed(0)} %`,
    `alasan: ${h.alasan.join(" · ")}`,
  ];
  if (h.unknown.length) baris.push(`❔ UNKNOWN (tidak dianggap lulus): ${h.unknown.join(" · ")}`);
  baris.push(
    `INVALIDATION: lantai akumulasi ${h.lantai.toPrecision(4)} (konfirmasi 2 bacaan)`,
    `PLAN: TP1 ${h.tp1.toPrecision(4)} jual ${Math.round(getConfig().sw.tp1Porsi * 100)} % · TP2 ${h.tp2.toPrecision(4)} jual sisa · scale out, amankan modal, jangan dinikahi`,
  );
  return baris.join("\n");
};

export interface RingkasTickSW { dinilai: number; kandidat: number; observasi: number; kartu: number; masuk: number; keluar: number }

let sibuk = false;
/** Job "second-wave" (60 dtk). */
export async function secondWaveTick(): Promise<RingkasTickSW | null> {
  if (sibuk) return null;
  sibuk = true;
  const ring: RingkasTickSW = { dinilai: 0, kandidat: 0, observasi: 0, kartu: 0, masuk: 0, keluar: 0 };
  try {
    const cfg = getConfig().sw;
    if (!cfg.pindai && !cfg.aktif) return ring;
    const kini = Date.now();
    const kand = pindaiSW(kini);
    ring.dinilai = kand.length;
    ring.kandidat = kand.filter((k) => k.hasil.status === "lulus").length;
    ring.observasi = kand.filter((k) => k.hasil.status === "observasi").length;

    // ── kartu KELUAR untuk posisi SW yang sudah tutup ──
    const terbuka = new Set(listOpenPositions().map((pos) => pos.id));
    for (const kunci of kvGetJson<number[]>("sw_posisi_pantau", [])) {
      if (terbuka.has(kunci)) continue;
      const info = kvGetJson<{ symbol?: string; chain?: string; address?: string } | null>(`sw_pos_${kunci}`, null);
      if (info) {
        notifySinyal(`🌊 SECOND WAVE KELUAR (paper #${kunci}) $${info.symbol ?? "?"} · ${info.chain ?? "?"}\nCA: ${info.address ?? "?"}\nposisi ditutup — lihat laporan varian SW.`);
        kvDel(`sw_pos_${kunci}`);
        ring.keluar++;
      }
    }
    kvSetJson("sw_posisi_pantau", kvGetJson<number[]>("sw_posisi_pantau", []).filter((id) => terbuka.has(id)));

    for (const k of kand) {
      const t = k.token;
      const kunciKartu = `sw_kartu_${t.id}`;
      const lalu = Number(kvGet(kunciKartu) ?? 0);
      const bolehKartu = kini - lalu > cfg.kartuThrottleJam * 3600e3;

      // ── posisi paper: HANYA status "lulus" (observasi = data belum lengkap, bukan sinyal) ──
      let posId: number | null = null, modal: number | null = null;
      if (cfg.aktif && k.hasil.status === "lulus") {
        const kunciUji = `uji_${KODE_VARIAN_SW}_${t.id}`;
        const maks = Math.min(cfg.maksPosisi, getConfig().uji.maksPerVarian);
        if (kvGet(kunciUji) === null && posisiSwTerbuka() < maks) {
          kvSet(kunciUji, String(kini));
          modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
          const naikTp1 = ((k.hasil.tp1 / (t.price_usd ?? k.hasil.tp1)) - 1) * 100;
          const naikTp2 = ((k.hasil.tp2 / (t.price_usd ?? k.hasil.tp2)) - 1) * 100;
          const plan: TradePlan = {
            capitalUsd: modal,
            rungs: [{ label: "UJI_SW", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
            slPct: cfg.lantaiKerasPct,
            slStrukturalPrice: k.hasil.lantai,
            tps: [{ naikPct: Math.max(5, naikTp1), jualPorsi: cfg.tp1Porsi }, { naikPct: Math.max(10, naikTp2), jualPorsi: 1 }],
            trailingPct: null,
            expiresAtMs: kini + 3600e3,
            hargaSaatRencana: t.price_usd ?? 0,
            catatan: [`Uji varian SW (second wave, PDF mage): skor ${k.hasil.skor}/${k.hasil.skorMaks}, lengan ${k.hasil.mode}, prior run ${k.hasil.rasioRun.toFixed(1)}×, drawdown ${(k.hasil.dd * 100).toFixed(0)} %. Invalidation lantai akumulasi ${k.hasil.lantai.toPrecision(4)}, TP1 ${k.hasil.tp1.toPrecision(4)} jual ${Math.round(cfg.tp1Porsi * 100)} %, TP2 ${k.hasil.tp2.toPrecision(4)} jual sisa.`],
          };
          const pos = await bukaPosisiUji(t, plan, KODE_VARIAN_SW);
          if (!pos) { kvDel(kunciUji); logger.info(`SW $${t.symbol ?? "?"}: bukaPosisiUji menolak`); }
          else {
            posId = pos.id;
            kvSetJson(`uji_posisi_${pos.id}`, { kode: KODE_VARIAN_SW, timeStopMenit: cfg.timeStopMenit, minNaikPct: 10, trailingSetelahTp: 0, lantaiProfitPct: 0 });
            kvSetJson(`sw_pos_${pos.id}`, { symbol: t.symbol, chain: t.chain, address: t.address });
            kvSetJson("sw_posisi_pantau", [...kvGetJson<number[]>("sw_posisi_pantau", []), pos.id]);
            ring.masuk++;
            notify(`🌊 Varian SW (paper) $${t.symbol ?? "?"} (${t.chain}) #${pos.id} $${modal} — skor ${k.hasil.skor}/${k.hasil.skorMaks}, ${k.hasil.mode}.`);
          }
        }
      }
      // Kartu OBSERVASI: boleh dikirim (label eksplisit di baris pertama) tetapi TIDAK PERNAH membuka posisi,
      // dibatasi MAKS_KARTU_OBSERVASI per jam, dan bisa dimatikan lewat `sw.kartuObservasi`.
      let kirim = bolehKartu || posId !== null;
      if (kirim && k.hasil.status === "observasi" && posId === null) {
        const bolehObservasi = (cfg as { kartuObservasi?: boolean }).kartuObservasi ?? true;
        kirim = bolehObservasi && ambilJatahKartuObservasi("sw_kartu_observasi_jam", MAKS_KARTU_OBSERVASI, kini);
      }
      if (kirim) {
        notifySinyal(kartuMasuk(k, modal, posId));
        if (k.deret) rekamObservasiSw(t, k.hasil, k.deret, kini, true, posId !== null);
        catatSinyal({ tokenId: t.id, sumber: `second-wave:${k.hasil.mode ?? "?"}:${k.hasil.status}`, kekuatan: k.hasil.skor, detail: k.hasil.alasan.join("; ") });
        kvSet(kunciKartu, String(kini));
        ring.kartu++;
      }
    }
    return ring;
  } catch (err) {
    logger.warn({ err: String(err) }, "secondWaveTick gagal");
    return ring;
  } finally {
    sibuk = false;
  }
}
