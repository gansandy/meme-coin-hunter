// Riset on-chain (tanpa GMGN): jalur harga 60 menit sesudah beli PERTAMA trader terpantau di tiap token Robinhood
// (pool Uniswap V4), dari event Swap PoolManager. Menutup celah candle GMGN yang baru muncul 20–120 mnt setelah
// pool lahir. Simulasi TP cepat × SL pada close per menit. Hanya membaca (RPC + DB).
//   cd /opt/memehunter && node src2/alat/riset-awal-onchain.cjs [menitHorizon=60]
const fs = require("fs");
const D = require("better-sqlite3");
const db = new D("/opt/memehunter/data/hunter.db", { readonly: true });
const cfg = require("/opt/memehunter/config/config.json");
const U = cfg.fomoWallet.rpc.robinhood[0];
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const SW = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
const menitHorizon = Number(process.argv[2] || 60);
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
async function rpc(m, p) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(U, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }) });
      const j = await r.json();
      if (j.error) { if (/exceeded|range|limit/i.test(j.error.message || "")) throw new Error("RANGE:" + j.error.message); throw new Error(j.error.message); }
      return j.result;
    } catch (e) { if (String(e.message).startsWith("RANGE:")) throw e; await tidur(800 * (i + 1)); }
  }
  throw new Error("rpc gagal " + m);
}
async function logsRentang(poolId, dari, sampai) {
  const out = [];
  let ukuran = 5000;
  for (let a = dari; a <= sampai; ) {
    const b = Math.min(sampai, a + ukuran - 1);
    try {
      const l = await rpc("eth_getLogs", [{ address: PM, fromBlock: "0x" + a.toString(16), toBlock: "0x" + b.toString(16), topics: [SW, poolId] }]);
      out.push(...l); a = b + 1; await tidur(60);
    } catch (e) { if (String(e.message).startsWith("RANGE:") && ukuran > 500) { ukuran = Math.floor(ukuran / 2); continue; } throw e; }
  }
  return out;
}
const sgn = (h) => { let v = BigInt("0x" + h); if (v >= (1n << 255n)) v -= 1n << 256n; return v; };
const DEC = new Map();
async function desimal(addr) {
  if (addr === "0x0000000000000000000000000000000000000000") return 18;
  if (DEC.has(addr)) return DEC.get(addr);
  let d = 18;
  try { d = parseInt(await rpc("eth_call", [{ to: addr, data: "0x313ce567" }, "latest"]), 16); if (!(d >= 0 && d <= 30)) d = 18; } catch { /* 18 */ }
  DEC.set(addr, d); return d;
}
async function infoPair(poolId) {
  try {
    const j = await (await fetch("https://api.dexscreener.com/latest/dex/pairs/robinhood/" + poolId)).json();
    const p = j.pair || (j.pairs && j.pairs[0]);
    if (!p) return null;
    return { base: p.baseToken.address.toLowerCase(), quote: p.quoteToken.address.toLowerCase(), quoteSym: p.quoteToken.symbol };
  } catch { return null; }
}
function simulasi(entry, closes, tpPct, slPct, padaTinggi) {
  const target = entry * (1 + tpPct / 100);
  const sl = slPct === null ? null : entry * (1 - slPct / 100);
  let terakhir = entry;
  for (const c of closes) {
    terakhir = c.c;
    if (sl !== null && c.c <= sl) return { pnl: Math.min(sl, c.c) / entry - 1, kena: false };
    if ((padaTinggi ? c.h : c.c) >= target) return { pnl: (target * 0.98) / entry - 1, kena: true };
  }
  return { pnl: terakhir / entry - 1, kena: false };
}

(async () => {
  const latestHex = await rpc("eth_blockNumber", []); const latest = parseInt(latestHex, 16);
  const bl = await rpc("eth_getBlockByNumber", [latestHex, false]); const latestTs = parseInt(bl.timestamp, 16) * 1000;
  const rows = db.prepare(`SELECT f.ts, f.block, f.tx_hash, f.handle, f.usd, lower(f.token_address) token, t.symbol, t.pair_address pair
      FROM fomo_wallet_tx f LEFT JOIN tokens t ON t.chain = f.chain AND lower(t.address) = lower(f.token_address)
      WHERE f.chain = 'robinhood' AND f.verifikasi = 'beli' AND f.usd > 0 AND f.ts < ? ORDER BY f.ts`).all(Date.now() - (menitHorizon + 10) * 60000);
  const perTok = new Map();
  for (const r of rows) { if (!perTok.has(r.token)) perTok.set(r.token, []); perTok.get(r.token).push(r); }
  // token "awal" = tidak ada candle GMGN ≤ 5 mnt setelah beli pertama (dari cache riset-tp-grid)
  const awal = new Set();
  for (const [tok, list] of perTok) {
    try { const c = JSON.parse(fs.readFileSync("data/cache-candle/robinhood-" + tok + ".json", "utf8")).candles; const idx = c.findIndex((x) => x.t + 60000 > list[0].ts); if (idx < 0 || c[idx].t > list[0].ts + 5 * 60000) awal.add(tok); } catch { awal.add(tok); }
  }
  const events = []; let nonV4 = 0, tanpaPair = 0, tanpaSwap = 0, diproses = 0;
  const total = [...perTok.values()].filter((l) => l[0].pair && l[0].pair.length === 66).length;
  console.log(`token ${perTok.size}, V4 ${total}, awal (tanpa candle GMGN saat beli) ${awal.size}, horizon ${menitHorizon} mnt`);
  for (const [tok, list] of perTok) {
    const first = list[0];
    if (!first.pair || first.pair.length !== 66) { nonV4++; continue; }
    diproses++; if (diproses % 40 === 0) console.log(`  … ${diproses}/${total}`);
    const pi = await infoPair(first.pair); await tidur(250);
    if (!pi) { tanpaPair++; continue; }
    const tokIs0 = BigInt(tok) < BigInt(pi.quote);
    const dT = await desimal(tok), dQ = await desimal(pi.quote);
    const b0 = Number(first.block); if (!(b0 > 0)) { tanpaSwap++; continue; }
    const spb = (latestTs - first.ts) / (latest - b0); // ms per blok (anchor: beli & blok terbaru)
    const b1 = b0 + Math.ceil((menitHorizon * 60000) / spb);
    let logs;
    try { logs = await logsRentang(first.pair, b0, b1); } catch (e) { console.log("  getLogs gagal", first.symbol, e.message.slice(0, 80)); continue; }
    const swaps = logs.map((l) => { const d = l.data.slice(2); const sq = BigInt("0x" + d.slice(128, 192)); const p = Number(sq) / 2 ** 96; const pr = p * p; const qPerT = (tokIs0 ? pr : 1 / pr) * 10 ** (dT - dQ); return { blk: parseInt(l.blockNumber, 16), tx: l.transactionHash.toLowerCase(), harga: qPerT }; }).filter((s) => s.harga > 0 && Number.isFinite(s.harga)).sort((a, b) => a.blk - b.blk);
    if (swaps.length < 3) { tanpaSwap++; continue; }
    let i0 = swaps.findIndex((s) => s.tx === (first.tx_hash || "").toLowerCase());
    if (i0 < 0) i0 = swaps.findIndex((s) => s.blk >= b0);
    if (i0 < 0) { tanpaSwap++; continue; }
    const p0 = swaps[i0].harga;
    const maju = swaps.slice(i0 + 1);
    if (maju.length < 2 || (maju[0].blk - b0) * spb > 5 * 60000) { tanpaSwap++; continue; }
    // close per menit (harga swap terakhir tiap menit) + tinggi per menit
    const perMenit = new Map();
    for (const s of maju) { const m = Math.floor(((s.blk - b0) * spb) / 60000); const x = perMenit.get(m) || { c: s.harga, h: s.harga }; x.c = s.harga; x.h = Math.max(x.h, s.harga); perMenit.set(m, x); }
    const closes = [...perMenit.keys()].sort((a, b) => a - b).map((m) => perMenit.get(m));
    const maks = Math.max(...maju.map((s) => s.harga)) / p0;
    const usd = list.filter((b) => b.handle === first.handle && b.ts - first.ts <= 2 * 60000).reduce((s, b) => s + b.usd, 0);
    events.push({ token: tok, symbol: first.symbol, handle: first.handle, usd, kelas: usd < 500 ? "kecil" : "besar", awal: awal.has(tok), quote: pi.quoteSym, nSwap: maju.length, maks, akhir: maju[maju.length - 1].harga / p0, mnt2x: (() => { const s = maju.find((x) => x.harga >= 2 * p0); return s ? Math.round(((s.blk - b0) * spb) / 60000) : null; })(), closes, p0 });
  }
  fs.writeFileSync("data/riset-awal-onchain.json", JSON.stringify({ dibuat: Date.now(), menitHorizon, events: events.map(({ closes, ...e }) => e) }));
  console.log(`event ${events.length} | bukan V4 ${nonV4} | pair tak dikenal DexScreener ${tanpaPair} | tanpa swap/perdagangan ${tanpaSwap}`);
  const TP = [20, 30, 40, 50, 75, 100], SL = [30, 50, null];
  const rata = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
  const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const pct = (xs) => (xs.length ? Math.round((100 * xs.filter(Boolean).length) / xs.length) + "%" : "-");
  const subsets = [
    ["SEMUA (beli pertama trader per token)", events],
    ["KECIL < $500", events.filter((e) => e.kelas === "kecil")],
    ["BESAR ≥ $500", events.filter((e) => e.kelas === "besar")],
    ["AWAL (GMGN belum punya candle saat beli)", events.filter((e) => e.awal)],
    ["AWAL & KECIL", events.filter((e) => e.awal && e.kelas === "kecil")],
    ["AWAL & KECIL tanpa NotARandomUser", events.filter((e) => e.awal && e.kelas === "kecil" && e.handle !== "NotARandomUser")],
    ["SUDAH TERINDEKS GMGN saat beli", events.filter((e) => !e.awal)],
  ];
  for (const [nama, es] of subsets) {
    if (!es.length) continue;
    console.log(`\n=== ${nama}: n=${es.length} | sempat ≥1.5x ${pct(es.map((e) => e.maks >= 1.5))} ≥2x ${pct(es.map((e) => e.maks >= 2))} ≥3x ${pct(es.map((e) => e.maks >= 3))} ≥5x ${pct(es.map((e) => e.maks >= 5))} | maks med ${med(es.map((e) => e.maks)).toFixed(2)}x | akhir ${menitHorizon} mnt med ${med(es.map((e) => e.akhir)).toFixed(2)}x | swap med ${med(es.map((e) => e.nSwap))}`);
    console.log("PnL/$1 (TP pada CLOSE menit) [menang%] {kena TP%} / TP pada swap mana pun");
    console.log("TP\\SL     " + SL.map((sl) => (sl === null ? "tanpa SL" : "SL" + sl).padStart(32)).join(""));
    for (const tp of TP) {
      let baris = ("+" + tp + "%").padEnd(10);
      for (const sl of SL) {
        const r = es.map((e) => simulasi(e.p0 * 1.03, e.closes, tp, sl, false));
        const rh = es.map((e) => simulasi(e.p0 * 1.03, e.closes, tp, sl, true));
        baris += `${rata(r.map((x) => x.pnl)).toFixed(3)} [${pct(r.map((x) => x.pnl > 0))}] {${pct(r.map((x) => x.kena))}} / ${rata(rh.map((x) => x.pnl)).toFixed(3)}`.padStart(32);
      }
      console.log(baris);
    }
  }
  console.log("\nwaktu ke 2x (median mnt, yang mencapai):", med(events.filter((e) => e.mnt2x !== null).map((e) => e.mnt2x)));
  process.exit(0);
})().catch((e) => { console.log("ERR", e.message); process.exit(1); });
