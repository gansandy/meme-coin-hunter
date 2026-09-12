// RENCANA TP STANDAR (10 Sep 2026 malam, keputusan user: "BSC ga bagus dengan strategi TP2-nya, TP2 di 100 persen saja").
// Satu tempat untuk tangga TP baku semua varian (F4/F4S/F5/FW/FF/T/uji lain) dan cadangan eksekutor live:
// TP1 +43 % jual 40 %, TP2 +tp2(chain) jual 50 % dari sisa, sisanya moonbag trailing (pengamanServer).
// tp2 per chain dari config strategi.tp2PctChain (BSC 100); chain lain tetap 130 (Robinhood: TP2 130 masih sering kena).
// Hanya berlaku untuk POSISI BARU — rencana posisi terbuka dan order kondisi GMGN yang sudah dipasang tidak diubah.
import { getConfig } from "../config.js";

export interface TahapTp { naikPct: number; jualPorsi: number }

/**
 * TP1 baku (11 Sep 2026 malam: +80 % jual 50 %, dari config strategi.tp1NaikPct/tp1JualPorsi; dulu +43 % jual 40 %).
 * 12 Sep 2026: bisa ditimpa per chain lewat strategi.tp1PctChain (BSC 60 % — uji paper, live BSC sedang dijeda).
 */
export function tp1Standar(chain?: string | null): TahapTp {
  const s = getConfig().strategi;
  const per = chain ? s.tp1PctChain[chain] : undefined;
  return { naikPct: typeof per === "number" && per >= 5 ? per : s.tp1NaikPct, jualPorsi: s.tp1JualPorsi };
}
/** SL sebelum TP1 untuk varian ber-tangga baku (11 Sep malam: −50 %; F/W/K memakai 35 sendiri). */
export function slStandarPct(): number { return getConfig().strategi.slStandarPct; }
export const TP2_PCT_BAKU = 130;

export function tp2PctUntuk(chain: string | null | undefined): number {
  const peta = getConfig().strategi.tp2PctChain;
  const v = chain ? peta[chain] : undefined;
  return typeof v === "number" && v >= 10 ? v : TP2_PCT_BAKU;
}

/**
 * Tangga TP baku untuk chain tertentu (salinan baru tiap panggilan agar aman dimutasi).
 * 11 Sep 2026 (keputusan user, uji 342 posisi F4* 14 hari): TP2 DIMATIKAN — menjual 30 % modal di +130 % memotong
 * moonbag. Tanpa TP2, sisa 60 % ikut trailing 50 %: hasil per $1 1,266 → 1,306 (+3,2 %), khusus runner ≥3× 1,95 → 2,15.
 * Bisa dihidupkan lagi lewat config strategi.tp2Aktif = true (ambang per chain tetap di tp2PctChain).
 */
export function tpsStandar(chain: string | null | undefined): TahapTp[] {
  if (!getConfig().strategi.tp2Aktif) return [tp1Standar(chain)];
  return [tp1Standar(chain), { naikPct: tp2PctUntuk(chain), jualPorsi: 0.5 }];
}
/** Trailing moonbag untuk varian ber-tangga baku (paper); live memakai gmgnTrade.pengamanServer. */
export function trailingStandarPct(): number { return getConfig().strategi.trailingMoonbagPct; }
/** Lantai profit khusus varian ini (kv uji_posisi.lantaiProfitPct); 0 = impas. */
export function lantaiMoonbagPct(): number { return getConfig().strategi.lantaiMoonbagPct; }
