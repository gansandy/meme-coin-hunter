// RUNNER ENGINE — METRIK TURUNAN (10 Sep 2026, docs/RENCANA-RUNNER-ENGINE.md A2, PDF Mage "Runner Detection").
// Semua fungsi di sini MURNI (tanpa DB, tanpa RPC) supaya dipakai persis sama oleh bot (skor.ts) dan backtest
// (alat/backtest-f4r.ts). Pemuat DB ada di bawah (muatDeretToken) — hanya membaca tabel yang sudah diisi pengumpul.
//
// Inti PDF: yang diukur bukan berapa persen harga turun, tetapi APA YANG TERJADI SELAMA TURUN:
//   • price response   = Δharga / net flow — net sell besar tapi harga turun sedikit = ABSORPSI
//   • downside efficiency = Δharga per $ net sell (dinormalkan ke likuiditas: AMM produk-konstan menjatuhkan
//     harga ≈ 2 × (net sell / likuiditas) → rasio aktual/mekanis < 1 berarti ada yang menyerap)
//   • volume efficiency = Δharga per $ volume (volume besar tanpa kemajuan = churn)
//   • rezim likuiditas = tren likuiditas 15 menit
//   • pembeli baru vs ulang, rotasi holder (holder_snapshots), struktur swing low / higher-low, failed-breakdown reclaim
import { getDb } from "../db/database.js";

export interface BarisMikro {
  ts: number;
  harga: number | null;
  liq: number | null;
  holders: number | null;
  beliUsd: number;
  jualUsd: number;
  nBeli: number;
  nJual: number;
  pembeliUnik: number;
  pembeliBaru: number;
  pembeliUlang: number;
  penjualUnik: number;
  beliMaks: number;
  jualMaks: number;
}
export interface BarisSnap {
  ts: number;
  harga: number | null;
  liq: number | null;
  holders: number | null;
  vol1h: number | null;
  buys1h: number | null;
  sells1h: number | null;
}
export interface BarisHolder { ts: number; address: string; usd: number | null }
export interface DeretToken { mikro: BarisMikro[]; snap: BarisSnap[]; holder: BarisHolder[] }

export interface TitikHarga { ts: number; harga: number; sumber: "mikro" | "snap" }

export interface MetrikJendela {
  menit: number;
  nBaris: number;
  beliUsd: number;
  jualUsd: number;
  netFlow: number; // beli − jual (USD); negatif = net sell
  volume: number;
  hargaAwal: number | null;
  hargaAkhir: number | null;
  dHargaPct: number | null; // (akhir/awal − 1) × 100
  liqRata: number | null;
  netFlowPctLiq: number | null; // net flow sebagai % likuiditas
  volPctLiq: number | null;
  responHarga: number | null; // Δharga% per 1% net flow terhadap likuiditas (price response)
  efisiensiTurun: number | null; // |Δharga%| per 1% NET SELL terhadap likuiditas (downside efficiency); null bila tidak net sell
  rasioAbsorpsi: number | null; // efisiensiTurun / 2 (2 = mekanis AMM). < 1 = diserap, > 1 = jatuh lebih dalam dari mekanis
  efisiensiVolume: number | null; // Δharga% per 1% volume/likuiditas
  pembeliUnik: number;
  pembeliBaru: number;
  pembeliUlang: number;
  penjualUnik: number;
  rasioBaru: number | null; // pembeli baru / pembeli unik
  beliRata: number | null; // USD per pembeli unik
  beliMaks: number;
  jualMaks: number;
}

export interface SwingTitik { ts: number; harga: number; idx: number }
export interface Struktur {
  nTitik: number;
  swingLows: SwingTitik[]; // swing low BERMAKNA (kedalaman ≥ kedalamanPct dari puncak lokal sebelumnya), sudah terkonfirmasi
  swingHighs: SwingTitik[];
  swingLowTerakhir: SwingTitik | null;
  swingLowSebelum: SwingTitik | null;
  higherLow: boolean | null; // swing low terakhir > swing low sebelumnya (null bila < 2 swing low)
  higherLowTerakhir: number | null; // harga higher-low terakhir (untuk TSL struktural)
  diAtasSwingLow: boolean | null;
  breakdown: boolean; // harga kini di bawah swing low terakhir (> 1%) dan belum direbut kembali
  reclaim: boolean; // sempat jebol swing low terakhir lalu direbut kembali (failed breakdown reclaim) ≤ reclaimMenit
  puncak: number | null;
  lembah: number | null;
}

export interface RotasiHolder {
  tsLama: number;
  tsBaru: number;
  nLama: number;
  nBaru: number;
  keluar: number;
  masuk: number;
  rotasiPct: number; // (keluar + masuk) / (nLama + nBaru) × 100
}

export interface MetrikRunner {
  ts: number;
  harga: number | null;
  j5: MetrikJendela;
  j15: MetrikJendela;
  liqKini: number | null;
  liqLalu15: number | null;
  trenLiq15Pct: number | null;
  holdersKini: number | null;
  holdersLalu15: number | null;
  dHolders15: number | null;
  rotasi: RotasiHolder | null;
  struktur: Struktur;
  menitData: number; // jumlah baris mikro dalam 15 menit terakhir
}

export interface OpsiMetrik {
  kedalamanSwingPct: number; // swing low bermakna: turun ≥ ini dari puncak lokal sebelumnya (default 8)
  konfirmasiSwingMenit: number; // titik harus lebih rendah dari k titik sesudahnya (default 2)
  reclaimMenit: number; // failed breakdown reclaim dihitung bila jebol ≤ ini menit lalu (default 15)
  jendelaPendekMenit: number;
  jendelaPanjangMenit: number;
}
export const OPSI_METRIK_DEFAULT: OpsiMetrik = { kedalamanSwingPct: 8, konfirmasiSwingMenit: 2, reclaimMenit: 15, jendelaPendekMenit: 5, jendelaPanjangMenit: 15 };

const angka = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const positif = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** Deret harga gabungan (mikro diutamakan; snapshot hanya mengisi menit yang tidak punya baris mikro), urut waktu, ≤ sampaiTs. */
export function deretHarga(d: DeretToken, sampaiTs = Infinity, sejakTs = -Infinity): TitikHarga[] {
  const perMenit = new Map<number, TitikHarga>();
  for (const s of d.snap) if (positif(s.harga) && s.ts <= sampaiTs && s.ts >= sejakTs) perMenit.set(Math.floor(s.ts / 60_000), { ts: s.ts, harga: s.harga, sumber: "snap" });
  for (const m of d.mikro) if (positif(m.harga) && m.ts <= sampaiTs && m.ts >= sejakTs) perMenit.set(Math.floor(m.ts / 60_000), { ts: m.ts, harga: m.harga, sumber: "mikro" });
  return [...perMenit.values()].sort((a, b) => a.ts - b.ts);
}

function hargaTerdekat(d: DeretToken, ts: number, toleransiMs: number): number | null {
  let best: TitikHarga | null = null;
  for (const t of deretHarga(d, ts + toleransiMs, ts - toleransiMs)) if (!best || Math.abs(t.ts - ts) < Math.abs(best.ts - ts)) best = t;
  return best ? best.harga : null;
}

/** Metrik satu jendela (menit terakhir sebelum tsKini, inklusif). */
export function metrikJendela(d: DeretToken, tsKini: number, menit: number): MetrikJendela {
  const dari = tsKini - menit * 60_000;
  const baris = d.mikro.filter((m) => m.ts > dari && m.ts <= tsKini);
  let beliUsd = 0, jualUsd = 0, pembeliUnik = 0, pembeliBaru = 0, pembeliUlang = 0, penjualUnik = 0, beliMaks = 0, jualMaks = 0;
  const liqs: number[] = [];
  for (const b of baris) {
    beliUsd += angka(b.beliUsd); jualUsd += angka(b.jualUsd);
    pembeliUnik += angka(b.pembeliUnik); pembeliBaru += angka(b.pembeliBaru); pembeliUlang += angka(b.pembeliUlang); penjualUnik += angka(b.penjualUnik);
    beliMaks = Math.max(beliMaks, angka(b.beliMaks)); jualMaks = Math.max(jualMaks, angka(b.jualMaks));
    if (positif(b.liq)) liqs.push(b.liq);
  }
  if (liqs.length === 0) for (const s of d.snap) if (s.ts > dari && s.ts <= tsKini && positif(s.liq)) liqs.push(s.liq);
  const liqRata = liqs.length ? liqs.reduce((a, b) => a + b, 0) / liqs.length : null;
  // Harga awal = harga terdekat pada awal jendela (boleh sedikit sebelum), akhir = harga terakhir ≤ tsKini
  const hargaAkhir = hargaTerdekat(d, tsKini, 2 * 60_000);
  const hargaAwal = hargaTerdekat(d, dari, 3 * 60_000);
  const dHargaPct = positif(hargaAwal) && positif(hargaAkhir) ? (hargaAkhir / hargaAwal - 1) * 100 : null;
  const netFlow = beliUsd - jualUsd;
  const volume = beliUsd + jualUsd;
  const netFlowPctLiq = positif(liqRata) ? (netFlow / liqRata) * 100 : null;
  const volPctLiq = positif(liqRata) ? (volume / liqRata) * 100 : null;
  const responHarga = dHargaPct !== null && netFlowPctLiq !== null && Math.abs(netFlowPctLiq) >= 0.05 ? dHargaPct / netFlowPctLiq : null;
  const netSellPctLiq = netFlowPctLiq !== null && netFlowPctLiq < 0 ? -netFlowPctLiq : null;
  // Downside efficiency: hanya bermakna bila ada net sell yang berarti (≥ 0,2% likuiditas)
  const efisiensiTurun = dHargaPct !== null && netSellPctLiq !== null && netSellPctLiq >= 0.2 ? Math.max(0, -dHargaPct) / netSellPctLiq : null;
  const rasioAbsorpsi = efisiensiTurun !== null ? efisiensiTurun / 2 : null;
  const efisiensiVolume = dHargaPct !== null && volPctLiq !== null && volPctLiq >= 0.5 ? dHargaPct / volPctLiq : null;
  return {
    menit, nBaris: baris.length, beliUsd, jualUsd, netFlow, volume, hargaAwal, hargaAkhir, dHargaPct, liqRata, netFlowPctLiq, volPctLiq,
    responHarga, efisiensiTurun, rasioAbsorpsi, efisiensiVolume, pembeliUnik, pembeliBaru, pembeliUlang, penjualUnik,
    rasioBaru: pembeliUnik > 0 ? pembeliBaru / pembeliUnik : null, beliRata: pembeliUnik > 0 ? beliUsd / pembeliUnik : null, beliMaks, jualMaks,
  };
}

/**
 * Struktur harga dari deret per menit: swing low/high bermakna, higher-low, breakdown & reclaim.
 * Swing low di i: harga[i] ≤ semua harga dalam ±k titik (k = konfirmasiSwingMenit), dan turun ≥ kedalamanPct
 * dari puncak lokal sejak swing low sebelumnya (supaya riak 2–3% di pool tipis tidak dihitung struktur).
 */
export function hitungStruktur(titik: TitikHarga[], o: OpsiMetrik = OPSI_METRIK_DEFAULT): Struktur {
  const n = titik.length;
  const kosong: Struktur = { nTitik: n, swingLows: [], swingHighs: [], swingLowTerakhir: null, swingLowSebelum: null, higherLow: null, higherLowTerakhir: null, diAtasSwingLow: null, breakdown: false, reclaim: false, puncak: null, lembah: null };
  if (n === 0) return kosong;
  const k = Math.max(1, o.konfirmasiSwingMenit);
  const p = titik.map((t) => t.harga);
  const lows: SwingTitik[] = [];
  const highs: SwingTitik[] = [];
  let puncakSejakLow = p[0]!; let idxPuncak = 0;
  for (let i = 0; i < n; i++) {
    if (p[i]! > puncakSejakLow) { puncakSejakLow = p[i]!; idxPuncak = i; }
    if (i < k || i + k >= n) continue; // butuh k titik sesudahnya untuk konfirmasi
    let lokalMin = true;
    for (let j = i - k; j <= i + k; j++) if (j !== i && p[j]! < p[i]!) { lokalMin = false; break; }
    if (!lokalMin) continue;
    // hindari dua swing low bertetangga (dataran): ambil yang pertama
    const terakhir = lows[lows.length - 1];
    if (terakhir && i - terakhir.idx <= k) continue;
    const kedalaman = puncakSejakLow > 0 ? (1 - p[i]! / puncakSejakLow) * 100 : 0;
    if (kedalaman < o.kedalamanSwingPct) continue;
    highs.push({ ts: titik[idxPuncak]!.ts, harga: puncakSejakLow, idx: idxPuncak });
    lows.push({ ts: titik[i]!.ts, harga: p[i]!, idx: i });
    puncakSejakLow = p[i]!; idxPuncak = i;
  }
  const swingLowTerakhir = lows[lows.length - 1] ?? null;
  const swingLowSebelum = lows.length >= 2 ? lows[lows.length - 2]! : null;
  const higherLow = swingLowTerakhir && swingLowSebelum ? swingLowTerakhir.harga > swingLowSebelum.harga : null;
  const hargaKini = p[n - 1]!;
  let breakdown = false, reclaim = false;
  if (swingLowTerakhir) {
    const L = swingLowTerakhir.harga;
    let idxJebol = -1;
    for (let i = swingLowTerakhir.idx + 1; i < n; i++) if (p[i]! < L * 0.99) { idxJebol = i; break; }
    if (idxJebol >= 0) {
      if (hargaKini < L * 0.99) breakdown = true;
      else if (titik[n - 1]!.ts - titik[idxJebol]!.ts <= o.reclaimMenit * 60_000 + 60_000) reclaim = true;
    }
  }
  return {
    nTitik: n, swingLows: lows, swingHighs: highs, swingLowTerakhir, swingLowSebelum, higherLow,
    higherLowTerakhir: higherLow ? swingLowTerakhir!.harga : null,
    diAtasSwingLow: swingLowTerakhir ? hargaKini >= swingLowTerakhir.harga : null,
    breakdown, reclaim, puncak: Math.max(...p), lembah: Math.min(...p),
  };
}

/** Rotasi holder dari dua snapshot pemegang teratas (≥ minJarakMenit terpisah). */
export function hitungRotasiHolder(holder: BarisHolder[], tsKini: number, minJarakMenit = 10, maksJarakMenit = 60): RotasiHolder | null {
  const perTs = new Map<number, Set<string>>();
  for (const h of holder) { if (h.ts > tsKini || h.ts < tsKini - maksJarakMenit * 60_000) continue; const s = perTs.get(h.ts) ?? new Set<string>(); s.add(h.address.toLowerCase()); perTs.set(h.ts, s); }
  const tss = [...perTs.keys()].sort((a, b) => a - b);
  if (tss.length < 2) return null;
  const tsBaru = tss[tss.length - 1]!;
  const tsLama = [...tss].reverse().find((t) => tsBaru - t >= minJarakMenit * 60_000) ?? null;
  if (tsLama === null) return null;
  const A = perTs.get(tsLama)!, B = perTs.get(tsBaru)!;
  let keluar = 0, masuk = 0;
  for (const a of A) if (!B.has(a)) keluar++;
  for (const b of B) if (!A.has(b)) masuk++;
  return { tsLama, tsBaru, nLama: A.size, nBaru: B.size, keluar, masuk, rotasiPct: A.size + B.size > 0 ? ((keluar + masuk) / (A.size + B.size)) * 100 : 0 };
}

function nilaiPada<T extends { ts: number }>(rows: T[], ts: number, ambil: (r: T) => number | null, toleransiMs: number): number | null {
  let best: T | null = null;
  for (const r of rows) { const v = ambil(r); if (!positif(v)) continue; if (Math.abs(r.ts - ts) <= toleransiMs && (!best || Math.abs(r.ts - ts) < Math.abs(best.ts - ts))) best = r; }
  return best ? ambil(best) : null;
}

/** Semua metrik untuk satu momen tsKini. Deret boleh memuat data sebelum masuk (struktur memakainya). */
export function hitungMetrik(d: DeretToken, tsKini: number, o: OpsiMetrik = OPSI_METRIK_DEFAULT): MetrikRunner {
  const j5 = metrikJendela(d, tsKini, o.jendelaPendekMenit);
  const j15 = metrikJendela(d, tsKini, o.jendelaPanjangMenit);
  const mikroSampai = d.mikro.filter((m) => m.ts <= tsKini);
  const snapSampai = d.snap.filter((s) => s.ts <= tsKini);
  const liqKini = nilaiPada(mikroSampai, tsKini, (m) => m.liq, 3 * 60_000) ?? nilaiPada(snapSampai, tsKini, (s) => s.liq, 5 * 60_000);
  const liqLalu15 = nilaiPada(mikroSampai, tsKini - 15 * 60_000, (m) => m.liq, 4 * 60_000) ?? nilaiPada(snapSampai, tsKini - 15 * 60_000, (s) => s.liq, 8 * 60_000);
  const holdersKini = nilaiPada(mikroSampai, tsKini, (m) => m.holders, 3 * 60_000) ?? nilaiPada(snapSampai, tsKini, (s) => s.holders, 5 * 60_000);
  const holdersLalu15 = nilaiPada(mikroSampai, tsKini - 15 * 60_000, (m) => m.holders, 4 * 60_000) ?? nilaiPada(snapSampai, tsKini - 15 * 60_000, (s) => s.holders, 8 * 60_000);
  const titik = deretHarga(d, tsKini);
  const struktur = hitungStruktur(titik, o);
  const harga = titik.length ? titik[titik.length - 1]!.harga : null;
  return {
    ts: tsKini, harga, j5, j15, liqKini, liqLalu15,
    trenLiq15Pct: positif(liqKini) && positif(liqLalu15) ? (liqKini / liqLalu15 - 1) * 100 : null,
    holdersKini, holdersLalu15, dHolders15: positif(holdersKini) && positif(holdersLalu15) ? holdersKini - holdersLalu15 : null,
    rotasi: hitungRotasiHolder(d.holder, tsKini),
    struktur, menitData: j15.nBaris,
  };
}

// ---------------------------------------------------------------------------------------------
// Pemuat DB (bot): baca mikro_token / token_snapshots / holder_snapshots satu token dalam rentang waktu.
// ---------------------------------------------------------------------------------------------
interface MikroRow { ts: number; harga: number | null; liq_usd: number | null; holders: number | null; beli_usd: number | null; jual_usd: number | null; n_beli: number | null; n_jual: number | null; pembeli_unik: number | null; pembeli_baru: number | null; pembeli_ulang: number | null; penjual_unik: number | null; beli_maks_usd: number | null; jual_maks_usd: number | null }
interface SnapRow { ts: number; price_usd: number | null; liquidity_usd: number | null; holder_count: number | null; vol1h_usd: number | null; buys1h: number | null; sells1h: number | null }
interface HolderRow { ts: number; address: string; usd_value: number | null }

export function barisMikroDariRow(r: MikroRow): BarisMikro {
  return { ts: r.ts, harga: r.harga, liq: r.liq_usd, holders: r.holders, beliUsd: angka(r.beli_usd), jualUsd: angka(r.jual_usd), nBeli: angka(r.n_beli), nJual: angka(r.n_jual), pembeliUnik: angka(r.pembeli_unik), pembeliBaru: angka(r.pembeli_baru), pembeliUlang: angka(r.pembeli_ulang), penjualUnik: angka(r.penjual_unik), beliMaks: angka(r.beli_maks_usd), jualMaks: angka(r.jual_maks_usd) };
}
export function barisSnapDariRow(r: SnapRow): BarisSnap {
  return { ts: r.ts, harga: r.price_usd, liq: r.liquidity_usd, holders: r.holder_count, vol1h: r.vol1h_usd, buys1h: r.buys1h, sells1h: r.sells1h };
}

export function muatDeretToken(tokenId: number, dariTs: number, sampaiTs: number): DeretToken {
  const db = getDb();
  const mikro = (db.prepare("SELECT ts, harga, liq_usd, holders, beli_usd, jual_usd, n_beli, n_jual, pembeli_unik, pembeli_baru, pembeli_ulang, penjual_unik, beli_maks_usd, jual_maks_usd FROM mikro_token WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts").all(tokenId, dariTs, sampaiTs) as MikroRow[]).map(barisMikroDariRow);
  const snap = (db.prepare("SELECT ts, price_usd, liquidity_usd, holder_count, vol1h_usd, buys1h, sells1h FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts").all(tokenId, dariTs, sampaiTs) as SnapRow[]).map(barisSnapDariRow);
  const holder = (db.prepare("SELECT ts, address, usd_value FROM holder_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? ORDER BY ts").all(tokenId, dariTs, sampaiTs) as HolderRow[]).map((h) => ({ ts: h.ts, address: h.address, usd: h.usd_value }));
  return { mikro, snap, holder };
}
