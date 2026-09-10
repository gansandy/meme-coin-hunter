// ENTRY SCORE PRA-ENTRY (10 Sep 2026, rencana cari-runner §2, PDF Mage "Runner Detection" bab PRE-ENTRY).
// Fungsi di berkas ini MURNI (tanpa DB, tanpa RPC) — dipakai persis sama oleh bot (belajar/runnerWatch.ts), backtest
// (alat/backtest-runner-watch.ts) dan uji (alat/uji-runner-watch.ts).
//
// Entry Score = "Should I buy?" (dipisahkan dari Runner Score "Should I keep holding?" di skor.ts).
// Tujuh komponen 0..1 × bobot per chain; komponen TANPA DATA dikeluarkan dari penyebut (pola hitungSkor) supaya skor
// tetap sebanding 0–100 dan tidak ada nilai tebakan. Hard filter (honeypot/pajak/bundler/top10/dev/liq/umur) dinilai
// terpisah: skor tetap dihitung untuk dashboard, tetapi state machine tidak boleh naik selama hard filter gagal.
// Bobot PDF: Solana liq 15/flow 20/walletQ 20/holder 15/vol 10/struktur 10/memory 10;
//            BSC liq 25/holder 20/flow 15/vol 15/walletQ 10/struktur 10/memory 5;
//            Robinhood (usulan, flow sensitivity tinggi) liq 20/flow 25/walletQ 15/holder 10/vol 15/struktur 10/memory 5.
// Persentil baseline (per chain × bucket mcap, runner_baseline) dipakai bila n ≥ MIN_N_BASELINE; kalau belum, ambang tetap
// (dicatat di `catatan`).
//
// TAMBAHAN 10 Sep 2026 sore (permintaan user):
//   • JALUR EARLY — token umur 5–30 mnt tidak lagi ditolak mentah oleh hard filter bila ada ≥ 1 PEMBELI BERKUALITAS
//     (wallet_profil tier A/B, trader inti / wallet fomo resmi / handle rh_tape / fomo_wallet_tx, atau CA muncul di
//     sumberThesisTerbaru). Jalur EARLY memakai bobot gaya Solana PDF (liq 15/flow 20/walletQ 20/holder 15/vol 10/
//     struktur 10/memory 10) di SEMUA chain, hard filter lebih ketat (bundler ≤ 25 %, sniper ≤ 20 %, top-10 ≤ 40 %), dan
//     state machine menaikkan ambang KANDIDAT/ENTRY +5 (akselerasi.ts). dataCukup (menitData ≥ 5) tetap wajib.
//   • HIDDEN PRESSURE = komponen tersendiri `tekanan` ("behavioral change not yet priced"): vol 15 mnt P ≥ 60 se-chain
//     DAN respons harga P ≤ 40 DAN (walletQ naik ATAU smart/KOL naik vs ring gmgn_hist ATAU pembeli baru berkualitas naik)
//     → bonus sampai +10 poin mentah; maks komponen ikut masuk maksTersedia supaya normalisasi 0–100 tetap benar. Bila
//     komponen memory kosong (belum ada profil wallet/caller), bonus mengambil alih bobot memory (maks = 10 + bobot.memory).
import { metrikJendela, deretHarga, type DeretToken, type MetrikRunner } from "./metrik.js";
import { absorpsiJendela, type KomponenSkor } from "./skor.js";

export interface BobotMasuk { liq: number; flow: number; walletQ: number; holder: number; vol: number; struktur: number; memory: number }
export const BOBOT_CHAIN: Record<string, BobotMasuk> = {
  solana: { liq: 15, flow: 20, walletQ: 20, holder: 15, vol: 10, struktur: 10, memory: 10 },
  bsc: { liq: 25, holder: 20, flow: 15, vol: 15, walletQ: 10, struktur: 10, memory: 5 },
  robinhood: { liq: 20, flow: 25, walletQ: 15, holder: 10, vol: 15, struktur: 10, memory: 5 },
};
export const BOBOT_DEFAULT: BobotMasuk = BOBOT_CHAIN.robinhood!;
export function bobotChain(chain: string): BobotMasuk { return BOBOT_CHAIN[chain] ?? BOBOT_DEFAULT; }

/** Lantai likuiditas absolut per chain (hard filter). */
export const LANTAI_LIQ_CHAIN: Record<string, number> = { solana: 5_000, bsc: 10_000, robinhood: 5_000, base: 5_000 };
export function lantaiLiq(chain: string): number { return LANTAI_LIQ_CHAIN[chain] ?? 5_000; }

/** Hard filter (rencana §2): melampaui salah satu → tidak boleh KANDIDAT/ENTRY. */
export const HARD_FILTER = { pajakMaksPct: 2, bundlerMaksPct: 40, top10MaksPct: 50, devMaksPct: 20, liqTurun15MaksPct: 40, umurMinMenit: 30 };
/** Jalur EARLY (10 Sep 2026 sore): umur 5–30 mnt boleh bila ada pembeli berkualitas; hard filter lebih ketat. */
export const HARD_FILTER_EARLY = { umurMinMenit: 5, bundlerMaksPct: 25, sniperMaksPct: 20, top10MaksPct: 40 };
export type JalurMasuk = "NORMAL" | "EARLY";
/** Bobot jalur EARLY = gaya Solana PDF di semua chain (walletQ/memory lebih berat: yang membedakan token baru adalah SIAPA yang beli). */
export const BOBOT_EARLY: BobotMasuk = { liq: 15, flow: 20, walletQ: 20, holder: 15, vol: 10, struktur: 10, memory: 10 };
/** Bonus mentah maksimum komponen hidden pressure. */
export const BONUS_TEKANAN = 10;

// ---------------------------------------------------------------------------------------------
// Baseline persentil
// ---------------------------------------------------------------------------------------------
export const METRIK_BASELINE = ["volPctLiq15", "netFlowPctLiq15", "responHarga15", "pembeliUnik15", "liq"] as const;
export type MetrikBaseline = (typeof METRIK_BASELINE)[number];
export interface PersentilBaseline { p10: number; p25: number; p50: number; p75: number; p90: number; n: number }
/** bucket → metrik → persentil. Bucket: "<100k" | "100k-1jt" | ">1jt" | "semua". */
export type BaselineChain = Record<string, Partial<Record<MetrikBaseline, PersentilBaseline>>>;
export const MIN_N_BASELINE = 2000;
export function bucketMcap(mcap: number | null): string {
  if (mcap === null || !(mcap > 0)) return "semua";
  return mcap < 100_000 ? "<100k" : mcap < 1_000_000 ? "100k-1jt" : ">1jt";
}
/** Persentil (0..100) nilai v terhadap titik p10..p90 (interpolasi linear, ekor diekstrapolasi terbatas). */
export function persentilDari(b: PersentilBaseline, v: number): number {
  const xs = [b.p10, b.p25, b.p50, b.p75, b.p90]; const ps = [10, 25, 50, 75, 90];
  if (v <= xs[0]!) return xs[0]! === xs[1]! ? 10 : Math.max(0, 10 - ((xs[0]! - v) / Math.max(1e-9, xs[1]! - xs[0]!)) * 15);
  if (v >= xs[4]!) return xs[4]! === xs[3]! ? 90 : Math.min(100, 90 + ((v - xs[4]!) / Math.max(1e-9, xs[4]! - xs[3]!)) * 15);
  for (let i = 0; i < 4; i++) {
    const a = xs[i]!, c = xs[i + 1]!;
    if (v >= a && v <= c) return c === a ? ps[i]! : ps[i]! + ((v - a) / (c - a)) * (ps[i + 1]! - ps[i]!);
  }
  return 50;
}
function ambilBaseline(baseline: BaselineChain | null | undefined, bucket: string, metrik: MetrikBaseline): PersentilBaseline | null {
  if (!baseline) return null;
  const b = baseline[bucket]?.[metrik] ?? baseline.semua?.[metrik] ?? null;
  return b && b.n >= MIN_N_BASELINE ? b : null;
}

// ---------------------------------------------------------------------------------------------
// Konteks (disusun konteksMasuk.ts dari DB, atau backtest dari dump) — semua bernilai null bila tidak ada data
// ---------------------------------------------------------------------------------------------
export interface KeamananMasuk {
  adaData: boolean;
  honeypot: boolean | null;
  pajakBeliPct: number | null;
  pajakJualPct: number | null;
  top10Pct: number | null;
  bundlerPct: number | null;
  devPct: number | null;
  sniperPct: number | null;
  freshPct: number | null;
  lpLockedPct: number | null;
  /** alasan SCAM transfer-in (user 10 Sep 2026) dari ringkasan top trader gmgn_json; null = tidak/tak ada data */
  scamTransferIn?: string | null;
}
export interface GmgnHistTitik { ts: number; smart: number | null; kol: number | null; holders: number | null; top10Pct: number | null; h?: string }
export interface AliranBerurut { net5: number[]; vol5: number[]; beli5: number[]; pembeli5: number[]; penjual5: number[]; beliMaks5: number[] } // urut lama → baru
export interface KonteksMasuk {
  ts: number;
  chain: string;
  umurMenit: number | null;
  mcap: number | null;
  keamanan: KeamananMasuk;
  smart: { kini: number | null; lalu1j: number | null; kolKini: number | null; kolLalu1j: number | null; hist: GmgnHistTitik[] };
  sinyal2j: { nSumber: number; sumber: string[]; nCallerBeli: number; nCallerJual: number };
  walletQ: { skor: number | null; dataCukup: boolean; nRunnerHit: number; catatan: string };
  memori: { adaData: boolean; adaProfil: boolean; pembeliTierA: number; pembeliTierB: number; pembeliTierX: number; callerHitRateMaks: number | null; nCaller: number; tokenPernahLari: boolean; nLari: number };
  ath: { hargaAth: number | null; athPada: number | null; drawdownAthPct: number | null; mcapAth: number | null; puncak6j: number | null; drawdown6jPct: number | null };
  liq24: { maks24j: number | null; liqMasukWatch: number | null };
  aliran: AliranBerurut;
  range30Pct: number | null;
  rugged: boolean;
  /** Bukti pembeli berkualitas untuk jalur EARLY (semua sampai ts; dari konteksMasuk.ts / dump backtest). */
  early: EarlyMasuk;
}
export interface EarlyMasuk {
  pembeliTierAB: number; // wallet_profil tier A/B yang membeli token ini
  traderInti: number; // trader inti / wallet fomo resmi / handle rh_tape / fomo_wallet_tx yang membeli
  diThesis: boolean; // CA muncul di sumberThesisTerbaru(2 jam)
  alasan: string[];
  /** Pembeli berkualitas bertambah dalam 15 mnt terakhir (untuk hidden pressure); null bila tidak terukur. */
  pembeliBerkualitasNaik: boolean | null;
  /** walletQ 15–30 mnt lalu (bila ada riwayat) untuk konfirmasi "walletQ naik". */
  walletQLalu: number | null;
}
export const EARLY_KOSONG = (): EarlyMasuk => ({ pembeliTierAB: 0, traderInti: 0, diThesis: false, alasan: [], pembeliBerkualitasNaik: null, walletQLalu: null });
/** Jalur EARLY berlaku bila umur 5–30 mnt DAN ada ≥ 1 pembeli berkualitas / CA di thesis. Murni. */
export function jalurMasuk(k: Pick<KonteksMasuk, "umurMenit" | "early">): JalurMasuk {
  if (!ada(k.umurMenit) || k.umurMenit >= HARD_FILTER.umurMinMenit || k.umurMenit < HARD_FILTER_EARLY.umurMinMenit) return "NORMAL";
  return k.early.pembeliTierAB > 0 || k.early.traderInti > 0 || k.early.diThesis ? "EARLY" : "NORMAL";
}

/** Aliran per jendela `menit` berurutan (n jendela, lama → baru) — bahan "net buy naik 3 jendela". */
export function aliranBerurut(d: DeretToken, tsKini: number, menit = 5, n = 3): AliranBerurut {
  const out: AliranBerurut = { net5: [], vol5: [], beli5: [], pembeli5: [], penjual5: [], beliMaks5: [] };
  for (let i = n - 1; i >= 0; i--) {
    const j = metrikJendela(d, tsKini - i * menit * 60_000, menit);
    out.net5.push(j.netFlow); out.vol5.push(j.volume); out.beli5.push(j.beliUsd); out.pembeli5.push(j.pembeliUnik); out.penjual5.push(j.penjualUnik); out.beliMaks5.push(j.beliMaks);
  }
  return out;
}
/** Rentang harga (max/min − 1)×100 dalam `menit` terakhir; null bila < 2 titik. */
export function rangeHarga(d: DeretToken, tsKini: number, menit = 30): number | null {
  const titik = deretHarga(d, tsKini, tsKini - menit * 60_000);
  if (titik.length < 2) return null;
  let lo = Infinity, hi = 0;
  for (const t of titik) { lo = Math.min(lo, t.harga); hi = Math.max(hi, t.harga); }
  return lo > 0 ? (hi / lo - 1) * 100 : null;
}
/** Token pernah lari ≥ kali× di dalam deret snapshot (running-min → max sesudahnya). Murni. */
export function pernahLariDariSnap(harga: Array<{ ts: number; harga: number | null }>, sampaiTs: number, kali = 2): boolean {
  let minSejauh = Infinity;
  for (const s of harga) {
    if (s.ts > sampaiTs || s.harga === null || !(s.harga > 0)) continue;
    if (minSejauh < Infinity && s.harga / minSejauh >= kali) return true;
    minSejauh = Math.min(minSejauh, s.harga);
  }
  return false;
}
export const KONTEKS_KOSONG = (ts: number, chain: string): KonteksMasuk => ({
  ts, chain, umurMenit: null, mcap: null,
  keamanan: { adaData: false, honeypot: null, pajakBeliPct: null, pajakJualPct: null, top10Pct: null, bundlerPct: null, devPct: null, sniperPct: null, freshPct: null, lpLockedPct: null },
  smart: { kini: null, lalu1j: null, kolKini: null, kolLalu1j: null, hist: [] },
  sinyal2j: { nSumber: 0, sumber: [], nCallerBeli: 0, nCallerJual: 0 },
  walletQ: { skor: null, dataCukup: false, nRunnerHit: 0, catatan: "" },
  memori: { adaData: false, adaProfil: false, pembeliTierA: 0, pembeliTierB: 0, pembeliTierX: 0, callerHitRateMaks: null, nCaller: 0, tokenPernahLari: false, nLari: 0 },
  ath: { hargaAth: null, athPada: null, drawdownAthPct: null, mcapAth: null, puncak6j: null, drawdown6jPct: null },
  liq24: { maks24j: null, liqMasukWatch: null },
  aliran: { net5: [], vol5: [], beli5: [], pembeli5: [], penjual5: [], beliMaks5: [] },
  range30Pct: null, rugged: false,
  early: EARLY_KOSONG(),
});

// ---------------------------------------------------------------------------------------------
// Hasil
// ---------------------------------------------------------------------------------------------
export type NamaKomponenMasuk = "liq" | "flow" | "walletQ" | "holder" | "vol" | "struktur" | "memory" | "tekanan";
export interface TandaMasuk {
  reclaim: boolean; higherLow: boolean; flat: boolean; breakdown: boolean; hiddenPressure: boolean; netBuyNaik: boolean; smartKembali: boolean;
  liqTren15Pct: number | null; d15Pct: number | null; rasioAbsorpsi15: number | null; walletQ: number | null; net5: number; net15: number;
}
export interface HasilSkorMasuk {
  skor: number; // 0–100 (skor sesaat; penghalusan 3 mnt dilakukan akselerasi.ts)
  skorMentah: number;
  maksTersedia: number;
  dataCukup: boolean;
  komponen: Record<NamaKomponenMasuk, KomponenSkor>;
  hardFilter: { lolos: boolean; alasan: string[] };
  bobot: BobotMasuk;
  chain: string;
  baselineDipakai: boolean;
  tanda: TandaMasuk;
  catatan: string[];
  /** NORMAL | EARLY (token 5–30 mnt dengan pembeli berkualitas). */
  jalur: JalurMasuk;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clamp01 = (v: number) => clamp(v, 0, 1);
const f1 = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(1) : "?");
const f0 = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(0) : "?");
const ada = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** Hard filter murni (dipakai juga untuk kartu/dashboard). */
export function hardFilterMasuk(m: MetrikRunner, k: KonteksMasuk, chain: string, jalur: JalurMasuk = jalurMasuk(k)): { lolos: boolean; alasan: string[] } {
  const a: string[] = [];
  const s = k.keamanan;
  const early = jalur === "EARLY";
  if (k.rugged) a.push("token RUGGED");
  if (s.honeypot === true) a.push("honeypot");
  if (s.scamTransferIn) a.push(s.scamTransferIn);
  if (ada(s.pajakBeliPct) && s.pajakBeliPct > HARD_FILTER.pajakMaksPct) a.push(`pajak beli ${f1(s.pajakBeliPct)}% > ${HARD_FILTER.pajakMaksPct}%`);
  if (ada(s.pajakJualPct) && s.pajakJualPct > HARD_FILTER.pajakMaksPct) a.push(`pajak jual ${f1(s.pajakJualPct)}% > ${HARD_FILTER.pajakMaksPct}%`);
  const bundlerMaks = early ? HARD_FILTER_EARLY.bundlerMaksPct : HARD_FILTER.bundlerMaksPct;
  const top10Maks = early ? HARD_FILTER_EARLY.top10MaksPct : HARD_FILTER.top10MaksPct;
  if (ada(s.bundlerPct) && s.bundlerPct > bundlerMaks) a.push(`bundler ${f0(s.bundlerPct)}% > ${bundlerMaks}%${early ? " (EARLY)" : ""}`);
  if (ada(s.top10Pct) && s.top10Pct > top10Maks) a.push(`top-10 ${f0(s.top10Pct)}% > ${top10Maks}%${early ? " (EARLY)" : ""}`);
  if (early && ada(s.sniperPct) && s.sniperPct > HARD_FILTER_EARLY.sniperMaksPct) a.push(`sniper ${f0(s.sniperPct)}% > ${HARD_FILTER_EARLY.sniperMaksPct}% (EARLY)`);
  if (ada(s.devPct) && s.devPct > HARD_FILTER.devMaksPct) a.push(`dev ${f0(s.devPct)}% > ${HARD_FILTER.devMaksPct}%`);
  const lantai = lantaiLiq(chain);
  if (ada(m.liqKini) && m.liqKini < lantai) a.push(`liq $${f0(m.liqKini)} < lantai ${chain} $${lantai}`);
  if (ada(m.trenLiq15Pct) && m.trenLiq15Pct <= -HARD_FILTER.liqTurun15MaksPct) a.push(`liq turun ${f0(-m.trenLiq15Pct)}% dalam 15 mnt`);
  if (ada(k.umurMenit)) {
    if (k.umurMenit < HARD_FILTER_EARLY.umurMinMenit) a.push(`umur ${f0(k.umurMenit)} mnt < ${HARD_FILTER_EARLY.umurMinMenit}`);
    else if (k.umurMenit < HARD_FILTER.umurMinMenit && !early) a.push(`umur ${f0(k.umurMenit)} mnt < ${HARD_FILTER.umurMinMenit} (tanpa pembeli berkualitas → bukan EARLY)`);
  }
  return { lolos: a.length === 0, alasan: a };
}

/** Skor 0..1 bertingkat linear: v ≤ baik → 1, v ≥ buruk → 0. */
function tingkat(v: number, baik: number, buruk: number): number { return clamp01((buruk - v) / (buruk - baik)); }

/**
 * Entry Score murni. `m` dari hitungMetrik (deret 60 mnt), `k` dari konteksMasuk (DB) atau backtest, `baseline` opsional.
 */
export function hitungSkorMasuk(m: MetrikRunner, k: KonteksMasuk, chain: string, bobotParam?: BobotMasuk, baseline: BaselineChain | null = null): HasilSkorMasuk {
  const catatan: string[] = [];
  const jalur = jalurMasuk(k);
  // jalur EARLY memakai bobot Solana PDF di semua chain (kecuali pemanggil memaksa bobot, mis. ablation backtest)
  const bobot = bobotParam ?? (jalur === "EARLY" ? BOBOT_EARLY : bobotChain(chain));
  if (jalur === "EARLY") catatan.push(`jalur EARLY: umur ${f0(k.umurMenit)} mnt, ${k.early.alasan.slice(0, 3).join(", ") || "pembeli berkualitas"}`);
  const bucket = bucketMcap(k.mcap);
  let baselineDipakai = false;
  const j5 = m.j5, j15 = m.j15;

  // 1) LIQ / LIQ REGIME: level vs lantai (35%), tren 15m (40%), bertahan ≥70% maks 24 jam (25%), penalti LP turun ≥30%
  let liq: KomponenSkor;
  if (!ada(m.liqKini)) liq = { nilai: 0, maks: bobot.liq, adaData: false, catatan: "tanpa data likuiditas" };
  else {
    const lantai = lantaiLiq(chain);
    const level = clamp01(Math.log(Math.max(1e-9, m.liqKini / lantai)) / Math.log(10)); // lantai → 0, 10× lantai → 1
    const t = m.trenLiq15Pct;
    const tren = t === null ? 0.6 : t >= 5 ? 1 : t >= -5 ? 0.8 : t >= -15 ? 0.45 : t >= -30 ? 0.15 : 0;
    const r24 = ada(k.liq24.maks24j) && k.liq24.maks24j > 0 ? m.liqKini / k.liq24.maks24j : null;
    const bertahan = r24 === null ? 0.6 : r24 >= 0.7 ? 1 : r24 >= 0.5 ? 0.5 : 0.15;
    const penalti = t !== null && t <= -30 ? 0.3 : 0;
    const n01 = clamp01(0.35 * level + 0.4 * tren + 0.25 * bertahan - penalti);
    liq = { nilai: n01 * bobot.liq, maks: bobot.liq, adaData: true, catatan: `liq $${f0(m.liqKini)} (${(m.liqKini / lantai).toFixed(1)}× lantai), 15m ${t === null ? "?" : (t >= 0 ? "+" : "") + f1(t) + "%"}, ${r24 === null ? "maks 24j ?" : Math.round(r24 * 100) + "% dari maks 24j"}${penalti ? ", LP turun" : ""}` };
  }

  // 2) FLOW: absorpsi (35%), net buy naik 3 jendela (25%), pembeli unik > penjual (15%), bukan satu wallet (10%), net 15m/persentil (10%)
  let flow: KomponenSkor;
  const a5 = absorpsiJendela(j5), a15 = absorpsiJendela(j15);
  let netBuyNaik = false;
  if (j15.nBaris === 0) flow = { nilai: 0, maks: bobot.flow, adaData: false, catatan: "tanpa data aliran 15m" };
  else {
    const ket: string[] = [];
    const abs = a5 && a15 ? 0.6 * a5.nilai + 0.4 * a15.nilai : (a5 ?? a15)?.nilai ?? 0.4;
    ket.push(`absorpsi ${f1(abs * 10)}/10${a15 ? ` (${a15.ket})` : ""}`);
    const [n1, n2, n3] = [k.aliran.net5[0] ?? 0, k.aliran.net5[1] ?? 0, k.aliran.net5[2] ?? j5.netFlow];
    netBuyNaik = n3 > 0 && n3 > n2 && n2 > n1;
    const naik = netBuyNaik ? 1 : n3 > 0 && n3 >= n2 ? 0.6 : n3 > 0 ? 0.4 : n3 > -0.005 * (m.liqKini ?? Infinity) ? 0.25 : 0.1;
    ket.push(`net 5m×3 ${f0(n1)}/${f0(n2)}/${f0(n3)}${netBuyNaik ? " NAIK" : ""}`);
    const tot = j15.pembeliUnik + j15.penjualUnik;
    const rasioPembeli = tot > 0 ? j15.pembeliUnik / tot : 0.5;
    const pembeli = tot > 0 ? clamp01((rasioPembeli - 0.35) / 0.35) : 0.3;
    ket.push(`pembeli ${j15.pembeliUnik} vs penjual ${j15.penjualUnik}`);
    const porsiMaks = j15.beliUsd > 0 ? j15.beliMaks / j15.beliUsd : null;
    const sebaran = porsiMaks === null ? 0.3 : porsiMaks <= 0.35 ? 1 : porsiMaks <= 0.6 ? 0.5 : 0.1;
    if (porsiMaks !== null && porsiMaks > 0.6) ket.push(`beli terbesar ${Math.round(porsiMaks * 100)}% dari beli 15m (satu wallet)`);
    let netP: number;
    const bNet = ambilBaseline(baseline, bucket, "netFlowPctLiq15");
    if (bNet && ada(j15.netFlowPctLiq)) { netP = persentilDari(bNet, j15.netFlowPctLiq) / 100; baselineDipakai = true; ket.push(`net 15m P${Math.round(netP * 100)}`); }
    else { const v = j15.netFlowPctLiq; netP = v === null ? 0.4 : v >= 2 ? 1 : v >= 0.5 ? 0.75 : v >= 0 ? 0.5 : v >= -1 ? 0.3 : 0.1; ket.push(`net 15m ${f1(v)}% liq`); }
    const n01 = clamp01(0.35 * abs + 0.25 * naik + 0.15 * pembeli + 0.1 * sebaran + 0.1 * netP);
    flow = { nilai: n01 * bobot.flow, maks: bobot.flow, adaData: true, catatan: ket.join(", ") };
  }

  // 3) WALLET QUALITY (kualitasWalletToken — stub → tanpa data)
  const walletQ: KomponenSkor = ada(k.walletQ.skor)
    ? { nilai: clamp01(k.walletQ.skor / 100) * bobot.walletQ, maks: bobot.walletQ, adaData: true, catatan: `walletQ ${f0(k.walletQ.skor)}${k.walletQ.nRunnerHit ? `, ${k.walletQ.nRunnerHit} wallet pernah runner` : ""}` }
    : { nilai: 0, maks: bobot.walletQ, adaData: false, catatan: "lapisan wallet tanpa data (bobot dikeluarkan)" };

  // 4) HOLDER: top10 ≤30 (25%), bundler ≤20 (20%), dev ≤10 (15%), sniper ≤25 (10%), fresh ≤50 (10%), dHolders15 ≥0 (10%), rotasi berkualitas (10%)
  let holder: KomponenSkor;
  {
    const s = k.keamanan;
    const item: Array<[string, number, number | null]> = [
      ["top10", 0.25, ada(s.top10Pct) ? tingkat(s.top10Pct, 30, 50) : null],
      ["bundler", 0.2, ada(s.bundlerPct) ? tingkat(s.bundlerPct, 20, 40) : null],
      ["dev", 0.15, ada(s.devPct) ? tingkat(s.devPct, 10, 20) : null],
      ["sniper", 0.1, ada(s.sniperPct) ? tingkat(s.sniperPct, 25, 50) : null],
      ["fresh", 0.1, ada(s.freshPct) ? tingkat(s.freshPct, 50, 80) : null],
      ["dHolders15", 0.1, ada(m.dHolders15) ? (m.dHolders15 > 0 ? 1 : m.dHolders15 === 0 ? 0.7 : clamp01(1 + m.dHolders15 / Math.max(1, 0.05 * (m.holdersKini ?? 100)))) : null],
      ["rotasi", 0.1, m.rotasi ? (m.rotasi.rotasiPct >= 15 ? ((j15.dHargaPct ?? 0) >= -3 ? 1 : 0.2) : 0.6) : null],
    ];
    let jumlah = 0, bobotAda = 0; const ket: string[] = [];
    for (const [nama, w, v] of item) { if (v === null) continue; jumlah += w * v; bobotAda += w; ket.push(`${nama} ${f1(v * 10)}`); }
    if (bobotAda === 0) holder = { nilai: 0, maks: bobot.holder, adaData: false, catatan: "tanpa data distribusi holder" };
    else holder = { nilai: (jumlah / bobotAda) * bobot.holder, maks: bobot.holder, adaData: true, catatan: `top10 ${f0(s.top10Pct)}% · bundler ${f0(s.bundlerPct)}% · dev ${f1(s.devPct)}% · sniper ${f0(s.sniperPct)}% · fresh ${f0(s.freshPct)}% · Δholder15 ${m.dHolders15 ?? "?"}${m.rotasi ? ` · rotasi ${Math.round(m.rotasi.rotasiPct)}%` : ""}` };
  }

  // 5) VOL ACCEL / EXPANSION: vol5×3/vol15 ≥1,3 (50%), ekspansi vs baseline (30%), hidden pressure / churn (20%)
  let vol: KomponenSkor; let hiddenPressure = false;
  let volP15: number | null = null, responP15: number | null = null; // dipakai komponen tekanan
  if (j15.nBaris === 0 || !(j15.volume > 0)) vol = { nilai: 0, maks: bobot.vol, adaData: j15.nBaris > 0, catatan: j15.nBaris > 0 ? "tanpa volume 15m" : "tanpa data volume" };
  else {
    const ket: string[] = [];
    const accel = (j5.volume * 3) / j15.volume;
    const nAccel = accel >= 1.3 ? 1 : accel >= 1 ? 0.65 : accel >= 0.6 ? 0.35 : 0.15;
    ket.push(`akselerasi vol ${f1(accel)}×`);
    let nEksp: number; let volP: number | null = null;
    const bVol = ambilBaseline(baseline, bucket, "volPctLiq15");
    if (bVol && ada(j15.volPctLiq)) { volP = persentilDari(bVol, j15.volPctLiq); nEksp = volP / 100; baselineDipakai = true; ket.push(`vol 15m P${Math.round(volP)}`); }
    else { const v = j15.volPctLiq; nEksp = v === null ? 0.4 : v >= 20 ? 1 : v >= 10 ? 0.7 : v >= 3 ? 0.45 : 0.2; ket.push(`vol 15m ${f1(v)}% liq`); }
    let responP: number | null = null;
    const bResp = ambilBaseline(baseline, bucket, "responHarga15");
    if (bResp && ada(j15.responHarga)) responP = persentilDari(bResp, j15.responHarga);
    const d = j15.dHargaPct ?? 0;
    volP15 = volP; responP15 = responP;
    if (volP !== null && responP !== null) hiddenPressure = volP >= 60 && responP <= 40 && j15.netFlow >= 0;
    else hiddenPressure = (j15.volPctLiq ?? 0) >= 10 && Math.abs(d) <= 3 && j15.netFlow >= 0;
    const churn = (j15.volPctLiq ?? 0) >= 50 && d <= 0 && !hiddenPressure;
    const nTekanan = hiddenPressure ? 1 : churn ? 0 : d > 0 && (j15.efisiensiVolume ?? 0) > 0.3 ? 0.6 : 0.4;
    if (hiddenPressure) ket.push("HIDDEN PRESSURE (vol tinggi, harga tidak merespons, net ≥ 0)"); else if (churn) ket.push("churn");
    vol = { nilai: clamp01(0.5 * nAccel + 0.3 * nEksp + 0.2 * nTekanan) * bobot.vol, maks: bobot.vol, adaData: true, catatan: ket.join(", ") };
  }

  // 6) STRUKTUR: reclaim (35%) / HL (30%), drawdown 20–80% dari puncak 6 jam (20%), flat (15%); breakdown = 0
  let struktur: KomponenSkor; let flat = false;
  const st = m.struktur;
  if (st.nTitik < 5 || m.harga === null) struktur = { nilai: 0, maks: bobot.struktur, adaData: false, catatan: "deret harga terlalu pendek" };
  else {
    const ket: string[] = [];
    let n = 0;
    if (st.breakdown) ket.push(`BREAKDOWN di bawah swing low ${st.swingLowTerakhir?.harga.toPrecision(3)}`);
    else {
      if (st.reclaim) { n += 0.35; ket.push("failed-breakdown RECLAIM"); }
      else if (st.higherLow === true) { n += 0.3; ket.push("higher-low"); }
      else if (st.swingLowTerakhir && st.diAtasSwingLow) { n += 0.15; ket.push("di atas swing low"); }
      else if (st.higherLow === false) { n += 0.05; ket.push("lower-low"); }
      else { n += 0.12; ket.push("belum ada swing low bermakna"); }
      const dd = k.ath.drawdown6jPct;
      if (dd === null) n += 0.1;
      else { const v = dd < 10 ? 0 : dd < 20 ? (dd - 10) / 10 : dd <= 80 ? 1 : dd < 90 ? (90 - dd) / 10 : 0; n += 0.2 * v; ket.push(`drawdown 6j ${f0(dd)}%`); }
      const d15 = Math.abs(j15.dHargaPct ?? 99);
      flat = d15 <= 5 && (k.range30Pct === null ? false : k.range30Pct <= 12);
      if (flat) { n += 0.15; ket.push(`FLAT (|Δ15| ${f1(d15)}%, range 30m ${f1(k.range30Pct)}%)`); }
      else if (d15 <= 5 && k.range30Pct === null) { n += 0.08; ket.push("Δ15 kecil"); }
    }
    struktur = { nilai: clamp01(n) * bobot.struktur, maks: bobot.struktur, adaData: true, catatan: ket.join(", ") };
  }

  // 7) MEMORY: pembeli tier A/B (50%, hanya bila ada profil), caller hit-rate (25%), token pernah lari ≥2× (25%), bonus smart kembali
  let memory: KomponenSkor;
  const smartKembali = ada(k.smart.kini) && ada(k.smart.lalu1j) && k.smart.kini > k.smart.lalu1j;
  if (!k.memori.adaData) memory = { nilai: 0, maks: bobot.memory, adaData: false, catatan: "tanpa memori pasar (profil wallet/caller/riwayat)" };
  else {
    const item: Array<[string, number, number | null]> = [
      ["tier", 0.5, k.memori.adaProfil ? (k.memori.pembeliTierA > 0 ? 1 : k.memori.pembeliTierB > 0 ? 0.6 : k.memori.pembeliTierX > 0 ? 0 : 0.2) : null],
      ["caller", 0.25, k.memori.nCaller > 0 ? (k.memori.callerHitRateMaks === null ? 0.3 : k.memori.callerHitRateMaks >= 0.5 ? 1 : k.memori.callerHitRateMaks >= 0.3 ? 0.6 : k.memori.callerHitRateMaks > 0 ? 0.3 : 0.1) : null],
      ["lari", 0.25, k.memori.tokenPernahLari ? 1 : 0.2],
    ];
    let jumlah = 0, bobotAda = 0;
    for (const [, w, v] of item) { if (v === null) continue; jumlah += w * v; bobotAda += w; }
    let n01 = bobotAda > 0 ? jumlah / bobotAda : 0;
    if (smartKembali) n01 = clamp01(n01 + 0.15);
    memory = { nilai: n01 * bobot.memory, maks: bobot.memory, adaData: true, catatan: `${k.memori.adaProfil ? `tier A ${k.memori.pembeliTierA}/B ${k.memori.pembeliTierB}/X ${k.memori.pembeliTierX}, ` : ""}caller ${k.memori.nCaller}${k.memori.callerHitRateMaks !== null ? ` (hit ${Math.round(k.memori.callerHitRateMaks * 100)}%)` : ""}, ${k.memori.tokenPernahLari ? "pernah lari ≥2×" : "belum pernah lari"}${smartKembali ? `, smart kembali ${k.smart.lalu1j}→${k.smart.kini}` : ""}` };
  }

  // 8) TEKANAN TERSEMBUNYI (komponen bonus, 10 Sep 2026 sore): vol 15m P ≥ 60 se-chain (baseline; tanpa baseline: vol ≥ 10 % liq)
  //    DAN respons harga P ≤ 40 (tanpa baseline: |Δ15| ≤ 3 %) DAN ≥ 1 konfirmasi perilaku: walletQ naik / smart-KOL naik vs
  //    gmgn_hist / pembeli baru berkualitas naik. nilai = maks × (0,5 bila 1 konfirmasi, 1 bila ≥ 2), dalam SATUAN POIN 0–100:
  //    ditambahkan SETELAH normalisasi tujuh komponen dasar (skor = min(100, skorDasar + tekanan.nilai)). Ini disengaja: bila
  //    maks-nya dimasukkan ke penyebut, bonus justru MENURUNKAN skor token yang sudah > 50 % (uji 1c) — bukan "menambah skor".
  //    Normalisasi tetap benar lewat pembatas 100; skorMentah/maksTersedia = tujuh komponen dasar (tekanan dicatat terpisah di
  //    komponen_json). Bila memory kosong, maks = BONUS + bobot.memory (mengisi lubang memory). tanda.hiddenPressure (lama, dari
  //    komponen vol) tetap dihitung untuk kartu; komponen ini yang menambah skor.
  let tekanan: KomponenSkor; let tekananAktif = false;
  {
    const dasar = volP15 !== null && responP15 !== null
      ? volP15 >= 60 && responP15 <= 40
      : (j15.volPctLiq ?? 0) >= 10 && Math.abs(j15.dHargaPct ?? 99) <= 3;
    const konfirmasi: string[] = [];
    if (ada(k.walletQ.skor) && ada(k.early.walletQLalu) && k.walletQ.skor > k.early.walletQLalu) konfirmasi.push(`walletQ ${f0(k.early.walletQLalu)}→${f0(k.walletQ.skor)}`);
    const kolNaik = ada(k.smart.kolKini) && ada(k.smart.kolLalu1j) && k.smart.kolKini > k.smart.kolLalu1j;
    if (smartKembali || kolNaik) konfirmasi.push(`smart/KOL naik ${k.smart.lalu1j ?? "?"}→${k.smart.kini ?? "?"} / ${k.smart.kolLalu1j ?? "?"}→${k.smart.kolKini ?? "?"}`);
    const p5 = k.aliran.pembeli5;
    const pembeliBaruNaik = k.early.pembeliBerkualitasNaik === true
      || (k.early.pembeliBerkualitasNaik === null && p5.length >= 3 && p5[2]! > p5[1]! && p5[1]! >= p5[0]! && (j15.rasioBaru ?? 0) >= 0.5 && (m.dHolders15 ?? 0) > 0);
    if (pembeliBaruNaik) konfirmasi.push("pembeli baru berkualitas naik");
    const maks = BONUS_TEKANAN + (memory.adaData ? 0 : bobot.memory);
    const pLabel = `vol P${volP15 === null ? "?" : Math.round(volP15)}, respons P${responP15 === null ? "?" : Math.round(responP15)}`;
    if (j15.nBaris === 0 || !dasar) tekanan = { nilai: 0, maks, adaData: false, catatan: j15.nBaris === 0 ? "tanpa data aliran" : `tanpa hidden pressure (${pLabel})` };
    else if (konfirmasi.length === 0) tekanan = { nilai: 0, maks, adaData: false, catatan: `vol tinggi & harga diam (${pLabel}) tanpa konfirmasi perilaku` };
    else { tekananAktif = true; tekanan = { nilai: (konfirmasi.length >= 2 ? 1 : 0.5) * maks, maks, adaData: true, catatan: `HIDDEN PRESSURE ${konfirmasi.join(" + ")} (${pLabel})` }; }
  }
  hiddenPressure = hiddenPressure || tekananAktif;

  const komponen: Record<NamaKomponenMasuk, KomponenSkor> = { liq, flow, walletQ, holder, vol, struktur, memory, tekanan };
  let skorMentah = 0, maksTersedia = 0;
  for (const [nama, c] of Object.entries(komponen)) { if (nama === "tekanan") continue; if (!c.adaData) { catatan.push(c.catatan); continue; } skorMentah += c.nilai; maksTersedia += c.maks; }
  const skorDasar = maksTersedia > 0 ? (skorMentah / maksTersedia) * 100 : 0;
  const skor = Math.min(100, skorDasar + (tekanan.adaData ? tekanan.nilai : 0)); // bonus hidden pressure dalam poin 0–100
  if (tekanan.adaData) catatan.push(`hidden pressure +${tekanan.nilai.toFixed(0)} poin (dasar ${skorDasar.toFixed(0)})`);
  const dataCukup = m.menitData >= 5 && flow.adaData && maksTersedia >= 50;
  if (!baselineDipakai) catatan.push(`baseline ${chain}/${bucket} belum cukup (n < ${MIN_N_BASELINE}) — ambang tetap`);
  const hardFilter = hardFilterMasuk(m, k, chain, jalur);
  return {
    skor: Math.round(skor * 10) / 10, skorMentah, maksTersedia, dataCukup, komponen, hardFilter, bobot, chain, baselineDipakai, jalur,
    tanda: {
      reclaim: st.reclaim, higherLow: st.higherLow === true, flat, breakdown: st.breakdown, hiddenPressure, netBuyNaik, smartKembali,
      liqTren15Pct: m.trenLiq15Pct, d15Pct: j15.dHargaPct, rasioAbsorpsi15: j15.rasioAbsorpsi, walletQ: k.walletQ.skor, net5: j5.netFlow, net15: j15.netFlow,
    },
    catatan,
  };
}

/** Konfirmasi tier 2 (runner lama pullback, rencana §4): ≥3 dari 4 menjadi prasyarat KANDIDAT. */
export function konfirmasiTier2(m: MetrikRunner, k: KonteksMasuk, h: HasilSkorMasuk): { n: number; lolos: string[]; gagal: string[] } {
  const lolos: string[] = [], gagal: string[] = [];
  const cek = (ok: boolean, nama: string) => (ok ? lolos : gagal).push(nama);
  cek(h.tanda.smartKembali || k.walletQ.nRunnerHit >= 1, "smart money kembali");
  const n5 = k.aliran.net5;
  cek(m.j15.netFlow > 0 && n5.length >= 3 && n5[2]! >= n5[1]! && n5[1]! >= n5[0]!, "net buy naik");
  const d15 = Math.abs(m.j15.dHargaPct ?? 99);
  cek(d15 <= 5 && k.range30Pct !== null && k.range30Pct <= 12 && (m.j15.rasioAbsorpsi === null || m.j15.rasioAbsorpsi < 0.7), "harga flat + diserap");
  cek(h.tanda.reclaim || h.tanda.higherLow, "struktur HL/reclaim");
  return { n: lolos.length, lolos, gagal };
}

export function ringkasKomponenMasuk(h: HasilSkorMasuk): string {
  const c = h.komponen;
  const k = (x: KomponenSkor) => (x.adaData ? `${Math.round(x.nilai)}/${x.maks}` : `–/${x.maks}`);
  return `${h.jalur === "EARLY" ? "EARLY · " : ""}liq ${k(c.liq)} · flow ${k(c.flow)} · walletQ ${k(c.walletQ)} · holder ${k(c.holder)} · vol ${k(c.vol)} · struktur ${k(c.struktur)} · memory ${k(c.memory)}${c.tekanan.adaData ? ` · tekanan ${Math.round(c.tekanan.nilai)}/${c.tekanan.maks}` : ""}`;
}
