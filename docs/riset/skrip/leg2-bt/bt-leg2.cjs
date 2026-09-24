// Backtest LEG2 — hipotesis trader BSC/China & James Bull: "jangan beli gelombang pertama;
// masuk di GELOMBANG KEDUA setelah konsolidasi (sideways) pasca pump pertama".
// Baca-saja, DB dibuka readonly. Gaya & model biaya diturunkan dari
// docs/riset/skrip/konviksi-bt/{bt-conviction.cjs,bt-kejar.cjs,bt-probe.cjs} (dibaca sebelum menulis skrip ini).
// TIDAK mengubah file-file itu.
//
// ATURAN DIKUNCI (tulis sebelum menjalankan, tidak diubah setelah lihat hasil):
// - SEMESTA: token Solana & Robinhood (& BSC bila datanya cukup) yang PERTAMA KALI muncul di kol_alert
//   pada 3-24 Sep 2026 (tanggal ISO dari `pada`, meniru konvensi split-waktu skrip lain), DAN punya
//   snapshot >= 6 jam sesudah alert pertama (bukti data cukup panjang untuk menilai konsolidasi/entry).
// - A = harga eksekusi 2 menit sesudah alert pertama (konvensi "tanpa look-ahead + latensi realistis"
//   dari bt-conviction.cjs/bt-kejar.cjs/bt-probe.cjs, dipertahankan di sini).
// - P1: dari A, H1(t) = harga MAKSIMUM berjalan sejak A s.d. waktu t (causal, bukan look-ahead).
//   P1 "terjadi" begitu H1(t) >= 2*A untuk pertama kali.
// - Konsolidasi (hanya dicari SETELAH P1 terjadi, dalam jendela pada..pada+24 jam):
//   * harga masuk zona [45%,80%] * H1(t) -> mulai jendela kandidat (min=max=harga saat itu).
//   * jendela diperbarui snapshot demi snapshot: bila low jendela turun < 40% * H1(t) ATAU rentang
//     (max/min - 1) > 35% -> jendela DIRESET (invalidasi), lalu dicoba mulai ulang dari snapshot saat itu
//     bila masih di zona 45-80%.
//   * begitu jendela sudah berjalan >= 30 menit berturut-turut tanpa pelanggaran -> KONSOLIDASI terkonfirmasi,
//     R = batas atas rentang (max harga dalam jendela) dikunci saat itu.
// - MASUK L2: snapshot PERTAMA sesudah R terkonfirmasi dengan harga > R * 1,05, tetap di dalam jendela
//   24 jam sejak alert. Satu masuk per token. Bila tidak ada breakout dalam 24 jam -> token tercatat
//   "konsolidasi tapi tanpa breakout" (dihitung di cakupan, TIDAK dihitung sebagai posisi L2).
// - Pembanding L1: masuk di A (semua anggota semesta, apa pun nasib P1/konsolidasinya).
// - Pembanding L1s ("kejar pucuk"): masuk di snapshot PERTAMA dengan harga >= 2*A (persis titik H1(t)
//   pertama kali >= 2*A). Dicari di seluruh path yang diambil (s.d. 10 hari sejak alert); bila 2x tidak
//   pernah tercapai dalam jendela itu -> token TIDAK punya posisi L1s (dilaporkan terpisah, bukan 0 paksa).
// - EXIT (SAMA untuk L1/L1s/L2, horizon 72 jam DARI TITIK MASUK masing-masing, tutup di harga
//   terakhir yang tersedia bila data terpotong sebelum 72 jam):
//   * jual 50% saat harga >= 2x harga masuk (jika belum jual apa pun): eksekusi di 2x persis.
//   * jual 25% (dari porsi awal) saat harga >= 4x harga masuk (hanya berlaku sesudah tahap 2x tadi):
//     eksekusi di 4x persis.
//   * sisa 25% trailing stop -40% dari PUNCAK harga sejak MASUK (bukan sejak 2x); dijual saat harga
//     <= puncak * 0,6, atau ditutup di harga terakhir/72 jam bila trailing tak tersentuh.
//   * SEBELUM 2x tersentuh: tanpa stop KECUALI harga jatuh ke <= 0,4 * harga masuk (-60%) -> jual semua
//     saat itu juga.
//   * Sesudah 2x tersentuh tapi sebelum 4x: porsi yang tersisa (50%) DITAHAN tanpa aturan stop tambahan
//     sampai 4x tersentuh atau horizon 72 jam (mengikuti pola "trailing hanya utk tahap akhir" di
//     simRuleB bt-conviction.cjs, diperluas jadi 2 tahap TP + 1 tahap trailing).
// - Biaya: model biaya SKRIP ASLI per transaksi, diturunkan sama seperti bt-probe.cjs (diverifikasi di
//   sana aljabar identik dgn FEE(x) asli utk 1 beli + 1 jual): FEE_FACTOR = 0.9875 per transaksi
//   (potongan multiplikatif di sisi beli MAUPUN tiap jual), FIXED_PER_TX = 0.002 per transaksi
//   (0.004/2 dari formula asli). Total transaksi = 1 beli + jumlah kaki jual yang benar-benar terjadi
//   (1-3 tergantung berapa tahap TP/stop yang tersentuh).
'use strict';
const Database = require('better-sqlite3');
const db = new Database('/opt/memehunter/data/hunter.db', { readonly: true });

const CHAINS = ['solana', 'robinhood', 'bsc'];
const HARI_MS = 86400000;
const JAM_MS = 3600000;
const JENDELA_ENTRY_L2 = 24 * JAM_MS; // batas waktu cari konsolidasi + breakout L2
const PATH_HORIZON = 10 * HARI_MS; // cakupan path yang diambil per token (cukup utk L1s + exit 72j)
const EXIT_HORIZON = 72 * JAM_MS;
const MIN_DATA_6JAM = 6 * JAM_MS;

const t0 = Date.now();

// ---- 1) semesta: (chain,ca) dgn alert PERTAMA di kol_alert jatuh 3-24 Sep 2026 ----
const semuaAlert = db.prepare(
  `SELECT chain, ca, MIN(pada) AS pada FROM kol_alert WHERE chain IN (${CHAINS.map(() => '?').join(',')}) AND ca IS NOT NULL GROUP BY chain, ca`
).all(...CHAINS);
const universe = semuaAlert.filter((r) => {
  const d = new Date(r.pada).toISOString().slice(0, 10);
  return d >= '2026-09-03' && d <= '2026-09-24';
});
console.error('universe kandidat (alert pertama 3-24 Sep):', universe.length, JSON.stringify(
  Object.fromEntries(CHAINS.map((c) => [c, universe.filter((u) => u.chain === c).length]))
));

// ---- 2) statement harga ----
const tokStmt = db.prepare('SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)');
const entryStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1');
const dataCukupStmt = db.prepare('SELECT 1 FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 LIMIT 1');
const pathStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');

let noToken = 0, noEntry = 0, noData6jam = 0;
const tokens = [];
for (const u of universe) {
  const t = tokStmt.get(u.chain, u.ca);
  if (!t) { noToken++; continue; }
  const entryRow = entryStmt.get(t.id, u.pada + 2 * 60000);
  if (!entryRow) { noEntry++; continue; }
  const cukup = dataCukupStmt.get(t.id, u.pada + MIN_DATA_6JAM);
  if (!cukup) { noData6jam++; continue; }
  const path = pathStmt.all(t.id, entryRow.ts, u.pada + PATH_HORIZON);
  if (!path.length) { noEntry++; continue; }
  tokens.push({ chain: u.chain, ca: u.ca, pada: u.pada, A: entryRow.price_usd, entryTsA: entryRow.ts, path });
}
console.error('tanpa token row:', noToken, '| tanpa snapshot entry:', noEntry, '| tanpa data >=6j:', noData6jam, '| lolos dasar:', tokens.length, '| waktu ms:', Date.now() - t0);

// ---- 3) deteksi P1 -> konsolidasi -> breakout L2 (causal, jendela 24 jam) ----
function deteksiKonsolidasi(token) {
  const { pada, A, path } = token;
  const batasWaktu = pada + JENDELA_ENTRY_L2;
  let runMax = A;
  let pumpMet = false;
  let win = null; // { start, min, max }
  let R = null, consolidasiTs = null;
  let l1sEntry = null; // snapshot pertama harga >= 2*A (di sluruh path, tidak dibatasi 24 jam)
  let l2Entry = null;

  for (const row of path) {
    if (row.ts <= token.entryTsA) continue; // mulai sesudah titik A sendiri
    const price = row.price_usd;
    if (l1sEntry === null && price >= 2 * A) l1sEntry = { ts: row.ts, price };

    if (row.ts > batasWaktu) {
      // di luar jendela 24 jam: masih boleh isi l1sEntry (dicari di seluruh path), tapi P1/konsolidasi/L2
      // dikunci hanya dalam 24 jam -> hentikan proses P1/konsolidasi/L2 begitu lewat batas, kecuali
      // l1sEntry belum ketemu (lanjut scan tapi tanpa proses konsolidasi lagi).
      if (l1sEntry !== null) break;
      continue;
    }

    runMax = Math.max(runMax, price);
    if (!pumpMet && runMax >= 2 * A) pumpMet = true;
    if (!pumpMet) continue;
    if (R !== null) continue; // konsolidasi sudah terkonfirmasi, tinggal cari breakout di loop kedua

    const H1 = runMax;
    const ratio = price / H1;
    if (win === null) {
      if (ratio >= 0.45 && ratio <= 0.80) win = { start: row.ts, min: price, max: price };
      continue;
    }
    const newMin = Math.min(win.min, price);
    const newMax = Math.max(win.max, price);
    const lowRatio = newMin / H1;
    const rangePct = newMax / newMin - 1;
    if (lowRatio < 0.40 || rangePct > 0.35) {
      win = (ratio >= 0.45 && ratio <= 0.80) ? { start: row.ts, min: price, max: price } : null;
      continue;
    }
    win.min = newMin; win.max = newMax;
    if (row.ts - win.start >= 30 * 60000) {
      R = win.max; consolidasiTs = row.ts;
    }
  }

  // cari breakout L2 (snapshot pertama > R*1.05) sesudah R terkonfirmasi, tetap <= batasWaktu
  if (R !== null) {
    for (const row of path) {
      if (row.ts <= consolidasiTs || row.ts > batasWaktu) continue;
      if (row.price_usd > R * 1.05) { l2Entry = { ts: row.ts, price: row.price_usd }; break; }
    }
  }
  return { pumpMet, konsolidasi: R !== null, R, consolidasiTs, l1sEntry, l2Entry };
}

let nPump = 0, nKonsolidasi = 0, nL2Entry = 0, nL1s = 0;
for (const tok of tokens) {
  tok.det = deteksiKonsolidasi(tok);
  if (tok.det.pumpMet) nPump++;
  if (tok.det.konsolidasi) nKonsolidasi++;
  if (tok.det.l2Entry) nL2Entry++;
  if (tok.det.l1sEntry) nL1s++;
}
console.error('P1 tercapai:', nPump, '| konsolidasi terkonfirmasi:', nKonsolidasi, '| breakout L2 (<24j):', nL2Entry, '| L1s (2x tercapai, seluruh path):', nL1s, '| waktu ms:', Date.now() - t0);

// ---- 4) simulasi exit (sama utk L1/L1s/L2), biaya per transaksi ----
const FEE_FACTOR = 0.9875;
const FIXED_PER_TX = 0.002;

function simExit(path, entryPrice, entryTs) {
  const cutoff = entryTs + EXIT_HORIZON;
  const sub = path.filter((r) => r.ts >= entryTs && r.ts <= cutoff);
  if (!sub.length) return null;
  let frac = 1.0, peak = entryPrice, tp1 = false, tp2 = false, stopped = false;
  let grossXW = 0, nSell = 0, lastPrice = entryPrice, lastTs = entryTs;
  for (const row of sub) {
    const price = row.price_usd;
    lastPrice = price; lastTs = row.ts;
    peak = Math.max(peak, price);
    const m = price / entryPrice;
    if (!tp1) {
      if (m <= 0.4) { grossXW += frac * m; frac = 0; stopped = true; nSell++; break; }
      if (m >= 2) { grossXW += 0.5 * 2; frac -= 0.5; tp1 = true; nSell++; continue; }
    } else if (!tp2) {
      if (m >= 4) { grossXW += 0.25 * 4; frac -= 0.25; tp2 = true; nSell++; }
    } else {
      if (price <= peak * 0.6) { grossXW += frac * m; frac = 0; nSell++; break; }
    }
  }
  if (frac > 0) { grossXW += frac * (lastPrice / entryPrice); nSell++; }
  const truncated = lastTs < cutoff - JAM_MS;
  const grossProceedsUSD = 5 * FEE_FACTOR * FEE_FACTOR * grossXW; // FEE_FACTOR beli * FEE_FACTOR jual (linear, lihat komentar header)
  const biayaTetap = FIXED_PER_TX * (1 + nSell);
  const netUSD = grossProceedsUSD - biayaTetap - 5;
  return { netUSD, netPct: netUSD / 5, nSell, tp1, tp2, stopped, truncated, entryTs, exitTs: lastTs, holdJam: (lastTs - entryTs) / JAM_MS };
}

const posisi = { L1: [], L1s: [], L2: [] };
for (const tok of tokens) {
  const l1 = simExit(tok.path, tok.A, tok.entryTsA);
  if (l1) posisi.L1.push({ chain: tok.chain, ca: tok.ca, pada: tok.pada, ...l1 });
  if (tok.det.l1sEntry) {
    const r = simExit(tok.path, tok.det.l1sEntry.price, tok.det.l1sEntry.ts);
    if (r) posisi.L1s.push({ chain: tok.chain, ca: tok.ca, pada: tok.pada, ...r });
  }
  if (tok.det.l2Entry) {
    const r = simExit(tok.path, tok.det.l2Entry.price, tok.det.l2Entry.ts);
    if (r) posisi.L2.push({ chain: tok.chain, ca: tok.ca, pada: tok.pada, ...r });
  }
}
console.error('posisi L1/L1s/L2:', posisi.L1.length, posisi.L1s.length, posisi.L2.length, '| waktu ms:', Date.now() - t0);

// ---- 5) ringkasan ----
function ringkas(list) {
  const n = list.length;
  if (!n) return { n: 0 };
  const netUSD = list.map((p) => p.netUSD);
  const netPct = list.map((p) => p.netPct);
  const win = list.filter((p) => p.netUSD > 0).length / n;
  const totalUSD = netUSD.reduce((a, b) => a + b, 0);
  const meanPct = netPct.reduce((a, b) => a + b, 0) / n;
  let tanpa2USD = totalUSD;
  if (n > 2) { const sorted = [...netUSD].sort((a, b) => b - a); tanpa2USD = sorted.slice(2).reduce((a, b) => a + b, 0); }
  const hold = [...list.map((p) => p.holdJam)].sort((a, b) => a - b);
  const medHold = hold.length % 2 ? hold[(hold.length - 1) / 2] : (hold[hold.length / 2 - 1] + hold[hold.length / 2]) / 2;
  return { n, winrate: win, meanPctPerPosisi: meanPct, totalUSD, pnlTanpa2TerbaikUSD: tanpa2USD, medianHoldJam: medHold };
}

const PERIODE = [
  { nama: '3-13Sep', tes: (p) => { const d = new Date(p.pada).toISOString().slice(0, 10); return d >= '2026-09-03' && d <= '2026-09-13'; } },
  { nama: '14-24Sep', tes: (p) => { const d = new Date(p.pada).toISOString().slice(0, 10); return d >= '2026-09-14' && d <= '2026-09-24'; } },
];

function laporanStrategi(list) {
  const out = { semua: ringkas(list), perPeriode: {} };
  for (const per of PERIODE) out.perPeriode[per.nama] = ringkas(list.filter(per.tes));
  return out;
}

const laporan = {};
for (const chain of CHAINS) {
  laporan[chain] = {};
  for (const nama of ['L1', 'L1s', 'L2']) laporan[chain][nama] = laporanStrategi(posisi[nama].filter((p) => p.chain === chain));
}
laporan.gabungan = {};
for (const nama of ['L1', 'L1s', 'L2']) laporan.gabungan[nama] = laporanStrategi(posisi[nama]);

// ---- 6) bootstrap per HARI (1000x) CI90% selisih L2-L1 dan L2-L1s, per chain + gabungan ----
function bootstrapDiff(listA, listB, iters) {
  // pasangkan per (chain,ca): hanya token yg py KEDUA posisi (A dan B) yg dipakai utk selisih per-token,
  // di-blok per hari alert token itu.
  const mapB = new Map(listB.map((p) => [p.chain + '|' + p.ca, p]));
  const paired = [];
  for (const a of listA) {
    const b = mapB.get(a.chain + '|' + a.ca);
    if (b) paired.push({ pada: a.pada, diff: a.netPct - b.netPct });
  }
  if (!paired.length) return { n: 0, pointDiff: null, ci90: null };
  const byDay = new Map();
  for (const p of paired) {
    const day = new Date(p.pada).toISOString().slice(0, 10);
    (byDay.get(day) ?? byDay.set(day, []).get(day)).push(p.diff);
  }
  const days = [...byDay.keys()];
  const diffs = [];
  for (let it = 0; it < iters; it++) {
    const sample = [];
    for (let i = 0; i < days.length; i++) sample.push(...byDay.get(days[Math.floor(Math.random() * days.length)]));
    if (!sample.length) continue;
    diffs.push(sample.reduce((a, b) => a + b, 0) / sample.length);
  }
  diffs.sort((a, b) => a - b);
  const pointDiff = paired.reduce((a, p) => a + p.diff, 0) / paired.length;
  return {
    n: paired.length, nHari: days.length, pointDiff,
    ci90: diffs.length ? [diffs[Math.floor(diffs.length * 0.05)], diffs[Math.floor(diffs.length * 0.95)]] : null,
  };
}

const ITER = 1000;
const bootstrap = {};
for (const chain of CHAINS) {
  bootstrap[chain] = {
    'L2-L1': bootstrapDiff(posisi.L2.filter((p) => p.chain === chain), posisi.L1.filter((p) => p.chain === chain), ITER),
    'L2-L1s': bootstrapDiff(posisi.L2.filter((p) => p.chain === chain), posisi.L1s.filter((p) => p.chain === chain), ITER),
  };
}
bootstrap.gabungan = {
  'L2-L1': bootstrapDiff(posisi.L2, posisi.L1, ITER),
  'L2-L1s': bootstrapDiff(posisi.L2, posisi.L1s, ITER),
};

// ---- 7) cakupan konsolidasi per chain ----
const cakupan = {};
for (const chain of CHAINS) {
  const sub = tokens.filter((t) => t.chain === chain);
  cakupan[chain] = {
    nSemesta: sub.length,
    pumpTercapai: sub.filter((t) => t.det.pumpMet).length,
    konsolidasiTerkonfirmasi: sub.filter((t) => t.det.konsolidasi).length,
    breakoutL2dlm24j: sub.filter((t) => t.det.l2Entry).length,
    l1sTercapai: sub.filter((t) => t.det.l1sEntry).length,
  };
}

console.log(JSON.stringify({
  ringkasanData: {
    universeKandidat: universe.length, tanpaTokenRow: noToken, tanpaSnapshotEntry: noEntry, tanpaData6Jam: noData6jam,
    lolosDasar: tokens.length, pumpTercapai: nPump, konsolidasiTerkonfirmasi: nKonsolidasi, breakoutL2: nL2Entry, l1sTercapai: nL1s,
    nPosisi: { L1: posisi.L1.length, L1s: posisi.L1s.length, L2: posisi.L2.length },
    waktuTotalMs: Date.now() - t0,
  },
  cakupan,
  laporan,
  bootstrap,
}, null, 2));
console.error('SELESAI, total waktu ms:', Date.now() - t0);
