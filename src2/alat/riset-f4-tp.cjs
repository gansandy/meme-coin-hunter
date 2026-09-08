// Backtest exit F4 di harga ON-CHAIN (swap event pool V4/V3/V2 Robinhood): rencana F4 sekarang vs TP jual semua
// di +30…+150% vs TP X% jual 50% + sisa trailing. Entry = harga pool sesaat setelah posisi dibuka (jujur, bukan
// DexScreener), SL 35%, time stop 240 mnt. Hanya membaca (RPC + DB).
//   cd /opt/memehunter && node src2/alat/riset-f4-tp.cjs [varian=F4] [sejakIso=2026-09-04T12:00:00Z]
const fs = require("fs");
const D = require("better-sqlite3");
const db = new D("/opt/memehunter/data/hunter.db", { readonly: true });
const cfg = require("/opt/memehunter/config/config.json");
const U = cfg.fomoWallet.rpc.robinhood[0];
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const SW4 = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
const SW3 = "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
const SW2 = "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822";
const varian = process.argv[2] || "F4";
const sejak = Date.parse(process.argv[3] || "2026-09-04T12:00:00Z");
const HORIZON = 240;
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
    try { out.push(...(await rpc("eth_getLogs", [{ address, fromBlock: "0x" + a.toString(16), toBlock: "0x" + b.toString(16), topics }]))); a = b + 1; await tidur(50); }
    catch (e) { if (String(e.message).startsWith("RANGE:") && ukuran > 500) { ukuran = Math.floor(ukuran / 2); continue; } throw e; }
  }
  return out;
}
const sgn = (h) => { let v = BigInt("0x" + h); if (v >= (1n << 255n)) v -= 1n << 256n; return v; };
const DEC = new Map();
async function desimal(addr) {
  if (addr === "0x0000000000000000000000000000000000000000") return 18;
  if (DEC.has(addr)) return DEC.get(addr);
  let d = 18; try { d = parseInt(await rpc("eth_call", [{ to: addr, data: "0x313ce567" }, "latest"]), 16); if (!(d >= 0 && d <= 30)) d = 18; } catch { /* 18 */ }
  DEC.set(addr, d); return d;
}
let latest = 0, latestTs = 0;
const cacheBlok = new Map();
async function tsBlok(b) { if (cacheBlok.has(b)) return cacheBlok.get(b); const x = await rpc("eth_getBlockByNumber", ["0x" + b.toString(16), false]); const t = parseInt(x.timestamp, 16) * 1000; cacheBlok.set(b, t); return t; }
async function blokPada(ts) {
  let b = Math.round(latest - (latestTs - ts) / 100.8);
  for (let i = 0; i < 8; i++) {
    const t = await tsBlok(b); const selisih = ts - t;
    if (Math.abs(selisih) < 1500) break;
    b = Math.round(b + selisih / 100.8);
  }
  return b;
}
function simulasi(entry, closes, aturan) {
  // aturan: { tp: [{naik, porsi}], sl, trailing, trailingSetelahTp, slSetelahTp1 (kelipatan entry) }
  let qty = 1, kas = 0, tpIdx = 0, puncak = entry, trailingAktif = false;
  let slHarga = aturan.sl === null ? null : entry * (1 - aturan.sl / 100);
  let terakhir = entry;
  for (const c of closes) {
    terakhir = c.c;
    if (slHarga !== null && !trailingAktif && c.c <= slHarga) { kas += qty * Math.min(slHarga, c.c); return { pnl: kas / entry - 1, alasan: tpIdx > 0 ? "SL-setelah-TP" : "SL" }; }
    while (tpIdx < aturan.tp.length && c.c >= entry * (1 + aturan.tp[tpIdx].naik / 100)) {
      const target = entry * (1 + aturan.tp[tpIdx].naik / 100) * 0.98;
      kas += qty * aturan.tp[tpIdx].porsi * target; qty *= 1 - aturan.tp[tpIdx].porsi; tpIdx++;
      if (aturan.slSetelahTp1 && tpIdx === 1 && slHarga !== null) slHarga = Math.max(slHarga, entry * aturan.slSetelahTp1);
      if (aturan.trailing !== null && tpIdx >= aturan.trailingSetelahTp) trailingAktif = true;
    }
    if (c.c > puncak) puncak = c.c;
    if (trailingAktif && aturan.trailing !== null && qty > 1e-12) {
      const trail = Math.max(puncak * (1 - aturan.trailing / 100), entry * 1.12);
      if (c.c <= trail) { kas += qty * Math.min(trail, c.c) * 0.98; return { pnl: kas / entry - 1, alasan: "trailing" }; }
    }
    if (qty <= 1e-12) return { pnl: kas / entry - 1, alasan: "TP selesai" };
  }
  kas += qty * terakhir;
  return { pnl: kas / entry - 1, alasan: qty >= 0.999 ? "time stop" : "time stop (sisa)" };
}

(async () => {
  const lh = await rpc("eth_blockNumber", []); latest = parseInt(lh, 16); latestTs = parseInt((await rpc("eth_getBlockByNumber", [lh, false])).timestamp, 16) * 1000;
  const ps = db.prepare(`SELECT p.id, p.opened_at, p.closed_at, p.status, p.avg_entry_price, p.realized_pnl_usd, p.capital_usd, p.close_reason, t.symbol, lower(t.address) token, t.pair_address pair
      FROM positions p JOIN tokens t ON t.id = p.token_id JOIN kv k ON k.key = 'varian_posisi_' || p.id
      WHERE k.value = ? AND t.chain = 'robinhood' AND p.status IN ('CLOSED','RUG') AND p.opened_at > ? AND p.opened_at < ? ORDER BY p.opened_at`).all(varian, sejak, Date.now() - HORIZON * 60000);
  console.log(`${varian} Robinhood: ${ps.length} posisi tutup sejak ${new Date(sejak).toISOString()}`);
  const hasil = []; let gagal = 0;
  for (const p of ps) {
    try {
      let jenis, alamat, topics, tokIs0, dT, dQ;
      if (p.pair && p.pair.length === 66) {
        const j = await (await fetch("https://api.dexscreener.com/latest/dex/pairs/robinhood/" + p.pair)).json(); await tidur(250);
        const pr = j.pair || (j.pairs && j.pairs[0]); if (!pr) throw new Error("pair DexScreener tidak ada");
        const quote = pr.quoteToken.address.toLowerCase();
        jenis = "V4"; alamat = PM; topics = [SW4, p.pair.toLowerCase()]; tokIs0 = BigInt(p.token) < BigInt(quote); dT = await desimal(p.token); dQ = await desimal(quote);
      } else if (p.pair && p.pair.length === 42) {
        const t0 = "0x" + (await rpc("eth_call", [{ to: p.pair, data: "0x0dfe1681" }, "latest"])).slice(26);
        const t1 = "0x" + (await rpc("eth_call", [{ to: p.pair, data: "0xd21220a7" }, "latest"])).slice(26);
        tokIs0 = t0.toLowerCase() === p.token; const quote = tokIs0 ? t1.toLowerCase() : t0.toLowerCase();
        let v3 = false; try { const s = await rpc("eth_call", [{ to: p.pair, data: "0x3850c7bd" }, "latest"]); v3 = !!s && s.length > 66; } catch { v3 = false; }
        jenis = v3 ? "V3" : "V2"; alamat = p.pair; topics = [v3 ? SW3 : SW2]; dT = await desimal(p.token); dQ = await desimal(quote);
      } else throw new Error("pair tidak dikenal");
      const b0 = await blokPada(p.opened_at); const b1 = b0 + Math.ceil((HORIZON * 60000 + 120000) / 100.8);
      const logs = await logsRentang(alamat, topics, b0 - 30, b1);
      const swaps = [];
      for (const l of logs) {
        const d = l.data.slice(2); let harga;
        if (jenis === "V2") { const i0 = Number(BigInt("0x" + d.slice(0, 64))) / 1e18, i1 = Number(BigInt("0x" + d.slice(64, 128))) / 1e18, o0 = Number(BigInt("0x" + d.slice(128, 192))) / 1e18, o1 = Number(BigInt("0x" + d.slice(192, 256))) / 1e18;
          const tIn = tokIs0 ? i0 : i1, tOut = tokIs0 ? o0 : o1, qIn = tokIs0 ? i1 : i0, qOut = tokIs0 ? o1 : o0;
          harga = tIn > 0 ? qOut / tIn : tOut > 0 ? qIn / tOut : 0; }
        else { const sq = BigInt("0x" + d.slice(128, 192)); const q = Number(sq) / 2 ** 96; const pr = q * q; harga = (tokIs0 ? pr : 1 / pr) * 10 ** (dT - dQ); }
        if (harga > 0 && Number.isFinite(harga)) swaps.push({ blk: parseInt(l.blockNumber, 16), harga });
      }
      swaps.sort((a, b) => a.blk - b.blk);
      const t0 = await tsBlok(b0);
      const i0 = swaps.findIndex((s) => s.blk >= b0);
      if (i0 < 0 || (swaps[i0].blk - b0) * 100.8 > 3 * 60000) throw new Error(`tidak ada swap ≤3 mnt setelah buka (${swaps.length} swap)`);
      const p0 = swaps[i0].harga;
      const perMenit = new Map();
      for (const s of swaps.slice(i0 + 1)) { const m = Math.floor(((s.blk - b0) * 100.8) / 60000); if (m > HORIZON) break; const x = perMenit.get(m) || { c: s.harga, h: s.harga }; x.c = s.harga; x.h = Math.max(x.h, s.harga); perMenit.set(m, x); }
      const closes = [...perMenit.keys()].sort((a, b) => a - b).map((m) => perMenit.get(m));
      if (closes.length < 3) throw new Error("swap terlalu sedikit");
      const maks = Math.max(...closes.map((c) => c.h)) / p0;
      if (maks > 200) throw new Error(`harga on-chain tidak wajar (maks ${maks.toExponential(1)}x) — pool rusak/likuiditas nol`);
      hasil.push({ id: p.id, symbol: p.symbol, jenis, opened: new Date(p.opened_at).toISOString().slice(5, 16), p0, maks, akhir: closes[closes.length - 1].c / p0, nSwap: swaps.length, paperPnl: p.realized_pnl_usd, modal: p.capital_usd, alasanPaper: (p.close_reason || "").slice(0, 20), closes });
    } catch (e) { gagal++; console.log(`  lewati #${p.id} ${p.symbol}: ${e.message.slice(0, 90)}`); }
  }
  console.log(`dipakai ${hasil.length}, dilewati ${gagal}`);
  const ATURAN = [
    ["F4 sekarang (43/40%, 130/50%, trailing35, SL35→BEP+12% setelah TP1)", { tp: [{ naik: 43, porsi: 0.4 }, { naik: 130, porsi: 0.5 }], sl: 35, trailing: 35, trailingSetelahTp: 2, slSetelahTp1: 1.12 }],
    ["F4 tanpa naik SL setelah TP1", { tp: [{ naik: 43, porsi: 0.4 }, { naik: 130, porsi: 0.5 }], sl: 35, trailing: 35, trailingSetelahTp: 2, slSetelahTp1: null }],
    ["F4 tanpa SL (uji live)", { tp: [{ naik: 43, porsi: 0.4 }, { naik: 130, porsi: 0.5 }], sl: null, trailing: 35, trailingSetelahTp: 2, slSetelahTp1: null }],
  ];
  for (const tp of [30, 40, 50, 75, 100, 150]) ATURAN.push([`Jual semua di +${tp}%, SL35`, { tp: [{ naik: tp, porsi: 1 }], sl: 35, trailing: null, trailingSetelahTp: 99, slSetelahTp1: null }]);
  for (const tp of [40, 50, 75]) ATURAN.push([`Jual semua di +${tp}%, tanpa SL`, { tp: [{ naik: tp, porsi: 1 }], sl: null, trailing: null, trailingSetelahTp: 99, slSetelahTp1: null }]);
  for (const tp of [40, 50, 75, 100]) ATURAN.push([`+${tp}% jual 50%, sisa trailing 35% (lantai BEP+12%), SL35`, { tp: [{ naik: tp, porsi: 0.5 }], sl: 35, trailing: 35, trailingSetelahTp: 1, slSetelahTp1: 1.12 }]);
  const modal = 21.43;
  console.log(`\n=== ${varian}: ${hasil.length} posisi, entry = harga pool saat buka ×1,02, per menit close, time stop ${HORIZON} mnt ===`);
  console.log("sempat ≥1.43x:", Math.round((100 * hasil.filter((h) => h.maks >= 1.43).length) / hasil.length) + "%", "| ≥2x:", Math.round((100 * hasil.filter((h) => h.maks >= 2).length) / hasil.length) + "%", "| ≥2.3x:", Math.round((100 * hasil.filter((h) => h.maks >= 2.3).length) / hasil.length) + "%", "| ≥5x:", Math.round((100 * hasil.filter((h) => h.maks >= 5).length) / hasil.length) + "%", "| akhir 4 jam median:", [...hasil].map((h) => h.akhir).sort((a, b) => a - b)[Math.floor(hasil.length / 2)].toFixed(2) + "x");
  console.log("paper aktual (catatan bot):", "$" + hasil.reduce((s, h) => s + (h.paperPnl || 0), 0).toFixed(1), "| menang", hasil.filter((h) => (h.paperPnl || 0) > 0).length + "/" + hasil.length);
  const ringkas = [];
  for (const [nama, a] of ATURAN) {
    const r = hasil.map((h) => ({ ...simulasi(h.p0 * 1.02, h.closes, a), h }));
    const pnl = r.map((x) => x.pnl);
    const tot = pnl.reduce((s, x) => s + x, 0) * modal;
    const alasan = {}; for (const x of r) alasan[x.alasan] = (alasan[x.alasan] || 0) + 1;
    ringkas.push({ nama, rata: pnl.reduce((s, x) => s + x, 0) / pnl.length, tot, menang: pnl.filter((x) => x > 0).length, med: [...pnl].sort((a, b) => a - b)[Math.floor(pnl.length / 2)], alasan, terbesar: Math.max(...pnl) });
  }
  ringkas.sort((a, b) => b.tot - a.tot);
  for (const r of ringkas) console.log(`${r.nama.padEnd(64)} total $${r.tot.toFixed(1).padStart(7)} | rata ${(r.rata * 100).toFixed(1).padStart(6)}% | menang ${String(r.menang).padStart(2)}/${hasil.length} | median ${(r.med * 100).toFixed(0).padStart(4)}% | terbesar +${(r.terbesar * 100).toFixed(0)}% | ${JSON.stringify(r.alasan)}`);
  console.log("\nper posisi (F4 sekarang vs jual semua +40% SL35 vs +50% SL35):");
  const aF4 = ATURAN[0][1], a40 = ATURAN.find((x) => x[0].startsWith("Jual semua di +40%, SL35"))[1], a50 = ATURAN.find((x) => x[0].startsWith("Jual semua di +50%, SL35"))[1];
  for (const h of hasil) console.log(` #${h.id} ${String(h.symbol).padEnd(11)} ${h.opened} ${h.jenis} maks ${h.maks.toFixed(2).padStart(6)}x akhir ${h.akhir.toFixed(2).padStart(5)}x | F4 ${(simulasi(h.p0 * 1.02, h.closes, aF4).pnl * 100).toFixed(0).padStart(4)}% | +40% ${(simulasi(h.p0 * 1.02, h.closes, a40).pnl * 100).toFixed(0).padStart(4)}% | +50% ${(simulasi(h.p0 * 1.02, h.closes, a50).pnl * 100).toFixed(0).padStart(4)}% | paper ${h.paperPnl == null ? "-" : h.paperPnl.toFixed(1)} ${h.alasanPaper}`);
  fs.writeFileSync(`data/riset-f4-tp-${varian}.json`, JSON.stringify({ dibuat: Date.now(), varian, hasil, ringkas }));
  process.exit(0);
})().catch((e) => { console.log("ERR", e.message); process.exit(1); });
