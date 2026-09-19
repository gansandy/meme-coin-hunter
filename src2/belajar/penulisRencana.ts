// ============================================================================
// PENULIS RENCANA (PR-1, 19 Sep 2026) — BOT MENIRU CARA GRUP MEMEBADI, SEPENUHNYA SENDIRI.
//
// Perintah pemilik: "tiru cara grup MEMEBADI sepenuhnya oleh BOT — alpha dari banyak sumber kita sendiri →
// forensik bot → bot MENULIS TRADING PLAN (level support + Fibonacci) → kartu ke pemilik."
//
//   SUMBER ALPHA KITA (24 j)            FORENSIK                RENCANA (murni)            KARTU + PELACAK
//   kol_alert · dex_trending · ──► gerbang cepat BD (8) ──► level horizontal cara ──► 📐 RENCANA BOT
//   semesta30 · x_sebut ·               + label scanGrup       mereka + fib 0,5/       + rencana_bot
//   tesis_ledger · badi_pesan           (❔ = UNKNOWN,         0,618/0,786 → A/B/C      + hasil TP1 vs SL
//                                        BUKAN ✅)             dengan R:R & SKIP
//
// YANG DIPAKAI ULANG (tidak ditulis ulang): `gerbangBd` (8 gerbang cepat MEMEBADI, aturan UNKNOWN-nya utuh),
// `impulsTerakhir` + `levelFibonacci` + `konfluensiFib` dari `keputusan/support.ts`, `fetchKlineOpen` (OHLCV),
// `barisScanRingkas` (label Rick/TokenScan). Skor `support.ts` TIDAK disentuh — eksperimen beku memakainya apa adanya.
//
// BATAS YANG DISENGAJA:
//   • PAPER & KARTU SAJA. Modul ini tidak pernah membuka posisi, tidak pernah memanggil eksekutor, dan tidak
//     terhubung ke `pt.varianGerbang`. Pelacak hasil hanya MENANDAI lilin berikutnya.
//   • Rencana ditulis dalam satuan MARKET CAP (seperti kartu mereka), lewat `pasokan = mcap / harga` yang diukur
//     as-of. Pasokan tidak terukur → TIDAK ADA RENCANA (bukan menebak dengan satuan harga).
//   • TANPA LOOK-AHEAD: seluruh level dihitung dari lilin dengan `ts ≤ asOf`; pelacak hasil hanya membaca lilin
//     dengan `ts > asOf`.
//   • Gerbang cepat: REJECT → tidak pernah ditulis. UNKNOWN → rencana boleh ditulis TETAPI kartunya berlabel
//     "❔ gerbang wajib tidak terukur — BUKAN lolos", tidak pernah dicetak ✅, dan selalu kalah prioritas dari LOLOS.
//   • Ini rencana MESIN yang BELUM TERBUKTI. Tidak ada klaim hit rate sampai `hasil_json` terisi cukup banyak.
//
// PR-2 (19 Sep 2026, bukti gambar Badidoyo RICH 11 Sep & kasus COINCAT 19 Sep) — PR-1 tetap terdaftar & beku:
//   • FIB CARA BADIDOYO: 0 = DASAR impuls (low sumbu), 1 = PUNCAK (high sumbu); level 0,236·0,382·0,5·0,618·0,786
//     (`levelFibDariDasar`). MAJOR = level struktur berimpit 0,5 ATAU 0,618 (titik awal, bukan temuan).
//     Harga as-of di bawah 0,236 → `strukturHabis`: skenario beli-di-support (A/B) TIDAK diterbitkan.
//   • POOL MUDA: lilin 15 m kurang → 5 m → 1 m (`ambilLilinMc` dengan opsi `mundur`); resolusi dicatat di rencana & kartu.
//   • PANGKAL IMPULS = garis KONSOLIDASI tepat sebelum lompatan terbesar (median close lilin konsolidasi), bukan low satu lilin.
//   Baris `rencana_bot` lama (PR-1) tetap terbaca; rekap `/rencana` memisahkan versi.
//
// Uji sintetis tanpa jaringan: `npx tsx src2/alat/uji-penulis-rencana.ts`.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { fetchKlineOpen, fetchTokenInfo } from "../collectors/gmgnOpen.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { Candle, Chain, DiscoveredToken } from "../collectors/types.js";
import { levelFibDariDasar, type LevelFib } from "../keputusan/support.js";
import { gerbangBd, paramBd, rugAsOf, type HasilGerbang } from "./bd.js";
import { barisScanRingkas, type DataScan, type HasilScan } from "./scanGrup.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

export const KODE_PR = "PR";
export const VERSI_ATURAN_PR = "PR-2";

/** Resolusi lilin yang boleh dipakai penulis rencana (PR-2: 15 m baku; 5 m / 1 m hanya untuk pool muda). */
export type ResolusiPr = "15m" | "5m" | "1m";
export const MENIT_RESOLUSI: Record<ResolusiPr, number> = { "15m": 15, "5m": 5, "1m": 1 };

// ═══════════════════════════ 1. Tipe ═══════════════════════════

/** Satu lilin (15 m baku; 5 m / 1 m untuk pool muda) dalam satuan MARKET CAP USD. `ts` = ms UTC pembuka lilin. */
export interface LilinMc { ts: number; open: number; high: number; low: number; close: number; vol: number }

export type JenisLevel = "retest-breakout" | "pangkal-impuls" | "dasar-rentang";

export interface LevelStruktur {
  jenis: JenisLevel;
  lo: number; hi: number; tengah: number;
  /** Berapa kali low lilin menguji zona ini (as-of). */
  sentuh: number;
  /** Volume yang berputar di dalam zona (satuan sumber lilin). */
  vol: number;
  /** Label konfluensi fib siap tempel, atau null. */
  fib: string | null;
  /** true = zona berimpit fib 0,5 atau 0,618 (cara Badidoyo, 0 = dasar) → "MAJOR". PR-1 lama: hanya 0,618 dari puncak. */
  major: boolean;
  catatan: string;
}

export interface Resistance { harga: number; jenis: "pivot" | "ath" }

export type KodeSkenario = "A" | "B" | "C";

export interface Skenario {
  kode: KodeSkenario;
  nama: string;
  /** false = SKIP (R:R < minimum, atau target/invalidasi tidak terdefinisi). */
  ambil: boolean;
  alasanSkip: string | null;
  zonaLo: number; zonaHi: number; entry: number; sl: number;
  tp: number[];
  rr: number | null;
  konfirmasi: string;
  dasar: string;
  major: boolean;
}

export interface Rencana {
  ada: boolean;
  alasan: string;
  asOf: number;
  mcKini: number | null;
  ath: number | null;
  invalidasi: number | null;
  impuls: { low: number; high: number; tsLow: number; tsHigh: number } | null;
  fib: LevelFib[];
  level: LevelStruktur[];
  resistance: Resistance[];
  skenario: Skenario[];
  catatanUkuran: string;
  nLilin: number;
  versiAturan: string;
  /** PR-2: resolusi lilin yang dipakai (disimpulkan dari jarak antar-lilin). Rencana PR-1 lama tidak punya medan ini. */
  resolusi?: ResolusiPr;
  /** PR-2: harga as-of di bawah fib 0,236 (0 = dasar) → struktur impuls habis, cara baca Badidoyo = SKIP. */
  strukturHabis?: boolean;
}

export interface OpsiRencana {
  /** Lilin 15 m minimum sebelum rencana boleh ditulis (24 j = 96 lilin; 32 = 8 jam, batas paling longgar). */
  minBar: number;
  /** PR-2 — minimum lilin untuk resolusi cadangan pool muda. */
  minBar5m: number;
  minBar1m: number;
  /** PR-2 — lilin bersebelahan dianggap satu konsolidasi dengan lilin pangkal bila close-nya dalam ± ini persen dari close pangkal. */
  konsolidasiPct: number;
  /** Lebar zona di sekitar level, ± persen. */
  zonaLebarPct: number;
  /** Toleransi konfluensi fib (persen). */
  tolFibPct: number;
  /** R:R minimum sebelum skenario dianggap layak; di bawah ini → SKIP. */
  rrMin: number;
  /** Jarak pivot (bar kiri & kanan) untuk swing high/low. */
  pivotN: number;
  /** Jumlah bin simpul volume. */
  binVolume: number;
  /** Panjang maksimum satu impuls (lilin) saat mencari pangkal impuls. */
  impulsMaksBar: number;
  /** Kenaikan minimum yang dianggap impuls (kali). */
  impulsMinKali: number;
  /** Breakout dianggap sah bila ada close ≥ level × (1 + ini/100) SESUDAH level terbentuk. */
  breakoutMinPct: number;
  /** Buffer di bawah level berikutnya untuk SL. */
  slBufferPct: number;
  /** Level dianggap sama bila jaraknya ≤ ini persen (dedup). */
  dedupPct: number;
  /** Likuiditas pool USD untuk catatan ukuran; null = ❔. */
  likuiditasUsd: number | null;
}

export const OPSI_RENCANA: OpsiRencana = {
  minBar: 32, minBar5m: 24, minBar1m: 30, konsolidasiPct: 10, zonaLebarPct: 5, tolFibPct: 3, rrMin: 1.5, pivotN: 2, binVolume: 40,
  impulsMaksBar: 8, impulsMinKali: 1.3, breakoutMinPct: 2, slBufferPct: 3, dedupPct: 3,
  likuiditasUsd: null,
};

// ═══════════════════════════ 2. Penulis rencana — MURNI (tanpa DB, tanpa jaringan) ═══════════════════════════

const uangMc = (n: number | null): string =>
  n === null || !Number.isFinite(n) ? "❔"
    : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}M`
      : n >= 1e6 ? `$${(n / 1e6).toFixed(2)} jt`
        : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}k`
          : `$${n.toFixed(0)}`;

const kosongRencana = (asOf: number, alasan: string, nLilin: number, mcKini: number | null = null): Rencana => ({
  ada: false, alasan, asOf, mcKini, ath: null, invalidasi: null, impuls: null, fib: [],
  level: [], resistance: [], skenario: [], catatanUkuran: "", nLilin, versiAturan: VERSI_ATURAN_PR,
});

/** Pivot high/low klasik: `high[i]` ≥ tetangga n bar kiri & kanan (dan sebaliknya). Murni. */
export function pivotIdx(l: LilinMc[], n: number): { high: number[]; low: number[] } {
  const high: number[] = [], low: number[] = [];
  for (let i = n; i < l.length - n; i++) {
    let ph = true, pl = true;
    for (let j = i - n; j <= i + n; j++) {
      if (j === i) continue;
      if (l[j]!.high >= l[i]!.high) ph = false;
      if (l[j]!.low <= l[i]!.low) pl = false;
    }
    if (ph) high.push(i);
    if (pl) low.push(i);
  }
  return { high, low };
}

/**
 * Tiga cara mereka menaruh level horizontal, dihitung dari lilin 15 m (as-of):
 *   (a) RETEST BREAKOUT — pivot high yang SUDAH ditembus (ada close ≥ level × 1,02 sesudahnya) dan kini di bawah harga;
 *   (b) PANGKAL IMPULS  — low lilin pembuka lompatan terbesar (≥ `impulsMinKali`× dalam ≤ `impulsMaksBar` lilin);
 *   (c) DASAR RENTANG   — bin harga dengan volume terbanyak yang low-nya diuji ≥ 2× dan berada di bawah harga.
 * Level yang berjarak ≤ `dedupPct` % digabung (prioritas: retest > pangkal impuls > dasar rentang).
 */
export function levelStruktur(l: LilinMc[], o: OpsiRencana): LevelStruktur[] {
  const out: LevelStruktur[] = [];
  if (l.length < 4) return out;
  const mcKini = l[l.length - 1]!.close;
  const piv = pivotIdx(l, o.pivotN);

  // (a) retest breakout
  for (const i of piv.high) {
    const lvl = l[i]!.high;
    if (!(lvl > 0) || lvl >= mcKini) continue;
    let tembus = false;
    for (let j = i + 1; j < l.length; j++) if (l[j]!.close >= lvl * (1 + o.breakoutMinPct / 100)) { tembus = true; break; }
    if (!tembus) continue;
    out.push({ jenis: "retest-breakout", lo: lvl * (1 - o.zonaLebarPct / 100), hi: lvl * (1 + o.zonaLebarPct / 100), tengah: lvl, sentuh: 0, vol: 0, fib: null, major: false, catatan: `puncak konsolidasi ${uangMc(lvl)} sudah ditembus, kini di bawah harga` });
  }

  // (b) pangkal impuls
  {
    // PR-2: "lompatan terbesar" = kenaikan MARKET CAP terbesar dalam USD (yang terlihat mata di chart), dengan syarat ≥ impulsMinKali×.
    // PR-1 memilih RASIO terbesar — pada COINCAT nyata itu memilih loncatan bonding curve $3k→$20k, bukan $45K→$200K yang digambar Badidoyo.
    let terbaik: { i: number; kali: number; naik: number } | null = null;
    for (let i = 0; i < l.length - 1; i++) {
      for (let k = 1; k <= o.impulsMaksBar && i + k < l.length; k++) {
        const kali = l[i]!.low > 0 ? l[i + k]!.high / l[i]!.low : 0;
        const naik = l[i + k]!.high - l[i]!.low;
        if (kali >= o.impulsMinKali && (terbaik === null || naik > terbaik.naik)) terbaik = { i, kali, naik };
      }
    }
    if (terbaik !== null) {
      // PR-2: level = garis KONSOLIDASI tepat sebelum lompatan (median CLOSE lilin bersebelahan yang close-nya ± konsolidasiPct dari badan-bawah lilin pangkal),
      // bukan low satu lilin — Badidoyo menaruh garis COINCAT $45K di tengah-bawah konsolidasi $40–50K, bukan di sumbu terendah.
      const c0 = Math.min(l[terbaik.i]!.open, l[terbaik.i]!.close);   // harga konsolidasi SEBELUM lilin pangkal melompat
      const serentang = (c: LilinMc): boolean => Math.abs(c.close - c0) / c0 * 100 <= o.konsolidasiPct;
      const lows: number[] = [c0];
      for (let j = terbaik.i - 1; j >= 0 && serentang(l[j]!); j--) lows.push(l[j]!.close);
      for (let j = terbaik.i + 1; j < l.length && serentang(l[j]!); j++) lows.push(l[j]!.close);
      lows.sort((a, b) => a - b);
      const lvl = lows.length % 2 ? lows[(lows.length - 1) / 2]! : (lows[lows.length / 2 - 1]! + lows[lows.length / 2]!) / 2;
      if (lvl > 0 && lvl < mcKini) {
        out.push({ jenis: "pangkal-impuls", lo: lvl * (1 - o.zonaLebarPct / 100), hi: lvl * (1 + o.zonaLebarPct / 100), tengah: lvl, sentuh: 0, vol: 0, fib: null, major: false, catatan: `dasar konsolidasi (${lows.length} lilin) tepat sebelum lompatan ${terbaik.kali.toFixed(1)}×` });
      }
    }
  }

  // (c) dasar rentang / simpul volume
  {
    const lo = Math.min(...l.map((x) => x.low).filter((x) => x > 0));
    const hi = Math.max(...l.map((x) => x.high));
    if (lo > 0 && hi > lo) {
      const lebar = (hi - lo) / o.binVolume;
      const bin = Array.from({ length: o.binVolume }, () => ({ vol: 0, uji: 0 }));
      const idx = (h: number): number => Math.max(0, Math.min(o.binVolume - 1, Math.floor((h - lo) / lebar)));
      for (const c of l) {
        bin[idx((c.high + c.low + c.close) / 3)]!.vol += c.vol;
        bin[idx(c.low)]!.uji += 1;
      }
      let best = -1;
      for (let i = 0; i < bin.length; i++) {
        const tengah = lo + (i + 0.5) * lebar;
        if (tengah >= mcKini || bin[i]!.uji < 2 || bin[i]!.vol <= 0) continue;
        if (best < 0 || bin[i]!.vol > bin[best]!.vol) best = i;
      }
      if (best >= 0) {
        const zlo = lo + best * lebar, zhi = lo + (best + 1) * lebar;
        out.push({ jenis: "dasar-rentang", lo: zlo, hi: zhi, tengah: (zlo + zhi) / 2, sentuh: bin[best]!.uji, vol: bin[best]!.vol, fib: null, major: false, catatan: `simpul volume, low diuji ${bin[best]!.uji}×` });
      }
    }
  }

  // hitung sentuhan & volume tiap zona, lalu dedup (prioritas jenis)
  const prioritas: Record<JenisLevel, number> = { "retest-breakout": 3, "pangkal-impuls": 2, "dasar-rentang": 1 };
  for (const z of out) {
    let n = 0, v = 0;
    for (const c of l) if (c.low <= z.hi && c.high >= z.lo) { n++; v += c.vol; }
    if (z.jenis !== "dasar-rentang") { z.sentuh = n; z.vol = v; }
  }
  const urut = [...out].sort((a, b) => prioritas[b.jenis] - prioritas[a.jenis] || b.sentuh - a.sentuh);
  const simpan: LevelStruktur[] = [];
  for (const z of urut) {
    if (simpan.some((s) => Math.abs(s.tengah - z.tengah) / z.tengah * 100 <= o.dedupPct)) continue;
    simpan.push(z);
  }
  return simpan.sort((a, b) => b.tengah - a.tengah);
}

/** Resistance di ATAS harga sekarang: pivot high + ATH jendela, dedup. Murni. */
export function resistanceDi(l: LilinMc[], o: OpsiRencana): Resistance[] {
  const mcKini = l[l.length - 1]!.close;
  const piv = pivotIdx(l, o.pivotN);
  const kandidat: Resistance[] = [];
  for (const i of piv.high) if (l[i]!.high > mcKini) kandidat.push({ harga: l[i]!.high, jenis: "pivot" });
  const ath = Math.max(...l.map((x) => x.high));
  if (ath > mcKini) kandidat.push({ harga: ath, jenis: "ath" });
  kandidat.sort((a, b) => a.harga - b.harga);
  const out: Resistance[] = [];
  for (const r of kandidat) {
    if (out.some((s) => Math.abs(s.harga - r.harga) / r.harga * 100 <= o.dedupPct)) continue;
    out.push(r);
  }
  return out;
}

const teksRasio = (r: number): string => String(r).replace(".", ",");
/** Uang ringkas satu desimal untuk label fib — meniru tulisan di chart mereka ("$52,3K"). */
const uangFib = (n: number): string =>
  n >= 1e6 ? `$${(n / 1e6).toFixed(2).replace(".", ",")}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1).replace(".", ",")}K` : `$${n.toFixed(0)}`;
/** Label satu level fib cara Badidoyo: "fib 0,382 ($52,3K)". */
export const labelFib = (f: LevelFib): string => `fib ${teksRasio(f.rasio)} (${uangFib(f.harga)})`;

/** Impuls cara menggambar di chart: PUNCAK = high sumbu tertinggi (as-of), DASAR = low sumbu terendah sampai dengan puncak itu. Murni. */
export function impulsSumbu(l: LilinMc[]): { low: number; high: number; tsLow: number; tsHigh: number } | null {
  if (l.length < 2) return null;
  let iH = 0;
  for (let i = 1; i < l.length; i++) if (l[i]!.high > l[iH]!.high) iH = i;
  let iL = 0;
  for (let i = 1; i <= iH; i++) if (l[i]!.low < l[iL]!.low) iL = i;
  const h = { low: l[iL]!.low, high: l[iH]!.high, tsLow: l[iL]!.ts, tsHigh: l[iH]!.ts };
  return h.high > h.low ? h : null;
}

/** Level fib (0 = dasar) yang berimpit ≤ `tolPct` % dengan zona [lo, hi]; yang terdekat, atau null. Murni. */
export function fibBerimpit(lo: number, hi: number, fib: LevelFib[], tolPct: number): { f: LevelFib; jarakPct: number } | null {
  const tengah = (lo + hi) / 2;
  if (!(tengah > 0)) return null;
  const c = fib.map((f) => ({ f, jarakPct: Math.abs(f.harga - tengah) / tengah * 100 }))
    .filter((x) => x.jarakPct <= tolPct).sort((a, b) => a.jarakPct - b.jarakPct);
  return c[0] ?? null;
}

/** Resolusi disimpulkan dari median jarak antar-lilin (tanpa mengubah tanda tangan pemanggil lama). */
export function resolusiDari(l: LilinMc[]): ResolusiPr {
  if (l.length < 2) return "15m";
  const d: number[] = [];
  for (let i = 1; i < l.length; i++) d.push(l[i]!.ts - l[i - 1]!.ts);
  d.sort((a, b) => a - b);
  const m = d[Math.floor(d.length / 2)]! / 60e3;
  return m <= 2.5 ? "1m" : m <= 9 ? "5m" : "15m";
}
export const minBarUntuk = (o: OpsiRencana, r: ResolusiPr): number => (r === "15m" ? o.minBar : r === "5m" ? o.minBar5m : o.minBar1m);

/**
 * RENCANA LENGKAP — fungsi MURNI (tanpa I/O), satuan MARKET CAP.
 *
 * Skenario mereka: A = retest dangkal (level struktur TERTINGGI di bawah harga), B = pullback dalam (level struktur
 * TERDALAM yang masih di atas invalidasi), C = kejar di atas resistance terdekat. Tiap skenario mendapat zona,
 * syarat konfirmasi (close 15 m di atas batas bawah zona), SL (close 15 m di bawah level struktur BERIKUTNYA),
 * TP1–3 (resistance berikutnya / ATH) dan R:R. R:R < `rrMin` → SKIP, bukan dipaksakan.
 */
export function tulisRencana(lilinIn: LilinMc[], pada: number, opsiIn?: Partial<OpsiRencana>): Rencana {
  const o: OpsiRencana = { ...OPSI_RENCANA, ...(opsiIn ?? {}) };
  const l = lilinIn
    .filter((c) => c.ts <= pada && c.low > 0 && c.high >= c.low && c.close > 0)
    .sort((a, b) => a.ts - b.ts);
  const resolusi = resolusiDari(l);
  const tf = `${MENIT_RESOLUSI[resolusi]} m`;
  const minBar = minBarUntuk(o, resolusi);
  if (l.length < minBar) { const k = kosongRencana(pada, `data kurang: ${l.length} lilin ${tf} ≤ as-of (minimum ${minBar})`, l.length); k.resolusi = resolusi; return k; }

  const mcKini = l[l.length - 1]!.close;
  const ath = Math.max(...l.map((x) => x.high));
  const impuls = impulsSumbu(l);
  const fib = impuls ? levelFibDariDasar(impuls.low, impuls.high) : [];
  const f236 = fib.find((f) => f.rasio === 0.236) ?? null;
  const strukturHabis = f236 !== null && mcKini < f236.harga;
  const level = levelStruktur(l, o);
  for (const z of level) {
    const k = fibBerimpit(z.lo, z.hi, fib, o.tolFibPct);
    z.fib = k ? `${labelFib(k.f)} beda ${k.jarakPct.toFixed(1)} %` : null;
    z.major = k !== null && (k.f.rasio === 0.5 || k.f.rasio === 0.618);
  }
  const resistance = resistanceDi(l, o);
  const invalidasi = impuls ? impuls.low : Math.min(...l.map((x) => x.low));

  if (level.length === 0) {
    const r = kosongRencana(pada, "tidak ada level struktur di bawah harga (belum ada breakout yang diretest, pangkal impuls, maupun simpul volume yang diuji ≥ 2×)", l.length, mcKini);
    r.ath = ath; r.impuls = impuls; r.fib = fib; r.resistance = resistance; r.invalidasi = invalidasi;
    r.resolusi = resolusi; r.strukturHabis = strukturHabis;
    return r;
  }

  const tpDari = (entry: number): number[] => {
    const t = resistance.filter((r) => r.harga > entry * 1.02).map((r) => r.harga);
    if (t.length === 0 && ath > entry * 1.02) t.push(ath);
    return t.slice(0, 3);
  };
  const levelBawah = (batas: number): number | null => {
    const c = level.filter((z) => z.tengah < batas * 0.995).map((z) => z.lo);
    return c.length ? Math.max(...c) : null;
  };
  const buat = (kode: KodeSkenario, nama: string, zonaLo: number, zonaHi: number, dasar: string, major: boolean, konfirmasi: string): Skenario => {
    const entry = (zonaLo + zonaHi) / 2;
    const bawah = levelBawah(zonaLo);
    const sl = (bawah ?? invalidasi) * (1 - o.slBufferPct / 100);
    const tp = tpDari(entry);
    const rr = tp.length && entry > sl ? (tp[0]! - entry) / (entry - sl) : null;
    const alasanSkip = tp.length === 0 ? "tidak ada resistance/ATH di atas entry → target tidak terdefinisi"
      : entry <= sl ? "SL di atas entry (level struktur bertumpuk) → tidak layak"
        : rr !== null && rr < o.rrMin ? `R:R ${rr.toFixed(2)} < ${o.rrMin}` : null;
    // PR-2: harga sudah di bawah fib 0,236 → beli-di-support (A/B) dari impuls ini TIDAK diterbitkan. C (kejar breakout) bukan beli-di-support.
    const habis = strukturHabis && kode !== "C" ? `di bawah ${labelFib(f236!)} — struktur impuls habis (cara baca Badidoyo: SKIP)` : null;
    const skip = habis ?? alasanSkip;
    return { kode, nama, ambil: skip === null, alasanSkip: skip, zonaLo, zonaHi, entry, sl, tp, rr, konfirmasi, dasar, major };
  };

  const dangkal = level[0]!;                                        // level tertinggi di bawah harga
  // PR-2: level DI BAWAH pangkal impuls milik struktur sebelumnya (COINCAT nyata: retest bonding curve $7k) — bukan "pullback dalam" impuls ini.
  const pangkal = level.find((z) => z.jenis === "pangkal-impuls") ?? null;
  const lantaiB = pangkal ? pangkal.tengah * (1 - o.dedupPct / 100) : 0;
  const dalamKandidat = level.filter((z) => z.hi > invalidasi && z.tengah >= lantaiB);   // PR-2: dasar = low SUMBU, jadi zona pangkal impuls boleh menempel di atasnya
  const dalam = dalamKandidat.length ? dalamKandidat[dalamKandidat.length - 1]! : null;
  const skenario: Skenario[] = [];

  skenario.push(buat("A", "retest dangkal", dangkal.lo, dangkal.hi,
    `${dangkal.jenis} ${uangMc(dangkal.tengah)}${dangkal.fib ? ` · ${dangkal.fib}` : ""}`, dangkal.major,
    `close ${tf} di atas ${uangMc(dangkal.lo)} (batas bawah zona)`));

  if (dalam !== null && dalam !== dangkal) {
    skenario.push(buat("B", "pullback dalam", dalam.lo, dalam.hi,
      `${dalam.jenis} ${uangMc(dalam.tengah)}${dalam.fib ? ` · ${dalam.fib}` : ""} (level terdalam masih di atas invalidasi ${uangMc(invalidasi)})`, dalam.major,
      `close ${tf} di atas ${uangMc(dalam.lo)} (batas bawah zona)`));
  } else {
    skenario.push({
      kode: "B", nama: "pullback dalam", ambil: false,
      alasanSkip: "hanya satu level struktur di atas invalidasi — skenario B sama dengan A, tidak ditulis dua kali",
      zonaLo: dangkal.lo, zonaHi: dangkal.hi, entry: dangkal.tengah, sl: invalidasi * (1 - o.slBufferPct / 100),
      tp: [], rr: null, konfirmasi: "—", dasar: `invalidasi ${uangMc(invalidasi)}`, major: false,
    });
  }

  const rTerdekat = resistance[0] ?? null;
  if (rTerdekat !== null) {
    const lo = rTerdekat.harga, hi = rTerdekat.harga * (1 + o.zonaLebarPct / 100);
    skenario.push(buat("C", "kejar di atas resistance", lo, hi,
      `resistance ${rTerdekat.jenis === "ath" ? "ATH" : "pivot"} ${uangMc(rTerdekat.harga)}`, false,
      `close ${tf} DI ATAS ${uangMc(rTerdekat.harga)} (tanpa itu: tidak mengejar)`));
  } else {
    skenario.push({
      kode: "C", nama: "kejar di atas resistance", ambil: false,
      alasanSkip: "harga sudah di ATH jendela — tidak ada resistance untuk ditembus, target tidak terdefinisi",
      zonaLo: mcKini, zonaHi: mcKini, entry: mcKini, sl: dangkal.lo * (1 - o.slBufferPct / 100),
      tp: [], rr: null, konfirmasi: "—", dasar: "ATH jendela", major: false,
    });
  }

  const catatanUkuran = o.likuiditasUsd !== null && o.likuiditasUsd > 0
    ? `Ukuran ≤ 1–2 % likuiditas pool (${uangMc(o.likuiditasUsd)}) = $${(o.likuiditasUsd * 0.01).toFixed(0)}–$${(o.likuiditasUsd * 0.02).toFixed(0)} per posisi`
    : "Ukuran: likuiditas pool ❔ tidak terukur — batas 1–2 % tidak bisa dihitung, jangan pakai ukuran tebakan";

  return {
    ada: true,
    alasan: `${level.length} level struktur · ${resistance.length} resistance · ${skenario.filter((s) => s.ambil).length}/3 skenario layak · lilin ${tf}${strukturHabis ? " · STRUKTUR HABIS (di bawah fib 0,236)" : ""}`,
    asOf: pada, mcKini, ath, invalidasi, impuls, fib, level, resistance, skenario, catatanUkuran,
    nLilin: l.length, versiAturan: VERSI_ATURAN_PR, resolusi, strukturHabis,
  };
}

// ═══════════════════════════ 3. Pelacak hasil (paper, TANPA posisi) ═══════════════════════════

export type HasilKode = "TIDAK_SENTUH" | "BERJALAN" | "TP1" | "SL";
export interface HasilSkenario {
  kode: KodeSkenario; sentuh: boolean; sentuhPada: number | null;
  hasil: HasilKode; hasilPada: number | null; catatan: string;
}

/**
 * Tandai tiap skenario pada lilin SESUDAH `asOf`: apakah zona tersentuh, lalu mana yang lebih dulu — TP1 atau SL.
 * A & B disentuh dari ATAS (`low ≤ zonaHi`), C dari BAWAH (`high ≥ zonaLo`). SL memakai CLOSE 15 m (aturan kartu),
 * TP1 memakai HIGH. Bila keduanya terjadi pada lilin yang sama, SL yang dicatat (konservatif, tidak mengarang urutan).
 * Murni: tanpa DB, tanpa jaringan.
 */
export function lacakHasil(skenario: Skenario[], lilinSesudah: LilinMc[], asOf: number): HasilSkenario[] {
  const l = lilinSesudah.filter((c) => c.ts > asOf && c.low > 0).sort((a, b) => a.ts - b.ts);
  return skenario.map((s) => {
    if (!s.ambil) return { kode: s.kode, sentuh: false, sentuhPada: null, hasil: "TIDAK_SENTUH" as HasilKode, hasilPada: null, catatan: `SKIP: ${s.alasanSkip ?? "—"}` };
    let iSentuh = -1;
    for (let i = 0; i < l.length; i++) {
      const kena = s.kode === "C" ? l[i]!.high >= s.zonaLo : l[i]!.low <= s.zonaHi;
      if (kena) { iSentuh = i; break; }
    }
    if (iSentuh < 0) return { kode: s.kode, sentuh: false, sentuhPada: null, hasil: "TIDAK_SENTUH", hasilPada: null, catatan: `zona ${uangMc(s.zonaLo)}–${uangMc(s.zonaHi)} belum tersentuh dalam ${l.length} lilin` };
    const tp1 = s.tp[0] ?? null;
    for (let i = iSentuh; i < l.length; i++) {
      const kenaSl = l[i]!.close <= s.sl;
      const kenaTp = tp1 !== null && l[i]!.high >= tp1;
      if (kenaSl) return { kode: s.kode, sentuh: true, sentuhPada: l[iSentuh]!.ts, hasil: "SL", hasilPada: l[i]!.ts, catatan: `close ${uangMc(l[i]!.close)} ≤ SL ${uangMc(s.sl)}` };
      if (kenaTp) return { kode: s.kode, sentuh: true, sentuhPada: l[iSentuh]!.ts, hasil: "TP1", hasilPada: l[i]!.ts, catatan: `high ${uangMc(l[i]!.high)} ≥ TP1 ${uangMc(tp1!)}` };
    }
    return { kode: s.kode, sentuh: true, sentuhPada: l[iSentuh]!.ts, hasil: "BERJALAN", hasilPada: null, catatan: "zona tersentuh, belum TP1 maupun SL" };
  });
}

// ═══════════════════════════ 4. Kandidat: sumber alpha kita sendiri (24 jam) ═══════════════════════════

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean =>
  !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);

// Semesta alpha DIPINDAH ke modul bersama `pipa/semestaAlpha.ts` (19 Sep 2026, Pipa Fase 1) — isi fungsi tidak berubah;
// diekspor ulang di sini supaya pemanggil & uji lama tetap bekerja.
import { semestaRencana, type KandidatRencana, type SumberAlpha } from "../pipa/semestaAlpha.js";
export { semestaRencana, type KandidatRencana, type SumberAlpha };

// ═══════════════════════════ 5. Forensik: gerbang cepat BD + label scanGrup ═══════════════════════════

export interface Forensik { gerbang: HasilGerbang | null; scan: string | null; liq: number | null; mcap: number | null; pasokan: number | null }

/** Baca fakta as-of dari `token_snapshots` lalu jalankan `gerbangBd` (8 gerbang cepat MEMEBADI) apa adanya. */
export function forensikRencana(db: Database.Database, tokenId: number | null, ca: string, kini: number): Forensik {
  const p = paramBd();
  let mcap: number | null = null, liq: number | null = null, pasokan: number | null = null;
  let gerbang: HasilGerbang | null = null;
  if (tokenId !== null) {
    const s = aman(() => db.prepare(
      "SELECT price_usd p, liquidity_usd liq, mcap_usd mcap, holder_count hold, vol24h_usd vol24 FROM token_snapshots WHERE token_id = ? AND ts <= ? AND price_usd > 0 ORDER BY ts DESC LIMIT 1",
    ).get(tokenId, kini) as { p: number; liq: number | null; mcap: number | null; hold: number | null; vol24: number | null } | undefined, undefined);
    if (s) {
      mcap = s.mcap; liq = s.liq;
      if (s.mcap !== null && s.mcap > 0 && s.p > 0) pasokan = s.mcap / s.p;
      const tok = aman(() => db.prepare("SELECT security_json, gmgn_json FROM tokens WHERE id = ?").get(tokenId) as { security_json: string | null; gmgn_json: string | null } | undefined, undefined);
      const top10 = aman(() => {
        const sec = JSON.parse(tok?.security_json ?? "null") as { top10HolderPct?: number } | null;
        if (sec && typeof sec.top10HolderPct === "number") return sec.top10HolderPct;
        const g = JSON.parse(tok?.gmgn_json ?? "null") as { top10HolderRate?: number } | null;
        if (g && typeof g.top10HolderRate === "number") return g.top10HolderRate <= 1 ? g.top10HolderRate * 100 : g.top10HolderRate;
        return null;
      }, null);
      gerbang = gerbangBd({
        mcapUsd: s.mcap, liqUsd: s.liq, vol24Usd: s.vol24, holder: s.hold,
        swapPerJam: null, top10Pct: top10, rug: rugAsOf(db, tokenId, kini),
      }, p);
    }
  }
  return { gerbang, scan: labelScan(db, ca), liq, mcap, pasokan };
}

/** Label bot pemindai grup (Rick/TokenScan) bila balasan terakhir masih tersimpan. LABEL, bukan gerbang. */
export function labelScan(db: Database.Database, ca: string): string | null {
  if (!adaTabel(db, "scan_bot")) return null;
  const r = aman(() => db.prepare(
    "SELECT bot, teks_mentah, json_terurai, diminta_pada, dibalas_pada, latensi_ms, chain FROM scan_bot WHERE ca = ? COLLATE NOCASE AND json_terurai IS NOT NULL ORDER BY diminta_pada DESC LIMIT 1",
  ).get(ca) as { bot: string | null; teks_mentah: string | null; json_terurai: string; diminta_pada: number; dibalas_pada: number | null; latensi_ms: number | null; chain: string | null } | undefined, undefined);
  if (!r) return null;
  const data = aman(() => JSON.parse(r.json_terurai) as DataScan, null);
  if (!data) return null;
  const h: HasilScan = {
    ca, chain: r.chain, bot: r.bot, diminta: r.diminta_pada, dibalas: r.dibalas_pada,
    latensiMs: r.latensi_ms, teksMentah: r.teks_mentah ?? "(tersimpan)", data, dariCache: true, gagal: false, alasan: null,
  };
  return aman(() => barisScanRingkas(h), null);
}

// ═══════════════════════════ 6. Kartu ═══════════════════════════

const KV_KARTU_PR = "pr_kartu_jam";

export interface FaktaRencana {
  symbol: string | null; chain: string; ca: string;
  sumber: SumberAlpha[]; sumberPertama: SumberAlpha;
  gerbang: HasilGerbang | null; scan: string | null; liq: number | null;
}

/** Kartu `📐 RENCANA BOT` — forensik, struktur, skenario A/B/C dengan angka, dan peringatan jujur. */
export function kartuRencana(f: FaktaRencana, r: Rencana): string {
  const g = f.gerbang;
  const ikon = (v: string): string => (v === "lolos" ? "✅" : v === "warn" ? "⚠️" : v === "gagal" ? "❌" : "❔");
  const barisGerbang = g
    ? `Gerbang cepat (${g.vonis}, kepatuhan ${g.skorKepatuhanPct} %): ${g.baris.map((b) => `${ikon(b.vonis)} ${b.nama}`).join(" · ")}`
    : "Gerbang cepat: ❔ tidak terukur (tidak ada snapshot as-of) — BUKAN lolos";
  const unknown = g ? g.baris.filter((b) => b.vonis === "unknown").map((b) => b.nama) : [];
  const resK: ResolusiPr = r.resolusi ?? "15m";
  const tfK = `${MENIT_RESOLUSI[resK]} m`;
  const lama = r.versiAturan === "PR-1";   // rencana lama: fib diukur dari PUNCAK — jangan dicetak dengan label cara baru
  const sk = (s: Skenario): string[] => {
    if (!s.ambil) return [`${s.kode}. ${s.nama} — ⛔ SKIP: ${s.alasanSkip}`];
    return [
      `${s.kode}. ${s.nama}${s.major ? " — 🟣 MAJOR (struktur + fib 0,5/0,618)" : ""}`,
      `   Zona ${uangMc(s.zonaLo)}–${uangMc(s.zonaHi)} · ${s.dasar}`,
      `   Konfirmasi: ${s.konfirmasi}`,
      `   SL: close ${tfK} di bawah ${uangMc(s.sl)} · TP ${s.tp.map(uangMc).join(" / ")} · R:R ${s.rr === null ? "❔" : s.rr.toFixed(2)}`,
    ];
  };
  const struktur = r.level.slice(0, 4).map((z) => `   S ${uangMc(z.lo)}–${uangMc(z.hi)} (${z.jenis}, diuji ${z.sentuh}×)${z.fib ? ` · ${z.fib}` : ""}${z.major ? " · MAJOR" : ""}`);
  const res = r.resistance.slice(0, 3).map((x) => `   R ${uangMc(x.harga)} (${x.jenis})`);
  return [
    `📐 RENCANA BOT — $${f.symbol ?? "?"} (${f.chain.toUpperCase()})`,
    `MC ${uangMc(r.mcKini)} · ATH jendela ${uangMc(r.ath)} · likuiditas ${uangMc(f.liq)} · ${r.nLilin} lilin ${tfK}${resK === "15m" ? "" : " — pool muda, level lebih rapuh"}`,
    `Sumber alpha (${f.sumber.length}): ${f.sumber.join(" + ")} · pertama terlihat: ${f.sumberPertama}`,
    barisGerbang,
    unknown.length ? `❔ tidak terukur: ${unknown.join(", ")} — dicatat UNKNOWN, TIDAK PERNAH dibaca sebagai lolos`
      : g ? "Semua gerbang terukur" : "Tidak ada satu pun gerbang yang terukur — jangan baca kartu ini sebagai lolos",
    ...(f.scan ? [f.scan] : []),
    "",
    ...(r.ada
      ? [
        `STRUKTUR (satuan market cap, as-of ${new Date(r.asOf).toISOString().slice(5, 16)}Z):`,
        ...struktur, ...res,
        `   Invalidasi rencana: ${uangMc(r.invalidasi)}${r.impuls ? ` (pangkal impuls ${uangMc(r.impuls.low)} → ${uangMc(r.impuls.high)})` : ""}`,
        ...(!lama && r.fib.length ? [`   Fib (0 = dasar, 1 = puncak): ${r.fib.map(labelFib).join(" · ")}`] : []),
        ...(r.strukturHabis ? [`   ⛔ MC ${uangMc(r.mcKini)} di bawah ${labelFib(r.fib.find((x) => x.rasio === 0.236)!)} — struktur impuls habis (cara baca Badidoyo: SKIP)`] : []),
        "",
        "SKENARIO:",
        ...r.skenario.flatMap(sk),
        "",
        r.catatanUkuran,
      ]
      : [`TIDAK ADA RENCANA — ${r.alasan}`]),
    `⚠️ Rencana MESIN, BELUM TERBUKTI: aturan ${r.versiAturan || VERSI_ATURAN_PR}, paper saja, bukan perintah beli. Hit rate baru sah sesudah kolom hasil rencana_bot terisi (n ≥ 30).`,
    `CA (ketuk untuk salin):\n\`${f.ca}\``,
    `https://gmgn.ai/sol/token/${f.ca}`,
  ].join("\n");
}

function kirimKartuRencana(teks: string, now: number, maksPerJam: number): boolean {
  const lalu = kvGetJson<number[]>(KV_KARTU_PR, []).filter((t) => now - t < 3_600_000);
  if (lalu.length >= maksPerJam) return false;
  notify(teks);
  notifySinyal(teks);
  kvSetJson(KV_KARTU_PR, [...lalu, now]);
  return true;
}

// ═══════════════════════════ 7. Jalur data (GMGN) ═══════════════════════════

const jeda = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
const yieldLoop = (): Promise<void> => new Promise((r) => { setImmediate(r); });

/** Lilin GMGN (harga) → lilin MARKET CAP. `pasokan` = mcap / harga yang diukur as-of. */
export const keMc = (c: Candle[], pasokan: number): LilinMc[] =>
  c.filter((x) => x.close > 0 && x.low > 0).map((x) => ({
    ts: x.ts * 1000, open: x.open * pasokan, high: x.high * pasokan, low: x.low * pasokan, close: x.close * pasokan, vol: x.volume,
  }));

export interface MundurResolusi { minBar: number; minBar5m: number; minBar1m: number; jedaMs: number }
export type AmbilKline = (chain: Chain, ca: string, resolusi: ResolusiPr, jumlah: number) => Promise<Candle[]>;

/**
 * PR-2 — POOL MUDA: 15 m cukup → TIDAK memanggil 5 m. Kurang → 5 m; masih kurang → 1 m; semua kurang → lilin terbanyak
 * dikembalikan apa adanya (penulis akan menjawab "data kurang", bukan menebak). Jeda `jedaMs` antar panggilan.
 * `ambil` bisa disuntik untuk uji tanpa jaringan.
 */
export async function lilinDenganMundur(
  chain: string, ca: string, jumlah: number, m: MundurResolusi,
  ambil: AmbilKline = (ch, a, r, n) => fetchKlineOpen(ch, a, r, n),
): Promise<{ lilin: Candle[]; resolusi: ResolusiPr; dicoba: ResolusiPr[] }> {
  const urut: Array<[ResolusiPr, number]> = [["15m", m.minBar], ["5m", m.minBar5m], ["1m", m.minBar1m]];
  const dicoba: ResolusiPr[] = [];
  let terbaik: { lilin: Candle[]; resolusi: ResolusiPr } = { lilin: [], resolusi: "15m" };
  for (const [r, min] of urut) {
    if (dicoba.length > 0) await jeda(m.jedaMs);
    const c = await ambil(chain as Chain, ca, r, jumlah).catch(() => [] as Candle[]);
    dicoba.push(r);
    if (c.length >= min) return { lilin: c, resolusi: r, dicoba };
    if (c.length > terbaik.lilin.length) terbaik = { lilin: c, resolusi: r };
  }
  return { ...terbaik, dicoba };
}

/**
 * Ambil lilin + pasokan + likuiditas untuk satu token. Tanpa `mundur` = perilaku lama (15 m saja; dipakai pengumpul mikro).
 * Dengan `mundur` (PR-2, penulis rencana & T3): pool muda jatuh ke 5 m lalu 1 m.
 */
export async function ambilLilinMc(
  chain: string, ca: string, jumlah: number, pasokanDb: number | null, liqDb: number | null, mundur?: MundurResolusi,
): Promise<{ lilin: LilinMc[]; pasokan: number | null; liq: number | null; alasan: string | null; resolusi?: ResolusiPr }> {
  const ambil = mundur
    ? await lilinDenganMundur(chain, ca, jumlah, mundur)
    : { lilin: await fetchKlineOpen(chain as Chain, ca, "15m", jumlah).catch(() => [] as Candle[]), resolusi: "15m" as ResolusiPr };
  const c = ambil.lilin;
  if (c.length === 0) return { lilin: [], pasokan: pasokanDb, liq: liqDb, alasan: `GMGN tidak mengembalikan lilin ${mundur ? "15 m / 5 m / 1 m" : "15 m"}` };
  let pasokan = pasokanDb, liq = liqDb;
  if (pasokan === null || !(pasokan > 0)) {
    const info = await fetchTokenInfo(chain as Chain, ca).catch(() => null);
    if (info && info.mcap !== null && info.price !== null && info.price > 0) pasokan = info.mcap / info.price;
    if (liq === null && info) liq = info.liquidity;
  }
  // Cadangan pasokan: GMGN sering mengembalikan harga & likuiditas TETAPI `mcap: null` (terlihat 19 Sep pada DOG/XP/
  // HUHCAT). DexScreener memuat marketCap/fdv, jadi dipakai sebagai sumber kedua — bukan menebak pasokan.
  if (pasokan === null || !(pasokan > 0)) {
    const d = await fetchPairsForTokens(chain as Chain, [ca]).catch(() => [] as DiscoveredToken[]);
    const t = d.find((x) => x.address.toLowerCase() === ca.toLowerCase()) ?? d[0];
    if (t && typeof t.mcapUsd === "number" && typeof t.priceUsd === "number" && t.priceUsd > 0) pasokan = t.mcapUsd / t.priceUsd;
    if (liq === null && t && typeof t.liquidityUsd === "number") liq = t.liquidityUsd;
  }
  if (pasokan === null || !(pasokan > 0)) return { lilin: [], pasokan: null, liq, alasan: "pasokan (mcap/harga) tidak terukur — rencana market cap tidak boleh ditebak" };
  return { lilin: keMc(c, pasokan), pasokan, liq, alasan: null, resolusi: ambil.resolusi };
}

// ═══════════════════════════ 8. Simpan & rapor ═══════════════════════════

export const emberPr = (pada: number, jam: number): number => Math.floor(pada / (jam * 3600e3)) * (jam * 3600e3);

export interface BarisRencana {
  id: number; kunci: string; pada: number; as_of: number; chain: string; ca: string; token_id: number | null;
  symbol: string | null; sumber_alpha: string; n_sumber: number; sumber_pertama: string | null;
  gerbang_vonis: string | null; gerbang_json: string | null; skor_kepatuhan: number | null; scan_label: string | null;
  mc_kini: number | null; ath_mc: number | null; liq_usd: number | null; pasokan: number | null; n_lilin: number | null;
  ada_rencana: number; alasan: string | null; major: number;
  level_json: string | null; fib_json: string | null; skenario_json: string | null;
  hasil_json: string | null; hasil_pada: number | null; selesai: number; kartu: number; versi_aturan: string;
}

export function simpanRencana(
  db: Database.Database, k: KandidatRencana, f: Forensik, r: Rencana, now: number, dedupJam: number,
): number | null {
  const kunci = `${k.chain}|${k.ca.toLowerCase()}|${emberPr(now, dedupJam)}`;
  if (aman(() => db.prepare("SELECT 1 FROM rencana_bot WHERE kunci = ?").get(kunci), undefined)) return null;
  return aman(() => {
    const res = db.prepare(
      `INSERT OR IGNORE INTO rencana_bot
        (kunci, pada, as_of, chain, ca, token_id, symbol, sumber_alpha, n_sumber, sumber_pertama,
         gerbang_vonis, gerbang_json, skor_kepatuhan, scan_label, mc_kini, ath_mc, liq_usd, pasokan, n_lilin,
         ada_rencana, alasan, major, level_json, fib_json, skenario_json, versi_aturan)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      kunci, now, r.asOf, k.chain, k.ca, k.tokenId, k.symbol, k.sumber.join("+"), k.sumber.length, k.sumberPertama,
      f.gerbang?.vonis ?? null, f.gerbang ? JSON.stringify(f.gerbang.baris).slice(0, 4000) : null,
      f.gerbang?.skorKepatuhanPct ?? null, f.scan?.slice(0, 600) ?? null,
      r.mcKini, r.ath, f.liq, f.pasokan, r.nLilin,
      r.ada ? 1 : 0, r.alasan.slice(0, 600), r.level.some((z) => z.major) ? 1 : 0,
      JSON.stringify(r.level).slice(0, 8000), JSON.stringify(r.fib).slice(0, 2000),
      JSON.stringify(r.skenario).slice(0, 8000), r.versiAturan || VERSI_ATURAN_PR,
    );
    return res.changes > 0 ? Number(res.lastInsertRowid) : null;
  }, null);
}

// ═══════════════════════════ 9. Job ═══════════════════════════

export interface RingkasTickPr { kandidat: number; ditulis: number; tanpaRencana: number; tolak: number; kartu: number; dilacak: number; selesai: number }

let jalanPr = false;

interface ParamPr {
  aktif: boolean; intervalDetik: number; chains: string[]; jamSumber: number;
  maksTokenPerTick: number; maksLacakPerTick: number; maksKartuPerJam: number; dedupJam: number;
  jedaGmgnMs: number; lilinJumlah: number; horizonLacakJam: number; minBar: number; rrMin: number;
  zonaLebarPct: number; tolFibPct: number; minBar5m: number; minBar1m: number;
}

const paramPr = (): ParamPr => {
  const c = getConfig().penulisRencana;
  return {
    aktif: c.aktif, intervalDetik: c.intervalDetik, chains: c.chains, jamSumber: c.jamSumber,
    maksTokenPerTick: c.maksTokenPerTick, maksLacakPerTick: c.maksLacakPerTick, maksKartuPerJam: c.maksKartuPerJam,
    dedupJam: c.dedupJam, jedaGmgnMs: c.jedaGmgnMs, lilinJumlah: c.lilinJumlah, horizonLacakJam: c.horizonLacakJam,
    minBar: c.minBar, rrMin: c.rrMin, zonaLebarPct: c.zonaLebarPct, tolFibPct: c.tolFibPct,
    minBar5m: c.minBar5m, minBar1m: c.minBar1m,
  };
};

/** Opsi mundur resolusi dari config — dipakai job PR dan pipa T3. */
export const mundurDariConfig = (): MundurResolusi => {
  const c = getConfig().penulisRencana;
  return { minBar: c.minBar, minBar5m: c.minBar5m, minBar1m: c.minBar1m, jedaMs: c.jedaGmgnMs };
};

const opsiDari = (p: ParamPr, liq: number | null): Partial<OpsiRencana> =>
  ({ minBar: p.minBar, minBar5m: p.minBar5m, minBar1m: p.minBar1m, rrMin: p.rrMin, zonaLebarPct: p.zonaLebarPct, tolFibPct: p.tolFibPct, likuiditasUsd: liq });

/** Tulis satu rencana untuk satu kandidat (dipakai job dan `/rencana CA`). Satu–dua panggilan GMGN. */
export async function rencanaUntuk(
  db: Database.Database, k: KandidatRencana, now: number, p: ParamPr,
): Promise<{ r: Rencana; f: Forensik } | { tolak: string }> {
  const f = forensikRencana(db, k.tokenId, k.ca, now);
  if (f.gerbang?.vonis === "REJECT") return { tolak: `gerbang cepat REJECT — ${f.gerbang.alasan}` };
  const d = await ambilLilinMc(k.chain, k.ca, p.lilinJumlah, f.pasokan, f.liq, { minBar: p.minBar, minBar5m: p.minBar5m, minBar1m: p.minBar1m, jedaMs: p.jedaGmgnMs });
  f.pasokan = d.pasokan; f.liq = d.liq;
  if (d.alasan !== null) return { r: kosongRencana(now, d.alasan, 0), f };
  return { r: tulisRencana(d.lilin, now, opsiDari(p, d.liq)), f };
}

/** Pelacak hasil: untuk rencana yang masih hidup, baca lilin SESUDAH `as_of` dan tandai TP1 vs SL. */
async function lacakTick(db: Database.Database, now: number, p: ParamPr, ring: RingkasTickPr): Promise<void> {
  const daftar = aman(() => db.prepare(
    `SELECT id, chain, ca, as_of, pasokan, skenario_json FROM rencana_bot
      WHERE selesai = 0 AND ada_rencana = 1 AND as_of >= ?
      ORDER BY COALESCE(hasil_pada, 0) ASC, id ASC LIMIT ?`,
  ).all(now - p.horizonLacakJam * 3600e3, p.maksLacakPerTick) as Array<{ id: number; chain: string; ca: string; as_of: number; pasokan: number | null; skenario_json: string | null }>, []);
  for (const b of daftar) {
    const sk = aman(() => JSON.parse(b.skenario_json ?? "[]") as Skenario[], []);
    if (!Array.isArray(sk) || sk.length === 0 || b.pasokan === null || !(b.pasokan > 0)) {
      aman(() => db.prepare("UPDATE rencana_bot SET selesai = 1, hasil_pada = ? WHERE id = ?").run(now, b.id), undefined);
      continue;
    }
    const c = await fetchKlineOpen(b.chain as Chain, b.ca, "15m", p.lilinJumlah).catch(() => [] as Candle[]);
    await jeda(p.jedaGmgnMs);
    if (c.length === 0) continue;
    const hasil = lacakHasil(sk, keMc(c, b.pasokan), b.as_of);
    const tuntas = hasil.every((h) => h.hasil === "TP1" || h.hasil === "SL" || (!h.sentuh && h.catatan.startsWith("SKIP")));
    const kadaluarsa = now - b.as_of >= p.horizonLacakJam * 3600e3;
    aman(() => db.prepare("UPDATE rencana_bot SET hasil_json = ?, hasil_pada = ?, selesai = ? WHERE id = ?")
      .run(JSON.stringify(hasil).slice(0, 4000), now, tuntas || kadaluarsa ? 1 : 0, b.id), undefined);
    ring.dilacak++;
    if (tuntas || kadaluarsa) ring.selesai++;
  }
}

/**
 * Job 5 menit. RINGAN & BOUNDED (server 1 core): maksimum `maksTokenPerTick` token baru + `maksLacakPerTick`
 * pelacakan per tick, jeda `jedaGmgnMs` antar panggilan GMGN, dan `setImmediate` antar batch.
 * TIDAK PERNAH membuka posisi — hanya menulis rencana + kartu.
 */
export async function penulisRencanaTick(): Promise<RingkasTickPr | null> {
  const p = paramPr();
  if (!p.aktif || jalanPr) return null;
  jalanPr = true;
  const ring: RingkasTickPr = { kandidat: 0, ditulis: 0, tanpaRencana: 0, tolak: 0, kartu: 0, dilacak: 0, selesai: 0 };
  try {
    const db = getDb();
    if (!adaTabel(db, "rencana_bot")) return null;
    const now = Date.now();

    await lacakTick(db, now, p, ring);
    await yieldLoop();

    for (const chain of p.chains) {
      const semesta = semestaRencana(db, chain, now, p.jamSumber, p.maksTokenPerTick * 8);
      ring.kandidat += semesta.length;
      let n = 0;
      for (const k of semesta) {
        if (n >= p.maksTokenPerTick) break;
        const kunci = `${k.chain}|${k.ca.toLowerCase()}|${emberPr(now, p.dedupJam)}`;
        if (aman(() => db.prepare("SELECT 1 FROM rencana_bot WHERE kunci = ?").get(kunci), undefined)) continue;
        n++;
        try {
          const hasil = await rencanaUntuk(db, k, now, p);
          await jeda(p.jedaGmgnMs);
          if ("tolak" in hasil) { ring.tolak++; continue; }
          const id = simpanRencana(db, k, hasil.f, hasil.r, now, p.dedupJam);
          if (!hasil.r.ada) { ring.tanpaRencana++; continue; }
          ring.ditulis++;
          const teks = kartuRencana({
            symbol: k.symbol, chain: k.chain, ca: k.ca, sumber: k.sumber, sumberPertama: k.sumberPertama,
            gerbang: hasil.f.gerbang, scan: hasil.f.scan, liq: hasil.f.liq,
          }, hasil.r);
          if (hasil.r.skenario.some((s) => s.ambil) && kirimKartuRencana(teks, now, p.maksKartuPerJam)) {
            ring.kartu++;
            if (id !== null) aman(() => db.prepare("UPDATE rencana_bot SET kartu = kartu + 1 WHERE id = ?").run(id), undefined);
          }
        } catch (err) {
          logger.debug(`PR: ${k.ca} gagal — ${String(err)}`);
        }
        if (n % 3 === 0) await yieldLoop();
      }
    }
    logger.debug(`PR: kandidat ${ring.kandidat} · ditulis ${ring.ditulis} · tanpa rencana ${ring.tanpaRencana} · tolak ${ring.tolak} · kartu ${ring.kartu} · dilacak ${ring.dilacak}`);
    return ring;
  } catch (err) {
    logger.warn({ err: String(err) }, "penulisRencanaTick gagal");
    return null;
  } finally {
    jalanPr = false;
  }
}

// ═══════════════════════════ 10. Rapor /rencana ═══════════════════════════

/** `/rencana` tanpa argumen: 5 rencana terakhir + rekap hasil per skenario. */
export function teksRencana(db: Database.Database = getDb(), now = Date.now(), n = 5): string {
  if (!adaTabel(db, "rencana_bot")) return "Penulis rencana: tabel belum ada (migrasi 097 belum jalan).";
  const c = getConfig().penulisRencana;
  const baris = aman(() => db.prepare(
    "SELECT symbol, ca, pada, mc_kini, n_sumber, sumber_alpha, gerbang_vonis, major, ada_rencana, alasan, skenario_json, hasil_json FROM rencana_bot ORDER BY pada DESC LIMIT ?",
  ).all(Math.max(1, Math.min(20, n))) as Array<{ symbol: string | null; ca: string; pada: number; mc_kini: number | null; n_sumber: number; sumber_alpha: string; gerbang_vonis: string | null; major: number; ada_rencana: number; alasan: string | null; skenario_json: string | null; hasil_json: string | null }>, []);
  const semua = aman(() => db.prepare("SELECT hasil_json, versi_aturan FROM rencana_bot WHERE hasil_json IS NOT NULL").all() as Array<{ hasil_json: string; versi_aturan: string | null }>, []);
  const rekap = new Map<string, { n: number; sentuh: number; tp1: number; sl: number }>();
  for (const r of semua) {
    const h = aman(() => JSON.parse(r.hasil_json) as HasilSkenario[], []);
    if (!Array.isArray(h)) continue;
    for (const x of h) {
      const kunciRekap = `${r.versi_aturan ?? "PR-1"} ${x.kode}`;   // versi TIDAK dicampur: PR-1 (fib dari puncak) ≠ PR-2 (fib dari dasar)
      const a = rekap.get(kunciRekap) ?? { n: 0, sentuh: 0, tp1: 0, sl: 0 };
      a.n++; if (x.sentuh) a.sentuh++;
      if (x.hasil === "TP1") a.tp1++; else if (x.hasil === "SL") a.sl++;
      rekap.set(kunciRekap, a);
    }
  }
  const total = aman(() => (db.prepare("SELECT COUNT(*) n FROM rencana_bot").get() as { n: number }).n, 0);
  return [
    `📐 PENULIS RENCANA (${VERSI_ATURAN_PR}, ${c.aktif ? "aktif" : "MATI"}) — paper & kartu saja, tidak pernah membuka posisi`,
    `Rencana tersimpan: ${total} · dinilai ${new Date(now).toISOString().slice(0, 16)}Z`,
    "",
    "Rekap hasil per VERSI & skenario (n = rencana yang sudah dilacak; versi tidak dicampur):",
    ...(rekap.size === 0 ? ["  belum ada hasil terlacak"] : [...rekap.entries()].sort().map(([k, a]) =>
      `  ${k}: n ${a.n} · zona tersentuh ${a.sentuh} · TP1 ${a.tp1} · SL ${a.sl}${a.tp1 + a.sl >= 30 ? "" : " (n < 30 → BELUM ada klaim hit rate)"}`)),
    "",
    `${baris.length} rencana terakhir:`,
    ...baris.map((b) => {
      const sk = aman(() => JSON.parse(b.skenario_json ?? "[]") as Skenario[], []);
      const layak = sk.filter((s) => s.ambil).map((s) => `${s.kode} ${uangMc(s.zonaLo)}–${uangMc(s.zonaHi)} R:R ${s.rr === null ? "?" : s.rr.toFixed(1)}`);
      return `• $${b.symbol ?? "?"} ${new Date(b.pada).toISOString().slice(5, 16)}Z · MC ${uangMc(b.mc_kini)} · ${b.n_sumber} sumber (${b.sumber_alpha}) · gerbang ${b.gerbang_vonis ?? "❔"}${b.major ? " · MAJOR" : ""}\n  ${b.ada_rencana ? (layak.join(" | ") || "semua skenario SKIP") : `tidak ada rencana — ${b.alasan ?? "?"}`}`;
    }),
    "",
    "⚠️ Rencana mesin, belum terbukti. `/rencana <CA>` menulis rencana saat itu juga untuk satu token.",
  ].join("\n");
}

/** `/rencana <CA>`: tulis rencana saat itu juga untuk satu token (1–2 panggilan GMGN). */
export async function rencanaSekarang(ca: string, chainIn?: string, now = Date.now()): Promise<string> {
  const db = getDb();
  if (!adaTabel(db, "rencana_bot")) return "Penulis rencana: tabel belum ada (migrasi 097 belum jalan).";
  const p = paramPr();
  const tok = aman(() => db.prepare("SELECT id, chain, address, symbol FROM tokens WHERE address = ? COLLATE NOCASE LIMIT 1").get(ca) as { id: number; chain: string; address: string; symbol: string | null } | undefined, undefined);
  const chain = chainIn ?? tok?.chain ?? p.chains[0] ?? "solana";
  const sumberLain = aman(() => semestaRencana(db, chain, now, p.jamSumber, 400).find((x) => x.ca.toLowerCase() === ca.toLowerCase()), undefined);
  const k: KandidatRencana = {
    tokenId: tok?.id ?? null, chain, ca: tok?.address ?? ca, symbol: tok?.symbol ?? null,
    sumber: sumberLain?.sumber ?? [], sumberPertama: sumberLain?.sumberPertama ?? "kol", pertamaPada: sumberLain?.pertamaPada ?? now,
  };
  const hasil = await rencanaUntuk(db, k, now, p);
  if ("tolak" in hasil) return `📐 $${k.symbol ?? "?"} — TIDAK ADA RENCANA: ${hasil.tolak}`;
  simpanRencana(db, k, hasil.f, hasil.r, now, p.dedupJam);
  return kartuRencana({
    symbol: k.symbol, chain: k.chain, ca: k.ca, sumber: k.sumber, sumberPertama: k.sumberPertama,
    gerbang: hasil.f.gerbang, scan: hasil.f.scan, liq: hasil.f.liq,
  }, hasil.r);
}
