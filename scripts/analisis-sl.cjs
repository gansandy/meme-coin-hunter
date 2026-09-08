// Analisis kontrafaktual: posisi yang kena stop-loss — kalau TIDAK di-SL, apakah jadi profit?
// Jalankan di server: node scripts/analisis-sl.cjs   (butuh config gmgnApiKey untuk kline)
const path = require("path");
const Database = require(path.join(__dirname, "..", "node_modules", "better-sqlite3"));
const db = new Database(path.join(__dirname, "..", "data", "hunter.db"), { readonly: true });
const cfg = JSON.parse(require("fs").readFileSync(path.join(__dirname, "..", "config", "config.json"), "utf8"));
const KEY = cfg.sumberData.gmgnApiKey;
const CHAIN = { solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function kline(chain, address, fromMs, toMs, res) {
  const q = new URLSearchParams({ chain: CHAIN[chain] ?? chain, address, resolution: res, from: String(fromMs), to: String(toMs), timestamp: String(Math.floor(Date.now() / 1000)), client_id: require("crypto").randomUUID() });
  const r = await fetch("https://openapi.gmgn.ai/v1/market/token_kline?" + q, { headers: { "X-APIKEY": KEY } });
  const j = await r.json().catch(() => ({}));
  const list = (j.data && j.data.list) || [];
  return list.map((c) => ({ ts: Number(c.time), high: Number(c.high), low: Number(c.low), close: Number(c.close) })).filter((c) => c.close > 0).sort((a, b) => a.ts - b.ts);
}

(async () => {
  const sejak = Number(db.prepare("SELECT value FROM kv WHERE key='riwayat_sejak'").get().value);
  const rows = db.prepare(`SELECT ps.id, ps.realized_pnl_usd pnl, ps.invested_usd inv, ps.avg_entry_price entry, ps.opened_at, ps.closed_at, ps.close_reason,
      t.symbol, t.chain, t.address, t.price_usd kini,
      (SELECT value FROM kv WHERE key='varian_posisi_'||ps.id) varian
    FROM positions ps JOIN tokens t ON t.id = ps.token_id
    WHERE ps.opened_at >= ? AND ps.status != 'OPEN' AND ps.close_reason = 'Stop-loss' AND ps.avg_entry_price > 0 ORDER BY ps.id`).all(sejak);
  console.log(`Posisi kena SL sejak reset: ${rows.length}`);
  const cache = new Map();
  const hasil = [];
  for (const r of rows) {
    const kunci = r.chain + ":" + r.address;
    if (!cache.has(kunci)) {
      await sleep(3000);
      const c = await kline(r.chain, r.address, r.opened_at - 60000, Date.now(), "5m");
      cache.set(kunci, c);
    }
    const c = cache.get(kunci);
    const setelah = c.filter((x) => x.ts >= r.closed_at);
    const dalam = (mnt) => setelah.filter((x) => x.ts <= r.closed_at + mnt * 60000);
    const maks = (arr) => (arr.length ? Math.max(...arr.map((x) => x.high)) : null);
    const min = (arr) => (arr.length ? Math.min(...arr.map((x) => x.low)) : null);
    const g = (p) => (p == null ? null : (p / r.entry - 1) * 100);
    const m60 = g(maks(dalam(60))), m180 = g(maks(dalam(180))), mAll = g(maks(setelah)), low = g(min(setelah)), kini = g(r.kini);
    const balik = mAll != null && mAll >= 0, tp30 = mAll != null && mAll >= 30, tp100 = mAll != null && mAll >= 100;
    // kapan +30% pertama tercapai setelah SL
    const tp30pada = setelah.find((x) => x.high >= r.entry * 1.3);
    const menitKe30 = tp30pada ? Math.round((tp30pada.ts - r.closed_at) / 60000) : null;
    hasil.push({ r, m60, m180, mAll, low, kini, balik, tp30, tp100, menitKe30, nCandle: setelah.length });
  }
  const f = (v) => (v == null ? "   ?" : (v >= 0 ? "+" : "") + v.toFixed(0) + "%");
  console.log("\nposisi  token      var  SL pada   | maks +60m  maks +180m  maks s/d kini  terendah  kini   | kembali≥entry  ≥+30% (menit ke)  ≥+100%");
  for (const h of hasil) {
    const r = h.r;
    console.log(`#${String(r.id).padEnd(4)} ${String(r.symbol).padEnd(10)} ${String(r.varian || "-").padEnd(3)} ${new Date(r.closed_at).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta" })} | ${f(h.m60).padStart(6)}  ${f(h.m180).padStart(8)}  ${f(h.mAll).padStart(11)}  ${f(h.low).padStart(8)}  ${f(h.kini).padStart(6)} | ${h.balik ? "YA " : "tidak"}          ${h.tp30 ? "YA (" + h.menitKe30 + ")" : "tidak"}          ${h.tp100 ? "YA" : "tidak"}   ${h.nCandle === 0 ? "(tanpa candle setelah SL)" : ""}`);
  }
  const n = hasil.filter((h) => h.nCandle > 0);
  const unik = new Map(); for (const h of n) unik.set(h.r.chain + h.r.address, h);
  const u = [...unik.values()];
  console.log(`\nToken unik dengan data setelah SL: ${u.length}`);
  console.log(`  sempat kembali ke harga masuk: ${u.filter((h) => h.balik).length}`);
  console.log(`  sempat +30% (TP varian B):     ${u.filter((h) => h.tp30).length}`);
  console.log(`  sempat +100% (TP varian A):    ${u.filter((h) => h.tp100).length}`);
  console.log(`  harga KINI di atas harga masuk: ${u.filter((h) => h.kini != null && h.kini >= 0).length}`);
  const lows = u.map((h) => h.low).filter((v) => v != null).sort((a, b) => a - b);
  if (lows.length) console.log(`  titik terendah setelah SL: median ${lows[Math.floor(lows.length / 2)].toFixed(0)}%, terburuk ${lows[0].toFixed(0)}%`);
  // Simulasi: tanpa SL, exit = TP +30% jual semua bila tercapai, kalau tidak → harga kini
  let pnlTanpaSl = 0, pnlNyata = 0;
  for (const h of n) { const r = h.r; pnlNyata += r.pnl; const ret = h.tp30 ? 0.30 : (h.kini ?? -1) / 100; pnlTanpaSl += r.inv * ret * 0.92; }
  console.log(`\nSimulasi kasar (posisi dengan data): PnL nyata dengan SL ${pnlNyata.toFixed(2)} | tanpa SL, TP +30% atau pegang sampai kini (biaya 8%): ${pnlTanpaSl.toFixed(2)}`);
})();
