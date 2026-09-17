import { getConfig } from "../config.js";
import {
  getPosition,
  getTokenById,
  insertTrade,
  updatePositionAfterBuy,
  updatePositionAfterSell,
  type OrderRow,
  type PositionRow,
} from "../db/repos.js";
import { addCash } from "./portofolio.js";
import { biayaTetapPerTxUsd, feeTotalPct, priceImpactPct, sewaAkunTokenUsd } from "./biaya.js";
import { rekeningJual } from "./rekeningPaper.js";
import { logger } from "../util/logger.js";

// Simulasi fill yang PESIMIS-REALISTIS: slippage = dasar + price impact,
// fee DEX + estimasi gas + fee GMGN, supaya hasil paper tidak lebih manis dari nyata.

export interface FillResult {
  price: number;
  qty: number;
  usd: number; // untuk BUY: uang keluar; untuk SELL: uang bersih masuk
  feeUsd: number;
  slippagePct: number;
}

// ARC (17 Sep 2026, "test termasuk fee-nya"): fee LP pool dibaca dari radar (arc_pool.fee_ppm, 5–92 % ada),
// bukan 1 % rata. Implementasinya pindah ke `biaya.feeTotalPct` supaya `rekeningPaper` memakai rumus yang SAMA.
const totalFeePct = feeTotalPct;

/**
 * Biaya TETAP per transaksi — dominan di posisi kecil. 10 Sep 2026: per chain
 * (paper.biayaTetapPerTxUsd); Solana tetap priority fee + Jito tip + base fee.
 */
function biayaTetapPerTx(chain: string | null | undefined): number {
  return biayaTetapPerTxUsd(chain);
}

// BELI market/limit. marketPrice = harga sekarang; untuk limit yang tersentuh, harga eksekusi = target.
export function executeBuy(
  position: PositionRow,
  order: OrderRow | null,
  marketPrice: number,
  usdAmount: number,
  reason: string,
): FillResult | null {
  const cfg = getConfig();
  const token = getTokenById(position.token_id);
  const liq = token?.liquidity_usd ?? null;
  const chain = token?.chain ?? null;

  const isLimit = order?.kind === "LIMIT_SUPPORT" && order.target_price !== null;
  const basePrice = isLimit ? order!.target_price! : marketPrice;
  // limit terisi di harga target + markup kecil; market kena slippage penuh
  const slippage = isLimit
    ? 0.3
    : cfg.paper.slippageDasarPct + priceImpactPct(usdAmount, liq);
  const fillPrice = basePrice * (1 + slippage / 100);

  // Biaya: % fee + biaya tetap per transaksi + sewa akun token (hanya Solana) pada pembelian PERTAMA
  const pembelianPertama = position.tokens_qty <= 0;
  const sewa = pembelianPertama ? sewaAkunTokenUsd(chain) : 0;
  const feeUsd = (usdAmount * totalFeePct(token)) / 100 + biayaTetapPerTx(chain) + sewa;
  const netUsd = usdAmount - feeUsd;
  if (netUsd <= 0 || fillPrice <= 0) return null;
  const qty = netUsd / fillPrice;

  // Update posisi: rata-rata entry berbobot
  const newInvested = position.invested_usd + usdAmount;
  const newQty = position.tokens_qty + qty;
  const newAvg = newQty > 0 ? (position.tokens_qty * (position.avg_entry_price ?? 0) + qty * fillPrice) / newQty : fillPrice;

  // SL dihitung ulang dari rata-rata entry (dijelaskan di pesan rencana)
  let slPrice: number | null = null;
  if (position.sl_pct !== null) slPrice = newAvg * (1 - position.sl_pct / 100);
  // SL struktural (kalau ada di posisi sebelumnya, pertahankan yang lebih rendah? — pakai yang lebih tinggi agar konservatif)
  if (position.sl_price !== null && slPrice !== null) {
    slPrice = Math.max(slPrice, position.sl_price < newAvg ? Math.min(slPrice, position.sl_price) : slPrice);
  }

  updatePositionAfterBuy(position.id, newInvested, newQty, newAvg, slPrice);
  addCash(-usdAmount);
  insertTrade({
    positionId: position.id,
    orderId: order?.id ?? null,
    side: "BUY",
    price: fillPrice,
    qty,
    usd: usdAmount,
    feeUsd,
    slippagePct: slippage,
    reason,
  });
  logger.info(
    `[PAPER] BELI ${token?.symbol ?? position.token_id}: $${usdAmount.toFixed(2)} @ ${fillPrice.toExponential(4)} (${reason})`,
  );
  return { price: fillPrice, qty, usd: usdAmount, feeUsd, slippagePct: slippage };
}

// JUAL sebagian/semua. fraction 0..1 dari qty saat ini. crashPrice dipakai untuk kasus RUG.
export function executeSell(
  position: PositionRow,
  order: OrderRow | null,
  marketPrice: number,
  fraction: number,
  reason: string,
): FillResult | null {
  const cfg = getConfig();
  const token = getTokenById(position.token_id);
  const liq = token?.liquidity_usd ?? null;
  const chain = token?.chain ?? null;
  const pos = getPosition(position.id)!;

  const qty = pos.tokens_qty * Math.min(1, Math.max(0, fraction));
  if (qty <= 0 || marketPrice <= 0) return null;

  const grossUsd = qty * marketPrice;
  const slippage = cfg.paper.slippageDasarPct + priceImpactPct(grossUsd, liq);
  const fillPrice = marketPrice * (1 - slippage / 100);
  const gross = qty * fillPrice;
  // Jual habis → akun token ditutup, sewa dikembalikan (kalau saklar aktif)
  const jualHabis = pos.tokens_qty - qty < pos.tokens_qty * 0.001;
  const klaimSewa = jualHabis && cfg.paper.klaimSewaAkun ? sewaAkunTokenUsd(chain) : 0;
  const feeUsd = (gross * totalFeePct(token)) / 100 + biayaTetapPerTx(chain) - klaimSewa;
  const netUsd = Math.max(0, gross - feeUsd);

  const costBasis = (pos.avg_entry_price ?? 0) * qty;
  const pnl = netUsd - costBasis;

  updatePositionAfterSell(pos.id, pos.tokens_qty - qty, pos.realized_pnl_usd + pnl);
  addCash(netUsd);
  // REKENING PAPER $40 (18 Sep 2026): pelepasan kas saat TP PARSIAL harus terjadi pada waktunya sendiri, bukan
  // saat posisi tutup — kalau tidak, slot & kas rekening tidak pernah bebas dan hasilnya terlalu pesimis.
  // Rekening menghitung ULANG fill/fee pada UKURAN REKENING (bukan menskalakan hasil $8/$38 paper).
  rekeningJual(pos.id, marketPrice, Math.min(1, Math.max(0, fraction)), Date.now(), reason);
  insertTrade({
    positionId: pos.id,
    orderId: order?.id ?? null,
    side: "SELL",
    price: fillPrice,
    qty,
    usd: netUsd,
    feeUsd,
    slippagePct: slippage,
    reason,
  });
  logger.info(
    `[PAPER] JUAL ${token?.symbol ?? pos.token_id}: ${(fraction * 100).toFixed(0)}% @ ${fillPrice.toExponential(4)} → $${netUsd.toFixed(2)} (${reason})`,
  );
  return { price: fillPrice, qty, usd: netUsd, feeUsd, slippagePct: slippage };
}
