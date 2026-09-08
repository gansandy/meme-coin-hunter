// Tes end-to-end mesin paper trading dengan data live (tanpa Telegram):
// buat token dari data DexScreener → rencana ladder dari candle live → aktivasi
// → cek order & posisi → jual manual → posisi tertutup → progresi modal jalan.
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { initPortfolio, getSummary } from "../paper/portfolio.js";
import { searchPairs } from "../collectors/dexscreener.js";
import { fetchOhlcv } from "../collectors/geckoterminal.js";
import { analyze } from "../engine/ta.js";
import { buildPlan } from "../engine/strategy.js";
import { currentStakeUsd } from "../engine/staking.js";
import { upsertToken, insertProposal, listPendingOrders, getPosition, listTrades } from "../db/repos.js";
import { activateProposal, manualSell, monitorTick } from "../paper/positionManager.js";

loadConfig();
getDb();
initPortfolio();

console.log("Saldo awal:", getSummary());

// Ambil token likuid sebagai kelinci percobaan (WIF di Solana)
const pairs = await searchPairs("WIF SOL");
const wif = pairs.find((p) => p.chain === "solana" && (p.liquidityUsd ?? 0) > 100_000);
if (!wif) throw new Error("WIF tidak ketemu");
console.log(`Token uji: ${wif.symbol} @ ${wif.priceUsd} (liq $${Math.round(wif.liquidityUsd ?? 0)})`);

const row = upsertToken(wif);
const candles = await fetchOhlcv("solana", wif.pairAddress!, "minute", 15, 200);
const ta = analyze(candles, wif.priceUsd ?? null);
console.log(`TA: struktur=${ta.structure}, support=${ta.supports.length}`, ta.supports.slice(0, 3).map((s) => s.price.toPrecision(4)));

const plan = buildPlan(wif.priceUsd!, ta, currentStakeUsd());
console.log("Rencana:", plan.rungs.map((r) => `${r.label}:$${r.usdAmount}@${r.targetPrice?.toPrecision(4) ?? "market"}`).join(" | "));
console.log("Catatan:", plan.catatan);

const proposal = insertProposal({
  tokenId: row.id,
  score: 99,
  checklist: [],
  riskFlags: [],
  thesis: "TES SISTEM",
  plan,
  status: "APPROVED",
});

const pos = activateProposal(proposal);
if (!pos) throw new Error("Posisi gagal dibuka");
const afterBuy = getPosition(pos.id)!;
console.log(`Posisi #${pos.id}: qty=${afterBuy.tokens_qty.toFixed(2)}, avg=${afterBuy.avg_entry_price?.toPrecision(4)}, SL=${afterBuy.sl_price?.toPrecision(4)}`);
console.log("Order pending:", listPendingOrders(pos.id).map((o) => `${o.rung_label}@${o.target_price?.toPrecision(4)}`));
console.log("Saldo setelah beli:", getSummary());

// Satu putaran monitor (refresh harga + cek limit/SL/TP)
await monitorTick();

// Tutup: jual semua
manualSell(pos.id, 1);
const closed = getPosition(pos.id)!;
console.log(`Setelah jual semua: status=${closed.status}, PnL=$${closed.realized_pnl_usd.toFixed(2)}, alasan=${closed.close_reason}`);
console.log("Trades:", listTrades(pos.id).map((t) => `${t.side} $${t.usd.toFixed(2)} @${t.price.toPrecision(4)} fee$${t.fee_usd.toFixed(2)} (${t.reason})`));
console.log("Saldo akhir:", getSummary());
console.log("TES PAPER OK");
process.exit(0);
