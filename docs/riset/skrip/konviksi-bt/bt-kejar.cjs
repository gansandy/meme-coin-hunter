// Backtest "SUDAH TERBANG" (bt-kejar.cjs) — turunan dari bt-conviction.cjs, TIDAK mengubah file asal.
// Pertanyaan pemilik: bot sering beli setelah harga sudah terbang; trader profit masuk setelah
// atensi terbukti (median 34 mnt setelah lahir), bukan kejar pucuk. Ukur ini di kartu CONVICTION.
// Baca-saja, DB dibuka readonly. Logika kartu (evaluasiPemicu, dedup layakUlang, harga, biaya,
// RULES exit) DISALIN PERSIS dari bt-conviction.cjs supaya angka "hasil bersih per exit" apel-ke-apel.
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

// ---- 2) evaluasi pemicu + dedup kartu (identik) + hitung F1/F2 "SUDAH TERBANG" saat kartu (tanpa look-ahead) ----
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

    // F1 = MC saat kartu / MC alert beli KOL PERTAMA pada token itu (seluruh riwayat, bukan hanya window 14 hari)
    const firstBeli = arr.find((x) => isBeli(x) && x.mcap_usd);
    const f1 = (a.mcap_usd && firstBeli && firstBeli.mcap_usd) ? a.mcap_usd / firstBeli.mcap_usd : null;
    // F2 = MC saat kartu / MC MINIMUM semua alert-beli SEBELUM kartu (strict sebelum; alert kartu sendiri dikecualikan)
    const sebelumF2 = arr.filter((x) => isBeli(x) && x.mcap_usd && (x.pada < a.pada || (x.pada === a.pada && x.id !== a.id)));
    const mcMinSebelum = sebelumF2.length ? Math.min(...sebelumF2.map((x) => x.mcap_usd)) : null;
    const f2 = (a.mcap_usd && mcMinSebelum) ? a.mcap_usd / mcMinSebelum : null;

    kartu.push({ id: a.id, chain: a.chain, ca: a.ca, pada: a.pada, handle: a.handle, mcap_usd: a.mcap_usd, jenis: h.pemicu.map((p) => p.jenis), f1, f2 });
    terakhir = { pada: a.pada, nKol: h.nKolJendela, mcAvg: averaging ? a.mcap_usd : (terakhir ? terakhir.mcAvg : null) };
  }
}
console.error('total kartu (event) setelah dedup:', kartu.length);

// ---- 3) harga: token_snapshots (identik) + F3 (umur token) + F4 (perubahan harga 60 mnt sebelum kartu) ----
const tokStmt = db.prepare('SELECT id, pair_created_at, first_seen_at FROM tokens WHERE chain = ? AND lower(address) = lower(?)');
const entryStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1');
const pathStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');
const snapBeforeStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts DESC LIMIT 1');

const HORIZON = 7 * 86400000;
const events = [];
let noToken = 0, noEntry = 0, truncated = 0, f3PakaiFsa = 0, f4Terisi = 0;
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

  // F3: umur token saat kartu (menit) — pair_created_at bila ada (67% coverage), else first_seen_at
  const lahir = t.pair_created_at ?? t.first_seen_at;
  if (t.pair_created_at == null) f3PakaiFsa++;
  const f3 = lahir != null ? (k.pada - lahir) / 60000 : null;

  // F4: perubahan harga 60 mnt SEBELUM kartu, pakai snapshot ts <= waktu target (tanpa look-ahead)
  const base = snapBeforeStmt.get(t.id, k.pada - 60 * 60000);
  const cur = snapBeforeStmt.get(t.id, k.pada);
  const f4 = (base && cur && base.price_usd > 0) ? (cur.price_usd / base.price_usd - 1) : null;
  if (f4 != null) f4Terisi++;

  events.push({ ...k, entry, entryTs: entryRow.ts, path, trunc, f3, f4 });
}
console.error('event dgn token', kartu.length - noToken, '| tanpa token row:', noToken, '| tanpa snapshot entry/path:', noEntry, '| horizon 7h terpotong:', truncated);
console.error('F3 pakai first_seen_at (pair_created_at kosong):', f3PakaiFsa, '/', events.length, '| F4 terisi:', f4Terisi, '/', events.length);

// ---- 4) biaya & simulasi exit (identik bt-conviction.cjs) ----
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

function simRuleB(path, entry, stopOn) {
  let tp1Idx = -1;
  for (let i = 0; i < path.length; i++) {
    const m = path[i].price_usd / entry;
    if (stopOn && m <= 0.5) return { x: 0.5, cara: 'stop_sebelum_tp1' };
    if (m >= 2) { tp1Idx = i; break; }
  }
  if (tp1Idx === -1) {
    const close = path[path.length - 1].price_usd / entry;
    return { x: close, cara: 'tp1_tak_tersentuh_close7h' };
  }
  let peak = Math.max(2, path[tp1Idx].price_usd / entry);
  let x2 = null, cara2 = 'close7h';
  for (let i = tp1Idx; i < path.length; i++) {
    const m = path[i].price_usd / entry;
    peak = Math.max(peak, m);
    if (m <= peak * 0.6) { x2 = m; cara2 = 'trailing40'; break; }
  }
  if (x2 === null) { x2 = path[path.length - 1].price_usd / entry; cara2 = 'close7h'; }
  const xBlend = 0.5 * 2 + 0.5 * x2;
  return { x: xBlend, cara: 'tp1@2x+' + cara2 };
}

const RULES = {
  'a_tp1.5': (ev, stopOn) => simRuleSingle(ev.path, ev.entry, 1.5, stopOn),
  'b_tp2_trail40': (ev, stopOn) => simRuleB(ev.path, ev.entry, stopOn),
  'c_tp3': (ev, stopOn) => simRuleSingle(ev.path, ev.entry, 3, stopOn),
};

function ringkas(arr) {
  const n = arr.length;
  if (!n) return { n: 0 };
  const s = [...arr].sort((a, b) => a - b);
  const mean = arr.reduce((a, b) => a + b, 0) / n;
  const median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  const win = arr.filter((x) => x > 0).length / n;
  let meanTanpa2 = mean;
  if (n > 2) { const s2 = [...s]; s2.splice(n - 2, 2); meanTanpa2 = s2.reduce((a, b) => a + b, 0) / s2.length; }
  return { n, mean, median, win, meanTanpa2 };
}

function ringkasPerExit(evList) {
  const out = {};
  for (const [nama, fn] of Object.entries(RULES)) {
    out[nama] = ringkas(evList.map((e) => FEE(fn(e, false).x)));
  }
  return out;
}

// ---- fitur "SUDAH TERBANG" — fungsi bucket ----
function bF1(e) { if (e.f1 == null) return 'na'; if (e.f1 < 1.2) return '<1.2'; if (e.f1 < 2) return '1.2-2'; if (e.f1 < 4) return '2-4'; return '>4'; }
function bF3(e) { if (e.f3 == null) return 'na'; if (e.f3 < 15) return '<15'; if (e.f3 < 60) return '15-60'; if (e.f3 < 240) return '60-240'; return '>240'; }
function bF4(e) { if (e.f4 == null) return 'na'; if (e.f4 < 0) return '<0'; if (e.f4 < 0.5) return '0-50%'; if (e.f4 < 2) return '50-200%'; return '>200%'; }

const URUT_F1 = ['<1.2', '1.2-2', '2-4', '>4', 'na'];
const URUT_F3 = ['<15', '15-60', '60-240', '>240', 'na'];
const URUT_F4 = ['<0', '0-50%', '50-200%', '>200%', 'na'];

function bucketTable(evList, bucketFn, urut) {
  const out = {};
  for (const chain of ['solana', 'robinhood']) {
    out[chain] = {};
    for (const b of urut) out[chain][b] = ringkasPerExit(evList.filter((e) => e.chain === chain && bucketFn(e) === b));
  }
  out.gabungan = {};
  for (const b of urut) out.gabungan[b] = ringkasPerExit(evList.filter((e) => bucketFn(e) === b));
  return out;
}

// ---- bootstrap per HARI (1000x), CI90% selisih bucket terbaik vs terburuk (exit c_tp3 tanpa stop) ----
function bootstrapDiff(evList, bucketFn, bucketA, bucketB, iters) {
  const byDay = new Map();
  for (const e of evList) {
    const day = new Date(e.pada).toISOString().slice(0, 10);
    (byDay.get(day) ?? byDay.set(day, []).get(day)).push(e);
  }
  const days = [...byDay.keys()];
  const netC = (e) => FEE(RULES['c_tp3'](e, false).x);
  const diffs = [];
  for (let it = 0; it < iters; it++) {
    const sample = [];
    for (let i = 0; i < days.length; i++) sample.push(...byDay.get(days[Math.floor(Math.random() * days.length)]));
    const a = sample.filter((e) => bucketFn(e) === bucketA).map(netC);
    const b = sample.filter((e) => bucketFn(e) === bucketB).map(netC);
    if (!a.length || !b.length) continue;
    diffs.push(a.reduce((x, y) => x + y, 0) / a.length - b.reduce((x, y) => x + y, 0) / b.length);
  }
  diffs.sort((x, y) => x - y);
  const pA = evList.filter((e) => bucketFn(e) === bucketA).map(netC);
  const pB = evList.filter((e) => bucketFn(e) === bucketB).map(netC);
  const pointDiff = pA.length && pB.length ? (pA.reduce((x, y) => x + y, 0) / pA.length - pB.reduce((x, y) => x + y, 0) / pB.length) : null;
  return {
    bucketA, bucketB, nHari: days.length, nIter: diffs.length,
    pointDiff,
    ci90: diffs.length ? [diffs[Math.floor(diffs.length * 0.05)], diffs[Math.floor(diffs.length * 0.95)]] : null,
  };
}

function pilihTerbaikTerburuk(tabelGabungan, urut) {
  const kandidat = urut.filter((b) => b !== 'na' && tabelGabungan[b]['c_tp3'].n >= 8);
  if (kandidat.length < 2) return null;
  const sorted = [...kandidat].sort((x, y) => tabelGabungan[y]['c_tp3'].mean - tabelGabungan[x]['c_tp3'].mean);
  return { terbaik: sorted[0], terburuk: sorted[sorted.length - 1] };
}

// ---- uji aturan sederhana DITENTUKAN SEBELUM melihat hasil: lewati F1>2, hanya umur 15-240 mnt ----
function lolosAturan(e) { return e.f1 != null && e.f1 <= 2 && e.f3 != null && e.f3 >= 15 && e.f3 <= 240; }

function ujiAturan(evList) {
  const periode = [
    { nama: '3-13Sep', tes: (e) => { const d = new Date(e.pada).toISOString().slice(0, 10); return d >= '2026-09-03' && d <= '2026-09-13'; } },
    { nama: '14-24Sep', tes: (e) => { const d = new Date(e.pada).toISOString().slice(0, 10); return d >= '2026-09-14' && d <= '2026-09-24'; } },
  ];
  const out = { perChainTanpaWaktu: {}, perChainPerWaktu: {} };
  for (const chain of ['solana', 'robinhood']) {
    const base = evList.filter((e) => e.chain === chain);
    const filt = base.filter(lolosAturan);
    out.perChainTanpaWaktu[chain] = { nSemua: base.length, nLolos: filt.length, semua: ringkasPerExit(base), lolosAturan: ringkasPerExit(filt) };
    out.perChainPerWaktu[chain] = {};
    for (const p of periode) {
      const baseP = base.filter(p.tes);
      const filtP = baseP.filter(lolosAturan);
      out.perChainPerWaktu[chain][p.nama] = { nSemua: baseP.length, nLolos: filtP.length, semua: ringkasPerExit(baseP), lolosAturan: ringkasPerExit(filtP) };
    }
  }
  return out;
}

// ---- rakit hasil ----
const matang = events.filter((e) => !e.trunc);

const bucketF1 = { semua: bucketTable(events, bF1, URUT_F1), matang: bucketTable(matang, bF1, URUT_F1) };
const bucketF3 = { semua: bucketTable(events, bF3, URUT_F3), matang: bucketTable(matang, bF3, URUT_F3) };
const bucketF4 = { semua: bucketTable(events, bF4, URUT_F4), matang: bucketTable(matang, bF4, URUT_F4) };

const ITER = 1000;
const bootstrap = {};
const pilF1 = pilihTerbaikTerburuk(bucketF1.semua.gabungan, URUT_F1);
const pilF3 = pilihTerbaikTerburuk(bucketF3.semua.gabungan, URUT_F3);
bootstrap.f1 = pilF1 ? bootstrapDiff(events, bF1, pilF1.terbaik, pilF1.terburuk, ITER) : null;
bootstrap.f3 = pilF3 ? bootstrapDiff(events, bF3, pilF3.terbaik, pilF3.terburuk, ITER) : null;

const aturan = { semua: ujiAturan(events), matang: ujiAturan(matang) };

console.log(JSON.stringify({
  ringkasanData: { totalKartu: kartu.length, tanpaTokenRow: noToken, tanpaSnapshot: noEntry, event: events.length, horizonTerpotong: truncated, matang: matang.length, f3PakaiFirstSeenAt: f3PakaiFsa, f4Terisi: f4Terisi },
  bucketF1, bucketF3, bucketF4,
  bootstrap,
  aturan,
}, null, 2));
