// Uji harga pool on-chain vs harga DB/DexScreener untuk token yang punya posisi terbuka (hanya membaca).
//   cd /opt/memehunter && npx tsx src2/alat/uji-harga-pool.ts
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { hargaPoolOnChain } from "../dagang/penjagaHarga.js";

loadConfig();
const db = getDb();
const rows = db
  .prepare("SELECT DISTINCT t.id, t.chain, t.symbol, t.address, t.pair_address, t.price_usd FROM tokens t JOIN positions p ON p.token_id = t.id WHERE p.status = 'OPEN' AND t.chain IN ('robinhood','bsc') LIMIT 12")
  .all() as Array<{ id: number; chain: string; symbol: string | null; address: string; pair_address: string | null; price_usd: number | null }>;
(async () => {
  for (const r of rows) {
    const mulai = Date.now();
    let h: number | null = null;
    let err = "";
    try { h = r.pair_address ? await hargaPoolOnChain(r.chain, r.pair_address, r.address) : null; } catch (e) { err = String(e).slice(0, 60); }
    const rasio = h && r.price_usd ? (h / r.price_usd).toFixed(3) : "-";
    console.log(`${r.chain.padEnd(9)} $${String(r.symbol).padEnd(10)} pair ${String(r.pair_address).slice(0, 14)} (${String(r.pair_address).length} chr) | DB ${r.price_usd?.toPrecision(4)} | chain ${h ? h.toPrecision(4) : "tidak didukung/gagal " + err} | rasio ${rasio} | ${Date.now() - mulai} ms`);
  }
  process.exit(0);
})();
