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
// PR-3 (19 Sep 2026, perintah pemilik "ikuti cara bot dia" — TRADING PLAN bot MEMEBADI $COINCAT, data/badi-media/general/3931.jpg)
// — PR-1 & PR-2 tetap terdaftar & beku, baris lamanya tetap terbaca:
//   • TIGA ZONA **Aggressive / Standard / Conservative** = retrace fib 0,5 / 0,618 / 0,786 DARI PUNCAK impuls TERAKHIR
//     (zigzag mundur dari ATH jendela), lebar ± zonaLebarPct. Konfluensi DIHITUNG: level struktur (retest-breakout /
//     pangkal impuls / dasar rentang), klaster volume, VWAP BERJANGKAR (dari awal impuls; Σ tipikal×vol / Σ vol; volume
//     nol → null + "VWAP tidak terukur"), higher-low terakhir. Tanpa konfluensi → "fib saja (lemah)".
//   • HARD SL (dipakai pelacak) = di bawah level struktur/VWAP/dasar impuls tertinggi yang masih di bawah zona Conservative
//     (jebol = lower low). SOFT SL (label/syarat saja) = trendline naik / higher-low terakhir + lonjakan volume jual.
//   • TP1/TP2/TP3 + RUNNER, porsi 30/30/25/15 dari kuantitas AWAL: TP1 = resistance terdekat/ATH, TP2 = ekstensi 1,618
//     (atau resistance berikutnya bila lebih dekat), TP3 = ekstensi 2,618 dibulatkan ke angka psikologis; runner trailing,
//     SL ke breakeven sesudah TP2. R:R per zona per TP. "Kejar di atas resistance" tetap DINILAI tetapi hanya catatan SKIP.
//   • Pelacak: per zona → tersentuh? → TP1/TP2/TP3 vs Hard SL, hasil berbobot porsi (ekuivalen R), per versi.
//
// Uji sintetis tanpa jaringan: `npx tsx src2/alat/uji-penulis-rencana.ts`.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { fetchKlineOpen, fetchTokenInfo } from "../collectors/gmgnOpen.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import type { Candle, Chain, DiscoveredToken } from "../collectors/types.js";
import type { LevelFib } from "../keputusan/support.js";
import { gerbangBd, paramBd, rugAsOf, type HasilGerbang } from "./bd.js";
import { barisScanRingkas, type DataScan, type HasilScan } from "./scanGrup.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

export const KODE_PR = "PR";
export const VERSI_ATURAN_PR = "PR-3";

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

/** PR-1/PR-2: A/B/C. PR-3: AGR (Aggressive) / STD (Standard) / KON (Conservative); C = catatan kejar-breakout (selalu SKIP). */
export type KodeSkenario = "A" | "B" | "C" | "AGR" | "STD" | "KON";

/** PR-3 — porsi jual rencana MEMEBADI (persen kuantitas AWAL): TP1 30 · TP2 30 · TP3 25 · runner 15, SL runner → breakeven sesudah TP2. */
export const PORSI_PR3 = { tp: [0.30, 0.30, 0.25] as readonly number[], runner: 0.15, runnerBeSetelahTp: 2 } as const;
export const RETRACE_PR3: ReadonlyArray<{ kode: KodeSkenario; nama: string; rasio: number }> = [
  { kode: "AGR", nama: "Aggressive", rasio: 0.5 },
  { kode: "STD", nama: "Standard", rasio: 0.618 },
  { kode: "KON", nama: "Conservative", rasio: 0.786 },
];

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
  // ── PR-3 (medan opsional; skenario PR-1/PR-2 lama tidak memilikinya) ──
  /** rasio retrace DARI PUNCAK impuls terakhir (0,5 / 0,618 / 0,786). */
  retrace?: number;
  /** konfluensi yang DIHITUNG di dalam zona (kosong → fibSaja). */
  konfluensi?: string[];
  fibSaja?: boolean;
  /** porsi jual tiap TP sebagai pecahan kuantitas AWAL (30/30/25) + sisa runner. */
  porsi?: number[];
  runnerPorsi?: number;
  /** SL runner digeser ke breakeven (entry) sesudah TP ke-n. */
  runnerBeSetelahTp?: number;
  /** R:R tiap TP terhadap entry zona ini & Hard SL. */
  rrTp?: number[];
  /** Soft SL — LABEL/syarat saja, pelacak memakai `sl` (= Hard SL). */
  softSl?: number | null;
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
  /** PR-2: harga as-of di bawah fib 0,236 (0 = dasar) → struktur impuls habis, cara baca Badidoyo = SKIP. PR-3: MC as-of ≤ Hard SL. */
  strukturHabis?: boolean;
  // ── PR-3 ──
  /** VWAP berjangkar dari awal impuls terakhir; nilai null = volume lilin tidak tersedia ("VWAP tidak terukur"). */
  vwap?: { nilai: number | null; jangkarTs: number; nLilin: number } | null;
  hardSl?: { harga: number; dasar: string } | null;
  softSl?: { harga: number | null; syarat: string } | null;
  tpRencana?: Array<{ harga: number; porsi: number; dasar: string }>;
  higherLow?: number | null;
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
  /** PR-3 — pembalikan minimum (persen) yang menutup satu kaki zigzag saat mencari impuls TERAKHIR. */
  zigzagPct: number;
  /** PR-3 — panjang minimum kaki impuls terakhir (lilin dari dasar ke puncak). */
  impulsMinBar: number;
  /** PR-3 — bin dianggap klaster volume bila volumenya ≥ ini × rata-rata bin. */
  klasterVolKali: number;
  /** PR-3 — TP berikutnya wajib ≥ ini persen di atas TP sebelumnya. */
  tpJarakMinPct: number;
  /** PR-3 — Soft SL: lonjakan volume jual = volume lilin ≥ ini × rata-rata 20 lilin. */
  softSlVolKali: number;
}

export const OPSI_RENCANA: OpsiRencana = {
  minBar: 32, minBar5m: 24, minBar1m: 30, konsolidasiPct: 10, zonaLebarPct: 5, tolFibPct: 3, rrMin: 1.5, pivotN: 2, binVolume: 40,
  impulsMaksBar: 8, impulsMinKali: 1.3, breakoutMinPct: 2, slBufferPct: 3, dedupPct: 3,
  likuiditasUsd: null,
  zigzagPct: 25, impulsMinBar: 3, klasterVolKali: 2, tpJarakMinPct: 10, softSlVolKali: 2,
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

// ─────────── PR-3: alat bantu murni (impuls terakhir, VWAP berjangkar, higher-low, klaster volume, angka psikologis) ───────────

export interface ImpulsMc { low: number; high: number; tsLow: number; tsHigh: number; iLow: number; iHigh: number }

/**
 * IMPULS TERAKHIR menuju puncak jendela (as-of): zigzag MUNDUR dari high sumbu tertinggi. Dasar = low terendah yang ditemui
 * sebelum ada lilin LEBIH AWAL yang high-nya ≥ dasar × (1 + zigzagPct %) (= dasar itu memang swing low), dengan syarat
 * kaki sudah ≥ impulsMinKali× DAN ≥ impulsMinBar lilin (satu sumbu liar bukan impuls). Tidak ada pembalikan → dasar = low terendah sebelum puncak (sama dengan `impulsSumbu`). Murni.
 */
export function impulsTerakhirMc(l: LilinMc[], o: Pick<OpsiRencana, "zigzagPct" | "impulsMinKali" | "impulsMinBar">): ImpulsMc | null {
  if (l.length < 2) return null;
  let iH = 0;
  for (let i = 1; i < l.length; i++) if (l[i]!.high > l[iH]!.high) iH = i;
  let iM = iH, m = l[iH]!.low;
  for (let j = iH - 1; j >= 0; j--) {
    if (l[j]!.low < m) { m = l[j]!.low; iM = j; continue; }
    if (iH - iM >= o.impulsMinBar && l[iH]!.high / m >= o.impulsMinKali && l[j]!.high >= m * (1 + o.zigzagPct / 100)) break;
  }
  const h = l[iH]!.high;
  if (!(m > 0) || !(h / m >= o.impulsMinKali)) return null;
  return { low: m, high: h, tsLow: l[iM]!.ts, tsHigh: l[iH]!.ts, iLow: iM, iHigh: iH };
}

/** VWAP berjangkar dari lilin `iJangkar` s.d. lilin terakhir: Σ(harga tipikal × volume) / Σ volume. Volume nol/tiada → nilai null. Murni. */
export function vwapBerjangkar(l: LilinMc[], iJangkar: number): { nilai: number | null; jangkarTs: number; nLilin: number } | null {
  if (iJangkar < 0 || iJangkar >= l.length) return null;
  let pv = 0, v = 0;
  for (let i = iJangkar; i < l.length; i++) {
    const c = l[i]!;
    if (!(c.vol > 0)) continue;
    pv += (c.high + c.low + c.close) / 3 * c.vol; v += c.vol;
  }
  return { nilai: v > 0 ? pv / v : null, jangkarTs: l[iJangkar]!.ts, nLilin: l.length - iJangkar };
}

/** Higher-low TERAKHIR sesudah dasar impuls: pivot low terakhir yang lebih tinggi daripada pivot low sebelumnya (atau dasar impuls). Murni. */
export function higherLowTerakhir(l: LilinMc[], imp: ImpulsMc, pivotN: number): { harga: number; i: number } | null {
  const piv = pivotIdx(l, pivotN).low.filter((i) => i > imp.iLow);
  let sebelum = imp.low, hasil: { harga: number; i: number } | null = null;
  for (const i of piv) {
    if (l[i]!.low > sebelum) hasil = { harga: l[i]!.low, i };
    sebelum = l[i]!.low;
  }
  return hasil;
}

/** Ada bin harga di dalam [lo, hi] yang volumenya ≥ `kali` × rata-rata bin? (klaster volume). Volume nol → false. Murni. */
export function klasterVolumeDi(l: LilinMc[], lo: number, hi: number, nBin: number, kali: number): boolean {
  const bawah = Math.min(...l.map((x) => x.low)), atas = Math.max(...l.map((x) => x.high));
  if (!(atas > bawah)) return false;
  const lebar = (atas - bawah) / nBin;
  const bin = new Array<number>(nBin).fill(0);
  let total = 0;
  for (const c of l) {
    if (!(c.vol > 0)) continue;
    const i = Math.max(0, Math.min(nBin - 1, Math.floor(((c.high + c.low + c.close) / 3 - bawah) / lebar)));
    bin[i] = bin[i]! + c.vol; total += c.vol;
  }
  if (!(total > 0)) return false;
  const rata = total / nBin;
  for (let i = 0; i < nBin; i++) {
    const tengah = bawah + (i + 0.5) * lebar;
    if (tengah >= lo && tengah <= hi && bin[i]! >= kali * rata) return true;
  }
  return false;
}

const MANTISA_PSIKOLOGIS = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9, 10];
/** Angka bulat psikologis TERDEKAT dengan `x` ($400K, $1,5 jt, …). Murni. */
export function angkaPsikologis(x: number): number {
  if (!(x > 0)) return x;
  const p = 10 ** Math.floor(Math.log10(x));
  let best = p;
  for (const m of MANTISA_PSIKOLOGIS) if (Math.abs(m * p - x) < Math.abs(best - x)) best = m * p;
  return best;
}

const labelRetrace = (rasio: number, harga: number): string => `retrace ${teksRasio(rasio)} dari puncak (${uangFib(harga)})`;

/**
 * RENCANA LENGKAP PR-3 — fungsi MURNI (tanpa I/O), satuan MARKET CAP. Format & metode TRADING PLAN bot MEMEBADI:
 * tiga zona Aggressive/Standard/Conservative (retrace 0,5/0,618/0,786 DARI PUNCAK impuls terakhir) dengan rationale yang
 * DIHITUNG, Hard SL + Soft SL, TP1/TP2/TP3 + runner berporsi 30/30/25/15, R:R per zona. Lihat kepala berkas.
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
  const imp = impulsTerakhirMc(l, o);
  const resistance = resistanceDi(l, o);
  if (imp === null) {
    const r = kosongRencana(pada, `tidak ada impuls ≥ ${o.impulsMinKali}× menuju puncak jendela — retrace fib tidak terdefinisi`, l.length, mcKini);
    r.ath = ath; r.resistance = resistance; r.resolusi = resolusi;
    return r;
  }
  const impuls = { low: imp.low, high: imp.high, tsLow: imp.tsLow, tsHigh: imp.tsHigh };
  const rentang = imp.high - imp.low;
  const fib: LevelFib[] = RETRACE_PR3.map((z) => ({ rasio: z.rasio, harga: imp.high - z.rasio * rentang }));
  const level = levelStruktur(l, o);
  for (const z of level) {
    const k = fibBerimpit(z.lo, z.hi, fib, o.tolFibPct);
    z.fib = k ? `${labelRetrace(k.f.rasio, k.f.harga)} beda ${k.jarakPct.toFixed(1)} %` : null;
    z.major = k !== null && (k.f.rasio === 0.5 || k.f.rasio === 0.618);
  }
  const vwap = vwapBerjangkar(l, imp.iLow);
  const hl = higherLowTerakhir(l, imp, o.pivotN);

  // ── zona: retrace ± zonaLebarPct, zona yang lebih dalam dipotong agar tidak menimpa zona di atasnya ──
  const zona = RETRACE_PR3.map((z, i) => ({ ...z, lvl: fib[i]!.harga, lo: fib[i]!.harga * (1 - o.zonaLebarPct / 100), hi: fib[i]!.harga * (1 + o.zonaLebarPct / 100) }));
  for (let i = 1; i < zona.length; i++) zona[i]!.hi = Math.min(zona[i]!.hi, zona[i - 1]!.lo);
  const kons = zona[zona.length - 1]!;

  // ── Hard SL: di bawah penyangga TERTINGGI yang masih di bawah zona Conservative (jebol = lower low, struktur rusak) ──
  const penyangga: Array<{ harga: number; dasar: string }> = [
    ...level.map((z) => ({ harga: z.lo, dasar: `${z.jenis} ${uangMc(z.tengah)}` })),
    ...(vwap && vwap.nilai !== null ? [{ harga: vwap.nilai, dasar: `VWAP berjangkar ${uangMc(vwap.nilai)}` }] : []),
    { harga: imp.low, dasar: `dasar impuls ${uangMc(imp.low)}` },
  ].filter((p) => p.harga > 0 && p.harga < kons.lo * 0.99).sort((a, b) => b.harga - a.harga);
  const sangga = penyangga[0] ?? { harga: imp.low, dasar: `dasar impuls ${uangMc(imp.low)}` };
  const hardSl = { harga: sangga.harga * (1 - o.slBufferPct / 100), dasar: `${o.slBufferPct} % di bawah ${sangga.dasar} — jebol = lower low (struktur rusak)` };

  // ── Soft SL (LABEL): trendline naik / higher-low terakhir di antara Hard SL dan zona Conservative + lonjakan volume jual ──
  const kandidatSoft: Array<{ harga: number; dasar: string }> = [];
  if (hl !== null) {
    kandidatSoft.push({ harga: hl.harga, dasar: `higher-low terakhir ${uangMc(hl.harga)}` });
    if (hl.i > imp.iLow) {
      const garis = imp.low + (hl.harga - imp.low) / (hl.i - imp.iLow) * (l.length - 1 - imp.iLow);
      if (garis > 0) kandidatSoft.push({ harga: garis, dasar: `trendline naik (dasar impuls → higher-low) kini di ${uangMc(garis)}` });
    }
  }
  const soft = kandidatSoft.filter((p) => p.harga > hardSl.harga && p.harga < kons.lo).sort((a, b) => b.harga - a.harga)[0] ?? null;
  const syaratSoft = `close ${tf} di bawahnya DENGAN lilin merah bervolume ≥ ${o.softSlVolKali}× rata-rata 20 lilin`;
  const softSl = soft
    ? { harga: soft.harga as number | null, syarat: `${soft.dasar}; ${syaratSoft}` }
    : { harga: null as number | null, syarat: `tidak terdefinisi — tidak ada trendline naik/higher-low di antara Hard SL dan zona Conservative` };

  // ── TP1/TP2/TP3: resistance terdekat/ATH → ekstensi 1,618 (atau resistance berikutnya bila lebih dekat) → ekstensi berikutnya dibulatkan psikologis ──
  const eks = (k: number): number => imp.low + k * rentang;
  const jarak = 1 + o.tpJarakMinPct / 100;
  const r0 = resistance[0] ?? null;
  const tp1 = r0 ? { harga: r0.harga, dasar: r0.jenis === "ath" || r0.harga >= ath * 0.97 ? "retest zona ATH" : "resistance (pivot) terdekat" } : { harga: ath, dasar: "retest zona ATH" };
  const rBerikut = resistance.find((r) => r.harga >= tp1.harga * jarak) ?? null;
  const e2 = [1.618, 2.618, 4.236].find((k) => eks(k) >= tp1.harga * jarak) ?? 4.236;
  const tp2 = rBerikut !== null && rBerikut.harga < eks(e2)
    ? { harga: rBerikut.harga, dasar: `resistance berikutnya (lebih dekat daripada ekstensi ${teksRasio(e2)})` }
    : { harga: eks(e2), dasar: `ekstensi fib ${teksRasio(e2)} dari impuls (${(eks(e2) / imp.high).toFixed(2).replace(".", ",")}× puncak)` };
  const e3 = [2.618, 4.236, 6.854].find((k) => eks(k) >= tp2.harga * jarak) ?? 6.854;
  const bulat = angkaPsikologis(eks(e3));
  const tp3 = bulat >= tp2.harga * jarak && Math.abs(bulat - eks(e3)) / eks(e3) <= 0.1
    ? { harga: bulat, dasar: `ekstensi fib ${teksRasio(e3)} (${uangFib(eks(e3))}) → angka psikologis` }
    : { harga: eks(e3), dasar: `ekstensi fib ${teksRasio(e3)} dari impuls` };
  const tpRencana = [tp1, tp2, tp3].map((t, i) => ({ ...t, porsi: PORSI_PR3.tp[i]! }));

  const strukturHabis = mcKini <= hardSl.harga;
  const skenario: Skenario[] = zona.map((z) => {
    const konfluensi: string[] = [
      ...level.filter((s) => s.tengah >= z.lo && s.tengah <= z.hi).map((s) => `${s.jenis} ${uangMc(s.tengah)}`),
      ...(vwap && vwap.nilai !== null && vwap.nilai >= z.lo && vwap.nilai <= z.hi ? [`VWAP berjangkar ${uangMc(vwap.nilai)}`] : []),
      ...(hl !== null && hl.harga >= z.lo && hl.harga <= z.hi ? [`higher-low terakhir ${uangMc(hl.harga)}`] : []),
      ...(klasterVolumeDi(l, z.lo, z.hi, o.binVolume, o.klasterVolKali) ? ["klaster volume"] : []),
    ];
    const fibSaja = konfluensi.length === 0;
    const entry = (z.lo + z.hi) / 2;
    const tp = tpRencana.map((t) => t.harga).filter((t) => t > entry * 1.02);
    const risiko = entry - hardSl.harga;
    const rrTp = risiko > 0 ? tp.map((t) => (t - entry) / risiko) : [];
    const rr = rrTp[0] ?? null;
    const alasanSkip = strukturHabis ? `MC ${uangMc(mcKini)} ≤ Hard SL ${uangMc(hardSl.harga)} — struktur rusak, tidak ada beli-di-retrace dari impuls ini`
      : mcKini < z.lo ? `MC ${uangMc(mcKini)} sudah di BAWAH zona — zona ini gagal menahan`
        : !(z.hi > z.lo) || risiko <= 0 ? "zona bertumpuk dengan Hard SL → tidak layak"
          : tp.length < tpRencana.length ? "target tidak terdefinisi di atas entry"
            : rr !== null && rr < o.rrMin ? `R:R ke TP1 ${rr.toFixed(2)} < ${o.rrMin}` : null;
    return {
      kode: z.kode, nama: z.nama, ambil: alasanSkip === null, alasanSkip,
      zonaLo: z.lo, zonaHi: z.hi, entry, sl: hardSl.harga, tp, rr,
      konfirmasi: `zona tersentuh lalu close ${tf} bertahan di atas ${uangMc(z.lo)} (batas bawah zona)`,
      dasar: `${labelRetrace(z.rasio, z.lvl)} · ${fibSaja ? "fib saja (lemah) — tanpa konfluensi struktur/VWAP/volume" : konfluensi.join(" + ")}`,
      major: !fibSaja && z.rasio === 0.618,
      retrace: z.rasio, konfluensi, fibSaja,
      porsi: [...PORSI_PR3.tp], runnerPorsi: PORSI_PR3.runner, runnerBeSetelahTp: PORSI_PR3.runnerBeSetelahTp,
      rrTp, softSl: softSl.harga,
    };
  });

  // ── "kejar di atas resistance": tetap DINILAI, tetapi hanya CATATAN SKIP (rencana mereka membeli di retrace, tidak mengejar) ──
  if (r0 !== null) {
    const lo = r0.harga, hi = r0.harga * (1 + o.zonaLebarPct / 100), entry = (lo + hi) / 2;
    const bawah = level.filter((z) => z.tengah < lo * 0.995).map((z) => z.lo);
    const sl = (bawah.length ? Math.max(...bawah) : hardSl.harga) * (1 - o.slBufferPct / 100);
    const tp = [...new Set([...resistance.map((r) => r.harga), tp2.harga, tp3.harga])].filter((t) => t > entry * 1.02).sort((a, b) => a - b).slice(0, 3);
    const rr = tp.length && entry > sl ? (tp[0]! - entry) / (entry - sl) : null;
    skenario.push({
      kode: "C", nama: "kejar di atas resistance", ambil: false,
      alasanSkip: `catatan saja — cara rencana MEMEBADI = beli di retrace, bukan mengejar (dinilai: R:R ${rr === null ? "❔" : rr.toFixed(2)})`,
      zonaLo: lo, zonaHi: hi, entry, sl, tp, rr,
      konfirmasi: `close ${tf} DI ATAS ${uangMc(r0.harga)}`, dasar: `resistance ${r0.jenis === "ath" ? "ATH" : "pivot"} ${uangMc(r0.harga)}`, major: false,
    });
  } else {
    skenario.push({
      kode: "C", nama: "kejar di atas resistance", ambil: false,
      alasanSkip: "catatan saja — harga sudah di ATH jendela, tidak ada resistance untuk ditembus",
      zonaLo: mcKini, zonaHi: mcKini, entry: mcKini, sl: hardSl.harga, tp: [], rr: null, konfirmasi: "—", dasar: "ATH jendela", major: false,
    });
  }

  const ukuranLiq = o.likuiditasUsd !== null && o.likuiditasUsd > 0
    ? `≤ 1–2 % likuiditas pool (${uangMc(o.likuiditasUsd)}) = $${(o.likuiditasUsd * 0.01).toFixed(0)}–$${(o.likuiditasUsd * 0.02).toFixed(0)} per posisi`
    : "likuiditas pool ❔ tidak terukur — batas 1–2 % tidak bisa dihitung, jangan pakai ukuran tebakan";
  const catatanUkuran = `Ukuran: maks 2–3 % portofolio per posisi DAN ${ukuranLiq} — pakai yang LEBIH KECIL`;

  const nLayak = skenario.filter((s) => s.ambil).length;
  return {
    ada: true,
    alasan: `impuls ${uangMc(imp.low)} → ${uangMc(imp.high)} · ${nLayak}/3 zona layak · ${skenario.filter((s) => s.fibSaja).length} zona fib saja · VWAP ${vwap && vwap.nilai !== null ? uangMc(vwap.nilai) : "tidak terukur"} · lilin ${tf}${strukturHabis ? " · STRUKTUR RUSAK (MC ≤ Hard SL)" : ""}`,
    asOf: pada, mcKini, ath, invalidasi: hardSl.harga, impuls, fib, level, resistance, skenario, catatanUkuran,
    nLilin: l.length, versiAturan: VERSI_ATURAN_PR, resolusi, strukturHabis,
    vwap, hardSl, softSl, tpRencana, higherLow: hl?.harga ?? null,
  };
}

// ═══════════════════════════ 3. Pelacak hasil (paper, TANPA posisi) ═══════════════════════════

export type HasilKode = "TIDAK_SENTUH" | "BERJALAN" | "TP1" | "TP2" | "TP3" | "SL";
export interface HasilSkenario {
  kode: KodeSkenario; sentuh: boolean; sentuhPada: number | null;
  hasil: HasilKode; hasilPada: number | null; catatan: string;
  /** true = tidak ada lagi yang ditunggu (pelacak boleh menutup baris). Hasil lama tanpa medan ini: TP1/SL = tuntas. */
  tuntas?: boolean;
  // ── PR-3 (skenario berporsi) ──
  /** jumlah TP yang tercapai sebelum posisi tiruan berakhir. */
  tpKena?: number;
  /** bagaimana sisa berakhir: SL = Hard SL, BE = stop breakeven sesudah TP ke-n, TP3 = semua target tercapai (runner dinilai 0 R). */
  akhir?: "SL" | "BE" | "TP3" | null;
  /** hasil berbobot porsi dalam satuan R (1 R = entry − Hard SL): Σ porsi×R:R TP yang kena − sisa×1 bila SL; BE = 0 untuk sisa. */
  rBerbobot?: number | null;
}

/**
 * Tandai tiap skenario pada lilin SESUDAH `asOf`: apakah zona tersentuh, lalu apa yang terjadi.
 * Zona beli-di-retrace disentuh dari ATAS (`low ≤ zonaHi`), C dari BAWAH (`high ≥ zonaLo`). SL memakai CLOSE (aturan kartu),
 * TP memakai HIGH. Bila SL dan TP terjadi pada lilin yang sama, SL yang dicatat (konservatif, tidak mengarang urutan).
 *   • Skenario lama (tanpa `porsi`): TP1 vs SL — perilaku PR-1/PR-2 tidak berubah.
 *   • Skenario PR-3 (ber-`porsi`): TP1 → TP2 → TP3 vs Hard SL; sesudah TP ke-`runnerBeSetelahTp` stop sisa pindah ke entry
 *     (breakeven); `rBerbobot` = hasil ekuivalen R berbobot porsi. Runner sesudah TP3 dinilai 0 R (tidak mengarang trailing).
 * Murni: tanpa DB, tanpa jaringan.
 */
export function lacakHasil(skenario: Skenario[], lilinSesudah: LilinMc[], asOf: number): HasilSkenario[] {
  const l = lilinSesudah.filter((c) => c.ts > asOf && c.low > 0).sort((a, b) => a.ts - b.ts);
  return skenario.map((s): HasilSkenario => {
    if (!s.ambil) return { kode: s.kode, sentuh: false, sentuhPada: null, hasil: "TIDAK_SENTUH", hasilPada: null, catatan: `SKIP: ${s.alasanSkip ?? "—"}`, tuntas: true };
    let iSentuh = -1;
    for (let i = 0; i < l.length; i++) {
      const kena = s.kode === "C" ? l[i]!.high >= s.zonaLo : l[i]!.low <= s.zonaHi;
      if (kena) { iSentuh = i; break; }
    }
    if (iSentuh < 0) return { kode: s.kode, sentuh: false, sentuhPada: null, hasil: "TIDAK_SENTUH", hasilPada: null, catatan: `zona ${uangMc(s.zonaLo)}–${uangMc(s.zonaHi)} belum tersentuh dalam ${l.length} lilin`, tuntas: false };
    const sentuhPada = l[iSentuh]!.ts;
    if (!Array.isArray(s.porsi) || s.porsi.length === 0) {
      const tp1 = s.tp[0] ?? null;
      for (let i = iSentuh; i < l.length; i++) {
        const kenaSl = l[i]!.close <= s.sl;
        const kenaTp = tp1 !== null && l[i]!.high >= tp1;
        if (kenaSl) return { kode: s.kode, sentuh: true, sentuhPada, hasil: "SL", hasilPada: l[i]!.ts, catatan: `close ${uangMc(l[i]!.close)} ≤ SL ${uangMc(s.sl)}`, tuntas: true };
        if (kenaTp) return { kode: s.kode, sentuh: true, sentuhPada, hasil: "TP1", hasilPada: l[i]!.ts, catatan: `high ${uangMc(l[i]!.high)} ≥ TP1 ${uangMc(tp1!)}`, tuntas: true };
      }
      return { kode: s.kode, sentuh: true, sentuhPada, hasil: "BERJALAN", hasilPada: null, catatan: "zona tersentuh, belum TP1 maupun SL", tuntas: false };
    }
    // ── PR-3: berporsi ──
    const porsi = s.porsi;
    const risiko = s.entry - s.sl;
    const nTp = Math.min(s.tp.length, porsi.length);
    let kena = 0, r = 0, sisa = 1, stop = s.sl, padaTerakhir: number | null = null;
    const label = (): HasilKode => (kena === 0 ? "BERJALAN" : (`TP${Math.min(kena, 3)}` as HasilKode));
    for (let i = iSentuh; i < l.length; i++) {
      const c = l[i]!;
      if (c.close <= stop) {
        const be = stop > s.sl;
        if (!be) r -= sisa;                                     // sisa kena Hard SL = −1 R × sisa; stop breakeven = 0 R
        return {
          kode: s.kode, sentuh: true, sentuhPada, hasil: kena === 0 ? "SL" : label(), hasilPada: c.ts, tuntas: true,
          tpKena: kena, akhir: be ? "BE" : "SL", rBerbobot: risiko > 0 ? Number(r.toFixed(3)) : null,
          catatan: `${kena ? `TP1–TP${kena} kena, lalu ` : ""}close ${uangMc(c.close)} ≤ ${be ? "stop breakeven" : "Hard SL"} ${uangMc(stop)} · sisa ${(sisa * 100).toFixed(0)} %`,
        };
      }
      while (kena < nTp && c.high >= s.tp[kena]!) {
        if (risiko > 0) r += porsi[kena]! * (s.tp[kena]! - s.entry) / risiko;
        sisa -= porsi[kena]!; kena++; padaTerakhir = c.ts;
        if (s.runnerBeSetelahTp !== undefined && kena >= s.runnerBeSetelahTp) stop = Math.max(stop, s.entry);
      }
      if (kena >= nTp) {
        return {
          kode: s.kode, sentuh: true, sentuhPada, hasil: label(), hasilPada: c.ts, tuntas: true,
          tpKena: kena, akhir: "TP3", rBerbobot: risiko > 0 ? Number(r.toFixed(3)) : null,
          catatan: `semua TP tercapai (high ${uangMc(c.high)}); runner ${(sisa * 100).toFixed(0)} % dinilai 0 R (trailing tidak dikarang)`,
        };
      }
    }
    return {
      kode: s.kode, sentuh: true, sentuhPada, hasil: label(), hasilPada: padaTerakhir, tuntas: false,
      tpKena: kena, akhir: null, rBerbobot: risiko > 0 ? Number(r.toFixed(3)) : null,
      catatan: kena ? `TP1–TP${kena} kena, sisa ${(sisa * 100).toFixed(0)} % masih berjalan (stop ${uangMc(stop)})` : "zona tersentuh, belum TP1 maupun Hard SL",
    };
  });
}

// ═══════════════════════════ 4. Kandidat: sumber alpha kita sendiri (24 jam) ═══════════════════════════

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean =>
  !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);

// Semesta alpha DIPINDAH ke modul bersama `pipa/semestaAlpha.ts` (19 Sep 2026, Pipa Fase 1) — isi fungsi tidak berubah;
// diekspor ulang di sini supaya pemanggil & uji lama tetap bekerja.
import { semestaRencana, type KandidatRencana, type SumberAlpha } from "../pipa/semestaAlpha.js";
import { REF_GMGN } from "../util/gmgnTautan.js";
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

/** Kartu `📐 RENCANA BOT` — forensik, struktur, zona Aggressive/Standard/Conservative (PR-3; A/B/C untuk baris lama), SL, TP berporsi, dan peringatan jujur. */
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
  const pr2 = r.versiAturan === "PR-2";    // PR-2: fib 0 = dasar. PR-3 ke atas: retrace DARI PUNCAK impuls terakhir (ditulis eksplisit).
  const persen = (p: number): string => `${Math.round(p * 100)} %`;
  const sk = (s: Skenario): string[] => {
    if (Array.isArray(s.porsi)) {
      // PR-3 — format TRADING PLAN MEMEBADI: zona + rationale terhitung, R:R per TP.
      const kepala = `${s.nama}${s.major ? " 🟣" : ""} — zona ${uangMc(s.zonaLo)}–${uangMc(s.zonaHi)} (entry ${uangMc(s.entry)})`;
      if (!s.ambil) return [`${kepala} — ⛔ SKIP: ${s.alasanSkip}`, `   Rationale: ${s.dasar}`];
      return [
        kepala,
        `   Rationale: ${s.dasar}`,
        `   Konfirmasi: ${s.konfirmasi}`,
        `   R:R vs Hard SL: ${(s.rrTp ?? []).map((x, i) => `TP${i + 1} ${x.toFixed(1)}:1`).join(" · ")}`,
      ];
    }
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
        `   Invalidasi rencana: ${uangMc(r.invalidasi)}${r.impuls ? ` (${r.hardSl ? "impuls terakhir" : "pangkal impuls"} ${uangMc(r.impuls.low)} → ${uangMc(r.impuls.high)})` : ""}`,
        ...(pr2 && r.fib.length ? [`   Fib (0 = dasar, 1 = puncak): ${r.fib.map(labelFib).join(" · ")}`] : []),
        ...(!lama && !pr2 && r.fib.length ? [
          `   Retrace fib DARI PUNCAK impuls terakhir (0 = puncak, 1 = dasar): ${r.fib.map((x) => `${String(x.rasio).replace(".", ",")} = ${uangMc(x.harga)}`).join(" · ")}`,
          `   VWAP berjangkar (dari awal impuls): ${r.vwap && r.vwap.nilai !== null ? uangMc(r.vwap.nilai) : "VWAP tidak terukur (volume lilin tidak tersedia)"}${r.higherLow ? ` · higher-low terakhir ${uangMc(r.higherLow)}` : ""}`,
        ] : []),
        ...(!lama && !pr2 && r.strukturHabis ? [`   ⛔ MC ${uangMc(r.mcKini)} ≤ Hard SL ${uangMc(r.hardSl?.harga ?? null)} — struktur rusak, semua zona SKIP`] : []),
        ...(pr2 && r.strukturHabis ? [`   ⛔ MC ${uangMc(r.mcKini)} di bawah ${labelFib(r.fib.find((x) => x.rasio === 0.236)!)} — struktur impuls habis (cara baca Badidoyo: SKIP)`] : []),
        "",
        ...(r.tpRencana && r.hardSl ? [
          "ENTRY ZONES (market cap):",
          ...r.skenario.flatMap(sk),
          "",
          "INVALIDASI / STOP LOSS:",
          `   Hard SL ${uangMc(r.hardSl.harga)} — close ${tfK} di bawahnya · ${r.hardSl.dasar}`,
          `   Soft SL ${r.softSl?.harga != null ? uangMc(r.softSl.harga) : "❔"} — ${r.softSl?.syarat ?? "tidak terdefinisi"} (label; pelacak memakai Hard SL)`,
          "",
          "TAKE PROFIT (porsi dari kuantitas AWAL):",
          ...r.tpRencana.map((t, i) => `   TP${i + 1} ${uangMc(t.harga)} — jual ${persen(t.porsi)} · ${t.dasar}`),
          `   Runner ${persen(PORSI_PR3.runner)} — trailing; SL ke breakeven sesudah TP${PORSI_PR3.runnerBeSetelahTp}`,
        ] : ["SKENARIO:", ...r.skenario.flatMap(sk)]),
        "",
        r.catatanUkuran,
      ]
      : [`TIDAK ADA RENCANA — ${r.alasan}`]),
    `⚠️ Rencana MESIN, BELUM TERBUKTI: aturan ${r.versiAturan || VERSI_ATURAN_PR}, paper saja, bukan perintah beli. Hit rate baru sah sesudah kolom hasil rencana_bot terisi (n ≥ 30).`,
    `CA (ketuk untuk salin):\n\`${f.ca}\``,
    `https://gmgn.ai/sol/token/${REF_GMGN}_${f.ca}`,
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
    const tuntas = hasil.every((h) => h.tuntas === true);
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
  const rekap = new Map<string, { n: number; sentuh: number; tp1: number; tp2: number; tp3: number; sl: number; nR: number; sumR: number }>();
  for (const r of semua) {
    const h = aman(() => JSON.parse(r.hasil_json) as HasilSkenario[], []);
    if (!Array.isArray(h)) continue;
    for (const x of h) {
      const kunciRekap = `${r.versi_aturan ?? "PR-1"} ${x.kode}`;   // versi TIDAK dicampur: PR-1 (fib dari puncak) ≠ PR-2 (fib dari dasar)
      const a = rekap.get(kunciRekap) ?? { n: 0, sentuh: 0, tp1: 0, tp2: 0, tp3: 0, sl: 0, nR: 0, sumR: 0 };
      a.n++; if (x.sentuh) a.sentuh++;
      const nTp = typeof x.tpKena === "number" ? x.tpKena : x.hasil === "TP1" ? 1 : 0;   // hasil lama (PR-1/PR-2) hanya mengenal TP1
      if (nTp >= 1) a.tp1++; if (nTp >= 2) a.tp2++; if (nTp >= 3) a.tp3++;
      if (x.hasil === "SL") a.sl++;
      if (x.tuntas === true && typeof x.rBerbobot === "number") { a.nR++; a.sumR += x.rBerbobot; }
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
      `  ${k}: n ${a.n} · zona tersentuh ${a.sentuh} · TP1 ${a.tp1}${a.tp2 || a.tp3 || a.nR ? ` · TP2 ${a.tp2} · TP3 ${a.tp3}` : ""} · SL ${a.sl}${a.nR ? ` · hasil berbobot porsi ${a.sumR >= 0 ? "+" : ""}${a.sumR.toFixed(2)} R dari ${a.nR} tuntas (rata ${(a.sumR / a.nR).toFixed(2)} R)` : ""}${a.tp1 + a.sl >= 30 ? "" : " (n < 30 → BELUM ada klaim hit rate)"}`)),
    "",
    `${baris.length} rencana terakhir:`,
    ...baris.map((b) => {
      const sk = aman(() => JSON.parse(b.skenario_json ?? "[]") as Skenario[], []);
      const layak = sk.filter((s) => s.ambil).map((s) => `${s.kode}${s.fibSaja ? " (fib saja)" : ""} ${uangMc(s.zonaLo)}–${uangMc(s.zonaHi)} R:R ${s.rr === null ? "?" : s.rr.toFixed(1)}`);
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
