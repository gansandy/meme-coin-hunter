import { loadConfig } from "../config.js";
import { fetchTopTradersMentah } from "../collectors/gmgnOpen.js";
import { laporanCekToken } from "../belajar/cekToken.js";
loadConfig();
(async () => {
  const ca = process.argv[2]!; const chain = (process.argv[3] ?? "robinhood") as "robinhood" | "bsc" | "solana" | "base";
  const top = await fetchTopTradersMentah(chain, ca, 3);
  console.log("KUNCI top trader:", Object.keys(top[0] ?? {}).join(", "));
  console.log("CONTOH:", JSON.stringify(top[0] ?? {}).slice(0, 900));
  console.log(await laporanCekToken(ca, chain));
  process.exit(0);
})();
