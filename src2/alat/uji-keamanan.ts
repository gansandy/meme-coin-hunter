// Cek ulang keamanan token SEKARANG lewat GMGN (bukan snapshot saat masuk).  npx tsx src2/alat/uji-keamanan.ts <chain> <address>
import { loadConfig } from "../config.js";
import { fetchSecurityOpen, fetchTokenInfo } from "../collectors/gmgnOpen.js";
import type { Chain } from "../collectors/types.js";
loadConfig();
(async () => {
  const [chain, addr] = [process.argv[2] as Chain, process.argv[3]!];
  const s = await fetchSecurityOpen(chain, addr);
  console.log("keamanan kini:", JSON.stringify(s));
  const i = await fetchTokenInfo(chain, addr, 0);
  console.log("info kini:", JSON.stringify(i).slice(0, 600));
  process.exit(0);
})();
