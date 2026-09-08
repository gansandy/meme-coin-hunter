// Banding tiga sumber harga untuk token berposisi terbuka (hanya membaca): pool on-chain vs GMGN token_info vs DexScreener.
//   cd /opt/memehunter && npx tsx src2/alat/banding-sumber-harga.ts
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { hargaPoolOnChain } from "../dagang/penjagaHarga.js";
import { fetchTokenInfo } from "../collectors/gmgnOpen.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { Chain } from "../collectors/types.js";

loadConfig();
const db = getDb();
const rows = db
  .prepare("SELECT DISTINCT t.id, t.chain, t.symbol, t.address, t.pair_address, t.price_usd, t.last_updated_at FROM tokens t JOIN positions p ON p.token_id = t.id WHERE p.status = 'OPEN' AND t.chain IN ('robinhood','bsc') ORDER BY p.opened_at DESC LIMIT 8")
  .all() as Array<{ id: number; chain: string; symbol: string | null; address: string; pair_address: string | null; price_usd: number | null; last_updated_at: number | null }>;
const f = (x: number | null | undefined) => (x && x > 0 ? x.toPrecision(4) : "-");
const r = (x: number | null | undefined, dasar: number | null) => (x && dasar ? `${((x / dasar - 1) * 100).toFixed(0).padStart(4)}%` : "    -");
(async () => {
  console.log("chain     token      | pool on-chain (ms) | GMGN info (ms)  vs pool | DexScreener (ms) vs pool | DB (umur)");
  for (const t of rows) {
    let t0 = Date.now();
    let pool: number | null = null;
    try { pool = t.pair_address ? await hargaPoolOnChain(t.chain, t.pair_address, t.address) : null; } catch { /* - */ }
    const msPool = Date.now() - t0;
    t0 = Date.now();
    let gmgn: number | null = null;
    try { gmgn = (await fetchTokenInfo(t.chain as Chain, t.address, 0))?.price ?? null; } catch { /* - */ }
    const msG = Date.now() - t0;
    t0 = Date.now();
    let ds: number | null = null;
    try { ds = (await fetchPairsForTokens(t.chain as Chain, [t.address], 0))[0]?.priceUsd ?? null; } catch { /* - */ }
    const msD = Date.now() - t0;
    const umur = t.last_updated_at ? `${Math.round((Date.now() - t.last_updated_at) / 1000)} dtk` : "-";
    console.log(`${t.chain.padEnd(9)} $${String(t.symbol).padEnd(9)} | ${f(pool).padEnd(10)} (${String(msPool).padStart(4)}) | ${f(gmgn).padEnd(10)} (${String(msG).padStart(4)}) ${r(gmgn, pool)} | ${f(ds).padEnd(10)} (${String(msD).padStart(4)}) ${r(ds, pool)} | ${f(t.price_usd)} (${umur})`);
    await new Promise((res) => setTimeout(res, 400));
  }
  process.exit(0);
})();
