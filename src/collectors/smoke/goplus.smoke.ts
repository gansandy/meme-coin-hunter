import { fetchSecurity } from "../goplus.js";

// CAKE (BSC) — token mapan sebagai kontrol positif
const cake = await fetchSecurity("bsc", "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82");
console.log("CAKE (BSC):", {
  honeypot: cake.isHoneypot,
  mintable: cake.isMintable,
  top10: cake.top10HolderPct?.toFixed(1),
  holder: cake.holderCount,
  dataLengkap: cake.dataLengkap,
});
// BONK (Solana)
const bonk = await fetchSecurity("solana", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
console.log("BONK (Solana):", {
  mintAuth: bonk.mintAuthority,
  freeze: bonk.freezeAuthority,
  holder: bonk.holderCount,
  dataLengkap: bonk.dataLengkap,
});
console.log("SMOKE GOPLUS OK");
