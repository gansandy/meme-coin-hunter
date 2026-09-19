// PIPA FASE 2 — RUNNER DETECTION (T4): tipe & alat bersama delapan cek mikro (PIPA-RD-1, 19 Sep 2026).
//
// KONTRAK semua cek: fungsi MURNI (tanpa DB, tanpa jaringan), AS-OF (hanya data ≤ `asOf`; lilin/bin yang belum TUTUP
// pada `asOf` dibuang di dalam fungsi, jadi data masa depan yang ikut terkirim tidak mengubah hasil), keluaran
// `{ nilai 0–100 | null, vonis, bukti, cakupan, mentah }`. UNKNOWN ≠ lolos; data hilang = null, tidak pernah 0.
// Nilai bersifat ABSOLUT — titik awal walk-forward; `mentah` disimpan agar normalisasi persentil bisa menyusul.
// Modul lama (absorpsi.ts, ts.ts, runner/*, depthAsOf.ts, walletKonfirmasi.ts) HANYA dibaca/dipanggil.
import type { BinArus } from "../../keputusan/arusBin.js";
import type { LilinMc } from "../../belajar/penulisRencana.js";
import type { KodeStatus } from "../kodeStatus.js";

export type KodeMikro =
  | "absorpsi" | "reclaim" | "efisiensiTurun" | "reakumulasi" | "memoriWallet"
  | "rotasiWallet" | "migrasiLikuiditas" | "volumeTanpaHarga";
/** ✅ LOLOS · ⚠️ WASPADA · ❌ GAGAL · ❔ UNKNOWN */
export type VonisMikro = "LOLOS" | "WASPADA" | "GAGAL" | "UNKNOWN";

export interface HasilMikro {
  kode: KodeMikro;
  nomor: number;                 // #1..#8 menurut dokumen pemilik
  nama: string;
  bintang: 5 | 4;                // kepentingan untuk LAPORAN & urutan tampil — BUKAN pengali skor
  nilai: number | null;          // 0–100 absolut; null = tidak terukur
  vonis: VonisMikro;
  label: string;                 // kelas hasil (mis. SERAP / DISTRIBUSI / KEMUNGKINAN_MIGRASI)
  bukti: string;                 // satu kalimat
  cakupan: number;               // 0..1 porsi masukan yang benar-benar terukur
  mentah: Record<string, unknown>;
  asOf: number;
  /**
   * KODE STATUS ALASAN (kodeStatus.ts) — MENGAPA cek ini tidak menghasilkan vonis tegas. HANYA label: tidak pernah dibaca
   * rumus skor / syarat ★5 untuk MENAIKKAN apa pun. NO_PATTERN = data ada, pola tidak terbentuk → bukan LOLOS, bukan GAGAL.
   */
  status?: KodeStatus;
}

export const INFO_MIKRO: Record<KodeMikro, { nomor: number; nama: string; bintang: 5 | 4 }> = {
  absorpsi:          { nomor: 1, nama: "ABSORPTION > MOMENTUM", bintang: 5 },
  reclaim:           { nomor: 2, nama: "FAILED BREAKDOWN RECLAIM", bintang: 5 },
  efisiensiTurun:    { nomor: 3, nama: "DOWNSIDE EFFICIENCY", bintang: 5 },
  reakumulasi:       { nomor: 4, nama: "UGLY REACCUMULATION", bintang: 5 },
  memoriWallet:      { nomor: 5, nama: "WALLET BEHAVIORAL MEMORY", bintang: 5 },
  rotasiWallet:      { nomor: 6, nama: "WALLET ROTATION > WALLET COUNT", bintang: 4 },
  migrasiLikuiditas: { nomor: 7, nama: "LIQUIDITY MIGRATION", bintang: 4 },
  volumeTanpaHarga:  { nomor: 8, nama: "VOLUME WITHOUT PRICE", bintang: 4 },
};
/** Urutan tampil: bintang turun, lalu nomor. */
export const URUTAN_MIKRO: KodeMikro[] = (Object.keys(INFO_MIKRO) as KodeMikro[])
  .sort((a, b) => INFO_MIKRO[b].bintang - INFO_MIKRO[a].bintang || INFO_MIKRO[a].nomor - INFO_MIKRO[b].nomor);

/** Satu titik `token_snapshots` (atau padanannya). Semua kolom boleh null. */
export interface TitikSeri { ts: number; harga: number | null; mc: number | null; liq: number | null; holders: number | null }

export type TierWallet = "A" | "B" | "C" | "X";
export interface PembeliMikro {
  wallet: string;
  masukTs: number | null;
  nBeli: number; nJual: number; usdBeli: number | null;
  /** true = token DITERIMA lewat transfer (airdrop/alokasi), bukan pembelian — tidak pernah dihitung sebagai pembeli. */
  viaTransfer: boolean;
  /** id klaster pendanaan; null = TIDAK DIKETAHUI (bukan berarti independen). */
  klasterDana: string | null;
  tier: TierWallet | null; hitRate: number | null; nDinilai: number | null; roiMedian: number | null;
  /** ms keadaan profil yang dipakai; null = tidak ada profil. Profil dengan as-of > asOf cek DIBUANG (look-ahead). */
  profilAsOf: number | null;
  /** terverifikasi = entry ber-struk transaksi; perkiraan = harga di waktu alert/tape pihak ketiga (Solana SELALU perkiraan). */
  labelPnl: "terverifikasi" | "perkiraan" | null;
}

export interface PoolToken {
  pair: string; dex: string | null; baseToken: string; quote: string | null;
  liqUsd: number | null; vol1jUsd: number | null; jual1j: number | null; dibuatPada: number | null;
  /** ARUS-2: harga token (USD) & harga dalam quote pool (DexScreener priceUsd/priceNative) — rasio = kurs quote→USD (ETH/USD untuk WETH). */
  hargaUsd?: number | null; hargaNatif?: number | null;
}
export interface PotretPool { ts: number; pool: PoolToken[] }

export const PANJANG_LILIN_MS = 900_000;
export const clamp = (x: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, x));
export const bulat = (x: number | null, d = 1): number | null => (x === null || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
export const pos = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
export const pct = (x: number | null, d = 1): string => (x === null ? "❔" : `${x >= 0 ? "+" : ""}${x.toFixed(d)} %`);
export const usd = (x: number | null): string => (x === null ? "❔" : x >= 1e6 ? `$${(x / 1e6).toFixed(2)} jt` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}k` : `$${x.toFixed(0)}`);
export function median(v: ReadonlyArray<number>): number | null {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Bin TERTUTUP yang seluruhnya ≤ asOf, urut waktu, n terakhir. */
export function binSampai(bin: ReadonlyArray<BinArus>, asOf: number, n?: number): BinArus[] {
  const b = bin.filter((x) => x.tertutup && x.akhir <= asOf).sort((a, c) => a.mulai - c.mulai);
  return n ? b.slice(-n) : b;
}
/** Lilin yang SUDAH TUTUP pada asOf (ts = waktu buka). */
export function lilinTertutup(l: ReadonlyArray<LilinMc>, asOf: number, panjangMs = PANJANG_LILIN_MS): LilinMc[] {
  return l.filter((c) => c.ts + panjangMs <= asOf && c.low > 0 && c.close > 0 && c.high >= c.low).sort((a, b) => a.ts - b.ts);
}
/** Nilai kolom seri yang DIKETAHUI pada `ts`: titik terakhir ≤ ts (tidak pernah titik sesudahnya), maksimal `basiMs` tua. */
export function nilaiAsOf(seri: ReadonlyArray<TitikSeri>, ts: number, kolom: "harga" | "mc" | "liq" | "holders", basiMs = 20 * 60_000): number | null {
  let t: TitikSeri | null = null;
  for (const s of seri) { if (s.ts > ts || !pos(s[kolom])) continue; if (!t || s.ts > t.ts) t = s; }
  return t && ts - t.ts <= basiMs ? (t[kolom] as number) : null;
}
export const volBin = (b: BinArus): number | null => (b.beliUsd !== null && b.jualUsd !== null ? b.beliUsd + b.jualUsd : null);
export const jumlah = (v: ReadonlyArray<number>): number => v.reduce((a, b) => a + b, 0);

export function hasil(kode: KodeMikro, asOf: number, x: { nilai: number | null; vonis: VonisMikro; label: string; bukti: string; cakupan: number; mentah: Record<string, unknown>; status?: KodeStatus }): HasilMikro {
  const i = INFO_MIKRO[kode];
  // NO_PATTERN tidak pernah boleh menumpang vonis LOLOS/GAGAL (pola tidak terbentuk ≠ lolos, ≠ gagal).
  if (x.status === "NO_PATTERN" && (x.vonis === "LOLOS" || x.vonis === "GAGAL")) throw new Error(`cek ${kode}: NO_PATTERN tidak boleh bervonis ${x.vonis}`);
  return { ...(x.status ? { status: x.status } : {}), kode, nomor: i.nomor, nama: i.nama, bintang: i.bintang, nilai: x.nilai === null ? null : clamp(Math.round(x.nilai)), vonis: x.vonis, label: x.label, bukti: x.bukti.slice(0, 220), cakupan: clamp(x.cakupan, 0, 1), mentah: x.mentah, asOf };
}
export const takTerukur = (kode: KodeMikro, asOf: number, alasan: string, mentah: Record<string, unknown> = {}, label = "UNKNOWN", cakupan = 0): HasilMikro =>
  hasil(kode, asOf, { nilai: null, vonis: "UNKNOWN", label, bukti: `❔ ${alasan}`, cakupan, mentah });

/** Tempel kode status pada hasil tak-terukur. Vonis/nilai TIDAK disentuh. */
export const berkode = (status: KodeStatus, h: HasilMikro): HasilMikro => ({ ...h, status });

/** Peta tier sah as-of: profil yang as-of-nya SESUDAH `asOf` dibuang; penerima transfer dibuang. */
export function tierSah(pembeli: ReadonlyArray<PembeliMikro> | null | undefined, asOf: number): Map<string, TierWallet> | null {
  if (!pembeli) return null;
  const m = new Map<string, TierWallet>();
  for (const p of pembeli) if (!p.viaTransfer && p.tier && p.profilAsOf !== null && p.profilAsOf <= asOf) m.set(kunciW(p.wallet), p.tier);
  return m;
}
/** Kunci wallet: EVM huruf kecil, Solana apa adanya (peka huruf). */
export const kunciW = (w: string): string => (w.startsWith("0x") || w.startsWith("0X") ? w.toLowerCase() : w);
export const bermutu = (t: TierWallet | undefined): boolean => t === "A" || t === "B";
