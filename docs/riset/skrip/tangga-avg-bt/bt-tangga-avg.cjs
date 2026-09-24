// bt-tangga-avg.cjs — Backtest sistem AVERAGING bertahap ala Lord Jewawut (tangga beli 10/20/70 di level
// terencana) pada sinyal CONVICTION (kartu) & NADIR (N0 v2, tanpa survivorship). Baca-saja, DB readonly.
//
// BAHAN (disalin PERSIS, tidak diubah kecuali disebut eksplisit):
// - Pembentukan titik sinyal "kartu": docs/riset/skrip/konviksi-bt/bt-conviction.cjs (= SEMESTA 1 di
//   bt-moonbag-v2.cjs, evaluasiPemicu + dedup layakUlang).
// - Pembentukan titik sinyal "nadir": docs/riset/skrip/nadir-bt/bt-nadir-v2.cjs (N0: universe alert pertama
//   3-21 Sep, pump>=3x lalu sentuh zona nadir 10-30% dari puncak, TANPA filter "hidup 24 jam").
// - Saringan harga nyata (konfirmasi >=2 snapshot +-3 menit >=70%, likuiditas, buang lonjakan 1-snapshot):
//   docs/riset/skrip/moonbag-bt/bt-moonbag-v2.cjs BAGIAN S — dipakai untuk harga ISI tangga & harga TP/exit.
// - Model biaya dasar: net = (x * 0.9875^2 * 5 - biayaTetap) / 5 - 1 gaya bt-conviction/bt-moonbag, DIPERLUAS
//   supaya biaya tetap dihitung PER transaksi beli (tangga = sampai 3 transaksi beli) + per transaksi jual,
//   bukan selalu "1 beli" seperti skrip lama.
// - Logika isi tangga (isi saat harga turun ke level, gap-down bisa mengisi beberapa level sekaligus, rata-rata
//   tertimbang harmonik): pola sama seperti src2/belajar/tanggaKol.ts (langkahTangga/nilaiTangga), diimplementasi
//   ulang di sini secara murni (tanpa impor modul produksi) supaya DB tetap readonly-safe.
//
// AWTURAN DIKUNCI (modal per sinyal $5, sama dengan pembanding FULL; porsi TAK terisi = tetap TUNAI, hasil 0
// utk porsi itu, BUKAN rugi):
//   FULL  : 100% di harga sinyal (pembanding).
//   T1    : 10% di sinyal, +20% (kumulatif 30%) bila harga <=0.70x sinyal, +70% (kumulatif 100%) bila <=0.50x;
//           masa isi 7 hari sejak sinyal.
//   T2    : 10% di sinyal, +30% (kumulatif 40%) bila <=0.60x, +60% (kumulatif 100%) bila <=0.40x; masa isi 7 hari.
//   T3    : 30% di sinyal, +70% (kumulatif 100%) bila harga >=1.3x sinyal dalam 24 jam (kalau tidak, tetap 30%).
// EXIT dihitung dari harga RATA-RATA terisi (rata-rata tertimbang harmonik ala tanggaKol.nilaiTangga), atas
// SELURUH path bersih dari sinyal s.d. horizon 21 hari (bukan rata-rata berjalan — lihat batasan di laporan):
//   E3 : jual semua begitu harga >= 3x rata-rata (identik pola exitB3 bt-moonbag-v2).
//   M3 : 1/3 @3x rata-rata, 1/3 @10x rata-rata, sisa trailing stop 50% dari puncak pasca-10x (identik exitM3).
// Token mati (diam >24 jam DAN harga terakhir <5% rata-rata) -> nilai posisi sisa = 0 (sama seperti skrip lain).
'use strict';
const Database = require('better-sqlite3');
const db = new Database('/opt/memehunter/data/hunter.db', { readonly: true });

const t0 = Date.now();
const NOW_MS = t0;
const MIN = 60000, JAM = 3600000, HARI = 86400000;
const HORIZON = 21 * HARI; // horizon exit, identik bt-moonbag-v2 (dipakai utk kartu & nadir)
const DIAM_AMBANG = 24 * JAM;
const HARGA_MATI_PCT = 0.05;
const FEE_FACTOR = 0.9875, FIXED_PER_TX = 0.002, PRINSIPAL = 5;
const ITER_BOOT = 1000;

// ============================================================================================
// BAGIAN S — saringan harga nyata (disalin PERSIS dari bt-moonbag-v2.cjs)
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
  if (bersih.length === 0) bersih = pathMentah.slice(0, 1); // fallback: anggap tutup di entry
  return bersih;
}

// ============================================================================================
// BAGIAN A — valuasi sisa posisi (identik bt-moonbag-v2, entry generik)
// ============================================================================================
function nilaiAkhir(lastPrice, lastTs, entryPrice, horizonEnd) {
  const diamMs = Math.min(horizonEnd, NOW_MS) - lastTs;
  const matiNol = diamMs > DIAM_AMBANG && (lastPrice / entryPrice) < HARGA_MATI_PCT;
  return { matiNol, ratio: matiNol ? 0 : lastPrice / entryPrice };
}
function sisaKeHorizon(frac, grossXW, nSell, lastPrice, lastTs, entry, horizonEnd, sudahAdaTp) {
  let cara;
  if (frac > 1e-9) {
    const { matiNol, ratio } = nilaiAkhir(lastPrice, lastTs, entry, horizonEnd);
    if (matiNol) cara = sudahAdaTp ? 'sisa_mati_nol' : 'mati_nol_tanpa_tp';
    else { grossXW += frac * ratio; nSell++; cara = sudahAdaTp ? 'sisa_close_horizon' : 'close_horizon_tanpa_tp'; }
  } else cara = 'habis_terjual';
  return { grossXW, nSell, cara };
}

// ============================================================================================
// BAGIAN B — dua fungsi exit E3 & M3 (pola exitB3/exitM3 bt-moonbag-v2, entry = rata-rata tertimbang tangga)
// ============================================================================================
function exitE3(path, entry, horizonEnd) {
  for (const row of path) { if (row.price_usd / entry >= 3) return { grossXW: 3, nSell: 1, cara: 'tp3', exitTs: row.ts }; }
  const last = path[path.length - 1];
  const r = sisaKeHorizon(1, 0, 0, last.price_usd, last.ts, entry, horizonEnd, false);
  return { ...r, exitTs: last.ts };
}
function exitM3(path, entry, horizonEnd) {
  let frac = 1, peak = entry, tp1 = false, tp2 = false, grossXW = 0, nSell = 0, lastPrice = entry, lastTs = path[0] ? path[0].ts : 0;
  for (const row of path) {
    const price = row.price_usd; lastPrice = price; lastTs = row.ts; peak = Math.max(peak, price);
    const m = price / entry;
    if (!tp1) {
      if (m >= 3) { grossXW += (1 / 3) * 3; frac -= 1 / 3; tp1 = true; nSell++; continue; }
    } else if (!tp2) {
      if (m >= 10) { grossXW += (1 / 3) * 10; frac -= 1 / 3; tp2 = true; nSell++; }
    } else {
      if (price <= peak * 0.5) { grossXW += frac * m; frac = 0; nSell++; return { grossXW, nSell, cara: 'trailing50_pasca10x', exitTs: row.ts }; }
    }
  }
  const r = sisaKeHorizon(frac, grossXW, nSell, lastPrice, lastTs, entry, horizonEnd, tp1);
  return { ...r, exitTs: lastTs };
}
const EXITS = { E3: exitE3, M3: exitM3 };

// ============================================================================================
// BAGIAN T — definisi tangga & simulasi isi (10/20/70 dst.), rata-rata tertimbang harmonik ala tanggaKol.ts
// ============================================================================================
const VARIAN_DEFS = {
  FULL: { levels: [{ porsi: 1, kind: 'awal' }], windowMs: 0 },
  T1: { levels: [{ porsi: 0.10, kind: 'awal' }, { porsi: 0.20, kind: 'turun', ambang: 0.70 }, { porsi: 0.70, kind: 'turun', ambang: 0.50 }], windowMs: 7 * HARI },
  T2: { levels: [{ porsi: 0.10, kind: 'awal' }, { porsi: 0.30, kind: 'turun', ambang: 0.60 }, { porsi: 0.60, kind: 'turun', ambang: 0.40 }], windowMs: 7 * HARI },
  T3: { levels: [{ porsi: 0.30, kind: 'awal' }, { porsi: 0.70, kind: 'naik', ambang: 1.3 }], windowMs: 24 * JAM },
};

function isiDanEval(posisi, namaVarian) {
  const def = VARIAN_DEFS[namaVarian];
  const { levels, windowMs } = def;
  const terisi = levels.map(() => null);
  levels.forEach((lv, i) => { if (lv.kind === 'awal') terisi[i] = { harga: posisi.entry, ts: posisi.entryTs }; });
  if (windowMs > 0) {
    const batas = posisi.entryTs + windowMs;
    for (const row of posisi.pathBersih) {
      if (row.ts <= posisi.entryTs) continue;
      if (row.ts > batas) break;
      const ratio = row.price_usd / posisi.entry;
      levels.forEach((lv, i) => {
        if (terisi[i] !== null || lv.kind === 'awal') return;
        if (lv.kind === 'turun' && ratio <= lv.ambang) terisi[i] = { harga: row.price_usd, ts: row.ts };
        else if (lv.kind === 'naik' && ratio >= lv.ambang) terisi[i] = { harga: row.price_usd, ts: row.ts };
      });
      if (terisi.every((t) => t !== null)) break;
    }
  }
  let sumPorsi = 0, sumPorsiPerHarga = 0, nBuyTx = 0;
  terisi.forEach((t, i) => { if (!t) return; sumPorsi += levels[i].porsi; sumPorsiPerHarga += levels[i].porsi / t.harga; nBuyTx++; });
  const investedUSD = sumPorsi * PRINSIPAL;
  const avgPrice = sumPorsiPerHarga > 0 ? sumPorsi / sumPorsiPerHarga : null;
  const fullyFilled = nBuyTx === levels.length;
  const levelFilled = terisi.map((t) => t !== null);
  const exit = {};
  if (avgPrice !== null && investedUSD > 0) {
    for (const [ek, fn] of Object.entries(EXITS)) {
      const raw = fn(posisi.pathBersih, avgPrice, posisi.horizonEnd);
      const netUSD = investedUSD * FEE_FACTOR * FEE_FACTOR * raw.grossXW - FIXED_PER_TX * (nBuyTx + raw.nSell) - investedUSD;
      exit[ek] = { netUSD, netPct5: netUSD / PRINSIPAL, netPctUsed: netUSD / investedUSD, grossXW: raw.grossXW, nSell: raw.nSell, cara: raw.cara };
    }
  } else {
    for (const ek of Object.keys(EXITS)) exit[ek] = { netUSD: 0, netPct5: 0, netPctUsed: null, grossXW: 0, nSell: 0, cara: 'tanpa_isi' };
  }
  return { investedUSD, nBuyTx, fullyFilled, avgPrice, levelFilled, exit };
}

// ============================================================================================
// SEMESTA 1 — "kartu" CONVICTION (disalin PERSIS dari bt-conviction.cjs / bt-moonbag-v2 SEMESTA 1)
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
    kartu.push({ chain: a.chain, ca: a.ca, pada: a.pada });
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
  posisiKartu.push({ chain: k.chain, ca: k.ca, pada: k.pada, entry: entryRow.price_usd, entryTs: entryRow.ts, path, horizonEnd });
}
console.error('[kartu] posisi:', posisiKartu.length, '| tanpa token:', noTokenK, '| tanpa snapshot:', noEntryK, 'ms=', Date.now() - t0);

// ============================================================================================
// SEMESTA 2 — "nadir" N0 v2 (disalin PERSIS dari bt-nadir-v2.cjs bagian 1-3)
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
  posisiNadir.push({ chain: tok.chain, ca: tok.ca, pada: entryRow.ts, entry: entryRow.price_usd, entryTs: entryRow.ts, path, horizonEnd });
}
console.error('[nadir] posisi N0:', posisiNadir.length, '| tanpa entry/path:', noEntryNadir, 'ms=', Date.now() - t0);

// ============================================================================================
// Terapkan saringan harga + simulasikan 4 varian tangga PER POSISI (hemat memori: buang path mentah segera)
// ============================================================================================
function prosesSemesta(list, nama) {
  for (const p of list) {
    p.pathBersih = saringPath(p.path, p.entry);
    delete p.path;
    p.varian = {};
    for (const namaVarian of Object.keys(VARIAN_DEFS)) p.varian[namaVarian] = isiDanEval(p, namaVarian);
    delete p.pathBersih;
  }
  console.error(`[${nama}] tangga dihitung utk`, list.length, 'posisi, ms=', Date.now() - t0);
}
prosesSemesta(posisiKartu, 'kartu');
prosesSemesta(posisiNadir, 'nadir');

// ============================================================================================
// BAGIAN C — ringkasan statistik
// ============================================================================================
function ringkasInti(list, variant, exitKey) {
  const n = list.length;
  if (!n) return { n: 0 };
  const arr = list.map((p) => p.varian[variant].exit[exitKey]);
  const netUSD = arr.map((a) => a.netUSD);
  const pct5 = arr.map((a) => a.netPct5);
  const used = list.map((p) => p.varian[variant].investedUSD);
  const pctUsedArr = arr.filter((a, i) => used[i] > 0).map((a) => a.netPctUsed);
  const totalUSD = netUSD.reduce((a, b) => a + b, 0);
  const meanPct5 = pct5.reduce((a, b) => a + b, 0) / n;
  const meanPctUsed = pctUsedArr.length ? pctUsedArr.reduce((a, b) => a + b, 0) / pctUsedArr.length : null;
  const winrate = netUSD.filter((x) => x > 0).length / n;
  const pctModalTerpakaiRata = used.reduce((a, b) => a + b, 0) / n / PRINSIPAL;
  let totalTanpa2 = totalUSD;
  if (n > 2) { const s = [...netUSD].sort((a, b) => b - a); totalTanpa2 = s.slice(2).reduce((a, b) => a + b, 0); }
  return { n, pctModalTerpakaiRata, meanPct5, meanPctUsed, winrate, totalUSD, totalUSDTanpa2Terbaik: totalTanpa2 };
}
function drawdownHarian(list, variant, exitKey) {
  if (!list.length) return null;
  const byDay = new Map();
  for (const p of list) { const day = new Date(p.pada).toISOString().slice(0, 10); const v = p.varian[variant].exit[exitKey].netUSD; byDay.set(day, (byDay.get(day) || 0) + v); }
  const days = [...byDay.keys()].sort();
  let cum = 0, peak = 0, maxDD = 0;
  for (const d of days) { cum += byDay.get(d); peak = Math.max(peak, cum); maxDD = Math.max(maxDD, peak - cum); }
  return maxDD;
}
function bootstrapDiff(list, variant, exitKey, iters) {
  if (!list.length) return { n: 0 };
  const byDay = new Map();
  for (const p of list) {
    const day = new Date(p.pada).toISOString().slice(0, 10);
    const diff = p.varian[variant].exit[exitKey].netPct5 - p.varian.FULL.exit[exitKey].netPct5;
    (byDay.get(day) ?? byDay.set(day, []).get(day)).push(diff);
  }
  const days = [...byDay.keys()];
  const means = [];
  for (let it = 0; it < iters; it++) {
    const sample = [];
    for (let i = 0; i < days.length; i++) sample.push(...byDay.get(days[Math.floor(Math.random() * days.length)]));
    if (sample.length) means.push(sample.reduce((a, b) => a + b, 0) / sample.length);
  }
  means.sort((a, b) => a - b);
  const point = list.reduce((a, p) => a + (p.varian[variant].exit[exitKey].netPct5 - p.varian.FULL.exit[exitKey].netPct5), 0) / list.length;
  return { n: list.length, nHari: days.length, pointDiffMeanPct: point, ci90: means.length ? [means[Math.floor(means.length * 0.05)], means[Math.floor(means.length * 0.95)]] : null };
}
const PERIODE_TES = {
  awal: (p) => { const d = new Date(p.pada).toISOString().slice(0, 10); return d >= '2026-09-03' && d <= '2026-09-12'; },
  akhir: (p) => { const d = new Date(p.pada).toISOString().slice(0, 10); return d >= '2026-09-13' && d <= '2026-09-24'; },
};
function analisisSemesta(list) {
  const out = {};
  for (const chain of ['solana', 'robinhood', 'gabungan']) {
    const sub = chain === 'gabungan' ? list : list.filter((p) => p.chain === chain);
    if (!sub.length) { out[chain] = { n: 0 }; continue; }
    const perVarian = {};
    for (const variant of Object.keys(VARIAN_DEFS)) {
      const perExit = {};
      for (const ek of Object.keys(EXITS)) {
        const inti = ringkasInti(sub, variant, ek);
        inti.maxDrawdownUSD = drawdownHarian(sub, variant, ek);
        inti.paruhWaktu = { awal: ringkasInti(sub.filter(PERIODE_TES.awal), variant, ek), akhir: ringkasInti(sub.filter(PERIODE_TES.akhir), variant, ek) };
        if (variant !== 'FULL') inti.bootstrapVsFull = bootstrapDiff(sub, variant, ek, ITER_BOOT);
        perExit[ek] = inti;
      }
      const res = { perExit };
      if (variant !== 'FULL') {
        const nLevels = VARIAN_DEFS[variant].levels.length;
        res.tingkatIsi = {};
        for (let i = 1; i < nLevels; i++) res.tingkatIsi['level' + (i + 1)] = sub.filter((p) => p.varian[variant].levelFilled[i]).length / sub.length;
        const penuh = sub.filter((p) => p.varian[variant].fullyFilled);
        res.terisiPenuh = { n: penuh.length, pctDariN: penuh.length / sub.length };
        for (const ek of Object.keys(EXITS)) res.terisiPenuh[ek] = ringkasInti(penuh, variant, ek);
      }
      perVarian[variant] = res;
    }
    out[chain] = { n: sub.length, perVarian };
  }
  return out;
}

const hasil = {
  meta: {
    versi: 'tangga-avg-v1', dijalankan: new Date(NOW_MS).toISOString(), horizonExitHari: 21, prinsipalUSD: PRINSIPAL,
    aturan: {
      FULL: '100% di harga sinyal',
      T1: '10% sinyal, +20% <=0.70x, +70% <=0.50x, masa isi 7 hari',
      T2: '10% sinyal, +30% <=0.60x, +60% <=0.40x, masa isi 7 hari',
      T3: '30% sinyal, +70% >=1.3x dalam 24 jam (kalau tidak, tetap 30%)',
      exit: 'E3 = jual semua @3x rata-rata tertimbang isi; M3 = 1/3@3x + 1/3@10x + sisa trailing50% pasca-10x',
      biaya: 'net = investedUSD*0.9875^2*grossXW - 0.002*(nBeliTx+nJualTx) - investedUSD; porsi tak terisi = tunai (0)',
    },
    saringanHarga: { konfirmasiJendelaMenit: 3, konfirmasiRasio: 0.7, likuiditasMinUSD: 5000, likuiditasPctNilai: 0.05, lonjakanX: 20, lonjakanBalikPct: 0.5 },
    ringkasanData: {
      kartu: { totalEvent: kartu.length, tanpaTokenRow: noTokenK, tanpaSnapshot: noEntryK, posisi: posisiKartu.length },
      nadir: { universe: universe.length, tanpaTokenRow: noTokenN, tanpaSnapshotA: noEntryAN, pumpTercapai: nPumpN, zonaTersentuh: nZonaN, tanpaEntryPathNadir: noEntryNadir, posisi: posisiNadir.length },
    },
  },
  kartu: analisisSemesta(posisiKartu),
  nadir: analisisSemesta(posisiNadir),
};
console.log(JSON.stringify(hasil, null, 2));
console.error('SELESAI, total waktu ms:', Date.now() - t0);
