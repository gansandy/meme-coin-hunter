// Backtest cepat: alert copyfomo Solana dari trader inti yang lolos syarat F4 (3 hari) → exit F4 pada candle 1 mnt GMGN.
//   cd /opt/memehunter && node src2/alat/riset-f4-solana.cjs [hari=3]
const crypto = require("crypto"); const D = require("better-sqlite3");
const db = new D("/opt/memehunter/data/hunter.db", { readonly: true });
const key = require("/opt/memehunter/config/config.json").sumberData.gmgnApiKey;
const hari = Number(process.argv[2] || 3); const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
async function kline(addr, dari, sampai) {
  const u = `https://openapi.gmgn.ai/v1/market/token_kline?chain=sol&address=${addr}&resolution=1m&from=${dari}&to=${sampai}&timestamp=${Math.floor(Date.now() / 1000)}&client_id=${crypto.randomUUID()}`;
  try { const j = await (await fetch(u, { headers: { "X-APIKEY": key } })).json(); const l = Array.isArray(j.data) ? j.data : (j.data && j.data.list) || []; return l.map((c) => ({ t: Number(c.time), h: Number(c.high), c: Number(c.close) })).filter((c) => c.c > 0).sort((a, b) => a.t - b.t); } catch { return []; }
}
function sim(entry, cs, a) { let qty = 1, kas = 0, i = 0, puncak = entry, tr = false, sl = a.sl == null ? null : entry * (1 - a.sl / 100), last = entry;
  for (const c of cs) { last = c.c; if (sl !== null && !tr && c.c <= sl) { kas += qty * Math.min(sl, c.c); return kas / entry - 1; }
    while (i < a.tp.length && c.c >= entry * (1 + a.tp[i].naik / 100)) { kas += qty * a.tp[i].porsi * entry * (1 + a.tp[i].naik / 100) * 0.98; qty *= 1 - a.tp[i].porsi; i++; if (i === 1 && sl !== null) sl = Math.max(sl, entry * 1.12); if (a.trailing && i >= a.trailingSetelahTp) tr = true; }
    if (c.c > puncak) puncak = c.c; if (tr && qty > 1e-12) { const t = Math.max(puncak * (1 - a.trailing / 100), entry * 1.12); if (c.c <= t) { kas += qty * Math.min(t, c.c) * 0.98; return kas / entry - 1; } } if (qty <= 1e-12) return kas / entry - 1; }
  return (kas + qty * last) / entry - 1; }
(async () => {
  const inti = new Set(JSON.parse(db.prepare("select value from kv where key='trader_inti'").get().value));
  const al = db.prepare("select pada,handle,symbol,ca,harga,size_usd,mcap_usd,umur_menit,kelipatan,perilaku_json from kol_alert where chain='solana' and arah='beli' and pada>? and pada<? order by pada").all(Date.now() - hari * 86400e3, Date.now() - 4 * 3600e3)
    .filter((a) => a.size_usd >= 500 && (a.mcap_usd || 1e12) <= 3e6 && (a.umur_menit || 1e9) <= 2880 && inti.has(a.handle.toLowerCase()) && (a.kelipatan || 1) < 2.5 && !(JSON.parse(a.perilaku_json || "{}").distribusi));
  const seen = new Set(); const ev = al.filter((a) => { if (seen.has(a.ca)) return false; seen.add(a.ca); return true; }); // satu per token (alert pertama), seperti kunci uji_F4S_<token>
  const A = { F4: { tp: [{ naik: 43, porsi: 0.4 }, { naik: 130, porsi: 0.5 }], sl: 35, trailing: 35, trailingSetelahTp: 2 }, "jual semua +50% SL35": { tp: [{ naik: 50, porsi: 1 }], sl: 35 }, "F4 tanpa SL": { tp: [{ naik: 43, porsi: 0.4 }, { naik: 130, porsi: 0.5 }], sl: null, trailing: 35, trailingSetelahTp: 2 } };
  const tot = {}; const rows = [];
  for (const a of ev) { const cs = []; for (let f = a.pada - 5 * 60000; f < a.pada + 240 * 60000; f += 240 * 60000) { cs.push(...await kline(a.ca, f, Math.min(f + 240 * 60000, a.pada + 240 * 60000))); await tidur(350); }
    const i0 = cs.findIndex((c) => c.t + 60000 > a.pada); if (i0 < 0 || cs[i0].t > a.pada + 5 * 60000) { rows.push(`  ${a.symbol} ${a.handle}: tanpa candle GMGN`); continue; }
    const p0 = cs[i0].c; const maju = cs.slice(i0 + 1).filter((c) => c.t <= a.pada + 240 * 60000); if (maju.length < 3) continue;
    const maks = Math.max(...maju.map((c) => c.h)) / p0; const r = {}; for (const k in A) { r[k] = sim(p0 * 1.02, maju, A[k]); tot[k] = (tot[k] || 0) + r[k]; }
    rows.push(`  ${new Date(a.pada + 7 * 3600e3).toISOString().slice(5, 16)} ${String(a.symbol).padEnd(10)} ${a.handle.padEnd(15)} $${Math.round(a.size_usd)} MC ${Math.round(a.mcap_usd / 1000)}k | maks ${maks.toFixed(2)}x | F4 ${(r.F4 * 100).toFixed(0)}% | +50% ${(r["jual semua +50% SL35"] * 100).toFixed(0)}% | tanpaSL ${(r["F4 tanpa SL"] * 100).toFixed(0)}%`); }
  const n = rows.filter((r) => r.includes("| F4")).length; console.log(`event ${ev.length} (alert pertama per token), dinilai ${n}`); for (const r of rows) console.log(r);
  for (const k in tot) console.log(`${k.padEnd(22)} rata ${(tot[k] / n * 100).toFixed(1)}% per posisi | total $${(tot[k] * 21.43).toFixed(0)} pada $21.43/posisi`);
})();
