// ============================================================================
// BACKTEST MASUK DI ZONA SUPPORT 1H untuk token muda — kartu conviction Solana (riset 25 Sep 2026, lanjutan support-zona-bt).
// Laptop saja, tanpa DB:
//   ACUAN_MS=1790344500000 npx tsx docs/riset/skrip/support-zona-1h-bt/bt-support-zona-1h.ts   → konsol + data/hasil.json + data/ringkasan.md
//
// PERTANYAAN (dipra-registrasi): apakah membaca support di timeframe LEBIH KECIL (1H) untuk token muda memberi masuk yang
// lebih baik daripada zona 4H saja / level persen / beli penuh?
//
// Data:
//   ../support-zona-bt/data/kartu.json, lilin.json   (lama, tidak diubah; 4H & 1H eksekusi)
//   data/lilin1h-pra.json                              (baru, tarik-1h-pra.ts: lilin 1H dari lahir/±55–83 hari s/d kartu)
//   Deret 1H untuk ZONA = lilin 1H pra-kartu (hanya yang TUTUP sebelum kartu) ∪ lilin 1H lama (kartu − 1 j s/d +14 hari).
//   Lilin EKSEKUSI & pencocokan harga kartu memakai lilin 1H lama saja → varian (a)/(b)/(c) identik dengan skrip lama.
//
// MASUK (porsi 10/20/70 terdekat → terdalam; < 3 zona: 2 zona 30/70, 1 zona 100 — SAMA dengan (a) skrip lama; limit 7 hari):
//   (a)  zona 4H saja                  — salinan skrip lama (KONTROL: harus sama dengan support-zona-bt/data/hasil.json)
//   (a1) zona 4H bila ada; bila tidak, zona 1H dari lilin 1H yang SUDAH TUTUP sebelum kartu; bila tidak ada juga → tidak masuk
//   (a2) zona 1H saja untuk semua kartu
//   (b)  persen 1/0,7/0,5  dan  (c) penuh di harga kartu — dari skrip lama (dihitung ulang, dicek sama)
//   Parameter zona PERSIS skrip lama: zonaSr() bawaan (src2/belajar/zonaSr.ts, tidak diubah), kekuatan ≥ 2, hi ≤ 0,97 × harga,
//   hi ≥ 0,4 × harga, ≤ 3 zona terkuat; limit di batas atas zona. 1H sama persis kecuali lilinnya.
// KELUAR:
//   (ii) E3  : jual semua di 3 × modal rata-rata.
//   (i)  RES : jual 25 % sisa di tiap resistance (kekuatan ≥ 2) di atas harga acuan, bag inti 44 % dari puncak token; zona
//              dihitung ulang tiap tutup lilin pada TIMEFRAME YANG SAMA dengan zona masuk: 4H untuk (a)/(b)/(c), 1H untuk
//              (a2), campuran per kartu untuk (a1). Aturan "zona terpakai aktif lagi sesudah tutup ≤ 0,8 × level" juga dicek
//              pada tutup lilin timeframe itu (pilihan saya: satu mesin, hanya timeframe yang diganti).
// Eksekusi, biaya, horizon 14 hari, token mati: PERSIS skrip lama (lihat support-zona-bt/bt-support-zona.ts).
// HASIL dinyatakan per MODAL PENUH (1 = modal satu posisi), kartu tanpa masuk = 0.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resistanceDiAtas, supportDiBawah, zonaSr, type LilinSr, type ZonaSr } from "../../../../src2/belajar/zonaSr.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const LAMA = path.join(DIR, "..", "support-zona-bt", "data");
const DATA = path.join(DIR, "data");
const J = 3600, J4 = 4 * J, HARI = 86400;
const HORIZON = 14 * HARI, JENDELA_TANGGA = 7 * HARI;
const HOLDOUT_MS = Date.UTC(2026, 8, 19, 17, 0, 0); // 20 Sep 2026 00:00 WIB
const P = { minKekuatan: 2, maksZona: 3, maksKedalaman: 0.6, celah: 0.97, porsi: [0.1, 0.2, 0.7], jualFraksi: 0.25, inti: 0.44, e3: 3, biayaPosisi: 0.03, biayaKaki: 0.01 };

type Bar = { t: number; o: number; h: number; l: number; c: number };
interface Kartu { ca: string; pada: number; jenis: string[]; handle: string; symbol: string | null; mcKartu: number | null; nKartu: number; snapSesudah: { ts: number; price_usd: number } | null; snapSebelum: { ts: number; price_usd: number } | null }
type Varian = "a" | "a1" | "a2" | "b" | "c";
type Keluar = "res" | "e3";
interface Rencana { level: number[]; porsi: number[]; langsung: number }
interface Deret { lz: Bar[]; jz: number; zonaDi: (i: number) => ZonaSr[] } // deret zona keluar (4H atau 1H) + cache
interface HasilSim { masuk: boolean; modal: number; net: number; nBeli: number; nJual: number; sisaFrac: number; levelTerisi: number }

const keBar = (r: number[]): Bar => ({ t: r[0]!, o: r[1]!, h: r[2]!, l: r[3]!, c: r[4]! });
const idxTutup = (lz: Bar[], jz: number, t: number) => { let k = -1; while (k + 1 < lz.length && lz[k + 1]!.t + jz <= t) k++; return k; };

/** Level zona support — salinan cabang "zona" levelMasuk() skrip lama (kekuatan ≥ 2). */
function rencanaZona(lz: Bar[], k: number, harga: number): Rencana {
  if (k < 0) return { level: [], porsi: [], langsung: 0 };
  const zs = zonaSr(lz as LilinSr[], k);
  const sup = supportDiBawah(zs, harga * P.celah, P.minKekuatan).filter((z) => z.hi >= harga * (1 - P.maksKedalaman)).slice(0, P.maksZona);
  const level = sup.map((z) => z.hi).sort((a, b) => b - a); // terdekat dulu
  const n = level.length;
  const porsi = n === 3 ? [0.1, 0.2, 0.7] : n === 2 ? [0.3, 0.7] : n === 1 ? [1] : [];
  return { level, porsi, langsung: 0 };
}
function alasanTanpaZona(lz: Bar[], k: number, harga: number): string {
  const zs = k >= 0 ? zonaSr(lz as LilinSr[], k) : [];
  return k < 0 ? "belum ada lilin tutup" : zs.length === 0 ? "belum ada titik swing/zona" :
    !zs.some((z) => z.hi < harga * P.celah) ? "harga di bawah semua zona" :
    !zs.some((z) => z.hi < harga * P.celah && z.kekuatan >= P.minKekuatan) ? "support di bawah ada tetapi kekuatan < 2" : "support kuat hanya lebih dalam dari 0,4× harga";
}

/** Salinan simulasi() skrip lama; satu-satunya perubahan: deret zona keluar (lz, jz) menjadi parameter (dulu selalu 4H). */
function simulasi(k: Kartu, harga: number, rc: Rencana, d: Deret, l1: Bar[], x: Keluar): HasilSim {
  const t0 = Math.round(k.pada / 1000);
  const akhirH = t0 + HORIZON;
  const { lz, jz, zonaDi } = d;
  const k0 = idxTutup(lz, jz, t0);
  const { level, porsi, langsung } = rc;
  const aktif = level.map(() => true);
  let q = 0, qBeli = 0, qPuncak = 0, modal = 0, hasilJual = 0, biayaKaki = 0, nBeli = 0, nJual = 0, levelTerisi = 0;
  if (langsung > 0) { q += langsung / harga; qBeli += langsung / harga; modal += langsung; nBeli++; }
  qPuncak = q;
  if (level.length === 0 && langsung === 0) return { masuk: false, modal: 0, net: 0, nBeli: 0, nJual: 0, sisaFrac: 0, levelTerisi: 0 };

  const dipakai: number[] = [];
  let orderJual: number[] = [];
  const pasangOrder = (acuan: number, zs: ZonaSr[]) => {
    orderJual = resistanceDiAtas(zs, acuan, P.minKekuatan)
      .filter((z) => !dipakai.some((u) => u >= z.lo * 0.97 && u <= z.hi * 1.03))
      .map((z) => z.lo).sort((a, b) => a - b);
  };
  if (x !== "e3" && k0 >= 0) pasangOrder(harga, zonaDi(k0));
  let selesai = false;
  let terakhir: Bar | null = null;
  let kk = k0;
  const eks = l1.filter((b) => b.t >= t0 && b.t + J <= akhirH);
  for (const b of eks) {
    // tutup lilin baru pada timeframe zona → hitung ulang zona resistance (hanya lilin ≤ saat itu)
    while (kk + 1 < lz.length && lz[kk + 1]!.t + jz <= b.t) {
      kk++;
      const c = lz[kk]!.c;
      for (let i = dipakai.length - 1; i >= 0; i--) if (c <= dipakai[i]! * 0.8) dipakai.splice(i, 1);
      if (x !== "e3") pasangOrder(c, zonaDi(kk));
    }
    terakhir = b;
    if (selesai) continue;
    let adaBeli = false;
    if (b.t < t0 + JENDELA_TANGGA) {
      for (let i = 0; i < level.length; i++) {
        if (!aktif[i] || b.l > level[i]!) continue;
        const px = Math.min(b.o, level[i]!);
        q += porsi[i]! / px; qBeli += porsi[i]! / px; modal += porsi[i]!; nBeli++; levelTerisi++; aktif[i] = false; adaBeli = true;
      }
    }
    qPuncak = Math.max(qPuncak, q);
    if (adaBeli || q <= 0) continue;
    const avg = modal / qBeli;
    if (x === "e3") {
      const target = P.e3 * avg;
      if (b.h >= target) {
        const px = Math.max(b.o, target);
        const v = q * px; hasilJual += v; biayaKaki += P.biayaKaki * v; nJual++; q = 0; selesai = true;
      }
      continue;
    }
    for (const lvl of [...orderJual]) {
      if (b.h < lvl) break;
      const batas = q - P.inti * qPuncak;
      if (batas <= q * 1e-6) break;
      const qj = Math.min(P.jualFraksi * q, batas);
      const px = Math.max(b.o, lvl);
      const v = qj * px; hasilJual += v; biayaKaki += P.biayaKaki * v; nJual++; q -= qj;
      dipakai.push(lvl);
      orderJual = orderJual.filter((y) => y !== lvl);
    }
  }
  let nilaiAkhir = 0;
  if (q > 0 && terakhir) {
    const avgSisa = modal / Math.max(qBeli, 1e-30);
    const batasAkhir = Math.min(akhirH, Math.round(ACUAN_SEKARANG / 1000));
    const mati = batasAkhir - (terakhir.t + J) > 24 * J && terakhir.c < 0.05 * avgSisa;
    nilaiAkhir = mati ? 0 : q * terakhir.c;
    if (nilaiAkhir > 0) { biayaKaki += P.biayaKaki * nilaiAkhir; nJual++; }
  } else if (q > 0) {
    nilaiAkhir = q * harga;
  }
  const net = hasilJual + nilaiAkhir - modal - P.biayaPosisi * modal - biayaKaki;
  return { masuk: modal > 0, modal, net, nBeli, nJual, sisaFrac: qPuncak > 0 ? q / qPuncak : 0, levelTerisi };
}

let ACUAN_SEKARANG = Date.now();

// --------------------------------------------------------------------------- statistik (salinan skrip lama)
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
const pct = (v: number) => (Number.isFinite(v) ? (v >= 0 ? "+" : "") + (v * 100).toFixed(1) + " %" : "–");
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)]! : NaN; };

function utama() {
  const kartuJs = JSON.parse(fs.readFileSync(path.join(LAMA, "kartu.json"), "utf8")) as { dibuat: number; nEvent: number; token: Kartu[] };
  const lilinJs = JSON.parse(fs.readFileSync(path.join(LAMA, "lilin.json"), "utf8")) as Record<string, { h4?: number[][]; h1?: number[][] }>;
  const praJs = JSON.parse(fs.readFileSync(path.join(DATA, "lilin1h-pra.json"), "utf8")) as Record<string, { dari: number; sampai: number; h1: number[][] }>;
  const lamaHasil = JSON.parse(fs.readFileSync(path.join(LAMA, "hasil.json"), "utf8")) as Array<Record<string, number | string | boolean>>;
  const lamaPer = new Map(lamaHasil.map((r) => [r.ca as string, r]));
  ACUAN_SEKARANG = Number(process.env.ACUAN_MS ?? 0) || 1790344500000; // 25 Sep 2026 20:55 WIB = acuan skrip lama

  const VARIAN: Varian[] = ["a", "a1", "a2", "b", "c"];
  const KELUAR: Keluar[] = ["res", "e3"];
  const baris: Array<Record<string, unknown>> = [];
  const lewat: Record<string, number> = { tanpaLilin: 0, hargaTakCocok: 0, belumAdaLilinSesudah: 0 };
  const alasan1: Record<string, number> = {};
  const alasan1Muda: Record<string, number> = {};
  const umur1: number[] = [];
  const kedalaman1: number[][] = [[], [], []];
  let kontrolBeda = 0, kontrolDicek = 0, a1Beda = 0, praTakCocok = 0, praDicek = 0;
  const cekPra: string[] = [];
  for (const k of kartuJs.token) {
    const L = lilinJs[k.ca];
    if (!L || !L.h1?.length || !L.h4?.length) { lewat.tanpaLilin!++; continue; }
    const l4 = L.h4.map(keBar).filter((b) => b.c > 0), l1 = L.h1.map(keBar).filter((b) => b.c > 0);
    const t0 = Math.round(k.pada / 1000);
    const lilinPertama = l1.find((b) => b.t >= t0);
    if (!lilinPertama) { lewat.belumAdaLilinSesudah!++; continue; }
    let harga: number, sumber: string;
    if (k.snapSesudah && k.snapSesudah.ts - k.pada <= 10 * 60000) { harga = k.snapSesudah.price_usd; sumber = "snapSesudah"; }
    else if (k.snapSebelum) { harga = k.snapSebelum.price_usd; sumber = "snapSebelum"; }
    else { harga = lilinPertama.o; sumber = "open1h"; }
    const lilinKartu = l1.find((b) => b.t <= t0 && b.t + J > t0);
    const cocok = lilinKartu ? harga >= lilinKartu.l / 1.25 && harga <= lilinKartu.h * 1.25 : harga / lilinPertama.o > 0.5 && harga / lilinPertama.o < 2;
    if (!cocok) { lewat.hargaTakCocok!++; continue; }

    // deret 1H untuk zona: pra-kartu (tutup sebelum kartu) ∪ lilin lama
    const praAll = (praJs[k.ca]?.h1 ?? []).map(keBar).filter((b) => b.c > 0);
    // cek skala: lilin jam kartu dari tarikan baru vs lilin lama (harus sama bila keduanya ada)
    const praKartu = praAll.find((b) => b.t <= t0 && b.t + J > t0);
    if (praKartu && lilinKartu && praKartu.t === lilinKartu.t) {
      praDicek++;
      const r = praKartu.o / lilinKartu.o;
      if (!(r > 0.98 && r < 1.02)) { praTakCocok++; cekPra.push(`${k.symbol} open baru/lama ${r.toFixed(3)}`); }
    }
    const pra = praAll.filter((b) => b.t + J <= t0);
    const tLama = new Set(l1.map((b) => b.t));
    const l1z = [...pra.filter((b) => !tLama.has(b.t)), ...l1].sort((a, b) => a.t - b.t);

    const k4 = idxTutup(l4, J4, t0), k1 = idxTutup(l1z, J, t0);
    const c4 = new Map<number, ZonaSr[]>(), c1 = new Map<number, ZonaSr[]>();
    const d4: Deret = { lz: l4, jz: J4, zonaDi: (i) => { let z = c4.get(i); if (!z) { z = zonaSr(l4 as LilinSr[], i); c4.set(i, z); } return z; } };
    const d1: Deret = { lz: l1z, jz: J, zonaDi: (i) => { let z = c1.get(i); if (!z) { z = zonaSr(l1z as LilinSr[], i); c1.set(i, z); } return z; } };
    const r4 = rencanaZona(l4, k4, harga), r1 = rencanaZona(l1z, k1, harga);
    const pakai4 = r4.level.length > 0;
    const rencana: Record<Varian, [Rencana, Deret]> = {
      a: [r4, d4],
      a1: pakai4 ? [r4, d4] : [r1, d1],
      a2: [r1, d1],
      b: [{ level: [harga * 0.7, harga * 0.5], porsi: [0.2, 0.7], langsung: 0.1 }, d4],
      c: [{ level: [], porsi: [], langsung: 1 }, d4],
    };
    umur1.push(k1 + 1);
    if (r1.level.length === 0) {
      const a = alasanTanpaZona(l1z, k1, harga);
      alasan1[a] = (alasan1[a] ?? 0) + 1;
      if (k4 < 0) alasan1Muda[a] = (alasan1Muda[a] ?? 0) + 1;
    }
    r1.level.forEach((x, i) => { const idx = r1.level.length === 3 ? i : r1.level.length === 2 ? i + 1 : 2; kedalaman1[idx]!.push(x / harga); });

    const r: Record<string, unknown> = {
      ca: k.ca, sym: k.symbol, pada: k.pada, jenis: k.jenis.join("+"), nKartu: k.nKartu, holdout: k.pada >= HOLDOUT_MS,
      matang: k.pada + HORIZON * 1000 <= ACUAN_SEKARANG, umurHari: (Math.min(ACUAN_SEKARANG, k.pada + HORIZON * 1000) - k.pada) / 86400000,
      hargaKartu: harga, sumberHarga: sumber,
      lilin4Sebelum: k4 + 1, lilin1Sebelum: k1 + 1,
      nZona4: r4.level.length, zonaX4: r4.level.map((x) => +(x / harga).toFixed(3)),
      nZona1: r1.level.length, zonaX1: r1.level.map((x) => +(x / harga).toFixed(3)),
      tfA1: pakai4 ? "4H" : r1.level.length ? "1H" : "-",
    };
    for (const v of VARIAN) for (const x of KELUAR) {
      const [rc, d] = rencana[v];
      const h = simulasi(k, harga, rc, d, l1, x);
      r[`${v}_${x}`] = h.net; r[`${v}_${x}_modal`] = h.modal; r[`${v}_${x}_sisa`] = h.sisaFrac; r[`${v}_${x}_nJual`] = h.nJual; r[`${v}_${x}_isi`] = h.levelTerisi;
    }
    // KONTROL: (a)/(b)/(c) harus sama dengan hasil skrip lama (nama lama: zona/persen/penuh)
    const lama = lamaPer.get(k.ca);
    if (lama) {
      for (const [v, nm] of [["a", "zona"], ["b", "persen"], ["c", "penuh"]] as const) for (const x of KELUAR) {
        kontrolDicek++;
        const d1v = Math.abs((r[`${v}_${x}`] as number) - (lama[`${nm}_${x}`] as number));
        const d2v = Math.abs((r[`${v}_${x}_modal`] as number) - (lama[`${nm}_${x}_modal`] as number));
        if (d1v > 1e-12 || d2v > 1e-12) kontrolBeda++;
      }
    } else kontrolBeda++;
    // cek konsistensi: a1 = a (kartu berzona 4H) atau a2 (kartu lain)
    for (const x of KELUAR) if (r[`a1_${x}`] !== r[`${pakai4 ? "a" : "a2"}_${x}`]) a1Beda++;
    baris.push(r);
  }

  const out: string[] = [];
  const log = (s = "") => { out.push(s); console.log(s); };
  const tglWib = (ms: number) => new Date(ms + 7 * 3600000).toISOString().slice(0, 16).replace("T", " ");
  const nLama = lamaHasil.length;
  log(`acuan data: ${tglWib(ACUAN_SEKARANG)} WIB | token ${kartuJs.token.length} | dinilai ${baris.length} (lama ${nLama}) | dilewati ${JSON.stringify(lewat)}`);
  log(`KONTROL (a)/(b)/(c) vs skrip lama: ${kontrolDicek} nilai dicek, ${kontrolBeda} beda (> 1e-12) | a1 = a/a2 per kartu: ${a1Beda} beda`);
  log(`lilin 1H pra-kartu: jam kartu dicek ${praDicek}, skala beda > 2 %: ${praTakCocok}${cekPra.length ? " (" + cekPra.join("; ") + ")" : ""}`);
  { const u = [...umur1].sort((a, b) => a - b); log(`jumlah lilin 1H tutup sebelum kartu: p25 ${u[Math.floor(u.length * 0.25)]} | median ${u[Math.floor(u.length / 2)]} | p75 ${u[Math.floor(u.length * 0.75)]} | nol ${u.filter((x) => x === 0).length}`); }
  const cnt = (f: (r: Record<string, unknown>) => boolean, arr = baris) => arr.filter(f).length;
  log(`zona support 4H: ada ${cnt((r) => (r.nZona4 as number) > 0)} | zona 1H: ada ${cnt((r) => (r.nZona1 as number) > 0)} | 1H saja (tanpa 4H) ${cnt((r) => r.nZona4 === 0 && (r.nZona1 as number) > 0)} | 4H saja ${cnt((r) => (r.nZona4 as number) > 0 && r.nZona1 === 0)} | keduanya ${cnt((r) => (r.nZona4 as number) > 0 && (r.nZona1 as number) > 0)} | tidak keduanya ${cnt((r) => r.nZona4 === 0 && r.nZona1 === 0)}`);
  log(`jumlah zona 1H: 0 ${cnt((r) => r.nZona1 === 0)} | 1 ${cnt((r) => r.nZona1 === 1)} | 2 ${cnt((r) => r.nZona1 === 2)} | 3 ${cnt((r) => r.nZona1 === 3)}`);
  log(`alasan tanpa zona 1H (semua): ${JSON.stringify(alasan1)}`);
  log(`alasan tanpa zona 1H (kartu tanpa lilin 4H tutup): ${JSON.stringify(alasan1Muda)}`);
  log(`kedalaman level zona 1H (× harga kartu, median): terdekat ${med(kedalaman1[0]!).toFixed(2)} | tengah ${med(kedalaman1[1]!).toFixed(2)} | terdalam ${med(kedalaman1[2]!).toFixed(2)}`);

  const VL: Record<Varian, string> = { a: "(a) zona 4H", a1: "(a1) 4H→1H", a2: "(a2) zona 1H", b: "(b) persen", c: "(c) penuh" };
  const ins = baris.filter((r) => !r.holdout), hold = baris.filter((r) => r.holdout);
  const insUrut = [...ins].sort((a, b) => (a.pada as number) - (b.pada as number));
  const tengah = Math.floor(insUrut.length / 2);
  const paruh1 = insUrut.slice(0, tengah), paruh2 = insUrut.slice(tengah);
  const matang = ins.filter((r) => r.matang);
  const hanya1 = (r: Record<string, unknown>) => r.nZona4 === 0 && (r.nZona1 as number) > 0;
  const kelompok: Array<[string, string, Array<Record<string, unknown>>]> = [
    ["ins", `IN-SAMPLE semua (kartu < 20 Sep WIB)`, ins],
    ["matang", `in-sample matang 14 hari`, matang],
    ["p1", `in-sample paruh 1 (${tglWib(paruh1[0]!.pada as number).slice(0, 10)} s/d ${tglWib(paruh1[paruh1.length - 1]!.pada as number).slice(0, 10)})`, paruh1],
    ["p2", `in-sample paruh 2 (${tglWib(paruh2[0]!.pada as number).slice(0, 10)} s/d ${tglWib(paruh2[paruh2.length - 1]!.pada as number).slice(0, 10)})`, paruh2],
    ["hold", `HOLDOUT (kartu ≥ 20 Sep WIB, BELUM MATANG)`, hold],
    ["ins1H", `SUBSET in-sample: kartu yang HANYA punya zona 1H (tanpa zona 4H)`, ins.filter(hanya1)],
    ["hold1H", `SUBSET holdout: kartu yang HANYA punya zona 1H (BELUM MATANG)`, hold.filter(hanya1)],
  ];
  const ringkasanJson: Record<string, unknown> = {};
  for (const [kode, nama, arr] of kelompok) {
    const umur = arr.map((r) => r.umurHari as number);
    log("");
    log(`### ${nama} — n kartu ${arr.length}, umur median ${med(umur).toFixed(1)} hari, zona 4H ${cnt((r) => (r.nZona4 as number) > 0, arr)}, zona 1H ${cnt((r) => (r.nZona1 as number) > 0, arr)}, hanya 1H ${cnt(hanya1, arr)}`);
    log("");
    log("| masuk | keluar | n masuk | modal terisi /kartu | modal /kartu masuk | mean /modal penuh | CI90 | median | tanpa 2 terbaik | menang (dari masuk) | mean /modal terpakai |");
    log("|---|---|---:|---:|---:|---:|---|---:|---:|---:|---:|");
    const g: Record<string, unknown> = { n: arr.length };
    for (const v of VARIAN) for (const x of KELUAR) {
      const val = arr.map((r) => r[`${v}_${x}`] as number);
      const masukArr = arr.filter((r) => (r[`${v}_${x}_modal`] as number) > 0);
      const vm = masukArr.map((r) => r[`${v}_${x}`] as number);
      const s = ringkas(val), sm = ringkas(vm), ci = bootCi(val);
      const totModal = masukArr.reduce((a, r) => a + (r[`${v}_${x}_modal`] as number), 0);
      const modalRata = totModal / Math.max(1, arr.length);
      const modalMasuk = masukArr.length ? totModal / masukArr.length : NaN;
      const perTerpakai = totModal > 0 ? vm.reduce((a, b) => a + b, 0) / totModal : NaN;
      g[`${v}_${x}`] = { nMasuk: masukArr.length, modalRata, modalMasuk, mean: s.mean, ci90: ci, median: s.median, tanpa2: s.tanpa2, menang: sm.win, perTerpakai };
      log(`| ${VL[v]} | ${x} | ${masukArr.length} | ${(modalRata * 100).toFixed(0)} % | ${Number.isFinite(modalMasuk) ? (modalMasuk * 100).toFixed(0) + " %" : "–"} | **${pct(s.mean)}** | [${pct(ci[0])}; ${pct(ci[1])}] | ${pct(s.median)} | ${pct(s.tanpa2)} | ${Number.isFinite(sm.win) ? (sm.win * 100).toFixed(0) + " %" : "–"} | ${pct(perTerpakai)} |`);
    }
    log("");
    log("| selisih berpasangan (kartu sama) | keluar | mean | CI90 | median |");
    log("|---|---|---:|---|---:|");
    for (const x of KELUAR) for (const [p, q] of [["a1", "b"], ["a1", "c"], ["a2", "b"], ["a1", "a"], ["a2", "c"]] as const) {
      const d = arr.map((r) => (r[`${p}_${x}`] as number) - (r[`${q}_${x}`] as number));
      const ci = bootCi(d), s = ringkas(d);
      g[`d_${p}-${q}_${x}`] = { mean: s.mean, ci90: ci, median: s.median };
      log(`| ${p} − ${q} | ${x} | ${pct(s.mean)} | [${pct(ci[0])}; ${pct(ci[1])}] | ${pct(s.median)} |`);
    }
    ringkasanJson[kode] = g;
  }
  fs.writeFileSync(path.join(DATA, "ringkasan.md"), out.join("\n"));
  fs.writeFileSync(path.join(DATA, "hasil.json"), JSON.stringify({
    dibuat: new Date().toISOString(), acuanMs: ACUAN_SEKARANG,
    kontrol: { dicek: kontrolDicek, beda: kontrolBeda, a1Beda },
    ringkasan: ringkasanJson, perKartu: baris,
  }, null, 1));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) utama();
