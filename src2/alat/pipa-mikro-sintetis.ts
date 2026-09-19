// Pembangun deret SINTETIS untuk uji-pipa-mikro.ts & uji-pipa-rd.ts (bukan data pasar; contoh dari dokumen pemilik).
import type { BinArus } from "../keputusan/arusBin.js";
import type { LilinMc } from "../belajar/penulisRencana.js";
import type { PembeliMikro, PoolToken, TitikSeri } from "../pipa/mikro/tipe.js";
import type { DataMikro } from "../pipa/mikro/kumpul.js";

export const M5 = 300_000, M15 = 900_000;
/** Selaras batas 15 menit UTC. */
export const KINI = 1_789_000_200_000;

export const bin = (mulai: number, panjang: number, beli: number | null, jual: number | null, pembeli: string[] = [], penjual: string[] = []): BinArus => ({
  mulai, akhir: mulai + panjang, tertutup: true, beliUsd: beli, jualUsd: jual, nBeli: pembeli.length, nJual: penjual.length, pembeli, penjual,
  nTanpaUsd: 0, nTanpaWallet: 0, nTanpaArah: 0, cakupanUsdPct: beli === null ? null : 100,
});
export const titik = (ts: number, harga: number | null, liq: number | null = null, holders: number | null = null): TitikSeri => ({ ts, harga, mc: harga === null ? null : harga * 1000, liq, holders });
export const lilin = (ts: number, open: number, high: number, low: number, close: number, vol = 1000): LilinMc => ({ ts, open, high, low, close, vol });
export const pembeli = (wallet: string, x: Partial<PembeliMikro> = {}): PembeliMikro => ({ wallet, masukTs: KINI - 3 * 3600e3, nBeli: 1, nJual: 0, usdBeli: 500, viaTransfer: false, klasterDana: null, tier: null, hitRate: null, nDinilai: null, roiMedian: null, profilAsOf: null, labelPnl: null, ...x });
export const hebat = (wallet: string, x: Partial<PembeliMikro> = {}): PembeliMikro => pembeli(wallet, { tier: "A", hitRate: 0.6, nDinilai: 6, roiMedian: 0.8, profilAsOf: KINI - 24 * 3600e3, labelPnl: "perkiraan", ...x });

/** Contoh pemilik #1: harga 100→97→92→95→91→96→94→99, 7 bin 5 m. */
export const HARGA_PEMILIK = [97, 92, 95, 91, 96, 94, 99];
export function contohAbsorpsi(o: { volNaik?: boolean; akumulasi?: boolean; denganWallet?: boolean; liq?: boolean } = {}): { bin: BinArus[]; seri: TitikSeri[] } {
  const { volNaik = true, akumulasi = true, denganWallet = true, liq = true } = o;
  const t0 = KINI - 7 * M5;
  const vol = volNaik ? [1000, 1300, 1600, 2100, 2600, 3300, 4200] : [2500, 2300, 2400, 2200, 2300, 2100, 2000];
  const b = vol.map((v, i) => {
    const pb = !denganWallet ? [] : akumulasi && i % 2 === 1 ? ["Wakum", `wb${i}`] : [`wb${i}`];
    const pj = !denganWallet ? [] : akumulasi ? [`wj${i}`] : [`wb${i - 1}`, `wj${i}`];
    return bin(t0 + i * M5, M5, v * 0.55, v * 0.45, pb, pj);
  });
  const seri: TitikSeri[] = [titik(t0, 100, liq ? 50_000 : null)];
  HARGA_PEMILIK.forEach((h, i) => seri.push(titik(t0 + (i + 1) * M5, h, liq ? 50_000 + (i + 1) * 150 : null)));
  return { bin: b, seri };
}

/** Lilin dengan support RETEST-BREAKOUT di 110 (zona 104,5–115,5) lalu 3 lilin penutup pilihan. */
export function lilinDenganSupport(ekor: Array<[number, number, number, number, number?]>): LilinMc[] {
  const l: LilinMc[] = []; const n0 = 30 + ekor.length; const t = (i: number): number => KINI - (n0 - i) * M15;
  for (let i = 0; i < 10; i++) { const h = i === 5 ? 110 : 102 + (i % 3); l.push(lilin(t(i), 100, h, 97 + (i % 2), 100 + (i % 2))); }
  [[101, 121, 100, 120], [120, 131, 118, 130], [130, 141, 127, 140], [140, 142, 131, 133], [133, 135, 126, 128]].forEach((c, k) => l.push(lilin(t(10 + k), c[0]!, c[1]!, c[2]!, c[3]!, 3000)));
  for (let i = 15; i < 30; i++) l.push(lilin(t(i), 124 + (i % 3), 129 + (i % 2), 121 + (i % 2), 123 + (i % 3)));
  ekor.forEach((c, k) => l.push(lilin(t(30 + k), c[0], c[1], c[2], c[3], c[4] ?? 1000)));
  return l;
}

/** 16 lilin lebar lalu 8 lilin sempit (kompresi). */
export function lilinKompresi(): LilinMc[] {
  const l: LilinMc[] = []; const t = (i: number): number => KINI - (24 - i) * M15;
  for (let i = 0; i < 16; i++) { const c = 100 + (i % 2 ? 5 : -5); l.push(lilin(t(i), c - 2, c + 7, c - 7, c)); }
  for (let i = 16; i < 24; i++) l.push(lilin(t(i), 100, 101.2, 99, 100.3 + (i % 2) * 0.2));
  return l;
}

export const pool = (pair: string, liqUsd: number, x: Partial<PoolToken> = {}): PoolToken => ({ pair, dex: "uniswap", baseToken: "0xToken", quote: "WETH", liqUsd, vol1jUsd: 5000, jual1j: 12, dibuatPada: null, ...x });

/** DataMikro BAGUS (BSC): absorpsi + efisiensi + reclaim + likuiditas naik + wallet hebat → skor ≥ 75. */
export function dataBagus(chain = "bsc", ca = "0xToken"): DataMikro {
  const a = contohAbsorpsi();
  const t15 = KINI - 8 * M15;
  const bin15: BinArus[] = [
    bin(t15, M15, 0, 100_000, [], ["O1", "O2"]),                    // jual $100k → −25 %
    bin(t15 + M15, M15, 20_000, 18_000, ["N1"], ["x1"]),
    bin(t15 + 2 * M15, M15, 22_000, 20_000, ["N2"], ["x2"]),
    bin(t15 + 3 * M15, M15, 0, 100_000, [], ["O3"]),                // jual $100k → −4 %
    bin(t15 + 4 * M15, M15, 30_000, 5_000, ["N1", "N3"], ["x3"]),
    bin(t15 + 5 * M15, M15, 40_000, 6_000, ["N2", "N4"], ["x4"]),
    bin(t15 + 6 * M15, M15, 60_000, 8_000, ["N3", "N5"], ["x5"]),
    bin(t15 + 7 * M15, M15, 80_000, 9_000, ["N4", "N5"], ["x6"]),
  ];
  const harga15 = [100, 75, 76, 77, 74, 80, 88, 97, 99];
  const seri: TitikSeri[] = harga15.map((h, i) => titik(t15 + i * M15, h * 1.0, 400_000 + i * 2_000, 1000 + i * 20));
  seri.unshift(titik(KINI - 2 * 3600e3 - 60_000, 100, 395_000, 950));
  // harga 5 m absorpsi ditaruh di skala yang sama dengan titik 15 m terakhir → pakai seri absorpsi terpisah (bin5 punya jendelanya sendiri)
  const seriGabung = [...seri.filter((s) => s.ts < a.seri[0]!.ts), ...a.seri.map((s) => ({ ...s, liq: 414_000 + (s.ts - a.seri[0]!.ts) / M5 * 300, holders: 1150 }))].sort((x, y) => x.ts - y.ts);
  const daftar = [hebat("N1"), hebat("N2"), hebat("N3"), pembeli("N4"), pembeli("N5"), hebat("Wakum", { nBeli: 3 }),
    pembeli("O1", { masukTs: KINI - 6 * 3600e3 }), pembeli("O2", { masukTs: KINI - 6 * 3600e3 }), pembeli("O3", { masukTs: KINI - 6 * 3600e3 })];
  const tier = new Map<string, "A" | "B" | "C" | "X">([["N1", "A"], ["N2", "A"], ["N3", "A"], ["Wakum", "A"]]);
  return {
    asOf: KINI, chain, ca, lilin: lilinDenganSupport([[124, 125, 98, 100, 1500], [100, 110, 99, 108, 5000], [108, 114, 107, 112, 4000]]), seri: seriGabung,
    bin5: a.bin, bin15, sumberArus: "sintetis", arusBerwallet: true, pembeli: daftar, pemegangLama: ["O1", "O2", "O3"], tier,
    potretLalu: { ts: KINI - 20 * 60_000, pool: [pool("0xP1", 400_000, { baseToken: ca })] }, potretKini: { ts: KINI, pool: [pool("0xP1", 416_000, { baseToken: ca })] },
    nPanggilan: 4, catatan: [],
  };
}
