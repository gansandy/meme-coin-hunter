import { fetchBoostedTokens, searchPairs } from "../dexscreener.js";

const boosted = await fetchBoostedTokens(["solana", "bsc", "base"]);
console.log(`Boosted: ${boosted.length} token`);
for (const t of boosted.slice(0, 5)) {
  console.log(`  ${t.chain} ${t.symbol} mcap=$${Math.round(t.mcapUsd ?? 0)} liq=$${Math.round(t.liquidityUsd ?? 0)}`);
}
const pepe = await searchPairs("PEPE");
console.log(`Search PEPE: ${pepe.length} pair, contoh harga: ${pepe[0]?.priceUsd}`);
console.log("SMOKE DEXSCREENER OK");
