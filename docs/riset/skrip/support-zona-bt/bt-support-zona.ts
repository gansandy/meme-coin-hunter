// ============================================================================
// BACKTEST MASUK DI ZONA SUPPORT 4H vs LEVEL PERSEN vs BELI PENUH — kartu conviction Solana (riset 25 Sep 2026).
// Laptop saja, tanpa jaringan/DB:
//   npx tsx docs/riset/skrip/support-zona-bt/bt-support-zona.ts      → konsol (tabel markdown) + data/hasil.json
//
// Data (diambil dari server, lihat ekspor-kartu.cjs & tarik-lilin.ts.txt):
//   data/kartu.json : kartu PERTAMA per token Solana (generator identik produksi, disalin dari bt-gabungan.cjs),
//                     snapshot sesudah/sebelum kartu. "Harga kartu" = snapshot ≤ 10 mnt sesudah kartu, lalu snapshot
//                     ≤ 10 mnt sebelum, lalu open lilin 1H pertama sesudah kartu (lihat utama()).
//   data/lilin.json : lilin GMGN 4H (≤ ±55 hari sebelum kartu s/d kartu + 14 hari) & 1H (kartu − 1 j s/d kartu + 14 hari).
//
// MASUK (porsi 10/20/70 terdekat → terdalam; porsi dari pemilik = cara DCA Jewawut):
//   (a) ZONA  : zonaSr(lilin 4H yang SUDAH TUTUP saat kartu). ≤ 3 support terkuat di bawah harga kartu dengan parameter
//               simulator sr-swing yang sudah ada (BAKU sim-sr-swing.ts: kekuatan ≥ 2, hi ≤ harga × 0,97, hi ≥ harga × 0,4).
//               Limit beli di batas ATAS zona (hi). 3 zona → 10/20/70; 2 zona → 30/70; 1 zona → 100 (porsi zona yang
//               tidak ada digabung ke level terdekat). Tanpa zona = TIDAK MASUK (hasil 0).
//   (a') ZONAK1: sama dengan (a) tetapi kekuatan zona ≥ 1 (bawaan supportDiBawah di zonaSr.ts) — sensitivitas.
//   (b) PERSEN: 10 % langsung di harga kartu, 20 % di 0,7×, 70 % di 0,5× (hook "UJI $20" lama).
//   (c) PENUH : 100 % di harga kartu.
//   Level limit berlaku 7 hari (berlakuHari 7 di hook live) dan batal bila posisi sudah dijual habis.
// KELUAR:
//   (i)  RES  : tiap tutup 4H zona dihitung ulang dari lilin 4H ≤ saat itu; order jual di batas BAWAH (lo) tiap resistance
//               (kekuatan ≥ 2) di atas harga acuan (close 4H itu; sebelum tutup 4H pertama sesudah kartu: harga kartu).
//               Tiap zona yang disentuh → jual 25 % SISA, tetapi tidak di bawah bag inti 44 % dari puncak jumlah token.
//               Zona yang sudah dipakai baru boleh dipakai lagi sesudah tutup 4H ≤ 0,8 × level (aturan sim-sr-swing).
//               Sisa dinilai di akhir horizon.
//   (i') RES+ : sama, tetapi hanya zona dengan lo ≥ 1,25 × modal rata-rata (minUntung sim-sr-swing) — sensitivitas.
//   (ii) E3   : jual semua di 3 × modal rata-rata berjalan (lama).
//   (iii) RESLIVE (ditambah 25 Sep malam, perbaikan review liveTj.ts): aturan live TJ PERSIS — resistance di atas close 4H
//               (kekuatan ≥ 2), lo > modal rata-rata × 1 (minUntungResistanceX bawaan), zona yang bertumpang dengan level MASUK
//               posisi ini (pita ±2 % zonaSr) tidak dijual, sekali per zona per posisi (TIDAK aktif lagi), potongan hanya bila
//               untung bersihnya > 0 menurut model biaya backtest ini: harga × (1 − 1 %) > modal rata-rata × (1 + 3 %).
//               (Live memakai gas nyata live_trades; di sini biaya proporsional backtest.) Keluaran: SZBT_OUT (bawaan = data/).
// Eksekusi: lilin 1H mulai dari lilin pertama yang BUKA ≥ waktu kartu (lilin berisi kartu dilewati), kronologis,
//   "low dulu": limit beli dicek dulu (isi di min(open, level)); di lilin yang ada beli, tidak ada jual (konservatif).
//   Jual isi di max(open, level). Horizon 14 hari sejak kartu; sisa dinilai di close lilin 1H terakhir ≤ horizon.
//   Token mati (lilin terakhir > 24 j sebelum akhir & harga < 5 % modal rata-rata) → sisa bernilai 0.
// BIAYA: 3 % × modal yang masuk (per posisi) + 1 % × nilai tiap kaki jual (penilaian sisa di akhir dihitung satu kaki).
// HASIL dinyatakan per MODAL PENUH (1 = modal satu posisi), jadi kartu tanpa masuk = 0.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resistanceDiAtas, supportDiBawah, zonaSr, type LilinSr, type ZonaSr } from "../../../../src2/belajar/zonaSr.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.SZBT_DATA ?? path.join(DIR, "data");
const OUT = process.env.SZBT_OUT ?? DATA; // tulis hasil ke tempat lain tanpa menimpa data/hasil.json & data/ringkasan.md
const J = 3600, J4 = 4 * J, HARI = 86400;
const HORIZON = 14 * HARI, JENDELA_TANGGA = 7 * HARI;
const HOLDOUT_MS = Date.UTC(2026, 8, 19, 17, 0, 0); // 20 Sep 2026 00:00 WIB
const P = { minKekuatan: 2, maksZona: 3, maksKedalaman: 0.6, celah: 0.97, porsi: [0.1, 0.2, 0.7], jualFraksi: 0.25, inti: 0.44, minUntungPlus: 1.25, e3: 3, biayaPosisi: 0.03, biayaKaki: 0.01 };

type Bar = { t: number; o: number; h: number; l: number; c: number };
interface Kartu { ca: string; pada: number; jenis: string[]; handle: string; symbol: string | null; mcKartu: number | null; nKartu: number; snapSesudah: { ts: number; price_usd: number } | null; snapSebelum: { ts: number; price_usd: number } | null }
type Masuk = "zona" | "zonaK1" | "persen" | "penuh";
type Keluar = "res" | "resPlus" | "e3" | "resLive";
interface HasilSim { masuk: boolean; modal: number; net: number; nBeli: number; nJual: number; sisaFrac: number; nilaiAkhirX: number; levelTerisi: number }

const keBar = (r: number[]): Bar => ({ t: r[0]!, o: r[1]!, h: r[2]!, l: r[3]!, c: r[4]! });

function levelMasuk(m: Masuk, l4: Bar[], k4: number, harga: number): { level: number[]; porsi: number[]; langsung: number } {
  if (m === "penuh") return { level: [], porsi: [], langsung: 1 };
  if (m === "persen") return { level: [harga * 0.7, harga * 0.5], porsi: [0.2, 0.7], langsung: 0.1 };
  if (k4 < 0) return { level: [], porsi: [], langsung: 0 };
  const zs = zonaSr(l4 as LilinSr[], k4);
  const sup = supportDiBawah(zs, harga * P.celah, m === "zonaK1" ? 1 : P.minKekuatan).filter((z) => z.hi >= harga * (1 - P.maksKedalaman)).slice(0, P.maksZona);
  const level = sup.map((z) => z.hi).sort((a, b) => b - a); // terdekat dulu
  const n = level.length;
  const porsi = n === 3 ? [0.1, 0.2, 0.7] : n === 2 ? [0.3, 0.7] : n === 1 ? [1] : [];
  return { level, porsi, langsung: 0 };
}

function simulasi(k: Kartu, harga: number, l4: Bar[], l1: Bar[], m: Masuk, x: Keluar, cacheZ: Map<number, ZonaSr[]>): HasilSim {
  const t0 = Math.round(k.pada / 1000);
  const akhirH = t0 + HORIZON;
  // indeks lilin 4H terakhir yang sudah tutup saat kartu
  let k4 = -1;
  while (k4 + 1 < l4.length && l4[k4 + 1]!.t + J4 <= t0) k4++;
  const { level, porsi, langsung } = levelMasuk(m, l4, k4, harga);
  const aktif = level.map(() => true);
  let q = 0, qBeli = 0, qPuncak = 0, modal = 0, hasilJual = 0, biayaKaki = 0, nBeli = 0, nJual = 0, levelTerisi = 0;
  if (langsung > 0) { q += langsung / harga; qBeli += langsung / harga; modal += langsung; nBeli++; }
  qPuncak = q;
  if (level.length === 0 && langsung === 0) return { masuk: false, modal: 0, net: 0, nBeli: 0, nJual: 0, sisaFrac: 0, nilaiAkhirX: 0, levelTerisi: 0 };

  const zonaDi = (i: number) => { let z = cacheZ.get(i); if (!z) { z = zonaSr(l4 as LilinSr[], i); cacheZ.set(i, z); } return z; };
  const dipakai: number[] = [];
  let orderJual: number[] = [];
  // RESLIVE: pita zona (bukan hanya lo), level masuk posisi ini, zona terpakai TIDAK pernah aktif lagi
  const live = x === "resLive";
  const levelMasukHarga = [...level, ...(langsung > 0 ? [harga] : [])];
  const dipakaiZ: Array<{ lo: number; hi: number }> = [];
  let orderJualZ: Array<{ lo: number; hi: number }> = [];
  const pasangOrder = (acuan: number, zs: ZonaSr[]) => {
    orderJual = resistanceDiAtas(zs, acuan, P.minKekuatan)
      .filter((z) => !dipakai.some((u) => u >= z.lo * 0.97 && u <= z.hi * 1.03))
      .map((z) => z.lo).sort((a, b) => a - b);
    if (live) {
      orderJualZ = resistanceDiAtas(zs, acuan, P.minKekuatan)
        .filter((z) => !dipakaiZ.some((u) => u.lo <= z.hi && u.hi >= z.lo))
        .filter((z) => !levelMasukHarga.some((pz) => pz >= z.lo * 0.98 && pz <= z.hi * 1.02))
        .map((z) => ({ lo: z.lo, hi: z.hi })).sort((a, b) => a.lo - b.lo);
    }
  };
  if (x !== "e3" && k4 >= 0) pasangOrder(harga, zonaDi(k4));
  let selesai = false;
  let terakhir: Bar | null = null;
  let kk = k4;
  const eks = l1.filter((b) => b.t >= t0 && b.t + J <= akhirH);
  for (const b of eks) {
    // tutup 4H baru → hitung ulang zona resistance (hanya lilin ≤ saat itu)
    while (kk + 1 < l4.length && l4[kk + 1]!.t + J4 <= b.t) {
      kk++;
      const c = l4[kk]!.c;
      for (let i = dipakai.length - 1; i >= 0; i--) if (c <= dipakai[i]! * 0.8) dipakai.splice(i, 1);
      if (x !== "e3") pasangOrder(c, zonaDi(kk));
    }
    terakhir = b;
    if (selesai) continue;
    // --- BELI (low dulu) ---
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
    const avg = modal / qBeli; // modal rata-rata per token yang DIBELI (E3 tidak pernah jual sebagian → = rata-rata berjalan)
    if (x === "e3") {
      const target = P.e3 * avg;
      if (b.h >= target) {
        const px = Math.max(b.o, target);
        const v = q * px; hasilJual += v; biayaKaki += P.biayaKaki * v; nJual++; q = 0; selesai = true;
      }
      continue;
    }
    if (live) {
      for (const z of [...orderJualZ]) {
        if (b.h < z.lo) break;
        if (!(z.lo > avg * 1)) continue;
        const px = Math.max(b.o, z.lo);
        if (!(px * (1 - P.biayaKaki) > avg * (1 + P.biayaPosisi))) continue; // untung bersih potongan ≤ 0 → tidak dijual
        const batas = q - P.inti * qPuncak;
        if (batas <= q * 1e-6) break;
        const qj = Math.min(P.jualFraksi * q, batas);
        const v = qj * px; hasilJual += v; biayaKaki += P.biayaKaki * v; nJual++; q -= qj;
        dipakaiZ.push(z);
        orderJualZ = orderJualZ.filter((y) => y !== z);
      }
      continue;
    }
    for (const lvl of [...orderJual]) {
      if (b.h < lvl) break;
      if (x === "resPlus" && lvl < P.minUntungPlus * avg) continue;
      const batas = q - P.inti * qPuncak;
      if (batas <= q * 1e-6) break;
      const qj = Math.min(P.jualFraksi * q, batas);
      const px = Math.max(b.o, lvl);
      const v = qj * px; hasilJual += v; biayaKaki += P.biayaKaki * v; nJual++; q -= qj;
      dipakai.push(lvl);
      orderJual = orderJual.filter((y) => y !== lvl);
    }
  }
  // nilai sisa di akhir horizon
  let nilaiAkhir = 0, nilaiAkhirX = 0;
  if (q > 0 && terakhir) {
    const avgSisa = modal / Math.max(qBeli, 1e-30);
    const batasAkhir = Math.min(akhirH, Math.round(ACUAN_SEKARANG / 1000));
    const mati = batasAkhir - (terakhir.t + J) > 24 * J && terakhir.c < 0.05 * avgSisa;
    nilaiAkhir = mati ? 0 : q * terakhir.c;
    nilaiAkhirX = mati ? 0 : terakhir.c / harga;
    if (nilaiAkhir > 0) { biayaKaki += P.biayaKaki * nilaiAkhir; nJual++; }
  } else if (q > 0) {
    nilaiAkhir = q * harga; // tidak ada lilin eksekusi sama sekali (tidak terjadi bila lilin 1H ada)
  }
  const net = hasilJual + nilaiAkhir - modal - P.biayaPosisi * modal - biayaKaki;
  return { masuk: modal > 0, modal, net, nBeli, nJual, sisaFrac: qPuncak > 0 ? q / qPuncak : 0, nilaiAkhirX, levelTerisi };
}

let ACUAN_SEKARANG = Date.now();

// ---------------------------------------------------------------------------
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

function utama() {
  const kartuJs = JSON.parse(fs.readFileSync(path.join(DATA, "kartu.json"), "utf8")) as { dibuat: number; nEvent: number; token: Kartu[] };
  const lilinJs = JSON.parse(fs.readFileSync(path.join(DATA, "lilin.json"), "utf8")) as Record<string, { h4?: number[][]; h1?: number[][]; gagal?: string[] }>;
  const st = fs.statSync(path.join(DATA, "lilin.json"));
  ACUAN_SEKARANG = Number(process.env.ACUAN_MS ?? 0) || Math.min(st.mtimeMs, Date.now());

  const MASUK: Masuk[] = ["zona", "zonaK1", "persen", "penuh"];
  const KELUAR: Keluar[] = ["res", "resPlus", "e3", "resLive"];
  const baris: Array<Record<string, unknown>> = [];
  const lewat: Record<string, number> = { tanpaLilin: 0, hargaTakCocok: 0, belumAdaLilinSesudah: 0 };
  const sumberHarga: Record<string, number> = {};
  const tidakCocok: string[] = [];
  const alasanTanpa: Record<string, number> = {};
  let nZonaK1Kosong = 0;
  const umur4h: number[] = [];
  let nZona0 = 0, nZona1 = 0, nZona2 = 0, nZona3 = 0, nK4Kosong = 0;
  const kedalaman: number[][] = [[], [], []];
  for (const k of kartuJs.token) {
    const L = lilinJs[k.ca];
    if (!L || !L.h1?.length || !L.h4?.length) { lewat.tanpaLilin!++; continue; }
    const l4 = L.h4.map(keBar).filter((b) => b.c > 0), l1 = L.h1.map(keBar).filter((b) => b.c > 0);
    const t0 = Math.round(k.pada / 1000);
    const lilinPertama = l1.find((b) => b.t >= t0);
    if (!lilinPertama) { lewat.belumAdaLilinSesudah!++; continue; }
    // HARGA KARTU: snapshot ≤ 10 mnt sesudah kartu; bila tidak ada, snapshot ≤ 10 mnt sebelum (seperti produksi);
    // bila tidak ada juga, open lilin 1H pertama sesudah kartu (≤ 1 jam sesudah kartu, lilin itu juga lilin eksekusi pertama).
    let harga: number, sumber: string;
    if (k.snapSesudah && k.snapSesudah.ts - k.pada <= 10 * 60000) { harga = k.snapSesudah.price_usd; sumber = "snapSesudah"; }
    else if (k.snapSebelum) { harga = k.snapSebelum.price_usd; sumber = "snapSebelum"; }
    else { harga = lilinPertama.o; sumber = "open1h"; }
    // pencocokan skala harga snapshot vs lilin GMGN (pool/satuan berbeda → lewati): harga kartu harus berada di dalam
    // rentang lilin 1H yang memuat waktu kartu (toleransi 25 %); bila jam itu tanpa lilin, dibanding open lilin berikutnya (0,5–2×).
    const lilinKartu = l1.find((b) => b.t <= t0 && b.t + J > t0);
    const cocok = lilinKartu ? harga >= lilinKartu.l / 1.25 && harga <= lilinKartu.h * 1.25 : harga / lilinPertama.o > 0.5 && harga / lilinPertama.o < 2;
    if (!cocok) { lewat.hargaTakCocok!++; tidakCocok.push(`${k.symbol ?? k.ca.slice(0, 6)} ${sumber} ${harga.toPrecision(3)} vs ${lilinKartu ? `${lilinKartu.l.toPrecision(3)}–${lilinKartu.h.toPrecision(3)}` : `open ${lilinPertama.o.toPrecision(3)}`}`); continue; }
    sumberHarga[sumber] = (sumberHarga[sumber] ?? 0) + 1;
    let k4 = -1; while (k4 + 1 < l4.length && l4[k4 + 1]!.t + J4 <= t0) k4++;
    if (k4 < 0) nK4Kosong++;
    const lv = levelMasuk("zona", l4, k4, harga);
    if (lv.level.length === 0) {
      const zs = k4 >= 0 ? zonaSr(l4 as LilinSr[], k4) : [];
      const alasan = k4 < 0 ? "belum ada lilin 4H tutup" : zs.length === 0 ? "belum ada titik swing/zona" :
        !zs.some((z) => z.hi < harga * P.celah) ? "semua zona di atas/di harga (harga di dasar/di bawah semua zona)" :
        !zs.some((z) => z.hi < harga * P.celah && z.kekuatan >= P.minKekuatan) ? "support di bawah ada tetapi kekuatan < 2" : "support kuat hanya lebih dalam dari 0,4× harga";
      alasanTanpa[alasan] = (alasanTanpa[alasan] ?? 0) + 1;
    }
    const lvK1 = levelMasuk("zonaK1", l4, k4, harga);
    if (lvK1.level.length === 0) nZonaK1Kosong++;
    umur4h.push(k4 + 1);
    if (lv.level.length === 0) nZona0++; else if (lv.level.length === 1) nZona1++; else if (lv.level.length === 2) nZona2++; else nZona3++;
    lv.level.forEach((x, i) => { const idx = lv.level.length === 3 ? i : lv.level.length === 2 ? i + 1 : 2; kedalaman[idx]!.push(x / harga); });
    const cacheZ = new Map<number, ZonaSr[]>();
    const r: Record<string, unknown> = { ca: k.ca, sym: k.symbol, pada: k.pada, jenis: k.jenis.join("+"), nKartu: k.nKartu, holdout: k.pada >= HOLDOUT_MS,
      matang: k.pada + HORIZON * 1000 <= ACUAN_SEKARANG, umurHari: (Math.min(ACUAN_SEKARANG, k.pada + HORIZON * 1000) - k.pada) / 86400000,
      nZona: lv.level.length, zonaX: lv.level.map((x) => +(x / harga).toFixed(3)), lilin4Sebelum: k4 + 1 };
    for (const m of MASUK) for (const x of KELUAR) {
      const h = simulasi(k, harga, l4, l1, m, x, cacheZ);
      r[`${m}_${x}`] = h.net; r[`${m}_${x}_modal`] = h.modal; r[`${m}_${x}_sisa`] = h.sisaFrac; r[`${m}_${x}_nJual`] = h.nJual; r[`${m}_${x}_isi`] = h.levelTerisi;
    }
    baris.push(r);
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "hasil.json"), JSON.stringify(baris, null, 1));

  const out: string[] = [];
  const log = (s = "") => { out.push(s); console.log(s); };
  const tglWib = (ms: number) => new Date(ms + 7 * 3600000).toISOString().slice(0, 16).replace("T", " ");
  log(`acuan data: ${tglWib(ACUAN_SEKARANG)} WIB | kartu event Solana ${kartuJs.nEvent} | token (kartu pertama) ${kartuJs.token.length} | dinilai ${baris.length}`);
  log(`dilewati: ${JSON.stringify(lewat)} | sumber harga kartu: ${JSON.stringify(sumberHarga)} | 4H tertutup sebelum kartu = 0: ${nK4Kosong}`);
  if (tidakCocok.length) log(`harga kartu tak cocok dengan lilin GMGN (dilewati): ${tidakCocok.join(" | ")}`);
  log(`zona support di bawah harga kartu: 0 zona ${nZona0} | 1 zona ${nZona1} | 2 zona ${nZona2} | 3 zona ${nZona3}`);
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)]! : NaN; };
  log(`alasan tanpa zona (a): ${JSON.stringify(alasanTanpa)} | tanpa zona bila kekuatan ≥ 1 (a'): ${nZonaK1Kosong}`);
  { const u = [...umur4h].sort((a, b) => a - b); log(`jumlah lilin 4H tutup sebelum kartu: p25 ${u[Math.floor(u.length * 0.25)]} | median ${u[Math.floor(u.length / 2)]} | p75 ${u[Math.floor(u.length * 0.75)]} (6 lilin = 1 hari)`); }
  log(`kedalaman level zona (× harga kartu, median): terdekat ${med(kedalaman[0]!).toFixed(2)} | tengah ${med(kedalaman[1]!).toFixed(2)} | terdalam ${med(kedalaman[2]!).toFixed(2)}`);

  const ins = baris.filter((r) => !r.holdout), hold = baris.filter((r) => r.holdout);
  const insUrut = [...ins].sort((a, b) => (a.pada as number) - (b.pada as number));
  const tengah = Math.floor(insUrut.length / 2);
  const paruh1 = insUrut.slice(0, tengah), paruh2 = insUrut.slice(tengah);
  const matang = ins.filter((r) => r.matang);
  const kelompok: Array<[string, Array<Record<string, unknown>>]> = [
    [`IN-SAMPLE semua (kartu < 20 Sep WIB)`, ins],
    [`in-sample matang 14 hari`, matang],
    [`in-sample paruh 1 (${insUrut.length ? tglWib(insUrut[0]!.pada as number).slice(0, 10) : ""} s/d ${paruh1.length ? tglWib(paruh1[paruh1.length - 1]!.pada as number).slice(0, 10) : ""})`, paruh1],
    [`in-sample paruh 2 (${paruh2.length ? tglWib(paruh2[0]!.pada as number).slice(0, 10) : ""} s/d ${paruh2.length ? tglWib(paruh2[paruh2.length - 1]!.pada as number).slice(0, 10) : ""})`, paruh2],
    [`HOLDOUT (kartu ≥ 20 Sep WIB, belum matang)`, hold],
    [`SUBSET in-sample: hanya kartu yang PUNYA zona support (a) — pembanding sepadan`, ins.filter((r) => (r.nZona as number) > 0)],
    [`SUBSET holdout: hanya kartu yang PUNYA zona support (a)`, hold.filter((r) => (r.nZona as number) > 0)],
    [`SUBSET in-sample: kartu TANPA zona support (a tidak masuk)`, ins.filter((r) => (r.nZona as number) === 0)],
  ];
  for (const [nama, arr] of kelompok) {
    const umur = arr.map((r) => r.umurHari as number);
    log("");
    log(`### ${nama} — n kartu ${arr.length}, umur median ${med(umur).toFixed(1)} hari, tanpa zona support ${arr.filter((r) => r.nZona === 0).length}`);
    log("");
    log("| masuk | keluar | n masuk | %modal terisi | mean /modal penuh | CI90 | median | menang (dari masuk) | tanpa 2 terbaik | mean /modal terpakai |");
    log("|---|---|---:|---:|---:|---|---:|---:|---:|---:|");
    for (const m of MASUK) for (const x of KELUAR) {
      const v = arr.map((r) => r[`${m}_${x}`] as number);
      const masukArr = arr.filter((r) => (r[`${m}_${x}_modal`] as number) > 0);
      const vm = masukArr.map((r) => r[`${m}_${x}`] as number);
      const s = ringkas(v), sm = ringkas(vm);
      const ci = bootCi(v);
      const modalRata = arr.reduce((a, r) => a + (r[`${m}_${x}_modal`] as number), 0) / Math.max(1, arr.length);
      const totModal = masukArr.reduce((a, r) => a + (r[`${m}_${x}_modal`] as number), 0);
      const perTerpakai = totModal > 0 ? vm.reduce((a, b) => a + b, 0) / totModal : NaN;
      log(`| ${m} | ${x} | ${masukArr.length} | ${(modalRata * 100).toFixed(0)} % | **${pct(s.mean)}** | [${pct(ci[0])}; ${pct(ci[1])}] | ${pct(s.median)} | ${Number.isFinite(sm.win) ? (sm.win * 100).toFixed(0) + " %" : "–"} | ${pct(s.tanpa2)} | ${pct(perTerpakai)} |`);
    }
    // selisih berpasangan zona − persen & zona − penuh (keluar sama)
    log("");
    log("| selisih berpasangan (kartu sama) | keluar | mean | CI90 |");
    log("|---|---|---:|---|");
    for (const x of KELUAR) for (const lawan of ["persen", "penuh"] as const) {
      const d = arr.map((r) => (r[`zona_${x}`] as number) - (r[`${lawan}_${x}`] as number));
      const ci = bootCi(d);
      log(`| zona − ${lawan} | ${x} | ${pct(ringkas(d).mean)} | [${pct(ci[0])}; ${pct(ci[1])}] |`);
    }
  }
  fs.writeFileSync(path.join(OUT, "ringkasan.md"), out.join("\n"));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) utama();
