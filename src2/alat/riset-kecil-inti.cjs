// Riset: beli KECIL (< $250) trader inti F4 (kv trader_inti) yang TIDAK pernah dipakai F4 — bila diikuti, exit apa
// yang terbaik? Harga ON-CHAIN dari swap pool (V4/V3/V2 Robinhood), horizon 240 mnt, entry = harga pool sesaat
// setelah tx trader ×1,03. Pembanding: beli trader inti ≥ $500 (ukuran F4) dengan metode yang sama. Hanya membaca.
//   cd /opt/memehunter && node src2/alat/riset-kecil-inti.cjs [horizonMenit=240]
const fs = require("fs");
const D = require("better-sqlite3");
const db = new D("/opt/memehunter/data/hunter.db", { readonly: true });
const cfg = require("/opt/memehunter/config/config.json");
const U = cfg.fomoWallet.rpc.robinhood[0];
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const SW4 = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
const SW3 = "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
const SW2 = "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822";
const HORIZON = Number(process.argv[2] || 240);
const MSB = 100.8; // ms per blok Robinhood (terukur)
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
async function logsRentang(address, topics, dari, sampai) {
  const out = []; let ukuran = 5000;
  for (let a = dari; a <= sampai; ) {
    const b = Math.min(sampai, a + ukuran - 1);
    try { out.push(...(await rpc("eth_getLogs", [{ address, fromBlock: "0x" + a.toString(16), toBlock: "0x" + b.toString(16), topics }]))); a = b + 1; await tidur(40); }
    catch (e) { if (String(e.message).startsWith("RANGE:") && ukuran > 500) { ukuran = Math.floor(ukuran / 2); continue; } throw e; }
  }
  return out;
}
const DEC = new Map();
async function desimal(addr) {
  if (addr === "0x0000000000000000000000000000000000000000") return 18;
  if (DEC.has(addr)) return DEC.get(addr);
  let d = 18; try { d = parseInt(await rpc("eth_call", [{ to: addr, data: "0x313ce567" }, "latest"]), 16); if (!(d >= 0 && d <= 30)) d = 18; } catch { /* 18 */ }
  DEC.set(addr, d); return d;
}
const POOL = new Map();
async function infoPool(token, pair) {
  const k = token + "|" + pair; if (POOL.has(k)) return POOL.get(k);
  let info;
  if (pair && pair.length === 66) {
    const j = await (await fetch("https://api.dexscreener.com/latest/dex/pairs/robinhood/" + pair)).json(); await tidur(220);
    const pr = j.pair || (j.pairs && j.pairs[0]); if (!pr) throw new Error("pair DexScreener tidak ada");
    const quote = pr.quoteToken.address.toLowerCase();
    info = { jenis: "V4", alamat: PM, topics: [SW4, pair.toLowerCase()], tokIs0: BigInt(token) < BigInt(quote), dT: await desimal(token), dQ: await desimal(quote) };
  } else if (pair && pair.length === 42) {
    const t0 = "0x" + (await rpc("eth_call", [{ to: pair, data: "0x0dfe1681" }, "latest"])).slice(26);
    const t1 = "0x" + (await rpc("eth_call", [{ to: pair, data: "0xd21220a7" }, "latest"])).slice(26);
    const tokIs0 = t0.toLowerCase() === token; const quote = tokIs0 ? t1.toLowerCase() : t0.toLowerCase();
    let v3 = false; try { const s = await rpc("eth_call", [{ to: pair, data: "0x3850c7bd" }, "latest"]); v3 = !!s && s.length > 66; } catch { v3 = false; }
    info = { jenis: v3 ? "V3" : "V2", alamat: pair, topics: [v3 ? SW3 : SW2], tokIs0, dT: await desimal(token), dQ: await desimal(quote) };
  } else throw new Error("pair tidak dikenal");
  POOL.set(k, info); return info;
}
function hargaSwap(l, info) {
  const d = l.data.slice(2);
  if (info.jenis === "V2") {
    const i0 = Number(BigInt("0x" + d.slice(0, 64))) / 1e18, i1 = Number(BigInt("0x" + d.slice(64, 128))) / 1e18, o0 = Number(BigInt("0x" + d.slice(128, 192))) / 1e18, o1 = Number(BigInt("0x" + d.slice(192, 256))) / 1e18;
    const tIn = info.tokIs0 ? i0 : i1, tOut = info.tokIs0 ? o0 : o1, qIn = info.tokIs0 ? i1 : i0, qOut = info.tokIs0 ? o1 : o0;
    return tIn > 0 ? qOut / tIn : tOut > 0 ? qIn / tOut : 0;
  }
  const sq = BigInt("0x" + d.slice(128, 192)); const q = Number(sq) / 2 ** 96; const pr = q * q;
  return (info.tokIs0 ? pr : 1 / pr) * 10 ** (info.dT - info.dQ);
}
function simulasi(entry, closes, a) {
  let qty = 1, kas = 0, tpIdx = 0, puncak = entry, trailingAktif = false;
  let slHarga = a.sl === null ? null : entry * (1 - a.sl / 100);
  const batasMenit = a.tsMenit ?? HORIZON;
  let terakhir = entry;
  for (const c of closes) {
    if (c.m > batasMenit) break;
    terakhir = c.c;
    if (slHarga !== null && !trailingAktif && c.c <= slHarga) { kas += qty * Math.min(slHarga, c.c); return { pnl: kas / entry - 1, alasan: tpIdx > 0 ? "SL-setelah-TP" : "SL" }; }
    while (tpIdx < a.tp.length && c.c >= entry * (1 + a.tp[tpIdx].naik / 100)) {
      const target = entry * (1 + a.tp[tpIdx].naik / 100) * 0.98;
      kas += qty * a.tp[tpIdx].porsi * target; qty *= 1 - a.tp[tpIdx].porsi; tpIdx++;
      if (a.slSetelahTp1 && tpIdx === 1 && slHarga !== null) slHarga = Math.max(slHarga, entry * a.slSetelahTp1);
      if (a.trailing !== null && tpIdx >= a.trailingSetelahTp) trailingAktif = true;
    }
    if (c.c > puncak) puncak = c.c;
    if (trailingAktif && a.trailing !== null && qty > 1e-12) {
      const trail = Math.max(puncak * (1 - a.trailing / 100), entry * 1.12);
      if (c.c <= trail) { kas += qty * Math.min(trail, c.c) * 0.98; return { pnl: kas / entry - 1, alasan: "trailing" }; }
    }
    if (qty <= 1e-12) return { pnl: kas / entry - 1, alasan: "TP selesai" };
  }
  kas += qty * terakhir;
  return { pnl: kas / entry - 1, alasan: "time stop" };
}

(async () => {
  const inti = new Set(JSON.parse(db.prepare("select value from kv where key='trader_inti'").get().value).map((h) => h.toLowerCase()));
  const rows = db.prepare(`SELECT f.ts, f.block, f.tx_hash, f.handle, f.usd, lower(f.token_address) token, t.symbol, t.pair_address pair
      FROM fomo_wallet_tx f LEFT JOIN tokens t ON t.chain = f.chain AND lower(t.address) = lower(f.token_address)
      WHERE f.chain = 'robinhood' AND f.verifikasi = 'beli' AND f.usd > 0 AND f.ts < ? ORDER BY f.ts`).all(Date.now() - (HORIZON + 5) * 60000);
  const first = new Map();
  for (const r of rows) { const k = r.token + "|" + r.handle; if (!first.has(k)) first.set(k, { ...r, usd2: 0 }); const e = first.get(k); if (r.ts - e.ts <= 120000) e.usd2 += r.usd; }
  const kandidat = [...first.values()].filter((e) => inti.has(e.handle.toLowerCase()) && (e.usd2 < 250 || e.usd2 >= 500));
  console.log(`event trader inti: <$250 ${kandidat.filter((e) => e.usd2 < 250).length}, ≥$500 ${kandidat.filter((e) => e.usd2 >= 500).length}; horizon ${HORIZON} mnt`);
  const CACHE = "data/cache-swap"; fs.mkdirSync(CACHE, { recursive: true });
  const hasil = []; let gagal = 0, n = 0;
  for (const e of kandidat) {
    n++; if (n % 25 === 0) console.log(`  … ${n}/${kandidat.length}`);
    try {
      const info = await infoPool(e.token, e.pair);
      const b0 = Number(e.block); if (!(b0 > 0)) throw new Error("blok kosong");
      const b1 = b0 + Math.ceil((HORIZON * 60000) / MSB);
      const fc = `${CACHE}/${e.token}-${b0}-${HORIZON}.json`;
      let swaps;
      if (fs.existsSync(fc)) swaps = JSON.parse(fs.readFileSync(fc, "utf8"));
      else {
        const logs = await logsRentang(info.alamat, info.topics, b0, b1);
        swaps = logs.map((l) => ({ blk: parseInt(l.blockNumber, 16), tx: l.transactionHash.toLowerCase(), harga: hargaSwap(l, info) })).filter((s) => s.harga > 0 && Number.isFinite(s.harga)).sort((a, b) => a.blk - b.blk);
        fs.writeFileSync(fc, JSON.stringify(swaps));
      }
      let i0 = swaps.findIndex((s) => s.tx === (e.tx_hash || "").toLowerCase());
      if (i0 < 0) i0 = swaps.findIndex((s) => s.blk >= b0);
      if (i0 < 0) throw new Error("tidak ada swap");
      const p0 = swaps[i0].harga;
      const maju = swaps.slice(i0 + 1);
      if (maju.length < 2 || (maju[0].blk - b0) * MSB > 5 * 60000) throw new Error("tidak ada perdagangan ≤5 mnt sesudahnya");
      const perMenit = new Map();
      for (const s of maju) { const m = Math.floor(((s.blk - b0) * MSB) / 60000); if (m > HORIZON) break; const x = perMenit.get(m) || { m, c: s.harga, h: s.harga }; x.c = s.harga; x.h = Math.max(x.h, s.harga); perMenit.set(m, x); }
      const closes = [...perMenit.values()].sort((a, b) => a.m - b.m);
      const maks = Math.max(...closes.map((c) => c.h)) / p0;
      if (maks > 200) throw new Error(`harga tidak wajar (maks ${maks.toExponential(1)}x)`);
      const pada = (mnt) => { const x = [...closes].reverse().find((c) => c.m <= mnt); return x ? x.c / p0 : 1; };
      hasil.push({ token: e.token, symbol: e.symbol, handle: e.handle, ts: e.ts, usd: e.usd2, kelas: e.usd2 < 250 ? "kecil" : "besar", jenis: info.jenis, p0, maks, maks60: Math.max(1, ...closes.filter((c) => c.m <= 60).map((c) => c.h)) / p0, akhir60: pada(60), akhir: pada(HORIZON), mnt2x: (() => { const c = closes.find((x) => x.h >= 2 * p0); return c ? c.m : null; })(), closes });
    } catch (err) { gagal++; console.log(`  lewati ${e.symbol} ${e.handle} $${Math.round(e.usd2)}: ${err.message.slice(0, 80)}`); }
  }
  fs.writeFileSync("data/riset-kecil-inti.json", JSON.stringify({ dibuat: Date.now(), horizon: HORIZON, hasil }));
  console.log(`dipakai ${hasil.length}, dilewati ${gagal}`);
  const ATURAN = [];
  for (const tp of [30, 50, 75, 100, 150, 200, 300]) for (const sl of [35, 50, null]) ATURAN.push([`Jual semua +${tp}% ${sl === null ? "tanpa SL" : "SL" + sl}`, { tp: [{ naik: tp, porsi: 1 }], sl, trailing: null, trailingSetelahTp: 99, slSetelahTp1: null }]);
  for (const tp of [40, 75, 100, 150]) ATURAN.push([`+${tp}% jual 50%, sisa trailing 35%, SL35`, { tp: [{ naik: tp, porsi: 0.5 }], sl: 35, trailing: 35, trailingSetelahTp: 1, slSetelahTp1: 1.12 }]);
  for (const tp of [100, 150]) ATURAN.push([`+${tp}% jual 50%, sisa trailing 35%, tanpa SL`, { tp: [{ naik: tp, porsi: 0.5 }], sl: null, trailing: 35, trailingSetelahTp: 1, slSetelahTp1: null }]);
  ATURAN.push(["F4 (43/40%,130/50%,trailing35,SL35→BEP)", { tp: [{ naik: 43, porsi: 0.4 }, { naik: 130, porsi: 0.5 }], sl: 35, trailing: 35, trailingSetelahTp: 2, slSetelahTp1: 1.12 }]);
  ATURAN.push(["Trailing 50% dari puncak saja, SL50", { tp: [], sl: 50, trailing: 50, trailingSetelahTp: 0, slSetelahTp1: null }]);
  for (const tp of [50, 100]) ATURAN.push([`Jual semua +${tp}% tanpa SL, time stop 60 mnt`, { tp: [{ naik: tp, porsi: 1 }], sl: null, trailing: null, trailingSetelahTp: 99, slSetelahTp1: null, tsMenit: 60 }]);
  const modal = 21.43;
  const rata = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
  const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const pct = (xs) => (xs.length ? Math.round((100 * xs.filter(Boolean).length) / xs.length) + "%" : "-");
  const subsets = [
    ["KECIL <$250 trader inti", hasil.filter((h) => h.kelas === "kecil")],
    ["BESAR ≥$500 trader inti (ukuran F4, metode sama)", hasil.filter((h) => h.kelas === "besar")],
  ];
  for (const h of [...new Set(hasil.filter((x) => x.kelas === "kecil").map((x) => x.handle))]) { const es = hasil.filter((x) => x.kelas === "kecil" && x.handle === h); if (es.length >= 8) subsets.push([`KECIL — ${h}`, es]); }
  for (const [nama, es] of subsets) {
    if (!es.length) continue;
    console.log(`\n=== ${nama}: n=${es.length} (${new Set(es.map((e) => e.token)).size} token) | sempat ≥1.5x ${pct(es.map((e) => e.maks >= 1.5))} ≥2x ${pct(es.map((e) => e.maks >= 2))} ≥3x ${pct(es.map((e) => e.maks >= 3))} ≥5x ${pct(es.map((e) => e.maks >= 5))} ≥10x ${pct(es.map((e) => e.maks >= 10))} | maks med ${med(es.map((e) => e.maks)).toFixed(2)}x | akhir 60 mnt med ${med(es.map((e) => e.akhir60)).toFixed(2)}x | akhir ${HORIZON} mnt med ${med(es.map((e) => e.akhir)).toFixed(2)}x | ke 2x med ${med(es.filter((e) => e.mnt2x !== null).map((e) => e.mnt2x))} mnt`);
    const ringkas = ATURAN.map(([n2, a]) => { const r = es.map((e) => simulasi(e.p0 * 1.03, e.closes, a)); const p = r.map((x) => x.pnl); return { n2, rata: rata(p), tot: rata(p) * modal * es.length, menang: p.filter((x) => x > 0).length, med: med(p), maksP: Math.max(...p) }; }).sort((a, b) => b.rata - a.rata);
    for (const r of ringkas) console.log(`  ${r.n2.padEnd(46)} rata ${(r.rata * 100).toFixed(1).padStart(6)}% | total $${r.tot.toFixed(0).padStart(5)} | menang ${String(r.menang).padStart(2)}/${es.length} | median ${(r.med * 100).toFixed(0).padStart(4)}% | terbesar +${(r.maksP * 100).toFixed(0)}%`);
  }
  console.log("\nper event KECIL (urut waktu):");
  for (const e of hasil.filter((x) => x.kelas === "kecil")) console.log(` ${new Date(e.ts).toISOString().slice(5, 16)} ${String(e.symbol).padEnd(11)} ${e.handle.padEnd(15)} $${String(Math.round(e.usd)).padStart(3)} ${e.jenis} maks ${e.maks.toFixed(2).padStart(6)}x (60 mnt ${e.maks60.toFixed(2)}x) akhir ${e.akhir.toFixed(2)}x`);
  process.exit(0);
})().catch((e) => { console.log("ERR", e.message); process.exit(1); });
