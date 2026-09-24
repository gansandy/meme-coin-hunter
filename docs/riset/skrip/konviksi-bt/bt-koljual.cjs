// Backtest EXIT "ikut keluar saat KOL pemicu kartu menjual" (bt-koljual.cjs) — turunan dari
// bt-conviction.cjs, TIDAK mengubah file asal (juga tidak menyentuh bt-kejar.cjs/bt-probe.cjs).
// Pertanyaan pemilik: pada kartu CONVICTION, apakah keluar mengikuti alert JUAL dari KOL yang tadinya
// memicu/ikut membeli kartu itu mengalahkan exit BASE (TP 3x tanpa stop, exit c persis skrip asli).
// Baca-saja, DB dibuka readonly. Logika kartu (evaluasiPemicu, dedup layakUlang, harga entry/path)
// DISALIN PERSIS dari bt-conviction.cjs. Cara membaca token_snapshots berindeks (token_id,ts) tanpa
// look-ahead & model biaya per-transaksi diambil dari pola bt-probe.cjs/bt-kejar.cjs.
//
// ATURAN DIKUNCI SEBELUM MELIHAT HASIL (jangan diubah setelah lihat angka):
// - BASE: exit c (TP 3x tanpa stop), PERSIS skrip asli.
// - J1: seperti BASE, TETAPI begitu ADA alert JUAL dari salah satu KOL yang ikut memicu/beli dalam
//   jendela kartu (KOL di daftar h.kol dengan beli sebelum kartu, dari evaluasiPemicu) SETELAH waktu
//   kartu -> jual SELURUH sisa posisi di harga snapshot pertama >= 2 menit setelah alert jual itu
//   (latensi realistis). Bila alert jual TIDAK ada dalam horizon 7 hari, atau tak ada snapshot sesudah
//   latensi -> lanjut aturan BASE penuh.
// - J50: jual seluruh sisa hanya bila >=50% KOL pembeli kartu (dari h.kol, nBeli>0) sudah mengirim
//   alert jual (dihitung KOL unik, kumulatif menurut waktu); dieksekusi di snapshot pertama >=2 menit
//   setelah alert yang MENYEBABKAN ambang itu tercapai. Sama seperti J1, tanpa alert cukup -> BASE.
// - JH: jual SETENGAH sisa posisi pada alert jual KOL PERTAMA (trigger sama seperti J1, dieksekusi
//   dgn latensi 2 menit sama), SISANYA lanjut aturan BASE (mengikuti hasil xBase apa adanya - konsisten
//   karena TP xBase, jika ada, baru terjadi pada/​setelah titik itu di cabang ini; lihat catatan di bawah).
// - Untuk KETIGA varian J: TP 3x yang tercapai LEBIH DULU (ts TP < ts eksekusi jual-KOL) tetap berlaku
//   dan menutup SELURUH posisi di TP -> variant = BASE pada kasus itu ("urut waktu").
// - Biaya: model per-transaksi (diverifikasi setara FEE(x) asli utk 1 beli+1 jual) dari bt-probe.cjs:
//   FEE_FACTOR=0.9875 haircut per transaksi (beli/jual), FIXED_PER_TX=0.002 per transaksi. JH melakukan
//   1 beli + 2 jual (3 transaksi); BASE/J1/J50 selalu 1 beli + 1 jual (2 transaksi, biaya = FEE(x) asli).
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

// ---- replikasi evaluasiPemicu (identik bt-conviction.cjs) ----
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
  `SELECT id, pada, handle, arah, chain, ca, symbol, size_usd, mcap_usd, harga FROM kol_alert
   WHERE chain IN ('solana','robinhood') AND ca IS NOT NULL AND handle IS NOT NULL ORDER BY pada, id`
).all();
const grup = new Map();
for (const a of semuaAlert) { const k = a.chain + '|' + a.ca; (grup.get(k) ?? grup.set(k, []).get(k)).push(a); }

// ---- 2) evaluasi pemicu + dedup kartu (identik), TAMBAH: simpan kolPembeli (h.kol dgn nBeli>0) ----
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
    const kolPembeli = h.kol.filter((r) => r.nBeli > 0).map((r) => r.handle.toLowerCase());
    kartu.push({ chain: a.chain, ca: a.ca, pada: a.pada, handle: a.handle, mcap_usd: a.mcap_usd, jenis: h.pemicu.map((p) => p.jenis), kolPembeli });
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

// ---- 4) cari alert JUAL dari kolPembeli, SETELAH waktu kartu, dalam horizon 7 hari (tanpa look-ahead: hanya pakai alert & snapshot yg tercatat setelah pada kartu) ----
const LATENSI = 2 * 60000;
for (const ev of events) {
  const key = ev.chain + '|' + ev.ca;
  const semua = grup.get(key) || [];
  const kolSet = new Set(ev.kolPembeli);
  const jualCandidates = semua.filter((a) => isJual(a) && a.pada > ev.pada && a.pada <= ev.pada + HORIZON && kolSet.has(a.handle.toLowerCase()))
    .sort((a, b) => a.pada - b.pada || a.id - b.id);
  ev.jualCandidates = jualCandidates;

  // trigger J1/JH: alert jual pertama dari kolPembeli manapun
  ev.j1Ts = jualCandidates.length ? jualCandidates[0].pada : null;
  ev.j1Alert = jualCandidates.length ? jualCandidates[0] : null;

  // trigger J50: kumulatif KOL unik jual >= 50% dari |kolPembeli|
  const nKol = kolSet.size;
  ev.j50Ts = null;
  if (nKol > 0) {
    const sudahJual = new Set();
    for (const a of jualCandidates) {
      sudahJual.add(a.handle.toLowerCase());
      if (sudahJual.size / nKol >= 0.5) { ev.j50Ts = a.pada; break; }
    }
  }
}

// cari snapshot pertama dgn ts >= target, di dalam path event (sudah terurut ASC, tanpa look-ahead: path hanya berisi data >= entryTs)
function snapSetelah(path, targetTs) {
  for (const row of path) { if (row.ts >= targetTs) return row; }
  return null;
}
// snapshot terdekat ke target (dipakai utk statistik deskriptif +60 mnt, jendela +-5 mnt)
function snapTerdekat(path, targetTs, windowMs) {
  let best = null, bestDiff = Infinity;
  for (const row of path) {
    const diff = row.ts - targetTs;
    if (diff < -windowMs) continue;
    if (diff > windowMs) break;
    if (Math.abs(diff) < bestDiff) { bestDiff = Math.abs(diff); best = row; }
  }
  return best;
}

// ---- 5) simulasi exit BASE dgn ts TP (utk banding "urut waktu" dgn eksekusi jual-KOL) ----
function simRuleSingleTs(path, entry, tp) {
  for (const row of path) {
    const m = row.price_usd / entry;
    if (m >= tp) return { x: tp, cara: 'tp', ts: row.ts };
  }
  const last = path[path.length - 1];
  return { x: last.price_usd / entry, cara: 'close7h', ts: last.ts };
}

// ---- 6) biaya per-transaksi (identik model bt-probe.cjs, diverifikasi setara FEE(x) asli utk 2 tx) ----
const FEE_FACTOR = 0.9875;
const FIXED_PER_TX = 0.002;
const U = 5; // posisi $5, sama seperti skrip asli
function netDariLegs(legs) { // legs: [{frac, price}], selalu 1 leg beli di depan
  const shares = (U * FEE_FACTOR) / legs.entry;
  let proceeds = 0;
  for (const leg of legs.sells) proceeds += leg.frac * shares * leg.price * FEE_FACTOR;
  const nTx = 1 + legs.sells.length;
  const cost = FIXED_PER_TX * nTx;
  const netUSD = proceeds - cost - U;
  return { netUSD, netPct: netUSD / U };
}

for (const ev of events) {
  const base = simRuleSingleTs(ev.path, ev.entry, 3);
  ev.base = { ...netDariLegs({ entry: ev.entry, sells: [{ frac: 1, price: ev.entry * base.x }] }), cara: base.cara, x: base.x };
  const tpTs = base.cara === 'tp' ? base.ts : Infinity;

  // J1: full exit di eksekusi jual pertama, kalau lebih dulu dari TP
  let execJ1 = null;
  if (ev.j1Ts !== null) execJ1 = snapSetelah(ev.path, ev.j1Ts + LATENSI);
  if (execJ1 && execJ1.ts < tpTs) {
    ev.J1 = { ...netDariLegs({ entry: ev.entry, sells: [{ frac: 1, price: execJ1.price_usd }] }), cara: 'jualKol', x: execJ1.price_usd / ev.entry, triggered: true };
  } else {
    ev.J1 = { ...ev.base, triggered: false };
  }

  // J50: full exit saat ambang 50% KOL jual tercapai, kalau lebih dulu dari TP
  let execJ50 = null;
  if (ev.j50Ts !== null) execJ50 = snapSetelah(ev.path, ev.j50Ts + LATENSI);
  if (execJ50 && execJ50.ts < tpTs) {
    ev.J50 = { ...netDariLegs({ entry: ev.entry, sells: [{ frac: 1, price: execJ50.price_usd }] }), cara: 'jualKol50', x: execJ50.price_usd / ev.entry, triggered: true };
  } else {
    ev.J50 = { ...ev.base, triggered: false };
  }

  // JH: separuh exit di eksekusi jual pertama (kalau lebih dulu dari TP), separuh lanjut BASE (xBase apa adanya)
  if (execJ1 && execJ1.ts < tpTs) {
    ev.JH = { ...netDariLegs({ entry: ev.entry, sells: [{ frac: 0.5, price: execJ1.price_usd }, { frac: 0.5, price: ev.entry * base.x }] }), cara: 'separuhJualKol', x: null, triggered: true };
  } else {
    ev.JH = { ...ev.base, triggered: false };
  }

  // deskriptif: harga eksekusi jual-pertama / harga kartu (entry), dan perubahan 60 mnt sesudah eksekusi itu
  if (execJ1) {
    ev.rasioHargaJual = execJ1.price_usd / ev.entry;
    const snap60 = snapTerdekat(ev.path, execJ1.ts + 60 * 60000, 5 * 60000);
    ev.perubahan60mnt = snap60 ? (snap60.price_usd / execJ1.price_usd - 1) : null;
  } else {
    ev.rasioHargaJual = null;
    ev.perubahan60mnt = null;
  }
}

// ---- 7) agregasi ----
const VARIAN = ['base', 'J1', 'J50', 'JH'];
function ringkasVarian(evList, nama) {
  const n = evList.length;
  if (!n) return { n: 0 };
  const arr = evList.map((e) => e[nama]);
  const totalUSD = arr.reduce((a, b) => a + b.netUSD, 0);
  const meanPct = arr.reduce((a, b) => a + b.netPct, 0) / n;
  const win = arr.filter((b) => b.netUSD > 0).length / n;
  const sortedByUSD = [...arr].sort((a, b) => b.netUSD - a.netUSD);
  const tanpa2 = n > 2 ? sortedByUSD.slice(2).reduce((a, b) => a + b.netUSD, 0) : null;
  return { n, totalUSD, meanPct, win, pnlTanpa2TerbaikUSD: tanpa2, nTriggered: arr.filter((b) => b.triggered).length };
}
function ringkasSemuaVarian(evList) {
  const out = {};
  for (const v of VARIAN) out[v] = ringkasVarian(evList, v);
  return out;
}

const PERIODE = [
  { nama: '3-13Sep', tes: (e) => { const d = new Date(e.pada).toISOString().slice(0, 10); return d >= '2026-09-03' && d <= '2026-09-13'; } },
  { nama: '14-24Sep', tes: (e) => { const d = new Date(e.pada).toISOString().slice(0, 10); return d >= '2026-09-14' && d <= '2026-09-24'; } },
];

function jumlahAdaJual(evList) {
  const withAlert = evList.filter((e) => e.j1Ts !== null);
  const menit = withAlert.map((e) => (e.j1Ts - e.pada) / 60000).sort((a, b) => a - b);
  const n = menit.length;
  const median = n ? (n % 2 ? menit[(n - 1) / 2] : (menit[n / 2 - 1] + menit[n / 2]) / 2) : null;
  return { n, total: evList.length, medianMenit: median };
}

function ringkasDeskriptif(evList) {
  const rasio = evList.map((e) => e.rasioHargaJual).filter((x) => x !== null).sort((a, b) => a - b);
  const perub = evList.map((e) => e.perubahan60mnt).filter((x) => x !== null).sort((a, b) => a - b);
  const med = (arr) => { const n = arr.length; if (!n) return null; return n % 2 ? arr[(n - 1) / 2] : (arr[n / 2 - 1] + arr[n / 2]) / 2; };
  return {
    rasioHargaJualPerKartu: { n: rasio.length, median: med(rasio) },
    perubahan60mntSesudahJual: { n: perub.length, median: med(perub), pctNegatif: perub.length ? perub.filter((x) => x < 0).length / perub.length : null },
  };
}

function laporanChain(evList) {
  const matang = evList.filter((e) => !e.trunc);
  const out = {
    adaJualDalam7Hari: jumlahAdaJual(evList),
    deskriptif: ringkasDeskriptif(evList),
    semua: ringkasSemuaVarian(evList),
    matang: ringkasSemuaVarian(matang),
    perPeriode: {},
  };
  for (const p of PERIODE) {
    const sub = evList.filter(p.tes);
    out.perPeriode[p.nama] = { semua: ringkasSemuaVarian(sub) };
  }
  return out;
}

const laporan = {};
for (const chain of ['solana', 'robinhood']) laporan[chain] = laporanChain(events.filter((e) => e.chain === chain));

// ---- 8) bootstrap per HARI (1000x), CI90% selisih (J1-base) & (J50-base), per chain, dataset "semua" ----
function bootstrapDiff(evList, namaA, namaB, iters) {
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
    const meanA = sample.reduce((a, e) => a + e[namaA].netPct, 0) / sample.length;
    const meanB = sample.reduce((a, e) => a + e[namaB].netPct, 0) / sample.length;
    diffs.push(meanA - meanB);
  }
  diffs.sort((a, b) => a - b);
  const pointA = evList.reduce((a, e) => a + e[namaA].netPct, 0) / evList.length;
  const pointB = evList.reduce((a, e) => a + e[namaB].netPct, 0) / evList.length;
  return {
    nHari: days.length, nIter: diffs.length,
    pointDiff: pointA - pointB,
    ci90: diffs.length ? [diffs[Math.floor(diffs.length * 0.05)], diffs[Math.floor(diffs.length * 0.95)]] : null,
  };
}

const ITER = 1000;
const bootstrap = {};
for (const chain of ['solana', 'robinhood']) {
  const evList = events.filter((e) => e.chain === chain);
  bootstrap[chain] = {
    'J1-base': bootstrapDiff(evList, 'J1', 'base', ITER),
    'J50-base': bootstrapDiff(evList, 'J50', 'base', ITER),
  };
}

console.log(JSON.stringify({
  ringkasanData: { totalKartu: kartu.length, tanpaTokenRow: noToken, tanpaSnapshot: noEntry, event: events.length, horizonTerpotong: truncated, matang: events.filter((e) => !e.trunc).length },
  laporan,
  bootstrap,
}, null, 2));
