// Backtest gaya trader "PROBE" (bt-probe.cjs) — turunan dari bt-conviction.cjs, TIDAK mengubah file asal
// (juga tidak menyentuh bt-kejar.cjs). Pertanyaan pemilik: apakah gaya "masuk kecil, potong cepat bila
// tak terkonfirmasi dalam 5 menit, tambah hanya pada runner" mengalahkan masuk-penuh-langsung pada kartu CONVICTION.
// Baca-saja, DB dibuka readonly. Logika kartu (evaluasiPemicu, dedup layakUlang, harga, RULES exit "c")
// DISALIN PERSIS dari bt-conviction.cjs supaya BASE di sini identik dengan exit c_tp3_nostop skrip asli.
//
// ATURAN DIKUNCI SEBELUM MELIHAT HASIL (jangan diubah setelah lihat angka):
// - BASE: masuk penuh ($5) di harga kartu, exit c (TP 3x tanpa stop, sama persis skrip asli).
// - P5: masuk 50% ($2.5) di kartu. Pada snapshot pertama >= 5 menit (dicari dalam jendela +-3 menit
//   dari titik cek; kalau tidak ada snapshot dalam jendela itu -> "tanpa data", diperlakukan sebagai
//   BASE (tahan) yaitu TIDAK jual TIDAK tambah, lanjut exit c dari harga masuk awal):
//     * harga < harga masuk -> jual semua (keluar sepenuhnya di harga saat itu)
//     * harga >= 1.15x harga masuk -> tambah 50% ($2.5 lagi) di harga saat itu
//     * di antaranya -> tahan tanpa tambah
//   Sisa posisi (baik nambah atau tidak) exit c pada SELURUH posisi memakai harga rata-rata
//   tertimbang-dolar sebagai basis TP 3x, dari titik cek sampai horizon 7 hari yang sama.
// - P10: identik P5 tapi titik cek 10 menit.
// - P5K: identik P5 tapi ambang keluar lebih longgar: harga < 0.9x (bukan < 1.0x).
// - Biaya: model biaya skrip asli per transaksi. FEE(x) asli = (x*0.9875^2*5 - 0.004)/5 - 1 untuk
//   1 beli + 1 jual @ $5 -> diturunkan jadi FEE_FACTOR=0.9875 per transaksi (mengalikan nilai yg
//   dipindah) + FIXED_PER_TX=0.002 per transaksi (0.004/2 transaksi asli). Diverifikasi aljabar:
//   dengan model umum ini, BASE (1 beli $5 + 1 jual) menghasilkan angka IDENTIK dengan FEE(x) asli.
//   "Tambah" = 1 transaksi beli tambahan dengan biaya yang sama.
'use strict';
const Database = require('better-sqlite3');
const db = new Database('/opt/memehunter/data/hunter.db', { readonly: true });

// ---- config conviction (identik bt-conviction.cjs) ----
const CFG = {
  chains: ['solana', 'robinhood'],
  kolBagus: new Set(['RugDalio','cryptochi3f_','SolSwizzle','Tsukikage','soby0x','loganlim_x','NotARandomUser','m0f0','sadcrissy','SpicyPeruvian_'].map(s=>s.toLowerCase())),
  jendelaHari: 14,
  minBeliAveraging: 3,
  averagingMaksPct: 50,
  konfluensiMenit: 30,
  minKolKonfluensi: 2,
  jedaKartuTokenMenit: 60,
};

const isBeli = (a) => /^(beli|buy)$/i.test(a.arah);
const isJual = (a) => /^(jual|sell)$/i.test(a.arah);

// ---- replikasi evaluasiPemicu (identik) ----
function evaluasiPemicu(alerts, baru, kolBagus, o) {
  const sebelum = alerts.filter((a) => a.pada <= baru.pada && a.id !== baru.id).sort((a, b) => a.pada - b.pada || a.id - b.id);
  const semua = [...sebelum, baru];
  const per = new Map();
  for (const a of semua) {
    const h = a.handle;
    const r = per.get(h) ?? { handle: h, nBeli: 0, nJual: 0, usd: 0, mcMaks: null, mcMin: null, bagus: kolBagus.has(h.toLowerCase()), pertama: a.pada };
    if (isBeli(a)) { r.nBeli++; r.usd += a.size_usd ?? 0; if (a.mcap_usd) { r.mcMaks = Math.max(r.mcMaks ?? 0, a.mcap_usd); r.mcMin = Math.min(r.mcMin ?? Infinity, a.mcap_usd); } }
    else if (isJual(a)) r.nJual++;
    per.set(h, r);
  }
  const out = { pemicu: [], kol: [...per.values()], nKolJendela: 0 };
  if (!isBeli(baru)) return out;
  const saya = sebelum.filter((a) => a.handle === baru.handle);
  const nBeliSaya = saya.filter(isBeli).length + 1, jualSaya = saya.some(isJual);
  const mcMaksSebelum = Math.max(0, ...saya.filter(isBeli).map((a) => a.mcap_usd ?? 0));
  if (nBeliSaya >= o.minBeliAveraging && !jualSaya && baru.mcap_usd && mcMaksSebelum && baru.mcap_usd <= mcMaksSebelum * (o.averagingMaksPct / 100)) {
    out.pemicu.push({ jenis: 'averaging' });
  }
  const batas = baru.pada - o.konfluensiMenit * 60000;
  const kolJendela = new Set(semua.filter((a) => isBeli(a) && a.pada >= batas).map((a) => a.handle));
  out.nKolJendela = kolJendela.size;
  const barusMasuk = !saya.some((a) => isBeli(a) && a.pada >= batas);
  if (kolJendela.size >= o.minKolKonfluensi && barusMasuk) {
    out.pemicu.push({ jenis: 'konfluensi' });
  }
  if (kolBagus.has(baru.handle.toLowerCase()) && nBeliSaya === 3 && !jualSaya) {
    out.pemicu.push({ jenis: 'kolBagus' });
  }
  return out;
}

// ---- 1) kumpulkan alert per (chain,ca), urut waktu (identik) ----
const semuaAlert = db.prepare(
  `SELECT id, pada, handle, arah, chain, ca, symbol, size_usd, mcap_usd FROM kol_alert
   WHERE chain IN ('solana','robinhood') AND ca IS NOT NULL AND handle IS NOT NULL ORDER BY pada, id`
).all();
const grup = new Map();
for (const a of semuaAlert) { const k = a.chain + '|' + a.ca; (grup.get(k) ?? grup.set(k, []).get(k)).push(a); }

// ---- 2) evaluasi pemicu + dedup kartu (identik) ----
const kartu = [];
for (const [kunci, arr] of grup) {
  let terakhir = null;
  for (const a of arr) {
    if (!isBeli(a)) continue;
    const batas = a.pada - CFG.jendelaHari * 86400000;
    const window = arr.filter((x) => x.pada >= batas);
    const h = evaluasiPemicu(window, a, CFG.kolBagus, CFG);
    if (!h.pemicu.length) continue;
    const averaging = h.pemicu.find((p) => p.jenis === 'averaging');
    const layakUlang = !terakhir || (a.pada - terakhir.pada) >= CFG.jedaKartuTokenMenit * 60000 || h.nKolJendela > terakhir.nKol
      || (averaging && a.mcap_usd && (terakhir.mcAvg === null || a.mcap_usd <= terakhir.mcAvg * 0.7));
    if (!layakUlang) continue;
    kartu.push({ chain: a.chain, ca: a.ca, pada: a.pada, handle: a.handle, mcap_usd: a.mcap_usd, jenis: h.pemicu.map((p) => p.jenis) });
    terakhir = { pada: a.pada, nKol: h.nKolJendela, mcAvg: averaging ? a.mcap_usd : (terakhir ? terakhir.mcAvg : null) };
  }
}
console.error('total kartu (event) setelah dedup:', kartu.length);

// ---- 3) harga: token_snapshots (identik bt-conviction.cjs) ----
const tokStmt = db.prepare('SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)');
const entryStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1');
const pathStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');

const HORIZON = 7 * 86400000;
const events = [];
let noToken = 0, noEntry = 0, truncated = 0;
for (const k of kartu) {
  const t = tokStmt.get(k.chain, k.ca);
  if (!t) { noToken++; continue; }
  const entryRow = entryStmt.get(t.id, k.pada + 2 * 60000);
  if (!entryRow) { noEntry++; continue; }
  const entry = entryRow.price_usd;
  const path = pathStmt.all(t.id, entryRow.ts, k.pada + HORIZON);
  if (!path.length) { noEntry++; continue; }
  const lastTs = path[path.length - 1].ts;
  const trunc = lastTs < k.pada + HORIZON - 3600000;
  if (trunc) truncated++;
  events.push({ ...k, entry, entryTs: entryRow.ts, path, trunc });
}
console.error('event dgn token', kartu.length - noToken, '| tanpa token row:', noToken, '| tanpa snapshot entry/path:', noEntry, '| horizon 7h terpotong:', truncated);

// ---- 3b) cek kerapatan snapshot nyata 0-30 menit setelah entry (sebelum desain titik cek 5/10 mnt) ----
function kerapatan(evList) {
  const gaps = [];
  for (const ev of evList) {
    const sub = ev.path.filter((r) => r.ts >= ev.entryTs && r.ts <= ev.entryTs + 30 * 60000);
    for (let i = 1; i < sub.length; i++) gaps.push((sub[i].ts - sub[i - 1].ts) / 1000);
  }
  gaps.sort((a, b) => a - b);
  const n = gaps.length;
  if (!n) return { nGap: 0, median: null };
  const median = n % 2 ? gaps[(n - 1) / 2] : (gaps[n / 2 - 1] + gaps[n / 2]) / 2;
  return { nGap: n, median };
}
const kerapatanGlobal = kerapatan(events);
const kerapatanPerChain = {};
for (const chain of ['solana', 'robinhood']) kerapatanPerChain[chain] = kerapatan(events.filter((e) => e.chain === chain));
console.error('kerapatan snapshot 0-30mnt setelah entry: median (detik) global=', kerapatanGlobal.median, 'nGap=', kerapatanGlobal.nGap, JSON.stringify(kerapatanPerChain));

// ---- 4) biaya (identik asal) + model umum per-transaksi diturunkan darinya ----
const FEE = (x) => (x * 0.9875 * 0.9875 * 5 - 0.004) / 5 - 1; // formula asli, dipakai utk BASE
const FEE_FACTOR = 0.9875; // haircut per transaksi (berlaku di sisi beli maupun jual)
const FIXED_PER_TX = 0.002; // 0.004 asli / 2 transaksi (beli+jual) = biaya tetap per transaksi

function simRuleSingle(path, entry, tp, stopOn) {
  for (const row of path) {
    const m = row.price_usd / entry;
    if (stopOn && m <= 0.5) return { x: 0.5, cara: 'stop' };
    if (m >= tp) return { x: tp, cara: 'tp' };
  }
  const close = path[path.length - 1].price_usd / entry;
  return { x: close, cara: 'close7h' };
}

// BASE: identik skrip asli, exit c (TP 3x, tanpa stop)
function hitungBase(ev) {
  const { x } = simRuleSingle(ev.path, ev.entry, 3, false);
  const netPct = FEE(x);
  return { netUSD: netPct * 5, netPct, investedUSD: 5 };
}

// cari snapshot terdekat target menit setelah entry, dalam jendela +-3 menit. null bila tak ada.
function cariCek(path, entryTs, targetMenit) {
  const lo = entryTs + (targetMenit - 3) * 60000;
  const hi = entryTs + (targetMenit + 3) * 60000;
  const target = entryTs + targetMenit * 60000;
  let best = null, bestDiff = Infinity;
  for (const row of path) {
    if (row.ts < lo) continue;
    if (row.ts > hi) break; // path terurut ts ASC
    const diff = Math.abs(row.ts - target);
    if (diff < bestDiff) { bestDiff = diff; best = row; }
  }
  return best;
}

// strategi PROBE generik: targetMenit (5/10), ambangKeluar (kelipatan dari entry, mis 1.0 atau 0.9), ambangTambah (1.15)
function hitungProbe(ev, targetMenit, ambangKeluar, ambangTambah) {
  const u1 = 2.5;
  const cek = cariCek(ev.path, ev.entryTs, targetMenit);
  if (!cek) {
    // tanpa data -> perlakukan sebagai BASE (tahan): tidak jual, tidak tambah, lanjut exit c dari entry awal, posisi tetap 50%
    const { x } = simRuleSingle(ev.path, ev.entry, 3, false);
    const finalPrice = ev.entry * x;
    const shares1 = (u1 * FEE_FACTOR) / ev.entry;
    const proceeds = shares1 * finalPrice * FEE_FACTOR;
    const cost = FIXED_PER_TX * 2; // beli + jual
    const netUSD = proceeds - cost - u1;
    return { netUSD, netPct: netUSD / u1, investedUSD: u1, tanpaData: true, cara: 'tanpa_data_tahan' };
  }
  const hargaCek = cek.price_usd;
  if (hargaCek < ambangKeluar * ev.entry) {
    // keluar sepenuhnya di harga cek
    const shares1 = (u1 * FEE_FACTOR) / ev.entry;
    const proceeds = shares1 * hargaCek * FEE_FACTOR;
    const cost = FIXED_PER_TX * 2; // beli + jual
    const netUSD = proceeds - cost - u1;
    return { netUSD, netPct: netUSD / u1, investedUSD: u1, tanpaData: false, cara: 'potong@' + targetMenit };
  }
  const subPath = ev.path.filter((r) => r.ts >= cek.ts);
  if (hargaCek >= ambangTambah * ev.entry) {
    // tambah 50% di harga cek
    const u2 = 2.5;
    const avgEntry = (u1 * ev.entry + u2 * hargaCek) / (u1 + u2);
    const { x } = simRuleSingle(subPath, avgEntry, 3, false);
    const finalPrice = avgEntry * x;
    const shares1 = (u1 * FEE_FACTOR) / ev.entry;
    const shares2 = (u2 * FEE_FACTOR) / hargaCek;
    const totalShares = shares1 + shares2;
    const proceeds = totalShares * finalPrice * FEE_FACTOR;
    const cost = FIXED_PER_TX * 3; // beli1 + beli2(tambah) + jual
    const investedUSD = u1 + u2;
    const netUSD = proceeds - cost - investedUSD;
    return { netUSD, netPct: netUSD / investedUSD, investedUSD, tanpaData: false, cara: 'tambah@' + targetMenit };
  }
  // di antaranya: tahan tanpa tambah
  const { x } = simRuleSingle(subPath, ev.entry, 3, false);
  const finalPrice = ev.entry * x;
  const shares1 = (u1 * FEE_FACTOR) / ev.entry;
  const proceeds = shares1 * finalPrice * FEE_FACTOR;
  const cost = FIXED_PER_TX * 2; // beli + jual
  const netUSD = proceeds - cost - u1;
  return { netUSD, netPct: netUSD / u1, investedUSD: u1, tanpaData: false, cara: 'tahan@' + targetMenit };
}

const STRATEGI = {
  BASE: (ev) => hitungBase(ev),
  P5: (ev) => hitungProbe(ev, 5, 1.0, 1.15),
  P10: (ev) => hitungProbe(ev, 10, 1.0, 1.15),
  P5K: (ev) => hitungProbe(ev, 5, 0.9, 1.15),
};

// hitung sekali per event per strategi (dipakai berulang di agregasi & bootstrap)
for (const ev of events) {
  ev.hasil = {};
  for (const [nama, fn] of Object.entries(STRATEGI)) ev.hasil[nama] = fn(ev);
}
const tanpaDataCount = { global: {} };
for (const nama of ['P5', 'P10', 'P5K']) {
  tanpaDataCount.global[nama] = events.filter((e) => e.hasil[nama].tanpaData).length;
}
const tanpaDataPerChain = {};
for (const chain of ['solana', 'robinhood']) {
  tanpaDataPerChain[chain] = {};
  for (const nama of ['P5', 'P10', 'P5K']) {
    tanpaDataPerChain[chain][nama] = events.filter((e) => e.chain === chain && e.hasil[nama].tanpaData).length;
  }
}
console.error('tanpa data (jendela cek kosong):', JSON.stringify(tanpaDataCount.global), JSON.stringify(tanpaDataPerChain));

// ---- 5) agregasi per chain / semua-matang / split waktu ----
function ringkasStrategi(evList, nama) {
  const n = evList.length;
  if (!n) return { n: 0 };
  const arr = evList.map((e) => e.hasil[nama]);
  const totalUSD = arr.reduce((a, b) => a + b.netUSD, 0);
  const meanPct = arr.reduce((a, b) => a + b.netPct, 0) / n;
  const win = arr.filter((b) => b.netUSD > 0).length / n;
  const sortedByUSD = [...arr].sort((a, b) => b.netUSD - a.netUSD);
  const tanpa2 = sortedByUSD.slice(2).reduce((a, b) => a + b.netUSD, 0);
  const losing = arr.filter((b) => b.netUSD < 0);
  const rugiRataPct = losing.length ? losing.reduce((a, b) => a + b.netPct, 0) / losing.length : null;
  return { n, totalUSD, meanPct, win, pnlTanpa2TerbaikUSD: tanpa2, rugiRataPosisiRugiPct: rugiRataPct, nTanpaData: evList.filter((e) => e.hasil[nama].tanpaData).length };
}

function ringkasSemuaStrategi(evList) {
  const out = {};
  for (const nama of Object.keys(STRATEGI)) out[nama] = ringkasStrategi(evList, nama);
  return out;
}

const PERIODE = [
  { nama: '3-13Sep', tes: (e) => { const d = new Date(e.pada).toISOString().slice(0, 10); return d >= '2026-09-03' && d <= '2026-09-13'; } },
  { nama: '14-24Sep', tes: (e) => { const d = new Date(e.pada).toISOString().slice(0, 10); return d >= '2026-09-14' && d <= '2026-09-24'; } },
];

function laporanChain(evList) {
  const matang = evList.filter((e) => !e.trunc);
  const out = { semua: ringkasSemuaStrategi(evList), matang: ringkasSemuaStrategi(matang), perPeriode: {} };
  for (const p of PERIODE) {
    const sub = evList.filter(p.tes);
    const subMatang = sub.filter((e) => !e.trunc);
    out.perPeriode[p.nama] = { semua: ringkasSemuaStrategi(sub), matang: ringkasSemuaStrategi(subMatang) };
  }
  return out;
}

const laporan = {};
for (const chain of ['solana', 'robinhood']) laporan[chain] = laporanChain(events.filter((e) => e.chain === chain));

// ---- 6) bootstrap per HARI (1000x), CI90% selisih P5-BASE per chain (dataset "semua") ----
function bootstrapP5MinusBase(evList, iters) {
  const byDay = new Map();
  for (const e of evList) {
    const day = new Date(e.pada).toISOString().slice(0, 10);
    (byDay.get(day) ?? byDay.set(day, []).get(day)).push(e);
  }
  const days = [...byDay.keys()];
  if (!days.length) return null;
  const diffs = [];
  for (let it = 0; it < iters; it++) {
    const sample = [];
    for (let i = 0; i < days.length; i++) sample.push(...byDay.get(days[Math.floor(Math.random() * days.length)]));
    if (!sample.length) continue;
    const meanP5 = sample.reduce((a, e) => a + e.hasil.P5.netPct, 0) / sample.length;
    const meanBase = sample.reduce((a, e) => a + e.hasil.BASE.netPct, 0) / sample.length;
    diffs.push(meanP5 - meanBase);
  }
  diffs.sort((a, b) => a - b);
  const pointMeanP5 = evList.reduce((a, e) => a + e.hasil.P5.netPct, 0) / evList.length;
  const pointMeanBase = evList.reduce((a, e) => a + e.hasil.BASE.netPct, 0) / evList.length;
  return {
    nHari: days.length, nIter: diffs.length,
    pointDiff: pointMeanP5 - pointMeanBase,
    ci90: diffs.length ? [diffs[Math.floor(diffs.length * 0.05)], diffs[Math.floor(diffs.length * 0.95)]] : null,
  };
}

const ITER = 1000;
const bootstrap = {};
for (const chain of ['solana', 'robinhood']) bootstrap[chain] = bootstrapP5MinusBase(events.filter((e) => e.chain === chain), ITER);

console.log(JSON.stringify({
  ringkasanData: { totalKartu: kartu.length, tanpaTokenRow: noToken, tanpaSnapshot: noEntry, event: events.length, horizonTerpotong: truncated, matang: events.filter((e) => !e.trunc).length },
  kerapatanSnapshot: { global: kerapatanGlobal, perChain: kerapatanPerChain },
  tanpaData: { global: tanpaDataCount.global, perChain: tanpaDataPerChain },
  laporan,
  bootstrap,
}, null, 2));
