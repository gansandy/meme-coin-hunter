// bt-pegang.cjs — backtest EXIT DINAMIS "PG" (baca keadaan: holder/BS/volume/likuiditas/struktur) vs exit rumus tetap.
// Titik masuk disalin PERSIS dari:
//   - docs/riset/skrip/konviksi-bt/bt-conviction.cjs  (kartu conviction Solana & Robinhood, dibatasi 3-24 Sep 2026)
//   - docs/riset/skrip/nadir-bt/bt-nadir-v2.cjs        (semesta N0 v2: pump>=3x lalu sentuh nadir 10-30% dari puncak)
// Model biaya sama dgn kedua skrip itu (FEE_FACTOR=0.9875 per leg gabungan, FIXED_PER_TX=0.002, posisi $5).
// DB dibuka READONLY. Tidak menyentuh live/bot.
'use strict';
const Database = require('better-sqlite3');
const db = new Database('/opt/memehunter/data/hunter.db', { readonly: true });

const t0 = Date.now();
const NOW_MS = t0; // waktu skrip dijalankan, dikunci sekali (dipakai utk cap horizon & aturan diam>24j)
const MENIT = 60000, JAM = 3600000, HARI = 86400000;
const HORIZON_MAKS = 21 * HARI;
const DIAM_AMBANG = 24 * JAM;
const HARGA_MATI_PCT = 0.05;
const FEE_FACTOR = 0.9875, FIXED_PER_TX = 0.002, POSISI_USD = 5;
const TOL = 90000; // toleransi pencocokan data mentah, "±60 dtk" + sedikit buffer utk jitter menit

// =====================================================================================
// 1) SEMESTA "conviction" — SALIN PERSIS dari bt-conviction.cjs (evaluasiPemicu + dedup kartu)
// =====================================================================================
const CFG_CONV = {
  kolBagus: new Set(['RugDalio','cryptochi3f_','SolSwizzle','Tsukikage','soby0x','loganlim_x','NotARandomUser','m0f0','sadcrissy','SpicyPeruvian_'].map(s=>s.toLowerCase())),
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
const semuaAlert = db.prepare(
  `SELECT id, pada, handle, arah, chain, ca, symbol, size_usd, mcap_usd FROM kol_alert
   WHERE chain IN ('solana','robinhood') AND ca IS NOT NULL AND handle IS NOT NULL ORDER BY pada, id`
).all();
const grupConv = new Map();
for (const a of semuaAlert) { const k = a.chain + '|' + a.ca; (grupConv.get(k) ?? grupConv.set(k, []).get(k)).push(a); }
const kartuConv = [];
for (const [, arr] of grupConv) {
  let terakhir = null;
  for (const a of arr) {
    if (!isBeli(a)) continue;
    const batas = a.pada - CFG_CONV.jendelaHari * 86400000;
    const window = arr.filter((x) => x.pada >= batas);
    const h = evaluasiPemicu(window, a, CFG_CONV.kolBagus, CFG_CONV);
    if (!h.pemicu.length) continue;
    const averaging = h.pemicu.find((p) => p.jenis === 'averaging');
    const layakUlang = !terakhir || (a.pada - terakhir.pada) >= CFG_CONV.jedaKartuTokenMenit * 60000 || h.nKolJendela > terakhir.nKol
      || (averaging && a.mcap_usd && (terakhir.mcAvg === null || a.mcap_usd <= terakhir.mcAvg * 0.7));
    if (!layakUlang) continue;
    kartuConv.push({ chain: a.chain, ca: a.ca, pada: a.pada, handle: a.handle, mcap_usd: a.mcap_usd });
    terakhir = { pada: a.pada, nKol: h.nKolJendela, mcAvg: averaging ? a.mcap_usd : (terakhir ? terakhir.mcAvg : null) };
  }
}
// batasi 3-24 Sep 2026 (spt disebut di brief; nadir dipakai 3-21 Sep krn skrip aslinya)
const kartuConvRentang = kartuConv.filter((k) => { const d = new Date(k.pada).toISOString().slice(0, 10); return d >= '2026-09-03' && d <= '2026-09-24'; });
console.error('[conviction] kartu total:', kartuConv.length, '| dlm rentang 3-24 Sep:', kartuConvRentang.length);

// entry = harga di snapshot pertama >= pada+2mnt (identik konvensi bt-conviction.cjs baris 94)
const tokStmtConv = db.prepare('SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?)');
const entryStmtConv = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1');
const posisiConvRaw = [];
let noTokenConv = 0, noEntryConv = 0;
for (const k of kartuConvRentang) {
  const t = tokStmtConv.get(k.chain, k.ca);
  if (!t) { noTokenConv++; continue; }
  const entryRow = entryStmtConv.get(t.id, k.pada + 2 * MENIT);
  if (!entryRow) { noEntryConv++; continue; }
  posisiConvRaw.push({ chain: k.chain, ca: k.ca, symbol: k.symbol, tokenId: t.id, pada: entryRow.ts, entry: entryRow.price_usd, entryTs: entryRow.ts });
}
console.error('[conviction] posisi terbentuk (dgn entry):', posisiConvRaw.length, '| tanpa token:', noTokenConv, '| tanpa snapshot entry:', noEntryConv);

// =====================================================================================
// 2) SEMESTA "nadir" — SALIN PERSIS dari bt-nadir-v2.cjs (universe + deteksi pump->nadir causal)
// =====================================================================================
const SCAN_CAP = 45 * HARI;
const grupNadir = new Map();
for (const a of semuaAlert) { const k = a.chain + '|' + a.ca; (grupNadir.get(k) ?? grupNadir.set(k, []).get(k)).push(a); }
const universeNadir = [];
for (const [kunci, arr] of grupNadir) {
  const pertama = arr[0];
  const d = new Date(pertama.pada).toISOString().slice(0, 10);
  if (d >= '2026-09-03' && d <= '2026-09-21') universeNadir.push({ chain: pertama.chain, ca: pertama.ca, pada: pertama.pada, kunci });
}
const tokStmt = db.prepare('SELECT id, symbol FROM tokens WHERE chain = ? AND lower(address) = lower(?)');
const entryStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC LIMIT 1');
const scanStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts > ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');

let noTokenNadir = 0, noEntryANadir = 0;
const toksNadir = [];
for (const u of universeNadir) {
  const t = tokStmt.get(u.chain, u.ca);
  if (!t) { noTokenNadir++; continue; }
  const entryRow = entryStmt.get(t.id, u.pada + 2 * MENIT);
  if (!entryRow) { noEntryANadir++; continue; }
  toksNadir.push({ ...u, tokenId: t.id, symbol: t.symbol || '?', A: entryRow.price_usd, entryTsA: entryRow.ts });
}
let nPumpNadir = 0, nZonaNadir = 0;
for (const tok of toksNadir) {
  const rows = scanStmt.all(tok.tokenId, tok.entryTsA, tok.entryTsA + SCAN_CAP);
  let runMax = tok.A, pumpMet = false, nadir = null;
  for (const row of rows) {
    runMax = Math.max(runMax, row.price_usd);
    if (!pumpMet && runMax >= 3 * tok.A) pumpMet = true;
    if (!pumpMet) continue;
    const ratio = row.price_usd / runMax;
    if (ratio >= 0.10 && ratio <= 0.30) { nadir = { ts: row.ts, price: row.price_usd, P: runMax }; break; }
  }
  if (pumpMet) nPumpNadir++;
  if (nadir) { nZonaNadir++; tok.nadir = nadir; }
}
console.error('[nadir] pump>=3x:', nPumpNadir, '| zona nadir tersentuh:', nZonaNadir);

// posisi N0 (chain,ca,pada masuk = nadir+2mnt, tokenId)
const posisiNadirRaw = [];
for (const tok of toksNadir) {
  if (!tok.nadir) continue;
  const entryRow = entryStmt.get(tok.tokenId, tok.nadir.ts + 2 * MENIT);
  if (!entryRow) continue;
  posisiNadirRaw.push({ chain: tok.chain, ca: tok.ca, symbol: tok.symbol, tokenId: tok.tokenId, pada: entryRow.ts, entry: entryRow.price_usd, entryTs: entryRow.ts });
}
console.error('[nadir] posisi N0:', posisiNadirRaw.length);

// =====================================================================================
// 3) Gabungkan jadi daftar posisi kedua semesta, ambil path lengkap (semua kolom) per posisi
// =====================================================================================
const pathFullStmt = db.prepare(
  `SELECT ts, price_usd, liquidity_usd, vol1h_usd, buys1h, sells1h, holder_count
   FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC`
);

// CATATAN MEMORI: server 1 core & ~2GB RAM. Path mentah (sampai 21 hari x ~1 baris/menit x 7 kolom) per posisi
// bisa besar; kita TIDAK menahan 'full'/'path' semua posisi sekaligus di memori (pernah OOM). Tiap posisi
// diproses SATU per SATU (bangun -> indikator -> simulasi -> ringkas jadi objek kecil), lalu array mentahnya
// dibuang (keluar dari scope) sebelum posisi berikutnya diproses. Lihat prosesSatuPosisi() di bawah.

// =====================================================================================
// 4) Indikator dinamis (H60, BS, V, L60, HL) — satu pass causal per posisi
// =====================================================================================
function nilaiAkhir(lastPrice, lastTs, entry, horizonEnd) {
  const diamMs = Math.min(horizonEnd, NOW_MS) - lastTs;
  const matiNol = diamMs > DIAM_AMBANG && (lastPrice / entry) < HARGA_MATI_PCT;
  return { matiNol, ratio: matiNol ? 0 : lastPrice / entry, diamMs };
}

// cari nilai numerik non-null di 'full' dekat idxTarget dlm toleransi TOL (utk H60/L60 di titik ts-60mnt)
function cariDekat(full, tsCari, field) {
  // pencarian biner posisi >= tsCari, lalu bandingkan tetangga kiri/kanan
  let lo = 0, hi = full.length - 1, pos = full.length;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (full[mid].ts >= tsCari) { pos = mid; hi = mid - 1; } else lo = mid + 1; }
  const kand = [];
  if (pos < full.length) kand.push(full[pos]);
  if (pos > 0) kand.push(full[pos - 1]);
  let best = null, bestDiff = Infinity;
  for (const r of kand) {
    if (r[field] === null || r[field] === undefined) continue;
    const diff = Math.abs(r.ts - tsCari);
    if (diff <= TOL && diff < bestDiff) { best = r[field]; bestDiff = diff; }
  }
  return best;
}

function hitungIndikator(pos) {
  const { full, entryIdx, path } = pos;
  const out = new Array(path.length);
  // pointer window 180 mnt utk V (vol1h avg 3 jam sebelumnya, TIDAK termasuk tick sekarang)
  let winL180 = 0; // index di 'full', batas kiri window [ts-180mnt, ts)
  // bars 15 menit utk swing low
  let bars = []; // {idx15, low, closed}
  let curBarIdx15 = null, curBarLow = Infinity;
  let confirmedHL = null; // harga low swing terakhir yang terkonfirmasi
  // buffer 3 harga terakhir utk rata-rata struktur
  const buf3 = [];

  for (let i = 0; i < path.length; i++) {
    const gi = entryIdx + i; // index di 'full'
    const row = full[gi];
    const ts = row.ts;

    // ---- H60, L60: nilai ~60 menit lalu vs sekarang ----
    const holderNow = row.holder_count, holderPrev = cariDekat(full, ts - 60 * MENIT, 'holder_count');
    const H60 = (holderNow != null && holderPrev != null && holderPrev !== 0) ? ((holderNow - holderPrev) / holderPrev) * 100 : null;
    const liqNow = row.liquidity_usd, liqPrev = cariDekat(full, ts - 60 * MENIT, 'liquidity_usd');
    const L60 = (liqNow != null && liqPrev != null && liqPrev !== 0) ? ((liqNow - liqPrev) / liqPrev) * 100 : null;

    // ---- BS ----
    let BS = null;
    if (row.sells1h != null && row.buys1h != null) {
      if (row.sells1h === 0) BS = row.buys1h > 0 ? Infinity : null;
      else BS = row.buys1h / row.sells1h;
    }

    // ---- V: vol1h sekarang / rata-rata vol1h 180 mnt sebelumnya (tidak termasuk sekarang) ----
    while (winL180 < gi && full[winL180].ts < ts - 180 * MENIT) winL180++;
    let sumV = 0, cntV = 0;
    for (let j = winL180; j < gi; j++) { const v = full[j].vol1h_usd; if (v != null) { sumV += v; cntV++; } }
    const avgV3h = cntV > 0 ? sumV / cntV : null;
    const V = (row.vol1h_usd != null && avgV3h != null && avgV3h > 0) ? row.vol1h_usd / avgV3h : null;

    // ---- struktur: bar 15 menit + pivot low (diapit 2 low lebih tinggi), causal ----
    const barIdx15 = Math.floor(ts / (15 * MENIT));
    if (curBarIdx15 === null) { curBarIdx15 = barIdx15; curBarLow = row.price_usd; }
    else if (barIdx15 === curBarIdx15) { curBarLow = Math.min(curBarLow, row.price_usd); }
    else {
      // bar sebelumnya (curBarIdx15) baru saja selesai (kita lihat snapshot di bar berikutnya)
      bars.push({ idx15: curBarIdx15, low: curBarLow });
      if (bars.length >= 3) {
        const a = bars[bars.length - 3], b = bars[bars.length - 2], c = bars[bars.length - 1];
        if (b.low < a.low && b.low < c.low) confirmedHL = b.low;
      }
      curBarIdx15 = barIdx15; curBarLow = row.price_usd;
    }

    buf3.push(row.price_usd); if (buf3.length > 3) buf3.shift();
    const avg3 = buf3.reduce((a, b2) => a + b2, 0) / buf3.length;

    out[i] = { ts, price: row.price_usd, avg3, H60, L60, BS, V, HL: confirmedHL, adaData: holderNow != null && row.buys1h != null && row.sells1h != null };
  }
  return out;
}

// =====================================================================================
// 5) Simulasi exit: PG (dinamis), B3, BT, M1 — biaya seragam
// =====================================================================================
function biayaKe(grossXW, nSell) {
  const grossUSD = POSISI_USD * FEE_FACTOR * FEE_FACTOR * grossXW;
  const netUSD = grossUSD - FIXED_PER_TX * (1 + nSell) - POSISI_USD;
  return { netUSD, netPct: netUSD / POSISI_USD };
}

// Simulasi PG: satu pass causal, TP tetap 2x -> ambil modal, lalu STATE (EKSPANSI/DISTRIBUSI/MATI/ABSORPSI)
// menentukan tahan/jual sesuai aturan terkunci; struktur (break HL) hanya aktif sesudah modal diambil.
function simPGFinal(ind, pos, opt, verbose) {
  const { entry, horizonEnd } = pos;
  let frac = 1.0, modalDiambil = false, grossXW = 0, nSell = 0;
  let prevState = 'ABSORPSI', distSejakKontinyu = null, matiSejak = null;
  let lastTs = pos.entryTs, lastPrice = entry, selesai = false;
  const log = verbose ? [] : null;

  for (const tk of ind) {
    lastTs = tk.ts; lastPrice = tk.price;
    const m = tk.price / entry;

    if (!modalDiambil && m >= 2) {
      grossXW += 0.5 * 2; frac -= 0.5; modalDiambil = true; nSell++;
      if (log) log.push({ ts: tk.ts, aksi: 'ambil_modal_50%@2x', ratio: +m.toFixed(3) });
    }
    if (frac <= 0) { selesai = true; break; }

    let state = 'ABSORPSI';
    const indikatorLengkap = tk.H60 != null && tk.BS != null && tk.V != null;
    if (indikatorLengkap && tk.H60 > 2 && tk.BS >= 1.1 && tk.V >= 1.0) state = 'EKSPANSI';
    else {
      const kondisiDist = (indikatorLengkap && tk.BS < opt.distBS && tk.H60 < opt.distH60) || (tk.L60 != null && tk.L60 < -30);
      if (kondisiDist) state = 'DISTRIBUSI';
      else if (indikatorLengkap && tk.V < 0.3 && tk.H60 < -1) state = 'MATI_KANDIDAT';
    }

    if (state === 'DISTRIBUSI') {
      if (!modalDiambil) {
        grossXW += frac * m; nSell++; frac = 0; selesai = true;
        if (log) log.push({ ts: tk.ts, aksi: 'DISTRIBUSI_pre2x_jual_semua', ratio: +m.toFixed(3) });
        break;
      }
      if (prevState !== 'DISTRIBUSI') {
        distSejakKontinyu = tk.ts;
        const jual = frac * 0.5;
        grossXW += jual * m; frac -= jual; nSell++;
        if (log) log.push({ ts: tk.ts, aksi: 'DISTRIBUSI_jual_50%_sisa', ratio: +m.toFixed(3) });
      } else if ((tk.ts - distSejakKontinyu) >= 30 * MENIT) {
        grossXW += frac * m; nSell++; frac = 0; selesai = true;
        if (log) log.push({ ts: tk.ts, aksi: 'DISTRIBUSI_30mnt_jual_semua', ratio: +m.toFixed(3) });
        break;
      }
    } else {
      distSejakKontinyu = null;
    }

    if (state === 'MATI_KANDIDAT') { if (matiSejak === null) matiSejak = tk.ts; } else matiSejak = null;
    if (matiSejak !== null && (tk.ts - matiSejak) >= 6 * JAM) {
      grossXW += frac * m; nSell++; frac = 0; selesai = true;
      if (log) log.push({ ts: tk.ts, aksi: 'MATI_jual_semua', ratio: +m.toFixed(3) });
      break;
    }

    // struktur (hanya sesudah modal diambil)
    if (modalDiambil && tk.HL != null && tk.avg3 < tk.HL * opt.structMult) {
      grossXW += frac * m; nSell++; frac = 0; selesai = true;
      if (log) log.push({ ts: tk.ts, aksi: 'STRUKTUR_break_HL_jual_semua', ratio: +m.toFixed(3), HL: tk.HL, avg3: +tk.avg3.toFixed(8) });
      break;
    }

    prevState = state;
  }

  if (!selesai && frac > 0) {
    const { matiNol, ratio, diamMs } = nilaiAkhir(lastPrice, lastTs, entry, horizonEnd);
    if (matiNol) { if (log) log.push({ ts: lastTs, aksi: 'sisa_mati_nilai_nol' }); }
    else { grossXW += frac * ratio; nSell++; if (log) log.push({ ts: lastTs, aksi: diamMs > DIAM_AMBANG ? 'sisa_close_data_berhenti' : 'sisa_close_horizon', ratio: +ratio.toFixed(3) }); }
  }
  const { netUSD, netPct } = biayaKe(grossXW, nSell);
  return { grossXW, nSell, netUSD, netPct, exitTs: lastTs, log };
}

function simB3(path, entry, horizonEnd) {
  for (const row of path) { const m = row.price_usd / entry; if (m >= 3) { const r = biayaKe(3, 1); return { ...r, grossXW: 3, nSell: 1, cara: 'tp3', exitTs: row.ts }; } }
  const last = path[path.length - 1];
  const { matiNol, ratio, diamMs } = nilaiAkhir(last.price_usd, last.ts, entry, horizonEnd);
  if (matiNol) { const r = biayaKe(0, 0); return { ...r, grossXW: 0, nSell: 0, cara: 'mati_nilai_nol', exitTs: last.ts }; }
  const r = biayaKe(ratio, 1); return { ...r, grossXW: ratio, nSell: 1, cara: diamMs > DIAM_AMBANG ? 'close_data_berhenti' : 'close_horizon', exitTs: last.ts };
}

function simBT(path, entry, horizonEnd) {
  let frac = 1.0, peak = entry, tp1 = false, tp2 = false, grossXW = 0, nSell = 0, lastPrice = entry, lastTs = path.length ? path[0].ts : 0;
  for (const row of path) {
    const price = row.price_usd; lastPrice = price; lastTs = row.ts; peak = Math.max(peak, price);
    const m = price / entry;
    if (!tp1) {
      if (m <= 0.4) { grossXW += frac * m; frac = 0; nSell++; break; }
      if (m >= 2) { grossXW += 0.5 * 2; frac -= 0.5; tp1 = true; nSell++; continue; }
    } else if (!tp2) {
      if (m >= 4) { grossXW += 0.25 * 4; frac -= 0.25; tp2 = true; nSell++; }
    } else {
      if (price <= peak * 0.6) { grossXW += frac * m; frac = 0; nSell++; break; }
    }
  }
  let cara = 'normal';
  if (frac > 0) {
    const { matiNol, ratio, diamMs } = nilaiAkhir(lastPrice, lastTs, entry, horizonEnd);
    if (matiNol) cara = 'sisa_mati_nilai_nol'; else { grossXW += frac * ratio; nSell++; cara = diamMs > DIAM_AMBANG ? 'sisa_close_data_berhenti' : 'sisa_close_horizon'; }
  }
  const r = biayaKe(grossXW, nSell); return { ...r, grossXW, nSell, cara, exitTs: lastTs };
}

function simM1(path, entry, horizonEnd) {
  let frac = 1.0, tp1 = false, peak = entry, grossXW = 0, nSell = 0, lastPrice = entry, lastTs = path.length ? path[0].ts : 0;
  for (const row of path) {
    const price = row.price_usd; lastPrice = price; lastTs = row.ts;
    const m = price / entry;
    if (!tp1) {
      if (m >= 3) { grossXW += (1 / 3) * 3; frac -= 1 / 3; tp1 = true; nSell++; peak = m; }
    } else {
      peak = Math.max(peak, m);
      if (m <= peak * 0.5) { grossXW += frac * m; frac = 0; nSell++; break; }
    }
  }
  let cara = 'normal';
  if (frac > 0) {
    const { matiNol, ratio, diamMs } = nilaiAkhir(lastPrice, lastTs, entry, horizonEnd);
    if (matiNol) cara = 'sisa_mati_nilai_nol'; else { grossXW += frac * ratio; nSell++; cara = diamMs > DIAM_AMBANG ? 'sisa_close_data_berhenti' : 'sisa_close_horizon'; }
  }
  const r = biayaKe(grossXW, nSell); return { ...r, grossXW, nSell, cara, exitTs: lastTs };
}

// =====================================================================================
// 6) Jalankan simulasi utk semua posisi
// =====================================================================================
const OPT_PG = { distBS: 0.8, distH60: 0, structMult: 0.97 };
const OPT_PGL = { distBS: 0.7, distH60: -1, structMult: 0.93 };
const AMBANG_CAKUPAN = 0.3; // >=30% snapshot berdata holder/buys/sells -> "cukup data"

// Proses SATU posisi penuh (fetch -> indikator -> simulasi -> ringkas), lalu buang array mentahnya.
// Return {slim, ind} — 'ind' hanya dipakai sesaat oleh caller utk kandidat contoh-runner (top-5), lalu dibuang.
function prosesSatuPosisi(semestaNama, item) {
  const entryTs = item.entryTs, entry = item.entry;
  const horizonEnd = Math.min(entryTs + HORIZON_MAKS, NOW_MS);
  if (horizonEnd <= entryTs) return null;
  const full = pathFullStmt.all(item.tokenId, entryTs - 3 * JAM, horizonEnd);
  if (!full.length) return null;
  const entryIdx = full.findIndex((r) => r.ts >= entryTs);
  if (entryIdx === -1) return null;
  const path = full.slice(entryIdx);
  if (!path.length) return null;
  const posTmp = { entry, entryTs, horizonEnd, full, entryIdx, path };

  const ind = hitungIndikator(posTmp);
  const nAda = ind.filter((x) => x.adaData).length;
  const cakupan = ind.length ? nAda / ind.length : 0;
  const cukupData = cakupan >= AMBANG_CAKUPAN && nAda >= 5;
  const peakRatio = Math.max(...path.map((r) => r.price_usd)) / entry;

  const exits = {};
  if (cukupData) {
    exits.PG = simPGFinal(ind, posTmp, OPT_PG, false);
    exits.PG_lebar = simPGFinal(ind, posTmp, OPT_PGL, false);
  }
  exits.B3 = simB3(path, entry, horizonEnd);
  exits.BT = simBT(path, entry, horizonEnd);
  exits.M1 = simM1(path, entry, horizonEnd);

  const slim = { semesta: semestaNama, chain: item.chain, ca: item.ca, symbol: item.symbol || '?', pada: entryTs, entry, entryTs, horizonEnd, cakupan, cukupData, peakRatio, exits };
  return { slim, ind: cukupData ? ind : null };
}

const posisi = [];
let gagalBangun = 0, selesaiHitung = 0;
const top5 = []; // {slim, ind, entry, horizonEnd} — pool kandidat contoh-runner (peakRatio tertinggi, cukupData)
const sumberSemua = [...posisiConvRaw.map((x) => ({ ...x, __semesta: 'conviction' })), ...posisiNadirRaw.map((x) => ({ ...x, __semesta: 'nadir' }))];
for (const item of sumberSemua) {
  const hasil = prosesSatuPosisi(item.__semesta, item);
  if (!hasil) { gagalBangun++; continue; }
  posisi.push(hasil.slim);
  if (hasil.ind) {
    if (top5.length < 5) { top5.push({ slim: hasil.slim, ind: hasil.ind }); top5.sort((a, b) => b.slim.peakRatio - a.slim.peakRatio); }
    else if (hasil.slim.peakRatio > top5[top5.length - 1].slim.peakRatio) { top5[top5.length - 1] = { slim: hasil.slim, ind: hasil.ind }; top5.sort((a, b) => b.slim.peakRatio - a.slim.peakRatio); }
  }
  selesaiHitung++;
  if (selesaiHitung % 100 === 0) console.error('progres:', selesaiHitung, '/', sumberSemua.length, 'ms=', Date.now() - t0, 'heapMB=', Math.round(process.memoryUsage().heapUsed / 1e6));
}
console.error('total posisi terbentuk:', posisi.length, '| gagal (tanpa token/snapshot):', gagalBangun, 'ms=', Date.now() - t0);

// ---- 5 contoh runner: rerun verbose (hanya utk 5 kandidat, ind-nya sudah ditahan di top5) ----
const contohRunner = top5.map(({ slim, ind }) => {
  const hasil = simPGFinal(ind, { entry: slim.entry, horizonEnd: slim.horizonEnd }, OPT_PG, true);
  return { semesta: slim.semesta, chain: slim.chain, ca: slim.ca, symbol: slim.symbol, pada: new Date(slim.pada).toISOString(), peakRatio: +slim.peakRatio.toFixed(2), hasilPG: { netPct: +hasil.netPct.toFixed(3), grossXW: +hasil.grossXW.toFixed(3) }, hasilB3: { netPct: +slim.exits.B3.netPct.toFixed(3) }, hasilBT: { netPct: +slim.exits.BT.netPct.toFixed(3) }, timeline: hasil.log.map((l) => ({ ...l, waktu: new Date(l.ts).toISOString() })) };
});

// =====================================================================================
// 8) Ringkasan statistik
// =====================================================================================
function ringkasList(list, key) {
  const n = list.length;
  if (!n) return { n: 0 };
  const pct = list.map((p) => p.exits[key].netPct);
  const usd = list.map((p) => p.exits[key].netUSD);
  const s = [...pct].sort((a, b) => a - b);
  const mean = pct.reduce((a, b) => a + b, 0) / n;
  const median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  const win = pct.filter((x) => x > 0).length / n;
  const totalUSD = usd.reduce((a, b) => a + b, 0);
  let tanpa2USD = totalUSD;
  if (n > 2) { const su = [...usd].sort((a, b) => b - a); tanpa2USD = su.slice(2).reduce((a, b) => a + b, 0); }
  const ekor = (ambang) => {
    const sub = list.filter((p) => p.peakRatio >= ambang);
    const subUSD = sub.reduce((a, p) => a + p.exits[key].netUSD, 0);
    const xRata = sub.length ? sub.reduce((a, p) => a + p.exits[key].grossXW, 0) / sub.length : null;
    return { n: sub.length, sumbanganUSD: +subUSD.toFixed(2), shareDariTotal: totalUSD !== 0 ? +(subUSD / totalUSD).toFixed(3) : null, xRealisasiRata2: xRata != null ? +xRata.toFixed(2) : null };
  };
  return { n, rataRataPct: +mean.toFixed(4), medianPct: +median.toFixed(4), winrate: +win.toFixed(3), totalUSD: +totalUSD.toFixed(2), tanpa2TerbaikUSD: +tanpa2USD.toFixed(2), ekor10x: ekor(10), ekor50x: ekor(50), ekor100x: ekor(100) };
}

function bootstrapDiffPerHari(list, keyA, keyB, iters) {
  const elig = list.filter((p) => p.exits[keyA] && p.exits[keyB]);
  if (!elig.length) return { n: 0, pointMean: null, ci90: null };
  const byDay = new Map();
  for (const p of elig) { const day = new Date(p.pada).toISOString().slice(0, 10); const d = p.exits[keyA].netPct - p.exits[keyB].netPct; (byDay.get(day) ?? byDay.set(day, []).get(day)).push(d); }
  const days = [...byDay.keys()];
  const means = [];
  for (let it = 0; it < iters; it++) {
    const sample = [];
    for (let i = 0; i < days.length; i++) sample.push(...byDay.get(days[Math.floor(Math.random() * days.length)]));
    if (sample.length) means.push(sample.reduce((a, b) => a + b, 0) / sample.length);
  }
  means.sort((a, b) => a - b);
  const pointMean = elig.reduce((a, p) => a + (p.exits[keyA].netPct - p.exits[keyB].netPct), 0) / elig.length;
  return { n: elig.length, nHari: days.length, pointMean: +pointMean.toFixed(4), ci90: means.length ? [+means[Math.floor(means.length * 0.05)].toFixed(4), +means[Math.floor(means.length * 0.95)].toFixed(4)] : null };
}

function laporanGrup(list) {
  const cukup = list.filter((p) => p.cukupData);
  const tanpaData = list.filter((p) => !p.cukupData);
  const out = { cakupan: { total: list.length, cukupData: cukup.length, tanpaData: tanpaData.length, pctCukup: list.length ? +(cukup.length / list.length).toFixed(3) : null }, cukupData: {}, tanpaData: {}, semua: {} };
  for (const k of ['PG', 'PG_lebar', 'B3', 'BT', 'M1']) if (cukup.some((p) => p.exits[k])) out.cukupData[k] = ringkasList(cukup, k);
  for (const k of ['B3', 'BT', 'M1']) out.tanpaData[k] = ringkasList(tanpaData, k);
  for (const k of ['B3', 'BT', 'M1']) out.semua[k] = ringkasList(list, k);
  // split paruh waktu (berdasar 'cukup', karena itu subset yg dibandingkan dgn PG)
  const sorted = [...cukup].sort((a, b) => a.pada - b.pada);
  const half = Math.floor(sorted.length / 2);
  out.paruhWaktu = { paruh1: {}, paruh2: {} };
  for (const k of ['PG', 'PG_lebar', 'B3', 'BT', 'M1']) {
    out.paruhWaktu.paruh1[k] = ringkasList(sorted.slice(0, half), k);
    out.paruhWaktu.paruh2[k] = ringkasList(sorted.slice(half), k);
  }
  out.bootstrapPG_B3 = bootstrapDiffPerHari(cukup, 'PG', 'B3', 1000);
  out.bootstrapPG_BT = bootstrapDiffPerHari(cukup, 'PG', 'BT', 1000);
  out.bootstrapPGlebar_B3 = bootstrapDiffPerHari(cukup, 'PG_lebar', 'B3', 1000);
  out.bootstrapPGlebar_BT = bootstrapDiffPerHari(cukup, 'PG_lebar', 'BT', 1000);
  return out;
}

const laporan = {};
for (const semesta of ['conviction', 'nadir']) {
  laporan[semesta] = {};
  for (const chain of ['solana', 'robinhood']) {
    const sub = posisi.filter((p) => p.semesta === semesta && p.chain === chain);
    laporan[semesta][chain] = laporanGrup(sub);
  }
  laporan[semesta].gabungan = laporanGrup(posisi.filter((p) => p.semesta === semesta));
}

const keluaran = {
  ringkasanData: {
    conviction: { totalKartu: kartuConv.length, dlmRentang: kartuConvRentang.length, tanpaToken: noTokenConv, tanpaSnapshotEntry: noEntryConv, posisiTerbentuk: posisiConvRaw.length },
    nadir: { universe: universeNadir.length, pumpTercapai: nPumpNadir, zonaNadirTersentuh: nZonaNadir, posisiN0: posisiNadirRaw.length },
    totalPosisiTerbentuk: posisi.length, gagalBangun,
    ambangCakupanData: AMBANG_CAKUPAN, toleransiWaktuMs: TOL,
    nowMsSaatRun: NOW_MS, waktuTotalDetik: +((Date.now() - t0) / 1000).toFixed(1),
  },
  laporan,
  contohRunner,
};
console.log(JSON.stringify(keluaran, null, 2));
console.error('SELESAI. total waktu detik:', ((Date.now() - t0) / 1000).toFixed(1));
