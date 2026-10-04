// ============================================================================
// VARIAN TS — TESIS → SUPPORT → ABSORPSI (17 Sep 2026). Pra-registrasi: docs/riset/RANCANGAN-TS.md.
//
// Alur pemilik, apa adanya: "dapatkan narasi dan conviction terhadap proyek; jika proyek bagus, TUNGGU harga
// jatuh ke support untuk diambil." Bentuk yang diminta Astra (usulan/20260917-pdf-fidelity-profit.md §4–5 dan
// jawaban/20260917-2230-arus-bin-argus.md §1/§3/§4):
//
//   THESIS_WATCH → SUPPORT_WATCH → ABSORPTION_CANDIDATE → BASE_DIP_ENTRY | RECLAIM_ENTRY
//     → ABSORPTION / REACCUMULATION / EXPANSION / DISTRIBUTION → STRUCTURAL_EXIT
//   UNKNOWN_DATA bisa muncul di TIAP tahap dan TIDAK PERNAH boleh dibaca sebagai ABSORPTION.
//
// TIGA LENGAN ENTRY YANG DIBEKUKAN, dievaluasi TERPISAH (rekening $40 sendiri-sendiri, jangan dijumlahkan):
//   A  support + tesis DASAR   — masuk saat zona tersentuh + konfirmasi 2 bacaan tanpa low baru.
//   B  BASE_DIP + flow        — ABSORPTION_CANDIDATE (tesis berlaku, zona TERSIMPAN sebelum diuji, invalidasi
//                               belum tembus, respons turun mengecil pada sell pressure berdepth sebanding)
//                               + SELL_DECAY (2 bin 15 mnt terakhir sellUSD ≤ 50 % median 8 bin sebelumnya,
//                               baseline ≥ 30 swap) + ada pembelian swap teratribusi. Masuk pada QUOTE
//                               BERIKUTNYA sesudah keputusan — bukan harga low candle.
//   C  RECLAIM + flow         — tutup bin 15 mnt di atas ATAP zona + retest teramati yang bertahan +
//                               buyUSD bin reclaim > median 8 bin sebelumnya. Lebih lambat, lebih terkonfirmasi;
//                               TIDAK diasumsikan lebih untung.
//   U  tesis UNKNOWN          — support yang sama pada token sebanding TANPA tesis. DIPISAH, tidak pernah
//                               dicampur ke A/B/C: menguji proses pemilik dengan narasi kosong itu klaim palsu.
//   TS0 tesis + entry SAAT DITEMUKAN — pembanding berpasangan (virtual).
//
// DUA KEBIJAKAN EXIT ditetapkan SEBELUM data, diuji pada ENTRY YANG SAMA:
//   dasar      : TP +30 % jual 50 %, sisa trailing 25 % dari puncak, invalidasi, horizon.
//   struktural : TP1 = resistance/supply terdekat yang SUDAH ada sebelum entry, TP2 = prior high, sisa
//                mengikuti higher-low terkonfirmasi dengan RATCHET stop (tidak pernah melebar), keluar saat
//                struktur gagal / DISTRIBUTION / horizon.
// Posisi paper NYATA menjalankan kebijakan `dasar`; `struktural` direplay pada entry yang sama.
//
// SEMANTIKA DATA (src2/keputusan/arusBin.ts): swap ≠ transfer · missing ≠ nol · wallet unknown ≠ non-bot ·
// holder count ≠ quality flow · rolling vol24h ≠ volume interval · dua turunan harga yang sama ≠ dua bukti.
// Bin 15 menit UTC TERTUTUP = keputusan · 5 menit = rincian · 1 jam = konteks. Ledger gap/coverage WAJIB lulus
// sebelum label apa pun diberikan. Batas yang tidak boleh ditutupi: `wb_tape` Solana adalah tape pihak ketiga
// (cakupan parsial, tanpa unit), `arc_swap` TIDAK punya kolom wallet (cohort UNKNOWN). Tidak pernah diisi dari
// chain lain.
//
// DUA JAM DISIMPAN TERPISAH: clock sumber (blok/tape) dan `diterima` (saat SISTEM KITA membacanya). Baris tesis
// `backfill = 1` tidak pernah menjadi sinyal. TANPA AVERAGING: support pecah / tesis rusak = BATAL, bukan tambah.
//
// BUKTI WALLET BUKAN MASUKAN KEPUTUSAN (dinyatakan eksplisit 18 Sep 2026 atas permintaan Astra). Tidak satu pun
// lengan A/B/C/U membaca reputasi/retensi/identitas wallet: keputusannya dari tesis, zona support tersimpan,
// konfirmasi sentuh, arus bin/SELL_DECAY, TTL, slot dan gerbang rekening $40. `snapshotBuktiSaatKeputusan()`
// tetap dipanggil di `catatEntry()` sebagai STUDI OBSERVASI TERPISAH (kovariat prospektif, reconstruction = 0)
// supaya `studiKohortTs()` tidak lagi bergantung pada rekonstruksi susulan. Kalau kelak wallet BENAR-BENAR ikut
// menentukan entry, itu VERSI ATURAN BARU dan panggilannya harus pindah ke sebelum cabang keputusan.
//
// ┌──────────────────────────────────────────────────────────────────────────────────────────────────────┐
// │ ANGGARAN BERHENTI — ditulis di muka, 25 September 2026:                                               │
// │   • ≥ 30 token unik terisi DAN ≥ 20 episode label runner (untuk recall) DAN net lengan terbaik > 0     │
// │     DAN lengan bertesis > lengan U (tesis UNKNOWN) DAN > TS0  → LANJUT.                                │
// │   • syarat net tidak terpenuhi                                → TUTUP varian ini.                      │
// │   • token/episode kurang                                      → BELUM CUKUP; review anggaran,          │
// │     JANGAN turunkan ambang.                                                                            │
// │ Entry berulang pada token yang sama TIDAK menambah unit independen (penghitung memakai alamat unik).   │
// └──────────────────────────────────────────────────────────────────────────────────────────────────────┘
//
// TS sengaja TIDAK ada di `pt.varianGerbang` → tidak pernah naik live otomatis. Kartu berlabel "eksperimen",
// maksimum 6/jam. Uji sintetis tanpa jaringan/LLM: `npx tsx src2/alat/uji-ts.ts`.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getPosition, getTokenById, listOpenPositions, updatePositionSl, type PositionRow } from "../db/repos.js";
import { bukaPosisiUji, cancelPendingForPosition, finishPosition, fillTpPaper } from "../dagang/posisi.js";
import { executeSell } from "../dagang/eksekutor.js";
// STUDI OBSERVASI TERPISAH (bukan masukan keputusan) — lihat catatan panjang di `catatEntry()`.
import { snapshotBuktiSaatKeputusan } from "./tsBukti.js";
import type { TradePlan } from "../dagang/strategi.js";
import {
  deteksiResistance, deteksiSupport, resistanceTerdekat,
  type BarHarga, type HasilSupport, type TxTapeSup, type ZonaSupport,
} from "../keputusan/support.js";
import {
  arusToken, jumlahUsd, ledgerCakupan, netUsd, responsPerSeribu, sellDecay, unikGabung,
  type BinArus, type SellDecay,
} from "../keputusan/arusBin.js";
import { replayDuaCabang, type DuaCabangPortofolio, type SinyalPortofolio } from "../alat/lib-portofolio.js";
import {
  batalkanEntry, catatPercobaan, daftarSumber, daftarkanPosisi, denyutSumber, mintaEntry,
  type PermintaanEntry, type StatusPercobaan,
} from "../dagang/rekeningPaper.js";
import { FEE_DEFAULT, type Trade } from "../alat/lib-bt.js";
import { barisVolumeToken } from "../fakta/volumeTape.js";
import { notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
export const KODE_TS = "TS";
export const VERSI_ATURAN = "TS-2";
/** Sumber sinyal TS untuk `eligible_from` (rekening paper $40): tesis ledger + snapshot harga + arus bin. */
export const SUMBER_TS = "ts:tesis+snapshot+arus";
export type Lengan = "A" | "B" | "C" | "U" | "TS0";
export const LENGAN_PAPER: Lengan[] = ["A", "B", "C"];
/** Kode varian posisi paper: TSA8 / TSA38 / TSB8 / … */
export const kodeTs = (lengan: Lengan, modal: number): string => `${KODE_TS}${lengan}${Math.round(modal)}`;

export type StateTs =
  | "THESIS_WATCH" | "SUPPORT_WATCH" | "ABSORPTION_CANDIDATE" | "ENTRY"
  | "ABSORPTION" | "REACCUMULATION" | "EXPANSION" | "DISTRIBUTION"
  | "STRUCTURAL_EXIT" | "UNKNOWN_DATA" | "BATAL" | "TAK_TERSENTUH";

const URUT_KEP: Record<string, number> = { rendah: 1, sedang: 2, tinggi: 3 };

// ═══════════════════════════ 1. Parameter (config, BEKU sesudah kandidat pertama) ═══════════════════════════

export interface ParamTs {
  kepercayaanMin: number; nSumberMin: number; umurMaksHari: number; liqMinUsd: number;
  supportMinSkor: number; minKeluarga: number; zonaTolPct: number; konfirmasiBacaan: number;
  invalidasiPct: number; invalidasiBacaan: number;
  decayAmbangPct: number; decayBaselineBin: number; decayBinTerbaru: number; decayMinSwap: number;
  reclaimMedianBin: number; retestTolPct: number;
  ttlDetik: number; tp1Pct: number; tp1Porsi: number; trailingPct: number;
  modalUsd: number[]; horizonJam: Record<string, number>; barJam: number; evalMenit: number;
  maksEvalPerTick: number; maksKandidatBaruPerTick: number; maksKontrolPerTick: number; maksAktif: number;
  maksPosisiTerbuka: number; maksKartuPerJam: number; maksPosisiChainReplay: number;
  episodeJam: number; episodeKali: number; versiAturan: string;
}

export function paramTs(): ParamTs {
  const c = getConfig().ts;
  return {
    kepercayaanMin: URUT_KEP[c.kepercayaanMin] ?? 2, nSumberMin: c.nSumberMin, umurMaksHari: c.umurMaksHari,
    liqMinUsd: c.liqMinUsd, supportMinSkor: c.supportMinSkor, minKeluarga: c.minKeluarga, zonaTolPct: c.zonaTolPct,
    konfirmasiBacaan: c.konfirmasiBacaan, invalidasiPct: c.invalidasiPct, invalidasiBacaan: c.invalidasiBacaan,
    decayAmbangPct: c.decayAmbangPct, decayBaselineBin: c.decayBaselineBin, decayBinTerbaru: c.decayBinTerbaru,
    decayMinSwap: c.decayMinSwap, reclaimMedianBin: c.reclaimMedianBin, retestTolPct: c.retestTolPct,
    ttlDetik: c.ttlDetik, tp1Pct: c.tp1Pct, tp1Porsi: c.tp1Porsi, trailingPct: c.trailingPct,
    modalUsd: c.modalUsd, horizonJam: c.horizonJam, barJam: c.barJam, evalMenit: c.evalMenit,
    maksEvalPerTick: c.maksEvalPerTick, maksKandidatBaruPerTick: c.maksKandidatBaruPerTick,
    maksKontrolPerTick: c.maksKontrolPerTick, maksAktif: c.maksAktif, maksPosisiTerbuka: c.maksPosisiTerbuka,
    maksKartuPerJam: c.maksKartuPerJam, maksPosisiChainReplay: c.maksPosisiChainReplay,
    episodeJam: c.episodeJam, episodeKali: c.episodeKali, versiAturan: VERSI_ATURAN,
  };
}

/** Horizon (jam) menurut JENIS narasi — ditetapkan SEBELUM hasil, tidak boleh diubah sesudahnya. */
export function horizonJam(jenis: string | null, p: ParamTs): number {
  return p.horizonJam[String(jenis ?? "")] ?? p.horizonJam["lainnya"] ?? 12;
}

// ═══════════════════════════ 2. Zona (memakai `keputusan/support.ts`, TIDAK dibangun ulang) ════════════════
//
// `support.ts` sudah menegakkan fidelity yang diminta Astra: KELUARGA bukti (dua turunan harga yang sama BUKAN
// dua bukti), bukti `proksi` (VWAP tanpa volume) tidak pernah independen, `valid` butuh ≥ 2 komponen dari ≥ 2
// keluarga, `ujiSelesai`/`respons` hanya menghitung uji yang TUNTAS sebelum `pada`, `tsKonfirmasi` menjamin
// pivot fraktal baru dipakai sesudah bar kanannya tiba, dan `zonaBawah` sudah urut JARAK (terdekat dulu).
// Di sini kita hanya MENYARING menurut ambang yang sudah dipra-registrasi — bukan menyalin logikanya.

export interface BacaanTs { ts: number; harga: number }

/** Keluarga bukti independen penyusun zona (dari `support.ts`). */
export const keluargaSah = (z: ZonaSupport): string[] => z.keluarga;
/** Zona sah untuk TS: `valid` menurut support.ts DAN ≥ `minKeluarga` keluarga bukti independen. */
export const zonaSah = (z: ZonaSupport, minKeluarga: number): boolean => z.valid && z.keluarga.length >= minKeluarga;

export interface PilihanZona { utama: ZonaSupport | null; berikutnya: ZonaSupport | null }

/**
 * Zona yang DITUNGGU: zona sah TERDEKAT di/di bawah harga, plus zona sah BERIKUTNYA di bawahnya (pemilik minta
 * dua zona). `h.zonaBawah` sudah urut jarak — skor tertinggi BUKAN kriteria pemilihan (Astra: "skor tertinggi
 * belum tentu zona yang paling dekat"); skor hanya ambang minimum.
 */
export function pilihZona(h: HasilSupport, p: ParamTs): PilihanZona {
  if (h.harga === null || !(h.harga > 0)) return { utama: null, berikutnya: null };
  const batas = h.harga * (1 + p.zonaTolPct / 100);
  const c = h.zonaBawah.filter((z) => zonaSah(z, p.minKeluarga) && z.skor >= p.supportMinSkor && z.tengah > 0 && z.tengah <= batas);
  return { utama: c[0] ?? null, berikutnya: c[1] ?? null };
}

export interface RingkasUji { nUji: number; responsMedianPct: number | null; detail: string }

/** Ringkasan uji zona yang SUDAH TUNTAS sebelum keputusan (dari `z.respons`, tidak dihitung ulang di sini). */
export function ringkasUji(z: ZonaSupport): RingkasUji {
  const pantul = z.respons.filter((r) => r.hasil === "pantul").map((r) => r.besarPct).sort((a, b) => a - b);
  const jebol = z.respons.filter((r) => r.hasil === "jebol").length;
  const med = pantul.length ? pantul[Math.floor((pantul.length - 1) / 2)]! : null;
  return {
    nUji: z.ujiSelesai, responsMedianPct: med,
    detail: z.ujiSelesai === 0
      ? "belum ada uji yang selesai sebelum keputusan"
      : `${z.ujiSelesai} uji selesai (${pantul.length} pantul${med !== null ? ` median ${med.toFixed(1)} %` : ""}, ${jebol} jebol)`,
  };
}

/**
 * TP1 = zona RESISTANCE/supply TERDEKAT di atas harga yang SUDAH ADA sebelum entry (`deteksiResistance` =
 * support.ts pada harga cermin); TP2 = prior high jendela. Keduanya hanya dari bar ≤ `pada`.
 */
export function targetResistensi(bar: BarHarga[], tape: TxTapeSup[], pada: number, harga: number, p: ParamTs): { tp1: number | null; tp2: number | null } {
  let tp1: number | null = null;
  try {
    const r = resistanceTerdekat(deteksiResistance(bar, tape, pada, { invalidasiPct: p.invalidasiPct }));
    tp1 = r && r.lo > harga * 1.02 ? r.lo : null;
  } catch { tp1 = null; }
  const P = bar.filter((x) => x.ts <= pada).map((x) => x.harga);
  const prior = P.length ? Math.max(...P) : null;
  return { tp1, tp2: prior !== null && prior > harga * 1.02 ? prior : null };
}

// ═══════════════════════════ 3. Pemicu per lengan (murni) ═══════════════════════════

export interface HasilSentuh { sentuh: boolean; alasan: string; ts: number | null; harga: number | null }

/** LENGAN A: harga masuk [lo, hi] DAN `nBacaan` bacaan berurutan TANPA LOW BARU. */
export function konfirmasiSentuh(deret: BacaanTs[], zona: { lo: number; hi: number }, nBacaan: number): HasilSentuh {
  if (deret.length < nBacaan + 1) return { sentuh: false, alasan: `bacaan terlalu sedikit (${deret.length})`, ts: null, harga: null };
  let low = Infinity, tunggu = -1;
  for (const b of deret) {
    const diZona = b.harga >= zona.lo && b.harga <= zona.hi;
    if (tunggu < 0) { if (diZona) { low = b.harga; tunggu = 0; } continue; }
    if (b.harga < low) { low = b.harga; tunggu = 0; continue; }
    if (b.harga > zona.hi) { tunggu = -1; low = Infinity; continue; }
    tunggu++;
    if (tunggu >= nBacaan) return { sentuh: true, alasan: `harga di zona ${nBacaan} bacaan tanpa low baru (low ${low.toPrecision(4)})`, ts: b.ts, harga: b.harga };
  }
  return { sentuh: false, alasan: tunggu < 0 ? "harga belum masuk zona" : `di zona tetapi baru ${Math.max(0, tunggu)}/${nBacaan} bacaan tanpa low baru`, ts: null, harga: null };
}

export interface HasilInvalidasi { batal: boolean; alasan: string }

/** Invalidasi: harga < dasar zona × (1 − pct) pada `n` bacaan, ATAU tesis dibatalkan (kepercayaan < sedang). */
export function cekInvalidasi(deret: BacaanTs[], invalidasiHarga: number, kepercayaanKini: string | null, p: ParamTs): HasilInvalidasi {
  if (kepercayaanKini !== null && (URUT_KEP[kepercayaanKini] ?? 0) < p.kepercayaanMin) {
    return { batal: true, alasan: `tesis dibatalkan: kepercayaan bukti turun ke "${kepercayaanKini}"` };
  }
  if (!(invalidasiHarga > 0)) return { batal: false, alasan: "" };
  let n = 0;
  for (const b of deret) { if (b.harga < invalidasiHarga) n++; else n = 0; }
  return n >= p.invalidasiBacaan
    ? { batal: true, alasan: `support pecah: ${n} bacaan di bawah ${invalidasiHarga.toPrecision(4)} (dasar zona − ${p.invalidasiPct} %)` }
    : { batal: false, alasan: "" };
}

export interface HasilAbsorpsi { status: "YA" | "TIDAK" | "UNKNOWN"; decay: SellDecay; responsDetail: string; detail: string }

/**
 * ABSORPTION_CANDIDATE (definisi BEKU): tesis masih berlaku + zona sudah disimpan sebelum diuji + invalidasi
 * belum tembus (keduanya diperiksa pemanggil) + SALAH SATU dari:
 *   (a) SELL_DECAY = YA (2 bin 15 mnt terakhir sellUSD ≤ 50 % median 8 bin sebelumnya, baseline ≥ 30 swap);
 *   (b) RESPONS TURUN MENGECIL: |% harga per $1k jual| pada bin terbaru < pada baseline, pada tekanan yang
 *       cukup besar untuk punya penyebut (depth sebanding).
 * Net panjang boleh NEGATIF pada fase absorpsi. Bila sell pressure ≈ nol, yang berlaku hanya (a) — pembagian
 * nol dilarang menghasilkan skor besar. Data tidak lengkap → UNKNOWN, tidak pernah "YA".
 */
export function absorpsiKandidat(bins15: BinArus[], hargaBin: Array<{ mulai: number; hargaAwal: number; hargaAkhir: number }>, p: ParamTs): HasilAbsorpsi {
  const decay = sellDecay(bins15, p.decayAmbangPct, p.decayBaselineBin, p.decayBinTerbaru, p.decayMinSwap);
  const t = bins15.filter((b) => b.tertutup);
  let responsDetail = "respons harga tidak terukur";
  let responsMengecil: boolean | null = null;
  if (t.length >= p.decayBinTerbaru + 3) {
    const terbaru = t.slice(-p.decayBinTerbaru), dasar = t.slice(Math.max(0, t.length - p.decayBinTerbaru - p.decayBaselineBin), t.length - p.decayBinTerbaru);
    const resp = (bs: BinArus[]): number | null => {
      const jual = jumlahUsd(bs, "jual");
      const h0 = hargaBin.find((h) => h.mulai === bs[0]?.mulai)?.hargaAwal;
      const h1 = hargaBin.find((h) => h.mulai === bs[bs.length - 1]?.mulai)?.hargaAkhir;
      if (jual === null || h0 === undefined || h1 === undefined) return null;
      const r = responsPerSeribu(h0, h1, jual);
      return r.nilai;
    };
    const a = resp(dasar), z = resp(terbaru);
    if (a !== null && z !== null && a < 0) {
      responsMengecil = Math.abs(z) < Math.abs(a);
      responsDetail = `respons turun per $1k jual: ${a.toFixed(3)} % → ${z.toFixed(3)} %`;
    } else responsDetail = "respons harga UNKNOWN (tekanan searah terlalu kecil / harga bin tidak lengkap)";
  }
  if (decay.status === "YA") return { status: "YA", decay, responsDetail, detail: `SELL_DECAY YA — ${decay.detail}` };
  if (responsMengecil === true) return { status: "YA", decay, responsDetail, detail: `respons turun mengecil — ${responsDetail}` };
  if (decay.status === "UNKNOWN" && responsMengecil === null) return { status: "UNKNOWN", decay, responsDetail, detail: `UNKNOWN — ${decay.detail}; ${responsDetail}` };
  return { status: "TIDAK", decay, responsDetail, detail: `belum absorpsi — ${decay.detail}; ${responsDetail}` };
}

export interface HasilReclaim { status: "YA" | "TIDAK" | "UNKNOWN"; ts: number | null; detail: string }

/**
 * LENGAN C — RECLAIM: satu bin 15 mnt TERTUTUP yang CLOSE-nya di atas ATAP zona, lalu retest teramati yang
 * BERTAHAN (harga turun ≤ atap × (1 + tol) lalu ditutup lagi di atas atap), dan buyUSD bin reclaim >
 * MEDIAN buyUSD `reclaimMedianBin` bin sebelumnya. Bin UNKNOWN di jalur itu → UNKNOWN, bukan TIDAK.
 */
export function cekReclaim(bins15: BinArus[], tutupBin: Array<{ mulai: number; tutup: number; low: number }>, zona: { lo: number; hi: number }, p: ParamTs): HasilReclaim {
  const t = bins15.filter((b) => b.tertutup);
  if (t.length < p.reclaimMedianBin + 2) return { status: "UNKNOWN", ts: null, detail: `butuh ≥ ${p.reclaimMedianBin + 2} bin tertutup (ada ${t.length})` };
  for (let i = p.reclaimMedianBin; i < t.length - 1; i++) {
    const bin = t[i]!;
    const h = tutupBin.find((x) => x.mulai === bin.mulai);
    if (!h) continue;
    if (!(h.tutup > zona.hi)) continue;                                  // belum reclaim
    const dasar = t.slice(i - p.reclaimMedianBin, i).map((b) => b.beliUsd);
    if (dasar.some((x) => x === null) || bin.beliUsd === null) return { status: "UNKNOWN", ts: null, detail: "bin baseline/reclaim UNKNOWN (gap kolektor)" };
    const s = [...(dasar as number[])].sort((a, b) => a - b);
    const med = s[Math.floor((s.length - 1) / 2)]!;
    if (!(bin.beliUsd > med)) continue;                                  // buyUSD tidak melampaui median
    // retest: bin sesudahnya menyentuh ≤ atap × (1 + tol) tetapi TUTUP tetap di atas atap
    for (let j = i + 1; j < t.length; j++) {
      const hj = tutupBin.find((x) => x.mulai === t[j]!.mulai);
      if (!hj) continue;
      if (hj.low <= zona.hi * (1 + p.retestTolPct / 100) && hj.tutup > zona.hi) {
        return { status: "YA", ts: t[j]!.akhir, detail: `reclaim bin ${new Date(bin.mulai).toISOString().slice(11, 16)}Z (tutup ${hj.tutup.toPrecision(4)} > atap ${zona.hi.toPrecision(4)}, buyUSD $${Math.round(bin.beliUsd)} > median $${Math.round(med)}), retest bertahan` };
      }
      if (hj.tutup <= zona.lo) break;                                    // struktur gagal sebelum retest
    }
  }
  return { status: "TIDAK", ts: null, detail: "belum ada reclaim + retest yang bertahan" };
}

// ═══════════════════════════ 4. Exit: dua kebijakan yang ditetapkan sebelum data ═══════════════════════════

export interface MasukTs { harga: number; ts: number; invalidasiHarga: number; horizonHabis: number; tp1Selesai: boolean }
export interface PutusanTs { aksi: "tp1" | "trailing" | "invalidasi" | "horizon" | null; detail: string; level: number; puncak: number; hargaKini: number; trailLevel: number }

/** KEBIJAKAN `dasar` — dijalankan pada posisi paper NYATA. Urutan beku: invalidasi → horizon → TP1 → trailing. */
export function putusanKeluarTs(masuk: MasukTs, deret: BacaanTs[], kini: number, p: ParamTs): PutusanTs {
  const level = masuk.harga * (1 + p.tp1Pct / 100);
  const puncak = deret.reduce((a, b) => Math.max(a, b.harga), 0);
  const hargaKini = deret.length ? deret[deret.length - 1]!.harga : 0;
  const trailLevel = puncak * (1 - p.trailingPct / 100);
  const out = (aksi: PutusanTs["aksi"], detail: string): PutusanTs => ({ aksi, detail, level, puncak, hargaKini, trailLevel });
  if (!deret.length) return out(null, "belum ada bacaan sejak masuk");
  const inv = cekInvalidasi(deret, masuk.invalidasiHarga, null, p);
  if (inv.batal) return out("invalidasi", inv.alasan);
  if (kini >= masuk.horizonHabis) return out("horizon", `horizon habis (${new Date(masuk.horizonHabis).toISOString().slice(0, 16)}Z)`);
  if (!masuk.tp1Selesai) {
    return puncak >= level
      ? out("tp1", `TP +${p.tp1Pct} % tersentuh (puncak ${puncak.toPrecision(4)} ≥ ${level.toPrecision(4)}), jual ${Math.round(p.tp1Porsi * 100)} %`)
      : out(null, `belum TP1 (puncak ${puncak.toPrecision(4)} < ${level.toPrecision(4)})`);
  }
  if (hargaKini <= trailLevel) return out("trailing", `sisa: trailing ${p.trailingPct} % dari puncak ${puncak.toPrecision(4)} → ${trailLevel.toPrecision(4)}`);
  return out(null, `sisa bertahan (trailing di ${trailLevel.toPrecision(4)})`);
}

// ═══════════════════════════ 5. Trade & simulasi (model biaya SAMA untuk semua lengan) ═══════════════════════════

const feeChain = (chain: string) => FEE_DEFAULT[chain] ?? FEE_DEFAULT.solana!;
export interface KakiJual { ts: number; harga: number; porsi: number }

/** `Trade` dari satu entry + daftar penjualan porsi; biaya = fee % + slip tiap sisi + biaya TETAP per tx. */
export function bangunTrade(
  chain: string, modal: number, masukTs: number, masukHarga: number, jual: KakiJual[],
  terbuka: boolean, hargaKini: number, tutupTs: number, alasan: string,
): Trade {
  const f = feeChain(chain);
  const pct = f.pct + f.slip, tetap = f.tetap;
  const qty0 = (modal - modal * pct - tetap) / masukHarga;
  let kas = 0, biaya = modal * pct + tetap, sisa = 1;
  const arus: Array<{ ts: number; kas: number }> = [];
  const tanda: Array<{ ts: number; nilai: number }> = [{ ts: masukTs, nilai: qty0 * masukHarga }];
  for (const j of jual) {
    const porsi = Math.min(sisa, j.porsi);
    if (!(porsi > 0) || !(j.harga > 0)) continue;
    const kotor = qty0 * porsi * j.harga, bersih = kotor * (1 - pct) - tetap;   // partial sell BERBIAYA
    kas += bersih; biaya += kotor - bersih; sisa -= porsi;
    arus.push({ ts: j.ts, kas: bersih });
    tanda.push({ ts: j.ts, nilai: qty0 * sisa * j.harga });
  }
  if (terbuka && sisa > 0) {
    const kasSebelum = kas;
    const kotor = qty0 * sisa * hargaKini, bersih = kotor * (1 - pct) - tetap;
    kas += bersih; biaya += kotor - bersih;
    arus.push({ ts: tutupTs, kas: bersih });
    return { pada: masukTs, keluar: tutupTs, net: kas - modal, netTanpaFee: 0, alasan: `unresolved (${alasan})`, status: "unresolved", netStres: kasSebelum - modal, eksposur: kotor, biaya, arus, tanda };
  }
  return { pada: masukTs, keluar: tutupTs, net: kas - modal, netTanpaFee: 0, alasan, status: "selesai", netStres: kas - modal, eksposur: 0, biaya, arus, tanda };
}

export type Kebijakan = "dasar" | "struktural";
export interface OpsiSimulasi { invalidasiHarga: number; horizonHabis: number; tp1Harga: number | null; tp2Harga: number | null; distribusiPada: number | null }

/**
 * Simulasi exit atas deret bacaan sesudah entry. TIDAK ADA look-ahead: tiap keputusan hanya memakai bacaan
 * sampai bar itu.
 *   `dasar`      TP +30 jual 50 % → sisa trailing 25 % dari puncak; invalidasi; horizon.
 *   `struktural` TP1 = resistance terdekat (jual 50 %), TP2 = prior high (jual 50 % sisa), sisa mengikuti
 *                HIGHER-LOW terkonfirmasi dengan RATCHET stop (stop tidak pernah turun/melebar); keluar saat
 *                harga menembus stop, invalidasi, DISTRIBUTION teramati, atau horizon.
 */
export function simulasiExit(chain: string, modal: number, masukTs: number, masukHarga: number, deret: BacaanTs[], kebijakan: Kebijakan, o: OpsiSimulasi, p: ParamTs): Trade {
  const jual: KakiJual[] = [];
  let puncak = masukHarga, nBawah = 0, selesai = false, alasan = "akhir data", tutup = masukTs;
  let tp1 = false, tp2 = false, stop = 0, lowBerjalan = masukHarga, lowTerkonfirmasi = 0, naikSejakLow = false;
  const levelDasar = masukHarga * (1 + p.tp1Pct / 100);
  for (const b of deret) {
    if (b.ts < masukTs) continue;
    tutup = b.ts;
    if (b.harga > puncak) puncak = b.harga;
    // invalidasi struktur (berlaku untuk kedua kebijakan)
    if (o.invalidasiHarga > 0) {
      if (b.harga < o.invalidasiHarga) nBawah++; else nBawah = 0;
      if (nBawah >= p.invalidasiBacaan) { jual.push({ ts: b.ts, harga: b.harga, porsi: 1 }); alasan = "invalidasi: support pecah"; selesai = true; break; }
    }
    if (b.ts >= o.horizonHabis) { jual.push({ ts: b.ts, harga: b.harga, porsi: 1 }); alasan = "horizon habis"; selesai = true; break; }
    if (kebijakan === "dasar") {
      if (!tp1 && b.harga >= levelDasar) { jual.push({ ts: b.ts, harga: Math.min(levelDasar, b.harga), porsi: p.tp1Porsi }); tp1 = true; continue; }
      if (tp1 && b.harga <= puncak * (1 - p.trailingPct / 100)) { jual.push({ ts: b.ts, harga: b.harga, porsi: 1 }); alasan = `trailing ${p.trailingPct} % dari puncak`; selesai = true; break; }
      continue;
    }
    // ── struktural ──
    if (o.distribusiPada !== null && b.ts >= o.distribusiPada) { jual.push({ ts: b.ts, harga: b.harga, porsi: 1 }); alasan = "DISTRIBUTION teramati"; selesai = true; break; }
    if (!tp1 && o.tp1Harga !== null && b.harga >= o.tp1Harga) { jual.push({ ts: b.ts, harga: Math.min(o.tp1Harga, b.harga), porsi: 0.5 }); tp1 = true; continue; }
    if (tp1 && !tp2 && o.tp2Harga !== null && b.harga >= o.tp2Harga) { jual.push({ ts: b.ts, harga: Math.min(o.tp2Harga, b.harga), porsi: 0.5 }); tp2 = true; continue; }
    // higher-low terkonfirmasi: low berjalan yang sudah diikuti kenaikan ≥ 3 % menjadi stop (RATCHET: tidak turun)
    if (b.harga < lowBerjalan) { lowBerjalan = b.harga; naikSejakLow = false; }
    else if (b.harga >= lowBerjalan * 1.03) {
      naikSejakLow = true;
      if (lowBerjalan > lowTerkonfirmasi) lowTerkonfirmasi = lowBerjalan;
    }
    if (naikSejakLow && lowTerkonfirmasi > stop) stop = lowTerkonfirmasi;
    if (stop > 0 && b.harga < stop) { jual.push({ ts: b.ts, harga: b.harga, porsi: 1 }); alasan = `struktur gagal: di bawah higher-low terkonfirmasi ${stop.toPrecision(4)}`; selesai = true; break; }
  }
  const hargaAkhir = deret.length ? deret[deret.length - 1]!.harga : masukHarga;
  return bangunTrade(chain, modal, masukTs, masukHarga, jual, !selesai, hargaAkhir, tutup, alasan);
}

// ═══════════════════════════ 6. Pembantu DB ═══════════════════════════

const adaTabel = (db: Database.Database, nama: string): boolean =>
  !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nama);
const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const normCa = (chain: string, a: string) => (a.startsWith("0x") ? a.toLowerCase() : chain === "solana" ? a : a.toLowerCase());
const wib = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(5, 16).replace("T", " ") + " WIB";
const uang = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toFixed(2)}`;

interface SnapTs { ts: number; p: number; liq: number | null; mcap: number | null; vol24: number | null }

const bacaJalur = (db: Database.Database, tokenId: number, dari: number, sampai: number): SnapTs[] =>
  aman(() => db.prepare(
    "SELECT ts, price_usd p, liquidity_usd liq, mcap_usd mcap, vol24h_usd vol24 FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts",
  ).all(tokenId, dari, sampai) as SnapTs[], []);

/** Volume per 5 menit dari selisih vol24h — HANYA untuk komponen volumeNode `support.ts`, TIDAK untuk flow. */
function vol5m(s: SnapTs[]): Array<number | null> {
  const out: Array<number | null> = new Array(s.length).fill(null);
  let j = 0;
  for (let i = 0; i < s.length; i++) {
    const a = s[i]!.vol24; if (a === null || a === undefined) continue;
    while (j + 1 < i && s[j + 1]!.ts <= s[i]!.ts - 5 * 60e3) j++;
    if (s[j]!.ts > s[i]!.ts - 5 * 60e3) continue;
    const b = s[j]!.vol24; if (b === null || b === undefined) continue;
    out[i] = Math.max(0, a - b);
  }
  return out;
}

function bacaTape(db: Database.Database, chain: string, address: string, dari: number, sampai: number): TxTapeSup[] {
  return aman(() => chain === "robinhood"
    ? db.prepare("SELECT ts_ms ts, wallet, lower(side) side, usd FROM rh_tape WHERE lower(token) = lower(?) AND ts_ms BETWEEN ? AND ? AND usd > 0 ORDER BY ts_ms").all(address, dari, sampai) as TxTapeSup[]
    : db.prepare("SELECT ts_ms ts, wallet, lower(side) side, usd FROM wb_tape WHERE lower(token_address) = lower(?) AND ts_ms BETWEEN ? AND ? AND usd > 0 ORDER BY ts_ms").all(address, dari, sampai) as TxTapeSup[], []);
}

/** OHLC per bin dari snapshot (bukan dari vol24h): awal/akhir/low/tutup tiap bin UTC. */
export function hargaPerBin(s: SnapTs[], bins: BinArus[]): Array<{ mulai: number; hargaAwal: number; hargaAkhir: number; tutup: number; low: number }> {
  return bins.map((b) => {
    const isi = s.filter((x) => x.ts >= b.mulai && x.ts < b.akhir);
    if (!isi.length) return { mulai: b.mulai, hargaAwal: NaN, hargaAkhir: NaN, tutup: NaN, low: NaN };
    return { mulai: b.mulai, hargaAwal: isi[0]!.p, hargaAkhir: isi[isi.length - 1]!.p, tutup: isi[isi.length - 1]!.p, low: Math.min(...isi.map((x) => x.p)) };
  }).filter((x) => Number.isFinite(x.tutup));
}

export function kepercayaanKini(db: Database.Database, chain: string, ca: string): string | null {
  const r = aman(() => db.prepare(
    "SELECT kepercayaan FROM tesis_ledger WHERE chain = ? AND ca = ? AND backfill = 0 ORDER BY pada DESC LIMIT 1",
  ).get(chain, normCa(chain, ca)) as { kepercayaan: string } | undefined, undefined);
  return r?.kepercayaan ?? null;
}

const posisiTs = (): PositionRow[] =>
  listOpenPositions().filter((p) => (kvGet(`varian_posisi_${p.id}`) ?? "").startsWith(KODE_TS));

// ═══════════════════════════ 7. Kartu ═══════════════════════════

const KV_KARTU = "ts_kartu_jam";
const kartuJamIni = (now: number): number => kvGetJson<number[]>(KV_KARTU, []).filter((t) => now - t < 3_600_000).length;
function kirimKartu(teks: string, now: number, p: ParamTs): boolean {
  if (kartuJamIni(now) >= p.maksKartuPerJam) return false;
  notifySinyal(teks);
  kvSetJson(KV_KARTU, [...kvGetJson<number[]>(KV_KARTU, []).filter((t) => now - t < 3_600_000), now]);
  return true;
}
const gmgnPath = (chain: string) => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" } as Record<string, string>)[chain] ?? chain;

// ═══════════════════════════ 8. Ledger & transisi ═══════════════════════════

export interface BarisKandidat {
  id: number; pada: number; chain: string; ca: string; token_id: number | null; symbol: string | null;
  tesis_status: string; tesis_id: number | null; jenis: string | null; kepercayaan: string | null; n_sumber: number | null;
  bukti_publikasi: number | null; bukti_diterima: number | null; keputusan_pada: number;
  umur_jam: number | null; liq_usd: number | null; harga_awal: number | null; mcap_awal: number | null;
  horizon_jam: number; horizon_habis: number; versi_aturan: string;
  state: string; alasan: string | null; state_pada: number; watch_id: number | null;
  sentuh_pada: number | null; arus_catatan: string | null; arus_cakupan: string | null; kartu: number;
}
export interface BarisWatch {
  id: number; pada: number; kandidat_id: number; chain: string; ca: string; token_id: number | null; symbol: string | null;
  state: string; harga_saat: number | null; liq_usd: number | null;
  zona_lo: number | null; zona_hi: number | null; zona_tengah: number | null; zona_skor: number | null;
  zona_komponen: string | null; zona_keluarga: string | null; zona_bukti: string | null;
  zona_uji: number | null; zona_respons_pct: number | null; zona_vol_usd: number | null;
  zona2_lo: number | null; zona2_hi: number | null; n_zona_terdeteksi: number | null; struktur: string | null;
  invalidasi_harga: number | null; invalidasi_aturan: string; tp1_harga: number | null; tp2_harga: number | null;
  horizon_jam: number; horizon_habis: number; ukuran_usd: number; ukuran_kembar_usd: number | null;
  versi_aturan: string; alasan: string | null;
}
export interface BarisEntry {
  id: number; kandidat_id: number; lengan: string; virtual: number; keputusan_pada: number; diterima_pada: number | null;
  sentuh_pada: number | null; status: string; alasan: string | null; harga_acuan: number | null;
  masuk_pada: number | null; masuk_harga: number | null; pos_utama: number | null; pos_kembar: number | null;
  invalidasi_harga: number | null; tp1_harga: number | null; tp2_harga: number | null; horizon_habis: number | null;
  keluar_pada: number | null; keluar_alasan: string | null; sell_decay: string | null; cakupan: string | null; versi_aturan: string;
}

/** Catat transisi (append-only) DAN pindahkan state kandidat. Input yang tersedia saat itu ikut disimpan. */
function transisi(db: Database.Database, k: BarisKandidat, ke: StateTs, alasan: string, now: number, input: unknown, sumber: string, cakupan: string, p: ParamTs): void {
  if (k.state !== ke) {
    db.prepare("INSERT INTO ts_transisi (pada, kandidat_id, dari, ke, alasan, input_json, sumber, cakupan, versi_aturan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(now, k.id, k.state, ke, alasan, JSON.stringify(input ?? null).slice(0, 4000), sumber, cakupan, p.versiAturan);
  }
  db.prepare("UPDATE ts_kandidat SET state = ?, alasan = ?, state_pada = ?, arus_cakupan = ? WHERE id = ?").run(ke, alasan, now, cakupan, k.id);
  k.state = ke;
}

function tulisWatch(
  db: Database.Database, k: BarisKandidat, z: ZonaSupport | null, z2: ZonaSupport | null, sup: HasilSupport,
  harga: number | null, liq: number | null, uji: RingkasUji, keluarga: string[], tp: { tp1: number | null; tp2: number | null },
  alasan: string, p: ParamTs,
): number {
  const invalid = z ? z.invalidasi : null;   // dari support.ts, memakai invalidasiPct pra-registrasi
  const aturan = `harga < dasar zona − ${p.invalidasiPct} % pada ${p.invalidasiBacaan} bacaan; ATAU tesis dibatalkan (kepercayaan < sedang / bukti lawan baru di ledger)`;
  const r = db.prepare(
    `INSERT INTO ts_watch (pada, kandidat_id, tesis_id, chain, ca, token_id, symbol, state, harga_saat, liq_usd,
       zona_lo, zona_hi, zona_tengah, zona_skor, zona_komponen, zona_keluarga, zona_bukti, zona_uji, zona_respons_pct,
       zona_vol_usd, zona2_lo, zona2_hi, n_zona_terdeteksi, struktur, invalidasi_harga, invalidasi_aturan,
       tp1_harga, tp2_harga, horizon_jam, horizon_habis, ukuran_usd, ukuran_kembar_usd, versi_aturan, alasan)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    Date.now(), k.id, k.tesis_id, k.chain, k.ca, k.token_id, k.symbol, z ? "SUPPORT_WATCH" : "THESIS_WATCH",
    harga, liq, z?.lo ?? null, z?.hi ?? null, z?.tengah ?? null, z?.skor ?? null,
    z ? JSON.stringify(z.komponen) : null, JSON.stringify(keluarga),
    z ? JSON.stringify(z.bukti.slice(0, 6).map((b) => `${b.komponen}: ${b.catatan}`)) : null,
    uji.nUji, uji.responsMedianPct, null, z2?.lo ?? null, z2?.hi ?? null,
    sup.zona.length, sup.struktur, invalid, aturan, tp.tp1, tp.tp2,
    k.horizon_jam, k.horizon_habis, p.modalUsd[0] ?? 8, p.modalUsd[1] ?? null, p.versiAturan, alasan,
  );
  const id = Number(r.lastInsertRowid);
  db.prepare("UPDATE ts_kandidat SET watch_id = ? WHERE id = ?").run(id, k.id);
  return id;
}

const watchBerlaku = (db: Database.Database, kandidatId: number): BarisWatch | undefined =>
  db.prepare("SELECT * FROM ts_watch WHERE kandidat_id = ? ORDER BY pada DESC, id DESC LIMIT 1").get(kandidatId) as BarisWatch | undefined;
const entryLengan = (db: Database.Database, kandidatId: number, lengan: Lengan): BarisEntry | undefined =>
  db.prepare("SELECT * FROM ts_entry WHERE kandidat_id = ? AND lengan = ?").get(kandidatId, lengan) as BarisEntry | undefined;

// ═══════════════════════════ 9. Kandidat baru ═══════════════════════════

interface BarisTesisMinim {
  id: number; pada: number; chain: string; ca: string; token_id: number | null; symbol: string | null;
  tesis: string; jenis: string; kepercayaan: string; n_sumber_independen: number; umur_jam: number | null;
  harga_saat: number | null; mcap_saat: number | null; bukti_json: string;
}

function kandidatBaru(db: Database.Database, now: number, p: ParamTs): number {
  if (!adaTabel(db, "tesis_ledger")) return 0;
  const kepSah = Object.entries(URUT_KEP).filter(([, v]) => v >= p.kepercayaanMin).map(([k]) => k);
  const rows = aman(() => db.prepare(
    `SELECT t.id, t.pada, t.chain, t.ca, t.token_id, t.symbol, t.tesis, t.jenis, t.kepercayaan, t.n_sumber_independen,
            t.umur_jam, t.harga_saat, t.mcap_saat, t.bukti_json
       FROM tesis_ledger t
      WHERE t.backfill = 0 AND t.pada >= ? AND t.n_sumber_independen >= ?
        AND t.kepercayaan IN (${kepSah.map(() => "?").join(",")})
        AND NOT EXISTS (SELECT 1 FROM ts_kandidat k WHERE k.chain = t.chain AND k.ca = t.ca)
      ORDER BY t.pada DESC LIMIT ?`,
  ).all(now - 24 * 3600e3, p.nSumberMin, ...kepSah, p.maksKandidatBaruPerTick * 4) as BarisTesisMinim[], []);
  let n = 0;
  for (const t of rows) {
    if (n >= p.maksKandidatBaruPerTick) break;
    if (t.umur_jam !== null && t.umur_jam > p.umurMaksHari * 24) continue;
    const tok = t.token_id !== null ? getTokenById(t.token_id) : null;
    const liq = tok?.liquidity_usd ?? null;
    if (!(liq !== null && liq >= p.liqMinUsd)) continue;
    const harga = tok?.price_usd ?? t.harga_saat;
    if (!(harga !== null && harga > 0)) continue;
    const jam = horizonJam(t.jenis, p);
    const bukti = aman(() => JSON.parse(t.bukti_json) as Array<{ pada: number }>, []);
    const publikasi = bukti.length ? Math.max(...bukti.map((b) => Number(b.pada) || 0)) : null;
    const info = aman(() => db.prepare(
      `INSERT OR IGNORE INTO ts_kandidat (pada, chain, ca, token_id, symbol, tesis_status, tesis_id, jenis, kepercayaan,
         n_sumber, bukti_publikasi, bukti_diterima, keputusan_pada, umur_jam, liq_usd, harga_awal, mcap_awal,
         horizon_jam, horizon_habis, versi_aturan, state, alasan, state_pada)
       VALUES (?, ?, ?, ?, ?, 'ada', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'THESIS_WATCH', 'kandidat baru dari ledger tesis', ?)`,
    ).run(now, t.chain, normCa(t.chain, t.ca), t.token_id, t.symbol, t.id, t.jenis, t.kepercayaan, t.n_sumber_independen,
      publikasi, t.pada, now, t.umur_jam, liq, harga, t.mcap_saat, jam, now + jam * 3600e3, p.versiAturan, now), undefined);
    if (info && info.changes > 0) {
      const id = Number(info.lastInsertRowid);
      db.prepare("INSERT INTO ts_transisi (pada, kandidat_id, dari, ke, alasan, input_json, sumber, cakupan, versi_aturan) VALUES (?, ?, NULL, 'THESIS_WATCH', ?, ?, 'tesis_ledger', ?, ?)")
        .run(now, id, `tesis #${t.id} ${t.jenis}, bukti ${t.kepercayaan}, ${t.n_sumber_independen} sumber`,
          JSON.stringify({ harga, liq, umurJam: t.umur_jam, buktiTerbit: publikasi, buktiDiterima: t.pada }), "tesis backfill=0", p.versiAturan);
      // lengan pembanding TS0: entry VIRTUAL pada harga saat ditemukan
      db.prepare("INSERT OR IGNORE INTO ts_entry (kandidat_id, lengan, virtual, keputusan_pada, diterima_pada, status, alasan, harga_acuan, masuk_pada, masuk_harga, horizon_habis, versi_aturan) VALUES (?, 'TS0', 1, ?, ?, 'masuk', 'entry saat tesis ditemukan (pembanding berpasangan)', ?, ?, ?, ?, ?)")
        .run(id, now, t.pada, harga, now, harga, now + jam * 3600e3, p.versiAturan);
      n++;
    }
  }
  return n;
}

/** Lengan U: token SEBANDING (umur & likuiditas sama) yang TIDAK punya baris tesis — tesis UNKNOWN. */
function kandidatKontrol(db: Database.Database, now: number, p: ParamTs): number {
  if (!adaTabel(db, "tokens")) return 0;
  const jam = horizonJam("meta-tema", p);
  const rows = aman(() => db.prepare(
    `SELECT id, chain, address, symbol, price_usd, liquidity_usd, mcap_usd, COALESCE(pair_created_at, first_seen_at) lahir
       FROM tokens
      WHERE COALESCE(pair_created_at, first_seen_at) > ? AND liquidity_usd >= ? AND price_usd > 0
        AND lower(address) NOT IN (SELECT lower(ca) FROM tesis_ledger)
        AND NOT EXISTS (SELECT 1 FROM ts_kandidat k WHERE k.chain = tokens.chain AND k.ca = tokens.address)
      ORDER BY id DESC LIMIT ?`,
  ).all(now - p.umurMaksHari * 86400e3, p.liqMinUsd, p.maksKontrolPerTick * 5) as Array<{ id: number; chain: string; address: string; symbol: string | null; price_usd: number; liquidity_usd: number; mcap_usd: number | null; lahir: number }>, []);
  let n = 0;
  for (const t of rows) {
    if (n >= p.maksKontrolPerTick) break;
    const info = aman(() => db.prepare(
      `INSERT OR IGNORE INTO ts_kandidat (pada, chain, ca, token_id, symbol, tesis_status, jenis, keputusan_pada, umur_jam,
         liq_usd, harga_awal, mcap_awal, horizon_jam, horizon_habis, versi_aturan, state, alasan, state_pada)
       VALUES (?, ?, ?, ?, ?, 'unknown', 'kontrol-tanpa-tesis', ?, ?, ?, ?, ?, ?, ?, ?, 'THESIS_WATCH', 'lengan U: tesis UNKNOWN (token sebanding tanpa narasi)', ?)`,
    ).run(now, t.chain, normCa(t.chain, t.address), t.id, t.symbol, now, (now - t.lahir) / 3600e3, t.liquidity_usd,
      t.price_usd, t.mcap_usd, jam, now + jam * 3600e3, p.versiAturan, now), undefined);
    if (info && info.changes > 0) n++;
  }
  return n;
}

// ═══════════════════════════ 10. Mesin state ═══════════════════════════

export interface RingkasTickTs { baru: number; kontrol: number; dievaluasi: number; zonaBaru: number; absorpsi: number; masuk: number; noFill: number; batal: number; takTersentuh: number; keluar: number; unknown: number; episode: number }

function rencanaTs(chain: string, modal: number, harga: number, zonaLo: number, horizonHabis: number, now: number, teks: string, p: ParamTs): TradePlan {
  return {
    capitalUsd: modal,
    rungs: [{ label: "UJI_TS", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    // SL NYATA = aturan invalidasi (dasar zona − 2,5 %, konfirmasi 2 bacaan oleh pemantau baku). slPct 99
    // sengaja mustahil supaya max(slStruktural, entry × (1 − slPct)) selalu memilih dasar zona.
    slPct: 99, slStrukturalPrice: zonaLo * (1 - p.invalidasiPct / 100),
    tps: [], trailingPct: null,
    expiresAtMs: now + 3600e3, hargaSaatRencana: harga,
    catatan: [
      `Varian TS (${p.versiAturan}, docs/riset/RANCANGAN-TS.md). ${teks} ` +
      `Exit kebijakan DASAR: TP +${p.tp1Pct} % jual ${Math.round(p.tp1Porsi * 100)} %, sisa trailing ${p.trailingPct} % dari puncak, ` +
      `invalidasi bila harga < dasar zona − ${p.invalidasiPct} % (${p.invalidasiBacaan} bacaan) atau tesis dibatalkan, horizon habis ${wib(horizonHabis)}. ` +
      `Kebijakan STRUKTURAL direplay pada entry yang sama. TANPA AVERAGING. EKSPERIMEN paper: TS tidak ada di pt.varianGerbang.`,
    ],
  };
}

/** Buka posisi paper untuk satu lengan ($8 + kembar $38 pada harga yang sama). null = no_fill. */
async function bukaLengan(db: Database.Database, k: BarisKandidat, lengan: Lengan, w: BarisWatch, harga: number, teks: string, now: number, p: ParamTs): Promise<{ posUtama: number | null; posKembar: number | null; hargaMasuk: number | null }> {
  const token = k.token_id !== null ? getTokenById(k.token_id) : null;
  if (!token) return { posUtama: null, posKembar: null, hargaMasuk: null };
  const zonaLo = w.zona_lo ?? harga * 0.9;
  let hargaKembar: number | undefined;
  const out: Array<number | null> = [];
  for (const modal of p.modalUsd) {
    const kode = kodeTs(lengan, modal);
    const pos = await bukaPosisiUji(token, rencanaTs(k.chain, modal, harga, zonaLo, k.horizon_habis, now, teks, p), kode, undefined, undefined, hargaKembar);
    if (!pos) { out.push(null); continue; }
    out.push(pos.id);
    const hargaMasuk = (pos.avg_entry_price ?? 0) > 0 ? pos.avg_entry_price! : (token.price_usd ?? harga);
    if (hargaKembar === undefined) hargaKembar = hargaMasuk;
    kvSetJson(`uji_posisi_${pos.id}`, { kode, timeStopMenit: Math.max(1, Math.round((k.horizon_habis - now) / 60e3)), minNaikPct: 1e9, trailingSetelahTp: 0, lantaiProfitPct: 0 });
    kvSetJson(`ts_masuk_${pos.id}`, {
      kandidatId: k.id, lengan, tokenId: k.token_id!, chain: k.chain, harga: hargaMasuk, ts: now,
      invalidasiHarga: zonaLo * (1 - p.invalidasiPct / 100), horizonHabis: k.horizon_habis, modal,
    } satisfies MasukPos);
  }
  return { posUtama: out[0] ?? null, posKembar: out[1] ?? null, hargaMasuk: hargaKembar ?? null };
}

function catatEntry(db: Database.Database, k: BarisKandidat, lengan: Lengan, o: {
  virtual: boolean; now: number; diterima: number | null; sentuh: number | null; status: string; alasan: string;
  hargaAcuan: number | null; masukPada: number | null; masukHarga: number | null; posUtama: number | null; posKembar: number | null;
  w: BarisWatch | undefined; decay: string | null; cakupan: string;
}, p: ParamTs): void {
  db.prepare(
    `INSERT OR IGNORE INTO ts_entry (kandidat_id, lengan, virtual, keputusan_pada, diterima_pada, sentuh_pada, status, alasan,
       harga_acuan, masuk_pada, masuk_harga, pos_utama, pos_kembar, invalidasi_harga, tp1_harga, tp2_harga, horizon_habis,
       sell_decay, cakupan, versi_aturan)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(k.id, lengan, o.virtual ? 1 : 0, o.now, o.diterima, o.sentuh, o.status, o.alasan, o.hargaAcuan, o.masukPada, o.masukHarga,
    o.posUtama, o.posKembar, o.w?.invalidasi_harga ?? null, o.w?.tp1_harga ?? null, o.w?.tp2_harga ?? null, k.horizon_habis,
    o.decay, o.cakupan, p.versiAturan);

  // ── SNAPSHOT BUKTI WALLET SAAT KEPUTUSAN (18 Sep 2026, Astra STATUS-20260918-2 §"Dua sambungan") ─────────
  //
  // PERNYATAAN EKSPLISIT, JANGAN DIHAPUS: **ENTRY TS TIDAK MEMAKAI BUKTI WALLET.** Lengan A/B/C/U memutuskan
  // dari tesis (`tesis_status`), zona support tersimpan, konfirmasi sentuh, SELL_DECAY/arus bin, TTL, slot dan
  // gerbang rekening $40 — tidak satu pun cabang di `cobaMasuk()`/`evaluasiKandidat()` membaca reputasi,
  // retensi, atau identitas wallet. Karena itu `buktiWalletAsOf()` di sini adalah STUDI OBSERVASI TERPISAH
  // (kovariat), BUKAN masukan keputusan.
  //
  // Kenapa tetap dipanggil DI SINI dan bukan dibiarkan pada job susulan `simpanBuktiWallet()`: job susulan
  // berjalan sampai 3 hari kemudian dan barisnya jujur berlabel `reconstruction = 1` — ia tidak membuktikan
  // bukti itu TERSEDIA sebelum keputusan. Dengan memotretnya pada saat keputusan, `studiKohortTs()` punya
  // lengan yang benar-benar prospektif (`reconstruction = 0`, `recorded_at ≈ event_at`). Kalau suatu hari
  // wallet BENAR-BENAR masuk ke keputusan TS, panggilan ini sudah berada di tempat yang tepat — tetapi saat
  // itu ia harus dipindahkan ke SEBELUM cabang keputusan dan dicatat sebagai versi aturan BARU.
  //
  // Gagal diam-diam bila migrasi 087 belum jalan; tidak boleh menggagalkan entry.
  if (k.token_id !== null) {
    try {
      snapshotBuktiSaatKeputusan(
        { kandidatId: k.id, tokenId: k.token_id, chain: k.chain, ca: k.ca, versiAturan: p.versiAturan, sourceAvailableAt: o.diterima },
        o.now, db, o.now,
      );
    } catch { /* studi observasi: kegagalannya tidak pernah mengubah keputusan */ }
  }
}

async function evaluasiKandidat(db: Database.Database, k: BarisKandidat, now: number, p: ParamTs, ring: RingkasTickTs): Promise<void> {
  if (k.token_id === null) { transisi(db, k, "BATAL", "token tidak dikenal (token_id kosong)", now, null, "tokens", "-", p); ring.batal++; return; }
  const s = bacaJalur(db, k.token_id, now - p.barJam * 3600e3, now);
  if (s.length < 16) {
    if (now >= k.horizon_habis) { transisi(db, k, "TAK_TERSENTUH", `horizon habis; jalur harga terlalu tipis (${s.length} titik)`, now, { nSnap: s.length }, "snapshot", "snapshot tipis", p); ring.takTersentuh++; }
    else { transisi(db, k, "UNKNOWN_DATA", `jalur harga terlalu tipis (${s.length} titik, butuh ≥ 16) — UNKNOWN, bukan absorpsi`, now, { nSnap: s.length }, "snapshot", "snapshot tipis", p); ring.unknown++; }
    return;
  }
  const harga = s[s.length - 1]!.p, liq = s[s.length - 1]!.liq ?? null;
  const deret: BacaanTs[] = s.map((r) => ({ ts: r.ts, harga: r.p }));
  const kep = k.tesis_status === "ada" ? kepercayaanKini(db, k.chain, k.ca) : null;
  let w = watchBerlaku(db, k.id);

  // (a) tesis dibatalkan sebelum entry
  if (k.tesis_status === "ada" && kep !== null && (URUT_KEP[kep] ?? 0) < p.kepercayaanMin) {
    transisi(db, k, "BATAL", `tesis dibatalkan sebelum entry: kepercayaan bukti turun ke "${kep}"`, now, { kepercayaan: kep }, "tesis_ledger", "-", p);
    ring.batal++;
    if (k.kartu > 0) kirimKartu(`🔴 BATAL TS · $${k.symbol ?? "?"} (${k.chain.toUpperCase()}) — eksperimen\nTesis dibatalkan sebelum entry: kepercayaan bukti turun ke "${kep}". Rencana DIBATALKAN, tidak ada averaging.\nCA: ${k.ca}`, now, p);
    return;
  }
  // (b) support pecah sebelum entry
  if (w && w.invalidasi_harga !== null && w.invalidasi_harga > 0) {
    const inv = cekInvalidasi(deret.filter((b) => b.ts >= w!.pada), w.invalidasi_harga, null, p);
    if (inv.batal) {
      transisi(db, k, "BATAL", `${inv.alasan} (sebelum entry)`, now, { invalidasi: w.invalidasi_harga, harga }, "snapshot", "-", p);
      ring.batal++;
      if (k.kartu > 0) kirimKartu(`🔴 BATAL TS · $${k.symbol ?? "?"} (${k.chain.toUpperCase()}) — eksperimen\n${inv.alasan}. Rencana DIBATALKAN, bukan averaging.\nCA: ${k.ca}`, now, p);
      return;
    }
  }
  // (c) horizon habis tanpa pernah tersentuh
  if (now >= k.horizon_habis && !db.prepare("SELECT 1 FROM ts_entry WHERE kandidat_id = ? AND status = 'masuk' AND virtual = 0").get(k.id)) {
    transisi(db, k, "TAK_TERSENTUH", `horizon ${k.horizon_jam} j habis tanpa entry`, now, { harga }, "snapshot", "-", p);
    ring.takTersentuh++;
    return;
  }

  // (d) zona (dua zona, keluarga bukti independen, uji yang SUDAH selesai, TP1/TP2)
  const vol = vol5m(s);
  const bar: BarHarga[] = s.map((r, i) => ({ ts: r.ts, harga: r.p, vol: vol[i] }));
  const tape = bacaTape(db, k.chain, k.ca, now - p.barJam * 3600e3, now);
  const sup = deteksiSupport(bar, tape, now, { invalidasiPct: p.invalidasiPct });
  const { utama: z, berikutnya: z2 } = pilihZona(sup, p);
  if (!z) {
    if (!w || w.zona_lo === null) {
      tulisWatch(db, k, null, null, sup, harga, liq, { nUji: 0, responsMedianPct: null, detail: "-" }, [], { tp1: null, tp2: null },
        `belum sekarang: tidak ada zona SAH (≥ ${p.minKeluarga} keluarga bukti independen, skor ≥ ${p.supportMinSkor}); ${sup.zona.length} zona terdeteksi, struktur ${sup.struktur}`, p);
    }
    transisi(db, k, "THESIS_WATCH", `tidak ada zona sah (${sup.zona.length} zona, struktur ${sup.struktur})`, now, { nZona: sup.zona.length, struktur: sup.struktur }, "snapshot+tape", "-", p);
    return;
  }
  const uji = ringkasUji(z);
  const keluarga = keluargaSah(z);
  const tp = targetResistensi(bar, tape, now, harga, p);
  const zonaBerubah = !w || w.zona_tengah === null || Math.abs(z.tengah / w.zona_tengah - 1) > 0.01;
  if (zonaBerubah) {
    const jarak = ((harga / z.tengah) - 1) * 100;
    tulisWatch(db, k, z, z2, sup, harga, liq, uji, keluarga, tp,
      `${jarak > 1 ? `belum sekarang: harga masih ${jarak.toFixed(1)} % di atas zona` : "sekarang: harga sudah di/di sekitar zona"}; keluarga bukti ${keluarga.join("+")}`, p);
    w = watchBerlaku(db, k.id);
    ring.zonaBaru++;
  }
  if (k.state === "THESIS_WATCH") transisi(db, k, "SUPPORT_WATCH", `zona ${z.lo.toPrecision(4)}–${z.hi.toPrecision(4)} disimpan sebelum diuji (${keluarga.join("+")})`, now, { zona: { lo: z.lo, hi: z.hi, skor: z.skor }, keluarga, uji: uji.nUji }, "snapshot+tape", "-", p);

  // kartu watchlist sekali per kandidat bertesis
  if (k.tesis_status === "ada" && k.kartu === 0 && w) await kartuWatchlist(db, k, w, z, z2, sup, uji, keluarga, harga, liq, now, p);

  // (e) arus bin — 15 mnt UTC TERTUTUP = keputusan; cakupan wajib lulus sebelum label
  const arus15 = arusToken(db, k.chain, k.ca, now, "m15");
  const cakupan = ledgerCakupan(arus15.bin);
  const hargaBin = hargaPerBin(s, arus15.bin);
  const cakupanTeks = `${arus15.sumber ?? "tanpa umpan"}${arus15.keandalan ? ` (${arus15.keandalan})` : ""}: ${cakupan.detail}`;

  const arusSiap = arus15.ada && cakupan.lulus;
  const abs = arusSiap ? absorpsiKandidat(arus15.bin, hargaBin, p) : null;

  // (f) LENGAN A — support + tesis dasar (tidak bergantung flow)
  const sejak = w?.pada ?? k.pada;
  const st = konfirmasiSentuh(deret.filter((b) => b.ts >= Math.min(sejak, now - p.barJam * 3600e3)), z, p.konfirmasiBacaan);
  if (st.sentuh && st.ts !== null) {
    db.prepare("UPDATE ts_kandidat SET sentuh_pada = COALESCE(sentuh_pada, ?), arus_catatan = ? WHERE id = ?").run(st.ts, cakupanTeks, k.id);
    await cobaMasuk(db, k, "A", w, z, harga, st.ts, now, `zona tersentuh + konfirmasi ${p.konfirmasiBacaan} bacaan tanpa low baru`, null, cakupanTeks, p, ring);
  }

  // (g) ABSORPTION_CANDIDATE + LENGAN B (BASE_DIP)
  let decayStatus: string | null = null;
  if (st.sentuh || (harga >= z.lo && harga <= z.hi)) {
    if (!arus15.ada) {
      transisi(db, k, "UNKNOWN_DATA", `harga di zona tetapi tidak ada umpan arus (${arus15.catatan}) — UNKNOWN, tidak boleh dibaca sebagai absorpsi`, now, { harga }, arus15.sumber ?? "tanpa umpan", cakupanTeks, p);
      ring.unknown++;
    } else if (!cakupan.lulus) {
      transisi(db, k, "UNKNOWN_DATA", `ledger cakupan TIDAK lulus (${cakupan.detail}) — label absorpsi ditahan`, now, { cakupan }, arus15.sumber ?? "?", cakupanTeks, p);
      ring.unknown++;
    } else if (abs) {
      decayStatus = abs.decay.status;
      const unik = unikGabung(arus15.bin.slice(-p.decayBinTerbaru));
      const beliTerbaru = jumlahUsd(arus15.bin.slice(-p.decayBinTerbaru), "beli");
      if (abs.status === "YA") {
        transisi(db, k, "ABSORPTION_CANDIDATE", abs.detail, now, { decay: abs.decay, respons: abs.responsDetail, netUsd: netUsd(arus15.bin), pembeliUnik: unik.pembeli.length }, arus15.sumber ?? "?", cakupanTeks, p);
        ring.absorpsi++;
        // BASE_DIP: butuh bukti pembelian swap teratribusi (bukan sekadar decay)
        if (beliTerbaru !== null && beliTerbaru > 0 && (unik.pembeli.length >= 2 || arus15.sumber === "arc_swap")) {
          const catatan = arus15.sumber === "arc_swap" ? "(arc_swap tanpa kolom wallet → pembeli unik UNKNOWN, dinyatakan sebagai batas)" : `${unik.pembeli.length} pembeli unik teratribusi`;
          await cobaMasuk(db, k, "B", w, z, harga, now, now, `BASE_DIP: ${abs.detail}; beli $${Math.round(beliTerbaru)} ${catatan}; masuk pada QUOTE BERIKUTNYA`, abs.decay.status, cakupanTeks, p, ring);
        }
      } else if (abs.status === "UNKNOWN") {
        transisi(db, k, "UNKNOWN_DATA", abs.detail, now, { decay: abs.decay }, arus15.sumber ?? "?", cakupanTeks, p);
        ring.unknown++;
      }
    }
  }

  // (h) LENGAN C — RECLAIM
  if (arusSiap) {
    const rc = cekReclaim(arus15.bin, hargaBin, z, p);
    if (rc.status === "YA" && rc.ts !== null) {
      await cobaMasuk(db, k, "C", w, z, harga, rc.ts, now, `RECLAIM: ${rc.detail}`, decayStatus, cakupanTeks, p, ring);
    }
  }

  // (i) STATE SESUDAH ENTRY — dipakai kebijakan exit STRUKTURAL (DISTRIBUTION = keluar). Ditulis terakhir
  //     supaya tidak ditimpa transisi tahap pra-entry di atas.
  const terbukaRow = db.prepare("SELECT masuk_harga FROM ts_entry WHERE kandidat_id = ? AND virtual = 0 AND status = 'masuk' AND masuk_harga > 0 ORDER BY masuk_pada LIMIT 1").get(k.id) as { masuk_harga: number } | undefined;
  if (terbukaRow) {
    const absPost: HasilAbsorpsi = abs ?? { status: "UNKNOWN", decay: { status: "UNKNOWN", medianBaseline: null, terbaru: [], nSwapBaseline: 0, detail: cakupanTeks }, responsDetail: "-", detail: `flow UNKNOWN (${cakupanTeks})` };
    const netTerbaru = arusSiap ? netUsd(arus15.bin.slice(-p.decayBinTerbaru)) : null;
    const lowBaru = membuatLowBaru(deret, now);
    const st2 = stateSesudahEntry(absPost, netTerbaru, terbukaRow.masuk_harga, harga, lowBaru);
    transisi(db, k, st2.state, st2.alasan, now, { harga, netTerbaru, lowBaru }, arus15.sumber ?? "snapshot", cakupanTeks, p);
  }
}

/** Low baru = low 30 menit terakhir lebih rendah daripada low 30 menit sebelumnya (bukan satu tik). */
export function membuatLowBaru(deret: BacaanTs[], now: number, jendelaMs = 30 * 60e3): boolean {
  const akhir = deret.filter((b) => b.ts > now - jendelaMs).map((b) => b.harga);
  const awal = deret.filter((b) => b.ts > now - 2 * jendelaMs && b.ts <= now - jendelaMs).map((b) => b.harga);
  if (!akhir.length || !awal.length) return false;
  return Math.min(...akhir) < Math.min(...awal);
}

/** Satu percobaan masuk untuk satu lengan: TTL → posisi paper (atau virtual untuk lengan U). */
async function cobaMasuk(db: Database.Database, k: BarisKandidat, lengan: Lengan, w: BarisWatch | undefined, z: ZonaSupport, harga: number, pemicuTs: number, now: number, teks: string, decay: string | null, cakupan: string, p: ParamTs, ring: RingkasTickTs): Promise<void> {
  if (entryLengan(db, k.id, lengan)) return;                       // satu entry per lengan per kandidat
  const lenganNyata: Lengan = k.tesis_status === "ada" ? lengan : "U";
  // Ledger percobaan rekening $40: satu baris per peluang × lengan × EXIT yang diharapkan (dasar & struktural).
  const permintaanTs = (exit: Kebijakan): PermintaanEntry => ({
    varian: KODE_TS, lengan: lenganNyata, exit, sumber: SUMBER_TS, chain: k.chain, ca: k.ca, symbol: k.symbol,
    aturanUsd: p.modalUsd[0] ?? 8, pada: now, peluangRef: `ts_kandidat:${k.id}`,
    quote: { harga, pada: pemicuTs, latensiMs: now - pemicuTs },
  });
  const catatDua = (status: StatusPercobaan, alasan: string): void => {
    for (const exit of ["dasar", "struktural"] as Kebijakan[]) catatPercobaan(permintaanTs(exit), status, alasan);
  };
  if (now - pemicuTs > p.ttlDetik * 1000) {
    catatEntry(db, k, lenganNyata, { virtual: true, now, diterima: now, sentuh: pemicuTs, status: "no_fill", alasan: `TTL masuk ${p.ttlDetik} dtk lewat (pemicu ${Math.round((now - pemicuTs) / 1000)} dtk lalu)`, hargaAcuan: harga, masukPada: null, masukHarga: null, posUtama: null, posKembar: null, w, decay, cakupan }, p);
    catatDua("expired", `TTL masuk ${p.ttlDetik} dtk lewat`);
    ring.noFill++;
    return;
  }
  // Lengan U (tesis UNKNOWN) = VIRTUAL: dipisah, tidak pernah dicampur ke A/B/C, tidak membuka posisi paper.
  if (k.tesis_status !== "ada") {
    catatEntry(db, k, "U", { virtual: true, now, diterima: now, sentuh: pemicuTs, status: "masuk", alasan: `lengan U (tesis UNKNOWN): ${teks}`, hargaAcuan: harga, masukPada: pemicuTs, masukHarga: harga, posUtama: null, posKembar: null, w, decay, cakupan }, p);
    transisi(db, k, "ENTRY", `lengan U (kontrol tesis UNKNOWN) masuk virtual`, now, { harga, zona: { lo: z.lo, hi: z.hi } }, "snapshot", cakupan, p);
    catatDua("skipped", "lengan U virtual (kontrol tesis UNKNOWN) — tidak memakai kas rekening");
    ring.masuk++;
    return;
  }
  const terbuka = posisiTs().length;
  if (terbuka >= p.maksPosisiTerbuka) {
    catatEntry(db, k, lengan, { virtual: true, now, diterima: now, sentuh: pemicuTs, status: "no_fill", alasan: `slot paper penuh (${terbuka}/${p.maksPosisiTerbuka} posisi TS terbuka)`, hargaAcuan: harga, masukPada: null, masukHarga: null, posUtama: null, posKembar: null, w, decay, cakupan }, p);
    catatDua("slot_penuh", `slot paper varian penuh (${terbuka}/${p.maksPosisiTerbuka})`);
    ring.noFill++;
    return;
  }
  if (!w) return;
  // GERBANG REKENING $40 (kebijakan TS:<lengan>:dasar). Kebijakan exit STRUKTURAL memakai ENTRY yang sama dan
  // masih direplay offline (`replayDuaCabang`), jadi ia dicatat sebagai percobaan — bukan arus kas kedua.
  const izin = mintaEntry(permintaanTs("dasar"));
  catatPercobaan(permintaanTs("struktural"), izin.boleh ? "skipped" : izin.status,
    izin.boleh ? "entry & ukuran sama dengan TS:<lengan>:dasar; exit struktural direplay offline (belum punya posisi paper sendiri)" : izin.alasan);
  if (!izin.boleh) {
    catatEntry(db, k, lengan, { virtual: true, now, diterima: now, sentuh: pemicuTs, status: "no_fill", alasan: `rekening $40 menolak: ${izin.status} — ${izin.alasan}`, hargaAcuan: harga, masukPada: null, masukHarga: null, posUtama: null, posKembar: null, w, decay, cakupan }, p);
    ring.noFill++;
    return;
  }
  const hasil = await bukaLengan(db, k, lengan, w, harga, teks, now, p);
  if (hasil.posUtama === null && hasil.posKembar === null) {
    catatEntry(db, k, lengan, { virtual: false, now, diterima: now, sentuh: pemicuTs, status: "no_fill", alasan: "bukaPosisiUji menolak (harga tidak segar / penjaga harga / pajak / gagal quote)", hargaAcuan: harga, masukPada: null, masukHarga: null, posUtama: null, posKembar: null, w, decay, cakupan }, p);
    batalkanEntry(izin.id, "no_quote", "bukaPosisiUji menolak (harga tidak segar / penjaga harga / pajak / gagal quote)", now);
    ring.noFill++;
    return;
  }
  if (hasil.posUtama !== null) {
    const tokTs = k.token_id !== null ? getTokenById(k.token_id) : null;
    const posUtama = getPosition(hasil.posUtama);
    daftarkanPosisi(izin.id, hasil.posUtama, {
      hargaFill: posUtama?.avg_entry_price ?? hasil.hargaMasuk ?? harga,
      investedUsd: posUtama?.invested_usd || (p.modalUsd[0] ?? 8),
      chain: k.chain, liqUsd: tokTs?.liquidity_usd ?? null, pairAddress: tokTs?.pair_address ?? null, tokenId: k.token_id,
    }, now);
  } else {
    batalkanEntry(izin.id, "skipped", "hanya posisi kembar yang terbuka; kolom modal utama tidak terisi", now);
  }
  catatEntry(db, k, lengan, { virtual: false, now, diterima: now, sentuh: pemicuTs, status: "masuk", alasan: teks, hargaAcuan: harga, masukPada: now, masukHarga: hasil.hargaMasuk, posUtama: hasil.posUtama, posKembar: hasil.posKembar, w, decay, cakupan }, p);
  transisi(db, k, "ENTRY", `lengan ${lengan} masuk: ${teks}`, now, { harga: hasil.hargaMasuk, zona: { lo: z.lo, hi: z.hi }, decay }, "snapshot+arus", cakupan, p);
  ring.masuk++;
  kirimKartu([
    `🟢 ${lengan === "C" ? "RECLAIM_ENTRY" : lengan === "B" ? "BASE_DIP_ENTRY" : "SUPPORT TERSENTUH"} · $${k.symbol ?? "?"} (${k.chain.toUpperCase()}) — eksperimen paper, BUKAN perintah beli`,
    `Lengan ${lengan} · masuk ${(hasil.hargaMasuk ?? harga).toPrecision(4)} di zona ${z.lo.toPrecision(4)}–${z.hi.toPrecision(4)} (skor ${z.skor})`,
    `Tesis masih berlaku saat harga sampai: ${k.jenis} · bukti ${k.kepercayaan} · ${k.n_sumber} sumber independen`,
    teks,
    `Arus: ${cakupan}`,
    `Invalidasi < ${z.invalidasi.toPrecision(4)} · TP1 ${w.tp1_harga ? w.tp1_harga.toPrecision(4) : "?"} (supply terdekat) · TP2 ${w.tp2_harga ? w.tp2_harga.toPrecision(4) : "?"} (prior high) · horizon ${wib(k.horizon_habis)}`,
    `Ukuran paper $${p.modalUsd[0] ?? 8}${hasil.posKembar ? ` (+ kembar $${p.modalUsd[1]})` : ""} · biaya model fee+slip per chain · aturan ${p.versiAturan}`,
    `CA: ${k.ca}`,
    `https://gmgn.ai/${gmgnPath(k.chain)}/token/${REF_GMGN}_${k.ca}`,
  ].join("\n"), now, p);
}

async function kartuWatchlist(db: Database.Database, k: BarisKandidat, w: BarisWatch, z: ZonaSupport, z2: ZonaSupport | null, sup: HasilSupport, uji: RingkasUji, keluarga: string[], harga: number, liq: number | null, now: number, p: ParamTs): Promise<void> {
  const t = aman(() => db.prepare("SELECT tesis FROM tesis_ledger WHERE id = ?").get(k.tesis_id) as { tesis: string } | undefined, undefined);
  // LABEL kartu Rick/TokenScan (belajar/scanGrup.ts) — menyerah cepat bila kuota grup sedang penuh, supaya
  // kartu watchlist TIDAK PERNAH tertahan karenanya. Diukur, bukan gerbang: tidak ada kandidat yang ditolak.
  const { barisScanUntukKartu } = await import("./scanGrup.js");
  const barisScan = await barisScanUntukKartu(k.ca, k.chain);
  const jarak = ((harga / z.tengah) - 1) * 100;
  const kartu = [
    `📜 WATCHLIST TS · $${k.symbol ?? "?"} (${k.chain.toUpperCase()}) — eksperimen, BUKAN perintah beli`,
    t?.tesis ?? "(tesis tidak terbaca)",
    `Bukti lawan / batas: kepercayaan ${k.kepercayaan ?? "?"} dari ${k.n_sumber ?? 0} sumber; tesis menilai MUTU BUKTI, bukan peluang untung.`,
    ``,
    `Harga ${harga.toPrecision(4)} · ${jarak >= 0 ? `${jarak.toFixed(1)} % DI ATAS` : `${Math.abs(jarak).toFixed(1)} % DI BAWAH`} zona`,
    `ZONA BAWAH TERDEKAT ${z.lo.toPrecision(4)}–${z.hi.toPrecision(4)} (skor ${z.skor}, keluarga bukti ${keluarga.join("+")}) · ${uji.detail}`,
    `Mutu data: ${sup.kualitasData.nBar} bar / ${Math.round(sup.kualitasData.rentangMenit)} mnt · volume ${sup.kualitasData.adaVolume ? "ada" : "TIDAK ADA (bukti VWAP = proksi berlabel)"} · tape ${sup.kualitasData.adaTape ? `${sup.kualitasData.nTape} baris` : "TIDAK ADA"}${sup.kualitasData.komponenTakTersedia.length ? ` · komponen tak tersedia: ${sup.kualitasData.komponenTakTersedia.join(", ")}` : ""}`,
    z2 ? `ZONA BERIKUTNYA ${z2.lo.toPrecision(4)}–${z2.hi.toPrecision(4)} (skor ${z2.skor})` : `Zona berikutnya: tidak ada zona sah lain di bawah`,
    `Kedalaman: likuiditas pool $${liq ? Math.round(liq).toLocaleString("en-US") : "?"} — PROXY TVL, bukan executable depth`,
    // LABEL kualitas volume (VOLUME-1) — diukur, BUKAN gerbang: tidak ada kandidat yang ditolak karenanya.
    aman(() => barisVolumeToken(db, k.chain, k.ca, now), null) ?? `Volume: ❔ tape swap tidak tersedia untuk ${k.chain}`,
    ...(barisScan ? [barisScan] : []),
    `Dua skenario entry: (B) BASE_DIP = absorpsi/SELL_DECAY di zona, cepat tapi belum terkonfirmasi · (C) RECLAIM = tutup 15 mnt di atas ${z.hi.toPrecision(4)} + retest bertahan, lebih lambat tapi terkonfirmasi. Keduanya dinilai TERPISAH.`,
    `Invalidasi: harga < ${z.invalidasi.toPrecision(4)} pada ${p.invalidasiBacaan} bacaan, ATAU tesis dibatalkan`,
    `TP1 ${w.tp1_harga ? w.tp1_harga.toPrecision(4) : "belum ada supply terdekat terukur"} · TP2 ${w.tp2_harga ? w.tp2_harga.toPrecision(4) : "?"} · horizon ${k.horizon_jam} j → ${wib(k.horizon_habis)}`,
    `Biaya model: fee+slippage per chain + biaya tetap per tx (ditagih pada tiap partial sell)`,
    `Bukti terbit ${k.bukti_publikasi ? wib(k.bukti_publikasi) : "?"} · diterima sistem ${k.bukti_diterima ? wib(k.bukti_diterima) : "?"} · diputuskan ${wib(now)}`,
    `CA: ${k.ca}`,
    `https://gmgn.ai/${gmgnPath(k.chain)}/token/${REF_GMGN}_${k.ca}`,
    ``,
    `Ketidakpastian: label state menjelaskan apa yang TERUKUR, bukan janji token akan runner. UNKNOWN_DATA tidak pernah dibaca sebagai absorpsi.`,
  ].join("\n");
  if (kirimKartu(kartu, now, p)) db.prepare("UPDATE ts_kandidat SET kartu = kartu + 1 WHERE id = ?").run(k.id);
}

// ═══════════════════════════ 11. Exit posisi (kebijakan dasar) + state sesudah entry ═══════════════════════════

interface MasukPos { kandidatId: number; lengan: Lengan; tokenId: number; chain: string; harga: number; ts: number; invalidasiHarga: number; horizonHabis: number; modal: number }

function jualTs(pos: PositionRow, harga: number, porsi: number, alasan: string): boolean {
  const kini = getPosition(pos.id);
  if (!kini || kini.status !== "OPEN" || kini.tokens_qty <= 0 || !(harga > 0)) return false;
  executeSell(kini, null, harga, porsi, alasan);
  const sesudah = getPosition(pos.id)!;
  if (porsi >= 1 || sesudah.tokens_qty * harga < 0.5) {
    cancelPendingForPosition(pos.id);
    finishPosition(pos.id, "CLOSED", alasan);
    return true;
  }
  return false;
}

export function pantauExitTs(db: Database.Database, now: number, p: ParamTs): { tp1: number; keluar: number } {
  const ring = { tp1: 0, keluar: 0 };
  for (const pos of posisiTs()) {
    const m = kvGetJson<MasukPos | null>(`ts_masuk_${pos.id}`, null);
    if (!m || !(m.harga > 0)) continue;
    const s = bacaJalur(db, m.tokenId, m.ts, now);
    const deret: BacaanTs[] = s.map((r) => ({ ts: r.ts, harga: r.p }));
    if (!deret.length) continue;
    const tp1Selesai = kvGet(`ts_tp1_${pos.id}`) !== null;
    const k = putusanKeluarTs({ harga: m.harga, ts: m.ts, invalidasiHarga: m.invalidasiHarga, horizonHabis: m.horizonHabis, tp1Selesai }, deret, now, p);
    if (k.aksi === "tp1") {
      const harga = fillTpPaper(k.level, k.puncak, k.hargaKini);
      if (harga === null) continue;
      jualTs(pos, harga, p.tp1Porsi, `TS TP+${p.tp1Pct}%`);
      kvSet(`ts_tp1_${pos.id}`, String(now));
      ring.tp1++;
      continue;
    }
    if (k.aksi === null) {
      if (tp1Selesai && k.trailLevel > 0) {                     // RATCHET: SL hanya naik, tidak pernah melebar
        const kini = getPosition(pos.id);
        if (kini && (kini.sl_price === null || k.trailLevel > kini.sl_price)) updatePositionSl(pos.id, k.trailLevel);
      }
      continue;
    }
    if (jualTs(pos, k.hargaKini, 1, `TS keluar — ${k.detail}`)) {
      ring.keluar++;
      logger.info(`TS #${pos.id} (lengan ${m.lengan}): keluar — ${k.detail}`);
    }
  }
  return ring;
}

/** State SESUDAH entry dari flow + harga: ABSORPTION / REACCUMULATION / EXPANSION / DISTRIBUTION / UNKNOWN. */
export function stateSesudahEntry(abs: HasilAbsorpsi, netTerbaru: number | null, hargaMasuk: number, hargaKini: number, membuatLowBaru: boolean): { state: StateTs; alasan: string } {
  if (abs.status === "UNKNOWN" && netTerbaru === null) return { state: "UNKNOWN_DATA", alasan: `flow tidak lengkap — ${abs.detail}` };
  const naikPct = hargaMasuk > 0 ? ((hargaKini / hargaMasuk) - 1) * 100 : 0;
  if (naikPct >= 20 && (netTerbaru ?? 0) > 0) return { state: "EXPANSION", alasan: `harga +${naikPct.toFixed(1)} % dengan net beli positif` };
  if (membuatLowBaru && (netTerbaru ?? 0) < 0) return { state: "DISTRIBUTION", alasan: `low baru dengan net jual — ${abs.responsDetail}` };
  if (abs.status === "YA") return { state: "ABSORPTION", alasan: abs.detail };
  if (!membuatLowBaru && (netTerbaru ?? 0) >= 0) return { state: "REACCUMULATION", alasan: "tidak membuat low baru, net tidak negatif" };
  return { state: "UNKNOWN_DATA", alasan: `belum bisa dibedakan absorpsi/distribusi — ${abs.detail}` };
}

function sinkronTutup(db: Database.Database, now: number, p: ParamTs): number {
  const rows = db.prepare("SELECT * FROM ts_entry WHERE virtual = 0 AND status = 'masuk' AND pos_utama IS NOT NULL").all() as BarisEntry[];
  let n = 0;
  for (const e of rows) {
    const pos = e.pos_utama !== null ? getPosition(e.pos_utama) : null;
    if (!pos || pos.status === "OPEN") continue;
    const alasan = pos.close_reason ?? "posisi tutup";
    db.prepare("UPDATE ts_entry SET status = 'keluar', keluar_pada = ?, keluar_alasan = ? WHERE id = ?").run(pos.closed_at ?? now, alasan, e.id);
    const k = db.prepare("SELECT * FROM ts_kandidat WHERE id = ?").get(e.kandidat_id) as BarisKandidat | undefined;
    if (k) {
      const masihTerbuka = db.prepare("SELECT 1 FROM ts_entry WHERE kandidat_id = ? AND virtual = 0 AND status = 'masuk'").get(k.id);
      if (!masihTerbuka) transisi(db, k, "STRUCTURAL_EXIT", `lengan ${e.lengan} keluar: ${alasan}`, now, { alasan }, "posisi", e.cakupan ?? "-", p);
      kirimKartu([
        `🔴 KELUAR TS · $${k.symbol ?? "?"} (${k.chain.toUpperCase()}) — eksperimen paper · lengan ${e.lengan}`,
        `Alasan: ${alasan}`,
        `Masuk ${(e.masuk_harga ?? 0).toPrecision(4)} · tesis ${k.jenis ?? "?"} (bukti ${k.kepercayaan ?? "?"}) · horizon ${k.horizon_jam} j`,
        `CA: ${k.ca}`,
      ].join("\n"), now, p);
    }
    n++;
  }
  return n;
}

// ═══════════════════════════ 12. Label diagnostik runner (episode) ═══════════════════════════

/**
 * Episode = satu token per ember 6 jam. Label `runner` bila harga TERVERIFIKASI (snapshot kita sendiri)
 * mencapai ≥ `episodeKali` × harga acuan keputusan dalam jendela. Jendela belum lengkap = `pending`
 * (censored), BUKAN negatif. Token mati / gagal keluar TIDAK dihapus. Label ini BUKAN profit terealisasi.
 */
export function labelEpisodeTick(db: Database.Database, now: number, p: ParamTs): number {
  if (!adaTabel(db, "ts_episode")) return 0;
  const jendela = p.episodeJam * 3600e3;
  const kand = db.prepare("SELECT * FROM ts_kandidat WHERE pada >= ? ORDER BY pada DESC LIMIT 400").all(now - 14 * 86400e3) as BarisKandidat[];
  let n = 0;
  for (const k of kand) {
    if (k.token_id === null || !(k.harga_awal && k.harga_awal > 0)) continue;
    const ember = Math.floor(k.pada / jendela) * jendela;
    const e = db.prepare("SELECT * FROM ts_episode WHERE chain = ? AND ca = ? AND ember = ?").get(k.chain, k.ca, ember) as { id: number; label: string; harga_acuan: number; mulai: number } | undefined;
    const sinyal = db.prepare("SELECT lengan, masuk_pada FROM ts_entry WHERE kandidat_id = ? AND status IN ('masuk','keluar') AND masuk_pada IS NOT NULL ORDER BY masuk_pada LIMIT 1").get(k.id) as { lengan: string; masuk_pada: number } | undefined;
    if (!e) {
      db.prepare("INSERT OR IGNORE INTO ts_episode (chain, ca, token_id, ember, mulai, harga_acuan, kandidat_id, lengan, sinyal_pada, label, cakupan, dinilai_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)")
        .run(k.chain, k.ca, k.token_id, ember, k.pada, k.harga_awal, k.id, sinyal?.lengan ?? null, sinyal?.masuk_pada ?? null, k.arus_cakupan ?? null, now);
      n++;
      continue;
    }
    if (e.label !== "pending") continue;
    const puncakRow = aman(() => db.prepare("SELECT MAX(price_usd) m, MIN(CASE WHEN price_usd >= ? THEN ts END) t FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ?")
      .get(e.harga_acuan * p.episodeKali, k.token_id, e.mulai, e.mulai + jendela) as { m: number | null; t: number | null } | undefined, undefined);
    const puncak = puncakRow?.m ?? null;
    const crossing = puncakRow?.t ?? null;
    const lengkap = now >= e.mulai + jendela;
    const label = crossing !== null ? "runner" : lengkap ? "bukan" : "pending";
    const lead = crossing !== null && sinyal?.masuk_pada ? (crossing - sinyal.masuk_pada) / 60e3 : null;
    db.prepare("UPDATE ts_episode SET label = ?, puncak = ?, crossing_pada = ?, lead_menit = ?, lengan = COALESCE(lengan, ?), sinyal_pada = COALESCE(sinyal_pada, ?), dinilai_pada = ? WHERE id = ?")
      .run(label, puncak, crossing, lead, sinyal?.lengan ?? null, sinyal?.masuk_pada ?? null, now, e.id);
    if (label !== "pending") n++;
  }
  return n;
}

// ═══════════════════════════ 13. Job ═══════════════════════════

let sibuk = false;

export async function tsTick(): Promise<RingkasTickTs | null> {
  const cfg = getConfig().ts;
  if (!cfg.aktif || sibuk) return null;
  sibuk = true;
  const ring: RingkasTickTs = { baru: 0, kontrol: 0, dievaluasi: 0, zonaBaru: 0, absorpsi: 0, masuk: 0, noFill: 0, batal: 0, takTersentuh: 0, keluar: 0, unknown: 0, episode: 0 };
  try {
    const db = getDb();
    if (!adaTabel(db, "ts_kandidat")) return ring;
    const p = paramTs();
    const now = Date.now();
    // Jam nol statistik per sumber (Astra §1): lookback fitur terpanjang TS = jendela bar support/arus.
    daftarSumber(SUMBER_TS, p.barJam * 3600e3, `ts: bar support & arus ${p.barJam} j`, now);
    denyutSumber(SUMBER_TS, now);

    const e = pantauExitTs(db, now, p);
    ring.keluar = e.keluar + sinkronTutup(db, now, p);

    const nAktif = (db.prepare("SELECT COUNT(*) n FROM ts_kandidat WHERE tesis_status = 'ada' AND state IN ('THESIS_WATCH','SUPPORT_WATCH','ABSORPTION_CANDIDATE','UNKNOWN_DATA')").get() as { n: number }).n;
    if (nAktif < p.maksAktif) ring.baru = kandidatBaru(db, now, p);
    if (cfg.lenganKontrol) ring.kontrol = kandidatKontrol(db, now, p);

    const antre = db.prepare(
      `SELECT * FROM ts_kandidat WHERE state IN ('THESIS_WATCH','SUPPORT_WATCH','ABSORPTION_CANDIDATE','UNKNOWN_DATA','ENTRY')
         AND state_pada <= ? ORDER BY state_pada LIMIT ?`,
    ).all(now - p.evalMenit * 60e3, p.maksEvalPerTick) as BarisKandidat[];
    for (const k of antre) {
      try { await evaluasiKandidat(db, k, now, p, ring); ring.dievaluasi++; }
      catch (err) { logger.warn({ err: String(err) }, `TS: evaluasi kandidat #${k.id} ($${k.symbol ?? k.ca}) gagal`); }
    }
    ring.episode = labelEpisodeTick(db, now, p);
    if (ring.baru || ring.masuk || ring.batal || ring.keluar) {
      logger.info(`TS: ${ring.baru} kandidat baru, ${ring.dievaluasi} dievaluasi, ${ring.absorpsi} absorpsi, ${ring.masuk} masuk, ${ring.noFill} no-fill, ${ring.batal} batal, ${ring.unknown} UNKNOWN, ${ring.keluar} keluar`);
    }
    return ring;
  } catch (err) {
    logger.warn({ err: String(err) }, "tsTick gagal");
    return ring;
  } finally {
    sibuk = false;
  }
}

// ═══════════════════════════ 14. Rapor: lengan × kebijakan exit ═══════════════════════════

export interface HasilLengan {
  nama: string; lengan: Lengan; kebijakan: Kebijakan; n: number; tokenUnik: number; nTerbuka: number;
  dua: DuaCabangPortofolio | null; tanpaOutlier: number | null; keterangan: string;
}

function kakiJualPosisi(db: Database.Database, posId: number): { masukTs: number; masukHarga: number; jual: KakiJual[]; terbuka: boolean; hargaKini: number; tutup: number } | null {
  const pos = getPosition(posId);
  if (!pos) return null;
  const trades = aman(() => db.prepare("SELECT ts, side, price, qty FROM trades WHERE position_id = ? ORDER BY ts, id").all(posId) as Array<{ ts: number; side: string; price: number; qty: number }>, []);
  const beli = trades.filter((t) => t.side === "BUY");
  const qtyBeli = beli.reduce((a, b) => a + b.qty, 0);
  const masukHarga = (pos.avg_entry_price ?? 0) > 0 ? pos.avg_entry_price! : (beli[0]?.price ?? 0);
  if (!(qtyBeli > 0) || !(masukHarga > 0)) return null;
  return {
    masukTs: beli[0]?.ts ?? pos.opened_at, masukHarga,
    jual: trades.filter((t) => t.side === "SELL").map((t) => ({ ts: t.ts, harga: t.price, porsi: t.qty / qtyBeli })),
    terbuka: pos.status === "OPEN", hargaKini: getTokenById(pos.token_id)?.price_usd ?? masukHarga, tutup: pos.closed_at ?? Date.now(),
  };
}

/** Kapan DISTRIBUTION pertama kali teramati sesudah entry (untuk kebijakan struktural). */
function distribusiPada(db: Database.Database, kandidatId: number, sesudah: number): number | null {
  const r = aman(() => db.prepare("SELECT MIN(pada) t FROM ts_transisi WHERE kandidat_id = ? AND ke = 'DISTRIBUTION' AND pada >= ?").get(kandidatId, sesudah) as { t: number | null } | undefined, undefined);
  return r?.t ?? null;
}

export function sinyalLengan(db: Database.Database, lengan: Lengan, kebijakan: Kebijakan, p: ParamTs, now = Date.now()): { sinyal: SinyalPortofolio[]; tokenUnik: number; nTerbuka: number } {
  const sinyal: SinyalPortofolio[] = [];
  const unik = new Set<string>();
  let nTerbuka = 0;
  const rows = db.prepare(
    `SELECT e.*, k.chain, k.ca, k.symbol, k.token_id, k.horizon_habis hh FROM ts_entry e JOIN ts_kandidat k ON k.id = e.kandidat_id
      WHERE e.lengan = ? AND e.status IN ('masuk','keluar') AND e.masuk_pada IS NOT NULL AND e.masuk_harga > 0 ORDER BY e.masuk_pada`,
  ).all(lengan) as Array<BarisEntry & { chain: string; ca: string; symbol: string | null; token_id: number | null; hh: number }>;
  for (const e of rows) {
    if (e.token_id === null) continue;
    unik.add(`${e.chain}|${e.ca}`);
    const nyata = e.virtual === 0 && e.pos_utama !== null && kebijakan === "dasar";
    if (nyata) {
      const kaki = kakiJualPosisi(db, e.pos_utama!);
      if (!kaki) continue;
      if (kaki.terbuka) nTerbuka++;
      sinyal.push({
        id: `${lengan}-${e.id}`, chain: e.chain, label: e.symbol ?? e.ca.slice(0, 6), waktu: kaki.masukTs,
        jalankan: (modal) => bangunTrade(e.chain, modal, kaki.masukTs, kaki.masukHarga, kaki.jual, kaki.terbuka, kaki.hargaKini, kaki.tutup, e.keluar_alasan ?? "posisi masih terbuka"),
      });
      continue;
    }
    const sampai = Math.min(now, (e.horizon_habis ?? e.hh) + 3600e3);
    const s = bacaJalur(db, e.token_id, e.masuk_pada!, sampai);
    if (s.length < 2) continue;
    const deret: BacaanTs[] = s.map((r) => ({ ts: r.ts, harga: r.p }));
    const o: OpsiSimulasi = {
      invalidasiHarga: lengan === "TS0" ? 0 : (e.invalidasi_harga ?? 0),
      horizonHabis: e.horizon_habis ?? e.hh,
      tp1Harga: e.tp1_harga, tp2Harga: e.tp2_harga,
      distribusiPada: kebijakan === "struktural" ? distribusiPada(db, e.kandidat_id, e.masuk_pada!) : null,
    };
    const t = simulasiExit(e.chain, p.modalUsd[0] ?? 8, e.masuk_pada!, e.masuk_harga!, deret, kebijakan, o, p);
    if (t.status === "unresolved") nTerbuka++;
    sinyal.push({
      id: `${lengan}-${kebijakan}-${e.id}`, chain: e.chain, label: e.symbol ?? e.ca.slice(0, 6), waktu: e.masuk_pada!,
      jalankan: (modal) => simulasiExit(e.chain, modal, e.masuk_pada!, e.masuk_harga!, deret, kebijakan, o, p),
    });
  }
  return { sinyal, tokenUnik: unik.size, nTerbuka };
}

export interface RaporEpisode { total: number; runner: number; pending: number; bukan: number; presisi: number | null; recall: Record<string, string> }

export function raporEpisode(db: Database.Database): RaporEpisode {
  if (!adaTabel(db, "ts_episode")) return { total: 0, runner: 0, pending: 0, bukan: 0, presisi: null, recall: {} };
  const rows = db.prepare("SELECT label, lengan, lead_menit FROM ts_episode").all() as Array<{ label: string; lengan: string | null; lead_menit: number | null }>;
  const runner = rows.filter((r) => r.label === "runner");
  const sinyal = rows.filter((r) => r.lengan !== null && r.label !== "pending");
  const presisi = sinyal.length ? sinyal.filter((r) => r.label === "runner").length / sinyal.length : null;
  const bucket = (lead: number | null): string | null => lead === null || lead < 0 ? null : lead <= 60 ? "0–1 j" : lead <= 180 ? "1–3 j" : lead <= 360 ? "3–6 j" : null;
  const recall: Record<string, string> = {};
  for (const b of ["0–1 j", "1–3 j", "3–6 j"]) {
    const n = runner.filter((r) => bucket(r.lead_menit) === b).length;
    recall[b] = runner.length ? `${n}/${runner.length} (${((n / runner.length) * 100).toFixed(0)} %)` : "0/0";
  }
  return { total: rows.length, runner: runner.length, pending: rows.filter((r) => r.label === "pending").length, bukan: rows.filter((r) => r.label === "bukan").length, presisi, recall };
}

export interface RingkasTs {
  mulaiIso: string; batasIso: string; hari: number; hariAnggaran: number;
  perState: Record<string, number>; perStatusEntry: Record<string, number>; nKandidat: number;
  tokenUnik: number; target: number; targetEpisode: number; lengan: HasilLengan[]; episode: RaporEpisode;
  perChain: Array<{ chain: string; n: number; sumberArus: string }>; vonis: string; nAktif: number;
}

const opsiReplay = (p: ParamTs) => ({ saldoAwal: 40, cadanganGas: 2, ukuranTetap: p.modalUsd[0] ?? 8, maksPosisiChain: p.maksPosisiChainReplay });

export function ringkasTs(db: Database.Database = getDb(), now = Date.now()): RingkasTs | null {
  const cfg = getConfig().ts;
  if (!adaTabel(db, "ts_kandidat")) return null;
  const p = paramTs();
  const mulai = Date.parse(cfg.mulaiIso);
  const perState: Record<string, number> = {};
  for (const r of db.prepare("SELECT state, COUNT(*) n FROM ts_kandidat WHERE tesis_status = 'ada' AND pada >= ? GROUP BY state").all(mulai) as Array<{ state: string; n: number }>) perState[r.state] = r.n;
  const perStatusEntry: Record<string, number> = {};
  for (const r of db.prepare("SELECT lengan || ':' || status k, COUNT(*) n FROM ts_entry GROUP BY k").all() as Array<{ k: string; n: number }>) perStatusEntry[r.k] = r.n;
  const nKandidat = Object.values(perState).reduce((a, b) => a + b, 0);
  const tokenUnik = (db.prepare(
    "SELECT COUNT(DISTINCT lower(k.ca)) n FROM ts_entry e JOIN ts_kandidat k ON k.id = e.kandidat_id WHERE e.virtual = 0 AND e.masuk_pada IS NOT NULL",
  ).get() as { n: number }).n;
  const nAktif = (db.prepare("SELECT COUNT(*) n FROM ts_kandidat WHERE tesis_status = 'ada' AND state IN ('THESIS_WATCH','SUPPORT_WATCH','ABSORPTION_CANDIDATE')").get() as { n: number }).n;

  const daftar: Array<{ lengan: Lengan; kebijakan: Kebijakan; ket: string }> = [
    { lengan: "A", kebijakan: "dasar", ket: "support + tesis dasar" },
    { lengan: "A", kebijakan: "struktural", ket: "support + tesis dasar (exit struktural)" },
    { lengan: "B", kebijakan: "dasar", ket: "BASE_DIP + flow (absorpsi/SELL_DECAY)" },
    { lengan: "B", kebijakan: "struktural", ket: "BASE_DIP + flow (exit struktural)" },
    { lengan: "C", kebijakan: "dasar", ket: "RECLAIM + flow (terkonfirmasi)" },
    { lengan: "C", kebijakan: "struktural", ket: "RECLAIM + flow (exit struktural)" },
    { lengan: "U", kebijakan: "dasar", ket: "tesis UNKNOWN (kontrol, virtual)" },
    { lengan: "TS0", kebijakan: "dasar", ket: "tesis + entry saat ditemukan (virtual)" },
  ];
  const lengan: HasilLengan[] = daftar.map((d) => {
    const { sinyal, tokenUnik: tu, nTerbuka } = sinyalLengan(db, d.lengan, d.kebijakan, p, now);
    const dua = sinyal.length ? replayDuaCabang(sinyal, opsiReplay(p)) : null;
    let tanpaOutlier: number | null = null;
    if (dua) {
      const net = dua.pusat.baris.filter((b) => b.status === "masuk").map((b) => b.net);
      const terbaik = net.length ? Math.max(...net) : 0;
      tanpaOutlier = dua.pusat.realized - terbaik;
    }
    return { nama: `${d.lengan}/${d.kebijakan}`, lengan: d.lengan, kebijakan: d.kebijakan, n: sinyal.length, tokenUnik: tu, nTerbuka, dua, tanpaOutlier, keterangan: d.ket };
  });

  const perChain = (db.prepare("SELECT chain, COUNT(*) n FROM ts_kandidat GROUP BY chain ORDER BY n DESC").all() as Array<{ chain: string; n: number }>).map((r) => ({
    chain: r.chain, n: r.n,
    sumberArus: r.chain === "robinhood" ? "rh_swap (swap on-chain)" : r.chain === "arc" ? "arc_swap (swap on-chain, TANPA wallet → cohort UNKNOWN)" : r.chain === "solana" ? "wb_tape (tape pihak ketiga, cakupan parsial, tanpa unit)" : "tidak ada umpan arus",
  }));

  const episode = raporEpisode(db);
  const net = (n: string): number | null => lengan.find((l) => l.nama === n)?.dua?.pusat.realized ?? null;
  const terbaikTesis = Math.max(...["A/dasar", "A/struktural", "B/dasar", "B/struktural", "C/dasar", "C/struktural"].map((n) => net(n) ?? -Infinity));
  const u = net("U/dasar"), ts0 = net("TS0/dasar");
  const batas = new Date(mulai + cfg.hariAnggaran * 86400e3);
  const hari = Math.max(0, Math.floor((now - mulai) / 86400e3)) + 1;
  const vonis = now < batas.getTime()
    ? `berjalan (hari ${hari}/${cfg.hariAnggaran})`
    : tokenUnik < cfg.targetToken || episode.runner + episode.bukan < cfg.targetEpisode
      ? `BELUM CUKUP — ${tokenUnik}/${cfg.targetToken} token unik, ${episode.runner + episode.bukan}/${cfg.targetEpisode} episode selesai. Review anggaran; JANGAN turunkan ambang.`
      : Number.isFinite(terbaikTesis) && terbaikTesis > 0 && (u === null || terbaikTesis > u) && (ts0 === null || terbaikTesis > ts0)
        ? "LANJUT (lengan bertesis terbaik > 0, > lengan U tesis-UNKNOWN, > TS0)"
        : "TUTUP varian ini (syarat lanjut tidak terpenuhi)";

  return {
    mulaiIso: new Date(mulai).toISOString().slice(0, 10), batasIso: batas.toISOString().slice(0, 10), hari,
    hariAnggaran: cfg.hariAnggaran, perState, perStatusEntry, nKandidat, tokenUnik, target: cfg.targetToken,
    targetEpisode: cfg.targetEpisode, lengan, episode, perChain, vonis, nAktif,
  };
}

// ═══════════════════════════ 15. /ts & /pm ═══════════════════════════

const esc = (s: string) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function teksTs(db: Database.Database = getDb(), now = Date.now()): string {
  if (!adaTabel(db, "ts_kandidat")) return "Varian TS belum aktif (tabel ts_kandidat belum ada).";
  const p = paramTs();
  const r = ringkasTs(db, now);
  const aktif = db.prepare(
    "SELECT * FROM ts_kandidat WHERE tesis_status = 'ada' AND state IN ('THESIS_WATCH','SUPPORT_WATCH','ABSORPTION_CANDIDATE','ENTRY','UNKNOWN_DATA') ORDER BY state_pada DESC LIMIT 10",
  ).all() as BarisKandidat[];
  const out: string[] = [`<b>📜 TS — TESIS → SUPPORT → ABSORPSI</b> (eksperimen paper, ${p.versiAturan})`];
  if (!aktif.length) out.push("", "Watchlist kosong: belum ada kandidat yang lolos gerbang (kepercayaan ≥ sedang, ≥ 2 sumber, umur ≤ 7 hari, likuiditas ≥ $15k).");
  for (const k of aktif) {
    const w = watchBerlaku(db, k.id);
    const zona = w && w.zona_lo !== null && w.zona_hi !== null ? `${w.zona_lo.toPrecision(4)}–${w.zona_hi.toPrecision(4)} (skor ${Math.round(w.zona_skor ?? 0)}, uji selesai ${w.zona_uji ?? 0})` : "belum ada zona sah";
    out.push(
      "",
      `<b>$${esc(k.symbol ?? "?")}</b> (${esc(k.chain.toUpperCase())}) · <b>${esc(k.state)}</b> · ${esc(wib(k.state_pada))}`,
      `zona ${esc(zona)}${w?.zona2_lo ? ` · berikutnya ${w.zona2_lo.toPrecision(4)}–${(w.zona2_hi ?? 0).toPrecision(4)}` : ""}`,
      `invalidasi ${w?.invalidasi_harga ? w.invalidasi_harga.toPrecision(4) : "-"} · TP1 ${w?.tp1_harga ? w.tp1_harga.toPrecision(4) : "?"} · TP2 ${w?.tp2_harga ? w.tp2_harga.toPrecision(4) : "?"} · horizon ${k.horizon_jam} j → ${esc(wib(k.horizon_habis))}`,
      `tesis ${esc(k.jenis ?? "?")} · bukti ${esc(k.kepercayaan ?? "?")} · ${k.n_sumber ?? 0} sumber · arus ${esc(k.arus_cakupan ?? "-")}`,
      `${esc(k.alasan ?? "")}`,
      `<code>${esc(k.ca)}</code>`,
    );
  }
  if (r) {
    out.push("", `<b>RAPOR</b> ${esc(r.mulaiIso)} → hari ${r.hari}/${r.hariAnggaran} (vonis ${esc(r.batasIso)})`);
    out.push(`kandidat bertesis ${r.nKandidat}: ${Object.entries(r.perState).map(([k, v]) => `${esc(k)} ${v}`).join(" · ") || "-"}`);
    out.push(`entry: ${Object.entries(r.perStatusEntry).map(([k, v]) => `${esc(k)} ${v}`).join(" · ") || "-"}`);
    out.push(`token unik terisi ${r.tokenUnik}/${r.target} · watchlist aktif ${r.nAktif}`);
    for (const l of r.lengan) {
      out.push(l.dua
        ? `<b>${esc(l.nama)}</b> (${esc(l.keterangan)}): n ${l.n}, token ${l.tokenUnik}${l.nTerbuka ? `, ${l.nTerbuka} belum tutup` : ""} · pusat ${esc(uang(l.dua.pusat.realized))} (MDD ${l.dua.pusat.maxDrawdownPct.toFixed(1)} %) · stres ${esc(uang(l.dua.stres.realized))}${l.tanpaOutlier !== null ? ` · tanpa trade terbaik ${esc(uang(l.tanpaOutlier))}` : ""}`
        : `<b>${esc(l.nama)}</b> (${esc(l.keterangan)}): belum ada sinyal`);
    }
    out.push("", `episode label runner (≥ ${p.episodeKali}× dalam ${p.episodeJam} j, diagnostik BUKAN profit): ${r.episode.runner} runner · ${r.episode.bukan} bukan · ${r.episode.pending} pending` +
      `${r.episode.presisi !== null ? ` · presisi sinyal ${(r.episode.presisi * 100).toFixed(0)} %` : ""} · lead ${Object.entries(r.episode.recall).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    out.push(`cakupan per chain: ${r.perChain.map((c) => `${esc(c.chain)} ${c.n} (${esc(c.sumberArus)})`).join(" · ") || "-"}`);
    out.push("", `Tiap lengan × kebijakan exit adalah rekening $40 TERPISAH — jangan dijumlahkan.`, `Vonis: ${esc(r.vonis)}`);
  }
  return out.join("\n");
}

export function barisPmTs(): string[] {
  const r = ringkasTs();
  if (!r) return [];
  const out = [
    `\n📜 TS TESIS→SUPPORT (paper, eksperimen, TIDAK di pt.varianGerbang): ${r.nKandidat} kandidat · ` +
    `${Object.entries(r.perState).map(([k, v]) => `${k} ${v}`).join(", ") || "-"} · token unik terisi ${r.tokenUnik}/${r.target}`,
  ];
  for (const l of r.lengan) {
    out.push(l.dua
      ? `  ${l.nama}: n ${l.n} · pusat ${uang(l.dua.pusat.realized)} · stres ${uang(l.dua.stres.realized)}${l.tanpaOutlier !== null ? ` · tanpa outlier ${uang(l.tanpaOutlier)}` : ""} (${l.keterangan})`
      : `  ${l.nama}: belum ada sinyal (${l.keterangan})`);
  }
  out.push(`  episode runner: ${r.episode.runner} runner / ${r.episode.bukan} bukan / ${r.episode.pending} pending (target ${r.targetEpisode} selesai)`);
  out.push(`  anggaran berhenti ${r.batasIso}: ${r.vonis}`);
  return out;
}
