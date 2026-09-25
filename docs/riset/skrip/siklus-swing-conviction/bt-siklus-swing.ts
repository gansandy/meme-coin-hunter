// ============================================================================
// SIKLUS SWING GAYA JEWAWUT pada KARTU CONVICTION SOLANA (riset 25 Sep 2026). Laptop saja, tanpa jaringan/DB.
//   npx tsx docs/riset/skrip/siklus-swing-conviction/bt-siklus-swing.ts   → data/hasil.json + data/ringkasan.md + konsol
//
// Koreksi pemilik: keluar RES lama (support-zona-bt) menjual 25 % di resistance lalu tidak pernah beli lagi. Jewawut:
// beli di support → jual di resistance → beli LAGI di support dengan uang hasil jual → jual lagi, berulang, bag inti ditahan.
// Simulator yang meniru siklus itu = sr-swing/sim-sr-swing.ts (parameter BAKU tidak diubah).
//
// Varian (lihat PRA-REGISTRASI di HASIL.md, ditulis sebelum skrip ini dijalankan):
//   S1   = simulasi() dari sim-sr-swing.ts DIIMPOR apa adanya (BAKU), mulai = waktu kartu, horizon 14 hari.
//   S2   = salinan simulator (simSiklus, dicek identik dengan S1 bila tangga mati) + TANGGA AWAL 10/20/70 (2 zona 30/70,
//          1 zona 100) pada set order beli pertama yang tidak kosong; level dibekukan; fase tangga berakhir pada jual
//          pertama / semua level terisi / 7 hari → sesudahnya aturan sim (1/3 modal awal per fill, dibatasi kas).
//   MEK1/MEK2 = kembaran mekanis S1/S2 (sumber "mekanis" di sim).
//   E3/RES = zona_e3 / zona_res dari support-zona-bt/data/hasil.json. BH = beli-tahan di harga kartu (fee 3 % + 3 %).
//   Tambahan: S2-TBU (tanpa beli ulang sesudah jual pertama), S1/S2 fee jual 1 %.
// Data & definisi kartu (harga kartu, 194 kartu, holdout, matang, token mati) = support-zona-bt/bt-support-zona.ts.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resistanceDiAtas, supportDiBawah, zonaSr, type LilinSr, type ZonaSr } from "../../../../src2/belajar/zonaSr.js";
import { BAKU, simulasi, type Fill, type Hasil, type Param } from "../sr-swing/sim-sr-swing.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SZ = path.join(DIR, "..", "support-zona-bt", "data");
const OUT = path.join(DIR, "data");
const J = 3600, J4 = 4 * J, HARI = 86400;
const HORIZON = 14 * HARI;
const HOLDOUT_MS = Date.UTC(2026, 8, 19, 17, 0, 0); // 20 Sep 2026 00:00 WIB
const ACUAN_MS = Number(process.env.ACUAN_MS ?? 0) || 1790344500000; // 25 Sep 2026 20:55 WIB (sama dengan skrip lama)

type Bar = { t: number; o: number; h: number; l: number; c: number };
const keBar = (r: number[]): Bar => ({ t: r[0]!, o: r[1]!, h: r[2]!, l: r[3]!, c: r[4]! });

// ---------------------------------------------------------------------------
// SALINAN simulator sim-sr-swing.ts + opsi tangga awal / tanpa beli ulang / fee jual terpisah.
// Dengan OPSI_S1 hasilnya harus IDENTIK dengan simulasi() asli (dicek di utama()).
// ---------------------------------------------------------------------------
interface Opsi { tangga: boolean; tanggaHari: number; tanpaBeliUlang: boolean; feeJual: number | null }
const OPSI_S1: Opsi = { tangga: false, tanggaHari: 7, tanpaBeliUlang: false, feeJual: null };
const OPSI_S2: Opsi = { tangga: true, tanggaHari: 7, tanpaBeliUlang: false, feeJual: null };
interface InfoTangga { tPasang: number; level: number[]; porsi: number[]; terisi: boolean[]; akhir: string | null; tAkhir: number | null }
interface Diag { tOrderPertama: number | null; orderSaatMulai: boolean; tangga: InfoTangga | null }
type HasilS = Hasil & { diag: Diag };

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

function simSiklus(l4raw: number[][], l1raw: number[][], mulaiDetik: number, p: Param, o: Opsi, cacheZona?: Map<string, ZonaSr[]>): HasilS | null {
  const l4 = l4raw.map(keBar), l1 = l1raw.map(keBar);
  const eks = l1.filter((b) => b.t >= mulaiDetik);
  if (eks.length < 2 || l4.length < 3) return null;
  const feeJ = o.feeJual ?? p.fee;
  let kas = 1, qDagang = 0, qInti = 0, modalDagang = 0, modalInti = 0;
  let modalTerpakaiMaks = 0, ekuitasMin = 1, nBeli = 0, nJual = 0;
  const fills: Fill[] = [];
  const pakaiBeli: number[] = [], pakaiJual: number[] = [];
  let order: { beli: number[]; jual: number | null } = { beli: [], jual: null };
  let k4 = -1;
  type Fase = "bebas" | "belum" | "tangga" | "habis";
  type Tg = { level: number[]; porsi: number[]; aktif: boolean[]; tPasang: number };
  let fase = (o.tangga ? "belum" : "bebas") as Fase;
  let tg = null as Tg | null;
  const diag: Diag = { tOrderPertama: null, orderSaatMulai: false, tangga: null };
  let sudahJual = false;

  const zonaDi = (k: number): ZonaSr[] => {
    const kunci = `${p.sumber}|${p.sayap}|${p.lebarGabung}|${k}`;
    let zs = cacheZona?.get(kunci);
    if (!zs) {
      zs = p.sumber === "sr" ? zonaSr(l4, k, { sayap: p.sayap, lebarGabung: p.lebarGabung }) : zonaMekanis(l4, k);
      cacheZona?.set(kunci, zs);
    }
    return zs;
  };
  const hitungBeli = (k: number): number[] => {
    const c = l4[k]!.c;
    const sup = supportDiBawah(zonaDi(k), c * 0.97, p.minKekuatan)
      .filter((z) => z.hi >= c * (1 - p.maksKedalaman))
      .filter((z) => !pakaiBeli.some((x) => x >= z.lo * 0.97 && x <= z.hi * 1.03))
      .slice(0, p.maksZona);
    return sup.map((z) => z.hi).sort((a, b) => b - a);
  };
  const perbaruiOrder = (k: number) => {
    const c = l4[k]!.c;
    for (let i = pakaiBeli.length - 1; i >= 0; i--) if (c >= pakaiBeli[i]! * 1.25) pakaiBeli.splice(i, 1);
    for (let i = pakaiJual.length - 1; i >= 0; i--) if (c <= pakaiJual[i]! * 0.8) pakaiJual.splice(i, 1);
    const zs = zonaDi(k);
    const beli = hitungBeli(k);
    const avg = (qDagang + qInti) > 0 ? (modalDagang + modalInti) / (qDagang + qInti) : 0;
    const res = resistanceDiAtas(zs, c, p.minKekuatan)
      .filter((z) => avg > 0 && z.lo >= avg * p.minUntung)
      .filter((z) => !pakaiJual.some((x) => x >= z.lo * 0.97 && x <= z.hi * 1.03));
    order = { beli, jual: res[0]?.lo ?? null };
    if (order.beli.length && diag.tOrderPertama === null) diag.tOrderPertama = l4[k]!.t + J4;
    if (fase === "belum" && order.beli.length) {
      const n = order.beli.length;
      const porsi = n >= 3 ? [0.1, 0.2, 0.7] : n === 2 ? [0.3, 0.7] : [1];
      tg = { level: [...order.beli], porsi, aktif: order.beli.map(() => true), tPasang: l4[k]!.t + J4 };
      diag.tangga = { tPasang: tg.tPasang, level: [...tg.level], porsi, terisi: tg.level.map(() => false), akhir: null, tAkhir: null };
      fase = "tangga";
    }
  };
  const akhiriTangga = (alasan: string, t: number) => {
    if (fase !== "tangga") return;
    fase = o.tanpaBeliUlang && sudahJual ? "habis" : "bebas";
    if (diag.tangga) { diag.tangga.akhir = alasan; diag.tangga.tAkhir = t; }
    if (fase === "bebas" && k4 >= 0) order.beli = hitungBeli(k4);
  };

  let pertama = true;
  for (const b of eks) {
    while (k4 + 1 < l4.length && l4[k4 + 1]!.t + J4 <= b.t) { k4++; if (l4[k4]!.t + J4 > mulaiDetik - J4) perbaruiOrder(k4); }
    if (pertama) { diag.orderSaatMulai = order.beli.length > 0 || fase === "tangga"; pertama = false; }
    if (k4 < 0) continue;
    if (fase === "tangga" && tg && b.t >= tg.tPasang + o.tanggaHari * HARI) akhiriTangga("7 hari", b.t);
    // --- BELI (low dulu) ---
    let qBaruIni = 0;
    if (fase === "tangga" && tg) {
      for (let i = 0; i < tg.level.length; i++) {
        if (!tg.aktif[i]) continue;
        const lvl = tg.level[i]!;
        if (b.l > lvl) continue;
        const usd = Math.min(tg.porsi[i]!, kas);
        if (usd <= 1e-12) break;
        const harga = Math.min(b.o, lvl);
        const q = (usd * (1 - p.fee)) / harga;
        kas -= usd; nBeli++;
        qDagang += q * (1 - p.intiFraksi); modalDagang += usd * (1 - p.intiFraksi);
        qInti += q * p.intiFraksi; modalInti += usd * p.intiFraksi;
        qBaruIni += q;
        pakaiBeli.push(lvl);
        tg.aktif[i] = false;
        if (diag.tangga) diag.tangga.terisi[i] = true;
        fills.push({ t: b.t, sisi: "B", harga, usd, qty: q, alasan: `tangga ${Math.round(tg.porsi[i]! * 100)}%` });
      }
    } else if (fase === "bebas") {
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
    }
    // --- JUAL dagang di resistance ---
    const qBoleh = Math.max(0, qDagang - qBaruIni * (1 - p.intiFraksi));
    if (order.jual !== null && b.h >= order.jual && qBoleh > 0) {
      const harga = Math.max(b.o, order.jual);
      const q = qDagang * p.jualFraksi <= qBoleh ? qDagang * p.jualFraksi : qBoleh;
      const frak = q / qDagang;
      modalDagang *= 1 - frak; qDagang -= q;
      const usd = q * harga * (1 - feeJ);
      kas += usd; nJual++;
      pakaiJual.push(order.jual);
      fills.push({ t: b.t, sisi: "S", harga, usd, qty: q, alasan: "resistance" });
      order.jual = null;
      sudahJual = true;
    }
    // --- TP inti ---
    if (qInti > 0 && modalInti > 0) {
      const lvl = (modalInti / qInti) * p.tpInti;
      if (b.h >= lvl && qBaruIni === 0) {
        const harga = Math.max(b.o, lvl);
        const usd = qInti * harga * (1 - feeJ);
        kas += usd; nJual++;
        fills.push({ t: b.t, sisi: "SI", harga, usd, qty: qInti, alasan: `tp inti ${p.tpInti}x` });
        qInti = 0; modalInti = 0;
        sudahJual = true;
      }
    }
    // --- transisi fase (berlaku mulai lilin berikutnya) ---
    if (fase === "tangga" && sudahJual) akhiriTangga("jual pertama", b.t);
    else if (fase === "tangga" && tg && tg.aktif.every((x) => !x)) akhiriTangga("semua terisi", b.t);
    if (fase === "bebas" && o.tanpaBeliUlang && sudahJual) fase = "habis";
    modalTerpakaiMaks = Math.max(modalTerpakaiMaks, 1 - kas);
    const ekuitas = kas + (qDagang + qInti) * b.c * (1 - feeJ);
    ekuitasMin = Math.min(ekuitasMin, ekuitas);
  }
  const akhirBar = eks[eks.length - 1]!;
  const nilaiBag = (qDagang + qInti) * akhirBar.c * (1 - feeJ);
  return {
    roi: kas + nilaiBag - 1, roiRealisasi: kas - 1, kasAkhir: kas, nilaiBag, nBeli, nJual,
    modalTerpakaiMaks, ekuitasMin, fills, mulai: eks[0]!.t, akhir: akhirBar.t, hargaAkhir: akhirBar.c, diag,
  };
}

// ---------------------------------------------------------------------------
interface Kartu { ca: string; pada: number; jenis: string[]; handle: string; symbol: string | null; mcKartu: number | null; nKartu: number;
  snapSesudah: { ts: number; price_usd: number; mcap_usd?: number } | null; snapSebelum: { ts: number; price_usd: number; mcap_usd?: number } | null }

/** Nilai akhir + aturan token mati (sama dengan support-zona-bt): lilin terakhir > 24 j sebelum akhir & harga < 5 % rata-rata beli → bag 0. */
function nilaiAkhir(h: Hasil, akhirH: number) {
  const beli = h.fills.filter((f) => f.sisi === "B");
  let mati = false;
  if (beli.length && h.nilaiBag > 0) {
    const usd = beli.reduce((a, f) => a + f.usd, 0), q = beli.reduce((a, f) => a + f.usd / f.harga, 0);
    const avg = usd / q;
    const batas = Math.min(akhirH, Math.round(ACUAN_MS / 1000));
    mati = batas - (h.akhir + J) > 24 * J && h.hargaAkhir < 0.05 * avg;
  }
  return { roi: mati ? h.kasAkhir - 1 : h.roi, mati };
}
function siklus(fills: Fill[]) {
  let n = 0, prev = "", beliUlang = 0, sudahJual = false;
  for (const f of fills) {
    const s = f.sisi === "B" ? "B" : "S";
    if (s === "S" && prev === "B") n++;
    if (s === "B" && sudahJual) beliUlang++;
    if (s === "S") sudahJual = true;
    prev = s;
  }
  return { siklus: n, beliUlang };
}
interface Rek { roi: number; masuk: boolean; nBeli: number; nJual: number; siklus: number; beliUlang: number; ekuitasMin: number; modalMaks: number;
  tBeli1: number | null; mati: boolean; diag?: Diag; fills?: Fill[]; kas: number; bag: number }
function rekam(h: HasilS | Hasil | null, akhirH: number, simpanFill = false): Rek {
  if (!h) return { roi: 0, masuk: false, nBeli: 0, nJual: 0, siklus: 0, beliUlang: 0, ekuitasMin: 1, modalMaks: 0, tBeli1: null, mati: false, kas: 1, bag: 0 };
  const na = nilaiAkhir(h, akhirH);
  const s = siklus(h.fills);
  const b1 = h.fills.find((f) => f.sisi === "B");
  return { roi: na.roi, masuk: h.nBeli > 0, nBeli: h.nBeli, nJual: h.nJual, siklus: s.siklus, beliUlang: s.beliUlang, ekuitasMin: h.ekuitasMin,
    modalMaks: h.modalTerpakaiMaks, tBeli1: b1 ? b1.t : null, mati: na.mati, diag: (h as HasilS).diag, fills: simpanFill ? h.fills : undefined,
    kas: h.kasAkhir, bag: na.mati ? 0 : h.nilaiBag };
}

// statistik (sama dengan bt-support-zona.ts)
function ringkas(arr: number[]) {
  const n = arr.length;
  if (!n) return { n: 0, mean: NaN, median: NaN, win: NaN, tanpa2: NaN };
  const s = [...arr].sort((a, b) => a - b);
  const mean = arr.reduce((a, b) => a + b, 0) / n;
  const median = n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
  const win = arr.filter((v) => v > 0).length / n;
  const s2 = s.slice(0, Math.max(0, n - 2));
  const tanpa2 = s2.length ? s2.reduce((a, b) => a + b, 0) / s2.length : NaN;
  return { n, mean, median, win, tanpa2 };
}
function bootCi(arr: number[], iter = 5000, seed = 7): [number, number] {
  if (arr.length < 3) return [NaN, NaN];
  let s = seed;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const m: number[] = [];
  for (let it = 0; it < iter; it++) { let t = 0; for (let i = 0; i < arr.length; i++) t += arr[Math.floor(rnd() * arr.length)]!; m.push(t / arr.length); }
  m.sort((a, b) => a - b);
  return [m[Math.floor(iter * 0.05)]!, m[Math.floor(iter * 0.95)]!];
}
const medianOf = (a: number[]) => ringkas(a).median;
const pct = (v: number) => (Number.isFinite(v) ? (v >= 0 ? "+" : "") + (v * 100).toFixed(1) + " %" : "–");
const tglWib = (ms: number) => new Date(ms + 7 * 3600000).toISOString().slice(0, 16).replace("T", " ");
const fmtMc = (x: number) => (x >= 1e6 ? (x / 1e6).toFixed(2) + "M" : x >= 1e3 ? (x / 1e3).toFixed(0) + "k" : x.toFixed(0));

function utama() {
  const kartuJs = JSON.parse(fs.readFileSync(path.join(SZ, "kartu.json"), "utf8")) as { token: Kartu[] };
  const lilinJs = JSON.parse(fs.readFileSync(path.join(SZ, "lilin.json"), "utf8")) as Record<string, { h4?: number[][]; h1?: number[][] }>;
  const lama = JSON.parse(fs.readFileSync(path.join(SZ, "hasil.json"), "utf8")) as Array<Record<string, unknown>>;
  const lamaMap = new Map(lama.map((r) => [r.ca as string, r]));

  const baris: Array<Record<string, any>> = [];
  let cekTotal = 0, cekBeda = 0;
  const cekContoh: string[] = [];
  for (const k of kartuJs.token) {
    const L = lilinJs[k.ca];
    if (!L || !L.h1?.length || !L.h4?.length) continue;
    const h4raw = L.h4.filter((r) => r[4]! > 0), h1raw = L.h1.filter((r) => r[4]! > 0);
    const l1 = h1raw.map(keBar);
    const t0 = Math.round(k.pada / 1000);
    const lilinPertama = l1.find((b) => b.t >= t0);
    if (!lilinPertama) continue;
    // harga kartu: persis bt-support-zona.ts
    let harga: number, snap: { price_usd: number; mcap_usd?: number } | null = null;
    if (k.snapSesudah && k.snapSesudah.ts - k.pada <= 10 * 60000) { harga = k.snapSesudah.price_usd; snap = k.snapSesudah; }
    else if (k.snapSebelum) { harga = k.snapSebelum.price_usd; snap = k.snapSebelum; }
    else { harga = lilinPertama.o; }
    const lilinKartu = l1.find((b) => b.t <= t0 && b.t + J > t0);
    const cocok = lilinKartu ? harga >= lilinKartu.l / 1.25 && harga <= lilinKartu.h * 1.25 : harga / lilinPertama.o > 0.5 && harga / lilinPertama.o < 2;
    if (!cocok) continue;
    const supply = snap?.mcap_usd && snap.price_usd ? snap.mcap_usd / snap.price_usd : k.mcKartu ? k.mcKartu / harga : null;
    const akhirH = t0 + HORIZON;
    const h1h = h1raw.filter((r) => r[0]! + J <= akhirH); // horizon 14 hari (lilin yang tutup ≤ kartu + 14 h)
    const cache = new Map<string, ZonaSr[]>();
    const MEK: Param = { ...BAKU, sumber: "mekanis" };

    // S1 = sim asli; cek salinan identik (sr & mekanis, fee 3 % dan 1,5 %)
    const s1asli = simulasi(h4raw, h1h, t0, BAKU, cache);
    for (const [pp, asli] of [[BAKU, s1asli], [MEK, simulasi(h4raw, h1h, t0, MEK, cache)], [{ ...BAKU, fee: 0.015 }, simulasi(h4raw, h1h, t0, { ...BAKU, fee: 0.015 }, cache)]] as Array<[Param, Hasil | null]>) {
      const salin = simSiklus(h4raw, h1h, t0, pp, OPSI_S1, cache);
      cekTotal++;
      const a = asli ? JSON.stringify({ r: asli.roi, f: asli.fills, e: asli.ekuitasMin, m: asli.modalTerpakaiMaks }) : "null";
      const b = salin ? JSON.stringify({ r: salin.roi, f: salin.fills, e: salin.ekuitasMin, m: salin.modalTerpakaiMaks }) : "null";
      if (a !== b) { cekBeda++; if (cekContoh.length < 5) cekContoh.push(`${k.symbol} ${pp.sumber} fee ${pp.fee}`); }
    }
    const s1d = simSiklus(h4raw, h1h, t0, BAKU, OPSI_S1, cache); // diagnosa S1 (identik dgn asli)
    const s2 = simSiklus(h4raw, h1h, t0, BAKU, OPSI_S2, cache);
    const mek1 = simSiklus(h4raw, h1h, t0, MEK, OPSI_S1, cache);
    const mek2 = simSiklus(h4raw, h1h, t0, MEK, OPSI_S2, cache);
    const s2tbu = simSiklus(h4raw, h1h, t0, BAKU, { ...OPSI_S2, tanpaBeliUlang: true }, cache);
    const s1f1 = simSiklus(h4raw, h1h, t0, BAKU, { ...OPSI_S1, feeJual: 0.01 }, cache);
    const s2f1 = simSiklus(h4raw, h1h, t0, BAKU, { ...OPSI_S2, feeJual: 0.01 }, cache);

    // BH: beli di harga kartu, nilai di close 1H terakhir dalam horizon, fee 3 % + 3 %, aturan token mati
    const eksBh = l1.filter((b) => b.t >= t0 && b.t + J <= akhirH);
    const akhirBh = eksBh[eksBh.length - 1];
    let bh = 0;
    if (akhirBh) {
      const batas = Math.min(akhirH, Math.round(ACUAN_MS / 1000));
      const mati = batas - (akhirBh.t + J) > 24 * J && akhirBh.c < 0.05 * harga;
      bh = mati ? -1 : (akhirBh.c / harga) * 0.97 * 0.97 - 1;
    }
    const lm = lamaMap.get(k.ca);
    const r1 = rekam(s1asli, akhirH, true);
    const r1d = rekam(s1d, akhirH);
    r1.diag = r1d.diag;
    baris.push({
      ca: k.ca, sym: k.symbol ?? k.ca.slice(0, 6), pada: k.pada, holdout: k.pada >= HOLDOUT_MS, matang: k.pada + HORIZON * 1000 <= ACUAN_MS,
      umurHari: (Math.min(ACUAN_MS, k.pada + HORIZON * 1000) - k.pada) / 86400000, harga, supply, mcKartu: supply ? harga * supply : k.mcKartu,
      nZonaBt: lm ? (lm.nZona as number) : null, adaLama: !!lm,
      S1: r1, S2: rekam(s2, akhirH, true), MEK1: rekam(mek1, akhirH), MEK2: rekam(mek2, akhirH), S2TBU: rekam(s2tbu, akhirH),
      S1f1: rekam(s1f1, akhirH), S2f1: rekam(s2f1, akhirH),
      E3: lm ? (lm.zona_e3 as number) : NaN, RES: lm ? (lm.zona_res as number) : NaN,
      E3modal: lm ? (lm.zona_e3_modal as number) : NaN, RESmodal: lm ? (lm.zona_res_modal as number) : NaN,
      persenE3: lm ? (lm.persen_e3 as number) : NaN, penuhE3: lm ? (lm.penuh_e3 as number) : NaN, penuhRes: lm ? (lm.penuh_res as number) : NaN,
      BH: bh,
    });
  }

  // ------------------------------------------------------------------ laporan
  const out: string[] = [];
  const log = (s = "") => { out.push(s); console.log(s); };
  const kartuSama = baris.length === lama.length && baris.every((r) => r.adaLama);
  log(`acuan ${tglWib(ACUAN_MS)} WIB | kartu dinilai ${baris.length} (skrip lama ${lama.length}, set kartu sama: ${kartuSama})`);
  log(`cek salinan simulator vs sim-sr-swing.ts asli (roi, fills, ekuitasMin, modalMaks; sr/mekanis/fee 1,5 %): ${cekTotal - cekBeda}/${cekTotal} identik${cekContoh.length ? " — beda: " + cekContoh.join(", ") : ""}`);

  type V = { kode: string; nama: string; nilai: (r: any) => number; rek?: (r: any) => Rek; modal?: (r: any) => number };
  const VAR: V[] = [
    { kode: "S1", nama: "S1 sim-sr-swing persis (1/3 modal)", nilai: (r) => r.S1.roi, rek: (r) => r.S1 },
    { kode: "S2", nama: "S2 tangga awal 10/20/70 + siklus sim", nilai: (r) => r.S2.roi, rek: (r) => r.S2 },
    { kode: "MEK1", nama: "MEK1 kembaran mekanis S1", nilai: (r) => r.MEK1.roi, rek: (r) => r.MEK1 },
    { kode: "MEK2", nama: "MEK2 kembaran mekanis S2", nilai: (r) => r.MEK2.roi, rek: (r) => r.MEK2 },
    { kode: "E3", nama: "E3 lama (tangga zona 4H, jual semua 3×)", nilai: (r) => r.E3, modal: (r) => r.E3modal },
    { kode: "RES", nama: "RES lama (jual 25 %, tanpa beli ulang)", nilai: (r) => r.RES, modal: (r) => r.RESmodal },
    { kode: "BH", nama: "BH beli-tahan di harga kartu", nilai: (r) => r.BH, modal: () => 1 },
    { kode: "S2TBU", nama: "(tambahan) S2 tanpa beli ulang", nilai: (r) => r.S2TBU.roi, rek: (r) => r.S2TBU },
    { kode: "S1f1", nama: "(tambahan) S1 fee jual 1 %", nilai: (r) => r.S1f1.roi, rek: (r) => r.S1f1 },
    { kode: "S2f1", nama: "(tambahan) S2 fee jual 1 %", nilai: (r) => r.S2f1.roi, rek: (r) => r.S2f1 },
    { kode: "persenE3", nama: "(konteks) persen 1/0,7/0,5 + E3 lama", nilai: (r) => r.persenE3, modal: () => 1 },
    { kode: "penuhE3", nama: "(konteks) penuh + E3 lama", nilai: (r) => r.penuhE3, modal: () => 1 },
    { kode: "penuhRes", nama: "(konteks) penuh + RES lama", nilai: (r) => r.penuhRes, modal: () => 1 },
  ];
  const PASANG: Array<[string, string]> = [["S2", "E3"], ["S2", "RES"], ["S2", "BH"], ["S1", "E3"], ["S1", "RES"], ["S1", "BH"], ["S2", "S1"],
    ["S1", "MEK1"], ["S2", "MEK2"], ["S2", "S2TBU"], ["S2", "persenE3"], ["S2f1", "E3"], ["S2f1", "RES"]];

  const ins = baris.filter((r) => !r.holdout), hold = baris.filter((r) => r.holdout);
  const insUrut = [...ins].sort((a, b) => a.pada - b.pada);
  const tengah = Math.floor(insUrut.length / 2);
  const paruh1 = insUrut.slice(0, tengah), paruh2 = insUrut.slice(tengah);
  const matang = ins.filter((r) => r.matang);
  const KEL: Array<[string, string, any[]]> = [
    ["ins", `IN-SAMPLE (kartu < 20 Sep WIB)`, ins],
    ["matang", `in-sample matang 14 hari`, matang],
    ["paruh1", `in-sample paruh 1 (${tglWib(paruh1[0]!.pada).slice(0, 10)} s/d ${tglWib(paruh1[paruh1.length - 1]!.pada).slice(0, 10)})`, paruh1],
    ["paruh2", `in-sample paruh 2 (${tglWib(paruh2[0]!.pada).slice(0, 10)} s/d ${tglWib(paruh2[paruh2.length - 1]!.pada).slice(0, 10)})`, paruh2],
    ["holdout", `HOLDOUT (kartu ≥ 20 Sep WIB, BELUM MATANG)`, hold],
    ["insZona", `SUBSET in-sample: kartu yang PUNYA zona 4H saat kartu (definisi lama, nZona > 0)`, ins.filter((r) => (r.nZonaBt ?? 0) > 0)],
    ["insTanpa", `SUBSET in-sample: kartu TANPA zona 4H saat kartu (definisi lama)`, ins.filter((r) => (r.nZonaBt ?? 0) === 0)],
  ];
  const ringkasan: Record<string, any> = {};
  for (const [kode, nama, arr] of KEL) {
    const umur = arr.map((r) => r.umurHari as number);
    log("");
    log(`### ${nama} — n ${arr.length}, umur median ${medianOf(umur).toFixed(1)} hari`);
    log("");
    log("| varian | n masuk | rata-rata /modal 1 | CI90 | median | % untung (dari masuk) | tanpa 2 terbaik | modal maks rata (semua / masuk) | ekuitas min median (masuk) | siklus median (masuk) | beli ulang median (masuk) | kartu dgn beli ulang |");
    log("|---|---:|---:|---|---:|---:|---:|---|---:|---:|---:|---:|");
    const rk: Record<string, any> = {};
    for (const v of VAR) {
      const vals = arr.map(v.nilai);
      const s = ringkas(vals), ci = bootCi(vals);
      let nMasuk: number, win: number, modalS = "–", ekMin = "–", sik = "–", bu = "–", adaBu = "–";
      if (v.rek) {
        const rs = arr.map(v.rek);
        const m = rs.filter((x) => x.masuk);
        nMasuk = m.length;
        win = m.length ? m.filter((x) => x.roi > 0).length / m.length : NaN;
        const mm = rs.reduce((a, x) => a + x.modalMaks, 0) / Math.max(1, rs.length);
        const mm2 = m.reduce((a, x) => a + x.modalMaks, 0) / Math.max(1, m.length);
        modalS = `${(mm * 100).toFixed(0)} % / ${(mm2 * 100).toFixed(0)} %`;
        ekMin = m.length ? medianOf(m.map((x) => x.ekuitasMin)).toFixed(2) : "–";
        sik = m.length ? String(medianOf(m.map((x) => x.siklus))) : "–";
        bu = m.length ? String(medianOf(m.map((x) => x.beliUlang))) : "–";
        adaBu = `${m.filter((x) => x.beliUlang > 0).length}`;
        rk[v.kode] = { ...s, ci, nMasuk, winMasuk: win, modalMaksRata: mm, modalMaksRataMasuk: mm2, ekuitasMinMedian: m.length ? medianOf(m.map((x) => x.ekuitasMin)) : null,
          siklusMedian: m.length ? medianOf(m.map((x) => x.siklus)) : null, siklusMaks: m.length ? Math.max(...m.map((x) => x.siklus)) : null,
          beliUlangMedian: m.length ? medianOf(m.map((x) => x.beliUlang)) : null, nKartuBeliUlang: m.filter((x) => x.beliUlang > 0).length,
          nMati: rs.filter((x) => x.mati).length };
      } else {
        const md = arr.map((r) => (v.modal ? v.modal(r) : 1));
        const idx = md.map((x, i) => (x > 0 ? i : -1)).filter((i) => i >= 0);
        nMasuk = idx.length;
        win = idx.length ? idx.filter((i) => vals[i]! > 0).length / idx.length : NaN;
        const mm = md.reduce((a, x) => a + x, 0) / Math.max(1, md.length);
        modalS = `${(mm * 100).toFixed(0)} % (modal terisi)`;
        rk[v.kode] = { ...s, ci, nMasuk, winMasuk: win, modalTerisiRata: mm };
      }
      log(`| ${v.nama} | ${nMasuk} | **${pct(s.mean)}** | [${pct(ci[0])}; ${pct(ci[1])}] | ${pct(s.median)} | ${Number.isFinite(win) ? (win * 100).toFixed(0) + " %" : "–"} | ${pct(s.tanpa2)} | ${modalS} | ${ekMin} | ${sik} | ${bu} | ${adaBu} |`);
    }
    log("");
    log("| selisih berpasangan (kartu sama) | rata-rata | CI90 | median selisih | kartu A > B |");
    log("|---|---:|---|---:|---:|");
    const sel: Record<string, any> = {};
    for (const [a, b] of PASANG) {
      const va = VAR.find((x) => x.kode === a)!, vb = VAR.find((x) => x.kode === b)!;
      const d = arr.map((r) => va.nilai(r) - vb.nilai(r));
      const s = ringkas(d), ci = bootCi(d);
      const nLebih = d.filter((x) => x > 1e-9).length, nKurang = d.filter((x) => x < -1e-9).length;
      sel[`${a}-${b}`] = { mean: s.mean, median: s.median, ci, nLebih, nKurang };
      log(`| ${a} − ${b} | ${pct(s.mean)} | [${pct(ci[0])}; ${pct(ci[1])}] | ${pct(s.median)} | ${nLebih} vs ${nKurang} |`);
    }
    ringkasan[kode] = { nama, n: arr.length, umurMedian: medianOf(umur), varian: rk, selisih: sel };
  }

  // ------------------------------------------------------------------ kapan masuk
  log("");
  log("### Kapan masuk (semua 194 kartu)");
  const jam = (r: any, x: "S1" | "S2") => (r[x].tBeli1 !== null ? (r[x].tBeli1 - Math.round(r.pada / 1000)) / 3600 : null);
  const ember = (h: number) => (h < 4 ? "<4 j" : h < 24 ? "4–24 j" : h < 72 ? "1–3 h" : h < 168 ? "3–7 h" : "≥7 h");
  const masukInfo: Record<string, any> = {};
  for (const [nm, arr] of [["semua", baris], ["in-sample", ins], ["holdout", hold]] as Array<[string, any[]]>) {
    for (const grup of ["zonaLama", "tanpaZonaLama"] as const) {
      const g = arr.filter((r) => (grup === "zonaLama" ? (r.nZonaBt ?? 0) > 0 : (r.nZonaBt ?? 0) === 0));
      for (const x of ["S1", "S2"] as const) {
        const orderSaatMulai = g.filter((r) => r[x].diag?.orderSaatMulai).length;
        const tOrder = g.map((r) => r[x].diag?.tOrderPertama).filter((t: any) => t != null).map((t: number, i: number) => t);
        const nOrder = g.filter((r) => r[x].diag?.tOrderPertama != null).length;
        const jedaOrder = g.filter((r) => r[x].diag?.tOrderPertama != null).map((r) => Math.max(0, (r[x].diag.tOrderPertama - Math.round(r.pada / 1000)) / 3600));
        const masuk = g.filter((r) => r[x].masuk);
        const jedaMasuk = masuk.map((r) => jam(r, x)!);
        const em: Record<string, number> = {};
        for (const h of jedaMasuk) em[ember(h)] = (em[ember(h)] ?? 0) + 1;
        void tOrder;
        const kunci = `${nm}|${grup}|${x}`;
        masukInfo[kunci] = { n: g.length, orderSaatMulai, nAdaOrder: nOrder, jedaOrderMedianJam: medianOf(jedaOrder), nMasuk: masuk.length, jedaMasukMedianJam: medianOf(jedaMasuk), ember: em };
        log(`- ${nm} | ${grup === "zonaLama" ? "punya zona saat kartu (def. lama)" : "TANPA zona saat kartu (def. lama)"} | ${x}: n ${g.length}, order beli ada di lilin pertama ${orderSaatMulai}, order beli pernah ada ${nOrder} (jeda median ${medianOf(jedaOrder).toFixed(1)} j), MASUK ${masuk.length} (jeda median ${medianOf(jedaMasuk).toFixed(1)} j; ${JSON.stringify(em)})`);
      }
    }
  }
  // tangga S2
  {
    const tg = baris.map((r) => r.S2.diag?.tangga).filter(Boolean) as InfoTangga[];
    const nLevel: Record<number, number> = {};
    const akhir: Record<string, number> = {};
    let isi = 0, lv = 0;
    for (const t of tg) { nLevel[t.level.length] = (nLevel[t.level.length] ?? 0) + 1; akhir[t.akhir ?? "belum berakhir (horizon)"] = (akhir[t.akhir ?? "belum berakhir (horizon)"] ?? 0) + 1; isi += t.terisi.filter(Boolean).length; lv += t.level.length; }
    log(`- tangga S2 terpasang di ${tg.length} kartu: jumlah level ${JSON.stringify(nLevel)}; level terisi ${isi}/${lv}; fase tangga berakhir karena ${JSON.stringify(akhir)}`);
    masukInfo.tanggaS2 = { n: tg.length, nLevel, akhir, isi, lv };
  }

  // ------------------------------------------------------------------ contoh token (dipilih mekanis, lihat pra-registrasi)
  const insM = ins.filter((r) => r.S2.masuk);
  const menangArr = insM.filter((r) => r.S2.roi > 0), kalahArr = insM.filter((r) => r.S2.roi < 0);
  const dekat = (arr: any[], m: number) => [...arr].sort((a, b) => Math.abs(a.S2.roi - m) - Math.abs(b.S2.roi - m))[0];
  const cMenang = dekat(menangArr, medianOf(menangArr.map((r) => r.S2.roi)));
  const cKalah = dekat(kalahArr, medianOf(kalahArr.map((r) => r.S2.roi)));
  const cSiklus = [...insM].sort((a, b) => b.S2.siklus - a.S2.siklus || Math.abs(b.S2.roi) - Math.abs(a.S2.roi))[0];
  const cTerbesar = [...insM].sort((a, b) => b.S2.roi - a.S2.roi)[0];
  const contoh: any[] = [];
  for (const [label, r] of [["menang (dekat median pemenang S2)", cMenang], ["kalah (dekat median pecundang S2)", cKalah], ["siklus terbanyak", cSiklus]] as Array<[string, any]>) {
    if (!r) continue;
    log("");
    log(`### Contoh ${label}: ${r.sym} (${r.ca}) — kartu ${tglWib(r.pada)} WIB, MC kartu ${r.supply ? fmtMc(r.harga * r.supply) : "?"}`);
    log(`S2 ${pct(r.S2.roi)} (kas akhir ${r.S2.kas.toFixed(3)}, bag ${r.S2.bag.toFixed(3)}) | S1 ${pct(r.S1.roi)} | MEK2 ${pct(r.MEK2.roi)} | E3 ${pct(r.E3)} | RES ${pct(r.RES)} | BH ${pct(r.BH)} | siklus S2 ${r.S2.siklus}, beli ulang ${r.S2.beliUlang}`);
    const t = r.S2.diag?.tangga as InfoTangga | null;
    if (t) log(`tangga S2 dipasang ${tglWib(t.tPasang * 1000)} WIB: ${t.level.map((x, i) => `${r.supply ? fmtMc(x * r.supply) : x.toPrecision(3)} (${Math.round(t.porsi[i]! * 100)} %${t.terisi[i] ? ", terisi" : ""})`).join(" · ")}; berakhir: ${t.akhir ?? "tidak (horizon)"}${t.tAkhir ? " " + tglWib(t.tAkhir * 1000) : ""}`);
    log("");
    log("| # | waktu WIB | sisi | MC | harga | USD (modal 1) | alasan |");
    log("|---:|---|---|---:|---:|---:|---|");
    (r.S2.fills as Fill[]).forEach((f, i) => log(`| ${i + 1} | ${tglWib(f.t * 1000)} | ${f.sisi === "B" ? "BELI" : f.sisi === "S" ? "JUAL" : "JUAL INTI"} | ${r.supply ? fmtMc(f.harga * r.supply) : "?"} | ${f.harga.toPrecision(4)} | ${f.usd.toFixed(3)} | ${f.alasan} |`));
    contoh.push({ label, ca: r.ca, sym: r.sym, pada: r.pada, supply: r.supply, S2: r.S2.roi, S1: r.S1.roi, E3: r.E3, RES: r.RES, BH: r.BH, MEK2: r.MEK2.roi, tangga: t,
      fills: (r.S2.fills as Fill[]).map((f) => ({ wib: tglWib(f.t * 1000), sisi: f.sisi, mc: r.supply ? f.harga * r.supply : null, harga: f.harga, usd: f.usd, alasan: f.alasan })) });
  }
  if (cTerbesar) log(`\nHasil S2 terbesar in-sample: ${cTerbesar.sym} ${pct(cTerbesar.S2.roi)} (S1 ${pct(cTerbesar.S1.roi)}, BH ${pct(cTerbesar.BH)}, E3 ${pct(cTerbesar.E3)}, RES ${pct(cTerbesar.RES)}, siklus ${cTerbesar.S2.siklus})`);
  // 5 kartu teratas & terbawah S2 in-sample (konteks ketergantungan ekor)
  {
    const urut = [...ins].sort((a, b) => b.S2.roi - a.S2.roi);
    log(`5 teratas S2 in-sample: ${urut.slice(0, 5).map((r) => `${r.sym} ${pct(r.S2.roi)} (BH ${pct(r.BH)})`).join(" | ")}`);
    log(`5 terbawah S2 in-sample: ${urut.slice(-5).map((r) => `${r.sym} ${pct(r.S2.roi)} (BH ${pct(r.BH)})`).join(" | ")}`);
    const tot = ins.reduce((a, r) => a + r.S2.roi, 0);
    log(`sumbangan 2 teratas terhadap total laba bersih S2 in-sample: ${(urut[0].S2.roi + urut[1].S2.roi).toFixed(2)} dari ${tot.toFixed(2)} unit`);
  }

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "ringkasan.md"), out.join("\n"));
  const perKartu = baris.map((r) => {
    const kecil = (x: Rek, fills = false) => ({ roi: x.roi, masuk: x.masuk, nBeli: x.nBeli, nJual: x.nJual, siklus: x.siklus, beliUlang: x.beliUlang,
      ekuitasMin: x.ekuitasMin, modalMaks: x.modalMaks, tBeli1: x.tBeli1, mati: x.mati, kas: x.kas, bag: x.bag,
      orderSaatMulai: x.diag?.orderSaatMulai, tOrderPertama: x.diag?.tOrderPertama, tangga: x.diag?.tangga ?? undefined,
      fills: fills && x.fills ? x.fills.map((f) => [f.t, f.sisi, +f.harga.toPrecision(6), +f.usd.toFixed(5), f.alasan]) : undefined });
    return { ca: r.ca, sym: r.sym, pada: r.pada, wib: tglWib(r.pada), holdout: r.holdout, matang: r.matang, umurHari: r.umurHari, harga: r.harga, supply: r.supply,
      nZonaBt: r.nZonaBt, S1: kecil(r.S1, true), S2: kecil(r.S2, true), MEK1: kecil(r.MEK1), MEK2: kecil(r.MEK2), S2TBU: kecil(r.S2TBU),
      S1f1: r.S1f1.roi, S2f1: r.S2f1.roi, E3: r.E3, RES: r.RES, BH: r.BH, persenE3: r.persenE3, penuhE3: r.penuhE3, penuhRes: r.penuhRes };
  });
  fs.writeFileSync(path.join(OUT, "hasil.json"), JSON.stringify({
    dibuat: new Date().toISOString(), acuanMs: ACUAN_MS, horizonHari: 14, holdoutMs: HOLDOUT_MS, param: BAKU,
    kontrol: { kartuDinilai: baris.length, kartuLama: lama.length, setKartuSama: kartuSama, cekSalinanIdentik: `${cekTotal - cekBeda}/${cekTotal}` },
    ringkasan, masuk: masukInfo, contoh, perKartu,
  }, null, 1));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) utama();
