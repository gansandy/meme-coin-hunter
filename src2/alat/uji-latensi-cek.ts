import { loadConfig } from "../config.js";
import { fetchSecurityOpen, fetchTokenInfo } from "../collectors/gmgnOpen.js";
loadConfig();
(async () => {
  const ca = process.argv[2]!; const chain = (process.argv[3] ?? "bsc") as "bsc" | "robinhood";
  let t = Date.now(); await fetchSecurityOpen(chain, ca); console.log("keamanan GMGN:", Date.now() - t, "ms");
  t = Date.now(); await fetchTokenInfo(chain, ca, 0); console.log("info GMGN:", Date.now() - t, "ms");
  t = Date.now(); await fetch(`https://api.dexscreener.com/tokens/v1/${chain}/${ca}`); console.log("DexScreener:", Date.now() - t, "ms");
  process.exit(0);
})();
