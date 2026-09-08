// Uji honeypot praktis: minta quote JUAL (hanya quote, tidak mengirim order) untuk token posisi live tertentu.
//   cd /opt/memehunter && npx tsx src2/alat/uji-quote-jual.ts <liveId>
import { loadConfig } from "../config.js";
import { getLivePosition } from "../db/live.js";
import { quoteTrade, walletUntuk, alamatToken, ambil } from "../dagang/gmgnTrade.js";
import type { Chain } from "../collectors/types.js";
loadConfig();
(async () => {
  const lp = getLivePosition(Number(process.argv[2]));
  if (!lp) { console.log("posisi tidak ada"); process.exit(1); }
  const chain = lp.chain as Chain; const from = walletUntuk(chain)!;
  const native = chain === "solana" ? "So11111111111111111111111111111111111111112" : "0x0000000000000000000000000000000000000000";
  const tokenAmt = (await import("../db/database.js")).getDb().prepare("SELECT token_amount FROM live_trades WHERE live_position_id = ? AND side = 'BUY' AND status = 'SUKSES'").get(lp.id) as { token_amount: string } | undefined;
  const q = await quoteTrade(chain, from, alamatToken(chain, lp.token_address), native, tokenAmt?.token_amount ?? "0", 30);
  const tx = (q.data as { tx?: Record<string, unknown> })?.tx ?? {};
  console.log("quote ok:", q.ok, "| msg:", q.msg?.slice(0, 120), "| keluar ≈$", tx.amount_out_usd, "| masuk ≈$", tx.amount_in_usd, "| rute:", Array.isArray(tx.steps) ? (tx.steps as Array<{ tool?: string }>).map((s) => s.tool).join(">") : "-", "| harga:", tx.token_in_usd_price);
  process.exit(0);
})();
