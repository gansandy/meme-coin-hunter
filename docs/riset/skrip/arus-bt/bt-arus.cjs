// bt-arus.cjs — backtest ATURAN ARUS DOMPET (holder flow) sebagai gerbang tahan/keluar di ATAS dua metode
// masuk yang sudah ada di repo (disalin, TIDAK diubah logikanya):
//   - "conviction" : kartu conviction (docs/riset/skrip/konviksi-bt/bt-conviction.cjs, evaluasiPemicu+dedup)
//   - "nadir"      : entri N0 (docs/riset/skrip/nadir-bt/bt-nadir-v2.cjs, pump>=3x lalu sentuh zona 10-30% dari puncak)
// Baca-saja, DB dibuka readonly. Model biaya IDENTIK skrip lain di repo.
'use strict';
const Database = require('better-sqlite3');
const db = new Database('/opt/memehunter/data/hunter.db', { readonly: true });

const t0 = Date.now();
const NOW_MS = t0; // dikunci sekali, dipakai konsisten (sama konvensi bt-nadir-v2.cjs)
const MENIT = 60000, JAM = 3600000, HARI = 86400000;
const CHAINS = ['solana', 'robinhood'];
const EXIT_HORIZON = 7 * HARI;
const SCAN_CAP = 45 * HARI;
const DIAM_AMBANG = 24 * JAM;
const HARGA_MATI_PCT = 0.05;
const WAKTU_ANGGARAN_MS = 5.5 * 60000; // guard: kalau lewat ini, hentikan loop berat & laporkan sebagian

/* ============================== ATURAN DIKUNCI (ditulis SEBELUM dijalankan) ==============================
 * BAGUS   = wallet yang baris wallet_profil_snapshot TERBARU dgn as_of <= waktu-keputusan bertier 'A'
 *           (tier tertinggi di data; A > B > C/X pada rata2 skor_edge & hit_runner -- dicek manual sebelum run).
 * WHALE   = usd_value wallet berada di ~10% teratas holder TOKEN itu PADA snapshot yang sama (holder_snapshots
 *           per token hanya berisi daftar top holder, median ~20 baris/snapshot -> WHALE praktis = ~2 teratas).
 * TOP-10 NON-LP = holder rank ke-2..11 by usd_value pada satu snapshot instant (rank-1 diasumsikan pool
 *           LP/kontrak krn nyaris selalu jauh > yang lain; TIDAK diverifikasi via label on-chain -- batasan,
 *           ditulis di HASIL).
 * Qty (jumlah token) per holder = usd_value snapshot / harga token_snapshots terdekat <= ts snapshot ITU
 *           (bukan harga saat keputusan -- sesuai definisi tugas).
 * MASUK   = alamat baru muncul di daftar holder dgn usd_value >= $200 (ambang dust, ASUMSI).
 * Delta dihitung HANYA antar 2 snapshot-instant BERURUTAN pada token yg sama dgn jarak <=60 menit; kalau lebih
 *           lebar, pasangan itu dilewati (tidak ada sinyal -- bukan mengintip lewat celah data).
 * W1 KELUAR: >=2 wallet BAGUS yang ADA pada snapshot sebelumnya, rata2 (bobot usd_value snapshot sebelumnya)
 *           MENJUAL (qty turun; hilang dari daftar = dihitung jual 100%) >=40% dari qty mereka, dlm <=60 mnt.
 * W2 KELUAR: total qty TOP-10 NON-LP (identitas sama, rank dari snapshot sebelumnya) turun >=25% dlm <=60 mnt.
 * W3 TAHAN: >=2 wallet (BAGUS ATAU WHALE) yang MASUK baru ATAU MENAMBAH qty >=50% dibanding snapshot sebelumnya
 *           (dlm <=60 mnt) -> abaikan trailing struktural selama 6 jam sejak snapshot ke-2 pasangan itu.
 * Baseline SEMUA varian W/WK: ambil modal -- jual 50% pertama kali harga >=2x entry ("modal diambil").
 *   Sebelum 2x: W1/W2 bisa memicu jual SEMUA (blm ada yg diambil) begitu sinyal muncul (latensi eksekusi
 *   +2 menit, konvensi sama seperti skrip lain repo); W3 TIDAK berefek (belum ada trailing utk dijeda);
 *   TIDAK ada stop harga utk W-rules murni (stop -60% cuma properti BT, lihat di bawah) -- W-rules murni
 *   mengandalkan sinyal dompet.
 *   Sesudah 2x (sisa 50%): default = trailing STRUKTURAL (harga < swing-low 15 menit TERAKHIR, tak termasuk
 *   candle sekarang, x 0.97 -> jual sisa). W1-sendiri: sinyal W1 override -> jual semua sisa. W2-sendiri:
 *   sinyal W2 override serupa. W3-sendiri: saat sinyal aktif, JEDA trailing struktural 6 jam (murni tahan,
 *   tanpa stop lain). WK: gabungan (W3 menjeda trailing, W1 ATAU W2 memicu jual semua sisa, selain itu
 *   trailing struktural) -- persis urutan yang diminta.
 * BT (pembanding): 50% @2x, 25% @4x (dari sisa), sisa 25% trailing 40% dari puncak (multiple) sejak 2x
 *   tersentuh; stop harga -60% HANYA berlaku SEBELUM 2x tercapai.
 * B3 (pembanding): jual semua di 3x, atau mark-to-last/nol pada horizon.
 * Horizon evaluasi 7 hari & aturan "diam >24 jam & harga<5% entry -> nilai 0" IDENTIK bt-nadir-v2.cjs.
 * Biaya IDENTIK skrip lain repo: FEE(x)=(x*0.9875^2*5-0.004)/5-1 per $5 posisi (jual tunggal, penuh);
 *   jual bertahap pakai proceeds kumulatif (grossXW, biaya tetap $0.002/tx) spt simETv2 bt-nadir-v2.cjs.
 * Cakupan "layak dinilai aturan W/WK" = token itu, pada rentang [entryTs, ts data harga terakhir yg ada],
 *   punya >=2 snapshot-instant holder DAN rata2 jarak antar instant <=30 menit. Selain itu -> hanya B3 & BT
 *   dievaluasi, dilaporkan terpisah sbg "tanpaCakupan".
 * ========================================================================================================= */

const FEE = (x) => (x * 0.9875 * 0.9875 * 5 - 0.004) / 5 - 1;
const FEE_FACTOR = 0.9875, FIXED_PER_TX = 0.002;
function nilaiAkhir(lastPrice, lastTs, entryPrice, horizonEnd) {
  const diamMs = Math.min(horizonEnd, NOW_MS) - lastTs;
  const matiNol = diamMs > DIAM_AMBANG && (lastPrice / entryPrice) < HARGA_MATI_PCT;
  return { matiNol, ratio: matiNol ? 0 : lastPrice / entryPrice, diamMs };
}

// ============================== 1) SEMESTA "conviction" (disalin dari bt-conviction.cjs) ==============================
const CFG = {
  kolBagus: new Set(['RugDalio', 'cryptochi3f_', 'SolSwizzle', 'Tsukikage', 'soby0x', 'loganlim_x', 'NotARandomUser', 'm0f0', 'sadcrissy', 'SpicyPeruvian_'].map((s) => s.toLowerCase())),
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
const grupAlert = new Map();
for (const a of semuaAlert) { const k = a.chain + '|' + a.ca; (grupAlert.get(k) ?? grupAlert.set(k, []).get(k)).push(a); }
const kartuConviction = [];
for (const [, arr] of grupAlert) {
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
    kartuConviction.push({ chain: a.chain, ca: a.ca, pada: a.pada });
    terakhir = { pada: a.pada, nKol: h.nKolJendela, mcAvg: averaging ? a.mcap_usd : (terakhir ? terakhir.mcAvg : null) };
  }
}
console.error('conviction kartu:', kartuConviction.length, 'ms=', Date.now() - t0);

// ============================== 2) SEMESTA "nadir" N0 (disalin dari bt-nadir-v2.cjs) ==============================
const semuaAlertU = db.prepare(`SELECT id, pada, handle, arah, chain, ca, symbol, mcap_usd FROM kol_alert WHERE chain IN ('solana','robinhood') AND ca IS NOT NULL AND handle IS NOT NULL ORDER BY pada, id`).all();
const grupU = new Map();
for (const a of semuaAlertU) { const k = a.chain + '|' + a.ca; (grupU.get(k) ?? grupU.set(k, []).get(k)).push(a); }
const universeNadir = [];
for (const [kunci, arr] of grupU) {
  const pertama = arr[0];
  const d = new Date(pertama.pada).toISOString().slice(0, 10);
  if (d >= '2026-09-03' && d <= '2026-09-21') universeNadir.push({ chain: pertama.chain, ca: pertama.ca, pada: pertama.pada, kunci });
}
const tokStmt = db.prepare('SELECT id, symbol FROM tokens WHERE chain = ? AND lower(address) = lower(?)');
const entryStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1');
const scanStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');
const nadirTok = [];
for (const u of universeNadir) {
  const t = tokStmt.get(u.chain, u.ca);
  if (!t) continue;
  const entryRow = entryStmt.get(t.id, u.pada + 2 * MENIT);
  if (!entryRow) continue;
  nadirTok.push({ ...u, tokenId: t.id, symbol: t.symbol || '?', A: entryRow.price_usd, entryTsA: entryRow.ts });
}
for (const tok of nadirTok) {
  const rows = scanStmt.all(tok.tokenId, tok.entryTsA, tok.entryTsA + SCAN_CAP);
  let runMax = tok.A, pumpMet = false, nadir = null;
  for (const row of rows) {
    runMax = Math.max(runMax, row.price_usd);
    if (!pumpMet && runMax >= 3 * tok.A) pumpMet = true;
    if (!pumpMet) continue;
    const ratio = row.price_usd / runMax;
    if (ratio >= 0.10 && ratio <= 0.30) { nadir = { ts: row.ts, price: row.price_usd, P: runMax }; break; }
  }
  if (nadir) tok.nadir = nadir;
}
const kartuNadir = [];
for (const tok of nadirTok) { if (tok.nadir) kartuNadir.push({ chain: tok.chain, ca: tok.ca, pada: tok.nadir.ts }); }
console.error('nadir N0:', kartuNadir.length, 'ms=', Date.now() - t0);

// ============================== 3) Gabung jadi posisi (entry = eksekusi 2 menit sesudah pemicu, sama semua skrip) =====
const posisi = [];
let noTok = 0, noEntry = 0;
for (const [semesta, arr] of [['conviction', kartuConviction], ['nadir', kartuNadir]]) {
  for (const k of arr) {
    const t = tokStmt.get(k.chain, k.ca);
    if (!t) { noTok++; continue; }
    const entryRow = entryStmt.get(t.id, k.pada + 2 * MENIT);
    if (!entryRow) { noEntry++; continue; }
    posisi.push({ semesta, chain: k.chain, ca: k.ca, tokenId: t.id, symbol: t.symbol || '?', pada: k.pada, entryTs: entryRow.ts, entry: entryRow.price_usd, horizonEnd: k.pada + EXIT_HORIZON });
  }
}
console.error('posisi gabungan (blm dimuat path):', posisi.length, 'tanpaToken:', noTok, 'tanpaEntry:', noEntry, 'ms=', Date.now() - t0);

// ============================== 4) Muat path harga + holder-instant per posisi ==============================
const pathStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');
const holderStmt = db.prepare('SELECT ts, address, usd_value FROM holder_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? ORDER BY ts ASC');

let dilewatiWaktu = false;
for (const p of posisi) {
  if (Date.now() - t0 > WAKTU_ANGGARAN_MS) { dilewatiWaktu = true; break; }
  p.path = pathStmt.all(p.tokenId, p.entryTs, p.horizonEnd);
  if (!p.path.length) { p.tanpaHarga = true; continue; }
  p.lastTs = p.path[p.path.length - 1].ts;
  p.peakX = Math.max(...p.path.map((r) => r.price_usd)) / p.entry;
  const rows = holderStmt.all(p.tokenId, p.entryTs, p.lastTs);
  const byTs = new Map();
  for (const r of rows) { (byTs.get(r.ts) ?? byTs.set(r.ts, []).get(r.ts)).push(r); }
  const instants = [...byTs.entries()].map(([ts, rows]) => ({ ts: Number(ts), rows })).sort((a, b) => a.ts - b.ts);
  p.instants = instants;
  const spanMin = (p.lastTs - p.entryTs) / MENIT;
  const avgGapMin = instants.length >= 2 ? (instants[instants.length - 1].ts - instants[0].ts) / MENIT / (instants.length - 1) : Infinity;
  p.cakupanCukup = instants.length >= 2 && avgGapMin <= 30 && spanMin > 0;
}
const posisiValid = posisi.filter((p) => !p.tanpaHarga && p.path);
console.error('posisi dgn harga:', posisiValid.length, '| cakupan cukup utk W-rules:', posisiValid.filter((p) => p.cakupanCukup).length, '| dilewati krn waktu:', dilewatiWaktu, 'ms=', Date.now() - t0);

// ============================== 5) Muat profil wallet (batasi ke alamat yg benar2 relevan) ==============================
const addrByChain = new Map();
for (const p of posisiValid) {
  if (!p.cakupanCukup) continue;
  const set = addrByChain.get(p.chain) ?? addrByChain.set(p.chain, new Set()).get(p.chain);
  for (const inst of p.instants) for (const r of inst.rows) set.add(r.address.toLowerCase());
}
const profilMap = new Map(); // key chain|lower(wallet) -> [{as_of,tier}] terurut as_of asc
for (const [chain, set] of addrByChain) {
  const addrs = [...set];
  for (let i = 0; i < addrs.length; i += 400) {
    const batch = addrs.slice(i, i + 400);
    const ph = batch.map(() => '?').join(',');
    const rows = db.prepare(`SELECT lower(wallet) w, as_of, tier FROM wallet_profil_snapshot WHERE chain = ? AND lower(wallet) IN (${ph})`).all(chain, ...batch);
    for (const r of rows) {
      const key = chain + '|' + r.w;
      (profilMap.get(key) ?? profilMap.set(key, []).get(key)).push({ as_of: r.as_of, tier: r.tier });
    }
  }
}
for (const arr of profilMap.values()) arr.sort((a, b) => a.as_of - b.as_of);
function tierAt(chain, addr, ts) {
  const arr = profilMap.get(chain + '|' + addr.toLowerCase());
  if (!arr || !arr.length) return null;
  let lo = 0, hi = arr.length - 1, ans = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (arr[mid].as_of <= ts) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return ans >= 0 ? arr[ans].tier : null;
}
const isBagus = (chain, addr, ts) => tierAt(chain, addr, ts) === 'A';
console.error('alamat wallet dimuat profilnya:', [...profilMap.keys()].length, 'ms=', Date.now() - t0);

// ============================== 6) Harga-di-ts (utk qty holder) + swing-low 15m (utk trailing struktural) ==============
function buatPriceAt(path) {
  return (ts) => {
    let lo = 0, hi = path.length - 1, ans = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (path[mid].ts <= ts) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans >= 0 ? path[ans].price_usd : null;
  };
}
function computeSwingLow15(path) {
  const win = 15 * MENIT;
  const out = new Array(path.length).fill(null);
  const dq = []; let start = 0;
  for (let i = 0; i < path.length; i++) {
    while (start < i && path[i].ts - path[start].ts > win) start++;
    while (dq.length && dq[0] < start) dq.shift();
    if (dq.length) out[i] = path[dq[0]].price_usd;
    while (dq.length && path[dq[dq.length - 1]].price_usd >= path[i].price_usd) dq.pop();
    dq.push(i);
  }
  return out;
}

// ============================== 7) Hitung sinyal W1/W2/W3 per posisi (hanya cakupan cukup) ==============================
const AMBANG_MASUK_USD = 200;
for (const p of posisiValid) {
  if (!p.cakupanCukup) continue;
  const priceAt = buatPriceAt(p.path);
  p.swingLow15 = computeSwingLow15(p.path);
  const w1 = [], w2 = [], w3 = [];
  for (let i = 1; i < p.instants.length; i++) {
    const prev = p.instants[i - 1], cur = p.instants[i];
    if (cur.ts - prev.ts > 60 * MENIT) continue;
    const priceP = priceAt(prev.ts), priceC = priceAt(cur.ts);
    if (!priceP || !priceC) continue;
    const prevQ = new Map(), curQ = new Map();
    for (const r of prev.rows) prevQ.set(r.address, { usd: r.usd_value, qty: r.usd_value / priceP });
    for (const r of cur.rows) curQ.set(r.address, { usd: r.usd_value, qty: r.usd_value / priceC });
    // -- W1: wallet BAGUS yg ADA di prev, rata2 (bobot usd prev) jual >=40%
    let sumW = 0, sumSellW = 0, nBagus = 0;
    for (const [addr, v] of prevQ) {
      if (!isBagus(p.chain, addr, prev.ts)) continue;
      nBagus++;
      const cv = curQ.get(addr);
      const qtyCur = cv ? cv.qty : 0;
      const sellFrac = v.qty > 0 ? Math.max(0, (v.qty - qtyCur) / v.qty) : 0;
      sumW += v.usd; sumSellW += v.usd * sellFrac;
    }
    if (nBagus >= 2 && sumW > 0 && (sumSellW / sumW) >= 0.40) w1.push(cur.ts);
    // -- W2: top-10 non-LP (rank2-11 by usd prev) qty turun >=25%
    const prevSorted = [...prevQ.entries()].sort((a, b) => b[1].usd - a[1].usd).slice(1, 11);
    if (prevSorted.length >= 3) {
      const sumPrevQ = prevSorted.reduce((a, [, v]) => a + v.qty, 0);
      const sumCurQ = prevSorted.reduce((a, [addr]) => a + (curQ.get(addr)?.qty ?? 0), 0);
      if (sumPrevQ > 0 && (sumPrevQ - sumCurQ) / sumPrevQ >= 0.25) w2.push(cur.ts);
    }
    // -- W3: >=2 wallet BAGUS/WHALE masuk baru atau menambah qty >=50%
    const curSortedDesc = [...cur.rows].sort((a, b) => b.usd_value - a.usd_value);
    const whaleIdx = Math.floor(0.9 * (curSortedDesc.length - 1));
    const whaleThresh = curSortedDesc.length ? curSortedDesc[whaleIdx].usd_value : Infinity;
    let nSinyal = 0;
    for (const [addr, v] of curQ) {
      const bagus = isBagus(p.chain, addr, cur.ts);
      const whale = v.usd >= whaleThresh;
      if (!bagus && !whale) continue;
      const pv = prevQ.get(addr);
      if (!pv) { if (v.usd >= AMBANG_MASUK_USD) nSinyal++; }
      else { const inc = pv.qty > 0 ? (v.qty - pv.qty) / pv.qty : 0; if (inc >= 0.50) nSinyal++; }
    }
    if (nSinyal >= 2) w3.push([cur.ts, cur.ts + 6 * JAM]);
  }
  p.w1 = w1; p.w2 = w2; p.w3 = w3;
}
console.error('sinyal dihitung. ms=', Date.now() - t0);

// ============================== 8) Simulasi exit: B3, BT, W1, W2, W3, WK ==============================
function simB3(p) {
  for (const row of p.path) { const m = row.price_usd / p.entry; if (m >= 3) return { x: 3, netPct: FEE(3), netUSD: FEE(3) * 5, cara: 'tp3', exitTs: row.ts }; }
  const last = p.path[p.path.length - 1];
  const { matiNol, ratio, diamMs } = nilaiAkhir(last.price_usd, last.ts, p.entry, p.horizonEnd);
  const cara = matiNol ? 'mati_nilai_nol' : (diamMs > DIAM_AMBANG ? 'close_data_berhenti' : 'close7h_atau_berjalan');
  return { x: ratio, netPct: FEE(ratio), netUSD: FEE(ratio) * 5, cara, exitTs: last.ts };
}
function simBT(p) {
  let frac = 1.0, grossXW = 0, nSell = 0, peakM = 1, tp1 = false, tp2 = false;
  let lastPrice = p.entry, lastTs = p.path[0].ts;
  for (const row of p.path) {
    const m = row.price_usd / p.entry; lastPrice = row.price_usd; lastTs = row.ts;
    if (!tp1) {
      if (m <= 0.4) { grossXW += frac * m; frac = 0; nSell++; break; }
      if (m >= 2) { grossXW += 0.5 * 2; frac -= 0.5; nSell++; tp1 = true; peakM = m; }
      continue;
    }
    peakM = Math.max(peakM, m);
    if (!tp2 && m >= 4) { grossXW += 0.25 * 4; frac -= 0.25; nSell++; tp2 = true; continue; }
    if (m <= peakM * 0.6) { grossXW += frac * m; nSell++; frac = 0; break; }
  }
  let cara = frac === 0 ? (tp2 ? 'trailing40_pasca_tp2' : (tp1 ? 'trailing40_pasca_tp1' : 'stop60')) : 'sisa';
  if (frac > 0) {
    const { matiNol, ratio, diamMs } = nilaiAkhir(lastPrice, lastTs, p.entry, p.horizonEnd);
    if (matiNol) cara = 'sisa_mati_nilai_nol';
    else { grossXW += frac * ratio; nSell++; cara = diamMs > DIAM_AMBANG ? 'sisa_close_data_berhenti' : 'sisa_close7h_atau_berjalan'; }
  }
  const netUSD = 5 * FEE_FACTOR * FEE_FACTOR * grossXW - FIXED_PER_TX * (1 + nSell) - 5;
  return { x: grossXW, netUSD, netPct: netUSD / 5, nSell, cara, exitTs: lastTs };
}
function simWallet(p, sig) {
  const forceTs = [...sig.w1, ...sig.w2].map((ts) => ts + 2 * MENIT);
  const earliestForce = forceTs.length ? Math.min(...forceTs) : Infinity;
  let frac = 1.0, grossXW = 0, nSell = 0, cara = 'tanpa_trigger';
  let lastPrice = p.entry, lastTs = p.path[0].ts;
  for (let i = 0; i < p.path.length; i++) {
    const row = p.path[i]; const m = row.price_usd / p.entry; lastPrice = row.price_usd; lastTs = row.ts;
    if (frac > 0 && row.ts >= earliestForce) {
      grossXW += frac * m; nSell++; frac = 0; cara = (cara === 'ambil_modal_2x_lanjut') ? 'force_w1w2_pasca2x' : 'force_w1w2_pra2x';
      break;
    }
    if (frac === 1) {
      if (m >= 2) { grossXW += 0.5 * 2; frac = 0.5; nSell++; cara = 'ambil_modal_2x_lanjut'; }
      continue;
    }
    if (frac === 0.5) {
      const w3Active = sig.w3.some(([s, e]) => row.ts >= s && row.ts < e);
      if (!w3Active) {
        const sl = p.swingLow15[i];
        if (sl != null && row.price_usd < sl * 0.97) { grossXW += frac * m; nSell++; frac = 0; cara = 'trailing_struktural'; break; }
      }
    }
  }
  if (frac > 0) {
    const { matiNol, ratio, diamMs } = nilaiAkhir(lastPrice, lastTs, p.entry, p.horizonEnd);
    if (matiNol) cara = 'sisa_mati_nilai_nol';
    else { grossXW += frac * ratio; nSell++; if (cara === 'tanpa_trigger' || cara === 'ambil_modal_2x_lanjut') cara = diamMs > DIAM_AMBANG ? 'sisa_close_data_berhenti' : 'sisa_close7h_atau_berjalan'; }
  }
  const netUSD = 5 * FEE_FACTOR * FEE_FACTOR * grossXW - FIXED_PER_TX * (1 + nSell) - 5;
  return { x: grossXW, netUSD, netPct: netUSD / 5, nSell, cara, exitTs: lastTs };
}

for (const p of posisiValid) {
  p.B3 = simB3(p);
  p.BT = simBT(p);
  if (p.cakupanCukup) {
    p.W1 = simWallet(p, { w1: p.w1, w2: [], w3: [] });
    p.W2 = simWallet(p, { w1: [], w2: p.w2, w3: [] });
    p.W3 = simWallet(p, { w1: [], w2: [], w3: p.w3 });
    p.WK = simWallet(p, { w1: p.w1, w2: p.w2, w3: p.w3 });
  }
}
console.error('simulasi selesai. ms=', Date.now() - t0);

// ============================== 9) Ringkasan ==============================
function ringkas(list, key) {
  const n = list.length;
  if (!n) return { n: 0 };
  const netUSD = list.map((p) => p[key].netUSD);
  const netPct = list.map((p) => p[key].netPct);
  const totalUSD = netUSD.reduce((a, b) => a + b, 0);
  const meanPct = netPct.reduce((a, b) => a + b, 0) / n;
  const sortedPct = [...netPct].sort((a, b) => a - b);
  const medianPct = n % 2 ? sortedPct[(n - 1) / 2] : (sortedPct[n / 2 - 1] + sortedPct[n / 2]) / 2;
  const win = list.filter((p) => p[key].netUSD > 0).length / n;
  let tanpa2USD = totalUSD;
  if (n > 2) { const s = [...netUSD].sort((a, b) => b - a); tanpa2USD = s.slice(2).reduce((a, b) => a + b, 0); }
  return { n, winrate: win, meanPctPerPosisi: meanPct, medianPctPerPosisi: medianPct, totalUSD, pnlTanpa2TerbaikUSD: tanpa2USD };
}
function ekorStats(list, key) {
  const out = {};
  for (const thr of [10, 50, 100]) {
    const sub = list.filter((p) => p.peakX >= thr);
    const n = sub.length;
    out['puncakGe' + thr] = {
      n,
      sumbanganUSD: sub.reduce((a, p) => a + p[key].netUSD, 0),
      xRealisasiRataRata: n ? sub.reduce((a, p) => a + p[key].x, 0) / n : null,
    };
  }
  return out;
}
function bootstrapDiffVsBT(list, key, iters) {
  if (!list.length) return { n: 0 };
  const byDay = new Map();
  for (const p of list) { const day = new Date(p.pada).toISOString().slice(0, 10); const diff = p[key].netPct - p.BT.netPct; (byDay.get(day) ?? byDay.set(day, []).get(day)).push(diff); }
  const days = [...byDay.keys()];
  const means = [];
  for (let it = 0; it < iters; it++) {
    const sample = [];
    for (let i = 0; i < days.length; i++) sample.push(...byDay.get(days[Math.floor(Math.random() * days.length)]));
    if (sample.length) means.push(sample.reduce((a, b) => a + b, 0) / sample.length);
  }
  means.sort((a, b) => a - b);
  const pointMean = list.reduce((a, p) => a + (p[key].netPct - p.BT.netPct), 0) / list.length;
  return { n: list.length, nHari: days.length, pointMeanDiff: pointMean, ci90Diff: means.length ? [means[Math.floor(means.length * 0.05)], means[Math.floor(means.length * 0.95)]] : null };
}
function paruhWaktu(list) {
  if (list.length < 4) return null;
  const s = [...list].sort((a, b) => a.pada - b.pada);
  const mid = Math.floor(s.length / 2);
  return { paruh1: s.slice(0, mid), paruh2: s.slice(mid) };
}

const ATURAN = ['B3', 'BT', 'W1', 'W2', 'W3', 'WK'];
function laporanSemestaChain(list) {
  const cukup = list.filter((p) => p.cakupanCukup);
  const tanpaCakupan = list.filter((p) => !p.cakupanCukup);
  const out = { nTotal: list.length, nCakupanCukup: cukup.length, nTanpaCakupan: tanpaCakupan.length, aturan: {}, tanpaCakupanAturan: {} };
  for (const a of ATURAN) {
    if (a === 'B3' || a === 'BT') {
      out.aturan[a] = { ...ringkas(list, a), ekor: ekorStats(list, a) };
      out.tanpaCakupanAturan[a] = ringkas(tanpaCakupan, a);
    } else {
      out.aturan[a] = { ...ringkas(cukup, a), ekor: ekorStats(cukup, a), bootstrapVsBT: bootstrapDiffVsBT(cukup, a, 1000) };
      const pw = paruhWaktu(cukup);
      if (pw) out.aturan[a].paruhWaktu = { paruh1: ringkas(pw.paruh1, a), paruh2: ringkas(pw.paruh2, a) };
    }
  }
  return out;
}

const laporan = {};
for (const semesta of ['conviction', 'nadir']) {
  laporan[semesta] = {};
  for (const chain of CHAINS) laporan[semesta][chain] = laporanSemestaChain(posisiValid.filter((p) => p.semesta === semesta && p.chain === chain));
  laporan[semesta].gabungan = laporanSemestaChain(posisiValid.filter((p) => p.semesta === semesta));
}

// ============================== 10) Deskriptif: lead time peringatan W1/W2 sebelum dump; W3 sebelum lonjakan ==========
function leadTimeStats(list) {
  const dumpLeads = [], pumpLeads = [];
  let nDump = 0, nDumpDgnPeringatan = 0, nPump = 0, nPumpDgnPeringatan = 0;
  for (const p of list) {
    const path = p.path;
    // dump: rolling max trailing 6 jam (causal); breach saat harga <= 50% dari max itu, edge-triggered
    let hi = 0, localMax = null, inDump = false;
    const allWarn = [...p.w1, ...p.w2].sort((a, b) => a - b);
    for (let i = 0; i < path.length; i++) {
      const row = path[i];
      while (hi < i && row.ts - path[hi].ts > 6 * JAM) hi++;
      let m = -Infinity;
      for (let j = hi; j < i; j++) m = Math.max(m, path[j].price_usd);
      if (m === -Infinity) continue;
      const ratio = row.price_usd / m;
      if (!inDump && ratio <= 0.5) {
        nDump++;
        const w = allWarn.filter((ts) => ts < row.ts && ts >= row.ts - 6 * JAM);
        if (w.length) { nDumpDgnPeringatan++; dumpLeads.push((row.ts - Math.max(...w)) / MENIT); }
        inDump = true;
      } else if (ratio > 0.9) inDump = false;
    }
    // lonjakan: rolling min trailing 6 jam (causal); breach saat harga >= 2x dari min itu
    let lo = 0, inPump = false;
    for (let i = 0; i < path.length; i++) {
      const row = path[i];
      while (lo < i && row.ts - path[lo].ts > 6 * JAM) lo++;
      let mn = Infinity;
      for (let j = lo; j < i; j++) mn = Math.min(mn, path[j].price_usd);
      if (mn === Infinity) continue;
      const ratio = row.price_usd / mn;
      if (!inPump && ratio >= 2) {
        nPump++;
        const w3Sebelum = p.w3.filter(([s]) => s < row.ts && s >= row.ts - 6 * JAM);
        if (w3Sebelum.length) { nPumpDgnPeringatan++; pumpLeads.push((row.ts - Math.max(...w3Sebelum.map((x) => x[0]))) / MENIT); }
        inPump = true;
      } else if (ratio < 1.2) inPump = false;
    }
  }
  const rata = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
  return {
    dump: { nEvent: nDump, nDenganPeringatanW1atauW2: nDumpDgnPeringatan, leadTimeRataRataMenit: rata(dumpLeads) },
    pump: { nEvent: nPump, nDenganPeringatanW3: nPumpDgnPeringatan, leadTimeRataRataMenit: rata(pumpLeads) },
  };
}
const leadTime = {};
for (const semesta of ['conviction', 'nadir']) {
  const cukup = posisiValid.filter((p) => p.semesta === semesta && p.cakupanCukup);
  leadTime[semesta] = leadTimeStats(cukup);
}
leadTime.gabungan = leadTimeStats(posisiValid.filter((p) => p.cakupanCukup));

// ============================== 11) Keluaran ==============================
console.log(JSON.stringify({
  ringkasanData: {
    kartuConviction: kartuConviction.length, kartuNadir: kartuNadir.length,
    posisiGabungan: posisi.length, tanpaTokenRow: noTok, tanpaSnapshotEntry: noEntry,
    posisiDenganHarga: posisiValid.length, cakupanCukupUntukW: posisiValid.filter((p) => p.cakupanCukup).length,
    alamatWalletDimuatProfilnya: [...profilMap.keys()].length,
    dilewatiKarenaWaktu: dilewatiWaktu, nowMsSaatRun: NOW_MS, waktuTotalMs: Date.now() - t0,
  },
  laporan,
  leadTime,
}, null, 2));
console.error('SELESAI, total waktu ms:', Date.now() - t0);
