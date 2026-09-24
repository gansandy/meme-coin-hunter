// Backtest "NADIR REVIVAL" (bt-nadir.cjs) — hipotesis @spyzer ("Of nadirs and bidding death": token lama
// drawdown 70-90% yang komunitasnya masih hidup = peluang) digabung sinyal "siapa yang membeli" (kartu
// conviction/konfluensi KOL — satu-satunya sinyal terbukti di riset kita, lihat
// docs/riset/skrip/konviksi-bt/HASIL.md). Baca-saja, DB dibuka readonly. Gaya & model biaya diturunkan
// dari docs/riset/skrip/konviksi-bt/{bt-conviction.cjs,bt-kejar.cjs,bt-probe.cjs} dan
// docs/riset/skrip/leg2-bt/bt-leg2.cjs (dibaca sebelum menulis skrip ini). TIDAK mengubah file-file itu.
//
// ATURAN DIKUNCI (tulis sebelum menjalankan, tidak diubah setelah lihat hasil):
// - SEMESTA: token Solana & Robinhood dengan alert KOL PERTAMA di kol_alert jatuh 3-21 Sep 2026 (tanggal ISO
//   dari `pada`, UTC — konvensi split-waktu skrip lain di repo ini).
// - A = harga eksekusi 2 menit sesudah alert pertama (konvensi "tanpa look-ahead + latensi realistis").
// - NADIR: dari A, runMax(t) = harga MAKSIMUM causal sejak A s.d. waktu t. "Pump" terjadi begitu
//   runMax(t) >= 3*A untuk pertama kali. Sesudah itu (scan lanjut), NADIR = snapshot PERTAMA dengan
//   price/runMax(t) di rentang [0.10, 0.30] (drawdown 70-90% dari P, P = runMax pada saat itu, DIKUNCI).
//   Bila harga melompat dari >30% ke <10% P antar-snapshot (skip rentang) -> TIDAK dihitung nadir (keterbatasan
//   granularitas snapshot, dicatat di HASIL). Satu episode nadir per token (titik pertama saja).
// - "Masih hidup": ada snapshot >= 24 jam SESUDAH titik nadir (bukti data belum berhenti/di-drop).
// - PEMICU: BUY alert (arah=beli/buy, SEMUA handle kol_alert, bukan hanya kolBagus) dalam jendela
//   [nadir.ts, nadir.ts+7hari], DIFILTER ke yang harga saat alert (snapshot causal terdekat <= waktu alert)
//   <= 40% * P. R1 = alert kualifikasi PERTAMA (kronologis). R2 = alert kualifikasi PERTAMA yang, bersama
//   alert kualifikasi lain dalam jendela mundur 6 jam darinya, mencakup >=2 HANDLE BERBEDA.
// - PEMBANDING N0: masuk otomatis di titik nadir sendiri (tanpa syarat KOL) — setiap token yg capai nadir
//   (& hidup) selalu punya posisi N0.
// - ENTRY (N0/R1/R2) = snapshot pertama >= (waktu pemicu + 2 menit).
// - EXIT E3: jual semua di 3x harga masuk, TANPA stop, horizon 7 hari dari waktu pemicu (biaya formula asli
//   1 beli+1 jual: net = (x*0.9875^2*5 - 0.004)/5 - 1).
// - EXIT ET: jual 50% di 2x, 25% di 4x, sisa 25% trailing -40% dari PUNCAK sejak masuk, stop -60% HANYA
//   sebelum 2x tersentuh, horizon 7 hari dari waktu pemicu. Biaya model per-transaksi (identik bt-leg2.cjs):
//   FEE_FACTOR=0.9875/transaksi, FIXED_PER_TX=0.002/transaksi (1 beli + 1-3 kaki jual).
// - Posisi $5. Tanpa saringan GMGN (rug/bundler/dll) — di luar cakupan riset ini (lihat Batasan di HASIL).
'use strict';
const Database = require('better-sqlite3');
const db = new Database('/opt/memehunter/data/hunter.db', { readonly: true });

const t0 = Date.now();
const CHAINS = ['solana', 'robinhood'];
const MENIT = 60000, JAM = 3600000, HARI = 86400000;
const SCAN_CAP = 45 * HARI; // batas aman scan pump/nadir (data tak pernah sepanjang ini di semesta 3-21 Sep -> data 25 Sep)
const PEMICU_HORIZON = 7 * HARI;
const EXIT_HORIZON = 7 * HARI;
const ALIVE_AFTER = 24 * JAM;
const KONFLUENSI_JENDELA = 6 * JAM;

const isBeli = (a) => /^(beli|buy)$/i.test(a.arah);

// ---- 1) semesta: alert PERTAMA per (chain,ca), 3-21 Sep 2026 ----
const semuaAlert = db.prepare(
  `SELECT id, pada, handle, arah, chain, ca, symbol, mcap_usd FROM kol_alert
   WHERE chain IN ('solana','robinhood') AND ca IS NOT NULL AND handle IS NOT NULL ORDER BY pada, id`
).all();
const grup = new Map();
for (const a of semuaAlert) { const k = a.chain + '|' + a.ca; (grup.get(k) ?? grup.set(k, []).get(k)).push(a); }

const universe = [];
for (const [kunci, arr] of grup) {
  const pertama = arr[0];
  const d = new Date(pertama.pada).toISOString().slice(0, 10);
  if (d >= '2026-09-03' && d <= '2026-09-21') universe.push({ chain: pertama.chain, ca: pertama.ca, pada: pertama.pada, alerts: arr, kunci });
}
console.error('universe (alert pertama 3-21 Sep):', universe.length, JSON.stringify(
  Object.fromEntries(CHAINS.map((c) => [c, universe.filter((u) => u.chain === c).length]))
));

// ---- 2) statement harga ----
const tokStmt = db.prepare('SELECT id, symbol FROM tokens WHERE chain = ? AND lower(address) = lower(?)');
const entryStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1');
const scanStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');
const aliveStmt = db.prepare('SELECT 1 FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 LIMIT 1');
const snapBeforeStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts DESC LIMIT 1');
const pathWindowStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');

let noToken = 0, noEntryA = 0;
const tokens = [];
for (const u of universe) {
  const t = tokStmt.get(u.chain, u.ca);
  if (!t) { noToken++; continue; }
  const entryRow = entryStmt.get(t.id, u.pada + 2 * MENIT);
  if (!entryRow) { noEntryA++; continue; }
  tokens.push({ ...u, tokenId: t.id, symbol: t.symbol || u.alerts[0].symbol || '?', A: entryRow.price_usd, entryTsA: entryRow.ts });
}
console.error('tanpa token row:', noToken, '| tanpa snapshot entry A:', noEntryA, '| lolos dasar:', tokens.length, 'ms=', Date.now() - t0);

// ---- 3) deteksi pump -> nadir -> hidup (causal, satu episode per token) ----
let nPump = 0, nZona = 0, nHidup = 0;
for (const tok of tokens) {
  const rows = scanStmt.all(tok.tokenId, tok.entryTsA, tok.entryTsA + SCAN_CAP);
  let runMax = tok.A, pumpMet = false, nadir = null;
  for (const row of rows) {
    runMax = Math.max(runMax, row.price_usd);
    if (!pumpMet && runMax >= 3 * tok.A) pumpMet = true;
    if (!pumpMet) continue;
    const ratio = row.price_usd / runMax;
    if (ratio >= 0.10 && ratio <= 0.30) { nadir = { ts: row.ts, price: row.price_usd, P: runMax }; break; }
  }
  tok.pumpMet = pumpMet;
  if (pumpMet) nPump++;
  if (!nadir) continue;
  nZona++;
  const hidup = aliveStmt.get(tok.tokenId, nadir.ts + ALIVE_AFTER);
  if (!hidup) continue;
  nHidup++;
  tok.nadir = nadir;
}
console.error('pump (>=3x) tercapai:', nPump, '| zona nadir tersentuh (10-30% P):', nZona, '| masih hidup (>=24j data sesudah):', nHidup, 'ms=', Date.now() - t0);

// ---- 4) pemicu R1/R2 per token dengan nadir ----
let nR1 = 0, nR2 = 0;
for (const tok of tokens) {
  if (!tok.nadir) continue;
  const { nadir } = tok;
  const batasAtas = nadir.ts + PEMICU_HORIZON;
  const buyAlerts = tok.alerts.filter((a) => isBeli(a) && a.pada >= nadir.ts && a.pada <= batasAtas)
    .sort((a, b) => a.pada - b.pada || a.id - b.id);
  const qual = [];
  for (const a of buyAlerts) {
    const snap = snapBeforeStmt.get(tok.tokenId, a.pada);
    if (!snap) continue;
    const ratio = snap.price_usd / nadir.P;
    if (ratio <= 0.40) qual.push(a);
  }
  tok.r1 = qual.length ? qual[0] : null;
  tok.r2 = null;
  for (let i = 0; i < qual.length; i++) {
    const winStart = qual[i].pada - KONFLUENSI_JENDELA;
    const handles = new Set(qual.filter((q) => q.pada >= winStart && q.pada <= qual[i].pada).map((q) => q.handle));
    if (handles.size >= 2) { tok.r2 = qual[i]; break; }
  }
  if (tok.r1) nR1++;
  if (tok.r2) nR2++;
}
console.error('pemicu R1 (>=1 KOL):', nR1, '| pemicu R2 (>=2 handle/6j):', nR2, 'ms=', Date.now() - t0);

// ---- 5) entry harga utk N0/R1/R2 + path 7 hari utk simulasi exit ----
function buatPosisi(tok, jenis, triggerTs) {
  const entryRow = entryStmt.get(tok.tokenId, triggerTs + 2 * MENIT);
  if (!entryRow) return null;
  const path = pathWindowStmt.all(tok.tokenId, entryRow.ts, triggerTs + EXIT_HORIZON);
  if (!path.length) return null;
  const lastTs = path[path.length - 1].ts;
  const trunc = lastTs < triggerTs + EXIT_HORIZON - JAM;
  return { chain: tok.chain, ca: tok.ca, symbol: tok.symbol, pada: entryRow.ts, triggerTs, entry: entryRow.price_usd, entryTs: entryRow.ts, path, trunc };
}

const posisi = { N0: [], R1: [], R2: [] };
for (const tok of tokens) {
  if (!tok.nadir) continue;
  const n0 = buatPosisi(tok, 'N0', tok.nadir.ts);
  if (n0) posisi.N0.push(n0);
  if (tok.r1) { const r1 = buatPosisi(tok, 'R1', tok.r1.pada); if (r1) posisi.R1.push(r1); }
  if (tok.r2) { const r2 = buatPosisi(tok, 'R2', tok.r2.pada); if (r2) posisi.R2.push(r2); }
}
console.error('posisi N0/R1/R2:', posisi.N0.length, posisi.R1.length, posisi.R2.length, 'ms=', Date.now() - t0);

// ---- 6) exit E3 & ET (biaya identik pola bt-conviction/bt-leg2) ----
const FEE = (x) => (x * 0.9875 * 0.9875 * 5 - 0.004) / 5 - 1; // 1 beli + 1 jual, dipakai E3
const FEE_FACTOR = 0.9875, FIXED_PER_TX = 0.002;

function simE3(path, entry) {
  for (const row of path) {
    const m = row.price_usd / entry;
    if (m >= 3) return { x: 3, netPct: FEE(3), netUSD: FEE(3) * 5, cara: 'tp3', exitTs: row.ts };
  }
  const last = path[path.length - 1];
  const x = last.price_usd / entry;
  return { x, netPct: FEE(x), netUSD: FEE(x) * 5, cara: 'close7h', exitTs: last.ts };
}

// identik simExit bt-leg2.cjs (tp1 2x jual50%, tp2 4x jual25%, sisa trailing -40% dari puncak sejak masuk, stop -60% sblm tp1)
function simET(path, entryPrice, entryTs) {
  let frac = 1.0, peak = entryPrice, tp1 = false, tp2 = false;
  let grossXW = 0, nSell = 0, lastPrice = entryPrice, lastTs = entryTs;
  for (const row of path) {
    const price = row.price_usd;
    lastPrice = price; lastTs = row.ts;
    peak = Math.max(peak, price);
    const m = price / entryPrice;
    if (!tp1) {
      if (m <= 0.4) { grossXW += frac * m; frac = 0; nSell++; break; }
      if (m >= 2) { grossXW += 0.5 * 2; frac -= 0.5; tp1 = true; nSell++; continue; }
    } else if (!tp2) {
      if (m >= 4) { grossXW += 0.25 * 4; frac -= 0.25; tp2 = true; nSell++; }
    } else {
      if (price <= peak * 0.6) { grossXW += frac * m; frac = 0; nSell++; break; }
    }
  }
  if (frac > 0) { grossXW += frac * (lastPrice / entryPrice); nSell++; }
  const grossProceedsUSD = 5 * FEE_FACTOR * FEE_FACTOR * grossXW;
  const biayaTetap = FIXED_PER_TX * (1 + nSell);
  const netUSD = grossProceedsUSD - biayaTetap - 5;
  return { x: grossXW, netUSD, netPct: netUSD / 5, nSell, exitTs: lastTs };
}

for (const jenis of ['N0', 'R1', 'R2']) {
  for (const p of posisi[jenis]) {
    p.E3 = simE3(p.path, p.entry);
    p.ET = simET(p.path, p.entry, p.entryTs);
    p.holdJamE3 = (p.E3.exitTs - p.entryTs) / JAM;
    p.holdJamET = (p.ET.exitTs - p.entryTs) / JAM;
    const wibHour = new Date(p.entryTs + 7 * JAM).getUTCHours();
    p.wibMalam = (wibHour >= 18 || wibHour < 4);
  }
}

// ---- 7) ringkasan ----
function ringkas(list, exitKey) {
  const n = list.length;
  if (!n) return { n: 0 };
  const netUSD = list.map((p) => p[exitKey].netUSD);
  const netPct = list.map((p) => p[exitKey].netPct);
  const totalUSD = netUSD.reduce((a, b) => a + b, 0);
  const meanPct = netPct.reduce((a, b) => a + b, 0) / n;
  const win = list.filter((p) => p[exitKey].netUSD > 0).length / n;
  let tanpa2USD = totalUSD;
  if (n > 2) { const sorted = [...netUSD].sort((a, b) => b - a); tanpa2USD = sorted.slice(2).reduce((a, b) => a + b, 0); }
  const hold = list.map((p) => (exitKey === 'E3' ? p.holdJamE3 : p.holdJamET)).sort((a, b) => a - b);
  const medHold = hold.length % 2 ? hold[(hold.length - 1) / 2] : (hold[hold.length / 2 - 1] + hold[hold.length / 2]) / 2;
  return { n, winrate: win, meanPctPerPosisi: meanPct, totalUSD, pnlTanpa2TerbaikUSD: tanpa2USD, medianHoldJam: medHold };
}

const PERIODE = [
  { nama: 'masuk3-12Sep', tes: (p) => { const d = new Date(p.pada).toISOString().slice(0, 10); return d >= '2026-09-03' && d <= '2026-09-12'; } },
  { nama: 'masuk13-24Sep', tes: (p) => { const d = new Date(p.pada).toISOString().slice(0, 10); return d >= '2026-09-13' && d <= '2026-09-24'; } },
];
const JAM_WIB = [
  { nama: 'malam18-04WIB', tes: (p) => p.wibMalam },
  { nama: 'siang04-18WIB', tes: (p) => !p.wibMalam },
];

function laporanVarian(list) {
  const out = { E3: ringkas(list, 'E3'), ET: ringkas(list, 'ET'), perPeriode: {}, perJamWib: {} };
  for (const per of PERIODE) { const sub = list.filter(per.tes); out.perPeriode[per.nama] = { E3: ringkas(sub, 'E3'), ET: ringkas(sub, 'ET') }; }
  for (const j of JAM_WIB) { const sub = list.filter(j.tes); out.perJamWib[j.nama] = { E3: ringkas(sub, 'E3'), ET: ringkas(sub, 'ET') }; }
  return out;
}

const laporan = {};
for (const chain of CHAINS) {
  laporan[chain] = {};
  for (const jenis of ['N0', 'R1', 'R2']) laporan[chain][jenis] = laporanVarian(posisi[jenis].filter((p) => p.chain === chain));
}
laporan.gabungan = {};
for (const jenis of ['N0', 'R1', 'R2']) laporan.gabungan[jenis] = laporanVarian(posisi[jenis]);

// ---- 8) bootstrap per HARI (1000x): R2-N0 (berpasangan per token, blok hari pemicu R2) & R2 vs 0 ----
function bootstrapPaired(chain, exitKey, iters) {
  const mapN0 = new Map(posisi.N0.filter((p) => chain === 'gabungan' || p.chain === chain).map((p) => [p.chain + '|' + p.ca, p]));
  const listR2 = posisi.R2.filter((p) => chain === 'gabungan' || p.chain === chain);
  const paired = [];
  for (const r2 of listR2) {
    const n0 = mapN0.get(r2.chain + '|' + r2.ca);
    if (n0) paired.push({ pada: r2.pada, diff: r2[exitKey].netPct - n0[exitKey].netPct });
  }
  if (!paired.length) return { n: 0, pointDiff: null, ci90: null };
  const byDay = new Map();
  for (const p of paired) { const day = new Date(p.pada).toISOString().slice(0, 10); (byDay.get(day) ?? byDay.set(day, []).get(day)).push(p.diff); }
  const days = [...byDay.keys()];
  const diffs = [];
  for (let it = 0; it < iters; it++) {
    const sample = [];
    for (let i = 0; i < days.length; i++) sample.push(...byDay.get(days[Math.floor(Math.random() * days.length)]));
    if (sample.length) diffs.push(sample.reduce((a, b) => a + b, 0) / sample.length);
  }
  diffs.sort((a, b) => a - b);
  const pointDiff = paired.reduce((a, p) => a + p.diff, 0) / paired.length;
  return { n: paired.length, nHari: days.length, pointDiff, ci90: diffs.length ? [diffs[Math.floor(diffs.length * 0.05)], diffs[Math.floor(diffs.length * 0.95)]] : null };
}

function bootstrapVsZero(chain, exitKey, iters) {
  const list = posisi.R2.filter((p) => chain === 'gabungan' || p.chain === chain);
  if (!list.length) return { n: 0, pointMean: null, ci90: null };
  const byDay = new Map();
  for (const p of list) { const day = new Date(p.pada).toISOString().slice(0, 10); (byDay.get(day) ?? byDay.set(day, []).get(day)).push(p[exitKey].netPct); }
  const days = [...byDay.keys()];
  const means = [];
  for (let it = 0; it < iters; it++) {
    const sample = [];
    for (let i = 0; i < days.length; i++) sample.push(...byDay.get(days[Math.floor(Math.random() * days.length)]));
    if (sample.length) means.push(sample.reduce((a, b) => a + b, 0) / sample.length);
  }
  means.sort((a, b) => a - b);
  const pointMean = list.reduce((a, p) => a + p[exitKey].netPct, 0) / list.length;
  return { n: list.length, nHari: days.length, pointMean, ci90: means.length ? [means[Math.floor(means.length * 0.05)], means[Math.floor(means.length * 0.95)]] : null };
}

const ITER = 1000;
const bootstrap = {};
for (const chain of [...CHAINS, 'gabungan']) {
  bootstrap[chain] = {
    'R2-N0_E3': bootstrapPaired(chain, 'E3', ITER),
    'R2-N0_ET': bootstrapPaired(chain, 'ET', ITER),
    'R2vs0_E3': bootstrapVsZero(chain, 'E3', ITER),
    'R2vs0_ET': bootstrapVsZero(chain, 'ET', ITER),
  };
}

// ---- 9) 5 contoh R2 terbaik & terburuk (x dari exit E3) ----
const r2Sorted = [...posisi.R2].sort((a, b) => b.E3.x - a.E3.x);
const contohTerbaik = r2Sorted.slice(0, 5).map((p) => ({ simbol: p.symbol, chain: p.chain, tanggalMasuk: new Date(p.pada).toISOString().slice(0, 10), x_E3: p.E3.x }));
const contohTerburuk = r2Sorted.slice(-5).reverse().map((p) => ({ simbol: p.symbol, chain: p.chain, tanggalMasuk: new Date(p.pada).toISOString().slice(0, 10), x_E3: p.E3.x }));

console.log(JSON.stringify({
  ringkasanData: {
    universe: universe.length, tanpaTokenRow: noToken, tanpaSnapshotEntryA: noEntryA, lolosDasar: tokens.length,
    pumpTercapai: nPump, zonaNadirTersentuh: nZona, nadirHidup24j: nHidup,
    pemicuR1: nR1, pemicuR2: nR2,
    nPosisi: { N0: posisi.N0.length, R1: posisi.R1.length, R2: posisi.R2.length },
    waktuTotalMs: Date.now() - t0,
  },
  laporan,
  bootstrap,
  contohR2: { terbaik: contohTerbaik, terburuk: contohTerburuk },
}, null, 2));
console.error('SELESAI, total waktu ms:', Date.now() - t0);
