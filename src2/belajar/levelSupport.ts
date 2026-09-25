// ============================================================================
// LEVEL SUPPORT & RESISTANCE DARI GRAFIK 4H (25 Sep 2026 malam) — perintah pemilik: "jangan mengarang angka". Level beli tangga
// = ZONA SUPPORT di grafik (cara Lord Jewawut di PONS 4H: beli di dasar lokal & bekas resistance yang jadi support), BUKAN
// persen dari MC kartu (1× / 0,7× / 0,5× dulu = karangan, sudah dihapus). Jual sepotong di ZONA RESISTANCE (liveTj.ts).
//
// Sumber tiap angka di modul ini (tidak ada angka baru):
//   • Zona: src2/belajar/zonaSr.ts (fractal ±2, kelompok ≤ 8 %, pita ±2 %, kekuatan = sentuh + pantul + 2 bila flip).
//   • Pemilih zona = parameter BAKU simulator riset docs/riset/skrip/sr-swing/sim-sr-swing.ts (`BAKU`), hasilnya di
//     docs/riset/skrip/sr-swing/HASIL-SR-SWING.md §2: ≤ 3 support TERKUAT di bawah harga, kekuatan ≥ 2, batas atas ≤ harga × 0,97
//     dan ≥ harga × (1 − 0,6). Grid sensitivitas §4 (minKekuatan 1/2/3, lebar zona 5/8/12 %) tidak mengubah kesimpulan riset.
//     Backtest kartu conviction docs/riset/skrip/support-zona-bt/bt-support-zona.ts memakai pemilih yang SAMA.
//   • Porsi 10/20/70 (terdekat → terdalam) = cara DCA Jewawut dari pemilik (tanggaKol.ts BOBOT_DCA_JEWAWUT) — untuk 3 zona.
//     ⚠ ASUMSI PENELITI, BUKAN DARI PEMILIK: grafik dengan < 3 zona → 2 zona 30/70, 1 zona 100 (porsiDca menggabung bobot level yang
//     tidak ada ke level terdekat). Spesifikasi pemilik tidak mengatur kasus ini; backtest support-zona-bt/HASIL.md (Masuk &
//     Keterbatasan 4) menulis "Ini pilihan saya". Perlu keputusan pemilik sebelum saklar live dipakai (/uji20 menyebutnya).
//   • Jual: resistance = zona di ATAS close lilin 4H terakhir yang sudah tutup (resistanceDiAtas — sama dengan simulator
//     sim-sr-swing.ts & backtest bt-support-zona.ts), kekuatan ≥ 2, dan batas bawah > rata-rata × tanggaLive.minUntungResistanceX
//     (bawaan 1 = "di atas rata-rata", spesifikasi direktur, BELUM di-backtest persis: backtest RES tanpa saringan rata-rata,
//     RES+ memakai 1,25 dan tidak lebih baik). Zona di bawah close (support / flip / swing low baru) TIDAK PERNAH dijual.
//   • Lookback lilin = tanggaLive.lookbackLilinSr (bawaan 150 lilin, rekomendasi HASIL-SR-SWING.md §6) pada resolusi
//     tanggaLive.resolusiSr (25 Sep malam, perintah pemilik "support pakai 1 jam saja": bawaan "1h", semula "4h").
//
// MC LEVEL = BATAS ATAS zona (hi), bukan titik tengah. Alasan (definisi zonaSr): pita zona = [swing terendah × 0,98, swing tertinggi
// × 1,02] dan zonaSr menghitung "pantul support" saat ekor lilin dari atas MASUK pita (low ≤ hi) lalu tutup kembali di atas hi —
// jadi hi adalah harga tempat zonaSr sendiri mencatat support "tersentuh". Simulator riset juga memasang limit beli di hi. Titik
// tengah (√(lo·hi)) menuntut harga menembus separuh pita (pita bisa selebar ±12 %); support yang bertahan di tepi atasnya — jenis
// pantulan yang dihitung zonaSr — tidak akan pernah terisi.
//
// Bebas look-ahead: hanya lilin (resolusiSr) yang SUDAH TUTUP pada `waktuMs` (buka + lebar lilin ≤ waktuMs) yang dipakai.
// Jaringan lewat `deps` (uji memakai lilin tiruan: src2/alat/uji-level-support.ts).
// ============================================================================
import { fetchKlineOpenRentang, fetchTokenInfo, type ResolusiKline } from "../collectors/gmgnOpen.js";
import type { Candle, Chain } from "../collectors/types.js";
import { getConfig } from "../config.js";
import { OPSI_ZONA_SR_BAKU, resistanceDiAtas, supportDiBawah, zonaSr, type LilinSr, type ZonaSr } from "./zonaSr.js";
import { porsiDca } from "./tanggaKol.js";

/** Timeframe S/R yang didukung (config tanggaLive.resolusiSr) — sama dengan ResolusiKline GMGN ("1h"/"4h" berlaku langsung). */
export type ResolusiSr = Extract<ResolusiKline, "1h" | "4h">;
export const LILIN_1H_MS = 3_600_000;
export const LILIN_4H_MS = 4 * 3_600_000;
/** Lebar satu lilin (ms) untuk resolusi S/R. */
export const resolusiMs = (resolusi: ResolusiSr): number => (resolusi === "1h" ? LILIN_1H_MS : LILIN_4H_MS);
/** Label tampilan kartu ("1H"/"4H") untuk timeframe S/R yang dipakai. */
export const labelSr = (resolusi: ResolusiSr): string => (resolusi === "1h" ? "1H" : "4H");
/** Lilin minimum untuk SATU titik swing sah menurut zonaSr (sayap kiri + lilin + sayap kanan). Lebih sedikit = tanpa zona. */
export const MIN_LILIN_SR = 2 * OPSI_ZONA_SR_BAKU.sayap + 1;

export interface OpsiPilihSr {
  minKekuatan: number;   // sim BAKU.minKekuatan (support & resistance)
  jarakMin: number;      // support harus ≤ harga × (1 − jarakMin): sim `supportDiBawah(zs, c * 0,97, …)`
  maksKedalaman: number; // support harus ≥ harga × (1 − maksKedalaman): sim BAKU.maksKedalaman
  maksZona: number;      // sim BAKU.maksZona
}
/** Parameter BAKU simulator riset (sim-sr-swing.ts `BAKU`) — lihat kepala berkas. */
export const OPSI_PILIH_SR_BAKU: OpsiPilihSr = { minKekuatan: 2, jarakMin: 0.03, maksKedalaman: 0.6, maksZona: 3 };

/** Lilin GMGN → LilinSr, HANYA lilin yang sudah TUTUP pada waktuMs (ts buka dalam DETIK + resolusi ≤ waktuMs) dan tidak lebih tua
 *  dari `dariMs` (bila diberi). Urut waktu naik. Bebas look-ahead. */
export function lilinTutup(candles: readonly Candle[], waktuMs: number, dariMs = -Infinity, resolusiMs = LILIN_4H_MS): LilinSr[] {
  return candles
    .filter((c) => c.ts * 1000 + resolusiMs <= waktuMs && c.ts * 1000 >= dariMs && c.high > 0 && c.low > 0 && c.close > 0)
    .sort((a, b) => a.ts - b.ts)
    .map((c) => ({ t: c.ts, o: c.open, h: c.high, l: c.low, c: c.close }));
}

/** FUNGSI MURNI: ≤ maksZona support TERKUAT di bawah harga (urutan kekuatan zonaSr.supportDiBawah), lalu diurutkan
 *  TERDEKAT → TERDALAM (batas atas turun). */
export function pilihSupport(zona: readonly ZonaSr[], harga: number, o: OpsiPilihSr = OPSI_PILIH_SR_BAKU): ZonaSr[] {
  return supportDiBawah(zona, harga * (1 - o.jarakMin), o.minKekuatan)
    .filter((z) => z.hi >= harga * (1 - o.maksKedalaman))
    .slice(0, o.maksZona)
    .sort((a, b) => b.hi - a.hi);
}

/**
 * FUNGSI MURNI: zona RESISTANCE untuk jual sepotong, urut dari yang TERENDAH:
 *   1. resistance pada grafik = batas bawah di ATAS `acuan` (close lilin 4H terakhir yang SUDAH TUTUP) dengan kekuatan ≥
 *      minKekuatan — resistanceDiAtas yang SAMA dengan simulator sim-sr-swing.ts & backtest bt-support-zona.ts. Zona di bawah
 *      close (support, flip resistance → support, swing low baru) bukan tempat jual: di situ Jewawut justru membeli.
 *   2. batas bawah > rata-rata tertimbang × minX (tanggaLive.minUntungResistanceX).
 * `acuan` tidak ada (belum ada lilin tutup) → []. Menerima zona ringkas (cache kv) maupun ZonaSr penuh.
 */
export function resistanceJual<T extends { lo: number; hi: number; kekuatan: number }>(zona: readonly T[], acuan: number | null, rata: number, minX: number, o: OpsiPilihSr = OPSI_PILIH_SR_BAKU): T[] {
  if (acuan === null || !(acuan > 0)) return [];
  return resistanceDiAtas(zona, acuan, o.minKekuatan).filter((z) => z.lo > rata * minX);
}

export type HasilLevelSupport =
  // `semuaZona` (25 Sep malam, kartu RENCANA uji $20): SEMUA zona zonaSr pada lilin yang sama (bukan hanya `zona` = subset
  // support terpilih) — dipakai kartuTj.ts/liveTj.ts untuk menghitung resistance DI ATAS harga tanpa pembacaan lilin kedua.
  // `tf` = label timeframe ("1H"/"4H") untuk teks kartu, sama dengan `resolusi` yang dipakai menghitung.
  | { ok: true; levelMc: number[]; porsi: number[]; zona: ZonaSr[]; harga: number; mc: number; nLilin: number; teks: string; semuaZona: ZonaSr[]; tf: string }
  | { ok: false; alasan: string; nLilin: number };

const fmtMc = (v: number): string => (v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(2)}M` : `$${Math.round(v / 1000)}K`);
const pct = (x: number): string => `${Math.round(x * 100)} %`;

/**
 * FUNGSI MURNI: lilin (resolusi S/R) yang sudah tutup + harga & MC SEKARANG → level MC tangga (1–3 level menurun) + porsi DCA.
 * MC level = batas atas zona × (MC ÷ harga) — supply dari sumber yang SAMA dengan MC yang dipakai paper tangga (GMGN).
 * Tanpa support / lilin kurang → ok false dengan alasan (TIDAK diisi level persen). `resolusi` hanya memengaruhi label teks
 * ("1H"/"4H") — lilin sendiri sudah disaring bebas look-ahead oleh pemanggil (lilinTutup dengan resolusiMs yang sesuai).
 */
export function hitungLevelSupport(lilin: readonly LilinSr[], harga: number, mc: number, resolusi: ResolusiSr = "4h", o: OpsiPilihSr = OPSI_PILIH_SR_BAKU): HasilLevelSupport {
  const nLilin = lilin.length;
  const tf = labelSr(resolusi);
  if (!(harga > 0) || !(mc > 0)) return { ok: false, alasan: "harga/MC sekarang tidak sah", nLilin };
  if (nLilin < MIN_LILIN_SR) return { ok: false, alasan: `lilin ${tf} tutup kurang (${nLilin} < ${MIN_LILIN_SR} = satu titik swing ±${OPSI_ZONA_SR_BAKU.sayap})`, nLilin };
  const zs = zonaSr(lilin, nLilin - 1);
  const sup = pilihSupport(zs, harga, o);
  if (!sup.length) {
    return { ok: false, alasan: `tidak ada zona support ${tf} (kekuatan ≥ ${o.minKekuatan}, ${pct(o.jarakMin)}–${pct(o.maksKedalaman)} di bawah harga) dari ${zs.length} zona / ${nLilin} lilin`, nLilin };
  }
  const supply = mc / harga;
  const levelMc = sup.map((z) => z.hi * supply);
  const porsi = porsiDca(sup.length);
  const teks = `support ${tf} ${sup.map((z, i) => `${fmtMc(levelMc[i]!)} (k${z.kekuatan}${z.flip ? " flip" : ""}) ${pct(porsi[i]!)}`).join(" → ")} · ${nLilin} lilin`;
  return { ok: true, levelMc, porsi, zona: sup, harga, mc, nLilin, teks, semuaZona: zs, tf };
}

// ---------------------------------------------------------------------------
// Jaringan (diganti uji)
// ---------------------------------------------------------------------------
export interface DepsLevelSr {
  /** Lilin GMGN (resolusi S/R) untuk rentang [fromMs, toMs] (ts dalam DETIK = waktu buka lilin). */
  lilinSr: (chain: Chain, ca: string, resolusi: ResolusiSr, fromMs: number, toMs: number) => Promise<Candle[]>;
  /** Harga & MC sekarang dari SATU pembacaan (MC ÷ harga = supply untuk konversi level). */
  hargaMc: (chain: Chain, ca: string) => Promise<{ harga: number; mc: number } | null>;
}

const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

/** Pola MC yang sama dengan tanggaKol.ts mcGmgn (info.mcap bila ada, kalau tidak harga × circulating_supply). */
async function hargaMcGmgn(chain: Chain, ca: string): Promise<{ harga: number; mc: number } | null> {
  const info = await fetchTokenInfo(chain, ca, 60_000);
  if (!info?.price || !(info.price > 0)) return null;
  const raw = (info.raw ?? {}) as Record<string, unknown>;
  const cs = num(raw.circulating_supply);
  const mc = info.mcap ?? (cs ? info.price * cs : null);
  return mc && mc > 0 ? { harga: info.price, mc } : null;
}

export const DEPS_LEVEL_SR_ASLI: DepsLevelSr = {
  lilinSr: (chain, ca, resolusi, fromMs, toMs) => fetchKlineOpenRentang(chain, ca, resolusi, fromMs, toMs),
  hargaMc: hargaMcGmgn,
};

/**
 * Level tangga dari zona SUPPORT (tanggaLive.resolusiSr, bawaan 1H sejak 25 Sep malam) untuk (chain, ca) pada waktuMs:
 * harga/MC sekarang dibaca dulu (murah), lalu lilin sepanjang tanggaLive.lookbackLilinSr lilin (× resolusiMs) sampai waktuMs;
 * hanya lilin yang sudah tutup dipakai. Galat jaringan → ok false.
 */
export async function levelSupport(q: { chain: Chain; ca: string; waktuMs: number }, deps: Partial<DepsLevelSr> = {}): Promise<HasilLevelSupport> {
  const d: DepsLevelSr = { ...DEPS_LEVEL_SR_ASLI, ...deps };
  let hm: { harga: number; mc: number } | null = null;
  try { hm = await d.hargaMc(q.chain, q.ca); } catch { hm = null; }
  if (!hm) return { ok: false, alasan: "harga/MC GMGN tak terbaca", nLilin: 0 };
  const resolusi = getConfig().tanggaLive.resolusiSr;
  const lebar = resolusiMs(resolusi);
  const dari = q.waktuMs - getConfig().tanggaLive.lookbackLilinSr * lebar;
  let candles: Candle[];
  try { candles = await d.lilinSr(q.chain, q.ca, resolusi, dari, q.waktuMs); } catch (err) { return { ok: false, alasan: `lilin ${labelSr(resolusi)} GMGN gagal: ${String(err).slice(0, 120)}`, nLilin: 0 }; }
  return hitungLevelSupport(lilinTutup(candles, q.waktuMs, dari, lebar), hm.harga, hm.mc, resolusi);
}
