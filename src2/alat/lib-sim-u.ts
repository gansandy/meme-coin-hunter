// SIMULATOR KECIL RISET U (17 Sep 2026) — MANDIRI, TIDAK MENGIMPOR lib-bt.
//
// Kenapa terpisah: `lib-bt.ts` sedang diperbaiki agen lain (riset S). Supaya riset U tidak menunggu dan tidak
// menyentuh berkas itu, simulator ini ditulis ulang kecil dan SENGAJA bebas dari lima cacat yang ditemukan
// review Astra. Tanda bukti tiap cacat ada di komentar di bawah — kalau ada yang meragukan angka riset U,
// periksa lima titik ini dulu.
//
//   [C1] JUAL MUNDUR SEBELUM GAP — tidak dilakukan. Gap > `gapMaksDetik` saat posisi terbuka → status
//        "unresolved"; sisa dijual di quote PERTAMA SESUDAH gap (skenario pusat) dan `netStres` mencatat
//        versi sisa = −100 %. Tidak ada harga sebelum gap yang dipakai untuk menjual.
//   [C2] SELEKSI JALUR YANG BERTAHAN — tidak ada syarat "≥ 3 snapshot tersisa". Cukup snapshot entry-nya.
//        Semua sinyal masuk ledger dengan status masuk | tanpa_quote | data_hilang.
//   [C3] TTL ENTRY — ada, default 120 dtk sesudah (waktu sinyal + jeda). Lewat TTL = tanpa_quote, TIDAK dibeli.
//        Keterlambatan fill sebenarnya dicatat per posisi (`jedaFillDtk`) dan dibucket di laporan.
//   [C4] CACHE RENTANG — kunci cache = batas EKSAK (tokenId|dari|sampai). Tidak pernah memakai rentang lain.
//   [C5] TP JUAL 100 % — begitu sisa nol posisi langsung selesai; tidak ada biaya tetap kedua.
//
// Perbedaan sengaja dari lib-bt: tidak ada trailing (riset U memakai exit beku tanpa trailing) dan time stop
// SELALU keras (batas tahan = batas tahan). HANYA BACA database.
import Database from "better-sqlite3";
import path from "node:path";

export interface Snap { ts: number; p: number; liq: number | null; mcap: number | null }
export interface Fee { pct: number; tetap: number; slip: number }
/** Exit beku riset U: SL −`sl` %, TP +`tp` % jual `porsi` (default 1 = 100 %), hard stop `hardMenit`. */
export interface ExitU { sl: number; tp: number; porsi?: number; hardMenit: number }
export type StatusSinyal = "masuk" | "tanpa_quote" | "data_hilang";

export const FEE_NYATA: Record<string, Fee> = {
  solana: { pct: 0.0125 + 0.01, tetap: 0.207, slip: 0.015 },
  robinhood: { pct: 0.01 + 0.01, tetap: 0.27, slip: 0.015 },
  bsc: { pct: 0.01 + 0.01, tetap: 0.033, slip: 0.015 },
};
/** Model fee pembanding "3 %/sisi" yang diminta Astra (biaya tetap & slippage tetap per chain). */
export const FEE_3PCT: Record<string, Fee> = Object.fromEntries(
  Object.entries(FEE_NYATA).map(([k, v]) => [k, { ...v, pct: 0.03 }]),
) as Record<string, Fee>;

export const GAP_MAKS_DETIK = 180;
export const TTL_MASUK_DETIK = 120;

let db: Database.Database | null = null;
export function bukaDb(): Database.Database {
  if (db) return db;
  const p = process.env.BT_DB ?? path.join(process.cwd(), "data", "hunter.db");
  db = new Database(p, { readonly: true, fileMustExist: true });
  return db;
}

// [C4] kunci cache = batas EKSAK.
const cache = new Map<string, Snap[]>();
export function loadJalur(tokenId: number, dari: number, sampai: number): Snap[] {
  const k = `${tokenId}|${dari}|${sampai}`;
  let s = cache.get(k);
  if (!s) {
    s = bukaDb().prepare(
      "SELECT ts, price_usd p, liquidity_usd liq, mcap_usd mcap FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts",
    ).all(tokenId, dari, sampai) as Snap[];
    if (cache.size > 30000) cache.clear();
    cache.set(k, s);
  }
  return s;
}
export const bersihkanCache = (): void => cache.clear();

/** Harga pada `waktu` = snapshot TERDEKAT ≤ waktu (pelajaran riset Q: bukan "snapshot terbaru"). */
export function hargaPada(s: Snap[], waktu: number): number | null {
  let lo = 0, hi = s.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (s[m]!.ts <= waktu) lo = m + 1; else hi = m; }
  return lo === 0 ? null : s[lo - 1]!.p;
}

export interface HasilMasuk { i: number; status: StatusSinyal; jedaFillDtk: number | null }
/** [C2][C3] pilih snapshot masuk: pertama ≥ `waktu`, harus dalam TTL. Tidak menuntut snapshot tersisa. */
export function pilihMasuk(s: Snap[], waktu: number, ttlDetik = TTL_MASUK_DETIK): HasilMasuk {
  if (s.length === 0) return { i: -1, status: "data_hilang", jedaFillDtk: null };
  const i = s.findIndex((p) => p.ts >= waktu);
  if (i < 0) return { i: -1, status: "tanpa_quote", jedaFillDtk: null };
  const lambat = (s[i]!.ts - waktu) / 1000;
  if (lambat > ttlDetik) return { i: -1, status: "tanpa_quote", jedaFillDtk: null };
  return { i, status: "masuk", jedaFillDtk: lambat };
}

export interface TradeU {
  pada: number; keluar: number; net: number; netTanpaFee: number; netStres: number;
  alasan: string; status: "selesai" | "unresolved"; eksposur: number; biaya: number;
  hargaMasuk: number; puncakPct: number;
}

/**
 * Satu posisi: masuk di s[i0] (+slippage); urutan cek per snapshot = SL → TP → hard stop.
 * [C1] gap > gapMaks → unresolved, dijual di quote pertama SESUDAH gap. [C5] sisa nol → selesai.
 */
export function simulasi(s: Snap[], i0: number, x: ExitU, modal: number, fee: Fee, pakaiFee = true, gapMaksDetik = GAP_MAKS_DETIK): TradeU {
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const gapMaks = gapMaksDetik * 1000;
  const porsi = x.porsi ?? 1;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = s[i0]!.p, tpKena = false;
  let biaya = modal * pct + tetap + sisa * (hargaMasuk - s[i0]!.p);
  const jual = (h: number, bagian: number) => {
    const q = sisa * bagian; if (q <= 0) return;
    const kotor = q * h, bersih = kotor * (1 - slip) * (1 - pct) - tetap;
    kas += bersih; biaya += kotor - bersih; sisa -= q;
  };
  const slH = hargaMasuk * (1 - x.sl / 100), tpH = hargaMasuk * (1 + x.tp / 100);
  const mulai = s[i0]!.ts;
  const pk = () => (puncak / hargaMasuk - 1) * 100;
  const selesai = (ts: number, alasan: string): TradeU =>
    ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, netStres: kas - modal, alasan, status: "selesai", eksposur: 0, biaya, hargaMasuk, puncakPct: pk() });
  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > gapMaks) {
      const eksposur = sisa * s[i - 1]!.p, kasSebelum = kas;        // [C1]
      jual(p, 1);
      return { pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, netStres: kasSebelum - modal, alasan: "unresolved (gap data)", status: "unresolved", eksposur, biaya, hargaMasuk, puncakPct: pk() };
    }
    if (p > puncak) puncak = p;
    if (p <= slH) { jual(Math.min(p, slH), 1); return selesai(ts, "SL"); }  // isi di harga TERBURUK
    if (!tpKena && p >= tpH) {
      jual(tpH, porsi); tpKena = true;
      if (sisa <= 1e-12) return selesai(ts, "TP");                   // [C5]
    }
    if (ts - mulai >= x.hardMenit * 60e3) { jual(p, 1); return selesai(ts, "hard stop"); }
  }
  const akhir = s[s.length - 1]!;
  if (sisa > 0) jual(akhir.p, 1);
  return selesai(akhir.ts, s.length - 1 === i0 ? "tanpa jalur" : "akhir data");
}

export function simulasiLengkap(s: Snap[], i0: number, x: ExitU, modal: number, fee: Fee, gapMaksDetik = GAP_MAKS_DETIK): TradeU {
  const t = simulasi(s, i0, x, modal, fee, true, gapMaksDetik);
  t.netTanpaFee = simulasi(s, i0, x, modal, fee, false, gapMaksDetik).net;
  return t;
}

/** Break-even gerak kotor & win rate impas untuk exit beku — dicetak SEBELUM hasil (lantai biaya). */
export function lantaiBiaya(x: ExitU, modal: number, fee: Fee): { breakEvenPct: number; netTp: number; netSl: number; winImpasPct: number } {
  const q = (modal * (1 - fee.pct) - fee.tetap) / (1 + fee.slip);   // nilai USD token dimiliki, pada harga pool
  const hasil = (g: number) => q * (1 + g / 100) * (1 - fee.slip) * (1 - fee.pct) - fee.tetap - modal;
  let lo = -50, hi = 500;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (hasil(m) < 0) lo = m; else hi = m; }
  const netTp = hasil(x.tp), netSl = hasil(-x.sl);
  return { breakEvenPct: (lo + hi) / 2, netTp, netSl, winImpasPct: netTp > 0 && netSl < 0 ? (100 * -netSl) / (netTp - netSl) : NaN };
}

// ───────────────────────── ringkasan ledger (penyebut = SELURUH kesempatan) ─────────────────────────
export interface Ledger { status: StatusSinyal; trade: TradeU | null; jedaFillDtk: number | null; tokenId: number; waktu: number; label?: string }
export interface Ringkas {
  nKesempatan: number; nTerisi: number; fillPct: number; nTanpaQuote: number; nDataHilang: number;
  nUnresolved: number; eksposurUnresolved: number; net: number; netStres: number; netTanpaFee: number;
  netTanpaTerbaik: number; netPerPemicu: number; netPer$Tersedia: number; menangPct: number; median: number;
  paruh1: { n: number; net: number; tanpaTerbaik: number }; paruh2: { n: number; net: number; tanpaTerbaik: number };
  tokenUnik: number; hariTerbesarPct: number; perHari: Record<string, number>; alasan: Record<string, number>;
  bucketJeda: Record<string, number>;
}
export function ringkas(ledger: Ledger[], modal: number, tengah: number): Ringkas {
  const t = ledger.filter((l) => l.trade).map((l) => l.trade!);
  const nets = t.map((x) => x.net);
  const tot = nets.reduce((a, b) => a + b, 0);
  const p1 = t.filter((x) => x.pada < tengah), p2 = t.filter((x) => x.pada >= tengah);
  const agg = (v: TradeU[]) => { const s = v.reduce((a, b) => a + b.net, 0); return { n: v.length, net: s, tanpaTerbaik: v.length ? s - Math.max(...v.map((x) => x.net)) : 0 }; };
  const urut = [...nets].sort((a, b) => a - b);
  const perHari: Record<string, number> = {};
  for (const x of t) { const d = new Date(x.pada).toISOString().slice(0, 10); perHari[d] = (perHari[d] ?? 0) + x.net; }
  const untung = Object.values(perHari).filter((v) => v > 0);
  const alasan: Record<string, number> = {}; for (const x of t) alasan[x.alasan] = (alasan[x.alasan] ?? 0) + 1;
  const bucketJeda: Record<string, number> = { "45-60": 0, "60-90": 0, "90-165": 0 };
  for (const l of ledger) { const j = l.jedaFillDtk; if (j === null) continue; bucketJeda[j <= 15 ? "45-60" : j <= 45 ? "60-90" : "90-165"]!++; }
  const unres = t.filter((x) => x.status === "unresolved");
  return {
    nKesempatan: ledger.length, nTerisi: t.length, fillPct: ledger.length ? (100 * t.length) / ledger.length : 0,
    nTanpaQuote: ledger.filter((l) => l.status === "tanpa_quote").length,
    nDataHilang: ledger.filter((l) => l.status === "data_hilang").length,
    nUnresolved: unres.length, eksposurUnresolved: unres.reduce((a, b) => a + b.eksposur, 0),
    net: tot, netStres: t.reduce((a, b) => a + b.netStres, 0), netTanpaFee: t.reduce((a, b) => a + b.netTanpaFee, 0),
    netTanpaTerbaik: t.length ? tot - Math.max(...nets) : 0,
    netPerPemicu: ledger.length ? tot / ledger.length : 0,
    netPer$Tersedia: ledger.length ? tot / (ledger.length * modal) : 0,
    menangPct: t.length ? (100 * t.filter((x) => x.net > 0).length) / t.length : 0,
    median: urut.length ? urut[Math.floor(urut.length / 2)]! : 0,
    paruh1: agg(p1), paruh2: agg(p2), tokenUnik: new Set(ledger.map((l) => l.tokenId)).size,
    hariTerbesarPct: tot > 0 && untung.length ? (Math.max(...untung) / untung.reduce((a, b) => a + b, 0)) * 100 : 0,
    perHari, alasan, bucketJeda,
  };
}

/** Spearman rho sederhana (rank-correlation) untuk uji stabilitas ranking. */
export function spearman(a: number[], b: number[]): number {
  const n = a.length; if (n < 3) return NaN;
  const rank = (v: number[]) => { const idx = v.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0]); const r = new Array<number>(n); let i = 0; while (i < n) { let j = i; while (j + 1 < n && idx[j + 1]![0] === idx[i]![0]) j++; const rr = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k]![1]] = rr; i = j + 1; } return r; };
  const ra = rank(a), rb = rank(b);
  const m = (v: number[]) => v.reduce((x, y) => x + y, 0) / n;
  const ma = m(ra), mb = m(rb);
  let num = 0, da = 0, dbv = 0;
  for (let i = 0; i < n; i++) { const x = ra[i]! - ma, y = rb[i]! - mb; num += x * y; da += x * x; dbv += y * y; }
  return da && dbv ? num / Math.sqrt(da * dbv) : NaN;
}

/** PRNG deterministik (mulberry32) supaya seed kontrol bisa diulang persis. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const f1 = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(1);
export const f3 = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(3);
