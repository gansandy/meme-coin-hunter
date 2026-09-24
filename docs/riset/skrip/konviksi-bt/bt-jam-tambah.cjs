// bt-jam-tambah.cjs — lanjutan konviksi-bt: (a) pola JAM kartu (WIB) pada exit c, (b) varian ADD60
// (masuk hanya bila ada beli susulan dlm 60 menit). DISALIN dari bt-conviction.cjs/bt-koljual.cjs
// (evaluasiPemicu, dedup kartu, path harga, FEE) — TIDAK mengubah skrip asal apa pun. Baca-saja, DB readonly.
//
// ATURAN DIKUNCI SEBELUM MELIHAT HASIL (jangan diubah setelah lihat angka):
// (a) JAM: kelompokkan hasil exit c (TP3x tanpa stop, PERSIS 'c_tp3_nostop' bt-conviction.cjs) per jam
//     kartu WIB (UTC+7), 4 blok: 06-12,12-18,18-24,00-06. Per chain, semua & matang: n, rata2%, winrate,
//     tanpa2terbaik. Tambahan uji hipotesis trader BSC "token terbaik 22:00-08:00 (jam China 21-07 WIB)":
//     blok 21-07 WIB vs 07-21 WIB, bootstrap per HARI(WIB, resample hari dgn penggantian) CI90% selisih
//     (21-07 minus 07-21) per chain, dataset "semua".
// (b) ADD60: masuk HANYA bila dlm 60 menit setelah kartu ADA alert BELI lagi pada token yg sama dari
//     handle mana pun (baik KOL pembeli kartu yg menambah, atau KOL baru = konfluensi bertambah — kedua
//     kasus sama-sama "alert beli susulan"). Harga masuk = snapshot pertama >=2 menit setelah alert beli
//     susulan itu (latensi realistis). Exit c (TP3x tanpa stop) dari harga masuk itu, horizon TETAP
//     pada_kartu+7hari (sama seperti skrip asli — tidak diperpanjang). Kartu TANPA beli susulan dlm 60
//     menit = TIDAK MASUK (dihitung jumlahnya, dipisah dari yg ada beli susulan tapi tanpa snapshot valid
//     sesudah latensi, yg juga tidak dimasukkan ke ADD60).
//     Banding TIGA angka per potongan data: BASE-semua (SEMUA kartu, exit di kartu — utk konteks),
//     BASE-subset (HANYA kartu yg py beli susulan valid, exit di kartu — mengisolasi efek SELEKSI vs
//     BASE-semua), ADD60 (subset SAMA dgn BASE-subset, tapi exit di harga susulan — mengisolasi efek
//     HARGA MASUK vs BASE-subset). Per chain, split waktu 3-13 Sep vs 14-24 Sep (tanggal UTC kartu, sama
//     konvensi bt-koljual.cjs/bt-probe.cjs), bootstrap per HARI(WIB) CI90% (ADD60 - BASE-subset).
// - "Hari" utk SEMUA bootstrap di skrip ini = tanggal kalender WIB kartu (konsisten dgn tema jam WIB).
// - Biaya: FEE(x) asli PERSIS bt-conviction.cjs (1 beli + 1 jual @$5) — dipakai apa adanya utk BASE
//   maupun ADD60 (keduanya tetap transaksi tunggal: 1 beli + 1 jual), tidak perlu model per-transaksi.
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

// ---- 4) biaya & exit c (identik bt-conviction.cjs) ----
const FEE = (x) => (x * 0.9875 * 0.9875 * 5 - 0.004) / 5 - 1;
function simRuleSingle(path, entry, tp, stopOn) {
  for (const row of path) {
    const m = row.price_usd / entry;
    if (stopOn && m <= 0.5) return { x: 0.5, cara: 'stop' };
    if (m >= tp) return { x: tp, cara: 'tp' };
  }
  const close = path[path.length - 1].price_usd / entry;
  return { x: close, cara: 'close7h' };
}
function exitCNet(path, entry) { const { x } = simRuleSingle(path, entry, 3, false); return FEE(x); }

for (const ev of events) ev.base = exitCNet(ev.path, ev.entry);

function ringkas(arr) {
  const n = arr.length;
  if (!n) return { n: 0 };
  const mean = arr.reduce((a, b) => a + b, 0) / n;
  const win = arr.filter((x) => x > 0).length / n;
  let meanTanpa2 = mean;
  if (n > 2) { const s = [...arr].sort((a, b) => a - b); s.splice(n - 2, 2); meanTanpa2 = s.reduce((a, b) => a + b, 0) / s.length; }
  return { n, mean, win, meanTanpa2 };
}

// ==================================================================================
// (a) JAM WIB
// ==================================================================================
function jamWIB(pada) { return new Date(pada + 7 * 3600000).getUTCHours(); }
function wibDate(pada) { return new Date(pada + 7 * 3600000).toISOString().slice(0, 10); }
function blok4(jam) { if (jam >= 6 && jam < 12) return '06-12'; if (jam >= 12 && jam < 18) return '12-18'; if (jam >= 18 && jam < 24) return '18-24'; return '00-06'; }
function blok2(jam) { return (jam >= 21 || jam < 7) ? '21-07' : '07-21'; }

function laporanJam(evList) {
  function per(list) {
    const b4 = {};
    for (const b of ['06-12', '12-18', '18-24', '00-06']) b4[b] = ringkas(list.filter((e) => blok4(jamWIB(e.pada)) === b).map((e) => e.base));
    const b2 = {};
    for (const b of ['21-07', '07-21']) b2[b] = ringkas(list.filter((e) => blok2(jamWIB(e.pada)) === b).map((e) => e.base));
    return { blok4: b4, blok2: b2 };
  }
  const matang = evList.filter((e) => !e.trunc);
  return { semua: per(evList), matang: per(matang) };
}

function bootstrapBlok2(evList, iters) {
  const byDay = new Map();
  for (const e of evList) { const d = wibDate(e.pada); (byDay.get(d) ?? byDay.set(d, []).get(d)).push(e); }
  const days = [...byDay.keys()];
  if (!days.length) return null;
  const diffs = [];
  for (let it = 0; it < iters; it++) {
    const sample = [];
    for (let i = 0; i < days.length; i++) sample.push(...byDay.get(days[Math.floor(Math.random() * days.length)]));
    const g21 = sample.filter((e) => blok2(jamWIB(e.pada)) === '21-07');
    const g07 = sample.filter((e) => blok2(jamWIB(e.pada)) === '07-21');
    if (!g21.length || !g07.length) continue;
    const m21 = g21.reduce((a, e) => a + e.base, 0) / g21.length;
    const m07 = g07.reduce((a, e) => a + e.base, 0) / g07.length;
    diffs.push(m21 - m07);
  }
  diffs.sort((a, b) => a - b);
  const G21 = evList.filter((e) => blok2(jamWIB(e.pada)) === '21-07');
  const G07 = evList.filter((e) => blok2(jamWIB(e.pada)) === '07-21');
  const point = (G21.length && G07.length) ? (G21.reduce((a, e) => a + e.base, 0) / G21.length) - (G07.reduce((a, e) => a + e.base, 0) / G07.length) : null;
  return {
    nHari: days.length, nIter: diffs.length, n21_07: G21.length, n07_21: G07.length,
    pointDiff: point, ci90: diffs.length ? [diffs[Math.floor(diffs.length * 0.05)], diffs[Math.floor(diffs.length * 0.95)]] : null,
  };
}

const laporanJamPerChain = {}, bootstrapJamPerChain = {};
for (const chain of ['solana', 'robinhood']) {
  const evc = events.filter((e) => e.chain === chain);
  laporanJamPerChain[chain] = laporanJam(evc);
  bootstrapJamPerChain[chain] = bootstrapBlok2(evc, 1000);
}

// ==================================================================================
// (b) ADD60
// ==================================================================================
const LATENSI = 2 * 60000;
const ADD_WINDOW = 60 * 60000;
function snapSetelah(path, targetTs) { for (const row of path) { if (row.ts >= targetTs) return row; } return null; }

let nTanpaBeliSusulanGlobal = 0, nBeliSusulanTanpaSnapGlobal = 0, nAdd60ValidGlobal = 0;
for (const ev of events) {
  const key = ev.chain + '|' + ev.ca;
  const semua = grup.get(key) || [];
  const addBuy = semua.find((a) => isBeli(a) && a.pada > ev.pada && a.pada <= ev.pada + ADD_WINDOW);
  if (!addBuy) { ev.addBuy = null; ev.add60 = null; nTanpaBeliSusulanGlobal++; continue; }
  ev.addBuy = addBuy;
  const snap = snapSetelah(ev.path, addBuy.pada + LATENSI);
  if (!snap) { ev.add60 = null; nBeliSusulanTanpaSnapGlobal++; continue; }
  const subPath = ev.path.filter((r) => r.ts >= snap.ts);
  ev.add60 = { net: exitCNet(subPath, snap.price_usd), entryTs: snap.ts, entryPrice: snap.price_usd, addBuyTs: addBuy.pada };
  nAdd60ValidGlobal++;
}
console.error('ADD60: tanpa beli susulan dlm 60mnt:', nTanpaBeliSusulanGlobal, '| ada beli susulan tanpa snapshot valid:', nBeliSusulanTanpaSnapGlobal, '| ADD60 valid:', nAdd60ValidGlobal);

function ringkasArr(arr) {
  const n = arr.length;
  if (!n) return { n: 0 };
  const mean = arr.reduce((a, b) => a + b, 0) / n;
  const win = arr.filter((x) => x > 0).length / n;
  return { n, mean, win };
}

function laporanAdd(evList) {
  const withAdd = evList.filter((e) => e.addBuy && e.add60);
  const noAdd = evList.filter((e) => !e.addBuy).length;
  const addNoSnap = evList.filter((e) => e.addBuy && !e.add60).length;
  return {
    nTotal: evList.length, nTanpaBeliSusulan: noAdd, nBeliSusulanTanpaSnapshot: addNoSnap, nAdd60Valid: withAdd.length,
    baseSemuaKartu: ringkasArr(evList.map((e) => e.base)),
    baseSubsetSama: ringkasArr(withAdd.map((e) => e.base)),
    add60: ringkasArr(withAdd.map((e) => e.add60.net)),
  };
}

function bootstrapAdd(withAddList, iters) {
  const byDay = new Map();
  for (const e of withAddList) { const d = wibDate(e.pada); (byDay.get(d) ?? byDay.set(d, []).get(d)).push(e); }
  const days = [...byDay.keys()];
  if (!days.length) return null;
  const diffs = [];
  for (let it = 0; it < iters; it++) {
    const sample = [];
    for (let i = 0; i < days.length; i++) sample.push(...byDay.get(days[Math.floor(Math.random() * days.length)]));
    if (!sample.length) continue;
    const mA = sample.reduce((a, e) => a + e.add60.net, 0) / sample.length;
    const mB = sample.reduce((a, e) => a + e.base, 0) / sample.length;
    diffs.push(mA - mB);
  }
  diffs.sort((a, b) => a - b);
  const pointA = withAddList.reduce((a, e) => a + e.add60.net, 0) / withAddList.length;
  const pointB = withAddList.reduce((a, e) => a + e.base, 0) / withAddList.length;
  return {
    nHari: days.length, nIter: diffs.length, n: withAddList.length,
    pointDiff: pointA - pointB, ci90: diffs.length ? [diffs[Math.floor(diffs.length * 0.05)], diffs[Math.floor(diffs.length * 0.95)]] : null,
  };
}

const PERIODE = [
  { nama: '3-13Sep', tes: (e) => { const d = new Date(e.pada).toISOString().slice(0, 10); return d >= '2026-09-03' && d <= '2026-09-13'; } },
  { nama: '14-24Sep', tes: (e) => { const d = new Date(e.pada).toISOString().slice(0, 10); return d >= '2026-09-14' && d <= '2026-09-24'; } },
];

const laporanAddPerChain = {}, bootstrapAddPerChain = {};
for (const chain of ['solana', 'robinhood']) {
  const evc = events.filter((e) => e.chain === chain);
  laporanAddPerChain[chain] = { keseluruhan: laporanAdd(evc), perPeriode: {} };
  bootstrapAddPerChain[chain] = { perPeriode: {} };
  for (const p of PERIODE) {
    const sub = evc.filter(p.tes);
    laporanAddPerChain[chain].perPeriode[p.nama] = laporanAdd(sub);
    const withAdd = sub.filter((e) => e.addBuy && e.add60);
    bootstrapAddPerChain[chain].perPeriode[p.nama] = bootstrapAdd(withAdd, 1000);
  }
}

console.log(JSON.stringify({
  ringkasanData: { totalKartu: kartu.length, tanpaTokenRow: noToken, tanpaSnapshot: noEntry, event: events.length, horizonTerpotong: truncated, matang: events.filter((e) => !e.trunc).length },
  jam: { laporan: laporanJamPerChain, bootstrapBlok21_07_vs_07_21: bootstrapJamPerChain },
  add60: { laporan: laporanAddPerChain, bootstrapAdd60MinusBaseSubset: bootstrapAddPerChain },
}, null, 2));
