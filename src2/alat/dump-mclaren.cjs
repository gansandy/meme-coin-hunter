// Dump READONLY untuk alat uji varian M (McLaren) dari DB server: token yang PERNAH punya mcap ≥ mcapMin × rasioAth
// (default 200k × 4 = 800k) dan ≥ 20 snapshot → deret candle 4 jam (agregasi sama persis dengan
// belajar/mclaren.ts agregasi4h) + baris tokens kini. Tanpa RPC/HTTP, tanpa menulis apa pun.
//   ssh root@server "cd /opt/memehunter && node dump-mclaren.cjs [mcapMinAth=800000] [chains=robinhood,bsc,solana]" > mclaren-dump.json
//   npx tsx src2/alat/uji-mclaren.ts --json mclaren-dump.json
const D = require("better-sqlite3");
const path = require("path");
const dbPath = process.env.HUNTER_DB || path.join(process.cwd(), "data", "hunter.db");
const db = new D(dbPath, { readonly: true });
const mcapMinAth = Number(process.argv[2] || 800000);
const chains = String(process.argv[3] || "robinhood,bsc,solana").split(",");
const CANDLE_MS = 4 * 3600e3;
const MCAP_GLITCH = 1e9;

function agregasi4h(snaps) {
  const out = [];
  let c = null;
  for (const s of snaps) {
    if (s.harga === null || !(s.harga > 0)) continue;
    const bucket = Math.floor(s.ts / CANDLE_MS) * CANDLE_MS;
    const mcap = s.mcap !== null && s.mcap > 0 && s.mcap < MCAP_GLITCH ? s.mcap : null;
    if (!c || c.ts !== bucket) {
      if (c) out.push(c);
      c = { ts: bucket, open: s.harga, high: s.harga, low: s.harga, close: s.harga, mcapMaks: mcap, mcapAkhir: mcap, liqAkhir: s.liq, holderAkhir: s.holder, holderMaks: s.holder, vol1hAkhir: s.vol1h, n: 1 };
      continue;
    }
    c.high = Math.max(c.high, s.harga);
    c.low = Math.min(c.low, s.harga);
    c.close = s.harga;
    if (mcap !== null) { c.mcapMaks = c.mcapMaks === null ? mcap : Math.max(c.mcapMaks, mcap); c.mcapAkhir = mcap; }
    if (s.liq !== null) c.liqAkhir = s.liq;
    if (s.holder !== null) { c.holderAkhir = s.holder; c.holderMaks = c.holderMaks === null ? s.holder : Math.max(c.holderMaks, s.holder); }
    if (s.vol1h !== null) c.vol1hAkhir = s.vol1h;
    c.n++;
  }
  if (c) out.push(c);
  return out;
}

const tanda = chains.map(() => "?").join(",");
const tokens = db.prepare(
  `SELECT t.id, t.chain, t.symbol, t.address, t.pair_created_at, t.first_seen_at, t.price_usd, t.mcap_usd, t.liquidity_usd, t.holder_count, t.vol1h_usd, t.last_updated_at, t.gmgn_json
   FROM tokens t WHERE t.chain IN (${tanda}) AND t.id IN (
     SELECT token_id FROM token_snapshots GROUP BY token_id HAVING COUNT(*) >= 20 AND MAX(CASE WHEN mcap_usd < ${MCAP_GLITCH} THEN mcap_usd ELSE 0 END) >= ?
   )`,
).all(...chains, mcapMinAth);
const qSnap = db.prepare("SELECT ts, price_usd, mcap_usd, liquidity_usd, holder_count, vol1h_usd FROM token_snapshots WHERE token_id = ? ORDER BY ts");
const out = { dibuat: Date.now(), dbPath, mcapMinAth, chains, tokens: [] };
for (const t of tokens) {
  const snaps = qSnap.all(t.id).map((r) => ({ ts: r.ts, harga: r.price_usd, mcap: r.mcap_usd, liq: r.liquidity_usd, holder: r.holder_count, vol1h: r.vol1h_usd }));
  const candles = agregasi4h(snaps);
  if (candles.length < 3) continue;
  let athGmgn = null;
  try { const g = JSON.parse(t.gmgn_json || "null"); const v = Number((g && (g.historyHighestMcap ?? g.history_highest_market_cap)) ?? NaN); if (Number.isFinite(v) && v > 0 && v < MCAP_GLITCH) athGmgn = v; } catch { /* abaikan */ }
  out.tokens.push({
    id: t.id, chain: t.chain, symbol: t.symbol, address: t.address, lahir: t.pair_created_at ?? t.first_seen_at, athGmgn,
    kini: { harga: t.price_usd, mcap: t.mcap_usd, liq: t.liquidity_usd, holder: t.holder_count, vol1h: t.vol1h_usd, diperbarui: t.last_updated_at },
    candles: candles.map((c) => [c.ts, c.open, c.high, c.low, c.close, c.mcapMaks, c.mcapAkhir, c.liqAkhir, c.holderAkhir, c.holderMaks, c.vol1hAkhir, c.n]),
  });
}
process.stdout.write(JSON.stringify(out));
