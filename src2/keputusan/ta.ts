import type { Candle } from "../collectors/types.js";

// Analisa teknikal ringan dari OHLCV:
// - Support: swing low (pivot fraktal) + volume profile, dikelompokkan lalu diranking
//   dengan (jumlah sentuhan × volume × kebaruan). Floor yang sering dites = lebih kuat.
// - Struktur chart: HH/HL (bullish) vs LH/LL (bearish) dari pivot. "Jangan lawan struktur."

export interface SupportLevel {
  price: number;
  strength: number; // relatif, untuk ranking
  touches: number;
}

export type ChartStructure = "BULLISH" | "BEARISH" | "NETRAL" | "TIDAK_CUKUP_DATA";

export interface TaResult {
  supports: SupportLevel[]; // urut dari paling dekat di bawah harga
  structure: ChartStructure;
  lastPrice: number | null;
  // Untuk rem anti-kejar: berapa % harga sekarang di atas base (low terendah
  // di jendela candle yang dianalisa). Naik jauh dari base = jangan beli market.
  kenaikanDariBasePct: number | null;
  // Pola "tangga": naik terus dengan candle hijau seragam hampir tanpa koreksi —
  // ciri khas satu orang membeli lewat banyak wallet (jebakan). Hindari.
  grafikTangga: boolean;
  // Volume "sisir": batang volume nyaris sama tinggi semua — ciri volume dipompa
  // mesin, bukan minat orang. Pelajaran dari channel gegemage (id 130):
  // "kalo pake volume tuh kaya sisir jadi panjang semua/tingginya hampir sama,
  //  nah ini sus (skip)". Perdagangan manusia selalu berdenyut: ada candle ramai,
  //  ada candle sepi. Keseragaman justru tanda bahaya.
  volumeSisir: boolean;
}

export function analyze(candles: Candle[], currentPrice: number | null): TaResult {
  if (candles.length < 10) {
    return {
      supports: [], structure: "TIDAK_CUKUP_DATA", lastPrice: currentPrice,
      kenaikanDariBasePct: null, grafikTangga: false, volumeSisir: false,
    };
  }
  const price = currentPrice ?? candles[candles.length - 1]!.close;

  const pivots = findPivots(candles, 2);
  const supports = clusterSupports(candles, pivots.lows, price);
  const structure = detectStructure(pivots);

  const baseLow = Math.min(...candles.map((c) => c.low).filter((l) => l > 0));
  const kenaikanDariBasePct =
    Number.isFinite(baseLow) && baseLow > 0 ? ((price - baseLow) / baseLow) * 100 : null;

  return {
    supports, structure, lastPrice: price, kenaikanDariBasePct,
    grafikTangga: detectStair(candles),
    volumeSisir: detectVolumeSisir(candles),
  };
}

// Volume "sisir": tinggi batang volume nyaris seragam sepanjang jendela.
// Diukur dengan koefisien variasi (simpangan baku ÷ rata-rata). Perdagangan
// manusia berdenyut — CV biasanya di atas 0,6. Volume mesin (wash trading /
// bot pemompa) menghasilkan batang yang hampir sama tinggi, CV sangat rendah.
function detectVolumeSisir(candles: Candle[]): boolean {
  const vol = candles.map((c) => c.volume).filter((v) => v > 0);
  if (vol.length < 15) return false; // butuh jendela cukup panjang agar tidak salah vonis
  const rata = vol.reduce((a, b) => a + b, 0) / vol.length;
  if (rata <= 0) return false;
  const varian = vol.reduce((a, v) => a + (v - rata) ** 2, 0) / vol.length;
  const cv = Math.sqrt(varian) / rata;
  // Syarat kedua: hampir tidak ada candle sepi. Token sungguhan punya jeda —
  // kalau candle terkecil pun masih >40% rata-rata, tidak ada yang berhenti beli.
  const terkecil = Math.min(...vol);
  return cv < 0.45 && terkecil > rata * 0.4;
}

// Grafik "tangga": ≥80% candle hijau, naik total >30%, dan koreksi terdalam <5%
// dari puncak berjalan. Pasar sehat SELALU punya koreksi; yang mulus begini
// hampir pasti satu pembeli dengan banyak wallet, menunggu korban untuk exit.
function detectStair(candles: Candle[]): boolean {
  const jendela = candles.slice(-40);
  if (jendela.length < 24) return false;
  const hijau = jendela.filter((c) => c.close >= c.open).length / jendela.length;
  const first = jendela[0]!;
  const last = jendela[jendela.length - 1]!;
  if (first.open <= 0) return false;
  const naikTotal = (last.close - first.open) / first.open;
  let puncak = 0;
  let koreksiTerdalam = 0;
  for (const c of jendela) {
    puncak = Math.max(puncak, c.high);
    if (puncak > 0) koreksiTerdalam = Math.max(koreksiTerdalam, (puncak - c.low) / puncak);
  }
  return hijau >= 0.8 && naikTotal > 0.3 && koreksiTerdalam < 0.05;
}

interface Pivots {
  lows: Array<{ idx: number; price: number }>;
  highs: Array<{ idx: number; price: number }>;
}

function findPivots(candles: Candle[], span: number): Pivots {
  const lows: Array<{ idx: number; price: number }> = [];
  const highs: Array<{ idx: number; price: number }> = [];
  for (let i = span; i < candles.length - span; i++) {
    const c = candles[i]!;
    let isLow = true;
    let isHigh = true;
    for (let j = i - span; j <= i + span; j++) {
      if (j === i) continue;
      const o = candles[j]!;
      if (o.low <= c.low) isLow = false;
      if (o.high >= c.high) isHigh = false;
    }
    if (isLow) lows.push({ idx: i, price: c.low });
    if (isHigh) highs.push({ idx: i, price: c.high });
  }
  return { lows, highs };
}

function clusterSupports(
  candles: Candle[],
  lows: Array<{ idx: number; price: number }>,
  currentPrice: number,
): SupportLevel[] {
  // Volume profile sederhana: 50 bin di rentang harga
  const allLows = candles.map((c) => c.low);
  const allHighs = candles.map((c) => c.high);
  const min = Math.min(...allLows);
  const max = Math.max(...allHighs);
  if (min <= 0 || max <= min) return [];
  const BINS = 50;
  const binSize = (max - min) / BINS;
  const volByBin = new Array<number>(BINS).fill(0);
  for (const c of candles) {
    const mid = (c.high + c.low) / 2;
    const bin = Math.min(BINS - 1, Math.max(0, Math.floor((mid - min) / binSize)));
    volByBin[bin]! += c.volume;
  }
  const maxVol = Math.max(...volByBin, 1);

  // Kelompokkan swing low yang berdekatan (±2%)
  const clusters: Array<{ prices: number[]; idxs: number[] }> = [];
  const sorted = [...lows].sort((a, b) => a.price - b.price);
  for (const lo of sorted) {
    const cl = clusters.find(
      (c) => Math.abs(avg(c.prices) - lo.price) / avg(c.prices) < 0.02,
    );
    if (cl) {
      cl.prices.push(lo.price);
      cl.idxs.push(lo.idx);
    } else {
      clusters.push({ prices: [lo.price], idxs: [lo.idx] });
    }
  }

  const n = candles.length;
  const levels: SupportLevel[] = [];
  for (const cl of clusters) {
    const p = avg(cl.prices);
    if (p >= currentPrice) continue; // hanya support di bawah harga sekarang
    const touches = cl.prices.length;
    const recency = Math.max(...cl.idxs) / n; // 0..1, makin baru makin tinggi
    const bin = Math.min(BINS - 1, Math.max(0, Math.floor((p - min) / binSize)));
    const volFactor = 0.5 + (volByBin[bin]! / maxVol) * 0.5;
    levels.push({ price: p, touches, strength: touches * volFactor * (0.5 + recency * 0.5) });
  }

  // Urut dari yang paling dekat di bawah harga (S1 = teratas)
  return levels.sort((a, b) => b.price - a.price).slice(0, 5);
}

function detectStructure(pivots: Pivots): ChartStructure {
  const lows = pivots.lows.slice(-3);
  const highs = pivots.highs.slice(-3);
  if (lows.length < 2 || highs.length < 2) return "TIDAK_CUKUP_DATA";

  const higherLows = lows.every((l, i) => i === 0 || l.price >= lows[i - 1]!.price * 0.98);
  const higherHighs = highs.every((h, i) => i === 0 || h.price >= highs[i - 1]!.price * 0.98);
  const lowerLows = lows.every((l, i) => i === 0 || l.price <= lows[i - 1]!.price * 1.02);
  const lowerHighs = highs.every((h, i) => i === 0 || h.price <= highs[i - 1]!.price * 1.02);

  if (higherLows && higherHighs) return "BULLISH";
  if (lowerLows && lowerHighs) return "BEARISH";
  return "NETRAL";
}

function avg(nums: number[]): number {
  return nums.reduce((s, n) => s + n, 0) / nums.length;
}
