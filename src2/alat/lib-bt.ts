// PUSTAKA BACKTEST BERSAMA (17 Sep 2026) — satu mesin uji untuk semua keluarga strategi supaya hasil antar-agen
// bisa dibandingkan: data yang sama, fee yang sama, aturan lolos yang sama. Pakai dataset ekspor (BT_DB=…/bt-data.db)
// atau data/hunter.db bila tidak diset. HANYA BACA.
//
// Aturan kejujuran yang WAJIB dipakai setiap pemakai pustaka ini:
//   • masuk hanya pada informasi yang sudah ada saat itu (tanpa look-ahead): harga masuk = snapshot pertama ≥ waktu sinyal + jeda;
//   • fee nyata per chain + slippage + biaya tetap per tx; SL terisi di min(harga SL, harga snapshot);
//   • lolos = (a) tanpa posisi terbaik > 0, (b) kedua paruh waktu > 0 dengan n ≥ 8 masing-masing, (c) ≥ 3/4 exit tetangga > 0,
//     (d) tidak ada satu hari yang menyumbang > 60 % total untung, (e) n ≥ 30.
import Database from "better-sqlite3";
import path from "node:path";

export interface Snap { ts: number; p: number; liq: number | null; hold: number | null; mcap: number | null }
export interface Alert { id: number; pada: number; handle: string; chain: string; ca: string; symbol: string | null; size: number | null; harga: number | null; mcap: number | null; umurMenit: number | null; tokenId: number }
export interface Exit { sl: number | null; tp1: number; porsi: number; trail: number; ts: number; slStruktur?: number }
export interface Fee { pct: number; tetap: number; slip: number }
export interface Trade { pada: number; keluar: number; net: number; netTanpaFee: number; alasan: string }
export interface Evaluasi {
  n: number; menang: number; total: number; tanpaTerbaik: number; median: number; dd: number; tanpaFee: number;
  paruh1: { n: number; total: number; tanpaTerbaik: number }; paruh2: { n: number; total: number; tanpaTerbaik: number };
  tetangga: number[]; hariTerbesarPct: number; perHari: Record<string, number>; alasan: Record<string, number>; lolos: boolean; kenapa: string;
}

export const FEE_DEFAULT: Record<string, Fee> = {
  solana: { pct: 0.0125 + 0.01, tetap: 0.207, slip: 0.015 },
  robinhood: { pct: 0.01 + 0.01, tetap: 0.27, slip: 0.015 },
  bsc: { pct: 0.01 + 0.01, tetap: 0.033, slip: 0.015 },
  arc: { pct: 0.01 + 0.01, tetap: 0.004, slip: 0.015 }, // pct pool Arc bisa 0,05–60 % → ganti per pool bila diketahui
};

let db: Database.Database | null = null;
export function bukaDb(): Database.Database {
  if (db) return db;
  const p = process.env.BT_DB ?? path.join(process.cwd(), "data", "hunter.db");
  db = new Database(p, { readonly: true, fileMustExist: true });
  return db;
}
export const namaExit = (x: Exit) => `SL${x.sl ?? "struktur"} TP${x.tp1}/${Math.round(x.porsi * 100)} tr${x.trail} ts${x.ts}`;

export function loadAlerts(chains: string[], hari: number, kini: number, arah = "beli"): Alert[] {
  return bukaDb().prepare(
    `SELECT a.id, a.pada, a.handle, a.chain, a.ca, a.symbol, a.size_usd size, a.harga, a.mcap_usd mcap, a.umur_menit umurMenit, t.id tokenId
       FROM kol_alert a JOIN tokens t ON t.chain = a.chain AND lower(t.address) = lower(a.ca)
      WHERE a.arah = ? AND a.pada > ? AND a.pada <= ? AND a.chain IN (${chains.map(() => "?").join(",")}) ORDER BY a.pada`,
  ).all(arah, kini - hari * 86400e3, kini, ...chains) as Alert[];
}

const cacheJalur = new Map<string, Snap[]>();
export function loadJalur(tokenId: number, dari: number, sampai: number): Snap[] {
  const k = `${tokenId}|${Math.floor(dari / 60e3)}|${Math.floor(sampai / 60e3)}`;
  let s = cacheJalur.get(k);
  if (!s) {
    s = bukaDb().prepare("SELECT ts, price_usd p, liquidity_usd liq, holder_count hold, mcap_usd mcap FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts").all(tokenId, dari, sampai) as Snap[];
    if (cacheJalur.size > 20000) cacheJalur.clear();
    cacheJalur.set(k, s);
  }
  return s;
}

/** Indeks snapshot pertama ≥ waktu (masuk tanpa look-ahead); −1 bila tidak ada atau jalur terlalu pendek. */
export function indeksMasuk(s: Snap[], waktu: number, minSisa = 3): number {
  const i = s.findIndex((p) => p.ts >= waktu);
  return i < 0 || s.length - i < minSisa ? -1 : i;
}

/** Simulasi satu posisi: masuk di s[i0] (+slippage), exit SL/TP1 jual porsi/trailing sesudah TP1/time stop bila < +10 %. */
export function simulasi(s: Snap[], i0: number, x: Exit, modal: number, fee: Fee, pakaiFee = true): Trade {
  const pct = pakaiFee ? fee.pct : 0, tetap = pakaiFee ? fee.tetap : 0, slip = pakaiFee ? fee.slip : 0;
  const hargaMasuk = s[i0]!.p * (1 + slip);
  let sisa = (modal - modal * pct - tetap) / hargaMasuk, kas = 0, puncak = hargaMasuk, tp1 = false;
  const jual = (h: number, porsi: number) => { const q = sisa * porsi; kas += q * h * (1 - slip) * (1 - pct) - tetap; sisa -= q; };
  const slAwal = x.sl === null ? Math.min(x.slStruktur ?? hargaMasuk * 0.7, hargaMasuk * 0.95) : hargaMasuk * (1 - x.sl / 100);
  const mulai = s[i0]!.ts;
  const selesai = (ts: number, alasan: string): Trade => ({ pada: mulai, keluar: ts, net: kas - modal, netTanpaFee: 0, alasan });
  for (let i = i0 + 1; i < s.length; i++) {
    const p = s[i]!.p, ts = s[i]!.ts;
    if (ts - s[i - 1]!.ts > 15 * 60e3) { jual(s[i - 1]!.p, 1); return selesai(s[i - 1]!.ts, "data putus"); }
    const slH = tp1 ? Math.max(hargaMasuk, puncak * (1 - x.trail / 100)) : slAwal;
    if (p <= slH) { jual(Math.min(p, slH), 1); return selesai(ts, tp1 ? "trailing" : "SL"); }
    if (!tp1 && p >= hargaMasuk * (1 + x.tp1 / 100)) { jual(hargaMasuk * (1 + x.tp1 / 100), x.porsi); tp1 = true; }
    if (p > puncak) puncak = p;
    if (!tp1 && ts - mulai >= x.ts * 60e3 && p < hargaMasuk * 1.1) { jual(p, 1); return selesai(ts, "time stop"); }
  }
  if (sisa > 0) jual(s[s.length - 1]!.p, 1);
  return selesai(s[s.length - 1]!.ts, "akhir data");
}

/** Simulasi + versi tanpa fee (untuk melihat berapa yang dimakan biaya). */
export function simulasiLengkap(s: Snap[], i0: number, x: Exit, modal: number, fee: Fee): Trade {
  const t = simulasi(s, i0, x, modal, fee, true);
  t.netTanpaFee = simulasi(s, i0, x, modal, fee, false).net;
  return t;
}

export const tetanggaDari = (x: Exit): Exit[] => [
  { ...x, ts: x.ts <= 60 ? 240 : 60 },
  { ...x, sl: x.sl === null ? 35 : x.sl >= 50 ? 35 : x.sl + 15 },
  { ...x, tp1: x.tp1 >= 150 ? 100 : x.tp1 * 1.5 },
  { ...x, trail: x.trail >= 45 ? 30 : 45 },
];

/** Evaluasi daftar trade (urut waktu) + fungsi ulang untuk exit tetangga; kini & tengah untuk pecah-waktu. */
export function evaluasi(trades: Trade[], ulang: (x: Exit) => Trade[], x: Exit, tengah: number, minN = 30): Evaluasi {
  const kosong: Evaluasi = { n: 0, menang: 0, total: 0, tanpaTerbaik: 0, median: 0, dd: 0, tanpaFee: 0, paruh1: { n: 0, total: 0, tanpaTerbaik: 0 }, paruh2: { n: 0, total: 0, tanpaTerbaik: 0 }, tetangga: [], hariTerbesarPct: 0, perHari: {}, alasan: {}, lolos: false, kenapa: "n = 0" };
  if (trades.length === 0) return kosong;
  const agg = (t: Trade[]) => { const tot = t.reduce((a, b) => a + b.net, 0); return { n: t.length, total: tot, tanpaTerbaik: t.length ? tot - Math.max(...t.map((v) => v.net)) : 0 }; };
  const semua = agg(trades);
  const p1 = agg(trades.filter((t) => t.pada < tengah)), p2 = agg(trades.filter((t) => t.pada >= tengah));
  const tet = tetanggaDari(x).map((xx) => agg(ulang(xx)).total);
  const perHari: Record<string, number> = {};
  for (const t of trades) { const d = new Date(t.pada).toISOString().slice(0, 10); perHari[d] = (perHari[d] ?? 0) + t.net; }
  const untungHari = Object.values(perHari).filter((v) => v > 0);
  const hariTerbesarPct = semua.total > 0 && untungHari.length ? (Math.max(...untungHari) / untungHari.reduce((a, b) => a + b, 0)) * 100 : 0;
  const pct = trades.map((t) => t.net).sort((a, b) => a - b);
  let ek = 0, pk = 0, dd = 0; for (const t of trades) { ek += t.net; pk = Math.max(pk, ek); dd = Math.min(dd, ek - pk); }
  const alasan: Record<string, number> = {}; for (const t of trades) alasan[t.alasan] = (alasan[t.alasan] ?? 0) + 1;
  const kenapa: string[] = [];
  if (trades.length < minN) kenapa.push(`n ${trades.length} < ${minN}`);
  if (semua.tanpaTerbaik <= 0) kenapa.push("tanpa terbaik ≤ 0");
  if (p1.n < 8 || p2.n < 8) kenapa.push("paruh terlalu kecil");
  if (p1.tanpaTerbaik <= 0) kenapa.push("paruh 1 ≤ 0");
  if (p2.tanpaTerbaik <= 0) kenapa.push("paruh 2 ≤ 0");
  if (tet.filter((v) => v > 0).length < 3) kenapa.push(`exit tetangga ${tet.filter((v) => v > 0).length}/4 positif`);
  if (hariTerbesarPct > 60) kenapa.push(`satu hari ${hariTerbesarPct.toFixed(0)} % dari untung`);
  return { n: trades.length, menang: trades.filter((t) => t.net > 0).length / trades.length, total: semua.total, tanpaTerbaik: semua.tanpaTerbaik, median: pct[Math.floor(pct.length / 2)]!, dd, tanpaFee: trades.reduce((a, b) => a + b.netTanpaFee, 0), paruh1: p1, paruh2: p2, tetangga: tet, hariTerbesarPct, perHari, alasan, lolos: kenapa.length === 0, kenapa: kenapa.join("; ") || "LOLOS" };
}

/** Grid exit standar (24) — pakai ini kecuali ada alasan kuat. */
export const GRID_EXIT: Exit[] = [];
for (const sl of [25, 35, 50]) for (const tp1 of [60, 100, 150]) for (const trail of [30, 45]) for (const ts of [60, 240]) GRID_EXIT.push({ sl, tp1, porsi: 0.5, trail, ts });

/**
 * Jalankan satu KELUARGA sinyal: `titik` = daftar titik masuk {chain, tokenId, waktu, label?} (tanpa look-ahead!).
 * Mengembalikan evaluasi untuk tiap exit grid, urut tanpaTerbaik. modal & fee per chain; jeda = latensi masuk (ms).
 */
export interface TitikMasuk { chain: string; tokenId: number; waktu: number; label?: string; slStruktur?: number }
export function ujiKeluarga(titik: TitikMasuk[], opsi: { modal: number; jeda: number; kini: number; hari: number; grid?: Exit[]; fee?: Record<string, Fee>; minN?: number; jendelaJam?: number }): Array<{ exit: Exit; ev: Evaluasi }> {
  const grid = opsi.grid ?? GRID_EXIT, fee = opsi.fee ?? FEE_DEFAULT, tengah = opsi.kini - (opsi.hari / 2) * 86400e3, jendela = (opsi.jendelaJam ?? 6) * 3600e3;
  const siap = titik.map((t) => { const s = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + jendela); const i0 = indeksMasuk(s, t.waktu + opsi.jeda); return i0 < 0 ? null : { t, s, i0 }; }).filter((v): v is NonNullable<typeof v> => v !== null);
  const jalankan = (x: Exit): Trade[] => siap.map((k) => simulasiLengkap(k.s, k.i0, { ...x, slStruktur: k.t.slStruktur }, opsi.modal, fee[k.t.chain] ?? FEE_DEFAULT.solana!)).sort((a, b) => a.pada - b.pada);
  const out = grid.map((x) => { const trades = jalankan(x); return { exit: x, ev: evaluasi(trades, jalankan, x, tengah, opsi.minN ?? 30) }; });
  return out.sort((a, b) => b.ev.tanpaTerbaik - a.ev.tanpaTerbaik);
}

export const f1 = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(1);
export function ringkasEv(nama: string, r: { exit: Exit; ev: Evaluasi }): string {
  const e = r.ev;
  return `${e.lolos ? "✅" : "—"} ${nama} | ${namaExit(r.exit)} | n ${e.n} menang ${(e.menang * 100).toFixed(0)}% total ${f1(e.total)} tanpaTerbaik ${f1(e.tanpaTerbaik)} paruh ${f1(e.paruh1.tanpaTerbaik)}/${f1(e.paruh2.tanpaTerbaik)} tetangga [${e.tetangga.map(f1).join(" ")}] hariTerbesar ${e.hariTerbesarPct.toFixed(0)}% tanpaFee ${f1(e.tanpaFee)} DD ${f1(e.dd)} | ${e.kenapa}`;
}
