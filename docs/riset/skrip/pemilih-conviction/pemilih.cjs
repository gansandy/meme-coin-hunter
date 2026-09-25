// pemilih.cjs — riset pemilih-conviction (25 Sep 2026). LAPTOP SAJA, hanya membaca data riset lama + ekspor DB readonly.
//   node docs/riset/skrip/pemilih-conviction/pemilih.cjs   → data/hasil.json + data/ringkasan.md
// Semua definisi saringan ada di HASIL.md bagian PRA-REGISTRASI (+ amandemen F2-ALT); skrip ini hanya menjalankannya.
'use strict';
const fs = require('fs');
const path = require('path');
const DIR = __dirname;
const zlib = require('zlib');
const R = (p) => JSON.parse(fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : zlib.gunzipSync(fs.readFileSync(p + '.gz')).toString('utf8'));
const LAMA = path.join(DIR, '..', 'support-zona-bt', 'data');
const SATU_H = path.join(DIR, '..', 'support-zona-1h-bt', 'data');
const SIKLUS = path.join(DIR, '..', 'siklus-swing-conviction', 'data');

const HARI = 86_400_000, JAM = 3_600_000;
const ACUAN_MS = 1790344500000;
const HOLDOUT_MS = Date.UTC(2026, 8, 19, 17, 0, 0); // 20 Sep 00:00 WIB
const wib = (ms) => new Date(ms + 7 * JAM).toISOString().slice(0, 16).replace('T', ' ');

// ---------- data ----------
const kartuLama = R(path.join(LAMA, 'kartu.json')).token;
const lilin = R(path.join(LAMA, 'lilin.json'));
const lilinPra = R(path.join(SATU_H, 'lilin1h-pra.json'));
const h1 = R(path.join(SATU_H, 'hasil.json')).perKartu;
const hs = R(path.join(SIKLUS, 'hasil.json')).perKartu;
const E = R(path.join(DIR, 'data', 'ekspor-server.json'));
const A2 = R(path.join(DIR, 'data', 'alert-solana.json'));
const kartuMap = new Map(kartuLama.map((k) => [k.ca, k]));
const hsMap = new Map(hs.map((x) => [x.ca, x]));
if (!hs.every((x, i) => x.ca === h1[i].ca)) throw new Error('urutan kartu beda');

// ---------- salinan fungsi murni src2 (tidak mengubah src2) ----------
const KELUARGA_BAKU = {
  kucing: ['cat', 'meow', 'kitty', 'kitten', 'neko', 'purr', 'nyan', '猫', 'kucing', 'gato'],
  anjing: ['dog', 'doge', 'inu', 'shib', 'shiba', 'pup', 'puppy', 'woof', 'corgi', 'husky', 'hound', 'doggo', 'floki', 'bonk', '狗', '犬', 'anjing'],
  kodok: ['frog', 'pepe', 'toad', 'kek', '蛙', 'kodok'],
  ai: ['ai', 'gpt', 'agent', 'llm', 'claude', 'grok', 'neural'],
  tokoh: ['trump', 'elon', 'musk', 'maga', 'biden', 'vitalik', 'putin'],
  saham: ['stock', 'stonk', 'nasdaq', 'spx', 'tsla', 'nvda', 'aapl', 'ipo', 'etf'],
  kripto: ['btc', 'bitcoin', 'eth', 'sol', 'bnb', 'pump'],
  hewanlain: ['monkey', 'ape', 'duck', 'penguin', 'bear', 'bull', 'cow', 'pig', 'rat', 'hamster', 'chicken', 'fish', 'whale', 'bird', 'goat'],
};
function cocokKeluarga(simbol, nama, keluarga = KELUARGA_BAKU) {
  const s = String(simbol ?? '').toLowerCase(), n = String(nama ?? '').toLowerCase();
  const teks = `${s} ${n}`;
  const kata = teks.split(/[^a-z0-9一-鿿]+/).filter(Boolean);
  for (const [k, daftar] of Object.entries(keluarga)) for (const kunci of daftar) {
    const q = kunci.toLowerCase();
    if (!/^[a-z0-9]+$/.test(q)) { if (teks.includes(q)) return k; continue; }
    if (q.length <= 2) { if (kata.includes(q)) return k; }
    else if (q.length === 3) { if (kata.some((w) => w === q || w.startsWith(q) || w.endsWith(q))) return k; }
    else if (teks.includes(q)) return k;
  }
  return null;
}
function infoJualAlert(teks) {
  const t = String(teks ?? '');
  const b = t.match(/bag sold\s+(all of it|all|[\d.]+\s*%)/i);
  const porsi = !b ? null : /all/i.test(b[1]) ? 1 : Math.min(1, Math.max(0, Number(b[1].replace(/[%\s]/g, '')) / 100));
  return { porsi: porsi !== null && Number.isFinite(porsi) ? porsi : null };
}
const BATAS_RAPOR = { minN: 5, bagusPct2x: 40, bagusMed: 1.5, sampahPct2x: 15, sampahMed: 1.1, cepatMenit: 15, cepatPct: 50, minJual: 4 };
const median = (x) => { if (!x.length) return null; const s = [...x].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (x) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : null);
function labelKol(s, b = BATAS_RAPOR) {
  const cepat = s.nJualTerukur >= b.minJual && s.pctCepat !== null && s.pctCepat >= b.cepatPct;
  if (cepat) return 'cepatJual';
  if (s.nDinilai < b.minN) return 'kurang';
  if ((s.pct2x ?? 0) >= b.bagusPct2x && (s.medPengikut ?? 0) >= b.bagusMed) return 'bagus';
  if ((s.pct2x ?? 100) <= b.sampahPct2x || (s.medPengikut ?? 9) < b.sampahMed) return 'sampah';
  return 'netral';
}
function susunEpisode(rows) {
  const urut = [...rows].sort((a, b) => a.pada - b.pada || a.id - b.id);
  const ep = new Map();
  for (const r of urut) {
    const kunci = `${r.k}|${r.chain}|${r.ca}`;
    const e = ep.get(kunci);
    if (r.aksi === 'buy') { if (!e) ep.set(kunci, { k: r.k, idBeli: r.id, beli1: r.pada, jual1: null }); }
    else if (e && e.jual1 === null && r.pada >= e.beli1) e.jual1 = r.pada;
  }
  return ep;
}
/** Salinan hitungRaporKol(nowMs, 14) atas ekspor buku_call; hanya baris pada ≤ nowMs (as-of). Juga mengembalikan acuan populasi. */
const bukuHasil = new Map(E.bukuHasil.map((h) => [h[0], h[1]]));
const bukuUrut = [...E.bukuCall].sort((a, b) => a.pada - b.pada || a.id - b.id);
function raporAsOf(nowMs, hari = 14) {
  const rows = bukuUrut.filter((r) => r.pada >= nowMs - hari * HARI && r.pada <= nowMs);
  const ep = susunEpisode(rows);
  const C = BATAS_RAPOR.cepatMenit * 60_000;
  const per = new Map(); let popN = 0, popHit = 0;
  for (const e of ep.values()) {
    const p = per.get(e.k) ?? { n: 0, kp: [], pegang: [], cepat: 0, umurCukup: 0, belum: 0 };
    p.n++;
    if (e.jual1 !== null) p.pegang.push((e.jual1 - e.beli1) / 60_000); else p.belum++;
    if (nowMs - e.beli1 >= C) { p.umurCukup++; if (e.jual1 !== null && e.jual1 - e.beli1 <= C) p.cepat++; }
    if (e.beli1 <= nowMs - 24 * JAM) { const kp = bukuHasil.get(e.idBeli); if (kp !== undefined && kp !== null) { p.kp.push(kp); popN++; if (kp >= 2) popHit++; } }
    per.set(e.k, p);
  }
  const out = {};
  for (const [k, p] of per) {
    const st = { n: p.n, nDinilai: p.kp.length, pct2x: p.kp.length ? (p.kp.filter((x) => x >= 2).length / p.kp.length) * 100 : null, medPengikut: median(p.kp), pctCepat: p.umurCukup ? (p.cepat / p.umurCukup) * 100 : null, nJualTerukur: p.pegang.length };
    out[k] = { ...st, label: labelKol(st) };
  }
  return { rapor: out, acuanPct: popN ? (popHit / popN) * 100 : null, popN };
}

// ---------- F2-ALT: proksi hit dari aliran kol_alert solana (as-of) ----------
const alertSol = A2.rows.filter((r) => r.ca).sort((a, b) => a.pada - b.pada || a.id - b.id);
const perCaAlert = new Map();
for (const r of alertSol) (perCaAlert.get(r.ca) ?? perCaAlert.set(r.ca, []).get(r.ca)).push(r);
// hit per alert beli (sekali; hanya sah as-of bila pada + 24 j ≤ kartu)
const hitBeli = new Map(); // id → true/false/null(mcap kosong)
for (const [ca, arr] of perCaAlert) for (let i = 0; i < arr.length; i++) {
  const b = arr[i]; if (!/^(beli|buy)$/i.test(b.arah)) continue;
  if (!b.mcap_usd) { hitBeli.set(b.id, null); continue; }
  let hit = false;
  for (let j = i + 1; j < arr.length && arr[j].pada <= b.pada + 24 * JAM; j++) if (arr[j].mcap_usd && arr[j].mcap_usd >= 2 * b.mcap_usd) { hit = true; break; }
  hitBeli.set(b.id, hit);
}
function raporAltAsOf(nowMs, hari = 14) {
  const per = new Map(); let popN = 0, popHit = 0; const lihat = new Set();
  for (const r of alertSol) {
    if (r.pada < nowMs - hari * HARI) continue; if (r.pada > nowMs - 24 * JAM) break;
    if (!/^(beli|buy)$/i.test(r.arah)) continue;
    const h = String(r.handle).toLowerCase(), kunci = `${h}|${r.ca}`; if (lihat.has(kunci)) continue; lihat.add(kunci);
    const hit = hitBeli.get(r.id); if (hit === null || hit === undefined) continue;
    const p = per.get(h) ?? { nDinilai: 0, hit: 0 }; p.nDinilai++; if (hit) p.hit++; per.set(h, p); popN++; if (hit) popHit++;
  }
  const out = {}; for (const [h, p] of per) out[h] = { nDinilai: p.nDinilai, pct2x: (p.hit / p.nDinilai) * 100 };
  return { rapor: out, acuanPct: popN ? (popHit / popN) * 100 : null, popN };
}
const raporNow = (() => { try { return JSON.parse(A2.kv.value); } catch { return {}; } })();

// ---------- meta tema as-of (salinan hitungMetaTema tanpa dm_pantau & tanpa lookup tokens) ----------
const metaBeli = [
  ...E.metaAlert.map((r) => ({ simbol: r.symbol, nama: r.nama, ca: String(r.ca).toLowerCase(), chain: r.chain ?? '?', handle: String(r.handle ?? '').toLowerCase(), pada: r.pada })),
  ...E.metaFomo.map((r) => ({ simbol: r.ticker, nama: null, ca: String(r.token_address).toLowerCase(), chain: r.chain, handle: String(r.handle ?? '').toLowerCase(), pada: r.occurred_at })),
].sort((a, b) => a.pada - b.pada);
const CFG_META = { minAlert6j: 8, minMomentum: 1.8, minToken24j: 4 };
const cacheKel = new Map();
function metaRamaiAsOf(now) {
  const j24 = now - HARI, j6 = now - 6 * JAM;
  const terakhir = new Map(); const per = new Map();
  for (const b of metaBeli) {
    if (b.pada <= j24) continue; if (b.pada > now) break;
    const k = `${b.handle}|${b.ca}`; const t = terakhir.get(k); if (t !== undefined && b.pada - t < 120_000) continue; terakhir.set(k, b.pada);
    let kel = cacheKel.get(b.ca); if (kel === undefined) { kel = cocokKeluarga(b.simbol, b.nama); cacheKel.set(b.ca, kel); }
    if (!kel) continue;
    const g = per.get(kel) ?? { tok: new Set(), n24: 0, n6: 0, nPrior: 0 };
    g.n24++; if (b.pada > j6) g.n6++; else g.nPrior++; g.tok.add(b.ca); per.set(kel, g);
  }
  const ramai = [];
  for (const [kel, g] of per) { const momentum = g.n6 / Math.max(1, g.nPrior / 3); if (g.n6 >= CFG_META.minAlert6j && momentum >= CFG_META.minMomentum && g.tok.size >= CFG_META.minToken24j) ramai.push(kel); }
  return ramai;
}

// ---------- per kartu ----------
const perKartu = [];
for (let i = 0; i < h1.length; i++) {
  const a = h1[i], s = hs[i], k = kartuMap.get(a.ca);
  const t = a.pada, ts = Math.round(t / 1000), harga = a.hargaKartu;
  const alerts = (E.alert[a.ca] ?? []);
  const callers = new Set(alerts.filter((x) => /^(beli|buy)$/i.test(x.arah) && x.pada <= t && x.pada >= t - 14 * HARI).map((x) => String(x.handle).toLowerCase()));
  // F1
  const F1 = a.lilin1Sebelum >= 5 && a.nZona1 >= 1;
  const F1_4H = a.lilin4Sebelum >= 5 && a.nZona4 >= 1;
  // F2 (kolRapor as-of) + F2b + F2-ALT + F2-NOW
  const ra = raporAsOf(t);
  const rCallers = [...callers].map((h) => ({ h, r: ra.rapor[h] })).filter((x) => x.r);
  const F2 = ra.acuanPct === null ? null : rCallers.some((x) => x.r.nDinilai >= BATAS_RAPOR.minN && x.r.pct2x >= ra.acuanPct);
  const F2b = ra.acuanPct === null ? null : rCallers.some((x) => x.r.label === 'bagus');
  const alt = raporAltAsOf(t);
  const altCallers = [...callers].map((h) => ({ h, r: alt.rapor[h] })).filter((x) => x.r);
  const F2alt = alt.acuanPct === null ? null : altCallers.some((x) => x.r.nDinilai >= BATAS_RAPOR.minN && x.r.pct2x >= alt.acuanPct);
  const F2now = [...callers].some((h) => raporNow[h] && raporNow[h].label === 'bagus');
  // F3
  const jualSebelum = alerts.filter((x) => /^(jual|sell)$/i.test(x.arah) && x.pada < t && callers.has(String(x.handle).toLowerCase())).map((x) => ({ h: String(x.handle).toLowerCase(), pada: x.pada, porsi: infoJualAlert(x.teks).porsi }));
  const F3 = !jualSebelum.some((j) => j.porsi === null || j.porsi >= 1);
  const F3b = !jualSebelum.some((j) => j.porsi !== null && j.porsi >= 1);
  // F3c (pasca-hoc, informatif): jual habis TANPA beli lagi sesudahnya
  const F3c = !jualSebelum.some((j) => (j.porsi === null || j.porsi >= 1) && !alerts.some((x) => /^(beli|buy)$/i.test(x.arah) && String(x.handle).toLowerCase() === j.h && x.pada > j.pada && x.pada <= t));
  // F4
  const hp = (lilinPra[a.ca]?.h1 ?? []).filter((c) => c[0] + 3600 <= ts && c[0] >= ts - 7 * 86400).map((c) => c[2]);
  const h4 = (lilin[a.ca]?.h4 ?? []).filter((c) => c[0] + 14400 <= ts && c[0] >= ts - 7 * 86400).map((c) => c[2]);
  const sn = E.snap7[a.ca]?.mx ?? null;
  const cand = [...hp, ...h4, ...(sn ? [sn] : [])].filter((x) => x > 0);
  const puncak7 = cand.length ? Math.max(...cand) : harga;
  const F4 = harga <= 0.7 * puncak7;
  // F5
  const rugRows = (E.rug[a.ca] ?? []).filter((r) => r.pada <= t);
  const rugAsOf = rugRows.length ? rugRows[rugRows.length - 1] : null;
  const F5 = rugAsOf ? rugAsOf.skor <= 55 : null;
  // F6
  const nama = E.nama[a.ca];
  const kel = cocokKeluarga(a.sym ?? nama?.symbol, nama?.name);
  const ramai = metaRamaiAsOf(t);
  const F6 = kel ? ramai.includes(kel) : false;
  // hasil
  const post = (lilin[a.ca]?.h1 ?? []).filter((c) => c[0] >= ts - 3600 && c[0] < ts + 14 * 86400 && c[4] > 0);
  const P14 = post.length ? Math.max(...post.map((c) => c[2])) / harga : null;
  perKartu.push({
    ca: a.ca, sym: a.sym, pada: t, wib: wib(t), holdout: a.holdout, matang: a.matang, umurHari: a.umurHari, harga, mcKartu: k?.mcKartu ?? null, jenis: a.jenis,
    callers: [...callers], nCallers: callers.size,
    lilin1Sebelum: a.lilin1Sebelum, nZona1: a.nZona1, lilin4Sebelum: a.lilin4Sebelum, nZona4: a.nZona4,
    F1, F1_4H, F2, F2b, F2alt, F2now, F3, F3b, F3c, F4, F5, F6,
    f2: { acuan: ra.acuanPct, popN: ra.popN, callers: rCallers.map((x) => ({ h: x.h, n: x.r.nDinilai, pct: x.r.pct2x, label: x.r.label })) },
    f2alt: { acuan: alt.acuanPct, popN: alt.popN, callers: altCallers.map((x) => ({ h: x.h, n: x.r.nDinilai, pct: +x.r.pct2x.toFixed(1) })) },
    f3: { jual: jualSebelum },
    f4: { puncak7, rasio: harga / puncak7, nLilin1: hp.length, nLilin4: h4.length, snap: sn },
    f5: rugAsOf ? { skor: rugAsOf.skor, konteks: rugAsOf.konteks, umurJam: +((t - rugAsOf.pada) / JAM).toFixed(1) } : null,
    f6: { keluarga: kel, ramai },
    P14, a2_e3: a.a2_e3, a2_res: a.a2_res, a2_isi: a.a2_e3_isi, a_e3: a.a_e3, a_res: a.a_res, S1: s.S1.roi, S2: s.S2.roi, BH: s.BH, MEK1: s.MEK1.roi,
  });
}

// ---------- gabungan ----------
const G = {
  F1: (c) => c.F1, 'F1-4H': (c) => c.F1_4H, F2: (c) => c.F2, F2b: (c) => c.F2b, 'F2-ALT': (c) => c.F2alt, 'F2-NOW*': (c) => c.F2now,
  F3: (c) => c.F3, F3b: (c) => c.F3b, 'F3c*': (c) => c.F3c, F4: (c) => c.F4, F5: (c) => c.F5, F6: (c) => c.F6,
  'G1 = F1∧F2-ALT∧F3∧F4∧F5': (c) => (c.F5 === null || c.F2alt === null) ? null : (c.F1 && c.F2alt && c.F3 && c.F4 && c.F5),
  'G1x = F1∧F2-ALT∧F3∧F4 (tanpa F5)*': (c) => c.F2alt === null ? null : (c.F1 && c.F2alt && c.F3 && c.F4),
  'G2 = F1∧F3∧F4': (c) => c.F1 && c.F3 && c.F4,
  'G3 = F1∧F2-ALT': (c) => c.F2alt === null ? null : (c.F1 && c.F2alt),
  'G2+F6*': (c) => c.F1 && c.F3 && c.F4 && c.F6,
  'G1-4H': (c) => (c.F5 === null || c.F2alt === null) ? null : (c.F1_4H && c.F2alt && c.F3 && c.F4 && c.F5),
  'G2-4H = F1-4H∧F3∧F4': (c) => c.F1_4H && c.F3 && c.F4,
  'G3-4H = F1-4H∧F2-ALT': (c) => c.F2alt === null ? null : (c.F1_4H && c.F2alt),
  'F3∧F4*': (c) => c.F3 && c.F4,
};

// ---------- statistik ----------
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
function bootDiff(x, y, n = 5000, f = mean) {
  if (!x.length || !y.length) return null;
  const d = [];
  for (let i = 0; i < n; i++) {
    const bx = [], by = [];
    for (let j = 0; j < x.length; j++) bx.push(x[(rnd() * x.length) | 0]);
    for (let j = 0; j < y.length; j++) by.push(y[(rnd() * y.length) | 0]);
    d.push(f(bx) - f(by));
  }
  d.sort((a, b) => a - b);
  return { lo: d[Math.floor(0.05 * n)], hi: d[Math.floor(0.95 * n)] };
}
const UKUR = ['P14', 'a2_e3', 'a2_res', 'S1', 'S2', 'BH'];
function ringkas(arr) {
  const p = arr.map((c) => c.P14).filter((x) => x !== null);
  const o = { n: arr.length, P14_med: median(p), pct2x: p.length ? (p.filter((x) => x >= 2).length / p.length) * 100 : null };
  for (const u of UKUR.slice(1)) { const v = arr.map((c) => c[u]).filter((x) => typeof x === 'number'); o[u + '_mean'] = mean(v); o[u + '_med'] = median(v); o[u + '_pctUntung'] = v.length ? (v.filter((x) => x > 0).length / v.length) * 100 : null; }
  o.a2_masuk = arr.filter((c) => c.a2_isi > 0).length;
  return o;
}
function bandingkan(arr, fn) {
  const lolos = arr.filter((c) => fn(c) === true), tidak = arr.filter((c) => fn(c) === false), unk = arr.filter((c) => fn(c) === null || fn(c) === undefined);
  const out = { nLolos: lolos.length, nTidak: tidak.length, nUnknown: unk.length, lolos: ringkas(lolos), tidak: ringkas(tidak), selisih: {} };
  const lp = lolos.map((c) => c.P14).filter((x) => x !== null), tp = tidak.map((c) => c.P14).filter((x) => x !== null);
  const l2 = lp.map((x) => Math.log2(x)), t2 = tp.map((x) => Math.log2(x));
  seed = 7;
  out.selisih.log2P14 = { d: (mean(l2) ?? 0) - (mean(t2) ?? 0), ci: bootDiff(l2, t2) };
  out.selisih.pct2x = { d: (lp.length ? lp.filter((x) => x >= 2).length / lp.length : 0) * 100 - (tp.length ? tp.filter((x) => x >= 2).length / tp.length : 0) * 100, ci: (() => { const r = bootDiff(lp.map((x) => (x >= 2 ? 1 : 0)), tp.map((x) => (x >= 2 ? 1 : 0))); return r ? { lo: r.lo * 100, hi: r.hi * 100 } : null; })() };
  for (const u of UKUR.slice(1)) { const x = lolos.map((c) => c[u]).filter((v) => typeof v === 'number'), y = tidak.map((c) => c[u]).filter((v) => typeof v === 'number'); out.selisih[u] = { d: (mean(x) ?? 0) - (mean(y) ?? 0), ci: bootDiff(x, y) }; }
  return out;
}
const inS = perKartu.filter((c) => !c.holdout), hold = perKartu.filter((c) => c.holdout), matang = perKartu.filter((c) => c.matang);
const ringkasan = {};
for (const [nama, fn] of Object.entries(G)) ringkasan[nama] = { inSample: bandingkan(inS, fn), holdout: bandingkan(hold, fn), matang: bandingkan(matang, fn) };

// aturan keputusan pra-registrasi
const keputusan = {};
for (const [nama, r] of Object.entries(ringkasan)) {
  const i = r.inSample.selisih, h = r.holdout.selisih;
  const c1 = i.a2_e3.ci && i.a2_e3.d > 0 && i.a2_e3.ci.lo > 0;
  const c2 = i.pct2x.ci && i.pct2x.d > 0 && i.pct2x.ci.lo > 0;
  const c3 = !(h.a2_e3.ci && h.a2_e3.d < 0 && i.a2_e3.d > 0) && !(h.pct2x.ci && h.pct2x.d < 0 && i.pct2x.d > 0);
  keputusan[nama] = { i_a2e3_ci_atas0: !!c1, ii_pct2x_ci_atas0: !!c2, iii_holdout_searah: !!c3, memisahkan: !!(c1 && c2 && c3) };
}

// contoh mekanis: 5 dari G1 (bila < 5, tambah dari G2)
const g1 = perKartu.filter((c) => G['G1 = F1∧F2-ALT∧F3∧F4∧F5'](c) === true).sort((a, b) => a.pada - b.pada);
const g2 = perKartu.filter((c) => G['G2 = F1∧F3∧F4'](c) === true && !g1.includes(c)).sort((a, b) => a.pada - b.pada);
function ambilMerata(arr, n) { if (arr.length <= n) return arr; const idx = [0, Math.floor(arr.length / 4), Math.floor(arr.length / 2), Math.floor(3 * arr.length / 4), arr.length - 1]; return [...new Set(idx)].map((i) => arr[i]); }
let contoh = ambilMerata(g1, 5); if (contoh.length < 5) contoh = [...contoh, ...ambilMerata(g2, 5 - contoh.length)];
const contohOut = contoh.map((c) => ({ sym: c.sym, ca: c.ca, wib: c.wib, holdout: c.holdout, mcKartu: c.mcKartu, dariG1: g1.includes(c), lolos: { F1: `${c.lilin1Sebelum} lilin 1H, ${c.nZona1} zona`, F2alt: c.f2alt.callers.filter((x) => x.n >= 5 && x.pct >= c.f2alt.acuan).map((x) => `${x.h} ${x.pct}% (n ${x.n}) ≥ acuan ${c.f2alt.acuan?.toFixed(1)}%`), F3: `${c.callers.length} caller, jual sebelum kartu: ${c.f3.jual.length}`, F4: `harga ${(c.f4.rasio * 100).toFixed(0)} % dari puncak 7 h`, F5: c.f5 ? `skor rug ${c.f5.skor} (${c.f5.konteks}, ${c.f5.umurJam} j sebelum)` : 'UNKNOWN', F6: c.f6.keluarga ? `${c.f6.keluarga}${c.F6 ? ' (ramai)' : ' (tidak ramai)'}` : 'tanpa keluarga' }, hasil: { P14: c.P14, a2_e3: c.a2_e3, a2_res: c.a2_res, S1: c.S1, S2: c.S2, BH: c.BH } }));

// cakupan
const cakupan = {
  n: perKartu.length, inSample: inS.length, holdout: hold.length, matang: matang.length,
  F2_unknown_inSample: inS.filter((c) => c.F2 === null).length, F2_unknown_holdout: hold.filter((c) => c.F2 === null).length,
  F2alt_unknown: perKartu.filter((c) => c.F2alt === null).length, F5_unknown_inSample: inS.filter((c) => c.F5 === null).length, F5_unknown_holdout: hold.filter((c) => c.F5 === null).length,
  F4_tanpaLilinPra: perKartu.filter((c) => c.f4.nLilin1 === 0 && c.f4.nLilin4 === 0).length, F4_hanyaSnapshot: perKartu.filter((c) => c.f4.nLilin1 === 0 && c.f4.nLilin4 === 0 && c.f4.snap).length,
  P14_null: perKartu.filter((c) => c.P14 === null).length, callers_med: median(perKartu.map((c) => c.nCallers)),
  acuanAlt_inSample: { med: median(inS.map((c) => c.f2alt.acuan).filter((x) => x !== null)), popN_med: median(inS.map((c) => c.f2alt.popN)) },
  acuanF2_holdout: hold.map((c) => ({ wib: c.wib, acuan: c.f2.acuan, popN: c.f2.popN })).filter((x, i, arr) => i % 10 === 0),
};

fs.writeFileSync(path.join(DIR, 'data', 'hasil.json'), JSON.stringify({ dibuat: Date.now(), acuanMs: ACUAN_MS, holdoutMs: HOLDOUT_MS, cakupan, ringkasan, keputusan, contoh: contohOut, perKartu }, null, 0));

// ---------- ringkasan.md ----------
const pct = (x, d = 1) => (x === null || x === undefined ? '–' : `${x >= 0 ? '+' : ''}${(x * 100).toFixed(d)} %`);
const p0 = (x) => (x === null || x === undefined ? '–' : `${x.toFixed(0)} %`);
const f2 = (x) => (x === null || x === undefined ? '–' : x.toFixed(2));
const ci = (s, k = 1) => (s && s.ci ? `[${(s.ci.lo * k).toFixed(1)}; ${(s.ci.hi * k).toFixed(1)}]` : '–');
const L = [];
L.push(`# Ringkasan pemilih-conviction (dibuat ${wib(Date.now())} WIB)`, '', `Cakupan: ${JSON.stringify(cakupan)}`, '');
for (const irisan of ['inSample', 'holdout', 'matang']) {
  L.push(`## ${irisan}`, '', '| saringan | lolos / tidak / ? | P14 med L vs T | ≥2× L vs T | Δ%≥2× CI90 | a2_e3 mean L vs T | Δa2_e3 CI90 | a2_res L vs T | S1 L vs T | ΔS1 CI90 | S2 L vs T | BH L vs T | ΔBH CI90 | Δlog2P14 CI90 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [nama, r] of Object.entries(ringkasan)) {
    const x = r[irisan], a = x.lolos, b = x.tidak, s = x.selisih;
    L.push(`| ${nama} | ${x.nLolos} / ${x.nTidak} / ${x.nUnknown} | ${f2(a.P14_med)} vs ${f2(b.P14_med)} | ${p0(a.pct2x)} vs ${p0(b.pct2x)} | ${s.pct2x.d.toFixed(1)} ${ci(s.pct2x)} | ${pct(a.a2_e3_mean)} vs ${pct(b.a2_e3_mean)} | ${(s.a2_e3.d * 100).toFixed(1)} ${ci(s.a2_e3, 100)} | ${pct(a.a2_res_mean)} vs ${pct(b.a2_res_mean)} | ${pct(a.S1_mean)} vs ${pct(b.S1_mean)} | ${(s.S1.d * 100).toFixed(1)} ${ci(s.S1, 100)} | ${pct(a.S2_mean)} vs ${pct(b.S2_mean)} | ${pct(a.BH_mean)} vs ${pct(b.BH_mean)} | ${(s.BH.d * 100).toFixed(1)} ${ci(s.BH, 100)} | ${s.log2P14.d.toFixed(2)} ${ci(s.log2P14)} |`);
  }
  L.push('');
}
L.push('## Keputusan pra-registrasi', '', '| saringan | (i) a2_e3 CI>0 | (ii) %≥2× CI>0 | (iii) holdout searah | memisahkan |', '|---|---|---|---|---|');
for (const [n, k] of Object.entries(keputusan)) L.push(`| ${n} | ${k.i_a2e3_ci_atas0} | ${k.ii_pct2x_ci_atas0} | ${k.iii_holdout_searah} | **${k.memisahkan}** |`);
L.push('', '## Contoh (mekanis)', '');
for (const c of contohOut) L.push(`- **${c.sym}** ${c.ca} — ${c.wib} WIB${c.holdout ? ' (HOLDOUT)' : ''}, MC ${c.mcKartu}, ${c.dariG1 ? 'G1' : 'G2'}; ${JSON.stringify(c.lolos)}; hasil ${JSON.stringify(c.hasil)}`);
L.push('', '## Per kartu (ringkas)', '', '| sym | wib | H | F1 | F1-4H | F2 | F2alt | F3 | F4 | F5 | F6 | P14 | a2_e3 | S1 | BH |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
const b = (x) => (x === null ? '?' : x ? '✓' : '·');
for (const c of perKartu) L.push(`| ${c.sym} | ${c.wib} | ${c.holdout ? 'H' : ''} | ${b(c.F1)} | ${b(c.F1_4H)} | ${b(c.F2)} | ${b(c.F2alt)} | ${b(c.F3)} | ${b(c.F4)} | ${b(c.F5)} | ${b(c.F6)} | ${f2(c.P14)} | ${pct(c.a2_e3)} | ${pct(c.S1)} | ${pct(c.BH)} |`);
fs.writeFileSync(path.join(DIR, 'data', 'ringkasan.md'), L.join('\n'));
console.log(JSON.stringify(cakupan, null, 1));
for (const [nama, r] of Object.entries(ringkasan)) { const x = r.inSample, s = x.selisih; console.log(`${nama.padEnd(38)} L/T/? ${x.nLolos}/${x.nTidak}/${x.nUnknown} | P14med ${f2(x.lolos.P14_med)} vs ${f2(x.tidak.P14_med)} | ≥2× ${p0(x.lolos.pct2x)} vs ${p0(x.tidak.pct2x)} ${ci(s.pct2x)} | a2_e3 ${pct(x.lolos.a2_e3_mean)} vs ${pct(x.tidak.a2_e3_mean)} ${ci(s.a2_e3, 100)} | S1 ${pct(x.lolos.S1_mean)} vs ${pct(x.tidak.S1_mean)} | BH ${pct(x.lolos.BH_mean)} vs ${pct(x.tidak.BH_mean)} || HOLD L/T/? ${r.holdout.nLolos}/${r.holdout.nTidak}/${r.holdout.nUnknown} ≥2× ${p0(r.holdout.lolos.pct2x)} vs ${p0(r.holdout.tidak.pct2x)} a2_e3 ${pct(r.holdout.lolos.a2_e3_mean)} vs ${pct(r.holdout.tidak.a2_e3_mean)}`); }
console.log(JSON.stringify(keputusan, null, 0));
