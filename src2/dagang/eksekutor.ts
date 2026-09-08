import type { OrderRow, PositionRow } from "../db/repos.js";
import { executeBuy as beliPaper, executeSell as jualPaper, type FillResult } from "./eksekutorPaper.js";
import { cerminBeliPaper, cerminJualPaper } from "./eksekutorLive.js";

// Eksekutor gabungan: PAPER selalu dijalankan (catatan simulasi untuk semua varian);
// LIVE (GMGN) mencerminkan pengisian paper untuk varian/chain yang di-whitelist di
// gmgnTrade — asinkron, tidak pernah menunda atau mengubah hasil paper.

export type { FillResult };

export function executeBuy(position: PositionRow, order: OrderRow | null, marketPrice: number, usdAmount: number, reason: string): FillResult | null {
  const fill = beliPaper(position, order, marketPrice, usdAmount, reason);
  if (fill) cerminBeliPaper(position.id, reason);
  return fill;
}

export function executeSell(position: PositionRow, order: OrderRow | null, marketPrice: number, fraction: number, reason: string): FillResult | null {
  const fill = jualPaper(position, order, marketPrice, fraction, reason);
  if (fill) cerminJualPaper(position.id, fraction, reason);
  return fill;
}
