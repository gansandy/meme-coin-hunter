// RENCANA TP STANDAR (10 Sep 2026 malam, keputusan user: "BSC ga bagus dengan strategi TP2-nya, TP2 di 100 persen saja").
// Satu tempat untuk tangga TP baku semua varian (F4/F4S/F5/FW/FF/T/uji lain) dan cadangan eksekutor live:
// TP1 +43 % jual 40 %, TP2 +tp2(chain) jual 50 % dari sisa, sisanya moonbag trailing (pengamanServer).
// tp2 per chain dari config strategi.tp2PctChain (BSC 100); chain lain tetap 130 (Robinhood: TP2 130 masih sering kena).
// Hanya berlaku untuk POSISI BARU — rencana posisi terbuka dan order kondisi GMGN yang sudah dipasang tidak diubah.
import { getConfig } from "../config.js";

export interface TahapTp { naikPct: number; jualPorsi: number }

export const TP1_STANDAR: TahapTp = { naikPct: 43, jualPorsi: 0.4 };
export const TP2_PCT_BAKU = 130;

export function tp2PctUntuk(chain: string | null | undefined): number {
  const peta = getConfig().strategi.tp2PctChain;
  const v = chain ? peta[chain] : undefined;
  return typeof v === "number" && v >= 10 ? v : TP2_PCT_BAKU;
}

/** Tangga TP baku untuk chain tertentu (salinan baru tiap panggilan agar aman dimutasi). */
export function tpsStandar(chain: string | null | undefined): TahapTp[] {
  return [{ ...TP1_STANDAR }, { naikPct: tp2PctUntuk(chain), jualPorsi: 0.5 }];
}
