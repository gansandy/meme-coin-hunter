// bt-tangga-avg-v2.cjs — ULANG bt-tangga-avg.cjs (v1) SUPAYA TIDAK LOOK-AHEAD. v1 menghitung exit dari
// rata-rata isi FINAL lalu menerapkannya ke SELURUH path -- ini salah: TP bisa "tersentuh" sebelum level 2/3
// benar-benar terisi, dan porsi yang belum dibeli ikut dianggap terjual di 3x/10x padahal belum pernah dibeli.
// v2 mensimulasikan KRONOLOGIS per snapshot: rata-rata BERJALAN (cuma dari level yang SUDAH terisi sejauh
// itu), exit dicek terhadap rata-rata berjalan, dan begitu ada penjualan (E3 penuh, atau TP1 M3), level yang
// BELUM terisi DIBATALKAN (tidak dibeli lagi) -- sama sekali tidak memakai info harga masa depan.
//
// ATURAN (dikunci sebelum dijalankan):
//   FULL/T1/T2/T3: definisi tangga & jendela isi IDENTIK v1 (bt-tangga-avg.cjs), hanya cara exit yg berubah.
//   E3   : tiap snapshot, kalau harga >= 3x rata-rata BERJALAN -> jual SEMUA yang dipegang saat itu, lalu
//          level yang belum terisi DIBATALKAN (posisi selesai).
//   E3lanjut (varian tambahan, T1/T2/T3 saja, laporan ringkas terpisah): sama seperti E3, TAPI level yang
//          belum terisi TIDAK dibatalkan -- boleh tetap mengisi sesudahnya (di jendela isi aslinya) dan
//          membentuk "siklus" baru dengan rata-rata barunya sendiri, bisa TP lagi.
//   M3   : tiap snapshot (sebelum TP1), rata-rata berjalan dipakai utk cek TP1 (harga>=3x) -> jual 1/3 dari
//          total yang dipegang SAAT ITU (Q dibekukan), rata-rata DIBEKUKAN dari titik ini, level belum terisi
//          DIBATALKAN. Sesudahnya: TP2 (harga>=10x rata-rata beku) jual 1/3 lagi; lalu trailing 50% dari
//          puncak (dilacak sejak awal posisi) jual sisanya.
//   TS (BARU, tangga berbasis SUPPORT bukan persentase tetap, koreksi dari cara Jewawut yg sebenarnya --
//       hanya utk token HIGH CONVICTION): saat sinyal, dari snapshot SEBELUM sinyal (perlu >=6 jam riwayat;
//       kalau kurang -> level cadangan 0,7x/0,5x, identik T1) tentukan support = swing low terkonfirmasi pada
//       bar 15-menit (low = MEDIAN harga dalam bar, proksi "badan" krn token_snapshots tidak punya OHLC asli
//       -- median tahan thd satu snapshot liar/wick), swing low = bar yg low-nya lebih rendah dari bar
//       tetangga kiri & kanan langsung. Swing low yg berdekatan (selisih <=5%) dikelompokkan jadi satu zona
//       (rata2 anggotanya). S1 = zona tertinggi yg masih >=10% di bawah harga sinyal. S2 = zona tertinggi
//       berikutnya yg >=10% di bawah S1. Isi: 10% di sinyal, 20% saat harga sentuh S1, 70% saat sentuh S2;
//       masa isi 7 hari. Bila S2 tak ada -> 70% itu tetap tunai. Bila S1 juga tak ada -> 20%+70% tetap tunai.
//       Exit E3 & M3 kronologis SAMA seperti varian lain di atas. HANYA dihitung utk semesta nadir (semua) dan
//       kartu (proksi high-conviction: pemicu 'konfluensi' atau 'averaging').
// Token mati (diam >24 jam & harga terakhir <5% rata-rata yang relevan) -> nilai sisa dipegang = 0.
// Horizon 21 hari sejak sinyal. Biaya & semesta (kartu/nadir) IDENTIK v1. Baca-saja, DB readonly.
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
// BAGIAN S — saringan harga nyata (disalin PERSIS dari bt-moonbag-v2.cjs / v1, dipakai utk path SESUDAH sinyal)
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
// BAGIAN A — valuasi sisa posisi di horizon (identik v1)
// ============================================================================================
function nilaiAkhir(lastPrice, lastTs, entryPrice, horizonEnd) {
  const diamMs = Math.min(horizonEnd, NOW_MS) - lastTs;
  const matiNol = diamMs > DIAM_AMBANG && (lastPrice / entryPrice) < HARGA_MATI_PCT;
  return { matiNol, ratio: matiNol ? 0 : lastPrice / entryPrice };
}

// ============================================================================================
// BAGIAN T — definisi tangga (FULL/T1/T2/T3 identik v1) + SIMULASI KRONOLOGIS (inti perbaikan look-ahead)
// ============================================================================================
const VARIAN_DEFS = {
  FULL: { levels: [{ porsi: 1, kind: 'awal' }], windowMs: 0 },
  T1: { levels: [{ porsi: 0.10, kind: 'awal' }, { porsi: 0.20, kind: 'turun', ambang: 0.70 }, { porsi: 0.70, kind: 'turun', ambang: 0.50 }], windowMs: 7 * HARI },
  T2: { levels: [{ porsi: 0.10, kind: 'awal' }, { porsi: 0.30, kind: 'turun', ambang: 0.60 }, { porsi: 0.60, kind: 'turun', ambang: 0.40 }], windowMs: 7 * HARI },
  T3: { levels: [{ porsi: 0.30, kind: 'awal' }, { porsi: 0.70, kind: 'naik', ambang: 1.3 }], windowMs: 24 * JAM },
};

// Simulasi kronologis satu posisi utk satu (definisi tangga, gaya exit). SAMA SEKALI TIDAK memakai data
// sesudah titik waktu yang sedang diproses -- rata-rata & keputusan jual hanya memakai level yg SUDAH terisi.
function simulasiTangga(posisi, levels, windowMs, exitStyle) {
  const filled = levels.map(() => false);
  const lots = []; // {porsiRemaining, harga} -- tiap level terisi = satu "lot"
  let investedTotalPorsi = 0, nBuyTx = 0, nSellTx = 0, grossXWUnnorm = 0;
  let peak = posisi.entry;
  let ladderCancelled = false;
  let tp1Done = false, tp2Done = false, avgFrozen = null;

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
  let qTotalM3 = null;

  for (const row of posisi.pathBersih) {
    if (row.ts < posisi.entryTs) continue;
    lastRow = row;
    const price = row.price_usd;
    peak = Math.max(peak, price);

    // (1) coba isi level BELUM terisi -- hanya pakai harga SAAT INI vs harga sinyal, tak pernah lihat depan
    if (!ladderCancelled && windowMs > 0 && row.ts <= batasWindow) {
      const ratio = price / posisi.entry;
      levels.forEach((lv, i) => {
        if (filled[i] || lv.kind === 'awal') return;
        let kena = false;
        if (lv.kind === 'turun' && ratio <= lv.ambang) kena = true;
        else if (lv.kind === 'naik' && ratio >= lv.ambang) kena = true;
        if (kena) { lots.push({ porsiRemaining: lv.porsi, harga: price }); investedTotalPorsi += lv.porsi; nBuyTx++; filled[i] = true; }
      });
    }

    // (2) rata-rata berjalan (hanya dari yg terisi SEJAUH INI) + (3) cek exit
    // CATATAN: TP tetap (3x/10x) dieksekusi PERSIS di harga target (3*avg / 10*avg), BUKAN di harga snapshot
    // aktual yg mungkin sudah overshoot jauh melewati target -- konsisten dgn konvensi SEMUA backtest lain di
    // repo (bt-conviction/bt-moonbag/bt-nadir: grossXW dipatok pas di tp, bukan m aktual). Trailing/stop (yg
    // dipicu harga TURUN menembus level) tetap pakai harga aktual, sama seperti skrip lain.
    if (exitStyle === 'E3' || exitStyle === 'E3lanjut') {
      const avg = avgBerjalan();
      if (avg !== null && price / avg >= 3) {
        jualPropersional(Infinity, 3 * avg, avg); // limit sell persis di 3x, bukan harga overshoot
        if (exitStyle === 'E3') { ladderCancelled = true; break; }
        // E3lanjut: lots kosong, TAPI ladder TIDAK dibatalkan -> level sisa masih bisa isi & mulai siklus baru
      }
    } else if (exitStyle === 'M3') {
      if (!tp1Done) {
        const avg = avgBerjalan();
        if (avg !== null && price / avg >= 3) {
          qTotalM3 = 0; for (const lot of lots) qTotalM3 += lot.porsiRemaining;
          avgFrozen = avg;
          jualPropersional(qTotalM3 / 3, 3 * avgFrozen, avgFrozen);
          tp1Done = true; ladderCancelled = true;
        }
      } else if (!tp2Done) {
        if (price / avgFrozen >= 10) { jualPropersional(qTotalM3 / 3, 10 * avgFrozen, avgFrozen); tp2Done = true; }
      } else {
        if (price <= peak * 0.5) { jualPropersional(Infinity, price, avgFrozen); break; }
      }
    }
  }

  // horizon: nilai sisa lots yg masih dipegang (mark-to-last / mati-nol)
  let sisaAkhir = 0;
  for (const lot of lots) sisaAkhir += lot.porsiRemaining;
  if (sisaAkhir > 1e-12) {
    const avgPakai = (exitStyle === 'M3' && avgFrozen !== null) ? avgFrozen : avgBerjalan();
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
    exit = { netUSD, netPct5: netUSD / PRINSIPAL, netPctUsed: netUSD / investedUSD, grossXW, nSell: nSellTx };
  } else {
    exit = { netUSD: 0, netPct5: 0, netPctUsed: null, grossXW: 0, nSell: 0 };
  }
  const fullyFilled = filled.every(Boolean);
  return { investedUSD, nBuyTx, fullyFilled, levelFilled: filled.slice(), exit };
}
function simulasiNamaVarian(posisi, namaVarian, exitStyle) {
  const def = VARIAN_DEFS[namaVarian];
  return simulasiTangga(posisi, def.levels, def.windowMs, exitStyle);
}

// ============================================================================================
// BAGIAN TS — tangga berbasis SUPPORT (swing low), bukan persentase tetap (koreksi cara Jewawut)
// ============================================================================================
const TS_JENDELA_ISI = 7 * HARI;
const TS_CUKUP_RIWAYAT = 6 * JAM;
const TS_LOOKBACK_MAKS = 7 * HARI; // "support baru-baru ini", bukan seumur hidup token
const TS_BUCKET = 15 * MIN;

function bangunBucket15(preSnaps) {
  const map = new Map();
  for (const r of preSnaps) {
    const b = Math.floor(r.ts / TS_BUCKET) * TS_BUCKET;
    (map.get(b) ?? map.set(b, []).get(b)).push(r.price_usd);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([ts, prices]) => {
    const s = [...prices].sort((a, b) => a - b);
    const median = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
    return { ts, low: median }; // "low" = median bar (proksi badan, tahan thd 1 snapshot liar)
  });
}
function cariSwingLow(buckets) {
  const out = [];
  for (let i = 1; i < buckets.length - 1; i++) {
    if (buckets[i].low < buckets[i - 1].low && buckets[i].low < buckets[i + 1].low) out.push(buckets[i].low);
  }
  return out;
}
function kelompokkanZona(swingLows) {
  if (!swingLows.length) return [];
  const s = [...swingLows].sort((a, b) => a - b);
  const zona = [];
  let cur = [s[0]];
  for (let i = 1; i < s.length; i++) {
    const zMax = Math.max(...cur);
    if (s[i] <= zMax * 1.05) cur.push(s[i]); else { zona.push(cur); cur = [s[i]]; }
  }
  zona.push(cur);
  return zona.map((z) => z.reduce((a, b) => a + b, 0) / z.length);
}
function tentukanSupportTS(preSnaps, signalPrice, signalTs) {
  if (!preSnaps.length || (signalTs - preSnaps[0].ts) < TS_CUKUP_RIWAYAT) {
    return { s1: signalPrice * 0.70, s2: signalPrice * 0.50, fallback: true, nZona: 0 };
  }
  const buckets = bangunBucket15(preSnaps);
  const zona = kelompokkanZona(cariSwingLow(buckets));
  const kandidatS1 = zona.filter((z) => z <= signalPrice * 0.90).sort((a, b) => b - a);
  const s1 = kandidatS1.length ? kandidatS1[0] : null;
  let s2 = null;
  if (s1 !== null) { const kandidatS2 = zona.filter((z) => z <= s1 * 0.90).sort((a, b) => b - a); s2 = kandidatS2.length ? kandidatS2[0] : null; }
  return { s1, s2, fallback: false, nZona: zona.length };
}
function levelsDariSupport(info, signalPrice) {
  const levels = [{ porsi: 0.10, kind: 'awal' }];
  if (info.s1 !== null) {
    levels.push({ porsi: 0.20, kind: 'turun', ambang: info.s1 / signalPrice });
    if (info.s2 !== null) levels.push({ porsi: 0.70, kind: 'turun', ambang: info.s2 / signalPrice });
  }
  return levels;
}

// ============================================================================================
// SEMESTA 1 — "kartu" CONVICTION (identik v1 / bt-conviction.cjs, jenis pemicu disimpan utk saring TS)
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
const preStmt = db.prepare('SELECT ts, price_usd FROM token_snapshots WHERE token_id = ? AND ts < ? AND ts >= ? AND price_usd IS NOT NULL AND price_usd > 0 ORDER BY ts ASC');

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
// SEMESTA 2 — "nadir" N0 v2 (identik v1 / bt-nadir-v2.cjs)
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
// Terapkan saringan harga + simulasi kronologis PER POSISI (hemat memori)
// ============================================================================================
function prosesUtama(list, nama) {
  for (const p of list) {
    p.pathBersih = saringPath(p.path, p.entry);
    delete p.path;
    p.varian = {};
    for (const namaVarian of Object.keys(VARIAN_DEFS)) {
      p.varian[namaVarian] = { E3: simulasiNamaVarian(p, namaVarian, 'E3'), M3: simulasiNamaVarian(p, namaVarian, 'M3') };
    }
    p.varianLanjut = {};
    for (const namaVarian of ['T1', 'T2', 'T3']) p.varianLanjut[namaVarian] = simulasiNamaVarian(p, namaVarian, 'E3lanjut');
  }
  console.error(`[${nama}] simulasi FULL/T1/T2/T3 (E3,M3,E3lanjut) selesai utk`, list.length, 'posisi, ms=', Date.now() - t0);
}
prosesUtama(posisiKartu, 'kartu');
prosesUtama(posisiNadir, 'nadir');

// ---- TS (support): nadir SEMUA, kartu subset high-conviction (konfluensi/averaging) ----
function prosesTS(list, nama) {
  for (const p of list) {
    const preSnaps = preStmt.all(p.tokenId, p.entryTs, p.entryTs - TS_LOOKBACK_MAKS);
    const info = tentukanSupportTS(preSnaps, p.entry, p.entryTs);
    p.tsInfo = info;
    const levels = levelsDariSupport(info, p.entry);
    p.varianTS = { E3: simulasiTangga(p, levels, TS_JENDELA_ISI, 'E3'), M3: simulasiTangga(p, levels, TS_JENDELA_ISI, 'M3') };
  }
  console.error(`[${nama}] TS (support) selesai utk`, list.length, 'posisi, ms=', Date.now() - t0);
}
const kartuHighConv = posisiKartu.filter((p) => p.jenis.includes('konfluensi') || p.jenis.includes('averaging'));
console.error('[kartu] subset high-conviction (konfluensi/averaging):', kartuHighConv.length, '/', posisiKartu.length);
prosesTS(kartuHighConv, 'kartu-highconv');
prosesTS(posisiNadir, 'nadir');

// buang path bersih sesudah semua simulasi selesai (hemat memori)
for (const p of posisiKartu) delete p.pathBersih;
for (const p of posisiNadir) delete p.pathBersih;

// ============================================================================================
// BAGIAN C — ringkasan statistik (generik lewat getter, dipakai ulang utk varian/lanjut/TS)
// ============================================================================================
function ringkasInti(list, getter) {
  const n = list.length;
  if (!n) return { n: 0 };
  const items = list.map(getter);
  const netUSD = items.map((a) => a.exit.netUSD);
  const pct5 = items.map((a) => a.exit.netPct5);
  const used = items.map((a) => a.investedUSD);
  const pctUsedArr = items.filter((a) => a.investedUSD > 0).map((a) => a.exit.netPctUsed);
  const totalUSD = netUSD.reduce((a, b) => a + b, 0);
  const meanPct5 = pct5.reduce((a, b) => a + b, 0) / n;
  const meanPctUsed = pctUsedArr.length ? pctUsedArr.reduce((a, b) => a + b, 0) / pctUsedArr.length : null;
  const winrate = netUSD.filter((x) => x > 0).length / n;
  const pctModalTerpakaiRata = used.reduce((a, b) => a + b, 0) / n / PRINSIPAL;
  let totalTanpa2 = totalUSD;
  if (n > 2) { const s = [...netUSD].sort((a, b) => b - a); totalTanpa2 = s.slice(2).reduce((a, b) => a + b, 0); }
  return { n, pctModalTerpakaiRata, meanPct5, meanPctUsed, winrate, totalUSD, totalUSDTanpa2Terbaik: totalTanpa2 };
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
function bootstrapDiff(list, getter, getterBase, iters) {
  if (!list.length) return { n: 0 };
  const byDay = new Map();
  for (const p of list) {
    const day = new Date(p.pada).toISOString().slice(0, 10);
    const diff = getter(p).exit.netPct5 - getterBase(p).exit.netPct5;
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
  const point = list.reduce((a, p) => a + (getter(p).exit.netPct5 - getterBase(p).exit.netPct5), 0) / list.length;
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
    for (const v of Object.keys(VARIAN_DEFS)) {
      const perExit = {};
      for (const ek of ['E3', 'M3']) {
        const getter = (p) => p.varian[v][ek];
        const inti = ringkasInti(sub, getter);
        inti.maxDrawdownUSD = drawdownHarian(sub, getter);
        inti.paruhWaktu = { awal: ringkasInti(sub.filter(PERIODE_TES.awal), getter), akhir: ringkasInti(sub.filter(PERIODE_TES.akhir), getter) };
        if (v !== 'FULL') inti.bootstrapVsFull = bootstrapDiff(sub, getter, (p) => p.varian.FULL[ek], ITER_BOOT);
        perExit[ek] = inti;
      }
      const res = { perExit };
      if (v !== 'FULL') {
        const nLevels = VARIAN_DEFS[v].levels.length;
        res.tingkatIsi = {};
        for (const ek of ['E3', 'M3']) {
          res.tingkatIsi[ek] = {};
          for (let i = 1; i < nLevels; i++) res.tingkatIsi[ek]['level' + (i + 1)] = sub.filter((p) => p.varian[v][ek].levelFilled[i]).length / sub.length;
          const penuh = sub.filter((p) => p.varian[v][ek].fullyFilled);
          res.tingkatIsi[ek].terisiPenuh = { n: penuh.length, pctDariN: penuh.length / sub.length, ringkas: ringkasInti(penuh, getter2(v, ek)) };
        }
      }
      perVarian[v] = res;
    }
    out[chain] = { n: sub.length, perVarian };
  }
  return out;
}
function getter2(v, ek) { return (p) => p.varian[v][ek]; }

function analisisLanjut(list) {
  const out = {};
  for (const chain of ['solana', 'robinhood', 'gabungan']) {
    const sub = chain === 'gabungan' ? list : list.filter((p) => p.chain === chain);
    if (!sub.length) { out[chain] = { n: 0 }; continue; }
    const perVarian = {};
    for (const v of ['T1', 'T2', 'T3']) {
      const getter = (p) => p.varianLanjut[v];
      const getterBase = (p) => p.varian.FULL.E3;
      const inti = ringkasInti(sub, getter);
      inti.bootstrapVsFullE3 = bootstrapDiff(sub, getter, getterBase, ITER_BOOT);
      perVarian[v] = inti;
    }
    out[chain] = { n: sub.length, perVarian };
  }
  return out;
}

function analisisTS(list) {
  const out = {};
  for (const chain of ['solana', 'robinhood', 'gabungan']) {
    const sub = chain === 'gabungan' ? list : list.filter((p) => p.chain === chain);
    if (!sub.length) { out[chain] = { n: 0 }; continue; }
    const perVarian = {};
    for (const v of ['FULL', 'T1', 'T2', 'TS']) {
      const perExit = {};
      for (const ek of ['E3', 'M3']) {
        const getter = v === 'TS' ? (p) => p.varianTS[ek] : (p) => p.varian[v][ek];
        const inti = ringkasInti(sub, getter);
        inti.maxDrawdownUSD = drawdownHarian(sub, getter);
        if (v !== 'FULL') inti.bootstrapVsFull = bootstrapDiff(sub, getter, (p) => p.varian.FULL[ek], ITER_BOOT);
        perExit[ek] = inti;
      }
      perVarian[v] = perExit;
    }
    const fallbackN = sub.filter((p) => p.tsInfo.fallback).length;
    const s1Ada = sub.filter((p) => !p.tsInfo.fallback && p.tsInfo.s1 !== null).length;
    const s2Ada = sub.filter((p) => !p.tsInfo.fallback && p.tsInfo.s2 !== null).length;
    const s1TerisiE3 = sub.filter((p) => p.varianTS.E3.levelFilled[1]).length;
    const s2TerisiE3 = sub.filter((p) => p.varianTS.E3.levelFilled[2]).length;
    out[chain] = {
      n: sub.length, perVarian,
      tsStat: {
        fallbackKurangRiwayat: fallbackN, pctFallback: fallbackN / sub.length,
        s1Teridentifikasi: s1Ada, pctS1Teridentifikasi: s1Ada / sub.length,
        s2Teridentifikasi: s2Ada, pctS2Teridentifikasi: s2Ada / sub.length,
        s1TerisiE3, pctS1TerisiE3: s1TerisiE3 / sub.length,
        s2TerisiE3, pctS2TerisiE3: s2TerisiE3 / sub.length,
      },
    };
  }
  return out;
}

const hasil = {
  meta: {
    versi: 'tangga-avg-v2-kronologis', dijalankan: new Date(NOW_MS).toISOString(), horizonExitHari: 21, prinsipalUSD: PRINSIPAL,
    perbaikanVsV1: 'exit dihitung KRONOLOGIS per snapshot dari rata-rata BERJALAN (bukan rata-rata final diterapkan retroaktif); level belum terisi DIBATALKAN begitu ada penjualan -- tidak ada look-ahead',
    aturanTS: {
      support: 'swing low bar 15-menit (low=median bar, proksi badan), diapit low lebih tinggi kiri&kanan, dikelompokkan zona +-5%',
      S1: 'zona tertinggi >=10% di bawah harga sinyal', S2: 'zona tertinggi berikutnya >=10% di bawah S1',
      isi: '10% sinyal, +20% sentuh S1, +70% sentuh S2, masa isi 7 hari; S2 tak ada->70% tunai; S1 tak ada->20%+70% tunai',
      fallback: 'riwayat pra-sinyal <6 jam -> S1=0,70x, S2=0,50x (identik T1)',
      cakupan: 'nadir semua posisi; kartu subset high-conviction (pemicu konfluensi atau averaging)',
    },
    ringkasanData: {
      kartu: { totalEvent: kartu.length, tanpaTokenRow: noTokenK, tanpaSnapshot: noEntryK, posisi: posisiKartu.length, highConviction: kartuHighConv.length },
      nadir: { universe: universe.length, tanpaTokenRow: noTokenN, tanpaSnapshotA: noEntryAN, pumpTercapai: nPumpN, zonaTersentuh: nZonaN, tanpaEntryPathNadir: noEntryNadir, posisi: posisiNadir.length },
    },
  },
  kartu: analisisSemesta(posisiKartu),
  nadir: analisisSemesta(posisiNadir),
  lanjutE3: { kartu: analisisLanjut(posisiKartu), nadir: analisisLanjut(posisiNadir) },
  ts: { kartuHighConv: analisisTS(kartuHighConv), nadir: analisisTS(posisiNadir) },
};
console.log(JSON.stringify(hasil, null, 2));
console.error('SELESAI v2, total waktu ms:', Date.now() - t0);
