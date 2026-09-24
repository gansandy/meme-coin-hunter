// bt-moonbag.cjs — backtest ATURAN MOONBAG (pemilik: "kalau ada token running 100x ke atas,
// jual semua di 3x = tidak ada cerita $6 jadi $1 juta"). Tujuan: cari exit yang tetap ambil modal
// TAPI menangkap ekor runner besar (>=10x/50x/100x), tanpa merusak rata-rata semesta.
//
// PEMBENTUKAN TITIK MASUK: disalin PERSIS dari dua skrip acuan, TIDAK diubah kecuali horizon exit:
//   - SEMESTA "kartu"  = docs/riset/skrip/konviksi-bt/bt-conviction.cjs, bagian 1) & 2) (evaluasiPemicu +
//     dedup layakUlang), chain solana & robinhood, seluruh kol_alert yang ada di DB (rentang alert ~3-24 Sep).
//   - SEMESTA "nadir"  = docs/riset/skrip/nadir-bt/bt-nadir-v2.cjs, bagian 1)-3) (universe alert pertama per
//     token 3-21 Sep, deteksi pump>=3x causal, sentuh zona nadir 10-30% dari puncak berjalan, TANPA filter
//     "hidup 24 jam" -- itu v2, memperbaiki look-ahead v1). Titik masuk N0 = nadir + 2 menit (konvensi latensi
//     eksekusi yang sama dipakai semua skrip lain).
// Baca-saja, DB dibuka readonly. Model biaya disalin dari nadir v2 (FEE_FACTOR^2 dikali gross multiple,
// FIXED_PER_TX per transaksi termasuk beli, prinsipal $5/posisi).
//
// PERUBAHAN vs acuan (hanya EXIT + horizon, dikunci di bawah SEBELUM skrip dijalankan):
//   - Horizon diperpanjang dari 7 hari -> 21 hari (supaya runner lambat kelihatan), dibatasi data yang
//     tersedia (path berhenti wajar bila snapshot habis lebih awal).
//   - Valuasi posisi yang belum tertutup saat horizon: nilai = harga snapshot terakhir yang ada
//     (mark-to-last); KECUALI token dianggap mati (snapshot berhenti >24 jam DAN harga terakhir <5% harga
//     masuk) -> nilai 0, TANPA transaksi jual/biaya jual (identik nilaiAkhir() nadir v2).
//   - "puncak" (max harga/entry) posisi dihitung dari SELURUH path yang tersedia dalam horizon 21 hari,
//     independen dari aturan exit -- dipakai untuk klasifikasi ekor (>=10x/50x/100x) & distribusi.
//
// EXIT DIKUNCI (enam varian, semua reksadana $5/posisi, tanpa slippage tambahan di luar FEE_FACTOR):
//   B3 — jual semua di 3x (baseline kartu, existing).
//   BT — 50% di 2x, 25% di 4x, sisa 25% trailing 40% dari puncak (exit saat harga <= puncak*0.6),
//        stop -60% dari entry (harga <= entry*0.4) HANYA berlaku sebelum 2x tersentuh. (baseline nadir ET).
//   M1 — jual 1/3 di 3x (modal kembali), sisa 2/3 trailing 50% dari puncak (harga <= puncak*0.5), tanpa stop.
//   M2 — jual 50% di 2x, 25% di 5x, sisa 25% trailing 60% dari puncak (harga <= puncak*0.4), tanpa stop.
//   M3 — jual 1/3 di 3x, 1/3 di 10x (sebelum 10x: TANPA trailing sama sekali), sisa 1/3 trailing 50% dari
//        puncak MULAI SESUDAH 10x tersentuh (harga <= puncak*0.5), tanpa stop.
//   M4 — jual 50% di 2x, sisa 50% (moonbag) dipegang TANPA trailing sampai horizon; exit moonbag hanya bila
//        turun -90% dari puncak (harga <= puncak*0.1). Sebelum 2x tersentuh: tanpa stop, resolve di horizon.
'use strict';
const Database = require('better-sqlite3');
const db = new Database('/opt/memehunter/data/hunter.db', { readonly: true });

const t0 = Date.now();
const NOW_MS = t0; // waktu skrip dijalankan, dikunci sekali (sama seperti nadir v2)
const MIN = 60000, JAM = 3600000, HARI = 86400000;
const HORIZON = 21 * HARI;
const DIAM_AMBANG = 24 * JAM;
const HARGA_MATI_PCT = 0.05;
const FEE_FACTOR = 0.9875, FIXED_PER_TX = 0.002, PRINSIPAL = 5;
const ITER_BOOT = 1000;

// ============================================================================================
// BAGIAN A — model biaya & valuasi sisa posisi (identik nadir v2, dipakai semua exit di bawah)
// ============================================================================================
function nilaiAkhir(lastPrice, lastTs, entryPrice, horizonEnd) {
  const diamMs = Math.min(horizonEnd, NOW_MS) - lastTs;
  const matiNol = diamMs > DIAM_AMBANG && (lastPrice / entryPrice) < HARGA_MATI_PCT;
  return { matiNol, ratio: matiNol ? 0 : lastPrice / entryPrice };
}
function hitungNet(grossXW, nSell) {
  const gross = PRINSIPAL * FEE_FACTOR * FEE_FACTOR * grossXW;
  const biaya = FIXED_PER_TX * (1 + nSell); // 1 beli + nSell jual
  const netUSD = gross - biaya - PRINSIPAL;
  return { netUSD, netPct: netUSD / PRINSIPAL };
}
function peakOf(path, entry) {
  let pk = 0;
  for (const r of path) pk = Math.max(pk, r.price_usd / entry);
  return pk;
}
// tutup sisa fraksi (frac) yang belum terjual saat data/horizon habis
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
// BAGIAN B — enam fungsi exit (kunci di atas)
// ============================================================================================
function exitB3(path, entry, horizonEnd) {
  for (const row of path) { if (row.price_usd / entry >= 3) return { grossXW: 3, nSell: 1, cara: 'tp3', exitTs: row.ts }; }
  const last = path[path.length - 1];
  const r = sisaKeHorizon(1, 0, 0, last.price_usd, last.ts, entry, horizonEnd, false);
  return { ...r, exitTs: last.ts };
}
function exitBT(path, entry, horizonEnd) {
  let frac = 1, peak = entry, tp1 = false, tp2 = false, grossXW = 0, nSell = 0, lastPrice = entry, lastTs = path[0] ? path[0].ts : 0;
  for (const row of path) {
    const price = row.price_usd; lastPrice = price; lastTs = row.ts; peak = Math.max(peak, price);
    const m = price / entry;
    if (!tp1) {
      if (m <= 0.4) { grossXW += frac * m; frac = 0; nSell++; return { grossXW, nSell, cara: 'stop60_sebelum_tp1', exitTs: row.ts }; }
      if (m >= 2) { grossXW += 0.5 * 2; frac -= 0.5; tp1 = true; nSell++; continue; }
    } else if (!tp2) {
      if (m >= 4) { grossXW += 0.25 * 4; frac -= 0.25; tp2 = true; nSell++; }
    } else {
      if (price <= peak * 0.6) { grossXW += frac * m; frac = 0; nSell++; return { grossXW, nSell, cara: 'trailing40_dari_puncak', exitTs: row.ts }; }
    }
  }
  const r = sisaKeHorizon(frac, grossXW, nSell, lastPrice, lastTs, entry, horizonEnd, tp1);
  return { ...r, exitTs: lastTs };
}
function exitM1(path, entry, horizonEnd) {
  let frac = 1, peak = entry, tp1 = false, grossXW = 0, nSell = 0, lastPrice = entry, lastTs = path[0] ? path[0].ts : 0;
  for (const row of path) {
    const price = row.price_usd; lastPrice = price; lastTs = row.ts; peak = Math.max(peak, price);
    const m = price / entry;
    if (!tp1) {
      if (m >= 3) { grossXW += (1 / 3) * 3; frac -= 1 / 3; tp1 = true; nSell++; continue; }
    } else {
      if (price <= peak * 0.5) { grossXW += frac * m; frac = 0; nSell++; return { grossXW, nSell, cara: 'trailing50_dari_puncak', exitTs: row.ts }; }
    }
  }
  const r = sisaKeHorizon(frac, grossXW, nSell, lastPrice, lastTs, entry, horizonEnd, tp1);
  return { ...r, exitTs: lastTs };
}
function exitM2(path, entry, horizonEnd) {
  let frac = 1, peak = entry, tp1 = false, tp2 = false, grossXW = 0, nSell = 0, lastPrice = entry, lastTs = path[0] ? path[0].ts : 0;
  for (const row of path) {
    const price = row.price_usd; lastPrice = price; lastTs = row.ts; peak = Math.max(peak, price);
    const m = price / entry;
    if (!tp1) {
      if (m >= 2) { grossXW += 0.5 * 2; frac -= 0.5; tp1 = true; nSell++; continue; }
    } else if (!tp2) {
      if (m >= 5) { grossXW += 0.25 * 5; frac -= 0.25; tp2 = true; nSell++; }
    } else {
      if (price <= peak * 0.4) { grossXW += frac * m; frac = 0; nSell++; return { grossXW, nSell, cara: 'trailing60_dari_puncak', exitTs: row.ts }; }
    }
  }
  const r = sisaKeHorizon(frac, grossXW, nSell, lastPrice, lastTs, entry, horizonEnd, tp1);
  return { ...r, exitTs: lastTs };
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
function exitM4(path, entry, horizonEnd) {
  let frac = 1, peak = entry, tp1 = false, grossXW = 0, nSell = 0, lastPrice = entry, lastTs = path[0] ? path[0].ts : 0;
  for (const row of path) {
    const price = row.price_usd; lastPrice = price; lastTs = row.ts; peak = Math.max(peak, price);
    const m = price / entry;
    if (!tp1) {
      if (m >= 2) { grossXW += 0.5 * 2; frac -= 0.5; tp1 = true; nSell++; continue; }
    } else {
      if (price <= peak * 0.1) { grossXW += frac * m; frac = 0; nSell++; return { grossXW, nSell, cara: 'stop90_moonbag', exitTs: row.ts }; }
    }
  }
  const r = sisaKeHorizon(frac, grossXW, nSell, lastPrice, lastTs, entry, horizonEnd, tp1);
  return { ...r, exitTs: lastTs };
}
const RULES = { B3: exitB3, BT: exitBT, M1: exitM1, M2: exitM2, M3: exitM3, M4: exitM4 };

function pasangHasilExit(posisi) {
  posisi.exit = {};
  for (const [rk, fn] of Object.entries(RULES)) {
    const raw = fn(posisi.path, posisi.entry, posisi.horizonEnd);
    posisi.exit[rk] = { ...raw, ...hitungNet(raw.grossXW, raw.nSell) };
  }
  posisi.puncak = peakOf(posisi.path, posisi.entry);
}

// ============================================================================================
// SEMESTA 1 — "kartu" conviction (disalin dari bt-conviction.cjs bagian 1 & 2, TIDAK diubah)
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
const pathStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');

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
for (const p of posisiKartu) pasangHasilExit(p);
console.error('[kartu] exit dihitung, ms=', Date.now() - t0);

// ============================================================================================
// SEMESTA 2 — "nadir" N0 v2 (disalin dari bt-nadir-v2.cjs bagian 1-3, TIDAK diubah)
// ============================================================================================
const SCAN_CAP = 45 * HARI;
const semuaAlertN = semuaAlert; // sumber sama
const grupN = new Map();
for (const a of semuaAlertN) { const k = a.chain + '|' + a.ca; (grupN.get(k) ?? grupN.set(k, []).get(k)).push(a); }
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
for (const p of posisiNadir) pasangHasilExit(p);
console.error('[nadir] exit dihitung, ms=', Date.now() - t0);

// ============================================================================================
// BAGIAN C — ringkasan statistik
// ============================================================================================
function ringkasDasar(list, rk) {
  const n = list.length;
  if (!n) return { n: 0 };
  const netUSD = list.map((p) => p.exit[rk].netUSD);
  const netPct = list.map((p) => p.exit[rk].netPct);
  const s = [...netPct].sort((a, b) => a - b);
  const mean = netPct.reduce((a, b) => a + b, 0) / n;
  const median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  const win = netPct.filter((x) => x > 0).length / n;
  const totalUSD = netUSD.reduce((a, b) => a + b, 0);
  let totalTanpa2 = totalUSD;
  if (n > 2) { const s2 = [...netUSD].sort((a, b) => b - a); totalTanpa2 = s2.slice(2).reduce((a, b) => a + b, 0); }
  return { n, meanPct: mean, medianPct: median, winrate: win, totalUSD, totalUSDTanpa2Terbaik: totalTanpa2 };
}
function sumbanganEkor(list, rk, ambangX) {
  const ekor = list.filter((p) => p.puncak >= ambangX);
  const totalSemua = list.reduce((a, p) => a + p.exit[rk].netUSD, 0);
  const totalEkor = ekor.reduce((a, p) => a + p.exit[rk].netUSD, 0);
  const xRealisasiRata = ekor.length ? ekor.reduce((a, p) => a + p.exit[rk].grossXW, 0) / ekor.length : null;
  return { nPosisi: ekor.length, totalUSD: totalEkor, pctDariTotalUSD: totalSemua !== 0 ? totalEkor / totalSemua : null, xRealisasiRata };
}
function bootstrapDiff(list, rk, baselineKey, iters) {
  if (!list.length) return { n: 0 };
  const byDay = new Map();
  for (const p of list) {
    const day = new Date(p.pada).toISOString().slice(0, 10);
    const diff = p.exit[rk].netPct - p.exit[baselineKey].netPct;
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
  const point = list.reduce((a, p) => a + (p.exit[rk].netPct - p.exit[baselineKey].netPct), 0) / list.length;
  return { n: list.length, nHari: days.length, pointDiffMeanPct: point, ci90: means.length ? [means[Math.floor(means.length * 0.05)], means[Math.floor(means.length * 0.95)]] : null };
}
function distribusiPuncak(list) {
  const arr = list.map((p) => p.puncak).sort((a, b) => a - b);
  const n = arr.length;
  if (!n) return { n: 0 };
  const pct = (q) => arr[Math.min(n - 1, Math.floor(q * n))];
  return {
    n, p10: pct(0.10), p25: pct(0.25), p50: pct(0.50), p75: pct(0.75), p90: pct(0.90), p95: pct(0.95), max: arr[n - 1],
    bucket: {
      '<2x': arr.filter((x) => x < 2).length,
      '2-5x': arr.filter((x) => x >= 2 && x < 5).length,
      '5-10x': arr.filter((x) => x >= 5 && x < 10).length,
      '10-50x': arr.filter((x) => x >= 10 && x < 50).length,
      '50-100x': arr.filter((x) => x >= 50 && x < 100).length,
      '>=100x': arr.filter((x) => x >= 100).length,
    },
  };
}
function analisisSemesta(list) {
  const out = {};
  for (const chain of ['solana', 'robinhood', 'gabungan']) {
    const sub = chain === 'gabungan' ? list : list.filter((p) => p.chain === chain);
    if (!sub.length) { out[chain] = { n: 0 }; continue; }
    const perExit = {};
    for (const rk of Object.keys(RULES)) {
      perExit[rk] = {
        total: ringkasDasar(sub, rk),
        ekor10x: sumbanganEkor(sub, rk, 10),
        ekor50x: sumbanganEkor(sub, rk, 50),
        ekor100x: sumbanganEkor(sub, rk, 100),
        bootstrapVsB3: rk === 'B3' ? null : bootstrapDiff(sub, rk, 'B3', ITER_BOOT),
      };
    }
    const sorted = [...sub].sort((a, b) => a.pada - b.pada);
    const mid = Math.floor(sorted.length / 2);
    const awal = sorted.slice(0, mid), akhir = sorted.slice(mid);
    const paruhWaktu = {};
    for (const rk of Object.keys(RULES)) paruhWaktu[rk] = { awal: ringkasDasar(awal, rk), akhir: ringkasDasar(akhir, rk) };
    out[chain] = { n: sub.length, perExit, paruhWaktu, distribusiPuncak: distribusiPuncak(sub) };
  }
  return out;
}

const hasil = {
  meta: {
    dijalankan: new Date(NOW_MS).toISOString(), horizonHari: 21, prinsipalUSD: PRINSIPAL,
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
