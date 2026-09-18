// ADAPTOR TIPIS — kontrak & SELURUH perhitungan arus per bin ada di `src2/keputusan/arusBin.ts` (kontrak tunggal,
// digabung 17 Sep 2026 malam). Berkas ini hanya memetakan bentuk lama yang dipakai `secondWave.ts` dan `absorpsi.ts`
// (baris ber-`jenis` dengan arah "beli"/"jual", bin `t0`/`t1`, ringkasan `terukur`/`cakupanUsd` 0–1) ke kontrak itu.
// Tidak ada rumus di sini. Pemakai BARU wajib mengimpor `../keputusan/arusBin.js` langsung.
//
// Semantika bentuk lama yang DIPERTAHANKAN apa adanya (penggabungan tidak mengubah perilaku SW/absorpsi):
//   • bin tanpa satu pun swap terukur → `terukur: false` (di kontrak: `beliUsd === null`, UNKNOWN). Angka 0 pada bin
//     itu HANYA pengisi bentuk lama — pemakai wajib memeriksa `terukur`/`binTerukur`, bukan membaca 0 sebagai "sepi".
//   • ringkasan `beliUsd/jualUsd/netUsd` = jumlah bin TERUKUR saja (= `ringkasBin().beliTerukurUsd`), yaitu BATAS
//     BAWAH periode bila `binKosong > 0`. Jumlah KETAT yang menjadi null saat ada bin UNKNOWN tersedia di kontrak.
//   • cakupan kolektor tape tidak pernah terbukti (tidak ada tabel kesehatan) → bin kosong = UNKNOWN, bukan nol.
import {
  adaTumpangTindih, hanyaSwap, kelompokkanKeBin, kisiBinUtc, median, responsJual, ringkasBin, saringTumpangTindih, unikGabung,
  type BarisLedger, type JenisArus,
} from "../keputusan/arusBin.js";

export { adaTumpangTindih, median, responsJual, saringTumpangTindih, type JenisArus };

/** Bentuk lama: arah sebagai kata, `jenis` wajib. Hanya `jenis === "swap"` yang dihitung sebagai arus (gerbang `hanyaSwap`). */
export interface BarisArus {
  ts: number;                      // ms epoch
  jenis: JenisArus;
  arah: "beli" | "jual" | null;    // null = tidak terbaca → unknown, BUKAN netral/0
  usd: number | null;              // null = nominal tidak terukur → unknown, BUKAN 0
  wallet: string | null;           // null = tidak teratribusi (router/anonim) → unknown, BUKAN "wallet nyata"
}

export interface BinArus {
  t0: number; t1: number;          // [t0, t1) — kisi UTC tetap, tidak tumpang tindih
  beliUsd: number; jualUsd: number; netUsd: number;   // 0 bila `terukur === false` — pengisi bentuk lama, bukan nilai
  nBeli: number; nJual: number;
  pembeli: string[]; penjual: string[];   // alamat TERATRIBUSI saja (unik dalam bin ini)
  tanpaUsd: number; tanpaWallet: number; arahUnknown: number; bukanSwap: number;
  terukur: boolean;                // ada ≥ 1 swap berarah dengan usd terukur (kontrak: beliUsd/jualUsd bukan null)
}

export interface RingkasArus {
  bin: BinArus[];
  beliUsd: number; jualUsd: number; netUsd: number;   // jumlah bin TERUKUR saja (batas bawah bila binKosong > 0)
  binTerukur: number; binKosong: number;
  cakupanUsd: number;              // 0–1: swap yang nominalnya masuk arus / seluruh swap (0 bila tidak ada swap)
  cakupanWallet: number;           // 0–1: swap berarah yang walletnya teratribusi / swap berarah
  nSwap: number; nBukanSwap: number;
}

const keLedger = (r: BarisArus): BarisLedger => ({
  ts: r.ts, jenis: r.jenis, arah: r.arah === "beli" ? 1 : r.arah === "jual" ? 0 : null,
  usd: r.usd, wallet: r.wallet, tx: null, logIndex: null,
});

/** Bin tertutup [t0, t1) pada kisi UTC `binMs` dari `dari` sampai `sampai` — pembungkus `kisiBinUtc` + `hanyaSwap` + `kelompokkanKeBin`. */
export function binTertutup(rows: BarisArus[], dari: number, sampai: number, binMs: number): RingkasArus {
  const kisi = kisiBinUtc(dari, sampai, binMs);
  const mulai = kisi.length ? kisi[0]!.mulai : Math.floor(dari / binMs) * binMs;
  const akhir = kisi.length ? kisi[kisi.length - 1]!.akhir : mulai;
  const { swap, bukan } = hanyaSwap(rows.filter((r) => Number.isFinite(r.ts) && r.ts >= mulai && r.ts < akhir).map(keLedger));
  const bins = kelompokkanKeBin(swap, kisi, () => false);
  const r = ringkasBin(bins);
  return {
    bin: bins.map((b) => ({
      t0: b.mulai, t1: b.akhir,
      beliUsd: b.beliUsd ?? 0, jualUsd: b.jualUsd ?? 0, netUsd: (b.beliUsd ?? 0) - (b.jualUsd ?? 0),
      nBeli: b.nBeli, nJual: b.nJual, pembeli: b.pembeli, penjual: b.penjual,
      tanpaUsd: b.nTanpaUsd, tanpaWallet: b.nTanpaWallet, arahUnknown: b.nTanpaArah,
      bukanSwap: bukan.filter((x) => x.ts >= b.mulai && x.ts < b.akhir).length,
      terukur: b.beliUsd !== null && b.jualUsd !== null,
    })),
    beliUsd: r.beliTerukurUsd, jualUsd: r.jualTerukurUsd, netUsd: r.beliTerukurUsd - r.jualTerukurUsd,
    binTerukur: r.binTerukur, binKosong: r.binUnknown,
    cakupanUsd: (r.cakupanUsdPct ?? 0) / 100, cakupanWallet: (r.cakupanWalletPct ?? 0) / 100,
    nSwap: r.nSwap, nBukanSwap: bukan.length,
  };
}

/** Union identitas lintas bin — pembungkus `unikGabung` yang mengembalikan HITUNGAN unik, bukan penjumlahan per bin. */
export function unionWallet(bins: ReadonlyArray<Pick<BinArus, "pembeli" | "penjual" | "tanpaWallet">>): { pembeli: number; penjual: number; tanpaWallet: number } {
  const u = unikGabung(bins);
  return { pembeli: u.pembeli.length, penjual: u.penjual.length, tanpaWallet: bins.reduce((a, b) => a + b.tanpaWallet, 0) };
}
