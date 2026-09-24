// bt-gabungan.cjs — RESEP GABUNGAN dari potongan yang sudah terbukti (dasar identik
// docs/riset/skrip/tangga-avg-bt/bt-tangga-avg-v2.cjs — DISALIN, bukan diubah; file itu tetap utuh).
// Simulasi KRONOLOGIS tanpa look-ahead (rata-rata berjalan, level belum terisi dibatalkan begitu ada
// penjualan), sinyal "kartu" conviction & "nadir" v2, saringan harga nyata (lonjakan + konfirmasi
// likuiditas), biaya per transaksi. HANYA exit E3 (jual semua di 3x rata-rata berjalan) dan varian
// tangga FULL/T1 dipakai di sini -- M3/T2/T3/TS/E3lanjut dari skrip asal TIDAK dipakai, sesuai kunci
// kombinasi. DB readonly, baca-saja.
//
// KOMBINASI (dikunci sebelum dijalankan):
//   K0 kartu semua chain FULL | K1 kartu solana FULL | K2 kartu solana jam 18-07 WIB FULL
//   K3 kartu solana T1 | K4 kartu solana 18-07 WIB T1 | K5 kartu semua chain T1 | K6 kartu robinhood T1
//   N1 nadir solana FULL | N2 nadir solana T1 | N3 nadir solana 18-07 WIB T1
//   P1 portofolio K4+N2 gabungan posisi, modal $5/sinyal, kurva ekuitas harian & drawdown
'use strict';
const Database = require('better-sqlite3');
const db = new Database('/opt/memehunter/data/hunter.db', { readonly: true });

const t0 = Date.now();
const NOW_MS = t0;
const MIN = 60000, JAM = 3600000, HARI = 86400000;
const HORIZON = 21 * HARI;
const DIAM_AMBANG = 24 * JAM;
const HARGA_MATI_PCT = 0.05;
const FEE_FACTOR = 0.9875, FIXED_PER_TX = 0.002, PRINSIPAL = 5;
const ITER_BOOT = 1000;

// ============================================================================================
// BAGIAN S — saringan harga nyata (disalin PERSIS dari bt-tangga-avg-v2.cjs)
// ============================================================================================
const KONFIRMASI_JENDELA_MS = 3 * MIN;
const KONFIRMASI_RASIO = 0.7;
const LIKUIDITAS_MIN_USD = 5000;
const LIKUIDITAS_PCT_NILAI = 0.05;
const LONJAKAN_X = 20;
const LONJAKAN_BALIK_PCT = 0.5;

function buangLonjakan1Snapshot(path) {
  const n = path.length;
  const buang = new Array(n).fill(false);
  for (let i = 1; i < n - 1; i++) {
    const prev = path[i - 1].price_usd, cur = path[i].price_usd, next = path[i + 1].price_usd;
    if (prev > 0 && cur / prev > LONJAKAN_X && next / cur < LONJAKAN_BALIK_PCT) buang[i] = true;
  }
  const keluar = [];
  for (let i = 0; i < n; i++) if (!buang[i]) keluar.push(path[i]);
  return { path: keluar, nBuang: buang.filter(Boolean).length };
}
function saringKonfirmasiLikuiditas(path1, entry) {
  const n = path1.length;
  const lolos = new Array(n).fill(false);
  let lo = 0, hi = 0;
  for (let i = 0; i < n; i++) {
    const t = path1[i].ts, p = path1[i].price_usd;
    while (lo < n && path1[lo].ts < t - KONFIRMASI_JENDELA_MS) lo++;
    while (hi < n && path1[hi].ts <= t + KONFIRMASI_JENDELA_MS) hi++;
    let confirm = 0;
    for (let j = lo; j < hi; j++) if (path1[j].price_usd >= KONFIRMASI_RASIO * p) confirm++;
    const okA = confirm >= 2;
    let okB = true;
    const liq = path1[i].liquidity_usd;
    if (liq !== null && liq !== undefined) {
      const xNow = p / entry;
      const butuh = Math.max(LIKUIDITAS_MIN_USD, LIKUIDITAS_PCT_NILAI * PRINSIPAL * xNow);
      okB = liq >= butuh;
    }
    lolos[i] = okA && okB;
  }
  const keluar = [];
  for (let i = 0; i < n; i++) if (lolos[i]) keluar.push(path1[i]);
  return keluar;
}
function saringPath(pathMentah, entry) {
  const { path: path1 } = buangLonjakan1Snapshot(pathMentah);
  let bersih = saringKonfirmasiLikuiditas(path1, entry);
  if (bersih.length === 0) bersih = pathMentah.slice(0, 1);
  return bersih;
}

// ============================================================================================
// BAGIAN A — valuasi sisa posisi di horizon (identik sumber)
// ============================================================================================
function nilaiAkhir(lastPrice, lastTs, entryPrice, horizonEnd) {
  const diamMs = Math.min(horizonEnd, NOW_MS) - lastTs;
  const matiNol = diamMs > DIAM_AMBANG && (lastPrice / entryPrice) < HARGA_MATI_PCT;
  return { matiNol, ratio: matiNol ? 0 : lastPrice / entryPrice };
}

// ============================================================================================
// BAGIAN T — tangga FULL/T1 (identik sumber) + simulasi KRONOLOGIS, HANYA gaya exit E3
// ============================================================================================
const VARIAN_DEFS = {
  FULL: { levels: [{ porsi: 1, kind: 'awal' }], windowMs: 0 },
  T1: { levels: [{ porsi: 0.10, kind: 'awal' }, { porsi: 0.20, kind: 'turun', ambang: 0.70 }, { porsi: 0.70, kind: 'turun', ambang: 0.50 }], windowMs: 7 * HARI },
};

function simulasiTanggaE3(posisi, levels, windowMs) {
  const filled = levels.map(() => false);
  const lots = [];
  let investedTotalPorsi = 0, nBuyTx = 0, nSellTx = 0, grossXWUnnorm = 0;
  let ladderCancelled = false;

  levels.forEach((lv, i) => {
    if (lv.kind === 'awal') {
      lots.push({ porsiRemaining: lv.porsi, harga: posisi.entry });
      investedTotalPorsi += lv.porsi; nBuyTx++; filled[i] = true;
    }
  });

  function avgBerjalan() {
    let sp = 0, sph = 0;
    for (const lot of lots) if (lot.porsiRemaining > 1e-12) { sp += lot.porsiRemaining; sph += lot.porsiRemaining / lot.harga; }
    return sp > 0 ? sp / sph : null;
  }
  function jualPropersional(porsiTarget, price, avgPakai) {
    let totalRemaining = 0;
    for (const lot of lots) totalRemaining += lot.porsiRemaining;
    if (totalRemaining <= 1e-12) return;
    const rasio = Math.min(1, porsiTarget / totalRemaining);
    let porsiJual = 0;
    for (const lot of lots) { const j = lot.porsiRemaining * rasio; lot.porsiRemaining -= j; porsiJual += j; }
    if (porsiJual > 1e-12) { grossXWUnnorm += porsiJual * (price / avgPakai); nSellTx++; }
  }

  const batasWindow = posisi.entryTs + windowMs;
  let lastRow = { ts: posisi.entryTs, price_usd: posisi.entry };

  for (const row of posisi.pathBersih) {
    if (row.ts < posisi.entryTs) continue;
    lastRow = row;
    const price = row.price_usd;

    if (!ladderCancelled && windowMs > 0 && row.ts <= batasWindow) {
      const ratio = price / posisi.entry;
      levels.forEach((lv, i) => {
        if (filled[i] || lv.kind === 'awal') return;
        if (lv.kind === 'turun' && ratio <= lv.ambang) { lots.push({ porsiRemaining: lv.porsi, harga: price }); investedTotalPorsi += lv.porsi; nBuyTx++; filled[i] = true; }
      });
    }

    const avg = avgBerjalan();
    if (avg !== null && price / avg >= 3) {
      jualPropersional(Infinity, 3 * avg, avg); // limit sell persis di 3x
      ladderCancelled = true; break;
    }
  }

  let sisaAkhir = 0;
  for (const lot of lots) sisaAkhir += lot.porsiRemaining;
  if (sisaAkhir > 1e-12) {
    const avgPakai = avgBerjalan();
    if (avgPakai !== null) {
      const { matiNol, ratio } = nilaiAkhir(lastRow.price_usd, lastRow.ts, avgPakai, posisi.horizonEnd);
      if (!matiNol) { grossXWUnnorm += sisaAkhir * ratio; nSellTx++; }
    }
  }

  const investedUSD = investedTotalPorsi * PRINSIPAL;
  let exit;
  if (investedTotalPorsi > 0) {
    const grossXW = grossXWUnnorm / investedTotalPorsi;
    const netUSD = investedUSD * FEE_FACTOR * FEE_FACTOR * grossXW - FIXED_PER_TX * (nBuyTx + nSellTx) - investedUSD;
    exit = { netUSD, netPct5: netUSD / PRINSIPAL, grossXW };
  } else {
    exit = { netUSD: 0, netPct5: 0, grossXW: 0 };
  }
  return { investedUSD, exit };
}

// ============================================================================================
// SEMESTA 1 — "kartu" CONVICTION (identik sumber)
// ============================================================================================
const CFG = {
  kolBagus: new Set(['RugDalio', 'cryptochi3f_', 'SolSwizzle', 'Tsukikage', 'soby0x', 'loganlim_x', 'NotARandomUser', 'm0f0', 'sadcrissy', 'SpicyPeruvian_'].map(s => s.toLowerCase())),
  jendelaHari: 14, minBeliAveraging: 3, averagingMaksPct: 50, konfluensiMenit: 30, minKolKonfluensi: 2, jedaKartuTokenMenit: 60,
};
const isBeli = (a) => /^(beli|buy)$/i.test(a.arah);
const isJual = (a) => /^(jual|sell)$/i.test(a.arah);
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
  if (nBeliSaya >= o.minBeliAveraging && !jualSaya && baru.mcap_usd && mcMaksSebelum && baru.mcap_usd <= mcMaksSebelum * (o.averagingMaksPct / 100)) out.pemicu.push({ jenis: 'averaging' });
  const batas = baru.pada - o.konfluensiMenit * 60000;
  const kolJendela = new Set(semua.filter((a) => isBeli(a) && a.pada >= batas).map((a) => a.handle));
  out.nKolJendela = kolJendela.size;
  const barusMasuk = !saya.some((a) => isBeli(a) && a.pada >= batas);
  if (kolJendela.size >= o.minKolKonfluensi && barusMasuk) out.pemicu.push({ jenis: 'konfluensi' });
  if (kolBagus.has(baru.handle.toLowerCase()) && nBeliSaya === 3 && !jualSaya) out.pemicu.push({ jenis: 'kolBagus' });
  return out;
}
const semuaAlert = db.prepare(`SELECT id, pada, handle, arah, chain, ca, symbol, size_usd, mcap_usd FROM kol_alert WHERE chain IN ('solana','robinhood') AND ca IS NOT NULL AND handle IS NOT NULL ORDER BY pada, id`).all();
const grupKartu = new Map();
for (const a of semuaAlert) { const k = a.chain + '|' + a.ca; (grupKartu.get(k) ?? grupKartu.set(k, []).get(k)).push(a); }
const kartu = [];
for (const [, arr] of grupKartu) {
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
    kartu.push({ chain: a.chain, ca: a.ca, pada: a.pada, jenis: h.pemicu.map((p) => p.jenis) });
    terakhir = { pada: a.pada, nKol: h.nKolJendela, mcAvg: averaging ? a.mcap_usd : (terakhir ? terakhir.mcAvg : null) };
  }
}
console.error('[kartu] total event setelah dedup:', kartu.length, 'ms=', Date.now() - t0);

const tokStmt = db.prepare('SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)');
const entryStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1');
const pathStmt = db.prepare('SELECT ts, price_usd, liquidity_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');

const posisiKartu = [];
let noTokenK = 0, noEntryK = 0;
for (const k of kartu) {
  const t = tokStmt.get(k.chain, k.ca);
  if (!t) { noTokenK++; continue; }
  const entryRow = entryStmt.get(t.id, k.pada + 2 * MIN);
  if (!entryRow) { noEntryK++; continue; }
  const horizonEnd = k.pada + HORIZON;
  const path = pathStmt.all(t.id, entryRow.ts, horizonEnd);
  if (!path.length) { noEntryK++; continue; }
  posisiKartu.push({ chain: k.chain, ca: k.ca, pada: k.pada, jenis: k.jenis, tokenId: t.id, entry: entryRow.price_usd, entryTs: entryRow.ts, path, horizonEnd });
}
console.error('[kartu] posisi:', posisiKartu.length, '| tanpa token:', noTokenK, '| tanpa snapshot:', noEntryK, 'ms=', Date.now() - t0);

// ============================================================================================
// SEMESTA 2 — "nadir" N0 v2 (identik sumber)
// ============================================================================================
const SCAN_CAP = 45 * HARI;
const grupN = new Map();
for (const a of semuaAlert) { const k = a.chain + '|' + a.ca; (grupN.get(k) ?? grupN.set(k, []).get(k)).push(a); }
const universe = [];
for (const [kunci, arr] of grupN) {
  const pertama = arr[0];
  const d = new Date(pertama.pada).toISOString().slice(0, 10);
  if (d >= '2026-09-03' && d <= '2026-09-21') universe.push({ chain: pertama.chain, ca: pertama.ca, pada: pertama.pada, kunci });
}
const scanStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');
let noTokenN = 0, noEntryAN = 0;
const tokensN = [];
for (const u of universe) {
  const t = tokStmt.get(u.chain, u.ca);
  if (!t) { noTokenN++; continue; }
  const entryRow = entryStmt.get(t.id, u.pada + 2 * MIN);
  if (!entryRow) { noEntryAN++; continue; }
  tokensN.push({ ...u, tokenId: t.id, A: entryRow.price_usd, entryTsA: entryRow.ts });
}
let nPumpN = 0, nZonaN = 0;
for (const tok of tokensN) {
  const rows = scanStmt.all(tok.tokenId, tok.entryTsA, tok.entryTsA + SCAN_CAP);
  let runMax = tok.A, pumpMet = false, nadir = null;
  for (const row of rows) {
    runMax = Math.max(runMax, row.price_usd);
    if (!pumpMet && runMax >= 3 * tok.A) pumpMet = true;
    if (!pumpMet) continue;
    const ratio = row.price_usd / runMax;
    if (ratio >= 0.10 && ratio <= 0.30) { nadir = { ts: row.ts, price: row.price_usd, P: runMax }; break; }
  }
  if (pumpMet) nPumpN++;
  if (nadir) { nZonaN++; tok.nadir = nadir; }
}
console.error('[nadir] pump>=3x:', nPumpN, '| zona nadir tersentuh:', nZonaN, 'ms=', Date.now() - t0);

const posisiNadir = [];
let noEntryNadir = 0;
for (const tok of tokensN) {
  if (!tok.nadir) continue;
  const entryRow = entryStmt.get(tok.tokenId, tok.nadir.ts + 2 * MIN);
  if (!entryRow) { noEntryNadir++; continue; }
  const horizonEnd = tok.nadir.ts + HORIZON;
  const path = pathStmt.all(tok.tokenId, entryRow.ts, horizonEnd);
  if (!path.length) { noEntryNadir++; continue; }
  posisiNadir.push({ chain: tok.chain, ca: tok.ca, pada: entryRow.ts, tokenId: tok.tokenId, entry: entryRow.price_usd, entryTs: entryRow.ts, path, horizonEnd });
}
console.error('[nadir] posisi N0:', posisiNadir.length, '| tanpa entry/path:', noEntryNadir, 'ms=', Date.now() - t0);

// ============================================================================================
// Saringan harga + simulasi FULL/T1 (E3) PER POSISI
// ============================================================================================
function prosesUtama(list, nama) {
  for (const p of list) {
    p.pathBersih = saringPath(p.path, p.entry);
    delete p.path;
    p.varian = {
      FULL: simulasiTanggaE3(p, VARIAN_DEFS.FULL.levels, VARIAN_DEFS.FULL.windowMs),
      T1: simulasiTanggaE3(p, VARIAN_DEFS.T1.levels, VARIAN_DEFS.T1.windowMs),
    };
    delete p.pathBersih;
  }
  console.error(`[${nama}] simulasi FULL/T1 (E3) selesai utk`, list.length, 'posisi, ms=', Date.now() - t0);
}
prosesUtama(posisiKartu, 'kartu');
prosesUtama(posisiNadir, 'nadir');

// ============================================================================================
// Filter jam WIB (UTC+7) & pembentukan 10 kombinasi + P1
// ============================================================================================
function jamWIB(ts) { return new Date(ts + 7 * JAM).getUTCHours(); }
function malamWIB(p) { const h = jamWIB(p.pada); return h >= 18 || h < 7; }

const kSolana = posisiKartu.filter((p) => p.chain === 'solana');
const nSolana = posisiNadir.filter((p) => p.chain === 'solana');

const KOMBINASI = {
  K0: { list: posisiKartu, getter: (p) => p.varian.FULL },
  K1: { list: kSolana, getter: (p) => p.varian.FULL },
  K2: { list: kSolana.filter(malamWIB), getter: (p) => p.varian.FULL },
  K3: { list: kSolana, getter: (p) => p.varian.T1 },
  K4: { list: kSolana.filter(malamWIB), getter: (p) => p.varian.T1 },
  K5: { list: posisiKartu, getter: (p) => p.varian.T1 },
  K6: { list: posisiKartu.filter((p) => p.chain === 'robinhood'), getter: (p) => p.varian.T1 },
  N1: { list: nSolana, getter: (p) => p.varian.FULL },
  N2: { list: nSolana, getter: (p) => p.varian.T1 },
  N3: { list: nSolana.filter(malamWIB), getter: (p) => p.varian.T1 },
};

// ============================================================================================
// BAGIAN C — statistik per kombinasi
// ============================================================================================
function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function ringkasBasic(list, getter) {
  const n = list.length;
  if (!n) return { n: 0 };
  const items = list.map(getter);
  const netUSD = items.map((a) => a.exit.netUSD);
  const pct5 = items.map((a) => a.exit.netPct5);
  const used = items.map((a) => a.investedUSD);
  const totalUSD = netUSD.reduce((a, b) => a + b, 0);
  const meanPct5 = pct5.reduce((a, b) => a + b, 0) / n;
  const winrate = netUSD.filter((x) => x > 0).length / n;
  const pctModalTerpakaiRata = used.reduce((a, b) => a + b, 0) / n / PRINSIPAL;
  return { n, pctModalTerpakaiRata, meanPct5, medianPct5: median(pct5), winrate, totalUSD };
}
function drawdownHarian(list, getter) {
  if (!list.length) return null;
  const byDay = new Map();
  for (const p of list) { const day = new Date(p.pada).toISOString().slice(0, 10); const v = getter(p).exit.netUSD; byDay.set(day, (byDay.get(day) || 0) + v); }
  const days = [...byDay.keys()].sort();
  let cum = 0, peak = 0, maxDD = 0;
  for (const d of days) { cum += byDay.get(d); peak = Math.max(peak, cum); maxDD = Math.max(maxDD, peak - cum); }
  return maxDD;
}
const PERIODE_TES = {
  awal: (p) => { const d = new Date(p.pada).toISOString().slice(0, 10); return d >= '2026-09-03' && d <= '2026-09-12'; },
  akhir: (p) => { const d = new Date(p.pada).toISOString().slice(0, 10); return d >= '2026-09-13' && d <= '2026-09-24'; },
};
function ringkasFull(list, getter) {
  const inti = ringkasBasic(list, getter);
  if (!inti.n) return inti;
  const netUSD = list.map(getter).map((a) => a.exit.netUSD);
  let totalTanpa2 = inti.totalUSD;
  if (inti.n > 2) { const s = [...netUSD].sort((a, b) => b - a); totalTanpa2 = s.slice(2).reduce((a, b) => a + b, 0); }
  const sDesc = [...netUSD].sort((a, b) => b - a);
  const top1 = sDesc[0] ?? 0, top2 = (sDesc[0] ?? 0) + (sDesc[1] ?? 0);
  inti.totalUSDTanpa2Terbaik = totalTanpa2;
  inti.maxDrawdownUSD = drawdownHarian(list, getter);
  inti.sumbanganEkor = { top1PctTotal: inti.totalUSD !== 0 ? top1 / inti.totalUSD : null, top2PctTotal: inti.totalUSD !== 0 ? top2 / inti.totalUSD : null };
  inti.paruhWaktu = { awal: ringkasBasic(list.filter(PERIODE_TES.awal), getter), akhir: ringkasBasic(list.filter(PERIODE_TES.akhir), getter) };
  return inti;
}
// bootstrap dua-sampel per hari (blok per hari, tidak berpasangan -- semesta/subset bisa beda ukuran)
function bootstrapDuaSampel(listA, getterA, listB, getterB, iters) {
  if (!listA.length || !listB.length) return { nA: listA.length, nB: listB.length, ci90: null };
  function byDayVals(list, getter) {
    const m = new Map();
    for (const p of list) { const day = new Date(p.pada).toISOString().slice(0, 10); (m.get(day) ?? m.set(day, []).get(day)).push(getter(p).exit.netPct5); }
    return m;
  }
  const mapA = byDayVals(listA, getterA), mapB = byDayVals(listB, getterB);
  const daysA = [...mapA.keys()], daysB = [...mapB.keys()];
  const meanA0 = listA.map((p) => getterA(p).exit.netPct5).reduce((a, b) => a + b, 0) / listA.length;
  const meanB0 = listB.map((p) => getterB(p).exit.netPct5).reduce((a, b) => a + b, 0) / listB.length;
  const diffs = [];
  for (let it = 0; it < iters; it++) {
    const sampA = []; for (let i = 0; i < daysA.length; i++) sampA.push(...mapA.get(daysA[Math.floor(Math.random() * daysA.length)]));
    const sampB = []; for (let i = 0; i < daysB.length; i++) sampB.push(...mapB.get(daysB[Math.floor(Math.random() * daysB.length)]));
    if (!sampA.length || !sampB.length) continue;
    const mA = sampA.reduce((a, b) => a + b, 0) / sampA.length;
    const mB = sampB.reduce((a, b) => a + b, 0) / sampB.length;
    diffs.push(mA - mB);
  }
  diffs.sort((a, b) => a - b);
  return { nA: listA.length, nB: listB.length, nHariA: daysA.length, nHariB: daysB.length, pointDiffMeanPct: meanA0 - meanB0, ci90: diffs.length ? [diffs[Math.floor(diffs.length * 0.05)], diffs[Math.floor(diffs.length * 0.95)]] : null };
}

const hasilKombinasi = {};
for (const [nama, k] of Object.entries(KOMBINASI)) hasilKombinasi[nama] = ringkasFull(k.list, k.getter);

const vsK0 = {};
for (const nama of Object.keys(KOMBINASI)) {
  if (nama === 'K0') continue;
  vsK0[nama] = bootstrapDuaSampel(KOMBINASI[nama].list, KOMBINASI[nama].getter, KOMBINASI.K0.list, KOMBINASI.K0.getter, ITER_BOOT);
}
const vsKomponen = {
  'K4_vs_K2': bootstrapDuaSampel(KOMBINASI.K4.list, KOMBINASI.K4.getter, KOMBINASI.K2.list, KOMBINASI.K2.getter, ITER_BOOT),
  'K4_vs_K3': bootstrapDuaSampel(KOMBINASI.K4.list, KOMBINASI.K4.getter, KOMBINASI.K3.list, KOMBINASI.K3.getter, ITER_BOOT),
};

// ============================================================================================
// P1 — portofolio K4 + N2 gabungan, kurva ekuitas harian & drawdown
// ============================================================================================
const p1List = [
  ...KOMBINASI.K4.list.map((p) => ({ pada: p.pada, exit: KOMBINASI.K4.getter(p).exit, investedUSD: KOMBINASI.K4.getter(p).investedUSD, sumber: 'K4' })),
  ...KOMBINASI.N2.list.map((p) => ({ pada: p.pada, exit: KOMBINASI.N2.getter(p).exit, investedUSD: KOMBINASI.N2.getter(p).investedUSD, sumber: 'N2' })),
];
const p1Getter = (p) => p;
function kurvaEkuitasHarian(list, getter) {
  const byDay = new Map();
  for (const p of list) { const day = new Date(p.pada).toISOString().slice(0, 10); const v = getter(p).exit.netUSD; byDay.set(day, (byDay.get(day) || 0) + v); }
  const days = [...byDay.keys()].sort();
  let cum = 0, peak = 0, maxDD = 0;
  const kurva = [];
  for (const d of days) { const dailyNetUSD = byDay.get(d); cum += dailyNetUSD; peak = Math.max(peak, cum); maxDD = Math.max(maxDD, peak - cum); kurva.push({ tanggal: d, dailyNetUSD, cumUSD: cum }); }
  return { kurva, maxDrawdownUSD: maxDD };
}
const p1Ringkas = ringkasFull(p1List, p1Getter);
const p1Kurva = kurvaEkuitasHarian(p1List, p1Getter);

const hasil = {
  meta: {
    versi: 'gabungan-v1', dijalankan: new Date(NOW_MS).toISOString(), horizonExitHari: 21, prinsipalUSD: PRINSIPAL,
    dasar: 'disalin dari docs/riset/skrip/tangga-avg-bt/bt-tangga-avg-v2.cjs (simulasi kronologis E3, tanpa look-ahead); HANYA FULL/T1 x E3 dipakai',
    ringkasanData: {
      kartu: { totalEvent: kartu.length, posisi: posisiKartu.length, solana: kSolana.length, robinhood: posisiKartu.length - kSolana.length },
      nadir: { universe: universe.length, pumpTercapai: nPumpN, zonaTersentuh: nZonaN, posisi: posisiNadir.length, solana: nSolana.length },
    },
  },
  kombinasi: hasilKombinasi,
  bootstrapVsK0: vsK0,
  bootstrapVsKomponen: vsKomponen,
  P1: { ringkas: p1Ringkas, kurvaEkuitas: p1Kurva },
};
console.log(JSON.stringify(hasil, null, 2));
console.error('SELESAI gabungan, total waktu ms:', Date.now() - t0);
