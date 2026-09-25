// ============================================================================
// SIMULATOR SWING S/R gaya Lord Jewawut (riset 25 Sep 2026). Laptop saja, tanpa jaringan/DB.
//   npx tsx docs/riset/skrip/sr-swing/sim-sr-swing.ts            → data/hasil.json + ringkasan di konsol
//
// Data: data/lilin.json ({ca: {sym, grup, lahir, "4h": [[ts,o,h,l,c,v]], "1h": [...]}}) dan data/daftar.json
// (supply & waktu sebut). Zona dari src2/belajar/zonaSr.ts (bebas look-ahead).
//
// ATURAN (satu set, parameter sedikit):
//   • Modal per token = 1 (unit). Kas awal 1. Semua fill dieksekusi pada lilin 1H, kronologis, "low dulu":
//     limit beli diperiksa sebelum limit jual; token yang dibeli di lilin itu tidak dijual di lilin yang sama.
//   • Tiap tutup lilin 4H: zona dihitung ulang dari lilin 4H ≤ lilin itu. Order untuk 4 jam berikutnya:
//       BELI  : limit di batas ATAS (hi) dari ≤ maksZona support TERKUAT di bawah harga (kekuatan ≥ minKekuatan,
//               hi ≤ harga × 0,97, hi ≥ harga × (1 − maksKedalaman)). Tiap fill = porsi (1/3) modal awal
//               (dibatasi kas). Level yang sudah dipakai tidak dibeli lagi sampai harga (tutup 4H) ≥ level × 1,25.
//       JUAL  : limit di batas BAWAH (lo) resistance terdekat di atas harga yang ≥ rata-rata modal × minUntung.
//               Jual jualFraksi dari "bag dagang". Level yang sudah dipakai tidak dijual lagi sampai tutup 4H ≤
//               level × 0,8.
//       INTI  : intiFraksi dari tiap pembelian masuk "bag inti" — hanya dijual lewat limit TP tinggi
//               (tpInti × rata-rata modal inti), sekali, semuanya.
//   • Tanpa stop loss. Biaya: fee per FILL (bawaan 3 %: beli dapat token × 0,97; jual terima × 0,97).
//   • Akhir data: sisa token dinilai di close terakhir × (1 − fee).
// Kembaran MEKANIS (tanpa S/R): support = tertinggi 7 hari × {0,7; 0,5; 0,35}, resistance = tertinggi 7 hari × 0,95.
// Acuan BELI-TAHAN: beli semua di open lilin 1H pertama sesudah mulai, nilai di akhir.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resistanceDiAtas, supportDiBawah, zonaSr, type LilinSr, type ZonaSr } from "../../../../src2/belajar/zonaSr.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const J4 = 4 * 3600;

export interface Param {
  sayap: number; lebarGabung: number; minKekuatan: number; maksZona: number; maksKedalaman: number;
  porsi: number; jualFraksi: number; minUntung: number; intiFraksi: number; tpInti: number; fee: number;
  sumber: "sr" | "mekanis";
}
export const BAKU: Param = {
  sayap: 2, lebarGabung: 0.08, minKekuatan: 2, maksZona: 3, maksKedalaman: 0.6,
  porsi: 1 / 3, jualFraksi: 0.4, minUntung: 1.25, intiFraksi: 0.3, tpInti: 10, fee: 0.03, sumber: "sr",
};

export interface Fill { t: number; sisi: "B" | "S" | "SI"; harga: number; usd: number; qty: number; alasan: string }
export interface Hasil {
  roi: number; roiRealisasi: number; kasAkhir: number; nilaiBag: number; nBeli: number; nJual: number;
  modalTerpakaiMaks: number; ekuitasMin: number; fills: Fill[]; mulai: number; akhir: number; hargaAkhir: number;
}

type Bar = { t: number; o: number; h: number; l: number; c: number };
const keBar = (r: number[]): Bar => ({ t: r[0]!, o: r[1]!, h: r[2]!, l: r[3]!, c: r[4]! });

function zonaMekanis(l4: LilinSr[], k: number): ZonaSr[] {
  let tinggi = 0;
  for (let i = Math.max(0, k - 41); i <= k; i++) tinggi = Math.max(tinggi, l4[i]!.h);
  const c = l4[k]!.c;
  const buat = (x: number, kek: number): ZonaSr => ({
    lo: x * 0.98, hi: x * 1.02, mid: x, sentuh: kek, nHigh: 0, nLow: 0, pantul: 0, pantulSupport: 0, pantulResistance: 0,
    flip: false, flipTurun: false, kekuatan: kek, idxPertama: k, idxTerakhir: k, peran: x * 1.02 < c ? "support" : x * 0.98 > c ? "resistance" : "dalam",
  });
  return [buat(tinggi * 0.35, 3), buat(tinggi * 0.5, 4), buat(tinggi * 0.7, 5), buat(tinggi * 0.95, 9)];
}

/** cacheZona (opsional): zona hanya bergantung pada lilin 4H, sayap & lebarGabung — boleh dipakai ulang antar-parameter. */
export function simulasi(l4raw: number[][], l1raw: number[][], mulaiDetik: number, p: Param = BAKU, cacheZona?: Map<string, ZonaSr[]>): Hasil | null {
  const l4 = l4raw.map(keBar), l1 = l1raw.map(keBar);
  const eks = l1.filter((b) => b.t >= mulaiDetik);
  if (eks.length < 2 || l4.length < 3) return null;
  let kas = 1, qDagang = 0, qInti = 0, modalDagang = 0, modalInti = 0;
  let modalTerpakaiMaks = 0, ekuitasMin = 1, nBeli = 0, nJual = 0;
  const fills: Fill[] = [];
  const pakaiBeli: number[] = [], pakaiJual: number[] = [];
  let order: { beli: number[]; jual: number | null } = { beli: [], jual: null };
  let k4 = -1; // indeks lilin 4H terakhir yang sudah tutup & sudah diproses

  const perbaruiOrder = (k: number) => {
    const c = l4[k]!.c;
    // lepas level terpakai
    for (let i = pakaiBeli.length - 1; i >= 0; i--) if (c >= pakaiBeli[i]! * 1.25) pakaiBeli.splice(i, 1);
    for (let i = pakaiJual.length - 1; i >= 0; i--) if (c <= pakaiJual[i]! * 0.8) pakaiJual.splice(i, 1);
    const kunci = `${p.sumber}|${p.sayap}|${p.lebarGabung}|${k}`;
    let zs = cacheZona?.get(kunci);
    if (!zs) {
      zs = p.sumber === "sr" ? zonaSr(l4, k, { sayap: p.sayap, lebarGabung: p.lebarGabung }) : zonaMekanis(l4, k);
      cacheZona?.set(kunci, zs);
    }
    const sup = supportDiBawah(zs, c * 0.97, p.minKekuatan)
      .filter((z) => z.hi >= c * (1 - p.maksKedalaman))
      .filter((z) => !pakaiBeli.some((x) => x >= z.lo * 0.97 && x <= z.hi * 1.03))
      .slice(0, p.maksZona);
    const avg = (qDagang + qInti) > 0 ? (modalDagang + modalInti) / (qDagang + qInti) : 0;
    const res = resistanceDiAtas(zs, c, p.minKekuatan)
      .filter((z) => avg > 0 && z.lo >= avg * p.minUntung)
      .filter((z) => !pakaiJual.some((x) => x >= z.lo * 0.97 && x <= z.hi * 1.03));
    order = { beli: sup.map((z) => z.hi).sort((a, b) => b - a), jual: res[0]?.lo ?? null };
  };

  for (const b of eks) {
    // proses semua lilin 4H yang sudah tutup sebelum lilin 1H ini dibuka
    while (k4 + 1 < l4.length && l4[k4 + 1]!.t + J4 <= b.t) { k4++; if (l4[k4]!.t + J4 > mulaiDetik - J4) perbaruiOrder(k4); }
    if (k4 < 0) continue;
    // --- BELI (low dulu) ---
    let qBaruIni = 0;
    for (const lvl of [...order.beli]) {
      if (b.l > lvl) continue;
      const usd = Math.min(p.porsi, kas);
      if (usd < p.porsi * 0.25) break;
      const harga = Math.min(b.o, lvl);
      const q = (usd * (1 - p.fee)) / harga;
      kas -= usd; nBeli++;
      qDagang += q * (1 - p.intiFraksi); modalDagang += usd * (1 - p.intiFraksi);
      qInti += q * p.intiFraksi; modalInti += usd * p.intiFraksi;
      qBaruIni += q;
      pakaiBeli.push(lvl);
      order.beli = order.beli.filter((x) => x !== lvl);
      fills.push({ t: b.t, sisi: "B", harga, usd, qty: q, alasan: p.sumber === "sr" ? "support" : "mek" });
    }
    // --- JUAL dagang di resistance ---
    const qBoleh = Math.max(0, qDagang - qBaruIni * (1 - p.intiFraksi));
    if (order.jual !== null && b.h >= order.jual && qBoleh > 0) {
      const harga = Math.max(b.o, order.jual);
      const q = qDagang * p.jualFraksi <= qBoleh ? qDagang * p.jualFraksi : qBoleh;
      const frak = q / qDagang;
      modalDagang *= 1 - frak; qDagang -= q;
      const usd = q * harga * (1 - p.fee);
      kas += usd; nJual++;
      pakaiJual.push(order.jual);
      fills.push({ t: b.t, sisi: "S", harga, usd, qty: q, alasan: "resistance" });
      order.jual = null;
    }
    // --- TP inti ---
    if (qInti > 0 && modalInti > 0) {
      const lvl = (modalInti / qInti) * p.tpInti;
      if (b.h >= lvl && qBaruIni === 0) {
        const harga = Math.max(b.o, lvl);
        const usd = qInti * harga * (1 - p.fee);
        kas += usd; nJual++;
        fills.push({ t: b.t, sisi: "SI", harga, usd, qty: qInti, alasan: `tp inti ${p.tpInti}x` });
        qInti = 0; modalInti = 0;
      }
    }
    const modalTerbuka = modalDagang + modalInti;
    modalTerpakaiMaks = Math.max(modalTerpakaiMaks, 1 - kas);
    const ekuitas = kas + (qDagang + qInti) * b.c * (1 - p.fee);
    ekuitasMin = Math.min(ekuitasMin, ekuitas);
    void modalTerbuka;
  }
  const akhirBar = eks[eks.length - 1]!;
  const nilaiBag = (qDagang + qInti) * akhirBar.c * (1 - p.fee);
  return {
    roi: kas + nilaiBag - 1, roiRealisasi: kas - 1, kasAkhir: kas, nilaiBag, nBeli, nJual,
    modalTerpakaiMaks, ekuitasMin, fills, mulai: eks[0]!.t, akhir: akhirBar.t, hargaAkhir: akhirBar.c,
  };
}

export function beliTahan(l1raw: number[][], mulaiDetik: number, fee = 0.03): number | null {
  const eks = l1raw.filter((r) => r[0]! >= mulaiDetik);
  if (eks.length < 2) return null;
  return (eks[eks.length - 1]![4]! / eks[0]![1]!) * (1 - fee) * (1 - fee) - 1;
}

// ---------------------------------------------------------------------------
// Jalankan semua (bila dipanggil langsung)
// ---------------------------------------------------------------------------
export interface TokenData { sym: string; grup: string; lahir: number; "4h": number[][]; "1h": number[][] }
export interface InfoToken { sym: string; ca: string; supply: number | null; sebut: number | null }

export function muatData() {
  const lilin = JSON.parse(fs.readFileSync(path.join(DIR, "data", "lilin.json"), "utf8")) as Record<string, TokenData>;
  const daftar = JSON.parse(fs.readFileSync(path.join(DIR, "data", "daftar.json"), "utf8")) as { jew: InfoToken[]; kontrol: InfoToken[] };
  const info = new Map<string, InfoToken>();
  for (const x of [...daftar.jew, ...daftar.kontrol]) info.set(x.ca, x);
  return { lilin, info };
}

/** Waktu mulai per mode (detik). null = tidak berlaku. */
export type Mode = "lahir" | "mc2m" | "u3d" | "sebut";
/** mc2m: sesudah lilin 4H pertama yang TUTUP dengan MC ≥ $2M. u3d: sama, tetapi lilin itu harus berumur ≥ 3 hari
 *  sejak lilin pertama (token "dewasa", padanan saat Jewawut biasanya menyebut token). sebut: tweet/tangga pertama. */
export function waktuMulai(mode: Mode, d: TokenData, inf: InfoToken | undefined): number | null {
  const l4 = d["4h"];
  if (!l4.length) return null;
  if (mode === "lahir") return l4[0]![0]!;
  if (mode === "sebut") return inf?.sebut ? Math.round(inf.sebut / 1000) : null;
  if (!inf?.supply) return null;
  const umurMin = mode === "u3d" ? 3 * 86400 : 0;
  const i = l4.findIndex((r) => r[4]! * inf.supply! >= 2e6 && r[0]! + J4 - l4[0]![0]! >= umurMin);
  return i < 0 ? null : l4[i]![0]! + J4;
}

function utama() {
  const { lilin, info } = muatData();
  const baris: Array<Record<string, unknown>> = [];
  for (const [ca, d] of Object.entries(lilin)) {
    const inf = info.get(ca);
    const supply = inf?.supply ?? null;
    const mcMaks = supply ? Math.max(...d["4h"].map((r) => r[2]!)) * supply : null;
    const hari = d["4h"].length / 6;
    for (const mode of ["lahir", "mc2m", "u3d", "sebut"] as const) {
      if (mode === "sebut" && d.grup !== "jew") continue;
      const t0 = waktuMulai(mode, d, inf);
      if (t0 === null) continue;
      const sr = simulasi(d["4h"], d["1h"], t0, BAKU);
      const sr15 = simulasi(d["4h"], d["1h"], t0, { ...BAKU, fee: 0.015 });
      const mek = simulasi(d["4h"], d["1h"], t0, { ...BAKU, sumber: "mekanis" });
      const bh = beliTahan(d["1h"], t0);
      if (!sr) continue;
      baris.push({ ca, sym: d.sym, grup: d.grup, mode, mcMaks, hari, t0, roi: sr.roi, roi15: sr15?.roi, roiReal: sr.roiRealisasi,
        nilaiBag: sr.nilaiBag, nBeli: sr.nBeli, nJual: sr.nJual, modalMaks: sr.modalTerpakaiMaks, ekuitasMin: sr.ekuitasMin,
        mek: mek?.roi, bh, fills: sr.fills });
    }
  }
  fs.writeFileSync(path.join(DIR, "data", "hasil.json"), JSON.stringify(baris, null, 1));
  const f = (x: unknown) => (typeof x === "number" ? (x * 100).toFixed(0).padStart(6) + "%" : "     -");
  for (const r of baris) console.log(r.grup, String(r.mode).padEnd(5), String(r.sym).padEnd(10), f(r.roi), f(r.roi15), f(r.mek), f(r.bh), `B${r.nBeli} S${r.nJual}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) utama();
