// PUSTAKA BACKTEST BERSAMA (17 Sep 2026) — satu mesin uji untuk semua keluarga strategi supaya hasil antar-agen
// bisa dibandingkan: data yang sama, fee yang sama, aturan lolos yang sama. Pakai dataset ekspor (BT_DB=…/bt-data.db)
// atau data/hunter.db bila tidak diset. HANYA BACA.
//
// Aturan kejujuran yang WAJIB dipakai setiap pemakai pustaka ini:
//   • masuk hanya pada informasi yang sudah ada saat itu (tanpa look-ahead): harga masuk = snapshot pertama ≥ waktu sinyal + jeda;
//   • fee nyata per chain + slippage + biaya tetap per tx; SL terisi di min(harga SL, harga snapshot);
//   • lolos = (a) tanpa posisi terbaik > 0, (b) kedua paruh waktu > 0 dengan n ≥ 8 masing-masing, (c) ≥ 3/4 exit tetangga > 0,
//     (d) tidak ada satu hari yang menyumbang > 60 % total untung, (e) n ≥ 30.
//
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// PERBAIKAN 17 Sep 2026 (riset S) — lima cacat yang ditemukan review Astra (`astra/jawaban/20260917-1500-arah-strategi.md` §2,
// probe `astra/usulan/20260917-1500-probe-lib-bt.mjs`). Semua hasil riset A–R memakai mesin LAMA; baca `docs/riset/hasil-s.md`
// untuk delta sebelum/sesudah.
//
//   1. JUAL MUNDUR SEBELUM DATA PUTUS (lama: baris 77). Gap baru terlihat di snapshot sesudahnya, tapi posisi dijual di
//      snapshot SEBELUM gap → pengetahuan masa depan (100 → 110 → 1 memberi +$4 dari modal $40).
//      SEKARANG: kebijakan tetap yang ditentukan di muka. Tidak ada snapshot selama > `gapMaksDetik` (default 180 dtk)
//      → posisi ditandai `unresolved`, TIDAK dijual mundur. PnL pusat = "terisi sesudah gap" (jual seluruh sisa di quote
//      tersedia PERTAMA sesudah gap). `netStres` = sisa dinilai −100 %. `eksposur` = nilai sisa pada quote terakhir
//      sebelum gap. Posisi gap TIDAK dibuang diam-diam; semuanya masuk ledger dan dilaporkan terpisah.
//   2. SELEKSI JALUR YANG BERTAHAN (lama: `indeksMasuk` butuh ≥ 3 snapshot TERSISA sesudah entry — informasi masa depan).
//      SEKARANG: `minSisa` default 1 (cukup snapshot entry-nya sendiri). Semua sinyal masuk ledger dengan status
//      `masuk` | `tanpa_quote` | `data_hilang` | `unresolved`; penyebut laporan = SEMUA sinyal.
//   3. TIDAK ADA TTL ENTRY (lama: entry diminta +45 dtk tetap menerima snapshot pertama di menit 120).
//      SEKARANG: `ttlMasukDetik` default 120 — tidak ada quote sampai TTL habis → `tanpa_quote`, tidak masuk posisi.
//   4. CACHE RENTANG PER MENIT TIDAK PRESISI (lama: kunci `floor(dari/60e3)|floor(sampai/60e3)` → query [15000,95000]
//      memakai hasil cache [0,90000], termasuk ts = 1000 di luar batas yang diminta).
//      SEKARANG: kunci cache = batas EKSAK; hasil tidak pernah memuat baris di luar [dari, sampai].
//   5. TP JUAL 100 % MASIH DITAGIH BIAYA LAGI (lama: baris 80 tidak berhenti saat sisa nol → biaya tetap kedua + waktu
//      keluar salah). SEKARANG: sisa ≤ 0 → langsung selesai dengan alasan "TP habis".
//   + `timeStopMode` eksplisit: "bersyarat" (lama & default: time stop hanya berlaku SEBELUM TP1 dan bila harga < +10 %)
//     atau "keras" (jual apa pun keadaannya saat batas tahan lewat). "time stop 60 mnt" pada mode bersyarat BUKAN batas
//     tahan satu jam — itu sebabnya mode ini harus ditulis eksplisit di tiap laporan.
//
// DEFINISI PERSIS `evaluasi` (jangan diubah diam-diam; dipakai membandingkan laporan lintas agen):
//   • `tanpaTerbaik` = total − net trade TERBESAR. Untuk paruh 1/paruh 2 dihitung TANPA-TERBAIK MASING-MASING PARUH
//     (bukan sekadar total paruh > 0): tiap paruh dibuang satu trade terbaiknya sendiri.
//   • `hariTerbesarPct` = hari-untung terbesar ÷ JUMLAH SELURUH HARI YANG UNTUNG (penyebut = hari untung saja,
//     BUKAN net seluruh hari). Angka terhadap net sesungguhnya biasanya lebih besar — lihat bt-bantah-ap (e).
//   • `dd` = drawdown dari penjumlahan net berurutan menurut waktu MASUK. Itu BUKAN drawdown ekuitas satu rekening
//     (posisi bisa tumpang tindih) — pakai `lib-portofolio.ts` untuk kurva ekuitas yang benar.
//   • `lolos` memakai skenario PUSAT (unresolved = terisi sesudah gap); `lolosStres` memakai skenario stres
//     (unresolved = −100 %) dengan uji exit tetangga diwarisi dari skenario pusat.
import Database from "better-sqlite3";
import path from "node:path";

export interface Snap { ts: number; p: number; liq: number | null; hold: number | null; mcap: number | null }
export interface Alert { id: number; pada: number; handle: string; chain: string; ca: string; symbol: string | null; size: number | null; harga: number | null; mcap: number | null; umurMenit: number | null; tokenId: number }
export interface Exit { sl: number | null; tp1: number; porsi: number; trail: number; ts: number; slStruktur?: number; timeStopMode?: "bersyarat" | "keras" }
export interface Fee { pct: number; tetap: number; slip: number }
export type StatusSinyal = "masuk" | "tanpa_quote" | "data_hilang" | "unresolved";

export interface Trade {
  pada: number; keluar: number; net: number; netTanpaFee: number; alasan: string;
  /** "selesai" = exit normal (SL/TP/trailing/time stop/akhir data); "unresolved" = data putus > gapMaks saat posisi terbuka. */
  status?: "selesai" | "unresolved";
  /** Skenario stres: sisa posisi saat gap dinilai −100 %. Sama dengan `net` untuk posisi selesai. */
  netStres?: number;
  /** Nilai USD sisa posisi pada quote TERAKHIR sebelum gap (0 untuk posisi selesai). */
  eksposur?: number;
  /** Total biaya (fee % + biaya tetap + slippage) dalam USD. */
  biaya?: number;
  /** Kas masuk tiap penjualan (untuk ledger ekuitas satu rekening). */
  arus?: Array<{ ts: number; kas: number }>;
  /** Nilai USD sisa posisi per snapshot (kurva ekuitas); hanya diisi bila `rekamTanda`. */
  tanda?: Array<{ ts: number; nilai: number }>;
}

export interface Evaluasi {
  n: number; menang: number; total: number; tanpaTerbaik: number; median: number; dd: number; tanpaFee: number;
  paruh1: { n: number; total: number; tanpaTerbaik: number }; paruh2: { n: number; total: number; tanpaTerbaik: number };
  tetangga: number[]; hariTerbesarPct: number; perHari: Record<string, number>; alasan: Record<string, number>; lolos: boolean; kenapa: string;
  // ── ledger sinyal (penyebut = SEMUA sinyal, bukan hanya yang jadi posisi) ──
  nSinyal: number; nTanpaQuote: number; nDataHilang: number; nUnresolved: number; eksposurUnresolved: number;
  totalTerverifikasi: number; tanpaTerbaikTerverifikasi: number;
  totalStres: number; tanpaTerbaikStres: number; lolosStres: boolean; kenapaStres: string;
}

export const FEE_DEFAULT: Record<string, Fee> = {
  solana: { pct: 0.0125 + 0.01, tetap: 0.207, slip: 0.015 },
  robinhood: { pct: 0.01 + 0.01, tetap: 0.27, slip: 0.015 },
  bsc: { pct: 0.01 + 0.01, tetap: 0.033, slip: 0.015 },
  arc: { pct: 0.01 + 0.01, tetap: 0.004, slip: 0.015 }, // pct pool Arc bisa 0,05–60 % → ganti per pool bila diketahui
};

/** Tidak ada snapshot selama > ini saat posisi terbuka → posisi `unresolved` (cacat 1). */
export const GAP_MAKS_DETIK = 180;
/** Tidak ada quote sampai waktu sinyal + jeda + ini → `tanpa_quote`, posisi tidak dibuka (cacat 3). */
export const TTL_MASUK_DETIK = 120;

let db: Database.Database | null = null;
export function bukaDb(): Database.Database {
  if (db) return db;
  const p = process.env.BT_DB ?? path.join(process.cwd(), "data", "hunter.db");
  db = new Database(p, { readonly: true, fileMustExist: true });
  return db;
}
export const namaExit = (x: Exit) => `SL${x.sl ?? "struktur"} TP${x.tp1}/${Math.round(x.porsi * 100)} tr${x.trail} ts${x.ts}${(x.timeStopMode ?? "bersyarat") === "keras" ? "!" : ""}`;

export function loadAlerts(chains: string[], hari: number, kini: number, arah = "beli"): Alert[] {
  return bukaDb().prepare(
    `SELECT a.id, a.pada, a.handle, a.chain, a.ca, a.symbol, a.size_usd size, a.harga, a.mcap_usd mcap, a.umur_menit umurMenit, t.id tokenId
       FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
      WHERE a.arah = ? AND a.pada > ? AND a.pada <= ? AND a.chain IN (${chains.map(() => "?").join(",")}) ORDER BY a.pada`,
  ).all(arah, kini - hari * 86400e3, kini, ...chains) as Alert[];
}

// CACHE PRESISI (cacat 4): kunci = batas eksak. Skrip memanggil loadJalur berkali-kali dengan batas yang SAMA
// (sekali per exit dalam grid), jadi kunci eksak tetap memberi hit rate tinggi tanpa mencampur rentang berbeda.
const cacheJalur = new Map<string, Snap[]>();
export function loadJalur(tokenId: number, dari: number, sampai: number): Snap[] {
  const k = `${tokenId}|${dari}|${sampai}`;
  let s = cacheJalur.get(k);
  if (!s) {
    s = bukaDb().prepare("SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts").all(tokenId, dari, sampai) as Snap[];
    if (cacheJalur.size > 20000) cacheJalur.clear();
    cacheJalur.set(k, s);
  }
  return s;
}
export const bersihkanCacheJalur = (): void => cacheJalur.clear();

export interface OpsiMasuk { minSisa?: number; ttlDetik?: number | null }
export interface HasilMasuk { i: number; status: "masuk" | "tanpa_quote" | "data_hilang" }
/**
 * Pilih snapshot masuk TANPA look-ahead (cacat 2 & 3):
 *   • tidak ada snapshot sama sekali di jendela → `data_hilang`;
 *   • tidak ada snapshot ≥ waktu, atau snapshot pertama datang > TTL sesudah waktu → `tanpa_quote` (tidak masuk);
 *   • `minSisa` default 1 → TIDAK menuntut jalur bertahan sekian snapshot ke depan.
 * `ttlDetik: null` mematikan TTL (hanya untuk membandingkan dengan mesin lama).
 */
export function pilihMasuk(s: Snap[], waktu: number, opsi?: OpsiMasuk): HasilMasuk {
  if (s.length === 0) return { i: -1, status: "data_hilang" };
  const ttl = opsi?.ttlDetik === null ? Infinity : (opsi?.ttlDetik ?? TTL_MASUK_DETIK) * 1000;
  const i = s.findIndex((p) => p.ts >= waktu);
  if (i < 0 || s[i]!.ts - waktu > ttl) return { i: -1, status: "tanpa_quote" };
  if (s.length - i < (opsi?.minSisa ?? 1)) return { i: -1, status: "data_hilang" };
  return { i, status: "masuk" };
}
/** Indeks snapshot pertama ≥ waktu dalam TTL; −1 bila tidak ada. Pembungkus `pilihMasuk`. */
export function indeksMasuk(s: Snap[], waktu: number, opsi?: OpsiMasuk): number { return pilihMasuk(s, waktu, opsi).i; }

export interface OpsiSim {
  pakaiFee?: boolean; gapMaksDetik?: number; rekamTanda?: boolean;
  /** Batas jendela pengamatan sebagai INDEKS eksklusif pada `s` (default: seluruh jalur). Dipakai agar satu jalur
   *  lebar bisa dipakai ulang untuk banyak titik masuk (kontrol acak) tanpa menyalin array. */
  iAkhir?: number;
}

/**
 * Simulasi satu posisi: masuk di s[i0] (+slippage); exit SL → TP1 jual `porsi` → trailing sesudah TP1 → time stop.
 * Data putus > `gapMaksDetik` saat posisi terbuka → status `unresolved`, sisa dijual di quote PERTAMA SESUDAH gap
 * (skenario pusat) dan `netStres` mencatat versi −100 %. TIDAK PERNAH menjual di harga sebelum gap.
 */
export function simulasi(s: Snap[], i0: number, x: Exit, modal: number, fee: Fee, opsi: boolean | OpsiSim = true): Trade {
  const o: OpsiSim = typeof opsi === "boolean" ? { pakaiFee: opsi } : opsi;
  const pakaiFee = o.pakaiFee ?? true;
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const gapMaks = (o.gapMaksDetik ?? GAP_MAKS_DETIK) * 1000;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false;
  let biaya = modal * pct + tetap + sisa * (hargaMasuk - s[i0]!.p);
  const arus: Array<{ ts: number; kas: number }> = [];
  const tanda: Array<{ ts: number; nilai: number }> | undefined = o.rekamTanda ? [{ ts: s[i0]!.ts, nilai: sisa * hargaMasuk }] : undefined;
  const jual = (h: number, porsi: number, ts: number) => {
    const q = sisa * porsi; if (q <= 0) return;
    const kotor = q * h, bersih = kotor * (1 - slip) * (1 - pct) - tetap;
    kas += bersih; biaya += kotor - bersih; sisa -= q; arus.push({ ts, kas: bersih });
  };
  const slAwal = x.sl === null ? Math.min(x.slStruktur ?? hargaMasuk * 0.7, hargaMasuk * 0.95) : hargaMasuk * (1 - x.sl / 100);
  const mulai = s[i0]!.ts;
  const keras = (x.timeStopMode ?? "bersyarat") === "keras";
  const nAkhir = Math.min(o.iAkhir ?? s.length, s.length);
  const selesai = (ts: number, alasan: string): Trade =>
    ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan, status: "selesai", netStres: kas - modal, eksposur: 0, biaya, arus, tanda });
  for (let i = i0 + 1; i < nAkhir; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > gapMaks) {
      // CACAT 1 — kebijakan tetap: tidak dijual mundur. Sisa dilepas di quote pertama SESUDAH gap.
      const eksposur = sisa * s[i - 1]!.p, kasSebelum = kas;
      jual(p, 1, ts);
      return { pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan: "unresolved (gap data)", status: "unresolved", netStres: kasSebelum - modal, eksposur, biaya, arus, tanda };
    }
    const slH = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : slAwal;
    if (p <= slH) { jual(Math.min(p, slH), 1, ts); return selesai(ts, tp1 ? "trailing" : "SL"); }
    if (!tp1 && p >= hargaMasuk * (1 + x.tp1 / 100)) {
      jual(hargaMasuk * (1 + x.tp1 / 100), x.porsi, ts); tp1 = true;
      if (sisa <= 1e-12) return selesai(ts, "TP habis");   // CACAT 5 — berhenti saat sisa nol
    }
    if (p > puncak) puncak = p;
    if (tanda) tanda.push({ ts, nilai: sisa * p });
    if (ts - mulai >= x.ts * 60e3 && (keras || (!tp1 && p < hargaMasuk * 1.1))) { jual(p, 1, ts); return selesai(ts, "time stop"); }
  }
  const akhir = s[Math.max(i0, nAkhir - 1)]!;
  if (sisa > 0) jual(akhir.p, 1, akhir.ts);
  return selesai(akhir.ts, "akhir data");
}

/** Simulasi + versi tanpa fee (untuk melihat berapa yang dimakan biaya). */
export function simulasiLengkap(s: Snap[], i0: number, x: Exit, modal: number, fee: Fee, opsi?: OpsiSim): Trade {
  const t = simulasi(s, i0, x, modal, fee, { ...opsi, pakaiFee: true });
  t.netTanpaFee = simulasi(s, i0, x, modal, fee, { ...opsi, pakaiFee: false, rekamTanda: false }).net;
  return t;
}

export const tetanggaDari = (x: Exit): Exit[] => [
  { ...x, ts: x.ts <= 60 ? 240 : 60 },
  { ...x, sl: x.sl === null ? 35 : x.sl >= 50 ? 35 : x.sl + 15 },
  { ...x, tp1: x.tp1 >= 150 ? 100 : x.tp1 * 1.5 },
  { ...x, trail: x.trail >= 45 ? 30 : 45 },
];

export interface KonteksSinyal { nSinyal: number; nTanpaQuote: number; nDataHilang: number }

/**
 * Evaluasi daftar trade (urut waktu) + fungsi ulang untuk exit tetangga; `tengah` untuk pecah-waktu.
 * `konteks` = penyebut sinyal sesungguhnya (sinyal yang tidak jadi posisi). Tanpa konteks, penyebut = jumlah trade.
 * Definisi persis tanpaTerbaik / hariTerbesarPct / dd ada di komentar kepala berkas — jangan diubah diam-diam.
 */
export function evaluasi(trades: Trade[], ulang: (x: Exit) => Trade[], x: Exit, tengah: number, minN = 30, konteks?: KonteksSinyal): Evaluasi {
  const ledgerKosong = { nSinyal: konteks?.nSinyal ?? 0, nTanpaQuote: konteks?.nTanpaQuote ?? 0, nDataHilang: konteks?.nDataHilang ?? 0, nUnresolved: 0, eksposurUnresolved: 0, totalTerverifikasi: 0, tanpaTerbaikTerverifikasi: 0, totalStres: 0, tanpaTerbaikStres: 0, lolosStres: false, kenapaStres: "n = 0" };
  const kosong: Evaluasi = { n: 0, menang: 0, total: 0, tanpaTerbaik: 0, median: 0, dd: 0, tanpaFee: 0, paruh1: { n: 0, total: 0, tanpaTerbaik: 0 }, paruh2: { n: 0, total: 0, tanpaTerbaik: 0 }, tetangga: [], hariTerbesarPct: 0, perHari: {}, alasan: {}, lolos: false, kenapa: "n = 0", ...ledgerKosong };
  if (trades.length === 0) return kosong;
  const netOf = (t: Trade) => t.net, stresOf = (t: Trade) => t.netStres ?? t.net;
  const agg = (t: Trade[], f: (v: Trade) => number) => { const tot = t.reduce((a, b) => a + f(b), 0); return { n: t.length, total: tot, tanpaTerbaik: t.length ? tot - Math.max(...t.map(f)) : 0 }; };
  const semua = agg(trades, netOf);
  const p1t = trades.filter((t) => t.pada < tengah), p2t = trades.filter((t) => t.pada >= tengah);
  const p1 = agg(p1t, netOf), p2 = agg(p2t, netOf);
  const tet = tetanggaDari(x).map((xx) => agg(ulang(xx), netOf).total);
  const hariDari = (t: Trade[], f: (v: Trade) => number) => { const h: Record<string, number> = {}; for (const v of t) { const d = new Date(v.pada).toISOString().slice(0, 10); h[d] = (h[d] ?? 0) + f(v); } return h; };
  const perHari = hariDari(trades, netOf);
  const hariPct = (h: Record<string, number>, tot: number) => { const u = Object.values(h).filter((v) => v > 0); return tot > 0 && u.length ? (Math.max(...u) / u.reduce((a, b) => a + b, 0)) * 100 : 0; };
  const hariTerbesarPct = hariPct(perHari, semua.total);
  const pct = trades.map(netOf).sort((a, b) => a - b);
  let ek = 0, pk = 0, dd = 0; for (const t of trades) { ek += t.net; pk = Math.max(pk, ek); dd = Math.min(dd, ek - pk); }
  const alasan: Record<string, number> = {}; for (const t of trades) alasan[t.alasan] = (alasan[t.alasan] ?? 0) + 1;
  const syarat = (s: { n: number; total: number; tanpaTerbaik: number }, a: { n: number; tanpaTerbaik: number }, b: { n: number; tanpaTerbaik: number }, hp: number): string[] => {
    const k: string[] = [];
    if (s.n < minN) k.push(`n ${s.n} < ${minN}`);
    if (s.tanpaTerbaik <= 0) k.push("tanpa terbaik ≤ 0");
    if (a.n < 8 || b.n < 8) k.push("paruh terlalu kecil");
    if (a.tanpaTerbaik <= 0) k.push("paruh 1 ≤ 0");
    if (b.tanpaTerbaik <= 0) k.push("paruh 2 ≤ 0");
    if (tet.filter((v) => v > 0).length < 3) k.push(`exit tetangga ${tet.filter((v) => v > 0).length}/4 positif`);
    if (hp > 60) k.push(`satu hari ${hp.toFixed(0)} % dari untung`);
    return k;
  };
  const kenapa = syarat(semua, p1, p2, hariTerbesarPct);
  // ── ledger sinyal & skenario stres ──
  const unres = trades.filter((t) => t.status === "unresolved");
  const verif = trades.filter((t) => t.status !== "unresolved");
  const aggVerif = agg(verif, netOf);
  const stres = agg(trades, stresOf), sp1 = agg(p1t, stresOf), sp2 = agg(p2t, stresOf);
  const kenapaStres = syarat(stres, sp1, sp2, hariPct(hariDari(trades, stresOf), stres.total));
  return {
    n: trades.length, menang: trades.filter((t) => t.net > 0).length / trades.length, total: semua.total, tanpaTerbaik: semua.tanpaTerbaik,
    median: pct[Math.floor(pct.length / 2)]!, dd, tanpaFee: trades.reduce((a, b) => a + b.netTanpaFee, 0), paruh1: p1, paruh2: p2,
    tetangga: tet, hariTerbesarPct, perHari, alasan, lolos: kenapa.length === 0, kenapa: kenapa.join("; ") || "LOLOS",
    nSinyal: konteks?.nSinyal ?? trades.length, nTanpaQuote: konteks?.nTanpaQuote ?? 0, nDataHilang: konteks?.nDataHilang ?? 0,
    nUnresolved: unres.length, eksposurUnresolved: unres.reduce((a, b) => a + (b.eksposur ?? 0), 0),
    totalTerverifikasi: aggVerif.total, tanpaTerbaikTerverifikasi: aggVerif.tanpaTerbaik,
    totalStres: stres.total, tanpaTerbaikStres: stres.tanpaTerbaik, lolosStres: kenapaStres.length === 0, kenapaStres: kenapaStres.join("; ") || "LOLOS",
  };
}

/** Grid exit standar (24) — pakai ini kecuali ada alasan kuat. */
export const GRID_EXIT: Exit[] = [];
for (const sl of [25, 35, 50]) for (const tp1 of [60, 100, 150]) for (const trail of [30, 45]) for (const ts of [60, 240]) GRID_EXIT.push({ sl, tp1, porsi: 0.5, trail, ts });

/**
 * Jalankan satu KELUARGA sinyal: `titik` = daftar titik masuk {chain, tokenId, waktu, label?} (tanpa look-ahead!).
 * Mengembalikan evaluasi untuk tiap exit grid, urut tanpaTerbaik. modal & fee per chain; jeda = latensi masuk (ms).
 */
export interface TitikMasuk { chain: string; tokenId: number; waktu: number; label?: string; slStruktur?: number }
export interface BarisLedger { titik: TitikMasuk; status: StatusSinyal; trade: Trade | null; jedaMasukMs: number | null }

export function ujiKeluarga(titik: TitikMasuk[], opsi: { modal: number; jeda: number; kini: number; hari: number; grid?: Exit[]; fee?: Record<string, Fee>; minN?: number; jendelaJam?: number; ttlDetik?: number | null; gapMaksDetik?: number }): Array<{ exit: Exit; ev: Evaluasi }> {
  const grid = opsi.grid ?? GRID_EXIT, fee = opsi.fee ?? FEE_DEFAULT, tengah = opsi.kini - (opsi.hari / 2) * 86400e3, jendela = (opsi.jendelaJam ?? 6) * 3600e3;
  const konteks: KonteksSinyal = { nSinyal: titik.length, nTanpaQuote: 0, nDataHilang: 0 };
  const siap = titik.map((t) => {
    const s = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + jendela);
    const m = pilihMasuk(s, t.waktu + opsi.jeda, { ttlDetik: opsi.ttlDetik });
    if (m.status === "tanpa_quote") konteks.nTanpaQuote++;
    if (m.status === "data_hilang") konteks.nDataHilang++;
    return m.i < 0 ? null : { t, s, i0: m.i };
  }).filter((v): v is NonNullable<typeof v> => v !== null);
  const jalankan = (x: Exit): Trade[] => siap.map((k) => simulasiLengkap(k.s, k.i0, { ...x, slStruktur: k.t.slStruktur }, opsi.modal, fee[k.t.chain] ?? FEE_DEFAULT.solana!, { gapMaksDetik: opsi.gapMaksDetik })).sort((a, b) => a.pada - b.pada);
  const out = grid.map((x) => { const trades = jalankan(x); return { exit: x, ev: evaluasi(trades, jalankan, x, tengah, opsi.minN ?? 30, konteks) }; });
  return out.sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik);
}

export const f1 = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(1);
export function ringkasEv(nama: string, r: { exit: Exit; ev: Evaluasi }): string {
  const e = r.ev;
  return `${e.lolos ? "✅" : "—"} ${nama} | ${namaExit(r.exit)} | n ${e.n}/${e.nSinyal} menang ${(e.menang * 100).toFixed(0)}% total ${f1(e.total)} tanpaTerbaik ${f1(e.tanpaTerbaik)} paruh ${f1(e.paruh1.tanpaTerbaik)}/${f1(e.paruh2.tanpaTerbaik)} tetangga [${e.tetangga.map(f1).join(" ")}] hariTerbesar ${e.hariTerbesarPct.toFixed(0)}% tanpaFee ${f1(e.tanpaFee)} DD ${f1(e.dd)} | unresolved ${e.nUnresolved} (eksposur ${e.eksposurUnresolved.toFixed(1)}, stres ${f1(e.totalStres)}) tanpaQuote ${e.nTanpaQuote} dataHilang ${e.nDataHilang} | ${e.kenapa}`;
}
