import { fetchNewPools, fetchTrendingPools, fetchOhlcv } from "../geckoterminal.js";

const trending = await fetchTrendingPools("solana");
console.log(`Trending Solana: ${trending.length} pool`);
const first = trending[0];
if (first?.pairAddress) {
  console.log(`  contoh: ${first.symbol} @ ${first.priceUsd}`);
  const candles = await fetchOhlcv("solana", first.pairAddress, "minute", 15, 50);
  console.log(`  candle 15m: ${candles.length} bar, close terakhir: ${candles[candles.length - 1]?.close}`);
}
const newBsc = await fetchNewPools("bsc");
console.log(`Pool baru BNB: ${newBsc.length}`);
console.log("SMOKE GECKOTERMINAL OK");
