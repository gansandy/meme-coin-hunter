// Uji saringan anti-scammer terhadap wallet nyata.
// Pakai: npx tsx src/tools/ujiSaringWallet.ts <chain> <alamat> [alamat2 ...]
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { fetchWalletStats } from "../collectors/gmgnOpen.js";
import { saringWallet, klasifikasiGaya } from "../engine/walletScout.js";
import type { Chain } from "../collectors/types.js";

loadConfig();
getDb();

const chain = (process.argv[2] ?? "solana") as Chain;
const wallets = process.argv.slice(3);
if (wallets.length === 0) {
  console.log("Pakai: tsx src/tools/ujiSaringWallet.ts <chain> <alamat> [alamat2 ...]");
  process.exit(1);
}

for (const w of wallets) {
  const stats = await fetchWalletStats(chain, w);
  console.log(`\n=== ${w.slice(0, 10)}… ===`);
  if (!stats) {
    console.log("  data GMGN tidak tersedia");
    continue;
  }
  console.log(
    `  beli=${stats.buys30d ?? "-"} jual=${stats.sells30d ?? "-"} modal=$${Math.round(stats.boughtCostUsd ?? 0).toLocaleString("en")}` +
      ` profitCair=$${Math.round(stats.realizedProfitUsd ?? 0).toLocaleString("en")} tx/hari=${(stats.txPerHari ?? 0).toFixed(1)}`,
  );
  const hasil = saringWallet(stats, null);
  console.log(`  [riwayat saja] ${hasil.lolos ? "✅ LOLOS" : "❌ DITOLAK"} — ${hasil.alasan}`);
  if (hasil.lolos) console.log(`  gaya: ${klasifikasiGaya(stats)}`);

  // Simulasi perilaku di token yang sedang dipompa: 1 beli, 0 jual, masih hold semua
  const sepertiPemompa = {
    address: w, usdValue: null, profit: 329500, realizedProfit: 0,
    buyTx: 1, sellTx: 0, tag: null, masihHold: true, transferIn: 0, didebu: false,
  };
  const hasil2 = saringWallet(stats, sepertiPemompa);
  console.log(`  [+ perilaku di token: 1 beli, 0 jual] ${hasil2.lolos ? "✅ LOLOS" : "❌ DITOLAK"} — ${hasil2.alasan}`);
  await new Promise((r) => setTimeout(r, 3000));
}
process.exit(0);
