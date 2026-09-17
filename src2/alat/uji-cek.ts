import { loadConfig } from "../config.js";
import { fetchTopTradersMentah } from "../collectors/gmgnOpen.js";
import { laporanCekToken } from "../belajar/cekToken.js";
loadConfig();
(async () => {
  const ca = process.argv[2];
  if (!ca) { console.log("Pakai: npx tsx src2/alat/uji-cek.ts <alamat kontrak> [robinhood|bsc|base|solana]"); process.exit(1); }
  const chain = (process.argv[3] ?? "robinhood") as "robinhood" | "bsc" | "solana" | "base";
  const top = await fetchTopTradersMentah(chain, ca, 3);
  console.log("KUNCI top trader:", Object.keys(top[0] ?? {}).join(", "));
  console.log("CONTOH:", JSON.stringify(top[0] ?? {}).slice(0, 900));
  console.log(await laporanCekToken(ca, chain));
  process.exit(0);
})();
