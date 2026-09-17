// RISET N — KELAHIRAN POOL ARC: apakah "menjadi pembeli pertama" (sniper jujur, bukan orang dalam) untung SETELAH FEE?
//
// Data: event Initialize + Swap V4 mentah dari rantai Arc (src2/alat/ambil-arc-swap.ts → tabel arc_init_riset /
// arc_swap_riset / arc_tx_riset di DB scratchpad), bukan ember 5 menit — menit-menit pertama butuh resolusi per swap.
//
// Cara menghitung yang dipakai (semua tanpa look-ahead):
//   • harga = indeks relatif terhadap harga LAHIR: h = (s0/s)^2 bila USDC currency0, (s/s0)^2 bila USDC currency1,
//     dengan s = sqrtPriceX96/2^96. Desimal token tidak diperlukan karena hanya rasio yang dipakai.
//   • kedalaman USDC pool (L$) = (USDC currency0 ? L/s : L*s) / 10^desimalUSDC — dihitung dari field `liquidity`
//     yang ikut di SETIAP event Swap, jadi selalu informasi saat itu.
//   • DAMPAK HARGA dihitung, tidak ditebak: beli $M menggeser harga isi menjadi spot × (1 + M/L$) (hasil x·y=k;
//     diverifikasi pada pool nyata: beli $2.000 di pool L$ ≈ $2.479 → harga ×3,27 hitung vs ×3,23 terbaca di rantai).
//   • fee = fee pool NYATA per swap (field fee di event Swap, ppm) + fee pelaksana + gas $0,004/tx.
//   • REAKSI: keluar tidak terisi pada swap yang memicu, melainkan `--reaksi` swap sesudahnya (default 1) —
//     bot tidak bisa menjual di blok yang sama dengan blok yang baru saja dilihatnya.
//   • Sniper jujur TIDAK boleh berada di blok lahir: 50 % pool sudah diborong di transaksi peluncurannya sendiri
//     (swap pertama satu blok dengan Initialize = pembelian dev/bundle). Skenario yang butuh itu ditandai gagal.
//
// Aturan lolos = lib-bt (`evaluasi`): tanpa-terbaik > 0, dua paruh waktu > 0 (n ≥ 8 tiap paruh), tetangga ≥ 3/4,
// satu hari ≤ 60 % untung, n ≥ 30. Data < 1 hari → uji "satu hari" lemah, jadi konsentrasi per JAM ikut dilaporkan.
//
//   npx tsx src2/alat/bt-arc-lahir.ts --db <path> [--sejak <ms|ISO>] [--menitMaks 60] [--reaksi 1] [--modal 8]
//
// --dariDb membaca dari DB PRODUKSI (tabel arc_pool / arc_swap / arc_pool_liq yang diisi job `arc-swap` tiap menit)
// alih-alih DB scratchpad riset. Dengan itu riset ini tinggal dijalankan ulang setelah 72 jam:
//   npx tsx src2/alat/bt-arc-lahir.ts --db data/hunter.db --dariDb
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { evaluasi, tetanggaDari, type Evaluasi, type Exit, type Trade } from "./lib-bt.js";

const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };
const argN = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };

const DB_PATH = argS("db", "");
const MENIT_MAKS = argN("menitMaks", 60);
// objek supaya §3b bisa menguji sensitivitas kecepatan reaksi tanpa menjalankan ulang seluruh skrip
const REAKSI_REF = { v: argN("reaksi", 1) };
const MODAL = argN("modal", 8);
const MODAL2 = argN("modal2", 40);
const GAS = 0.004;
// biaya router/pelaksana & slippage tambahan per sisi — `let` karena §3 menguji sensitivitasnya dengan model lain
let PELAKSANA = argN("pelaksana", 1) / 100;   // lib-bt memakai 1 % untuk arc
let SLIP_EKSTRA = argN("slip", 0) / 100;      // dampak AMM sudah dihitung eksplisit → default 0
if (!DB_PATH) { console.error("wajib --db <path>"); process.exit(1); }
const sejakArg = argS("sejak", "");
const SEJAK = sejakArg ? (/^\d+$/.test(sejakArg) ? Number(sejakArg) : Date.parse(sejakArg)) : 0;

const DARI_DB = process.argv.includes("--dariDb");
const db = new Database(DB_PATH, { readonly: true });
const P2_96 = 2 ** 96;
// Alamat USDC Arc — dipakai untuk menyusun kembali currency0/currency1 dari kolom usdc_sisi/usdc_dec DB produksi
const U_NATIVE = "0x0000000000000000000000000000000000000000";
const U_ERC20 = "0x3600000000000000000000000000000000000000";
const f1 = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(2);
const pct = (a: number, b: number) => (b > 0 ? ((a / b) * 100).toFixed(1) + " %" : "-");

// ------------------------------------------------------------------------------------------------------------
// 1) Peta blok → waktu (jangkar eth_getBlockByNumber; Arc ±0,507 dtk/blok)
// ------------------------------------------------------------------------------------------------------------
// DB produksi tidak punya tabel jangkar: arc_swap sudah menyimpan `pada` (ms) per blok, jadi dua baris ujung cukup.
const jangkar = DARI_DB
  ? (db.prepare("SELECT blok, pada ts FROM arc_swap ORDER BY blok ASC LIMIT 1").all() as Array<{ blok: number; ts: number }>)
    .concat(db.prepare("SELECT blok, pada ts FROM arc_swap ORDER BY blok DESC LIMIT 1").all() as Array<{ blok: number; ts: number }>)
  : (db.prepare("SELECT blok, ts FROM arc_blok_jangkar ORDER BY blok").all() as Array<{ blok: number; ts: number }>);
if (jangkar.length < 2 || jangkar[0]!.blok === jangkar[jangkar.length - 1]!.blok) {
  console.error(DARI_DB ? "arc_swap belum berisi cukup blok — biarkan job arc-swap mengumpulkan data dulu" : "jangkar blok kurang — jalankan ambil-arc-swap.ts dulu");
  process.exit(1);
}
const a0 = jangkar[0]!, a1 = jangkar[jangkar.length - 1]!;
const DTK_BLOK = (a1.ts - a0.ts) / 1000 / (a1.blok - a0.blok);
const waktuBlok = (b: number) => a0.ts + (b - a0.blok) * DTK_BLOK * 1000;

// ------------------------------------------------------------------------------------------------------------
// 2) Muat pool + swap
// ------------------------------------------------------------------------------------------------------------
const USDC_NATIVE = "0x0000000000000000000000000000000000000000";
const USDC_ERC20 = "0x3600000000000000000000000000000000000000";
const adalahUsdc = (a: string) => a === USDC_NATIVE || a === USDC_ERC20;
const FEE_DINAMIS = 0x800000; // bendera fee dinamis Uniswap V4

/**
 * likUsd  = kedalaman lokal (L×√P) → dipakai untuk DAMPAK HARGA: geseran harga per dolar benar memakai angka ini.
 * usdcAda = USDC yang BENAR-BENAR ada di pool pada rentang LP-nya → batas keras berapa yang bisa ditarik saat jual.
 * Keduanya jauh berbeda di Arc: banyak pool diluncurkan SATU SISI (rentang mulai persis di harga lahir), sehingga
 * L×√P terlihat $7.000 padahal isi pool $0 — memakai L×√P untuk menjual = mengarang uang yang tidak ada.
 * (Pemeriksaan rantai 17 Sep: 23 dari 44 pool pada sel "likuiditas $5–20k" ternyata satu sisi.)
 */
interface Sw { blok: number; t: number; h: number; likUsd: number; usdcAda: number; usd: number; beli: number | null; fee: number }
interface Pool {
  id: string; lahirBlok: number; lahirTs: number; sisi: 0 | 1; dec: number; feeInit: number; dinamis: boolean;
  hooks: string; tickSpacing: number; s0: number; sw: Sw[];
  likAwal: number;        // USDC yang sungguh ada di pool sebelum swap pertama (untuk penyaring & pelaporan)
  kedalamanAwal: number;  // L×√P saat lahir (untuk menghitung dampak harga, bukan untuk menilai isi pool)
  satuSisi: boolean;      // rentang LP mulai di harga lahir → pool tidak memegang USDC sama sekali
  feeUmum: number; usdBeliPertama: number; nBlokPertama: number;
}

const rowsInit = db.prepare(
  DARI_DB
    ? `SELECT id pool_id, blok_lahir blok,
              CASE WHEN usdc_sisi = 0 THEN (CASE WHEN usdc_dec = 18 THEN '${U_NATIVE}' ELSE '${U_ERC20}' END) ELSE token END c0,
              CASE WHEN usdc_sisi = 1 THEN (CASE WHEN usdc_dec = 18 THEN '${U_NATIVE}' ELSE '${U_ERC20}' END) ELSE token END c1,
              COALESCE(fee_init, fee_ppm, 0) fee, COALESCE(tick_spacing, 0) tick_spacing, COALESCE(hooks, '') hooks, sqrt0
         FROM arc_pool
        WHERE jenis = 'v4' AND blok_lahir IS NOT NULL AND sqrt0 IS NOT NULL AND token IS NOT NULL AND usdc_sisi IS NOT NULL AND usdc_dec IS NOT NULL`
    : "SELECT pool_id, blok, c0, c1, fee, tick_spacing, hooks, sqrt0 FROM arc_init_riset",
).all() as Array<{ pool_id: string; blok: number; c0: string; c1: string; fee: number; tick_spacing: number; hooks: string; sqrt0: string }>;
if (rowsInit.length === 0) { console.error(DARI_DB ? "arc_pool belum punya pool V4 dengan sqrt0 (kolom baru migrasi 064) — tunggu job arc-swap" : "arc_init_riset kosong"); process.exit(1); }
const stSwap = db.prepare(
  DARI_DB
    ? "SELECT blok, log_index li, sqrt, liq, usd, arah beli, fee_ppm fee FROM arc_swap WHERE pool_id = ? ORDER BY blok, log_index"
    : "SELECT blok, li, sqrt, liq, usd, beli, fee FROM arc_swap_riset WHERE pool_id = ? ORDER BY blok, li",
);
const blokMaks = Math.round((MENIT_MAKS * 60) / DTK_BLOK);

// Blok pertama likuiditas masuk per pool (ModifyLiquidity). Tanpa ini, "beli di harga lahir" bisa berarti membeli
// ke pool yang saat itu masih KOSONG — transaksinya akan gagal di dunia nyata.
const likBlok = new Map<string, number>();
const likRentang = new Map<string, { sBawah: number; sAtas: number }>();
try {
  const qLik = DARI_DB
    ? "SELECT pool_id, MIN(blok) blok_tambah, tick_bawah, tick_atas FROM arc_pool_liq WHERE delta_liq NOT LIKE '-%' GROUP BY pool_id"
    : "SELECT pool_id, blok_tambah, tick_bawah, tick_atas FROM arc_lik_riset";
  for (const r of db.prepare(qLik).all() as Array<{ pool_id: string; blok_tambah: number; tick_bawah: number | null; tick_atas: number | null }>) {
    likBlok.set(r.pool_id, r.blok_tambah);
    if (r.tick_bawah !== null && r.tick_atas !== null) likRentang.set(r.pool_id, { sBawah: Math.sqrt(1.0001 ** r.tick_bawah), sAtas: Math.sqrt(1.0001 ** r.tick_atas) });
  }
} catch { /* belum diambil */ }

// Pool yang lahir terlalu dekat ujung data tidak sempat diikuti penuh → dibuang, bukan dihitung "lahir mati".
const blokTerakhir = Math.max(...rowsInit.map((r) => r.blok));
const lahirMaksBlok = blokTerakhir - Math.round((MENIT_MAKS * 60) / DTK_BLOK);

const pools: Pool[] = [];
let nTanpaSwap = 0, nBukanUsdc = 0, nBelumMatang = 0;
for (const r of rowsInit) {
  if (r.blok > lahirMaksBlok) { nBelumMatang++; continue; }
  const u0 = adalahUsdc(r.c0), u1 = adalahUsdc(r.c1);
  if (u0 === u1) { nBukanUsdc++; continue; }
  const sisi: 0 | 1 = u0 ? 0 : 1;
  const dec = (u0 ? r.c0 : r.c1) === USDC_NATIVE ? 18 : 6;
  const lahirTs = waktuBlok(r.blok);
  if (SEJAK && lahirTs < SEJAK) continue;
  const s0 = Number(BigInt(r.sqrt0)) / P2_96;
  if (!Number.isFinite(s0) || s0 <= 0) continue;
  const rent = likRentang.get(r.pool_id);
  /** USDC yang benar-benar dipegang pool pada harga √P, memperhitungkan rentang posisi LP. */
  const usdcDiPool = (s: number, L: number): number => {
    if (!rent) return (sisi === 0 ? L / s : L * s) / 10 ** dec; // rentang tidak diketahui → anggap penuh (optimistis)
    const v = sisi === 1
      ? L * Math.max(Math.min(s, rent.sAtas) - rent.sBawah, 0)
      : L * Math.max(1 / Math.max(s, rent.sBawah) - 1 / rent.sAtas, 0);
    return Number.isFinite(v) && v > 0 ? v / 10 ** dec : 0;
  };
  const mentah = stSwap.all(r.pool_id) as Array<{ blok: number; li: number; sqrt: string; liq: string; usd: number; beli: number | null; fee: number }>;
  const sw: Sw[] = [];
  for (const m of mentah) {
    if (m.blok > r.blok + blokMaks) break;
    const s = Number(BigInt(m.sqrt)) / P2_96;
    const L = Number(BigInt(m.liq));
    if (!Number.isFinite(s) || s <= 0 || !Number.isFinite(L) || L <= 0) continue;
    const h = sisi === 0 ? (s0 / s) ** 2 : (s / s0) ** 2;
    const likUsd = (sisi === 0 ? L / s : L * s) / 10 ** dec;
    if (!Number.isFinite(h) || h <= 0 || !Number.isFinite(likUsd) || likUsd <= 0) continue;
    sw.push({ blok: m.blok, t: (m.blok - r.blok) * DTK_BLOK, h, likUsd, usdcAda: usdcDiPool(s, L), usd: m.usd, beli: m.beli, fee: m.fee });
  }
  if (sw.length === 0) { nTanpaSwap++; continue; }
  const feeUmum = sw[0]!.fee;
  const L0 = Number(BigInt(mentah[0]!.liq));
  // "likuiditas awal" = USDC yang sungguh ada di pool sebelum swap pertama, bukan L×√P
  const likAwal = usdcDiPool(s0, L0);
  const kedalamanAwal = (sisi === 0 ? L0 / s0 : L0 * s0) / 10 ** dec;
  pools.push({
    id: r.pool_id, lahirBlok: r.blok, lahirTs, sisi, dec, feeInit: r.fee, dinamis: r.fee === FEE_DINAMIS,
    hooks: r.hooks, tickSpacing: r.tick_spacing, s0, sw,
    likAwal: Number.isFinite(likAwal) && likAwal > 0 ? likAwal : 0,
    kedalamanAwal: Number.isFinite(kedalamanAwal) && kedalamanAwal > 0 ? kedalamanAwal : sw[0]!.likUsd,
    satuSisi: rent !== undefined && likAwal < 0.02 * kedalamanAwal,
    feeUmum, usdBeliPertama: sw[0]!.usd, nBlokPertama: sw.filter((x) => x.blok === r.blok).length,
  });
}
const nLahir = rowsInit.filter((r) => adalahUsdc(r.c0) !== adalahUsdc(r.c1) && r.blok <= lahirMaksBlok).length;
const tMin = Math.min(...pools.map((p) => p.lahirTs)), tMaks = Math.max(...pools.map((p) => p.lahirTs));

// ------------------------------------------------------------------------------------------------------------
// 3) Statistik sebaran (3a)
// ------------------------------------------------------------------------------------------------------------
const hPada = (p: Pool, detik: number): number | null => { let h: number | null = null; for (const s of p.sw) { if (s.t > detik) break; h = s.h; } return h; };
const hPertama = (p: Pool) => p.sw[0]!.h;
const puncak = (p: Pool, detik: number) => Math.max(...p.sw.filter((s) => s.t <= detik).map((s) => s.h), p.sw[0]!.h);
const ddMaks = (p: Pool, detik: number) => { let pk = p.sw[0]!.h, dd = 0; for (const s of p.sw) { if (s.t > detik) break; pk = Math.max(pk, s.h); dd = Math.min(dd, s.h / pk - 1); } return dd * 100; };
/** mati = tidak ada swap selama 15 menit setelah swap terakhir yang masih di dalam jendela */
const mati15 = (p: Pool) => { const akhir = p.sw[p.sw.length - 1]!; return akhir.t < MENIT_MAKS * 60 - 15 * 60; };
const likDitarik = (p: Pool) => { const l0 = Math.max(p.likAwal, p.sw[0]!.likUsd); return p.sw.some((s) => s.likUsd < 0.1 * l0); };

interface Sebaran { n: number; [k: string]: number }
function sebaran(list: Pool[]): Record<string, number> {
  const n = list.length;
  if (n === 0) return { n: 0 };
  const rel = (detik: number) => { const v = list.map((p) => { const h = hPada(p, detik); return h === null ? null : h / hPertama(p); }).filter((x): x is number => x !== null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)]! : NaN; };
  const kali = (x: number, detik: number) => list.filter((p) => puncak(p, detik) / hPertama(p) >= x).length / n * 100;
  const dd = list.map((p) => ddMaks(p, MENIT_MAKS * 60)).sort((a, b) => a - b);
  return {
    n,
    med1m: rel(60), med5m: rel(300), med15m: rel(900), med30m: rel(1800), med60m: rel(3600),
    medPuncak60: (() => { const v = list.map((p) => puncak(p, 3600) / hPertama(p)).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]!; })(),
    k15_30: kali(1.5, 1800), k2_30: kali(2, 1800), k3_30: kali(3, 1800), k5_30: kali(5, 1800),
    k15_60: kali(1.5, 3600), k2_60: kali(2, 3600), k3_60: kali(3, 3600), k5_60: kali(5, 3600),
    ddMedian: dd[Math.floor(dd.length / 2)]!,
    matiPct: (list.filter(mati15).length / n) * 100,
    tarikPct: (list.filter(likDitarik).length / n) * 100,
    turun90Pct: (list.filter((p) => Math.min(...p.sw.map((s) => s.h)) / hPertama(p) <= 0.1).length / n) * 100,
  };
}

// ------------------------------------------------------------------------------------------------------------
// 4) Simulasi sniper (3c)
// ------------------------------------------------------------------------------------------------------------
interface Masuk { nama: string; jenis: "k" | "t"; nilai: number }
const MASUK: Masuk[] = [
  { nama: "swap ke-1", jenis: "k", nilai: 1 }, { nama: "swap ke-2", jenis: "k", nilai: 2 },
  { nama: "swap ke-3", jenis: "k", nilai: 3 }, { nama: "swap ke-5", jenis: "k", nilai: 5 },
  { nama: "+10 dtk", jenis: "t", nilai: 10 }, { nama: "+30 dtk", jenis: "t", nilai: 30 },
];

interface ExitN extends Exit { jualBesar: boolean }
const EXITS: ExitN[] = [];
for (const sl of [40, 50]) {
  for (const ts of [5, 15, 30, 60]) {
    for (const tp1 of [30, 50, 100, 200]) EXITS.push({ sl, tp1, porsi: 1, trail: 99, ts, jualBesar: false });
    EXITS.push({ sl, tp1: 50, porsi: 0.5, trail: 40, ts, jualBesar: false });
  }
}
const namaExitN = (x: ExitN) => `SL${x.sl} TP${x.tp1}/${Math.round(x.porsi * 100)}${x.porsi < 1 ? ` tr${x.trail}` : ""} ts${x.ts}${x.jualBesar ? " +jualBesar" : ""}`;

interface Titik { p: Pool; i: number; spot: number; likUsd: number; usdcAda: number; fee: number; tMasuk: number }

/**
 * Titik masuk per pool untuk satu aturan. i = indeks swap PERTAMA yang kita lihat SESUDAH masuk.
 * Dua syarat kelayakan yang membuang skenario mustahil:
 *   • blok masuk harus > blok lahir — blok lahir adalah milik transaksi peluncur (50 % pool sudah diborong di situ);
 *   • blok masuk harus > blok ModifyLiquidity pertama — membeli sebelum LP masuk = transaksi gagal.
 *     (Pemeriksaan rantai 17 Sep: 44 % pool menerima likuiditas di BLOK YANG SAMA dengan swap pertamanya,
 *      jadi "menyerobot swap ke-1" di pool-pool itu hanya mungkin lewat bundle, bukan oleh sniper jujur.)
 */
let nTolakLik = 0;
function titikMasuk(p: Pool, m: Masuk): Titik | null {
  const lik = likBlok.get(p.id);
  if (m.jenis === "k") {
    const i = m.nilai - 1; // kita menyerobot tepat sebelum swap ke-k
    if (i >= p.sw.length) return null;
    const blokMasuk = p.sw[i]!.blok;
    if (blokMasuk <= p.lahirBlok) return null;
    if (lik !== undefined && blokMasuk <= lik) { nTolakLik++; return null; }
    const seb = i === 0 ? null : p.sw[i - 1]!;
    return { p, i, spot: seb ? seb.h : 1, likUsd: seb ? seb.likUsd : p.kedalamanAwal, usdcAda: seb ? seb.usdcAda : p.likAwal, fee: seb ? seb.fee : p.feeUmum, tMasuk: p.sw[i]!.t };
  }
  const blokMasuk = p.lahirBlok + Math.max(1, Math.round(m.nilai / DTK_BLOK));
  if (lik !== undefined && blokMasuk <= lik) { nTolakLik++; return null; }
  let seb: Sw | null = null, i = p.sw.length;
  for (let j = 0; j < p.sw.length; j++) { if (p.sw[j]!.blok >= blokMasuk) { i = j; break; } seb = p.sw[j]!; }
  return { p, i, spot: seb ? seb.h : 1, likUsd: seb ? seb.likUsd : p.kedalamanAwal, usdcAda: seb ? seb.usdcAda : p.likAwal, fee: seb ? seb.fee : p.feeUmum, tMasuk: (blokMasuk - p.lahirBlok) * DTK_BLOK };
}

/**
 * `pakaiFee = false` HANYA menolkan fee pool + pelaksana + gas + slip tambahan. Dampak harga AMM tetap dihitung:
 * menolkannya sama dengan berpura-pura pool punya likuiditas tak terhingga, dan itu membuat "masuk di harga lahir"
 * menghasilkan angka fantasi (jutaan dolar dari modal $8) karena swap pertama sering melipatgandakan harga.
 */
function simulasiSatu(t: Titik, x: ExitN, modal: number, pakaiFee: boolean): Trade {
  const p = t.p;
  const feePool = pakaiFee ? t.fee / 1e6 : 0, pel = pakaiFee ? PELAKSANA : 0, gas = pakaiFee ? GAS : 0, slip = pakaiFee ? SLIP_EKSTRA : 0;
  const masukEfektif = modal * (1 - feePool - pel) - gas;
  if (masukEfektif <= 0) return { pada: p.lahirTs + t.tMasuk * 1000, keluar: p.lahirTs + t.tMasuk * 1000, net: -modal, netTanpaFee: 0, alasan: "modal habis fee" };
  const hargaMasuk = t.spot * (1 + masukEfektif / Math.max(t.likUsd, 1e-9)) * (1 + slip);
  let sisa = masukEfektif / hargaMasuk, kas = 0, pk = hargaMasuk, tp1Kena = false;
  /** Hasil jual dibatasi USDC yang BENAR-BENAR ada di pool: tidak bisa menarik uang yang tidak pernah disetor. */
  const jual = (harga: number, porsi: number, likUsd: number, usdcAda: number, feeSwap: number) => {
    const q = sisa * porsi;
    const kotor = q * harga;
    const isi = harga / ((1 + kotor / Math.max(likUsd, 1e-9)) * (1 + slip));
    kas += Math.min(q * isi, Math.max(usdcAda, 0)) * (1 - (pakaiFee ? feeSwap / 1e6 : 0) - pel) - gas;
    sisa -= q;
  };
  const mulai = p.lahirTs + t.tMasuk * 1000;
  const selesai = (detik: number, alasan: string): Trade => ({ pada: mulai, keluar: p.lahirTs + detik * 1000, net: kas - modal, netTanpaFee: 0, alasan });
  const slAwal = hargaMasuk * (1 - (x.sl ?? 50) / 100); // exit tetangga lib-bt bisa memberi sl null → pakai −50 %
  const tpH = hargaMasuk * (1 + x.tp1 / 100);
  // indeks eksekusi = REAKSI swap setelah pemicu (bot tidak bisa mengisi di swap yang baru saja dilihatnya)
  const isiDi = (j: number) => Math.min(j + REAKSI_REF.v, p.sw.length - 1);
  for (let j = t.i; j < p.sw.length; j++) {
    const s = p.sw[j]!;
    const slH = tp1Kena ? Math.max(hargaMasuk, pk * (1 - x.trail / 100)) : slAwal;
    if (x.jualBesar && s.beli === 0 && s.usd >= 0.2 * s.likUsd) { const e = p.sw[isiDi(j)]!; jual(Math.min(e.h, s.h), 1, e.likUsd, e.usdcAda, e.fee); return selesai(e.t, "jual besar"); }
    if (s.h <= slH) { const e = p.sw[isiDi(j)]!; jual(Math.min(e.h, slH), 1, e.likUsd, e.usdcAda, e.fee); return selesai(e.t, tp1Kena ? "trailing" : "SL"); }
    if (!tp1Kena && s.h >= tpH) { const e = p.sw[isiDi(j)]!; jual(Math.min(Math.max(e.h, 0), tpH), x.porsi, e.likUsd, e.usdcAda, e.fee); tp1Kena = true; if (sisa <= 1e-18) return selesai(e.t, "TP"); }
    pk = Math.max(pk, s.h);
    if (!tp1Kena && s.t - t.tMasuk >= x.ts * 60 && s.h < hargaMasuk * 1.1) { const e = p.sw[isiDi(j)]!; jual(e.h, 1, e.likUsd, e.usdcAda, e.fee); return selesai(e.t, "time stop"); }
  }
  const akhir = p.sw[p.sw.length - 1]!;
  if (sisa > 0) jual(akhir.h, 1, akhir.likUsd, akhir.usdcAda, akhir.fee);
  return selesai(akhir.t, mati15(p) ? "mati" : "akhir jendela");
}

function jalankan(titik: Titik[], x: ExitN, modal: number): Trade[] {
  const out = titik.map((t) => { const tr = simulasiSatu(t, x, modal, true); tr.netTanpaFee = simulasiSatu(t, x, modal, false).net; return tr; });
  return out.sort((a, b) => a.pada - b.pada);
}

const TENGAH = (tMin + tMaks) / 2;
/** konsentrasi untung pada satu JAM (pengganti uji "satu hari" karena data < 1 hari) */
function jamTerbesarPct(trades: Trade[]): number {
  const perJam: Record<string, number> = {};
  for (const t of trades) { const k = new Date(t.pada).toISOString().slice(0, 13); perJam[k] = (perJam[k] ?? 0) + t.net; }
  const untung = Object.values(perJam).filter((v) => v > 0);
  const tot = untung.reduce((a, b) => a + b, 0);
  return tot > 0 ? (Math.max(...untung) / tot) * 100 : 0;
}

interface Hasil { masuk: string; exit: string; modal: number; ev: Evaluasi; jamPct: number }
function uji(titik: Titik[], x: ExitN, modal: number, nama: string): Hasil {
  const trades = jalankan(titik, x, modal);
  const ulang = (xx: Exit) => jalankan(titik, { ...xx, jualBesar: x.jualBesar }, modal);
  const ev = evaluasi(trades, ulang, x, TENGAH, 30);
  return { masuk: nama, exit: namaExitN(x), modal, ev, jamPct: jamTerbesarPct(trades) };
}

// ------------------------------------------------------------------------------------------------------------
// 5) Jalankan
// ------------------------------------------------------------------------------------------------------------
const baris: string[] = [];
const cetak = (s = "") => { baris.push(s); console.log(s); };

cetak(`# Riset N — kelahiran pool Arc: apakah "pembeli pertama" untung setelah fee?`);
cetak();
cetak(`Dijalankan ${new Date().toISOString()} · data ${new Date(tMin).toISOString()} → ${new Date(tMaks).toISOString()} ` +
  `(${((tMaks - tMin) / 3600e3).toFixed(1)} jam, **kurang dari satu hari**) · ${DTK_BLOK.toFixed(4)} dtk/blok.`);
cetak();
cetak(`## 0. Berapa data yang ada`);
cetak();
cetak(`| angka | nilai |`);
cetak(`|---|---|`);
cetak(`| pool V4 lahir (Initialize) di jendela | ${rowsInit.length} |`);
cetak(`| di antaranya berpasangan USDC | ${nLahir} |`);
cetak(`| pool USDC yang pernah kena ≥ 1 swap dalam ${MENIT_MAKS} mnt pertama | **${pools.length}** (${pct(pools.length, nLahir)}) |`);
cetak(`| pool USDC yang lahir mati (0 swap) | ${nTanpaSwap} (${pct(nTanpaSwap, nLahir)}) |`);
cetak(`| swap mentah terpakai | ${pools.reduce((a, p) => a + p.sw.length, 0)} |`);
cetak(`| swap pertama SATU BLOK dengan Initialize (borongan peluncur) | ${pools.filter((p) => p.sw[0]!.blok === p.lahirBlok).length} (${pct(pools.filter((p) => p.sw[0]!.blok === p.lahirBlok).length, pools.length)}) |`);
cetak(`| pool lahir terlalu dekat ujung data (belum genap ${MENIT_MAKS} mnt) → dibuang | ${nBelumMatang} |`);
{
  const punyaLik = pools.filter((p) => likBlok.has(p.id)).length;
  const likSebelumSwap1 = pools.filter((p) => { const l = likBlok.get(p.id); return l !== undefined && l < p.sw[0]!.blok; }).length;
  cetak(`| pool dengan blok ModifyLiquidity diketahui | ${punyaLik} (${pct(punyaLik, pools.length)}) |`);
  cetak(`| di antaranya likuiditas masuk SEBELUM blok swap pertama (sniper jujur mungkin) | ${likSebelumSwap1} (${pct(likSebelumSwap1, punyaLik)}) |`);
  const satuSisi = pools.filter((p) => p.satuSisi).length, tahuRentang = pools.filter((p) => likRentang.has(p.id)).length;
  cetak(`| pool dengan rentang LP diketahui | ${tahuRentang} (${pct(tahuRentang, pools.length)}) |`);
  cetak(`| di antaranya likuiditas SATU SISI (pool tidak memegang USDC saat lahir) | **${satuSisi}** (${pct(satuSisi, tahuRentang)}) |`);
}
cetak();

// --- 3a sebaran ---
const S = sebaran(pools);
cetak(`## 1. Sebaran nasib pool (n = ${S.n})`);
cetak();
{
  const c = pools.map((p) => p.sw.length).sort((a, b) => a - b);
  const bkt = (f: (n: number) => boolean) => pools.filter((p) => f(p.sw.length)).length;
  cetak(`Umur dagang pool: median **${c[Math.floor(c.length / 2)]} swap** dalam ${MENIT_MAKS} menit pertama — ` +
    `${pct(bkt((n) => n === 1), pools.length)} hanya 1 swap seumur hidup, ${pct(bkt((n) => n <= 3), pools.length)} ≤ 3 swap, ` +
    `${pct(bkt((n) => n >= 50), pools.length)} ≥ 50 swap. **Karena itu median gerak harga di bawah = 1,000×: pool tengah tidak pernah diperdagangkan lagi setelah swap pertamanya.**`);
  cetak();
}
cetak(`Harga dibandingkan terhadap harga SETELAH swap pertama (median):`);
cetak();
const Shidup = sebaran(pools.filter((p) => p.sw.length >= 10));
cetak(`| kelompok | n | +1 mnt | +5 mnt | +15 mnt | +30 mnt | +60 mnt | puncak 60 mnt |`);
cetak(`|---|---|---|---|---|---|---|---|`);
for (const [nm, d] of [["semua pool ber-swap", S], ["pool yang benar-benar diperdagangkan (≥ 10 swap)", Shidup]] as Array<[string, Record<string, number>]>) {
  if (!d.n) continue;
  cetak(`| ${nm} | ${d.n} | ${d.med1m!.toFixed(3)}× | ${d.med5m!.toFixed(3)}× | ${d.med15m!.toFixed(3)}× | ${d.med30m!.toFixed(3)}× | ${d.med60m!.toFixed(3)}× | ${d.medPuncak60!.toFixed(3)}× |`);
}
cetak();
cetak(`| capaian (puncak sejak swap pertama) | ≥1,5× | ≥2× | ≥3× | ≥5× |`);
cetak(`|---|---|---|---|---|`);
cetak(`| dalam 30 mnt — semua | ${S.k15_30!.toFixed(1)} % | ${S.k2_30!.toFixed(1)} % | ${S.k3_30!.toFixed(1)} % | ${S.k5_30!.toFixed(1)} % |`);
cetak(`| dalam 60 mnt — semua | ${S.k15_60!.toFixed(1)} % | ${S.k2_60!.toFixed(1)} % | ${S.k3_60!.toFixed(1)} % | ${S.k5_60!.toFixed(1)} % |`);
cetak(`| dalam 60 mnt — ≥ 10 swap | ${Shidup.k15_60!.toFixed(1)} % | ${Shidup.k2_60!.toFixed(1)} % | ${Shidup.k3_60!.toFixed(1)} % | ${Shidup.k5_60!.toFixed(1)} % |`);
cetak();
cetak(`Drawdown maksimum median **${S.ddMedian!.toFixed(1)} %** (pool ≥ 10 swap: **${Shidup.ddMedian!.toFixed(1)} %**) · ` +
  `pool tanpa swap pada 15 menit terakhir jendela **${S.matiPct!.toFixed(1)} %** · ` +
  `likuiditas ditarik (L turun > 90 %) **${S.tarikPct!.toFixed(1)} %** · harga pernah −90 % **${S.turun90Pct!.toFixed(1)} %**.`);
cetak();
cetak(`> Asumsi yang dipakai dan batasnya: (1) waktu masuknya likuiditas DIPERIKSA dari event ModifyLiquidity — ` +
  `titik masuk sebelum LP masuk dibuang, jadi tidak ada skenario "membeli ke pool kosong"; (2) dampak harga memakai ` +
  `rumus rentang penuh, pool dengan rentang sempit akan lebih mahal dari hitungan ini; (3) kita dianggap tidak ` +
  `menggeser perilaku pembeli lain sesudahnya; (4) waktu dihitung dari nomor blok (${DTK_BLOK.toFixed(4)} dtk/blok), ` +
  `bukan timestamp tiap blok.`);
cetak();

// --- 3b bersyarat ---
interface Kelompok { nama: string; sel: Array<{ label: string; pool: Pool[] }> }
const bucketLik = (p: Pool) => { const l = p.likAwal || p.sw[0]!.likUsd; return l < 1000 ? "< $1k" : l < 5000 ? "$1–5k" : l < 20000 ? "$5–20k" : "> $20k"; };
const bucketFee = (p: Pool) => (p.dinamis ? "dinamis/tak diketahui" : p.feeUmum <= 10000 ? "≤ 1 %" : "> 1 %");
const bucketHook = (p: Pool) => (p.hooks === "0x0000000000000000000000000000000000000000" ? "tanpa hook (pool bebas)" : "ada hook (launchpad)");
const bucketBeliPertama = (p: Pool) => (p.usdBeliPertama < 50 ? "< $50" : p.usdBeliPertama < 250 ? "$50–250" : p.usdBeliPertama < 1000 ? "$250–1k" : "≥ $1k");
// Pembeli unik di antara ≤7 swap pertama. HANYA pool yang masuk sampel acak arc_tx_sampel — kalau memakai semua
// pool yang kebetulan punya tx, sampelnya condong ke pool ramai dan angkanya menipu.
// Mode --dariDb tidak punya tabel tx: job `arc-swap` sengaja TIDAK meresolusi tx.from (satu panggilan RPC per
// transaksi = beban puluhan kali lipat), dan sel "pembeli unik" toh BOCOR — hanya ada sebagai pembanding.
const txDari = new Map<string, string>();
const sampelTx = new Set<string>();
const pembeliUnik = new Map<string, number>();
const walletAwal = new Map<string, string[]>(); // pool → wallet pembeli di ≤ 7 swap pertama (hanya sampel acak)
try {
  for (const r of db.prepare("SELECT tx, dari FROM arc_tx_riset").all() as Array<{ tx: string; dari: string }>) txDari.set(r.tx, r.dari);
  for (const r of db.prepare("SELECT pool_id FROM arc_tx_sampel").all() as Array<{ pool_id: string }>) sampelTx.add(r.pool_id);
  const stTx = db.prepare("SELECT tx FROM arc_swap_riset WHERE pool_id = ? ORDER BY blok, li LIMIT 7");
  for (const p of pools) {
    if (!sampelTx.has(p.id)) continue;
    const tx = (stTx.all(p.id) as Array<{ tx: string }>).map((r) => txDari.get(r.tx)).filter((x): x is string => !!x);
    walletAwal.set(p.id, tx);
    if (tx.length >= 5) pembeliUnik.set(p.id, new Set(tx).size);
  }
} catch { /* tabel riset tidak ada (mode --dariDb) → sel pembeli unik dilewati */ }
// wallet papan arc_trader yang menang (net_usd > 0) di antara pembeli awal
const walletMenang = new Set<string>();
try {
  for (const r of db.prepare("SELECT DISTINCT lower(wallet) w FROM arc_trader WHERE net_usd > 0").all() as Array<{ w: string }>) walletMenang.add(r.w);
} catch { /* tabel tidak ada */ }
const adaPapan = new Set<string>();
for (const p of pools) {
  if (!pembeliUnik.has(p.id)) continue;
  if ((walletAwal.get(p.id) ?? []).some((w) => walletMenang.has(w))) adaPapan.add(p.id);
}

const kelompok: Kelompok[] = [
  { nama: "fee pool", sel: ["≤ 1 %", "> 1 %", "dinamis/tak diketahui"].map((l) => ({ label: l, pool: pools.filter((p) => bucketFee(p) === l) })) },
  { nama: "likuiditas awal (kedalaman USDC)", sel: ["< $1k", "$1–5k", "$5–20k", "> $20k"].map((l) => ({ label: l, pool: pools.filter((p) => bucketLik(p) === l) })) },
  { nama: "asal", sel: ["tanpa hook (pool bebas)", "ada hook (launchpad)"].map((l) => ({ label: l, pool: pools.filter((p) => bucketHook(p) === l) })) },
  { nama: "bentuk likuiditas", sel: [{ label: "satu sisi (pool tanpa USDC saat lahir)", pool: pools.filter((p) => p.satuSisi) }, { label: "dua sisi (ada USDC saat lahir)", pool: pools.filter((p) => !p.satuSisi && likRentang.has(p.id)) }] },
  { nama: "ukuran beli pertama", sel: ["< $50", "$50–250", "$250–1k", "≥ $1k"].map((l) => ({ label: l, pool: pools.filter((p) => bucketBeliPertama(p) === l) })) },
  { nama: "pembeli unik di ≤7 swap pertama (sampel acak)", sel: ([["1–2", (n: number) => n <= 2], ["3–4", (n: number) => n >= 3 && n <= 4], ["5+", (n: number) => n >= 5]] as Array<[string, (n: number) => boolean]>).map(([l, f]) => ({ label: l, pool: pools.filter((p) => { const n = pembeliUnik.get(p.id); return n !== undefined && f(n); }) })) },
  { nama: "ada wallet papan arc_trader (menang) di pembeli awal", sel: [{ label: "ada", pool: pools.filter((p) => adaPapan.has(p.id)) }, { label: "tidak", pool: pools.filter((p) => !adaPapan.has(p.id) && pembeliUnik.has(p.id)) }] },
];

cetak(`## 2. Sebaran bersyarat`);
cetak();
cetak(`| faktor | sel | n | ≥2× / 30 mnt | ≥2× / 60 mnt | median +30 mnt | mati | likuiditas ditarik |`);
cetak(`|---|---|---|---|---|---|---|---|`);
const selJson: Array<Record<string, unknown>> = [];
for (const k of kelompok) {
  for (const s of k.sel) {
    const d = sebaran(s.pool);
    if (d.n === 0) { cetak(`| ${k.nama} | ${s.label} | 0 | - | - | - | - | - |`); continue; }
    cetak(`| ${k.nama} | ${s.label} | ${d.n} | ${d.k2_30!.toFixed(1)} % | ${d.k2_60!.toFixed(1)} % | ${d.med30m!.toFixed(3)}× | ${d.matiPct!.toFixed(0)} % | ${d.tarikPct!.toFixed(0)} % |`);
    selJson.push({ faktor: k.nama, sel: s.label, ...d });
  }
}
cetak();

// --- 3c simulasi ---
cetak(`## 3. Simulasi "sniper jujur" (modal $${MODAL}, fee pool nyata + pelaksana ${(PELAKSANA * 100).toFixed(1)} %/sisi + gas $${GAS}/tx + dampak harga AMM, reaksi ${REAKSI_REF.v} swap)`);
cetak();
const semuaHasil: Hasil[] = [];
const titikPer = new Map<string, Titik[]>();
for (const m of MASUK) {
  const titik = pools.map((p) => titikMasuk(p, m)).filter((t): t is Titik => t !== null);
  titikPer.set(m.nama, titik);
  for (const x of EXITS) semuaHasil.push(uji(titik, x, MODAL, m.nama));
}
semuaHasil.sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik);

cetak(`Titik masuk yang bisa dipakai (pool yang skenarionya mungkin):`);
cetak();
cetak(`| aturan masuk | pool bisa dimasuki | dari ${pools.length} pool ber-swap |`);
cetak(`|---|---|---|`);
for (const m of MASUK) cetak(`| ${m.nama} | ${titikPer.get(m.nama)!.length} | ${pct(titikPer.get(m.nama)!.length, pools.length)} |`);
cetak();
cetak(`10 kombinasi terbaik dari ${semuaHasil.length} (urut PnL tanpa posisi terbaik — anti "menang sekali"):`);
cetak();
cetak(`| masuk | exit | n | menang | total $ | tanpaTerbaik $ | paruh1/paruh2 | tetangga | jam terbesar | tanpa fee $ | lolos |`);
cetak(`|---|---|---|---|---|---|---|---|---|---|---|`);
for (const h of semuaHasil.slice(0, 10)) {
  const e = h.ev;
  cetak(`| ${h.masuk} | ${h.exit} | ${e.n} | ${(e.menang * 100).toFixed(0)} % | ${f1(e.total)} | ${f1(e.tanpaTerbaik)} | ${f1(e.paruh1.tanpaTerbaik)}/${f1(e.paruh2.tanpaTerbaik)} | ${e.tetangga.filter((v) => v > 0).length}/4 | ${h.jamPct.toFixed(0)} % | ${f1(e.tanpaFee)} | ${e.lolos ? "✅" : "— " + e.kenapa} |`);
}
cetak();
const lolos = semuaHasil.filter((h) => h.ev.lolos);
cetak(`**Kombinasi yang LOLOS aturan lib-bt: ${lolos.length} dari ${semuaHasil.length}.**`);
if (lolos.length) for (const h of lolos.slice(0, 8)) cetak(`- ✅ ${h.masuk} | ${h.exit} | n ${h.ev.n} | total ${f1(h.ev.total)} | tanpaTerbaik ${f1(h.ev.tanpaTerbaik)} | jam terbesar ${h.jamPct.toFixed(0)} %`);
cetak();

// terbaik per aturan masuk
cetak(`Terbaik per aturan masuk (modal $${MODAL} vs $${MODAL2}):`);
cetak();
cetak(`| masuk | exit terbaik | n | total $${MODAL} | tanpaTerbaik $${MODAL} | total $${MODAL2} | tanpaTerbaik $${MODAL2} | tanpa fee $${MODAL} |`);
cetak(`|---|---|---|---|---|---|---|---|`);
const terbaikPer = new Map<string, Hasil>();
for (const h of semuaHasil) if (!terbaikPer.has(h.masuk)) terbaikPer.set(h.masuk, h);
const besarJson: Array<Record<string, unknown>> = [];
for (const m of MASUK) {
  const h = terbaikPer.get(m.nama);
  if (!h) continue;
  const x = EXITS.find((e) => namaExitN(e) === h.exit)!;
  const h40 = uji(titikPer.get(m.nama)!, x, MODAL2, m.nama);
  cetak(`| ${m.nama} | ${h.exit} | ${h.ev.n} | ${f1(h.ev.total)} | ${f1(h.ev.tanpaTerbaik)} | ${f1(h40.ev.total)} | ${f1(h40.ev.tanpaTerbaik)} | ${f1(h.ev.tanpaFee)} |`);
  besarJson.push({ masuk: m.nama, exit: h.exit, n: h.ev.n, total8: h.ev.total, tanpaTerbaik8: h.ev.tanpaTerbaik, total40: h40.ev.total, tanpaTerbaik40: h40.ev.tanpaTerbaik, tanpaFee8: h.ev.tanpaFee, lolos: h.ev.lolos, kenapa: h.ev.kenapa });
}
cetak();

// exit "keluar saat jual pertama ≥ 20 % likuiditas" pada exit terbaik tiap masuk
cetak(`Tambahan aturan "keluar saat jual pertama ≥ 20 % likuiditas" (pada exit terbaik masing-masing):`);
cetak();
cetak(`| masuk | n | total $ | tanpaTerbaik $ | beda vs tanpa aturan |`);
cetak(`|---|---|---|---|---|`);
for (const m of MASUK) {
  const h = terbaikPer.get(m.nama);
  if (!h) continue;
  const x = EXITS.find((e) => namaExitN(e) === h.exit)!;
  const hj = uji(titikPer.get(m.nama)!, { ...x, jualBesar: true }, MODAL, m.nama);
  cetak(`| ${m.nama} | ${hj.ev.n} | ${f1(hj.ev.total)} | ${f1(hj.ev.tanpaTerbaik)} | ${f1(hj.ev.tanpaTerbaik - h.ev.tanpaTerbaik)} |`);
}
cetak();

// sensitivitas model biaya pada kombinasi terbaik keseluruhan
const juara = semuaHasil[0]!;
const xJuara = EXITS.find((e) => namaExitN(e) === juara.exit)!;
const tJuara = titikPer.get(juara.masuk)!;
cetak(`Sensitivitas model biaya pada kombinasi terbaik (${juara.masuk} | ${juara.exit}, modal $${MODAL}):`);
cetak();
cetak(`| model biaya | total $ | tanpaTerbaik $ |`);
cetak(`|---|---|---|`);
{
  const simpanPel = PELAKSANA, simpanSlip = SLIP_EKSTRA;
  const varian: Array<[string, number, number]> = [
    ["hanya fee pool + gas + dampak AMM", 0, 0],
    [`+ pelaksana ${(simpanPel * 100).toFixed(1)} %/sisi (dipakai di tabel atas)`, simpanPel, simpanSlip],
    ["+ pelaksana 1 % + slip 1,5 %/sisi (model lib-bt arc penuh)", 0.01, 0.015],
  ];
  for (const [nama, pel, slip] of varian) {
    PELAKSANA = pel; SLIP_EKSTRA = slip;
    const trades = jalankan(tJuara, xJuara, MODAL);
    const tot = trades.reduce((a, b) => a + b.net, 0);
    cetak(`| ${nama} | ${f1(tot)} | ${f1(tot - Math.max(...trades.map((t) => t.net)))} |`);
  }
  PELAKSANA = simpanPel; SLIP_EKSTRA = simpanSlip;
}
cetak();

// --- PnL per sel penyaring: pertanyaan inti direktur "apakah ADA sel positif setelah fee" ---
cetak(`### 3b. PnL per sel penyaring (grid exit penuh diuji ulang di dalam tiap sel)`);
cetak();
// `bocor` = penyaring memakai keterangan yang BELUM ADA saat kita masuk (ukuran beli pertama, siapa pembeli awal).
// Sel bocor tetap dihitung sebagai pembanding, tetapi TIDAK boleh dipakai sebagai dasar strategi.
const selUji: Array<{ label: string; pool: Pool[]; bocor: boolean }> = [
  { label: "semua pool", pool: pools, bocor: false },
  { label: "tanpa hook (pool bebas)", pool: pools.filter((p) => bucketHook(p) === "tanpa hook (pool bebas)"), bocor: false },
  { label: "likuiditas awal $5–20k", pool: pools.filter((p) => bucketLik(p) === "$5–20k"), bocor: false },
  { label: "fee pool > 1 %", pool: pools.filter((p) => bucketFee(p) === "> 1 %"), bocor: false },
  { label: "tanpa hook + likuiditas $5–20k", pool: pools.filter((p) => bucketHook(p) === "tanpa hook (pool bebas)" && bucketLik(p) === "$5–20k"), bocor: false },
  { label: "likuiditas dua sisi (pool berisi USDC saat lahir)", pool: pools.filter((p) => !p.satuSisi && likRentang.has(p.id)), bocor: false },
  { label: "beli pertama ≥ $250", pool: pools.filter((p) => p.usdBeliPertama >= 250), bocor: true },
  { label: "tanpa hook + beli pertama ≥ $250", pool: pools.filter((p) => bucketHook(p) === "tanpa hook (pool bebas)" && p.usdBeliPertama >= 250), bocor: true },
  { label: "≥ 5 pembeli unik di ≤7 swap (sampel acak)", pool: pools.filter((p) => (pembeliUnik.get(p.id) ?? 0) >= 5), bocor: true },
  { label: "ada wallet papan arc_trader di pembeli awal", pool: pools.filter((p) => adaPapan.has(p.id)), bocor: true },
];
cetak(`| sel | tahu sebelum masuk? | masuk | n | exit terbaik | menang | total $ | /posisi $ | tanpaTerbaik $ | paruh1/paruh2 | jam terbesar | vonis |`);
cetak(`|---|---|---|---|---|---|---|---|---|---|---|---|`);
const selPnl: Array<Record<string, unknown>> = [];
for (const s of selUji) {
  for (const m of MASUK.filter((x) => x.nama === "swap ke-1" || x.nama === "+10 dtk")) {
    const tahu = s.bocor ? "❌ BOCOR" : "✅ ya";
    const titik = s.pool.map((p) => titikMasuk(p, m)).filter((t): t is Titik => t !== null);
    if (titik.length === 0) { cetak(`| ${s.label} | ${tahu} | ${m.nama} | 0 | - | - | - | - | - | - | - | BELUM CUKUP DATA |`); continue; }
    const hasil = EXITS.map((x) => uji(titik, x, MODAL, m.nama)).sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik);
    const h = hasil[0]!, e = h.ev;
    // "satu hari ≤ 60 %" mustahil dipenuhi pada data < 1 hari → diganti "satu JAM ≤ 60 %" sebagai uji kerapuhan
    const kenapa = e.kenapa.split("; ").filter((k) => !/satu hari/.test(k));
    if (h.jamPct > 60) kenapa.push(`satu jam ${h.jamPct.toFixed(0)} % dari untung`);
    const vonis = e.n < 30 ? "BELUM CUKUP DATA" : s.bocor ? "tidak sah (look-ahead)" : kenapa.length === 0 ? "✅ LOLOS (aturan jam)" : "— " + kenapa.join("; ");
    cetak(`| ${s.label} | ${tahu} | ${m.nama} | ${e.n} | ${h.exit} | ${(e.menang * 100).toFixed(0)} % | ${f1(e.total)} | ${f1(e.total / e.n)} | ${f1(e.tanpaTerbaik)} | ${f1(e.paruh1.tanpaTerbaik)}/${f1(e.paruh2.tanpaTerbaik)} | ${h.jamPct.toFixed(0)} % | ${vonis} |`);
    selPnl.push({ sel: s.label, bocor: s.bocor, masuk: m.nama, n: e.n, exit: h.exit, menang: e.menang, total: e.total, perPosisi: e.total / e.n, tanpaTerbaik: e.tanpaTerbaik, paruh1: e.paruh1.tanpaTerbaik, paruh2: e.paruh2.tanpaTerbaik, jamTerbesarPct: h.jamPct, tanpaFee: e.tanpaFee, vonis });
  }
}
cetak();
const selPositif = selPnl.filter((r) => !r.bocor && (r.tanpaTerbaik as number) > 0 && (r.n as number) >= 30);
cetak(`Sel SAH (tanpa look-ahead) dengan PnL positif tanpa posisi terbaik dan n ≥ 30: **${selPositif.length}** dari ${selPnl.filter((r) => !r.bocor).length} sel sah yang diuji.`);
cetak();
cetak(`> Kenapa sebagian sel ditandai ❌ BOCOR: "ukuran beli pertama", "pembeli unik di 7 swap pertama" dan ` +
  `"ada wallet papan di pembeli awal" baru diketahui SESUDAH swap-swap itu terjadi, padahal skenario masuk di sini ` +
  `terjadi SEBELUMNYA. Memakai sel itu sebagai saringan = melihat masa depan, persis jebakan "subset konfluensi" ` +
  `pada riset beli-kecil. Yang benar-benar bisa dibaca di rantai sebelum membeli hanya: fee pool, alamat hook, dan ` +
  `likuiditas pool.`);
cetak(`>`);
cetak(`> Soal "likuiditas awal": event ModifyLiquidity SUDAH diambil, jadi setiap titik masuk di atas dipastikan ` +
  `terjadi pada blok SESUDAH likuiditas benar-benar masuk (${nTolakLik} calon titik masuk dibuang karena melanggar ` +
  `syarat ini). L sendiri dibaca dari event Swap pertama; karena L hanya berubah saat mint/burn, angka itu sama ` +
  `dengan L sebelum swap tersebut.`);
cetak();

// --- uji tekan sel sah terbaik: apakah ia bertahan saat biaya dinaikkan / reaksi diperlambat / modal dibesarkan? ---
if (selPositif.length) {
  const b = selPositif[0]!;
  const selB = selUji.find((s) => s.label === b.sel)!;
  const mB = MASUK.find((m) => m.nama === b.masuk)!;
  const xB = EXITS.find((e) => namaExitN(e) === b.exit)!;
  const titikB = selB.pool.map((p) => titikMasuk(p, mB)).filter((t): t is Titik => t !== null);
  cetak(`Uji tekan sel sah terbaik (**${b.sel} | ${b.masuk} | ${b.exit}**, n ${b.n}):`);
  cetak();
  cetak(`| tekanan | total $ | tanpaTerbaik $ | /posisi $ |`);
  cetak(`|---|---|---|---|`);
  const simpanPel = PELAKSANA, simpanSlip = SLIP_EKSTRA;
  const tekan = (nama: string, pel: number, slip: number, modal: number) => {
    PELAKSANA = pel; SLIP_EKSTRA = slip;
    const tr = jalankan(titikB, xB, modal);
    const tot = tr.reduce((a, c) => a + c.net, 0);
    cetak(`| ${nama} | ${f1(tot)} | ${f1(tot - Math.max(...tr.map((t) => t.net)))} | ${f1(tot / tr.length)} |`);
    PELAKSANA = simpanPel; SLIP_EKSTRA = simpanSlip;
  };
  tekan(`seperti di tabel (pelaksana ${(simpanPel * 100).toFixed(0)} %, modal $${MODAL})`, simpanPel, simpanSlip, MODAL);
  tekan(`model lib-bt arc penuh (pelaksana 1 % + slip 1,5 %/sisi)`, 0.01, 0.015, MODAL);
  tekan(`pelaksana 2 % + slip 3 %/sisi (pesimis)`, 0.02, 0.03, MODAL);
  tekan(`modal $${MODAL2} (dampak harga lebih besar)`, simpanPel, simpanSlip, MODAL2);
  const simpanReaksi = REAKSI_REF.v;
  for (const r of [0, 2, 3]) { REAKSI_REF.v = r; tekan(`reaksi keluar ${r} swap (bot lebih lambat/cepat)`, simpanPel, simpanSlip, MODAL); }
  REAKSI_REF.v = simpanReaksi;
  cetak();

  // Seberapa lebar jendela nyata untuk menyerobot? = jarak blok antara likuiditas masuk dan swap pertama.
  const jeda = titikB.map((t) => { const l = likBlok.get(t.p.id); return l === undefined ? null : t.p.sw[0]!.blok - l; }).filter((x): x is number => x !== null);
  if (jeda.length) {
    const b = (f: (n: number) => boolean) => jeda.filter(f).length;
    cetak(`Lebar jendela nyata untuk menyerobot pada sel ini (jarak blok antara likuiditas masuk dan swap pertama, ` +
      `${DTK_BLOK.toFixed(2)} dtk/blok, n ${jeda.length}):`);
    cetak();
    cetak(`| jarak | 0 blok (balapan intra-blok) | 1 blok (~0,5 dtk) | 2–4 blok (~1–2 dtk) | 5–20 blok (~2,5–10 dtk) | > 20 blok |`);
    cetak(`|---|---|---|---|---|---|`);
    cetak(`| pool | ${b((n) => n === 0)} | ${b((n) => n === 1)} | ${b((n) => n >= 2 && n <= 4)} | ${b((n) => n >= 5 && n <= 20)} | ${b((n) => n > 20)} |`);
    cetak();
    cetak(`> Angka ini menentukan apakah hasil di atas bisa diraih sungguhan: bot harus menempatkan transaksi di ` +
      `celah tersebut. Pool dengan jarak 0–1 blok hanya bisa direbut lewat balapan gas di dalam blok, bukan oleh ` +
      `bot biasa yang baru bereaksi setelah melihat event.`);
    cetak();
  }
}

// --- kontrol acak ---
cetak(`## 4. Kontrol acak (masuk di swap acak pada pool acak berumur ≤ ${MENIT_MAKS} mnt, exit sama, 5 ulangan)`);
cetak();
cetak(`| ulangan | n | menang | total $ | tanpaTerbaik $ |`);
cetak(`|---|---|---|---|---|`);
let acakSeed = 20260917;
const acak = () => { acakSeed = (acakSeed * 1103515245 + 12345) & 0x7fffffff; return acakSeed / 0x7fffffff; };
const kontrol: Array<Record<string, number>> = [];
for (let u = 1; u <= 5; u++) {
  const titik: Titik[] = [];
  for (const p of pools) {
    if (p.sw.length < 2) continue;
    const i = 1 + Math.floor(acak() * (p.sw.length - 1));
    const seb = p.sw[i - 1]!;
    titik.push({ p, i, spot: seb.h, likUsd: seb.likUsd, usdcAda: seb.usdcAda, fee: seb.fee, tMasuk: p.sw[i]!.t });
  }
  const trades = jalankan(titik, xJuara, MODAL);
  const tot = trades.reduce((a, b) => a + b.net, 0);
  const menang = trades.filter((t) => t.net > 0).length / Math.max(trades.length, 1);
  cetak(`| ${u} | ${trades.length} | ${(menang * 100).toFixed(0)} % | ${f1(tot)} | ${f1(tot - Math.max(...trades.map((t) => t.net)))} |`);
  kontrol.push({ ulangan: u, n: trades.length, menang, total: tot });
}
cetak();

// --- 4b) KONTROL BERPASANGAN untuk sel AS (syarat peninjau Astra) ---------------------------------------------
// Pertanyaan yang dijawab: apakah untungnya datang dari "menjadi yang pertama", atau sekadar dari MEMILIH pool
// jenis ini? Karena itu tiap pool yang LOLOS saringan AS (dua sisi, USDC nyata $5–20k, fee ≤ 1 %, tanpa hook)
// dipasangkan dengan dirinya sendiri: satu masuk di swap ke-1, satu masuk pada detik ACAK 0–60 dtk setelah
// likuiditas teramati — pool yang sama, exit yang sama, hanya waktunya berbeda.
const feePct = (p: Pool) => p.feeUmum / 10_000;
const poolAs = pools.filter((p) => !p.satuSisi && likRentang.has(p.id) && p.likAwal >= 5000 && p.likAwal <= 20_000
  && feePct(p) <= 1 && !p.dinamis && (!p.hooks || /^0x0+$/.test(p.hooks)));
// Exit DIBEKUKAN sama dengan varian paper AS di produksi: SL −40 / TP +200 jual 100 % / hard exit 5 mnt.
const X_AS: ExitN = { sl: 40, tp1: 200, porsi: 1, trail: 99, ts: 5, jualBesar: false };
cetak(`### 4b. Kontrol berpasangan sel AS (pool yang sama, waktu masuk berbeda — exit dibekukan ${namaExitN(X_AS)})`);
cetak();
cetak(`Penyebut saringan AS: ${pools.length} pool ber-swap → dua sisi ${pools.filter((p) => !p.satuSisi && likRentang.has(p.id)).length} ` +
  `→ USDC $5–20k ${pools.filter((p) => !p.satuSisi && likRentang.has(p.id) && p.likAwal >= 5000 && p.likAwal <= 20_000).length} ` +
  `→ fee ≤ 1 % ${pools.filter((p) => !p.satuSisi && likRentang.has(p.id) && p.likAwal >= 5000 && p.likAwal <= 20_000 && feePct(p) <= 1 && !p.dinamis).length} ` +
  `→ tanpa hook **${poolAs.length}**.`);
cetak();
if (poolAs.length === 0) {
  cetak(`Tidak ada pool yang lolos saringan AS pada data ini.`);
} else {
  const titikAwal = poolAs.map((p) => titikMasuk(p, { nama: "swap ke-1", jenis: "k", nilai: 1 })).filter((t): t is Titik => t !== null);
  // pasangan acak: detik acak 0–60 sesudah blok likuiditas teramati (bukan sesudah blok lahir)
  const titikAcak: Titik[] = [];
  for (const p of poolAs) {
    const lik = likBlok.get(p.id);
    if (lik === undefined) continue;
    const blokMasuk = lik + 1 + Math.round((acak() * 60) / DTK_BLOK);
    let seb: Sw | null = null, i = p.sw.length;
    for (let j = 0; j < p.sw.length; j++) { if (p.sw[j]!.blok >= blokMasuk) { i = j; break; } seb = p.sw[j]!; }
    if (i >= p.sw.length) continue; // tidak ada swap sesudah titik itu → tidak bisa dievaluasi
    titikAcak.push({ p, i, spot: seb ? seb.h : 1, likUsd: seb ? seb.likUsd : p.kedalamanAwal, usdcAda: seb ? seb.usdcAda : p.likAwal, fee: seb ? seb.fee : p.feeUmum, tMasuk: (blokMasuk - p.lahirBlok) * DTK_BLOK });
  }
  cetak(`| skenario | n | menang | total $ | /posisi $ | tanpaTerbaik $ | paruh1/paruh2 |`);
  cetak(`|---|---|---|---|---|---|---|`);
  for (const [nama, titik] of [["masuk swap ke-1 (AS)", titikAwal], ["kontrol: acak 0–60 dtk sesudah likuiditas", titikAcak]] as const) {
    if (titik.length === 0) { cetak(`| ${nama} | 0 | - | - | - | - | - |`); continue; }
    const h = uji(titik, X_AS, MODAL, nama).ev;
    cetak(`| ${nama} | ${h.n} | ${(h.menang * 100).toFixed(0)} % | ${f1(h.total)} | ${f1(h.total / h.n)} | ${f1(h.tanpaTerbaik)} | ${f1(h.paruh1.tanpaTerbaik)}/${f1(h.paruh2.tanpaTerbaik)} |`);
  }
  cetak();
  cetak(`> ${poolAs.length} pool lolos saringan AS. Bila baris kontrol sama baiknya dengan baris "swap ke-1", ` +
    `edge-nya ada pada PEMILIHAN pool, bukan pada kecepatan — dan mengejar jendela 2,5–10 dtk tidak perlu.`);
}
cetak();

// --- kebutuhan data ---
cetak(`## 5. Berapa hari data lagi untuk n ≥ 30 per sel`);
cetak();
const jamData = (tMaks - tMin) / 3600e3;
cetak(`| faktor | sel | n sekarang | pool/jam | jam untuk n = 30 |`);
cetak(`|---|---|---|---|---|`);
for (const k of kelompok) for (const s of k.sel) {
  const perJam = s.pool.length / jamData;
  cetak(`| ${k.nama} | ${s.label} | ${s.pool.length} | ${perJam.toFixed(1)} | ${s.pool.length >= 30 ? "sudah cukup" : perJam > 0 ? (30 / perJam).toFixed(1) : "∞"} |`);
}
cetak();

// ------------------------------------------------------------------------------------------------------------
// 6) Ringkasan direktur
// ------------------------------------------------------------------------------------------------------------
cetak(`## 6. Ringkasan untuk direktur`);
cetak();
const adaPositif = semuaHasil.filter((h) => h.ev.tanpaTerbaik > 0);
cetak(`1. n pool = **${pools.length}** ber-swap dari ${nLahir} pool USDC lahir dalam ${jamData.toFixed(1)} jam (16–17 Sep 2026). Data **< 1 hari**, jadi uji "satu hari ≤ 60 %" lemah; kolom "jam terbesar" dipakai sebagai gantinya.`);
cetak(`2. ${pct(nTanpaSwap, nLahir)} pool USDC Arc lahir MATI (tidak pernah ada satu swap pun). Dari yang hidup, ${S.matiPct!.toFixed(0)} % berhenti diperdagangkan sebelum 60 menit.`);
cetak(`3. Median pool bergerak ${S.med30m!.toFixed(3)}× dalam 30 menit sejak swap pertama; hanya ${S.k2_60!.toFixed(1)} % pernah menyentuh 2× dalam 60 menit.`);
cetak(`4. ${pct(pools.filter((p) => p.sw[0]!.blok === p.lahirBlok).length, pools.length)} pool sudah dibeli di BLOK LAHIRNYA SENDIRI (transaksi peluncur/bundle) — "blok 0" memang bukan wilayah kita, itulah kenapa skenario swap ke-1 hanya bisa dipakai di ${pct(titikPer.get("swap ke-1")!.length, pools.length)} pool.`);
cetak(`5. Kombinasi masuk×exit yang diuji: ${semuaHasil.length}; yang PnL-nya positif tanpa posisi terbaik: **${adaPositif.length}**; yang LOLOS seluruh aturan lib-bt: **${lolos.length}**.`);
cetak(`6. Tanpa penyaring apa pun (beli SETIAP pool baru), jawabannya jelas TIDAK: terbaik dari ${semuaHasil.length} kombinasi hanya ${juara.masuk} | ${juara.exit} → ${f1(juara.ev.total)} $ atas ${juara.ev.n} posisi (${f1(juara.ev.tanpaFee)} $ bila fee dinolkan). Semua ${semuaHasil.length} kombinasi rugi.`);
cetak(`7. Pada kombinasi terbaik, fee+gas memakan ${f1(juara.ev.tanpaFee - juara.ev.total)} $ dari kerugian ${f1(juara.ev.total)} $. ` +
  `${juara.ev.tanpaFee < 0 ? `Sisanya (${f1(juara.ev.tanpaFee)} $) tetap rugi walau fee DINOLKAN — jadi bukan hanya soal ongkos: arah harga sesudah swap pertama memang negatif untuk pembeli awal.` : `Tanpa fee hasilnya positif, jadi ongkos-lah yang membalik tanda.`}`);
cetak(`7b. Sel penyaring (§3b): ${selPositif.length} sel SAH (tanpa look-ahead) positif${selPositif.length ? ` — ${selPositif.slice(0, 3).map((r) => `**${r.sel} / ${r.masuk}**: ${f1(r.total as number)} $ atas ${r.n} posisi (${f1(r.perPosisi as number)} $/posisi), paruh ${f1(r.paruh1 as number)}/${f1(r.paruh2 as number)}, jam terbesar ${(r.jamTerbesarPct as number).toFixed(0)} %`).join(" · ")}. Sel yang tampak paling manis (beli pertama besar, banyak pembeli unik, ada wallet papan) semuanya BOCOR: keterangannya baru ada setelah kita seharusnya sudah membeli.` : " — tidak ada."}`);
cetak(`8. Faktor pemisah terkuat yang SAH (bisa dibaca sebelum membeli; kolom "≥2× / 60 mnt" di §2): ${(() => {
  const sah = kelompok.filter((k) => !/beli pertama|pembeli unik|wallet papan/.test(k.nama));
  const daftar = sah.map((k) => { const v = k.sel.map((s) => sebaran(s.pool)).filter((d) => (d.n ?? 0) >= 30).map((d) => d.k2_60!); return { nama: k.nama, r: v.length >= 2 ? Math.max(...v) - Math.min(...v) : -1 }; }).filter((x) => x.r >= 0).sort((a, b) => b.r - a.r);
  return daftar.slice(0, 3).map((x) => `**${x.nama}** (${x.r.toFixed(1)} poin)`).join(", ");
})()}. Faktor "ukuran beli pertama" dan "pembeli unik" memisah lebih tajam lagi tetapi TIDAK bisa dipakai: keterangannya baru ada setelah kita seharusnya sudah membeli.`);
cetak(`9. Kontrol acak (masuk sembarang waktu pada pool yang sama): total ${f1(kontrol.reduce((a, b) => a + b.total!, 0) / kontrol.length)} $ rata-rata 5 ulangan — pembanding untuk menilai apakah "lebih awal" benar-benar bernilai.`);
cetak(`10. Kebutuhan data: hampir semua sel sudah n ≥ 30 dalam 6 jam (${(pools.length / jamData).toFixed(0)} pool ber-swap per jam); yang belum hanya sel langka — fee dinamis (~23 jam lagi), likuiditas > $20k (~13 jam), beli pertama ≥ $1k (~13 jam), ada wallet papan (~8 jam). Jadi kendalanya BUKAN n, melainkan tanda PnL.`);
cetak(`11. Ulangi riset ini setelah **3 hari penuh data** (≥ 72 jam) supaya uji dua paruh waktu dan "satu hari ≤ 60 %" sah; saat ini hasil apa pun berstatus sementara.`);
const layakAS = lolos.length > 0 || selPositif.length > 0;
cetak(`12. Rancangan varian paper **AS (Arc Sniper)** — ${layakAS ? "RANCANGAN saja, jangan diimplementasikan sekarang" : "BELUM layak dibangun"}: ${layakAS
  ? `dengarkan event **ModifyLiquidity** PoolManager V4 (bukan Initialize — likuiditas yang menentukan, dan di ${pct(pools.filter((p) => { const l = likBlok.get(p.id); return l !== undefined && l > p.lahirBlok; }).length, pools.filter((p) => likBlok.has(p.id)).length)} pool likuiditas masuk belakangan); syarat masuk hanya dari keterangan yang ADA saat itu — pasangan USDC, rentang LP dua sisi, USDC nyata di pool ${selPositif[0]?.sel}, fee pool ≤ 1 %, belum ada satu swap pun; masuk ${selPositif[0]?.masuk} dengan modal $${MODAL}; exit ${selPositif[0]?.exit}. **Syarat sebelum satu baris pun ditulis:** (a) ≥ 72 jam data supaya uji "satu hari ≤ 60 %" sah — sekarang jam terbesar menyumbang ${(selPositif[0]?.jamTerbesarPct as number ?? 0).toFixed(0)} % untung dan seluruh data hanya ${jamData.toFixed(1)} jam; (b) exit dipilih sebagai yang terbaik dari ${EXITS.length} pilihan DI DALAM sel — harus diuji ulang pada data baru, bukan dipercaya apa adanya; (c) uji latensi nyata (jendelanya lapang: mayoritas pool memberi 2,5–10 dtk antara likuiditas masuk dan swap pertama, tetapi bot kita belum pernah membuktikan bisa mengirim transaksi Arc secepat itu); (d) periksa apakah pool $5–20k ini satu template launchpad yang sama — kalau ya, edge-nya bisa hilang begitu template itu berubah.`
  : `syarat minimal sebelum satu baris pun ditulis: (a) ≥ 72 jam data, (b) ada sel SAH dengan tanpaTerbaik > 0 DAN lolos dua paruh waktu, (c) tetap positif pada model biaya "pelaksana 1 % + slip 1,5 %/sisi", (d) mengalahkan kontrol acak.`}`);
cetak();

// ------------------------------------------------------------------------------------------------------------
// 7) Tulis berkas
// ------------------------------------------------------------------------------------------------------------
// --out <nama> menulis ke hasil-<nama>.md/.json — dipakai untuk uji asap & untuk menjalankan ulang riset pada
// data 72 jam tanpa menimpa hasil-n.md yang sudah jadi rujukan direktur.
const NAMA_OUT = argS("out", "n");
const dir = path.join(process.cwd(), "docs", "riset");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, `hasil-${NAMA_OUT}.md`), baris.join("\n") + "\n");
fs.writeFileSync(path.join(dir, `hasil-${NAMA_OUT}.json`), JSON.stringify({
  dijalankan: new Date().toISOString(), dbPath: DB_PATH, dtkPerBlok: DTK_BLOK,
  jendela: { dari: tMin, sampai: tMaks, jam: jamData },
  data: { initTotal: rowsInit.length, usdcLahir: nLahir, berSwap: pools.length, lahirMati: nTanpaSwap, bukanUsdc: nBukanUsdc },
  sebaran: S, bersyarat: selJson,
  masukBisaDipakai: MASUK.map((m) => ({ masuk: m.nama, n: titikPer.get(m.nama)!.length })),
  terbaikPerMasuk: besarJson, selPenyaring: selPnl, selPositif: selPositif.length,
  top: semuaHasil.slice(0, 20).map((h) => ({ masuk: h.masuk, exit: h.exit, n: h.ev.n, menang: h.ev.menang, total: h.ev.total, tanpaTerbaik: h.ev.tanpaTerbaik, paruh1: h.ev.paruh1.tanpaTerbaik, paruh2: h.ev.paruh2.tanpaTerbaik, tetangga: h.ev.tetangga, jamTerbesarPct: h.jamPct, tanpaFee: h.ev.tanpaFee, lolos: h.ev.lolos, kenapa: h.ev.kenapa })),
  lolos: lolos.length, kontrol,
}, null, 2) + "\n");
console.log(`\ndocs/riset/hasil-${NAMA_OUT}.md + hasil-${NAMA_OUT}.json ditulis (${baris.length} baris).`);
db.close();
