import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvDel, kvGet, kvSet } from "../db/database.js";
import { getTokenById, listOpenPositions, type TokenRow } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import type { TradePlan } from "../dagang/strategi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { formatJakarta } from "../util/time.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
// ============================================================================
// VARIAN M — "McLAREN ENTRY" (PAPER, mati default). Ditulis 10 Sep 2026; definisi dikonfirmasi user dari tweet
// Ariesman/SMI soal $ASTEROID: second-wave entry pada token yang PERNAH lari besar lalu turun 80–90% selama
// berhari-hari (candle 4 jam), harga kembali ke ZONA DASAR sebelum lari yang sudah diuji beberapa kali sebagai
// support; masuk di zona itu dengan stop di bawah garis terbawah; target pemulihan ke zona tengah (≈2×).
// Bukan sniper token baru.
//
// Seluruh penilaian DB SAJA (tabel tokens + token_snapshots; tanpa RPC, tanpa HTTP):
//   1) prasaring SQL: chain di mclaren.chains, umur pool ≥ umurMinHari, mcap kini ≥ mcapMinUsd, liq ≥ liqMinUsd,
//      vol1h > 0, baris token masih diperbarui ≤ 24 jam;
//   2) ATH mcap dari token_snapshots (cadangan gmgn_json.historyHighestMcap hanya untuk pelaporan/penolakan —
//      zona dasar butuh rekaman pra-lari kita sendiri) ≥ rasioAthMin × mcap kini, dan ATH ≥ hariSejakAthMin lalu;
//   3) deret 4 jam (agregasi snapshot) → JENDELA PRA-LARI = blok candle bersambung tepat sebelum ramp menuju ATH
//      yang high-nya ≤ ATH/rasioAthMin (≤ 25% ATH); zona_bawah = low terendah, zona_atas = high tertinggi blok;
//   4) harga kini harus di band [zona_bawah × (1−tol), zona_atas × (1+tol)];
//   5) SENTUHAN = berapa episode harga 4h kembali ke band sejak ATH (candle beruntun di band = satu sentuhan;
//      keluar band lalu kembali = sentuhan baru) ≥ sentuhanMin;
//   6) holder kini ≥ holderMinRasio × holder puncak;
//   7) skor 0–100: drawdown (35), sentuhan (25), kesehatan holder/liq/volume/posisi di zona (40), −10 per candle
//      yang CLOSE di bawah band sejak ATH (zona pernah jebol).
// TEMUAN DATA (uji 10 Sep 2026, dump DB server 29 Agu–10 Sep): rekaman snapshot hampir selalu MULAI saat token
// sudah lari (bot menemukan token karena sedang lari) → jendela pra-lari jarang terekam (dari 41 token drawdown
// ≥ 75%, mayoritas ATH ada di candle pertama). Karena itu ada MODE CADANGAN (config mclaren.zonaPascaAth, mati
// default, lebih lemah): bila pra-lari tak terekam, zona = dasar PASCA-ATH (low terendah sejak ATH … ×(1+lebar))
// yang sudah diuji ≥ sentuhanMin kali; dicatat zonaMode "pasca" di alasan_json dan skor −10.
// Fungsi nilaiMclaren() dan agregasi4h() MURNI agar dipakai persis sama oleh bot (mclarenTick) dan alat
// uji/backtest (alat/uji-mclaren.ts, dump dari DB server readonly: alat/dump-mclaren.cjs).
// Entry paper kode "M" via bukaPosisiUji (API yang ada): SL = zona_bawah × (1 − bufferSlPct) sebagai slPct dari
// harga masuk + slStrukturalPrice; TP +50% jual 40%, +100% jual 50% sisa (= 30% modal), sisa 30% trailing 30%
// hanya setelah 2 TP (kv uji_posisi trailingSetelahTp: 2); time stop timeStopJam bila belum +5%.
// ============================================================================

export const KODE_VARIAN_M = "M";
export const CANDLE_MS = 4 * 3600e3;
/** Zona pra-lari lebih lebar dari ini (atas/bawah) tidak bermakna sebagai "zona dasar". */
const RASIO_ZONA_MAKS = 3;
/** Jendela pra-lari paling jauh ke belakang (candle 4 jam) — 3 hari; blok lebih tua = dasar yang lain. */
const CANDLE_PRA_LARI_MAKS = 18;
/** Pembacaan mcap ≥ ini dianggap glitch umpan (kebiasaan repos.ts). */
const MCAP_GLITCH = 1e9;

export interface Snap {
  ts: number;
  harga: number | null;
  mcap: number | null;
  liq: number | null;
  holder: number | null;
  vol1h: number | null;
}

export interface Candle4h {
  ts: number; // awal bucket 4 jam (epoch ms UTC)
  open: number;
  high: number;
  low: number;
  close: number;
  mcapMaks: number | null;
  mcapAkhir: number | null;
  liqAkhir: number | null;
  holderAkhir: number | null;
  holderMaks: number | null;
  vol1hAkhir: number | null;
  n: number;
}

/** Keadaan "kini" yang dinilai — bot: baris tokens; backtest: candle historis sebagai kini. */
export interface KiniMclaren {
  ts: number;
  harga: number;
  mcap: number | null;
  liq: number | null;
  holder: number | null;
  vol1h: number | null;
  umurHari: number | null;
  athGmgn: number | null;
}

export interface ParamMclaren {
  umurMinHari: number;
  rasioAthMin: number;
  mcapMinUsd: number;
  liqMinUsd: number;
  holderMinRasio: number;
  sentuhanMin: number;
  toleransiZonaPct: number;
  hariSejakAthMin: number;
  candlePraLariMin: number;
  bufferSlPct: number;
  zonaPascaAth: boolean; // cadangan: zona dasar pasca-ATH bila pra-lari tak terekam (lebih lemah)
  lebarZonaPascaPct: number; // zona_atas = zona_bawah × (1 + lebar) pada mode pasca
}

export interface PenilaianMclaren {
  lolos: boolean;
  alasanTolak: string | null;
  zonaMode: "pra" | "pasca" | null;
  athMcap: number | null;
  athPada: number | null;
  athHarga: number | null;
  drawdownPct: number | null;
  zonaBawah: number | null;
  zonaAtas: number | null;
  sentuhan: number;
  jebol: number; // candle sejak ATH yang close di bawah band
  candleDiBand: number;
  candlePraLari: number;
  holderPuncak: number | null;
  slHarga: number | null; // zona_bawah × (1 − buffer)
  skor: number;
  komponen: Record<string, number>;
}

/** Agregasi snapshot (urut ts) → candle 4 jam. Snapshot tanpa harga > 0 dilewati; mcap ≥ 1e9 dianggap glitch. */
export function agregasi4h(snaps: Snap[]): Candle4h[] {
  const out: Candle4h[] = [];
  let c: Candle4h | null = null;
  for (const s of snaps) {
    if (s.harga === null || !(s.harga > 0)) continue;
    const bucket = Math.floor(s.ts / CANDLE_MS) * CANDLE_MS;
    const mcap = s.mcap !== null && s.mcap > 0 && s.mcap < MCAP_GLITCH ? s.mcap : null;
    if (!c || c.ts !== bucket) {
      if (c) out.push(c);
      c = { ts: bucket, open: s.harga, high: s.harga, low: s.harga, close: s.harga, mcapMaks: mcap, mcapAkhir: mcap, liqAkhir: s.liq, holderAkhir: s.holder, holderMaks: s.holder, vol1hAkhir: s.vol1h, n: 1 };
      continue;
    }
    c.high = Math.max(c.high, s.harga);
    c.low = Math.min(c.low, s.harga);
    c.close = s.harga;
    if (mcap !== null) { c.mcapMaks = c.mcapMaks === null ? mcap : Math.max(c.mcapMaks, mcap); c.mcapAkhir = mcap; }
    if (s.liq !== null) c.liqAkhir = s.liq;
    if (s.holder !== null) { c.holderAkhir = s.holder; c.holderMaks = c.holderMaks === null ? s.holder : Math.max(c.holderMaks, s.holder); }
    if (s.vol1h !== null) c.vol1hAkhir = s.vol1h;
    c.n++;
  }
  if (c) out.push(c);
  return out;
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

const KOSONG = (alasan: string, sebagian: Partial<PenilaianMclaren> = {}): PenilaianMclaren => ({
  lolos: false, alasanTolak: alasan, zonaMode: null, athMcap: null, athPada: null, athHarga: null, drawdownPct: null, zonaBawah: null, zonaAtas: null,
  sentuhan: 0, jebol: 0, candleDiBand: 0, candlePraLari: 0, holderPuncak: null, slHarga: null, skor: 0, komponen: {}, ...sebagian,
});

/**
 * Penilaian MURNI satu token: candles = deret 4 jam SAMPAI momen kini (candle terakhir boleh parsial),
 * kini = keadaan yang dinilai. Tidak menyentuh DB.
 */
export function nilaiMclaren(candles: Candle4h[], kini: KiniMclaren, p: ParamMclaren): PenilaianMclaren {
  if (kini.umurHari !== null && kini.umurHari < p.umurMinHari) return KOSONG(`umur ${kini.umurHari.toFixed(1)} hari < ${p.umurMinHari}`);
  if (!(kini.harga > 0)) return KOSONG("harga kini kosong");
  if ((kini.mcap ?? 0) < p.mcapMinUsd) return KOSONG(`mcap $${Math.round(kini.mcap ?? 0)} < ${p.mcapMinUsd}`);
  if ((kini.liq ?? 0) < p.liqMinUsd) return KOSONG(`liq $${Math.round(kini.liq ?? 0)} < ${p.liqMinUsd}`);
  if (!((kini.vol1h ?? 0) > 0)) return KOSONG("vol1h nol");
  if (candles.length < p.candlePraLariMin + 2) return KOSONG(`deret pendek (${candles.length} candle)`);

  // ATH dari rekaman sendiri (mcap; cadangan harga bila mcap kosong)
  let iAth = -1;
  let athMcap = 0;
  for (let i = 0; i < candles.length; i++) {
    const m = candles[i]!.mcapMaks;
    if (m !== null && m > athMcap) { athMcap = m; iAth = i; }
  }
  if (iAth < 0) {
    let h = 0;
    for (let i = 0; i < candles.length; i++) if (candles[i]!.high > h) { h = candles[i]!.high; iAth = i; }
    // tanpa mcap: pakai rasio harga sebagai pengganti rasio mcap
    athMcap = kini.mcap !== null ? (h / kini.harga) * kini.mcap : 0;
  }
  const cAth = candles[iAth]!;
  const athHarga = cAth.high;
  const athPada = cAth.ts;
  const mcapKini = kini.mcap ?? 0;
  const dasar = { athMcap, athPada, athHarga };
  if (kini.athGmgn !== null && kini.athGmgn > athMcap * 2) {
    return KOSONG(`lari besar sebelum rekaman (ATH GMGN $${Math.round(kini.athGmgn)} vs rekaman $${Math.round(athMcap)})`, dasar);
  }
  const rasio = mcapKini > 0 ? athMcap / mcapKini : 0;
  const drawdownPct = rasio > 0 ? (1 - 1 / rasio) * 100 : null;
  if (rasio < p.rasioAthMin) {
    const gmgnCukup = kini.athGmgn !== null && mcapKini > 0 && kini.athGmgn / mcapKini >= p.rasioAthMin;
    return KOSONG(gmgnCukup ? `ATH hanya dari GMGN (pra-lari tak terekam), rekaman ${rasio.toFixed(1)}×` : `ATH rekaman ${rasio.toFixed(1)}× < ${p.rasioAthMin}×`, { ...dasar, drawdownPct });
  }
  const hariSejakAth = (kini.ts - athPada) / 86400e3;
  if (hariSejakAth < p.hariSejakAthMin) return KOSONG(`ATH baru ${(hariSejakAth * 24).toFixed(0)} jam lalu`, { ...dasar, drawdownPct });

  // JENDELA PRA-LARI: mundur dari candle ATH, lewati ramp (high > 25% ATH), lalu ambil blok bersambung dasar
  const ambang = athHarga / p.rasioAthMin;
  let j = iAth - 1;
  while (j >= 0 && candles[j]!.high > ambang) j--;
  const blok: Candle4h[] = [];
  while (j >= 0 && candles[j]!.high <= ambang && blok.length < CANDLE_PRA_LARI_MAKS) { blok.push(candles[j]!); j--; }
  let zonaMode: "pra" | "pasca" = "pra";
  let zonaBawah = Infinity;
  let zonaAtas = 0;
  if (blok.length >= p.candlePraLariMin) {
    for (const c of blok) { zonaBawah = Math.min(zonaBawah, c.low); zonaAtas = Math.max(zonaAtas, c.high); }
    if (!(zonaBawah > 0) || zonaAtas / zonaBawah > RASIO_ZONA_MAKS) {
      return KOSONG(`zona terlalu lebar (${zonaBawah > 0 ? (zonaAtas / zonaBawah).toFixed(1) : "?"}×)`, { ...dasar, drawdownPct, zonaBawah: zonaBawah > 0 ? zonaBawah : null, zonaAtas, candlePraLari: blok.length });
    }
  } else if (p.zonaPascaAth && candles.length - iAth - 1 >= 2) {
    // MODE CADANGAN: dasar pasca-ATH = low terendah sejak ATH (tanpa candle ATH), zona_atas = × (1 + lebar)
    zonaMode = "pasca";
    for (let k = iAth + 1; k < candles.length; k++) zonaBawah = Math.min(zonaBawah, candles[k]!.low);
    if (!(zonaBawah > 0)) return KOSONG("dasar pasca-ATH kosong", { ...dasar, drawdownPct, candlePraLari: blok.length });
    zonaAtas = zonaBawah * (1 + p.lebarZonaPascaPct / 100);
  } else {
    return KOSONG(`pra-lari tak terekam (${blok.length} candle dasar)`, { ...dasar, drawdownPct, candlePraLari: blok.length });
  }
  const tol = p.toleransiZonaPct / 100;
  const bandBawah = zonaBawah * (1 - tol);
  const bandAtas = zonaAtas * (1 + tol);
  const inti = { ...dasar, drawdownPct, zonaBawah, zonaAtas, candlePraLari: blok.length, zonaMode };

  // SENTUHAN sejak ATH (episode candle yang low-nya masuk band dan close tidak di bawah band)
  let sentuhan = 0;
  let jebol = 0;
  let candleDiBand = 0;
  let diBand = false;
  for (let k = iAth + 1; k < candles.length; k++) {
    const c = candles[k]!;
    const masuk = c.low <= bandAtas && c.close >= bandBawah;
    if (c.close < bandBawah) jebol++;
    if (masuk) { candleDiBand++; if (!diBand) sentuhan++; }
    diBand = masuk;
  }
  // holder
  let holderPuncak: number | null = kini.holder;
  for (const c of candles) if (c.holderMaks !== null && (holderPuncak === null || c.holderMaks > holderPuncak)) holderPuncak = c.holderMaks;
  const rasioHolder = kini.holder !== null && holderPuncak !== null && holderPuncak > 0 ? kini.holder / holderPuncak : null;
  const slHarga = zonaBawah * (1 - p.bufferSlPct / 100);
  const lanjutan = { ...inti, sentuhan, jebol, candleDiBand, holderPuncak, slHarga };

  if (kini.harga < bandBawah) return KOSONG(`di bawah zona (${((kini.harga / zonaBawah - 1) * 100).toFixed(0)}% dari zona_bawah)`, lanjutan);
  if (kini.harga > bandAtas) return KOSONG(`di atas zona (${(kini.harga / zonaAtas).toFixed(2)}× zona_atas)`, lanjutan);
  if (sentuhan < p.sentuhanMin) return KOSONG(`sentuhan ${sentuhan} < ${p.sentuhanMin}`, lanjutan);
  if (rasioHolder !== null && rasioHolder < p.holderMinRasio) return KOSONG(`holder ${kini.holder} < ${Math.round(p.holderMinRasio * 100)}% puncak ${holderPuncak}`, lanjutan);

  // SKOR
  const dd = drawdownPct !== null ? drawdownPct / 100 : 0;
  let sDd = clamp01((dd - 0.7) / 0.15) * 35; // 70% → 0, 85%+ → 35
  if (dd > 0.95) sDd *= 0.7; // > 95% = nyaris mati
  const sSentuh = sentuhan >= 4 ? 25 : sentuhan === 3 ? 20 : sentuhan === 2 ? 15 : 5;
  const sHolder = rasioHolder === null ? 8 : clamp01((rasioHolder - 0.5) / 0.4) * 15; // 0,5 → 0, 0,9+ → 15
  const sLiq = clamp01(Math.log((kini.liq ?? 0) / Math.max(1, p.liqMinUsd)) / Math.log(5)) * 10; // 1× → 0, 5×+ → 10
  const rasioVol = mcapKini > 0 ? (kini.vol1h ?? 0) / mcapKini : 0;
  const sVol = clamp01(rasioVol / 0.01) * 10; // vol1h ≥ 1% mcap → 10
  const lebar = Math.max(1e-12, bandAtas - bandBawah);
  const sPosisi = clamp01((bandAtas - kini.harga) / lebar) * 5; // makin dekat zona_bawah makin baik
  const penalti = Math.min(30, jebol * 10) + (zonaMode === "pasca" ? 10 : 0);
  const skor = Math.round(Math.max(0, Math.min(100, sDd + sSentuh + sHolder + sLiq + sVol + sPosisi - penalti)) * 10) / 10;
  return {
    ...lanjutan, lolos: true, alasanTolak: null, skor,
    komponen: { drawdown: Math.round(sDd * 10) / 10, sentuhan: sSentuh, holder: Math.round(sHolder * 10) / 10, liq: Math.round(sLiq * 10) / 10, volume: Math.round(sVol * 10) / 10, posisiZona: Math.round(sPosisi * 10) / 10, penaltiJebol: -Math.min(30, jebol * 10), penaltiPasca: zonaMode === "pasca" ? -10 : 0 },
  };
}

/** Parameter murni dari config (dipakai bot; alat bisa menimpa). */
export function paramDariConfig(): ParamMclaren {
  const m = getConfig().mclaren;
  return {
    umurMinHari: m.umurMinHari, rasioAthMin: m.rasioAthMin, mcapMinUsd: m.mcapMinUsd, liqMinUsd: m.liqMinUsd, holderMinRasio: m.holderMinRasio,
    sentuhanMin: m.sentuhanMin, toleransiZonaPct: m.toleransiZonaPct, hariSejakAthMin: m.hariSejakAthMin, candlePraLariMin: m.candlePraLariMin, bufferSlPct: m.bufferSlPct,
    zonaPascaAth: m.zonaPascaAth, lebarZonaPascaPct: m.lebarZonaPascaPct,
  };
}

/** ATH mcap versi GMGN dari tokens.gmgn_json (kunci camelCase gmgnRank.ts; cadangan history_highest_market_cap mentah). */
export function athGmgnDari(gmgnJson: string | null): number | null {
  if (!gmgnJson) return null;
  try {
    const g = JSON.parse(gmgnJson) as Record<string, unknown>;
    const v = Number(g.historyHighestMcap ?? g.history_highest_market_cap);
    return Number.isFinite(v) && v > 0 && v < MCAP_GLITCH ? v : null;
  } catch {
    return null;
  }
}

/** Deret snapshot satu token dari DB (bot atau alat dengan DB readonly). */
export function muatSnaps(db: Database.Database, tokenId: number, sampaiTs?: number): Snap[] {
  const rows = db.prepare(
    "SELECT ts, price_usd, mcap_usd, liquidity_usd, holder_count, vol1h_usd FROM token_snapshots WHERE token_id = ? AND ts <= ? ORDER BY ts",
  ).all(tokenId, sampaiTs ?? Number.MAX_SAFE_INTEGER) as Array<{ ts: number; price_usd: number | null; mcap_usd: number | null; liquidity_usd: number | null; holder_count: number | null; vol1h_usd: number | null }>;
  return rows.map((r) => ({ ts: r.ts, harga: r.price_usd, mcap: r.mcap_usd, liq: r.liquidity_usd, holder: r.holder_count, vol1h: r.vol1h_usd }));
}

export interface TokenPrasaring {
  id: number; chain: string; symbol: string | null; address: string; price_usd: number | null; mcap_usd: number | null; liquidity_usd: number | null;
  holder_count: number | null; vol1h_usd: number | null; pair_created_at: number | null; first_seen_at: number; gmgn_json: string | null;
}

/** Prasaring SQL (murah) — kandidat kasar sebelum membaca deret snapshot. */
export function prasaringTokens(db: Database.Database, p: { chains: string[]; umurMinHari: number; mcapMinUsd: number; liqMinUsd: number; maks: number; kini?: number }): TokenPrasaring[] {
  const now = p.kini ?? Date.now();
  if (p.chains.length === 0) return [];
  const tanda = p.chains.map(() => "?").join(",");
  return db.prepare(
    `SELECT id, chain, symbol, address, price_usd, mcap_usd, liquidity_usd, holder_count, vol1h_usd, pair_created_at, first_seen_at, gmgn_json
     FROM tokens WHERE chain IN (${tanda}) AND mcap_usd >= ? AND liquidity_usd >= ? AND COALESCE(vol1h_usd, 0) > 0
       AND COALESCE(pair_created_at, first_seen_at) <= ? AND last_updated_at >= ?
     ORDER BY vol1h_usd DESC LIMIT ?`,
  ).all(...p.chains, p.mcapMinUsd, p.liqMinUsd, now - p.umurMinHari * 86400e3, now - 24 * 3600e3, p.maks) as TokenPrasaring[];
}

export interface HasilKandidat { token: TokenPrasaring; nilai: PenilaianMclaren; umurHari: number }

/** Nilai satu token dari DB (prasaring ATH cepat lewat MAX(mcap) sebelum memuat deret penuh). */
export function nilaiTokenDb(db: Database.Database, t: TokenPrasaring, p: ParamMclaren, kini?: number): HasilKandidat {
  const now = kini ?? Date.now();
  const umurHari = (now - (t.pair_created_at ?? t.first_seen_at)) / 86400e3;
  const athCepat = (db.prepare("SELECT MAX(mcap_usd) AS m FROM token_snapshots WHERE token_id = ? AND mcap_usd < ? AND ts <= ?").get(t.id, MCAP_GLITCH, now) as { m: number | null }).m ?? 0;
  const athGmgn = athGmgnDari(t.gmgn_json);
  if ((t.mcap_usd ?? 0) <= 0 || athCepat < p.rasioAthMin * (t.mcap_usd ?? 0)) {
    const rasio = (t.mcap_usd ?? 0) > 0 ? athCepat / (t.mcap_usd ?? 1) : 0;
    const gmgnCukup = athGmgn !== null && (t.mcap_usd ?? 0) > 0 && athGmgn / (t.mcap_usd ?? 1) >= p.rasioAthMin;
    return { token: t, umurHari, nilai: KOSONG(gmgnCukup ? `ATH hanya dari GMGN (pra-lari tak terekam), rekaman ${rasio.toFixed(1)}×` : `ATH rekaman ${rasio.toFixed(1)}× < ${p.rasioAthMin}×`, { athMcap: athCepat || null, drawdownPct: rasio > 0 ? (1 - 1 / rasio) * 100 : null }) };
  }
  const candles = agregasi4h(muatSnaps(db, t.id, now));
  const nilai = nilaiMclaren(candles, {
    ts: now, harga: t.price_usd ?? 0, mcap: t.mcap_usd, liq: t.liquidity_usd, holder: t.holder_count, vol1h: t.vol1h_usd, umurHari, athGmgn,
  }, p);
  return { token: t, umurHari, nilai };
}

/** Catat kandidat yang lolos ke mclaren_kandidat; kembalikan id baris. */
export function catatKandidat(db: Database.Database, h: HasilKandidat, dinilaiPada: number, status = "kandidat", positionId: number | null = null): number {
  const n = h.nilai;
  const info = db.prepare(
    `INSERT INTO mclaren_kandidat (token_id, chain, symbol, dinilai_pada, ath_mcap, ath_pada, mcap_kini, harga_kini, drawdown_pct, zona_bawah, zona_atas, sentuhan,
       umur_hari, liq_usd, holder_kini, holder_puncak, vol1h, skor, alasan_json, status, position_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    h.token.id, h.token.chain, h.token.symbol, dinilaiPada, n.athMcap, n.athPada, h.token.mcap_usd, h.token.price_usd, n.drawdownPct, n.zonaBawah, n.zonaAtas, n.sentuhan,
    Math.round(h.umurHari * 100) / 100, h.token.liquidity_usd, h.token.holder_count, n.holderPuncak, h.token.vol1h_usd, n.skor,
    JSON.stringify({ zonaMode: n.zonaMode, komponen: n.komponen, jebol: n.jebol, candleDiBand: n.candleDiBand, candlePraLari: n.candlePraLari, slHarga: n.slHarga, athHarga: n.athHarga }), status, positionId,
  );
  return Number(info.lastInsertRowid);
}

function bukaPosisiM(): number {
  return listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === KODE_VARIAN_M).length;
}

/** Entry paper varian M pada kandidat yang skornya cukup. */
async function masukVarianM(h: HasilKandidat, barisId: number): Promise<boolean> {
  const cfg = getConfig();
  const m = cfg.mclaren;
  if (!m.aktif || !cfg.uji.aktif) return false;
  const token: TokenRow | undefined = getTokenById(h.token.id);
  const n = h.nilai;
  if (!token || (token.price_usd ?? 0) <= 0 || n.zonaBawah === null || n.zonaAtas === null || n.slHarga === null) return false;
  const terbuka = bukaPosisiM();
  if (terbuka >= m.maksPosisi) { logger.info(`M: $${token.symbol ?? "?"} dilewati — ${terbuka} posisi M terbuka (maks ${m.maksPosisi})`); return false; }
  const kunci = `uji_${KODE_VARIAN_M}_${token.id}`;
  if (kvGet(kunci) !== null) return false; // token ini sudah pernah dicoba M
  const tunda = Number(kvGet(`mclaren_tunda_${token.id}`) ?? 0);
  if (tunda > Date.now()) return false;
  const harga = token.price_usd ?? 0;
  const slPctMentah = (1 - n.slHarga / harga) * 100;
  if (slPctMentah < 3) { logger.info(`M: $${token.symbol ?? "?"} dilewati — SL zona ${n.slHarga.toPrecision(4)} terlalu dekat harga ${harga.toPrecision(4)} (${slPctMentah.toFixed(1)}%)`); return false; }
  const slPct = Math.round(Math.max(5, Math.min(60, slPctMentah)) * 10) / 10;
  kvSet(kunci, String(Date.now()));
  const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
  const ringkas = `ATH $${Math.round(n.athMcap ?? 0).toLocaleString("en")} (${n.athPada ? formatJakarta(n.athPada) : "?"}) → mcap $${Math.round(token.mcap_usd ?? 0).toLocaleString("en")} (−${(n.drawdownPct ?? 0).toFixed(0)}%), zona ${n.zonaMode === "pasca" ? "pasca-ATH " : ""}${n.zonaBawah.toPrecision(3)}–${n.zonaAtas.toPrecision(3)}, sentuhan ${n.sentuhan}, skor ${n.skor}`;
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: "UJI_M", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct,
    slStrukturalPrice: n.slHarga,
    tps: [{ naikPct: 50, jualPorsi: 0.4 }, { naikPct: 100, jualPorsi: 0.5 }], // 40% modal di +50%, 30% modal di +100%, sisa 30% trailing
    trailingPct: 30,
    expiresAtMs: Date.now() + 3600e3,
    hargaSaatRencana: harga,
    catatan: [`Uji varian M (McLaren entry, zona dasar pra-lari): ${ringkas}. SL zona_bawah −${m.bufferSlPct}% (≈−${slPct}%), TP +50%/40%, +100%/50% sisa, sisa trailing 30% setelah 2 TP; time stop ${m.timeStopJam} jam.`],
  };
  const pos = await bukaPosisiUji(token, plan, KODE_VARIAN_M);
  if (!pos) {
    // bukaPosisiUji melepas kunci pada sebagian penolakan; sisanya (harga tidak segar) dilepas di sini + tunda 2 jam
    kvDel(kunci);
    kvSet(`mclaren_tunda_${token.id}`, String(Date.now() + 2 * 3600e3));
    return false;
  }
  kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: KODE_VARIAN_M, timeStopMenit: Math.round(m.timeStopJam * 60), minNaikPct: 5, trailingSetelahTp: 2 }));
  getDb().prepare("UPDATE mclaren_kandidat SET status = 'masuk', position_id = ? WHERE id = ?").run(pos.id, barisId);
  const hargaMasuk = pos.avg_entry_price ?? harga;
  const gmgnPath = ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[token.chain] ?? token.chain;
  notify(`🏎️ Varian M (paper) $${token.symbol ?? "?"} (${token.chain}) #${pos.id} $${modal} @ ${hargaMasuk.toPrecision(4)} — ${ringkas}. SL ${n.slHarga.toPrecision(4)} (−${slPct}%), TP +50%/40%, +100%/50%, trailing 30%, time stop ${m.timeStopJam} jam.`);
  notifySinyal(
    `🏎️ McLaren M — $${token.symbol ?? "?"} (${token.chain.toUpperCase()})\nCA: ${token.address}\n` +
      `Harga: ${hargaMasuk.toPrecision(4)} | MCAP $${Math.round(token.mcap_usd ?? 0).toLocaleString("en")} | Liq $${Math.round(token.liquidity_usd ?? 0).toLocaleString("en")} | holder ${token.holder_count ?? "?"}/${n.holderPuncak ?? "?"} puncak\n` +
      `ATH $${Math.round(n.athMcap ?? 0).toLocaleString("en")} ${n.athPada ? formatJakarta(n.athPada) : ""} → drawdown −${(n.drawdownPct ?? 0).toFixed(0)}% | umur ${h.umurHari.toFixed(1)} hari\n` +
      `Zona dasar: ${n.zonaBawah.toPrecision(4)} – ${n.zonaAtas.toPrecision(4)} | sentuhan ${n.sentuhan} | jebol ${n.jebol} | skor ${n.skor}\n` +
      `Rencana: SL ${n.slHarga.toPrecision(4)} (zona_bawah −${m.bufferSlPct}%, ≈−${slPct}%); TP +50% jual 40%, +100% jual 50% sisa; sisa trailing 30%; time stop ${m.timeStopJam} jam\n` +
      `https://gmgn.ai/${gmgnPath}/token/${REF_GMGN}_${token.address}\n#${pos.id}`,
  );
  return true;
}

export interface RingkasTickM { diprasaring: number; dinilai: number; lolos: number; masuk: number; teratas: Array<{ symbol: string | null; chain: string; skor: number }> }

/** Job "mclaren": pindai (bila pindai/aktif) → catat kandidat → entry paper bila aktif. */
export async function mclarenTick(opts: { paksa?: boolean } = {}): Promise<RingkasTickM> {
  const cfg = getConfig();
  const m = cfg.mclaren;
  const ringkas: RingkasTickM = { diprasaring: 0, dinilai: 0, lolos: 0, masuk: 0, teratas: [] };
  if (!m.aktif && !m.pindai && !opts.paksa) return ringkas;
  const db = getDb();
  const p = paramDariConfig();
  const now = Date.now();
  const kasar = prasaringTokens(db, { chains: m.chains, umurMinHari: m.umurMinHari, mcapMinUsd: m.mcapMinUsd, liqMinUsd: m.liqMinUsd, maks: m.maksTokenPerTick, kini: now });
  ringkas.diprasaring = kasar.length;
  const lolos: Array<HasilKandidat & { barisId: number }> = [];
  for (const t of kasar) {
    let h: HasilKandidat;
    try { h = nilaiTokenDb(db, t, p, now); } catch (err) { logger.warn({ err: String(err) }, `M: gagal menilai token #${t.id}`); continue; }
    ringkas.dinilai++;
    if (!h.nilai.lolos) continue;
    const barisId = catatKandidat(db, h, now);
    lolos.push({ ...h, barisId });
  }
  lolos.sort((a, b) => b.nilai.skor - a.nilai.skor);
  ringkas.lolos = lolos.length;
  ringkas.teratas = lolos.slice(0, 5).map((h) => ({ symbol: h.token.symbol, chain: h.token.chain, skor: h.nilai.skor }));
  if (lolos.length > 0) logger.info(`M: ${kasar.length} prasaring → ${lolos.length} kandidat: ${ringkas.teratas.map((t) => `$${t.symbol ?? "?"} (${t.chain}) ${t.skor}`).join(", ")}`);
  if (m.aktif && cfg.uji.aktif) {
    for (const h of lolos) {
      if (h.nilai.skor < m.skorMasuk) break;
      if (bukaPosisiM() >= m.maksPosisi) break;
      try { if (await masukVarianM(h, h.barisId)) ringkas.masuk++; } catch (err) { logger.warn({ err: String(err) }, `M: gagal membuka posisi $${h.token.symbol ?? "?"}`); }
    }
  }
  return ringkas;
}
