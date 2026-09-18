// ============================================================================
// ARUS BIN — ANTARMUKA BERSAMA UNTUK FLOW PER INTERVAL (17 Sep 2026).
//
// Ditulis atas review Astra `astra/usulan/20260917-2241-review-argus-absorpsi.md` (cacat 1–6) dan
// `astra/usulan/20260917-pdf-fidelity-profit.md` §4–5. Dipakai bersama oleh varian TS (tesis → support)
// dan pengawal manual ARGUS; pengawal memiliki implementasi Swap v3 Arc lewat RPC, modul ini menyediakan
// KONTRAK DATA + sumber yang sudah ada di DB (`rh_swap`, `arc_swap`, `wb_tape`).
//
// LIMA SEMANTIKA YANG DILARANG DICAMPUR — inti modul ini:
//   1. SWAP ≠ TRANSFER. Flow hanya boleh berasal dari event Swap dengan kaki quote (USDC/WETH/SOL) yang nyata.
//      Transfer masuk/keluar pool BUKAN beli/jual: deposit/withdraw LP, collect fee, flash+repay, donasi, dan
//      router sebagai perantara semuanya menghasilkan Transfer tanpa swap. Transfer hanya untuk ATRIBUSI wallet.
//   2. MISSING ≠ NOL. Bin tanpa data bernilai `null` (UNKNOWN), bukan 0. Nol hanya boleh ditulis bila kolektor
//      terbukti meliput rentang itu (`cakupanDiketahui`). Gap satu arah saja sudah cukup untuk UNKNOWN —
//      jual yang gagal terambil sementara beli berhasil akan terlihat seperti "penjual mengering".
//   3. WALLET UNKNOWN ≠ NON-BOT. Alamat yang tidak teratribusi dihitung sebagai `nTanpaWallet`, bukan
//      dianggap peserta baru. Jumlah alamat bukan bukti identitas independen.
//   4. HITUNGAN ≠ NOMINAL. `nBeli`/`nJual` adalah hitungan swap; keputusan memakai USD kaki quote PADA SAAT
//      swap. Jumlah token × harga SEKARANG dilarang (valuasi hari ini, bukan nominal transaksi).
//   5. ROLLING ≠ INTERVAL. Bin di sini TERTUTUP dan sejajar kalender UTC, jadi dua pemindaian menghasilkan
//      batas yang sama. `vol24h_usd` yang berjalan TIDAK PERNAH menjadi sumber di modul ini.
//
// Tambahan wajib: wallet unik antar bin digabung dengan UNION, tidak pernah dijumlahkan (satu pembeli yang
// muncul di 3 bin tetap SATU pembeli).
//
// Modul ini MURNI untuk bagian perhitungannya (bisa diuji tanpa DB/jaringan); pembacaan DB dipisah di bawah.
//
// KONTRAK TUNGGAL (digabung 17 Sep 2026 malam): agen SW/absorpsi sempat menulis `src2/belajar/arusBin.ts` paralel
// dengan kontrak yang sama; isinya kini dipindah ke sini (`hanyaSwap`, `kisiBinUtc`, `ringkasBin`, `median`,
// `adaTumpangTindih`/`saringTumpangTindih`, `responsJual`) dan berkas itu tinggal ADAPTOR TIPIS bentuk lama untuk
// `secondWave.ts`/`absorpsi.ts`. Pemakai baru mengimpor berkas INI. Jangan menambah sumber ketiga.
// Diuji: `src2/alat/uji-ts.ts` (kontrak TS) dan `src2/alat/uji-semantik-data.ts` (kontrak data + adaptor).
// ============================================================================
import type Database from "better-sqlite3";

/** Sumber flow yang sah. `swap-onchain` = log Swap milik kita; `tape-pihak-ketiga` = tape trader (cakupan parsial). */
export type KeandalanArus = "swap-onchain" | "tape-pihak-ketiga";
export type SumberArus = "rh_swap" | "arc_swap" | "wb_tape";

/** Satu swap apa adanya. `usd = null` → nominal tidak terbaca (UNKNOWN, bukan nol). */
export interface SwapBaris {
  ts: number;
  arah: 1 | 0 | null;          // 1 = beli token, 0 = jual, null = tidak jelas
  usd: number | null;          // nominal kaki quote SAAT swap
  wallet: string | null;       // null = tidak teratribusi
  tx: string | null;
  logIndex: number | null;
  /** Selalu "swap" (boleh dikosongkan). Ada supaya `BarisLedger` yang BELUM disaring tidak bisa lolos ke pengelompokan. */
  jenis?: "swap";
}

/** Jenis baris buku besar mentah. Hanya `swap` yang boleh menjadi arus beli/jual (KONTRAK 1). */
export type JenisArus = "swap" | "transfer" | "lp" | "unknown";

/** Baris buku besar mentah yang BELUM disaring — bisa swap, transfer biasa, deposit/withdraw LP, atau tidak jelas. */
export interface BarisLedger extends Omit<SwapBaris, "jenis"> { jenis: JenisArus }

/**
 * GERBANG KONTRAK 1 — swap ≠ transfer. Satu-satunya jalan dari `BarisLedger` ke `SwapBaris`: transfer/LP/unknown
 * dibuang dari arus (dilaporkan lewat `bukan`, bukan disembunyikan) dan TIDAK PERNAH ditebak sebagai beli/jual
 * walaupun barisnya membawa `arah`/`usd`. Baris bukan-swap hanya boleh dipakai untuk atribusi wallet di luar modul ini.
 */
export function hanyaSwap(rows: ReadonlyArray<BarisLedger>): { swap: SwapBaris[]; bukan: BarisLedger[] } {
  const swap: SwapBaris[] = [], bukan: BarisLedger[] = [];
  for (const r of rows) {
    if (r.jenis === "swap") swap.push({ ts: r.ts, arah: r.arah, usd: r.usd, wallet: r.wallet, tx: r.tx, logIndex: r.logIndex, jenis: "swap" });
    else bukan.push(r);
  }
  return { swap, bukan };
}

/**
 * Identitas wallet: alamat EVM (awalan `0x`) tidak peka huruf besar-kecil → diseragamkan ke huruf kecil supaya union
 * dan konsentrasi tidak menghitung `0xAbC` dan `0xabc` sebagai dua orang. Alamat base58 (Solana) PEKA huruf dan
 * tidak pernah berawalan `0x` (base58 tidak punya angka nol) → dibiarkan apa adanya. Kosong/null = tidak teratribusi.
 */
export function normalisasiWallet(w: string | null | undefined): string | null {
  if (!w) return null;
  return w.startsWith("0x") || w.startsWith("0X") ? w.toLowerCase() : w;
}

export interface BatasBin { mulai: number; akhir: number; tertutup: boolean }

export interface BinArus {
  mulai: number; akhir: number;
  tertutup: boolean;           // false = bucket BERJALAN (belum penuh) — dilaporkan terpisah
  beliUsd: number | null;      // null = UNKNOWN
  jualUsd: number | null;
  nBeli: number; nJual: number;
  pembeli: string[];           // alamat UNIK di bin ini (bukan hitungan baris)
  penjual: string[];
  nTanpaUsd: number; nTanpaWallet: number; nTanpaArah: number;
  cakupanUsdPct: number | null;   // % baris bin yang punya nominal; null bila bin kosong
}

export interface DeretArus {
  sumber: SumberArus | null;
  keandalan: KeandalanArus | null;
  bin: BinArus[];              // urut waktu, hanya bin TERTUTUP
  berjalan: BinArus | null;    // bucket berjalan, terpisah
  ada: boolean;                // false = tidak ada umpan arus untuk chain/token ini
  catatan: string;
}

/** Jendela yang diminta Astra: 1 jam × 8 (6–10 j), 15 menit × 8 (2 j), 5 menit × 12 (1 j). */
export const JENDELA_BAKU = {
  jam: { panjangMs: 3_600_000, n: 8 },
  m15: { panjangMs: 900_000, n: 8 },
  m5: { panjangMs: 300_000, n: 12 },
} as const;
export type NamaJendela = keyof typeof JENDELA_BAKU;

// ─────────────────────────────────────────── 1. Batas bin (kalender UTC) ───────────────────────────────────────────

/**
 * `n` bin TERTUTUP sejajar kalender UTC yang berakhir pada batas penuh terakhir sebelum `sampai`, plus bucket
 * BERJALAN. Karena batas dihitung dari epoch (bukan dari `sampai`), dua pemindaian pada detik berbeda
 * menghasilkan batas yang SAMA — ini yang membuat "bin turun 2 interval berturut" bisa dibandingkan.
 */
export function batasBinUtc(sampai: number, panjangMs: number, n: number): { tertutup: BatasBin[]; berjalan: BatasBin } {
  const akhirPenuh = Math.floor(sampai / panjangMs) * panjangMs;
  const tertutup: BatasBin[] = [];
  for (let i = n; i >= 1; i--) tertutup.push({ mulai: akhirPenuh - i * panjangMs, akhir: akhirPenuh - (i - 1) * panjangMs, tertutup: true });
  return { tertutup, berjalan: { mulai: akhirPenuh, akhir: sampai, tertutup: false } };
}

/**
 * Semua bin TERTUTUP pada kisi UTC `panjangMs` di dalam [dari, sampai]: `dari` dibulatkan ke bawah ke kisi, bin yang
 * belum penuh pada `sampai` (bucket berjalan) TIDAK dibuat. Batasnya turunan `batasBinUtc`, jadi identik pada dua
 * pemindaian, dan menjumlahkan bin = menjumlahkan periode yang sama persis tanpa tumpang tindih (ROLLING ≠ INTERVAL).
 */
export function kisiBinUtc(dari: number, sampai: number, panjangMs: number): BatasBin[] {
  if (!(panjangMs > 0)) throw new Error("panjangMs harus > 0");
  const mulai = Math.floor(dari / panjangMs) * panjangMs;
  const akhirPenuh = Math.floor(sampai / panjangMs) * panjangMs;
  const n = Math.max(0, Math.round((akhirPenuh - mulai) / panjangMs));
  return batasBinUtc(sampai, panjangMs, n).tertutup;
}

// ─────────────────────────────────────────── 2. Pengelompokan ───────────────────────────────────────────

/**
 * Kelompokkan swap ke bin. `cakupanDiketahui(mulai, akhir)` menjawab "apakah kolektor TERBUKTI meliput
 * rentang ini?". Bin kosong pada rentang yang TIDAK terbukti diliput → `beliUsd`/`jualUsd` = null (UNKNOWN),
 * bukan 0. Baris dengan `arah = null` tidak pernah ditebak; ia hanya menaikkan `nTanpaArah`.
 * Baris ganda (tx + logIndex sama) dibuang sekali di sini supaya dedup lintas bin terlihat.
 */
export function kelompokkanKeBin(rows: SwapBaris[], batas: BatasBin[], cakupanDiketahui: (mulai: number, akhir: number) => boolean): BinArus[] {
  const lihat = new Set<string>();
  const bersih = rows.filter((r) => {
    if (r.tx === null || r.logIndex === null) return true;
    const k = `${r.tx}:${r.logIndex}`;
    if (lihat.has(k)) return false;
    lihat.add(k);
    return true;
  }).sort((a, b) => a.ts - b.ts);
  return batas.map((b) => {
    const isi = bersih.filter((r) => r.ts >= b.mulai && r.ts < b.akhir);
    const pembeli = new Set<string>(), penjual = new Set<string>();
    let beli = 0, jual = 0, nBeli = 0, nJual = 0, tanpaUsd = 0, tanpaWallet = 0, tanpaArah = 0, adaUsd = false;
    for (const r of isi) {
      if (r.arah === null) { tanpaArah++; continue; }
      if (r.usd === null || !Number.isFinite(r.usd)) tanpaUsd++; else { adaUsd = true; if (r.arah === 1) beli += r.usd; else jual += r.usd; }
      const w = normalisasiWallet(r.wallet);
      if (w) { (r.arah === 1 ? pembeli : penjual).add(w); } else tanpaWallet++;
      if (r.arah === 1) nBeli++; else nJual++;
    }
    const liput = isi.length > 0 || cakupanDiketahui(b.mulai, b.akhir);
    return {
      mulai: b.mulai, akhir: b.akhir, tertutup: b.tertutup,
      beliUsd: liput && (adaUsd || isi.length === 0) ? beli : null,
      jualUsd: liput && (adaUsd || isi.length === 0) ? jual : null,
      nBeli, nJual, pembeli: [...pembeli], penjual: [...penjual],
      nTanpaUsd: tanpaUsd, nTanpaWallet: tanpaWallet, nTanpaArah: tanpaArah,
      cakupanUsdPct: isi.length ? ((isi.length - tanpaUsd) / isi.length) * 100 : null,
    };
  });
}

/** UNION wallet unik lintas bin — BUKAN jumlah. Satu pembeli di 3 bin tetap satu pembeli. */
export function unikGabung(bins: ReadonlyArray<Pick<BinArus, "pembeli" | "penjual">>): { pembeli: string[]; penjual: string[] } {
  const p = new Set<string>(), j = new Set<string>();
  for (const b of bins) { for (const w of b.pembeli) p.add(w); for (const w of b.penjual) j.add(w); }
  return { pembeli: [...p], penjual: [...j] };
}

/** Net USD sebuah deret bin; null bila ADA satu saja bin UNKNOWN (gap tidak boleh disamarkan jadi nol). */
export function netUsd(bins: BinArus[]): number | null {
  let n = 0;
  for (const b of bins) {
    if (b.beliUsd === null || b.jualUsd === null) return null;
    n += b.beliUsd - b.jualUsd;
  }
  return n;
}

/** Jumlah USD satu arah; null bila ada bin UNKNOWN. */
export function jumlahUsd(bins: BinArus[], arah: "beli" | "jual"): number | null {
  let n = 0;
  for (const b of bins) {
    const v = arah === "beli" ? b.beliUsd : b.jualUsd;
    if (v === null) return null;
    n += v;
  }
  return n;
}

export interface RingkasBin {
  nBin: number; binTerukur: number; binUnknown: number;
  /** Jumlah KETAT seluruh bin: null bila ADA satu saja bin UNKNOWN (gap tidak disamarkan jadi nol). */
  beliUsd: number | null; jualUsd: number | null; netUsd: number | null;
  /** Jumlah atas bin TERUKUR saja = BATAS BAWAH periode bila `binUnknown > 0`; bukan total periode. */
  beliTerukurUsd: number; jualTerukurUsd: number;
  nSwap: number; nTanpaUsd: number; nTanpaWallet: number; nTanpaArah: number;
  /** % swap yang nominalnya masuk arus (swap tanpa arah tidak pernah masuk); null bila tidak ada swap. */
  cakupanUsdPct: number | null;
  /** % swap berarah yang walletnya teratribusi; null bila tidak ada swap berarah. */
  cakupanWalletPct: number | null;
  pembeli: string[]; penjual: string[];   // UNION lintas bin, bukan penjumlahan per bin
}

/**
 * Ringkasan satu deret bin dengan DUA jumlah yang dibedakan secara eksplisit: jumlah KETAT (null bila ada bin
 * UNKNOWN) dan jumlah bin TERUKUR (batas bawah, wajib dibaca bersama `binUnknown`). Pemakai memilih dengan sadar;
 * tidak ada jalur yang diam-diam mengubah UNKNOWN menjadi nol.
 */
export function ringkasBin(bins: ReadonlyArray<BinArus>): RingkasBin {
  let beliT = 0, jualT = 0, terukur = 0, nArah = 0, tanpaUsd = 0, tanpaWallet = 0, tanpaArah = 0;
  for (const b of bins) {
    nArah += b.nBeli + b.nJual; tanpaUsd += b.nTanpaUsd; tanpaWallet += b.nTanpaWallet; tanpaArah += b.nTanpaArah;
    if (b.beliUsd !== null && b.jualUsd !== null) { terukur++; beliT += b.beliUsd; jualT += b.jualUsd; }
  }
  const semua = [...bins];
  const beli = jumlahUsd(semua, "beli"), jual = jumlahUsd(semua, "jual");
  const nSwap = nArah + tanpaArah;
  const { pembeli, penjual } = unikGabung(bins);
  return {
    nBin: bins.length, binTerukur: terukur, binUnknown: bins.length - terukur,
    beliUsd: beli, jualUsd: jual, netUsd: beli !== null && jual !== null ? beli - jual : null,
    beliTerukurUsd: beliT, jualTerukurUsd: jualT,
    nSwap, nTanpaUsd: tanpaUsd, nTanpaWallet: tanpaWallet, nTanpaArah: tanpaArah,
    cakupanUsdPct: nSwap ? ((nArah - tanpaUsd) / nSwap) * 100 : null,
    cakupanWalletPct: nArah ? ((nArah - tanpaWallet) / nArah) * 100 : null,
    pembeli, penjual,
  };
}

export interface TrenJual { turun: boolean | null; awalPerMenit: number | null; akhirPerMenit: number | null; detail: string }

/**
 * "Tekanan jual mereda?" — jualUSD PER MENIT pada paruh terakhir dibanding paruh sebelumnya, pada bin
 * TERTUTUP saja. null = UNKNOWN (ada bin tanpa data / nominal terlalu kecil). Ini pengganti "vol24h turun".
 */
export function trenJual(bins: BinArus[], minUsd = 100): TrenJual {
  const t = bins.filter((b) => b.tertutup);
  if (t.length < 2) return { turun: null, awalPerMenit: null, akhirPerMenit: null, detail: `butuh ≥ 2 bin tertutup (ada ${t.length})` };
  const tengah = Math.floor(t.length / 2);
  const awal = t.slice(0, tengah), akhir = t.slice(tengah);
  const perMenit = (b: BinArus[]): number | null => {
    const s = jumlahUsd(b, "jual");
    if (s === null) return null;
    const menit = b.reduce((a, x) => a + (x.akhir - x.mulai) / 60_000, 0);
    return menit > 0 ? s / menit : null;
  };
  const a = perMenit(awal), z = perMenit(akhir);
  if (a === null || z === null) return { turun: null, awalPerMenit: a, akhirPerMenit: z, detail: "ada bin UNKNOWN — tren jual tidak bisa dinilai" };
  if (a * awal.length < minUsd && z * akhir.length < minUsd) return { turun: null, awalPerMenit: a, akhirPerMenit: z, detail: `nominal terlalu kecil (< $${minUsd}) untuk menyimpulkan tren` };
  return { turun: z < a, awalPerMenit: a, akhirPerMenit: z, detail: `jual/menit ${a.toFixed(0)} → ${z.toFixed(0)}` };
}

/**
 * Median baku (rata-rata dua nilai tengah bila genap); nilai non-finite diabaikan; null bila kosong.
 * Untuk baseline token SENDIRI (sellDecay, base-dip SW), bukan ambang lintas token.
 */
export function median(v: ReadonlyArray<number>): number | null {
  const s = v.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export interface SellDecay {
  status: "YA" | "TIDAK" | "UNKNOWN";
  medianBaseline: number | null;
  terbaru: Array<number | null>;
  nSwapBaseline: number;
  detail: string;
}

/**
 * SELL_DECAY (definisi BEKU, Astra §1): dua bin 15 menit TERBARU masing-masing `jualUSD ≤ ambangPct %` dari
 * MEDIAN `nBaseline` bin SEBELUM dua bin itu, dengan minimal `minSwapBaseline` swap sepanjang baseline.
 * Baseline tipis / ada bin UNKNOWN → status UNKNOWN (bukan TIDAK, dan tentu bukan "penjual mengering").
 * Satu definisi diuji lebih dulu; 50 % TIDAK boleh disetel ulang sesudah hasil terlihat.
 */
export function sellDecay(bins: BinArus[], ambangPct = 50, nBaseline = 8, nTerbaru = 2, minSwapBaseline = 30): SellDecay {
  const t = bins.filter((b) => b.tertutup);
  const kosong = (detail: string, med: number | null = null, terbaru: Array<number | null> = []): SellDecay =>
    ({ status: "UNKNOWN", medianBaseline: med, terbaru, nSwapBaseline: 0, detail });
  if (t.length < nTerbaru + 3) return kosong(`butuh ≥ ${nTerbaru + 3} bin 15 mnt tertutup (ada ${t.length})`);
  const terbaru = t.slice(-nTerbaru);
  const baseline = t.slice(Math.max(0, t.length - nTerbaru - nBaseline), t.length - nTerbaru);
  const nSwap = baseline.reduce((a, b) => a + b.nBeli + b.nJual, 0);
  const jualBaseline = baseline.map((b) => b.jualUsd);
  if (jualBaseline.some((x) => x === null)) return kosong("ada bin baseline UNKNOWN (gap kolektor) — decay tidak boleh disimpulkan");
  const med = median(jualBaseline as number[]);
  const nilaiTerbaru = terbaru.map((b) => b.jualUsd);
  if (nilaiTerbaru.some((x) => x === null)) return { status: "UNKNOWN", medianBaseline: med, terbaru: nilaiTerbaru, nSwapBaseline: nSwap, detail: "bin terbaru UNKNOWN" };
  if (nSwap < minSwapBaseline) return { status: "UNKNOWN", medianBaseline: med, terbaru: nilaiTerbaru, nSwapBaseline: nSwap, detail: `baseline hanya ${nSwap} swap (< ${minSwapBaseline}) — terlalu tipis` };
  if (med === null || med <= 0) return { status: "UNKNOWN", medianBaseline: med, terbaru: nilaiTerbaru, nSwapBaseline: nSwap, detail: "median jual baseline nol/kosong — pembagian nol dilarang, absorpsi tidak terukur" };
  const batas = med * (ambangPct / 100);
  const ya = (nilaiTerbaru as number[]).every((x) => x <= batas);
  return {
    status: ya ? "YA" : "TIDAK", medianBaseline: med, terbaru: nilaiTerbaru, nSwapBaseline: nSwap,
    detail: `${nTerbaru} bin terbaru jual $${(nilaiTerbaru as number[]).map((x) => Math.round(x)).join(", $")} vs ambang $${Math.round(batas)} (${ambangPct} % median baseline $${Math.round(med)}, ${nSwap} swap)`,
  };
}

/**
 * Ambang "jual besar" dari DISTRIBUSI baseline, bukan angka post-hoc satu token: P90 total jual per wallet
 * per bin selama bin baseline. Wallet tak teratribusi tidak ikut (identitas belum tervalidasi) — bila
 * sebagian besar jual tidak teratribusi, hasilnya null (UNKNOWN).
 */
export function p90JualPerWalletBin(bins: BinArus[], rows: SwapBaris[]): { ambang: number | null; n: number; detail: string } {
  const t = bins.filter((b) => b.tertutup);
  if (!t.length) return { ambang: null, n: 0, detail: "tidak ada bin tertutup" };
  const per = new Map<string, number>();
  let totalJual = 0, tanpaWallet = 0;
  for (const r of rows) {
    if (r.arah !== 0 || r.usd === null || !Number.isFinite(r.usd)) continue;
    totalJual += r.usd;
    const w = normalisasiWallet(r.wallet);
    if (!w) { tanpaWallet += r.usd; continue; }
    const b = t.find((x) => r.ts >= x.mulai && r.ts < x.akhir);
    if (!b) continue;
    const k = `${w}|${b.mulai}`;
    per.set(k, (per.get(k) ?? 0) + r.usd);
  }
  if (totalJual <= 0) return { ambang: null, n: 0, detail: "tidak ada jual pada baseline" };
  if (tanpaWallet > totalJual * 0.5) return { ambang: null, n: per.size, detail: `${Math.round((tanpaWallet / totalJual) * 100)} % jual tidak teratribusi — ambang wallet UNKNOWN` };
  const v = [...per.values()].sort((a, b) => a - b);
  if (v.length < 5) return { ambang: null, n: v.length, detail: `hanya ${v.length} pasangan wallet×bin — distribusi terlalu tipis` };
  const idx = Math.min(v.length - 1, Math.floor(0.9 * (v.length - 1)));
  return { ambang: v[idx]!, n: v.length, detail: `P90 jual per wallet per bin = $${Math.round(v[idx]!)} dari ${v.length} pasangan` };
}

export interface LedgerCakupan { binTertutup: number; binUnknown: number; cakupanUsdPct: number | null; tanpaWalletPct: number | null; lulus: boolean; detail: string }

/** Ledger gap/coverage — WAJIB lulus sebelum label apa pun diberikan (Astra §2). */
export function ledgerCakupan(bins: BinArus[], minCakupanUsdPct = 60): LedgerCakupan {
  const t = bins.filter((b) => b.tertutup);
  const unknown = t.filter((b) => b.beliUsd === null || b.jualUsd === null).length;
  const nBaris = t.reduce((a, b) => a + b.nBeli + b.nJual, 0);
  const tanpaUsd = t.reduce((a, b) => a + b.nTanpaUsd, 0);
  const tanpaWallet = t.reduce((a, b) => a + b.nTanpaWallet, 0);
  const cakupanUsd = nBaris ? ((nBaris - tanpaUsd) / nBaris) * 100 : null;
  const lulus = t.length > 0 && unknown === 0 && cakupanUsd !== null && cakupanUsd >= minCakupanUsdPct;
  return {
    binTertutup: t.length, binUnknown: unknown, cakupanUsdPct: cakupanUsd,
    tanpaWalletPct: nBaris ? (tanpaWallet / nBaris) * 100 : null, lulus,
    detail: t.length === 0 ? "tidak ada bin tertutup"
      : unknown > 0 ? `${unknown}/${t.length} bin UNKNOWN (gap kolektor)`
        : cakupanUsd === null ? "tidak ada swap pada jendela"
          : `cakupan nominal ${cakupanUsd.toFixed(0)} % (ambang ${minCakupanUsdPct} %), ${nBaris} swap, ${tanpaWallet} tanpa wallet`,
  };
}

/** Konsentrasi penjual: porsi USD jual milik SATU wallet terbesar. null = tidak terukur. */
export function konsentrasiPenjual(rows: SwapBaris[]): { porsi: number | null; wallet: string | null; totalUsd: number } {
  const per = new Map<string, number>();
  let total = 0, tanpa = 0;
  for (const r of rows) {
    if (r.arah !== 0 || r.usd === null || !Number.isFinite(r.usd)) continue;
    total += r.usd;
    const w = normalisasiWallet(r.wallet);
    if (!w) { tanpa += r.usd; continue; }
    per.set(w, (per.get(w) ?? 0) + r.usd);
  }
  if (total <= 0 || tanpa > total * 0.5) return { porsi: null, wallet: null, totalUsd: total };
  const top = [...per.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? { porsi: top[1] / total, wallet: top[0], totalUsd: total } : { porsi: null, wallet: null, totalUsd: total };
}

export interface ResponsHarga { nilai: number | null; detail: string }

/**
 * Respons harga DINORMALISASI kedalaman: perubahan harga (% ) per $1k tekanan, DIPISAH menurut arah
 * (koreksi Astra §3 atas Runner hal7: ΔPrice/NetFlow tidak stabil saat net mendekati nol dan mudah salah tanda).
 * `null` bila tekanan searah terlalu kecil. Ini ASOSIASI, bukan estimasi dampak kausal.
 */
export function responsPerSeribu(hargaAwal: number, hargaAkhir: number, tekananUsd: number | null, minUsd = 1000): ResponsHarga {
  if (tekananUsd === null) return { nilai: null, detail: "tekanan UNKNOWN" };
  if (!(hargaAwal > 0) || !(hargaAkhir > 0)) return { nilai: null, detail: "harga tidak terbaca" };
  const d = ((hargaAkhir / hargaAwal) - 1) * 100;
  const nilai = perSeribu(d, tekananUsd, minUsd);
  if (nilai === null) return { nilai: null, detail: `tekanan $${Math.round(tekananUsd)} < $${minUsd} (penyebut terlalu kecil)` };
  return { nilai, detail: `${d.toFixed(2)} % per $${Math.round(tekananUsd).toLocaleString("en-US")} tekanan` };
}

/** Inti bersama `responsPerSeribu`/`responsJual`: poin-persen perubahan harga per $1.000 tekanan SEARAH; null bila penyebut < `minUsd`. */
function perSeribu(dPct: number, tekananUsd: number, minUsd: number): number | null {
  return tekananUsd >= minUsd ? (dPct / tekananUsd) * 1000 : null;
}

export interface ResponsJual {
  jualUsd: number; beliUsd: number; netUsd: number;
  dHargaPct: number;
  /** poin-persen perubahan harga per $1.000 tekanan JUAL; null bila jual < `jualMinUsd` (penyebut tidak stabil). */
  per1kJual: number | null;
  /** poin-persen perubahan harga per 1 % kedalaman yang dijual; null bila likuiditas/jual tidak diketahui. */
  perPctLiq: number | null;
  unknown: string[];
}

/**
 * Respons harga terhadap TEKANAN JUAL, dinormalisasi kedalaman (koreksi Astra §3: ΔPrice/NetFlow tidak stabil di
 * sekitar net ≈ 0 dan mudah salah tanda — penyebut di sini tekanan JUAL, bukan net). Dipakai absorpsi untuk
 * membandingkan dua periode tertutup: tekanan jual yang sama menekan harga lebih sedikit? Ukuran ASOSIASI, bukan
 * dampak kausal. Tanda mengikuti harga: negatif = harga turun saat dijual; `-perPctLiq` = "penurunan per 1 % kedalaman".
 */
export function responsJual(o: { beliUsd: number; jualUsd: number; dHargaPct: number; likuiditasUsd: number | null; jualMinUsd?: number }): ResponsJual {
  const jualMin = o.jualMinUsd ?? 1_000;
  const unknown: string[] = [];
  const per1kJual = perSeribu(o.dHargaPct, o.jualUsd, jualMin);
  if (per1kJual === null) unknown.push(`tekanan jual $${Math.round(o.jualUsd)} < $${jualMin} (penyebut tidak stabil)`);
  let perPctLiq: number | null = null;
  if (o.likuiditasUsd === null || !(o.likuiditasUsd > 0)) unknown.push("likuiditas/kedalaman tidak diketahui");
  else if (per1kJual !== null) perPctLiq = o.dHargaPct / ((o.jualUsd / o.likuiditasUsd) * 100);
  return { jualUsd: o.jualUsd, beliUsd: o.beliUsd, netUsd: o.beliUsd - o.jualUsd, dHargaPct: o.dHargaPct, per1kJual, perPctLiq, unknown };
}

// ─────────────────────────────────────── 2b. Sumber yang SUDAH teragregasi ───────────────────────────────────────
// Baris `mikro_token` (agregat interval RH/BSC) bukan swap per baris: rentang bloknya bisa saling tumpang tindih
// (rolling), dan menjumlahkan interval yang tumpang tindih = menghitung jual dua kali. Periksa dulu, saring, baru jumlah.

/** Apakah daftar interval (mis. baris `mikro_token`) saling tumpang tindih? Dipakai SEBELUM menjumlahkan. */
export function adaTumpangTindih(iv: ReadonlyArray<{ mulai: number; selesai: number }>): boolean {
  const u = iv.filter((x) => Number.isFinite(x.mulai) && Number.isFinite(x.selesai) && x.selesai > x.mulai)
    .sort((a, b) => a.mulai - b.mulai);
  for (let i = 1; i < u.length; i++) if (u[i]!.mulai < u[i - 1]!.selesai) return true;
  return false;
}

/** Buang interval yang tumpang tindih dengan interval sebelumnya (pertahankan yang paling awal) dan interval cacat. */
export function saringTumpangTindih<T extends { mulai: number; selesai: number }>(iv: ReadonlyArray<T>): { pakai: T[]; dibuang: number } {
  const u = [...iv].sort((a, b) => a.mulai - b.mulai);
  const pakai: T[] = [];
  let batas = -Infinity, dibuang = 0;
  for (const x of u) {
    if (!(Number.isFinite(x.mulai) && Number.isFinite(x.selesai) && x.selesai > x.mulai)) { dibuang++; continue; }
    if (x.mulai < batas) { dibuang++; continue; }
    pakai.push(x); batas = x.selesai;
  }
  return { pakai, dibuang };
}

/** Dua deret bin dengan panjang berbeda harus merekonsiliasi rentang yang SAMA (syarat Astra §6). */
export function rekonsiliasi(a: BinArus[], b: BinArus[]): { cocok: boolean | null; detail: string } {
  const ta = a.filter((x) => x.tertutup), tb = b.filter((x) => x.tertutup);
  if (!ta.length || !tb.length) return { cocok: null, detail: "salah satu deret kosong" };
  const mulai = Math.max(ta[0]!.mulai, tb[0]!.mulai), akhir = Math.min(ta[ta.length - 1]!.akhir, tb[tb.length - 1]!.akhir);
  if (akhir <= mulai) return { cocok: null, detail: "tidak ada rentang bersama" };
  const pot = (x: BinArus[]) => x.filter((y) => y.mulai >= mulai && y.akhir <= akhir);
  const na = netUsd(pot(ta)), nb = netUsd(pot(tb));
  if (na === null || nb === null) return { cocok: null, detail: "ada bin UNKNOWN pada rentang bersama" };
  const beda = Math.abs(na - nb);
  return { cocok: beda <= Math.max(1, Math.abs(na) * 0.01), detail: `net ${na.toFixed(0)} vs ${nb.toFixed(0)} (beda ${beda.toFixed(0)})` };
}

// ─────────────────────────────────────────── 3. Pembacaan DB ───────────────────────────────────────────

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n);

/**
 * Swap mentah satu token dari sumber yang tersedia:
 *   • robinhood → `rh_swap` (event Swap V4, wallet dari kaki Transfer; `usd` hanya terisi bila quote stabil)
 *   • arc       → `arc_swap` lewat `arc_pool.token` (nominal = kaki USDC; TIDAK punya kolom wallet →
 *                 atribusi UNKNOWN, `pengirim` adalah router, bukan pemilik ekonomi)
 *   • solana    → `wb_tape` (tape pihak ketiga; cakupan PARSIAL menurut konstruksi — hanya wallet terpantau)
 * Chain lain: tidak ada umpan → `ada = false`.
 */
export function bacaSwap(db: Database.Database, chain: string, address: string, dari: number, sampai: number):
  { rows: SwapBaris[]; sumber: SumberArus | null; keandalan: KeandalanArus | null; catatan: string } {
  if (chain === "robinhood" && adaTabel(db, "rh_swap")) {
    const rows = aman(() => db.prepare(
      // `token` di rh_swap SELALU disimpan huruf kecil (rhSwap.ts: l.address.toLowerCase()), diperiksa di produksi:
      // 0 baris dengan token <> lower(token). `lower(token)` di sisi KOLOM membuat indeks idx_rh_swap_token_pada
      // tak terpakai — SQLite malah memindai idx_rh_swap_wallet_pada seluruhnya: 92.834 ms untuk SATU panggilan,
      // yaitu 93 detik event loop mati (better-sqlite3 sinkron). Dengan `token = lower(?)`: 6 ms. (18 Sep 2026)
      "SELECT pada ts, arah, usd, wallet, tx, log_index FROM rh_swap WHERE token = lower(?) AND pada >= ? AND pada < ? ORDER BY pada",
    ).all(address, dari, sampai) as Array<{ ts: number; arah: number | null; usd: number | null; wallet: string | null; tx: string | null; log_index: number | null }>, []);
    return {
      rows: rows.map((r) => ({ ts: r.ts, arah: r.arah === 1 ? 1 : r.arah === 0 ? 0 : null, usd: r.usd, wallet: r.wallet, tx: r.tx, logIndex: r.log_index })),
      sumber: "rh_swap", keandalan: "swap-onchain",
      catatan: "rh_swap: event Swap V4, wallet = ujung kaki Transfer (penerima output, bukan otomatis pemilik ekonomi); `usd` hanya terisi bila quote stabil",
    };
  }
  if (chain === "arc" && adaTabel(db, "arc_swap") && adaTabel(db, "arc_pool")) {
    const rows = aman(() => db.prepare(
      `SELECT s.pada ts, s.arah, s.usd, s.tx, s.log_index FROM arc_swap s JOIN arc_pool p ON p.id = s.pool_id
        WHERE lower(p.token) = lower(?) AND s.pada >= ? AND s.pada < ? ORDER BY s.pada`,
    ).all(address, dari, sampai) as Array<{ ts: number; arah: number | null; usd: number | null; tx: string | null; log_index: number | null }>, []);
    return {
      rows: rows.map((r) => ({ ts: r.ts, arah: r.arah === 1 ? 1 : r.arah === 0 ? 0 : null, usd: r.usd, wallet: null, tx: r.tx, logIndex: r.log_index })),
      sumber: "arc_swap", keandalan: "swap-onchain",
      catatan: "arc_swap: nominal = kaki USDC saat swap; TIDAK ada kolom wallet → jumlah pembeli/penjual unik UNKNOWN (pengirim = router)",
    };
  }
  if (adaTabel(db, "wb_tape")) {
    const rows = aman(() => db.prepare(
      "SELECT ts_ms ts, side, usd, wallet, id_sumber FROM wb_tape WHERE lower(token_address) = lower(?) AND ts_ms >= ? AND ts_ms < ? ORDER BY ts_ms",
    ).all(address, dari, sampai) as Array<{ ts: number; side: string; usd: number | null; wallet: string | null; id_sumber: string }>, []);
    if (rows.length) {
      return {
        rows: rows.map((r) => ({ ts: r.ts, arah: r.side?.toUpperCase() === "BUY" ? 1 : r.side?.toUpperCase() === "SELL" ? 0 : null, usd: r.usd, wallet: r.wallet, tx: r.id_sumber.split(":")[0] ?? null, logIndex: Number(r.id_sumber.split(":")[1] ?? "") || null })),
        sumber: "wb_tape", keandalan: "tape-pihak-ketiga",
        catatan: "wb_tape: tape pihak ketiga, cakupan PARSIAL menurut konstruksi (hanya wallet terpantau) — bukan seluruh swap pool",
      };
    }
  }
  return { rows: [], sumber: null, keandalan: null, catatan: `chain ${chain}: tidak ada umpan arus per token` };
}

/**
 * Apakah kolektor TERBUKTI meliput rentang ini? Hanya `rh_swap` punya tabel kesehatan tick; untuk sumber lain
 * jawabannya `false` → bin kosong menjadi UNKNOWN, bukan nol. Ini sengaja konservatif (cacat 2 review Astra).
 */
export function cakupanKolektor(db: Database.Database, sumber: SumberArus | null): (mulai: number, akhir: number) => boolean {
  if (sumber === "rh_swap" && adaTabel(db, "rh_swap_tick")) {
    return (mulai, akhir) => aman(() => {
      const r = db.prepare("SELECT COUNT(*) n FROM rh_swap_tick WHERE pada >= ? AND pada <= ? AND (gagal IS NULL OR gagal = '')").get(mulai, akhir + 60_000) as { n: number };
      return r.n > 0;
    }, false);
  }
  return () => false;
}

/** Deret bin siap pakai untuk satu token & satu jendela. Hanya DB, tanpa jaringan. */
export function arusToken(db: Database.Database, chain: string, address: string, sampai: number, jendela: NamaJendela = "m15"): DeretArus {
  const spec = JENDELA_BAKU[jendela];
  const { tertutup, berjalan } = batasBinUtc(sampai, spec.panjangMs, spec.n);
  const dari = tertutup.length ? tertutup[0]!.mulai : sampai - spec.panjangMs * spec.n;
  const { rows, sumber, keandalan, catatan } = bacaSwap(db, chain, address, dari, sampai);
  if (sumber === null) return { sumber: null, keandalan: null, bin: [], berjalan: null, ada: false, catatan };
  const liput = cakupanKolektor(db, sumber);
  const bin = kelompokkanKeBin(rows, tertutup, liput);
  const [jalan] = kelompokkanKeBin(rows, [berjalan], liput);
  return { sumber, keandalan, bin, berjalan: jalan ?? null, ada: true, catatan };
}
