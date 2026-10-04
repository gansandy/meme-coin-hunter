// ============================================================================
// VARIAN BD — ALUR MEMEBADI DIKODEKAN APA ADANYA (18 Sep 2026).
//
// Perintah pemilik: "pelajari bagaimana bot mereka bekerja … lalu pakai." Jadi BD BUKAN varian hasil optimasi kami:
// semesta, delapan gerbang fast, pemicu entry dan exit memakai **angka MEREKA** yang tersurat di riwayat grup
// (`docs/riset/memebadi-cara-kerja.md` §2 provenance, §3 alur, §5 pelajaran entri, §6 tiga pola). Yang kami tambahkan
// hanya: mesin uji, model biaya nyata, dan pembukuan kejujuran.
//
//   SUMBER (Solana) ──► GERBANG FAST (8) ──► DIP 50–80 % dari ATH as-of + volume 1 j hidup
//        │                    │                       │
//        │                    │                       └─► SENTUH zona support ──► JANGAN BELI
//        │                    │                                 ├─ pantul +3 % + konfirmasi vol 5 mnt → VALID → ENTRY
//        │                    │                                 └─ jebol −3 %                          → BATAL
//        │                    └─ satu ❌ = REJECT · gerbang WAJIB ❔ = UNKNOWN → status `observasi` (BUKAN lolos)
//        └─ baru | trending | xsebut (≥ 3 akun X unik) | kol | badi (backfill = 0) — sumber tiap kandidat DICATAT
//
// EXIT MEREKA (lengan `mereka`): TP 2× jual 75 %, moonbag 25 % trailing 40 % dari puncak (angka kami), CL −50 %
// (dua bacaan, harga terburuk), churn exit vol24/MC > 20×, likuiditas ditarik < 50 % puncak (angka kami), horizon 7 hari.
// LENGAN PEMBANDING BEKU `pw` (ENTRY YANG SAMA, direplay offline): TP +50 jual 50 %, trailing 30, time-stop KERAS 6 jam.
// Keduanya TIDAK PERNAH dijumlahkan — dua rekening $40 terpisah (`BD:dip2tahap:mereka`, `BD:dip2tahap:pw`).
//
// ANGKA KAMI (dokumen studi tidak menyebutnya; kalau meleset → BD-3, bukan edit di tempat): volume 1 jam "hidup"
// = ≥ 25 % puncak vol 1 j sejak lahir · konfirmasi 5 mnt = 2 bar ≥ median 5 mnt 60 menit sebelum sentuhan ·
// trailing moonbag 40 % · likuiditas ditarik < 50 % puncak · sentuhan kadaluarsa 6 jam · rugcheck = `skorRug` keras
// ATAU skor ≥ 60.
//
// BIAYA: klaim "1–2 %" di §6 dokumen studi DITOLAK. `docs/riset/kurva-quote.md` §2 mengukur quote Solana nyata
// 5,12–9,78 % rugi roundtrip pada likuiditas $17–37k — justru pita semesta BD. Model biaya BD memakai pita
// likuiditas terukur + $0,207 biaya tetap per transaksi.
//
// PENGAKUAN BIAS: 14 token kronologi §4 dokumen studi SUDAH dilihat saat ambang BD-2 dikarang. Backtest 15 hari
// (`src2/alat/bt-bd.ts`) karena itu **eksplorasi desain**; evaluasi hanya sah dari baris `observasi_ledger` varian
// `BD` yang dicatat SESUDAH waktu pembekuan BD-2. Pra-registrasi: `docs/riset/RANCANGAN-BD.md`.
//
// BD sengaja TIDAK ada di `pt.varianGerbang` → tidak pernah naik live otomatis. Kartu maksimum 6/jam.
// Uji sintetis tanpa jaringan: `npx tsx src2/alat/uji-bd.ts`.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getPosition, getTokenById, listOpenPositions, updatePositionSl, type PositionRow } from "../db/repos.js";
import { bukaPosisiUji, cancelPendingForPosition, fillTpPaper, finishPosition } from "../dagang/posisi.js";
import { executeSell } from "../dagang/eksekutor.js";
import type { TradePlan } from "../dagang/strategi.js";
import { hitungSkorRug, type HasilSkorRug } from "../keputusan/skorRug.js";
import { deteksiSupport, zonaAktif, type BarHarga, type TxTapeSup, type ZonaSupport } from "../keputusan/support.js";
import {
  batalkanEntry, catatPercobaan, daftarSumber, daftarkanPosisi, denyutSumber, mintaEntry,
  type PermintaanEntry, type StatusPercobaan,
} from "../dagang/rekeningPaper.js";
import { catatObservasi, HORIZON_BEKU } from "./observasiLedger.js";
import { notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
export const KODE_BD = "BD";
export const VERSI_ATURAN_BD = "BD-2";
/** Sumber sinyal BD untuk `eligible_from` (rekening paper $40). */
export const SUMBER_BD = "bd:gerbang+dip+dua-tahap";
export type Lengan = "mereka" | "pw";
export const LENGAN_BD: Lengan[] = ["mereka", "pw"];

export type StateBd =
  | "PANTAU" | "DIP" | "SENTUH" | "VALID" | "BATAL" | "KADALUARSA"
  | "ENTRY" | "KELUAR" | "TOLAK" | "OBSERVASI";

/** Sumber kandidat — dicatat apa adanya supaya "dari mana token ini datang" tidak pernah hilang. */
export type SumberKandidat = "baru" | "trending" | "xsebut" | "kol" | "badi";

// ═══════════════════════════ 1. Parameter (config; BEKU = BD-2) ═══════════════════════════

export interface ParamBd {
  chains: string[]; umurMaksJam: number;
  mcapMinUsd: number; mcapMaksUsd: number;
  liqHardUsd: number; liqSoftUsd: number; liqMcMinPct: number; top10WarnPct: number;
  churnSwapPerHolderJam: number; churnVolMcKali: number; rugSkorMaks: number;
  xSebutMinAkun: number; xSebutJendelaJam: number;
  dipMinPct: number; dipMaksPct: number; vol1jHidupPct: number;
  pantulPct: number; jebolPct: number; konfirmasiBar: number; konfirmasiBarMenit: number; konfirmasiBaselineMenit: number;
  sentuhKadaluarsaJam: number; ttlDetik: number; isiMaksDiAtasPemicuPct: number;
  supportMinSkor: number; supportTolPct: number; barJam: number;
  tpKali: number; tpPorsi: number; moonbagTrailPct: number; clPct: number; clBacaan: number;
  churnExitVolMcKali: number; liqDitarikPct: number; horizonHari: number;
  modalUsd: number; maksPosisiTerbuka: number; dedupJam: number;
  maksKandidatBaruPerTick: number; maksEvalPerTick: number; maksAktif: number; maksKartuPerJam: number;
  versiAturan: string;
}

export function paramBd(): ParamBd {
  const b = getConfig().bd;
  return {
    chains: b.chains, umurMaksJam: b.umurMaksJam,
    mcapMinUsd: b.mcapMinUsd, mcapMaksUsd: b.mcapMaksUsd,
    liqHardUsd: b.liqHardUsd, liqSoftUsd: b.liqSoftUsd, liqMcMinPct: b.liqMcMinPct, top10WarnPct: b.top10WarnPct,
    churnSwapPerHolderJam: b.churnSwapPerHolderJam, churnVolMcKali: b.churnVolMcKali, rugSkorMaks: b.rugSkorMaks,
    xSebutMinAkun: b.xSebutMinAkun, xSebutJendelaJam: b.xSebutJendelaJam,
    dipMinPct: b.dipMinPct, dipMaksPct: b.dipMaksPct, vol1jHidupPct: b.vol1jHidupPct,
    pantulPct: b.pantulPct, jebolPct: b.jebolPct, konfirmasiBar: b.konfirmasiBar,
    konfirmasiBarMenit: b.konfirmasiBarMenit, konfirmasiBaselineMenit: b.konfirmasiBaselineMenit,
    sentuhKadaluarsaJam: b.sentuhKadaluarsaJam, ttlDetik: b.ttlDetik, isiMaksDiAtasPemicuPct: b.isiMaksDiAtasPemicuPct,
    supportMinSkor: b.supportMinSkor, supportTolPct: b.supportTolPct, barJam: b.barJam,
    tpKali: b.exit.tpKali, tpPorsi: b.exit.tpPorsi, moonbagTrailPct: b.exit.moonbagTrailPct,
    clPct: b.exit.clPct, clBacaan: b.exit.clBacaan, churnExitVolMcKali: b.exit.churnExitVolMcKali,
    liqDitarikPct: b.exit.liqDitarikPct, horizonHari: b.exit.horizonHari,
    modalUsd: b.modalUsd, maksPosisiTerbuka: b.maksPosisiTerbuka, dedupJam: b.dedupJam,
    maksKandidatBaruPerTick: b.maksKandidatBaruPerTick, maksEvalPerTick: b.maksEvalPerTick,
    maksAktif: b.maksAktif, maksKartuPerJam: b.maksKartuPerJam,
    versiAturan: VERSI_ATURAN_BD,
  };
}

// ═══════════════════════════ 2. Delapan gerbang fast (ambang MEREKA) ═══════════════════════════

export type VonisGerbang = "lolos" | "warn" | "gagal" | "unknown";
export interface BarisGerbang {
  nama: string;
  /** true = gerbang yang boleh MENOLAK. `top10` di sistem mereka hanya WARN → tidak pernah menolak. */
  wajib: boolean;
  vonis: VonisGerbang;
  detail: string;
}
export interface MasukanGerbang {
  mcapUsd: number | null;
  liqUsd: number | null;
  vol24Usd: number | null;
  holder: number | null;
  /** Jumlah swap per jam dari tape (null = tidak terukur; Solana produksi memang tidak punya tape swap penuh). */
  swapPerJam: number | null;
  top10Pct: number | null;
  /** Hasil `skorRug` AS-OF (komponen ikut dibaca untuk renounced/extensions). null = tidak terukur. */
  rug: Pick<HasilSkorRug, "skor" | "keras" | "komponen"> | null;
  /** Bendera keamanan langsung bila tersedia (mengalahkan turunan komponen `skorRug`). */
  mintAuthority?: boolean | null;
  freezeAuthority?: boolean | null;
  pajakMaksPct?: number | null;
}
export interface HasilGerbang {
  vonis: "LOLOS" | "UNKNOWN" | "REJECT";
  baris: BarisGerbang[];
  alasan: string;
  nGagal: number;
  nUnknown: number;
  /** Skor kepatuhan versi mereka: ✅ / (jumlah gerbang), dicetak di kartu seperti kartu BADIDOG. */
  skorKepatuhanPct: number;
  ringkas: string;
}

const adaKomponen = (rug: MasukanGerbang["rug"], frag: string): boolean =>
  !!rug && rug.komponen.some((k) => k.ciri.toLowerCase().includes(frag));

/**
 * Delapan gerbang fast MEMEBADI, ambang tersurat mereka. Satu ❌ pada gerbang WAJIB = REJECT.
 *
 * ATURAN UNKNOWN yang ditegakkan (bukan basa-basi): gerbang WAJIB yang tidak terukur = `unknown` → hasil
 * `UNKNOWN`, kandidat TIDAK PERNAH lolos dan tidak boleh menghasilkan entry. Gerbang WARN yang tidak terukur
 * dicatat `unknown` tetapi TIDAK memblokir — gerbang yang di sistem mereka pun hanya memperingatkan tidak boleh
 * menolak lewat pintu belakang.
 *
 * GERBANG "OR" (churn_bot, extensions): bila ≥ 1 limb terukur dan tidak melanggar → lolos dengan cakupan parsial
 * (dicetak di detail). Bila tidak satu pun limb terukur → unknown. Murni: tanpa DB & tanpa jaringan.
 */
export function gerbangBd(m: MasukanGerbang, p: ParamBd): HasilGerbang {
  const baris: BarisGerbang[] = [];
  const g = (nama: string, wajib: boolean, vonis: VonisGerbang, detail: string): void => { baris.push({ nama, wajib, vonis, detail }); };
  const uang = (n: number): string => `$${Math.round(n).toLocaleString("en-US")}`;

  // 1. likuiditas — hard $10k (kartu 15 Sep), soft $20k
  if (m.liqUsd === null || !(m.liqUsd > 0)) g("likuiditas", true, "unknown", "likuiditas tidak terukur");
  else if (m.liqUsd < p.liqHardUsd) g("likuiditas", true, "gagal", `${uang(m.liqUsd)} < hard ${uang(p.liqHardUsd)}`);
  else if (m.liqUsd < p.liqSoftUsd) g("likuiditas", true, "warn", `${uang(m.liqUsd)} (di bawah soft ${uang(p.liqSoftUsd)})`);
  else g("likuiditas", true, "lolos", uang(m.liqUsd));

  // 2. rasio liq/MC ≥ 3 %
  if (m.liqUsd === null || m.mcapUsd === null || !(m.mcapUsd > 0)) g("liq/MC", true, "unknown", "likuiditas atau mcap tidak terukur");
  else {
    const r = (m.liqUsd / m.mcapUsd) * 100;
    if (r < p.liqMcMinPct) g("liq/MC", true, "gagal", `${r.toFixed(1)} % < ${p.liqMcMinPct} %`);
    else g("liq/MC", true, "lolos", `${r.toFixed(1)} %`);
  }

  // 3. marketcap_range $40k–$500k
  if (m.mcapUsd === null || !(m.mcapUsd > 0)) g("marketcap_range", true, "unknown", "mcap tidak terukur");
  else if (m.mcapUsd < p.mcapMinUsd || m.mcapUsd > p.mcapMaksUsd) g("marketcap_range", true, "gagal", `${uang(m.mcapUsd)} di luar ${uang(p.mcapMinUsd)}–${uang(p.mcapMaksUsd)}`);
  else g("marketcap_range", true, "lolos", uang(m.mcapUsd));

  // 4. top-10 konsentrasi — WARN saja (ambang mereka: warn > 30 %)
  if (m.top10Pct === null) g("top10", false, "unknown", "top-10 tidak terukur (WARN, tidak memblokir)");
  else if (m.top10Pct > p.top10WarnPct) g("top10", false, "warn", `${m.top10Pct.toFixed(1)} % > ${p.top10WarnPct} %`);
  else g("top10", false, "lolos", `${m.top10Pct.toFixed(1)} %`);

  // 5. churn_bot — OR: swap/holder per jam > 5, ATAU vol24/MC > 10×
  {
    const limb: string[] = [];
    let langgar: string | null = null;
    if (m.swapPerJam !== null && m.holder !== null && m.holder > 0) {
      const per = m.swapPerJam / m.holder;
      limb.push(`${per.toFixed(2)} swap/holder/jam`);
      if (per > p.churnSwapPerHolderJam) langgar = `${per.toFixed(2)} swap/holder/jam > ${p.churnSwapPerHolderJam}`;
    }
    if (m.vol24Usd !== null && m.mcapUsd !== null && m.mcapUsd > 0) {
      const k = m.vol24Usd / m.mcapUsd;
      limb.push(`vol24/MC ${k.toFixed(1)}×`);
      if (langgar === null && k > p.churnVolMcKali) langgar = `vol24/MC ${k.toFixed(1)}× > ${p.churnVolMcKali}×`;
    }
    if (langgar !== null) g("churn_bot", true, "gagal", langgar);
    else if (limb.length === 0) g("churn_bot", true, "unknown", "tidak satu pun limb churn terukur");
    else g("churn_bot", true, "lolos", `${limb.join(" · ")}${limb.length < 2 ? " (cakupan parsial)" : ""}`);
  }

  // 6. renounced — mint & freeze authority Solana harus sudah dilepas
  {
    const mint = m.mintAuthority ?? (m.rug ? adaKomponen(m.rug, "mint authority") : null);
    const freeze = m.freezeAuthority ?? (m.rug ? adaKomponen(m.rug, "freeze authority") : null);
    if (mint === null && freeze === null) g("renounced", true, "unknown", "authority tidak terukur");
    else if (mint === true || freeze === true) g("renounced", true, "gagal", `${mint ? "mint" : ""}${mint && freeze ? " & " : ""}${freeze ? "freeze" : ""} authority masih aktif`);
    else g("renounced", true, "lolos", "mint & freeze sudah dilepas");
  }

  // 7. extensions — OR: pajak beli/jual, atau kontrak bisa mint
  {
    const pajak = m.pajakMaksPct ?? (m.rug ? (adaKomponen(m.rug, "pajak") ? 99 : 0) : null);
    const limb: string[] = [];
    let langgar: string | null = null;
    if (pajak !== null) {
      limb.push(`pajak ${pajak >= 99 ? "terdeteksi" : `${pajak.toFixed(1)} %`}`);
      if (pajak > 0) langgar = `pajak transfer ${pajak >= 99 ? "terdeteksi" : `${pajak.toFixed(1)} %`}`;
    }
    if (m.rug && adaKomponen(m.rug, "kontrak bisa mint")) { limb.push("mintable"); langgar = langgar ?? "kontrak bisa mint"; }
    else if (m.rug) limb.push("tidak mintable");
    if (langgar !== null) g("extensions", true, "gagal", langgar);
    else if (limb.length === 0) g("extensions", true, "unknown", "extension/pajak tidak terukur");
    else g("extensions", true, "lolos", limb.join(" · "));
  }

  // 8. rugcheck — padanan kita: skorRug keras ATAU skor ≥ 60 (angka kami)
  if (m.rug === null) g("rugcheck", true, "unknown", "skorRug tidak tersedia");
  else if (m.rug.keras) g("rugcheck", true, "gagal", `vektor rug KERAS: ${m.rug.komponen.map((k) => k.ciri).slice(0, 3).join(", ")}`);
  else if (m.rug.skor >= p.rugSkorMaks) g("rugcheck", true, "gagal", `skorRug ${m.rug.skor} ≥ ${p.rugSkorMaks}`);
  else g("rugcheck", true, "lolos", `skorRug ${m.rug.skor}`);

  const nGagal = baris.filter((b) => b.wajib && b.vonis === "gagal").length;
  const nUnknown = baris.filter((b) => b.wajib && b.vonis === "unknown").length;
  const nOk = baris.filter((b) => b.vonis === "lolos").length;
  const skorKepatuhanPct = Math.round((nOk / baris.length) * 100);
  const vonis: HasilGerbang["vonis"] = nGagal > 0 ? "REJECT" : nUnknown > 0 ? "UNKNOWN" : "LOLOS";
  const alasan =
    nGagal > 0 ? `❌ ${baris.filter((b) => b.wajib && b.vonis === "gagal").map((b) => `${b.nama}: ${b.detail}`).join("; ")}`
      : nUnknown > 0 ? `❔ gerbang wajib tidak terukur: ${baris.filter((b) => b.wajib && b.vonis === "unknown").map((b) => b.nama).join(", ")}`
        : "8/8 gerbang fast terlewati";
  const ikon = (v: VonisGerbang): string => (v === "lolos" ? "✅" : v === "warn" ? "⚠️" : v === "gagal" ? "❌" : "❔");
  return {
    vonis, baris, alasan, nGagal, nUnknown, skorKepatuhanPct,
    ringkas: baris.map((b) => `${ikon(b.vonis)} ${b.nama}`).join(" · "),
  };
}

// ═══════════════════════════ 3. Volume (sumber DILABELI, tidak pernah dikarang) ═══════════════════════════

export interface SnapBd { ts: number; p: number; liq: number | null; mcap: number | null; hold: number | null; vol24: number | null; vol1h: number | null }
export type SumberVol = "snapshot" | "kumulatif" | "tape" | "unknown";

const idxSampai = (s: Array<{ ts: number }>, t: number): number => {
  let lo = 0, hi = s.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m]!.ts <= t) { out = m; lo = m + 1; } else hi = m - 1; }
  return out;
};

/**
 * Volume per jendela `jendelaMs` yang berakhir di tiap snapshot, dengan SUMBER yang dilabeli:
 *   • `snapshot` — kolom `vol1h_usd` (hanya untuk jendela 1 jam; jalur produksi DexScreener);
 *   • `kumulatif` — selisih `vol24h_usd` ketika token berumur < 24 jam pada KEDUA ujung jendela. Di bawah 24 jam
 *     `vol24h` adalah volume kumulatif sejak lahir, jadi selisihnya EKSAK — bukan proksi;
 *   • `unknown` — selisih `vol24h` pada token > 24 jam BUKAN volume interval (jendela bergulir membuang volume
 *     dari 24 jam lalu). Nilainya `null`, tidak pernah diisi 0.
 */
export function volIntervalDari(s: SnapBd[], lahir: number | null, jendelaMs: number): { nilai: Array<number | null>; sumber: SumberVol } {
  const out: Array<number | null> = new Array(s.length).fill(null);
  const pakaiSnapshot = jendelaMs === 3_600_000 && s.some((r) => r.vol1h !== null && r.vol1h > 0);
  if (pakaiSnapshot) {
    for (let i = 0; i < s.length; i++) out[i] = s[i]!.vol1h ?? null;
    return { nilai: out, sumber: "snapshot" };
  }
  let adaKumulatif = false;
  for (let i = 0; i < s.length; i++) {
    const v = s[i]!.vol24;
    if (v === null) continue;
    if (lahir === null || s[i]!.ts - lahir >= 24 * 3600e3) continue;     // di luar rezim kumulatif → tetap null
    const j = idxSampai(s, s[i]!.ts - jendelaMs);
    if (j < 0) { out[i] = Math.max(0, v); adaKumulatif = true; continue; }  // seluruh hidup token masih < jendela
    const v0 = s[j]!.vol24;
    if (v0 === null) continue;
    out[i] = Math.max(0, v - v0);
    adaKumulatif = true;
  }
  return { nilai: out, sumber: adaKumulatif ? "kumulatif" : "unknown" };
}

// ═══════════════════════════ 4. Pola 1 — dip 50–80 % dari ATH TERAMATI as-of ═══════════════════════════

export interface HasilDip {
  ath: number | null; athTs: number | null; harga: number | null; dipPct: number | null;
  /** harga terendah sejak ATH as-of — dipakai sebagai zona pengganti bila tidak ada zona support valid. */
  lowSejakAth: number | null;
  lolos: boolean; batal: boolean; alasan: string;
}

/**
 * Dip dari ATH **teramati as-of**: harga tertinggi pada jalur sampai `kini` — tidak pernah memakai puncak yang
 * baru terjadi belakangan. Ambang MEREKA: 50 % ≤ dip ≤ 80 %; dip > 80 % = BATAL ("momentum habis").
 */
export function hitungDip(s: Array<{ ts: number; p: number }>, kini: number, p: ParamBd): HasilDip {
  const asOf = s.filter((r) => r.ts <= kini && r.p > 0);
  if (asOf.length === 0) return { ath: null, athTs: null, harga: null, dipPct: null, lowSejakAth: null, lolos: false, batal: false, alasan: "tidak ada harga as-of" };
  let ath = 0, athTs = 0;
  for (const r of asOf) if (r.p > ath) { ath = r.p; athTs = r.ts; }
  const harga = asOf[asOf.length - 1]!.p;
  let low = Infinity;
  for (const r of asOf) if (r.ts >= athTs && r.p < low) low = r.p;
  const dipPct = ath > 0 ? ((ath - harga) / ath) * 100 : null;
  if (dipPct === null) return { ath, athTs, harga, dipPct: null, lowSejakAth: null, lolos: false, batal: false, alasan: "ATH tidak terukur" };
  if (dipPct > p.dipMaksPct) return { ath, athTs, harga, dipPct, lowSejakAth: Number.isFinite(low) ? low : null, lolos: false, batal: true, alasan: `dip ${dipPct.toFixed(0)} % > ${p.dipMaksPct} % — momentum habis (BATAL, aturan mereka)` };
  if (dipPct < p.dipMinPct) return { ath, athTs, harga, dipPct, lowSejakAth: Number.isFinite(low) ? low : null, lolos: false, batal: false, alasan: `dip ${dipPct.toFixed(0)} % < ${p.dipMinPct} % — belum cukup jatuh` };
  return { ath, athTs, harga, dipPct, lowSejakAth: Number.isFinite(low) ? low : null, lolos: true, alasan: `dip ${dipPct.toFixed(0)} % dari ATH teramati ${ath.toPrecision(4)}`, batal: false };
}

export interface HasilVolHidup { hidup: boolean | null; nilai: number | null; puncak: number | null; detail: string }
/** "Volume 1 jam masih hidup" = vol 1 j ≥ `vol1jHidupPct` % puncak vol 1 j sejak lahir (as-of). ANGKA KAMI. */
export function volMasihHidup(vol: Array<number | null>, i: number, p: ParamBd): HasilVolHidup {
  const kini = vol[i] ?? null;
  let puncak: number | null = null;
  for (let k = 0; k <= i && k < vol.length; k++) { const v = vol[k] ?? null; if (v !== null && (puncak === null || v > puncak)) puncak = v; }
  if (kini === null || puncak === null || !(puncak > 0)) return { hidup: null, nilai: kini, puncak, detail: "volume 1 j tidak terukur (❔, bukan nol)" };
  const pct = (kini / puncak) * 100;
  return {
    hidup: pct >= p.vol1jHidupPct, nilai: kini, puncak,
    detail: `vol 1 j $${Math.round(kini).toLocaleString("en-US")} = ${pct.toFixed(0)} % puncak $${Math.round(puncak).toLocaleString("en-US")} (ambang ${p.vol1jHidupPct} %)`,
  };
}

// ═══════════════════════════ 5. Pola 2 — support DUA TAHAP (+3 % / −3 %) ═══════════════════════════

export interface BacaanBd { ts: number; harga: number; vol5m: number | null }
export type StatusDuaTahap = "SENTUH" | "VALID" | "BATAL" | "KADALUARSA";
export interface HasilDuaTahap {
  status: StatusDuaTahap; ts: number | null; harga: number | null;
  /** null = konfirmasi volume tidak terukur → BUKAN VALID (aturan UNKNOWN). */
  konfirmasiVol: boolean | null;
  alasan: string;
}

/** Median sederhana (dipakai baseline bar 5 menit). */
export function median(v: number[]): number | null {
  if (v.length === 0) return null;
  const a = [...v].sort((x, y) => x - y);
  return a[Math.floor(a.length / 2)]!;
}

/**
 * Mesin dua tahap MEMEBADI apa adanya `[BADI ALPHA/1995–1996, 15 Sep]`:
 *   tersentuh → **JANGAN beli** → pantulan **+3 %** = valid · jebolan **−3 %** = batal.
 * Konfirmasi volume (angka kami): `konfirmasiBar` bar 5 menit BERTURUT sesudah sentuhan dengan
 * `vol5m ≥ median vol5m` pada `konfirmasiBaselineMenit` menit SEBELUM sentuhan.
 * Konfirmasi tidak terukur → `konfirmasiVol = null` dan status TETAP `SENTUH` (bukan VALID) sampai kadaluarsa.
 * Yang lebih dulu tercapai menang; `−3 %` diperiksa lebih dulu pada bacaan yang sama (konservatif).
 */
export function evaluasiDuaTahap(hargaSentuh: number, tsSentuh: number, deret: BacaanBd[], p: ParamBd): HasilDuaTahap {
  const sesudah = deret.filter((b) => b.ts > tsSentuh).sort((a, b) => a.ts - b.ts);
  const sebelum = deret.filter((b) => b.ts <= tsSentuh && b.ts >= tsSentuh - p.konfirmasiBaselineMenit * 60e3);
  const baseline = median(sebelum.map((b) => b.vol5m).filter((v): v is number => v !== null && v > 0));
  const batasValid = hargaSentuh * (1 + p.pantulPct / 100);
  const batasBatal = hargaSentuh * (1 - p.jebolPct / 100);
  const habis = tsSentuh + p.sentuhKadaluarsaJam * 3600e3;

  let berturut = 0, adaBarTerukur = false;
  for (const b of sesudah) {
    if (b.ts > habis) break;
    if (b.harga <= batasBatal) {
      return { status: "BATAL", ts: b.ts, harga: b.harga, konfirmasiVol: null, alasan: `jebol −${p.jebolPct} % (harga ${b.harga.toPrecision(4)} ≤ ${batasBatal.toPrecision(4)})` };
    }
    if (b.vol5m !== null) {
      adaBarTerukur = true;
      if (baseline !== null && b.vol5m >= baseline) berturut++; else berturut = 0;
    }
    if (b.harga >= batasValid) {
      if (baseline === null || !adaBarTerukur) {
        return { status: "SENTUH", ts: b.ts, harga: b.harga, konfirmasiVol: null, alasan: `pantul +${p.pantulPct} % TETAPI konfirmasi volume 5 mnt ❔ tidak terukur — BUKAN valid (aturan UNKNOWN)` };
      }
      if (berturut >= p.konfirmasiBar) {
        return { status: "VALID", ts: b.ts, harga: b.harga, konfirmasiVol: true, alasan: `pantul +${p.pantulPct} % dengan ${berturut} bar ${p.konfirmasiBarMenit} mnt ≥ median baseline ($${Math.round(baseline).toLocaleString("en-US")})` };
      }
    }
  }
  const terakhir = sesudah[sesudah.length - 1];
  if (terakhir && terakhir.ts > habis) {
    return { status: "KADALUARSA", ts: habis, harga: terakhir.harga, konfirmasiVol: baseline === null ? null : berturut >= p.konfirmasiBar, alasan: `${p.sentuhKadaluarsaJam} jam sesudah sentuhan tanpa pantulan +${p.pantulPct} % maupun jebolan −${p.jebolPct} %` };
  }
  return { status: "SENTUH", ts: terakhir?.ts ?? tsSentuh, harga: terakhir?.harga ?? hargaSentuh, konfirmasiVol: baseline === null ? null : berturut >= p.konfirmasiBar, alasan: "masih menunggu pantulan/jebolan — JANGAN beli" };
}

/** Tiruan limit order mereka ("kejemput" / "antri di 30k nggak kejemput"): isi hanya bila harga ≤ pemicu + 1 %. */
export function isiTerpenuhi(hargaPemicu: number, hargaTersedia: number, p: ParamBd): boolean {
  return hargaTersedia > 0 && hargaTersedia <= hargaPemicu * (1 + p.isiMaksDiAtasPemicuPct / 100);
}

// ═══════════════════════════ 6. Exit MEREKA ═══════════════════════════

export interface MasukBd { harga: number; ts: number; tp1Selesai: boolean; horizonHabis: number }
export interface BacaanExitBd { ts: number; harga: number; mcap: number | null; vol24: number | null; liq: number | null }
export interface PutusanBd {
  aksi: "tp1" | "keluar" | null;
  porsi: number; level: number; puncak: number; hargaKini: number; trailLevel: number;
  alasan: string; detail: string;
}

/**
 * Aturan keluar MEMEBADI atas deret bacaan SEJAK MASUK (urut waktu). Murni, tanpa DB/jaringan.
 * Urutan pemeriksaan DIBEKUKAN (sama persis di backtest & produksi):
 *   (1) CL −50 % dikonfirmasi `clBacaan` bacaan, diisi pada HARGA TERBURUK →
 *   (2) likuiditas ditarik (< `liqDitarikPct` % puncak sejak masuk) →
 *   (3) churn exit vol24/MC > `churnExitVolMcKali`× →
 *   (4) TP 2× jual `tpPorsi` (sekali) →
 *   (5) moonbag trailing `moonbagTrailPct` % dari puncak (hanya sesudah TP1) →
 *   (6) horizon 7 hari.
 */
export function putusanKeluarBd(masuk: MasukBd, deret: BacaanExitBd[], kini: number, p: ParamBd): PutusanBd {
  const kosong: PutusanBd = { aksi: null, porsi: 0, level: 0, puncak: 0, hargaKini: 0, trailLevel: 0, alasan: "", detail: "belum ada bacaan" };
  const d = deret.filter((b) => b.ts >= masuk.ts && b.harga > 0).sort((a, b) => a.ts - b.ts);
  if (d.length === 0) return kosong;
  const akhir = d[d.length - 1]!;
  let puncak = masuk.harga, terburuk = masuk.harga, puncakLiq = 0;
  for (const b of d) {
    if (b.harga > puncak) puncak = b.harga;
    if (b.harga < terburuk) terburuk = b.harga;
    if (b.liq !== null && b.liq > puncakLiq) puncakLiq = b.liq;
  }
  const dasar: Omit<PutusanBd, "aksi" | "porsi" | "alasan" | "detail" | "level"> = { puncak, hargaKini: akhir.harga, trailLevel: 0 };

  // (1) CL −50 % dengan konfirmasi `clBacaan` bacaan berturut; fill di harga TERBURUK (tidak pernah di level bersih)
  const clLevel = masuk.harga * (1 - p.clPct / 100);
  let bacaanDiBawah = 0;
  for (let i = d.length - 1; i >= 0 && d.length - i <= p.clBacaan; i--) if (d[i]!.harga <= clLevel) bacaanDiBawah++;
  if (bacaanDiBawah >= p.clBacaan) {
    return { ...dasar, aksi: "keluar", porsi: 1, level: Math.min(clLevel, terburuk), alasan: "CL −50 %", detail: `${p.clBacaan} bacaan ≤ ${clLevel.toPrecision(4)} (−${p.clPct} % dari masuk); diisi pada harga terburuk ${Math.min(clLevel, terburuk).toPrecision(4)}` };
  }
  // (2) likuiditas ditarik
  if (puncakLiq > 0 && akhir.liq !== null && akhir.liq < puncakLiq * (p.liqDitarikPct / 100)) {
    return { ...dasar, aksi: "keluar", porsi: 1, level: akhir.harga, alasan: "likuiditas ditarik", detail: `likuiditas $${Math.round(akhir.liq).toLocaleString("en-US")} < ${p.liqDitarikPct} % puncak $${Math.round(puncakLiq).toLocaleString("en-US")} sejak masuk` };
  }
  // (3) churn exit vol24/MC > 20×
  if (akhir.vol24 !== null && akhir.mcap !== null && akhir.mcap > 0) {
    const k = akhir.vol24 / akhir.mcap;
    if (k > p.churnExitVolMcKali) {
      return { ...dasar, aksi: "keluar", porsi: 1, level: akhir.harga, alasan: "churn exit", detail: `vol24/MC ${k.toFixed(1)}× > ${p.churnExitVolMcKali}× (EXIT IMMEDIATE versi mereka)` };
    }
  }
  // (4) TP 2× jual 75 %
  const tpLevel = masuk.harga * p.tpKali;
  if (!masuk.tp1Selesai && puncak >= tpLevel) {
    return { ...dasar, aksi: "tp1", porsi: p.tpPorsi, level: tpLevel, alasan: `TP ${p.tpKali}×`, detail: `puncak ${puncak.toPrecision(4)} ≥ ${tpLevel.toPrecision(4)} → jual ${Math.round(p.tpPorsi * 100)} %, sisa ${Math.round((1 - p.tpPorsi) * 100)} % moonbag` };
  }
  // (5) moonbag trailing 40 % dari puncak (hanya sesudah TP1)
  if (masuk.tp1Selesai) {
    const trail = Math.max(masuk.harga, puncak * (1 - p.moonbagTrailPct / 100));
    if (akhir.harga <= trail) {
      return { ...dasar, aksi: "keluar", porsi: 1, level: Math.min(trail, akhir.harga), trailLevel: trail, alasan: "moonbag trailing", detail: `harga ${akhir.harga.toPrecision(4)} ≤ trailing ${trail.toPrecision(4)} (−${p.moonbagTrailPct} % dari puncak ${puncak.toPrecision(4)})` };
    }
    return { ...dasar, aksi: null, porsi: 0, level: 0, trailLevel: trail, alasan: "", detail: `moonbag berjalan · trailing ${trail.toPrecision(4)}` };
  }
  // (6) horizon 7 hari
  if (kini >= masuk.horizonHabis) {
    return { ...dasar, aksi: "keluar", porsi: 1, level: akhir.harga, alasan: "horizon habis", detail: `${p.horizonHari} hari sejak masuk` };
  }
  const naikPct = (akhir.harga / masuk.harga - 1) * 100;
  return { ...dasar, aksi: null, porsi: 0, level: 0, alasan: "", detail: `${naikPct >= 0 ? "+" : ""}${naikPct.toFixed(0)} % · TP ${tpLevel.toPrecision(4)} · CL ${clLevel.toPrecision(4)}` };
}

// ═══════════════════════════ 7. Pembantu DB (produksi) ═══════════════════════════

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const adaTabel = (db: Database.Database, n: string): boolean =>
  !!aman(() => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n), undefined);

export const bacaJalurBd = (db: Database.Database, tokenId: number, dari: number, sampai: number): SnapBd[] =>
  aman(() => db.prepare(
    `SELECT ts, price_usd p, liquidity_usd liq, mcap_usd mcap, holder_count hold, vol24h_usd vol24,
            ${adaKolomVol1h(db) ? "vol1h_usd vol1h" : "NULL vol1h"}
       FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts`,
  ).all(tokenId, dari, sampai) as SnapBd[], []);

const vol1hCache = new WeakMap<Database.Database, boolean>();
const adaKolomVol1h = (db: Database.Database): boolean => {
  const c = vol1hCache.get(db);
  if (c !== undefined) return c;
  const ada = aman(() => (db.prepare("PRAGMA table_info(token_snapshots)").all() as Array<{ name: string }>).some((k) => k.name === "vol1h_usd"), false);
  vol1hCache.set(db, ada);
  return ada;
};

/** Tape swap Solana (whobought) untuk `deteksiSupport` — cakupan PARSIAL, bukan tape lengkap. */
const bacaTapeBd = (db: Database.Database, ca: string, dari: number, sampai: number): TxTapeSup[] =>
  aman(() => (db.prepare(
    "SELECT ts_ms ts, wallet, lower(side) side, usd FROM wb_tape WHERE lower(token_address) = lower(?) AND ts_ms BETWEEN ? AND ? AND usd > 0 ORDER BY ts_ms LIMIT 4000",
  ).all(ca, dari, sampai) as Array<{ ts: number; wallet: string | null; side: string; usd: number }>)
    .map((r) => ({ ts: r.ts, wallet: r.wallet ?? "?", side: r.side === "sell" ? ("sell" as const) : ("buy" as const), usd: r.usd })), []);

/** `skorRug` AS-OF: baris terbaru dengan `pada ≤ kini`. Tidak pernah memakai baris yang baru dihitung belakangan. */
export function rugAsOf(db: Database.Database, tokenId: number, kini: number): Pick<HasilSkorRug, "skor" | "keras" | "komponen"> | null {
  if (!adaTabel(db, "skor_rug")) return null;
  const r = aman(() => db.prepare("SELECT skor, keras, komponen_json FROM skor_rug WHERE token_id = ? AND pada <= ? ORDER BY pada DESC LIMIT 1").get(tokenId, kini) as
    { skor: number; keras: number; komponen_json: string | null } | undefined, undefined);
  if (!r) return null;
  const komponen = aman(() => JSON.parse(r.komponen_json ?? "[]") as Array<{ ciri: string; poin: number }>, []);
  return { skor: r.skor, keras: r.keras === 1, komponen: Array.isArray(komponen) ? komponen : [] };
}

/** Top-10 % dari `tokens.security_json`/`gmgn_json` — dipakai HANYA untuk gerbang WARN (tidak pernah menolak). */
function top10Pct(tok: { security_json?: string | null; gmgn_json?: string | null } | null): number | null {
  if (!tok) return null;
  const sec = aman(() => JSON.parse(tok.security_json ?? "null") as { top10HolderPct?: number | null } | null, null);
  if (sec && typeof sec.top10HolderPct === "number" && Number.isFinite(sec.top10HolderPct)) return sec.top10HolderPct;
  const g = aman(() => JSON.parse(tok.gmgn_json ?? "null") as { top10HolderRate?: number | null } | null, null);
  if (g && typeof g.top10HolderRate === "number" && Number.isFinite(g.top10HolderRate)) return g.top10HolderRate <= 1 ? g.top10HolderRate * 100 : g.top10HolderRate;
  return null;
}

// ═══════════════════════════ 8. Semesta kandidat (sumber DICATAT) ═══════════════════════════

export interface KandidatBd { tokenId: number; chain: string; ca: string; symbol: string | null; pca: number | null; sumber: SumberKandidat[] }

/**
 * Semesta BD: Solana, umur pool ≤ 72 j, dari lima sumber (§3 dokumen studi). Sumber tiap kandidat DICATAT —
 * "dari mana token ini datang" adalah bagian dari hasil, bukan detail implementasi. Query murni DB.
 */
export function semestaBd(db: Database.Database, chain: string, kini: number, p: ParamBd, maks = 400): KandidatBd[] {
  const peta = new Map<string, Set<SumberKandidat>>();
  const tambah = (ca: string | null | undefined, s: SumberKandidat): void => {
    if (!ca) return;
    const k = ca.toLowerCase();
    const set = peta.get(k);
    if (set) set.add(s); else peta.set(k, new Set([s]));
  };
  const q = <T>(sql: string, ...a: unknown[]): T[] => aman(() => db.prepare(sql).all(...(a as never[])) as T[], []);
  const dari72 = kini - p.umurMaksJam * 3600e3;

  for (const r of q<{ address: string }>("SELECT address FROM tokens WHERE chain = ? AND first_seen_at >= ? AND first_seen_at <= ? ORDER BY first_seen_at DESC LIMIT ?", chain, dari72, kini, maks)) tambah(r.address, "baru");
  for (const r of q<{ ca: string }>("SELECT DISTINCT ca FROM dex_trending WHERE chain = ? AND ts >= ? AND ts <= ?", chain, dari72, kini)) tambah(r.ca, "trending");
  for (const r of q<{ ca: string }>("SELECT DISTINCT lower(ca) ca FROM kol_alert WHERE arah = 'beli' AND chain = ? AND pada >= ? AND pada <= ?", chain, dari72, kini)) tambah(r.ca, "kol");
  // X-SHILL RADAR mereka: ≥ 3 akun X UNIK menyebut CA dalam ≤ 72 j. Jalur "1 akun ≥ 50k follower" TIDAK dikodekan
  // (kami tidak menyimpan jumlah follower → ❔, dan ❔ tidak pernah menjadi lolos).
  {
    const akun = new Map<string, Set<string>>();
    for (const r of q<{ handle: string; ca_json: string }>("SELECT handle, ca_json FROM x_sebut WHERE waktu >= ? AND waktu <= ?", dari72, kini)) {
      const daftar = aman(() => JSON.parse(r.ca_json) as unknown, null);
      if (!Array.isArray(daftar)) continue;
      for (const ca of daftar) {
        if (typeof ca !== "string") continue;
        const k = ca.toLowerCase();
        const s = akun.get(k);
        if (s) s.add(r.handle.toLowerCase()); else akun.set(k, new Set([r.handle.toLowerCase()]));
      }
    }
    for (const [ca, s] of akun) if (s.size >= p.xSebutMinAkun) tambah(ca, "xsebut");
  }
  // Pesan MEMEBADI LIVE saja (`backfill = 0`). Riwayat backfill adalah kartu pamer look-ahead — tidak pernah sinyal.
  for (const r of q<{ ca_json: string }>("SELECT ca_json FROM badi_pesan WHERE backfill = 0 AND pada_pesan >= ? AND pada_pesan <= ? AND ca_json IS NOT NULL", dari72, kini)) {
    const daftar = aman(() => JSON.parse(r.ca_json) as unknown, null);
    if (Array.isArray(daftar)) for (const ca of daftar) if (typeof ca === "string") tambah(ca, "badi");
  }

  const qTok = db.prepare("SELECT id, chain, address, symbol, pair_created_at pca, first_seen_at fsa FROM tokens WHERE chain = ? AND lower(address) = ? LIMIT 1");
  const out: KandidatBd[] = [];
  for (const [ca, sumber] of peta) {
    const t = aman(() => qTok.get(chain, ca) as { id: number; chain: string; address: string; symbol: string | null; pca: number | null; fsa: number | null } | undefined, undefined);
    if (!t) continue;
    const lahir = t.pca ?? t.fsa;
    if (lahir === null || kini - lahir > p.umurMaksJam * 3600e3) continue;
    out.push({ tokenId: t.id, chain: t.chain, ca: t.address, symbol: t.symbol, pca: lahir, sumber: [...sumber] });
    if (out.length >= maks) break;
  }
  return out;
}

// ═══════════════════════════ 9. Kartu ═══════════════════════════

const KV_KARTU_BD = "bd_kartu_jam";
const uang = (n: number | null): string => (n === null ? "?" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)} jt` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}k` : `$${n.toFixed(0)}`);
export const VONIS_BD_KV = "bd_vonis_backtest";
/**
 * Vonis backtest yang WAJIB muncul di kartu pertama (docs/riset/hasil-bd.md, dijalankan SESUDAH pra-registrasi).
 * Angka ini TIDAK dipakai untuk menyetel ulang ambang BD-2 — ia hanya diumumkan apa adanya.
 */
export const VONIS_BD =
  "⚠️ Vonis backtest BD: **BELUM CUKUP DATA** (docs/riset/hasil-bd.md, 15 hari, biaya quote nyata). Dari 367 token " +
  "semesta hanya 18 (6,7 %) lolos 8/8 gerbang — 44,4 % REJECT (marketcap_range 42,5 %) dan 48,9 % UNKNOWN " +
  "(renounced/extensions/rugcheck tanpa baris skor_rug as-of). Corong entry: 20 sentuhan zona → 3 VALID (+3 %), " +
  "15 BATAL (−3 %), 2 kadaluarsa; hanya n 2 entry terisi pada aturan BEKU (n 3 bila UNKNOWN diizinkan) — jauh di " +
  "bawah 30, jadi TIDAK ADA klaim untung/rugi. Yang sudah terlihat: kontrol 'dip tanpa 2 tahap' (beli saat sentuh, " +
  "n 39) paruh kedua −$60 dan skenario stres −$245; kontrol '2 tahap tanpa syarat dip' (n 21) −$259 dengan 0/4 " +
  "exit tetangga positif. Paper saja, bukan perintah beli.";
/** Vonis efektif: kv bisa menimpa (mis. sesudah backtest ulang), default = `VONIS_BD`. */
export const vonisBacktestBd = (): string => kvGet(VONIS_BD_KV) ?? VONIS_BD;

function kirimKartuBd(teks: string, now: number, p: ParamBd): boolean {
  const lalu = kvGetJson<number[]>(KV_KARTU_BD, []).filter((t) => now - t < 3_600_000);
  if (lalu.length >= p.maksKartuPerJam) return false;
  notifySinyal(teks);
  kvSetJson(KV_KARTU_BD, [...lalu, now]);
  return true;
}

export interface FaktaKartuBd {
  symbol: string | null; chain: string; ca: string;
  mcap: number | null; liq: number | null; dipPct: number | null; ath: number | null; harga: number | null;
  zonaLo: number | null; zonaHi: number | null; zonaSkor: number | null; zonaSumber: string;
  gerbang: HasilGerbang; sumber: SumberKandidat[]; volDetail: string;
}

/** Kartu BD — tiap kartu memuat CA penuh, MC, likuiditas, dip %, zona, gerbang lolos/❔, dan sumber kandidat. */
export function kartuBd(jenis: "PANTAU" | "SENTUH" | "VALID" | "BATAL" | "TP" | "KELUAR", f: FaktaKartuBd, baris: string[], sertakanVonis: boolean): string {
  const judul: Record<typeof jenis, string> = {
    PANTAU: "🟡 BD PANTAU — lolos gerbang, menunggu dip",
    SENTUH: "🟠 BD SENTUH SUPPORT — jangan beli dulu",
    VALID: "🟢 BD VALID (+3 %)",
    BATAL: "⚪ BD BATAL (−3 %)",
    TP: "🎯 BD TP",
    KELUAR: "🔴 BD KELUAR",
  };
  const unknown = f.gerbang.baris.filter((b) => b.vonis === "unknown").map((b) => b.nama);
  return [
    `${judul[jenis]} · $${f.symbol ?? "?"} (${f.chain.toUpperCase()}) — eksperimen paper, BUKAN perintah beli`,
    `MC ${uang(f.mcap)} · likuiditas ${uang(f.liq)} · dip ${f.dipPct === null ? "❔" : `${f.dipPct.toFixed(0)} %`} dari ATH teramati ${f.ath === null ? "?" : f.ath.toPrecision(4)}`,
    `Zona ${f.zonaLo === null ? "❔" : `${f.zonaLo.toPrecision(4)}–${(f.zonaHi ?? f.zonaLo).toPrecision(4)}`} (${f.zonaSumber}${f.zonaSkor === null ? "" : `, skor ${f.zonaSkor}`})`,
    `Gerbang fast (skor kepatuhan ${f.gerbang.skorKepatuhanPct} %): ${f.gerbang.ringkas}`,
    unknown.length ? `❔ tidak terukur: ${unknown.join(", ")} — dicatat sebagai UNKNOWN, tidak pernah dibaca sebagai lolos` : `Semua gerbang terukur`,
    `${f.volDetail}`,
    `Sumber kandidat: ${f.sumber.join(" + ")}`,
    ...baris,
    `Aturan ${VERSI_ATURAN_BD} (alur MEMEBADI apa adanya) · docs/riset/RANCANGAN-BD.md`,
    ...(sertakanVonis ? [vonisBacktestBd()] : []),
    // `notifySinyal` mengirim dengan parse_mode Markdown (telegram/bot.ts), jadi CA dibungkus BACKTICK —
    // padanan <code> di jalur ini; <code> literal justru akan tercetak apa adanya dan CA tidak bisa disalin.
    `CA (ketuk untuk salin):\n\`${f.ca}\``,
    `https://gmgn.ai/sol/token/${REF_GMGN}_${f.ca}`,
  ].join("\n");
}

// ═══════════════════════════ 10. Ledger BD (bd_kandidat / bd_transisi) ═══════════════════════════

export interface BarisBd {
  id: number; kunci: string; pada: number; chain: string; ca: string; token_id: number | null; symbol: string | null;
  sumber: string; state: StateBd; alasan: string | null; state_pada: number;
  gerbang_vonis: string | null; gerbang_json: string | null; skor_kepatuhan: number | null;
  n_gagal: number | null; n_unknown: number | null;
  mcap_usd: number | null; liq_usd: number | null; umur_jam: number | null;
  ath_harga: number | null; dip_pct: number | null;
  vol1j_usd: number | null; vol1j_puncak: number | null; vol_sumber: string | null;
  zona_lo: number | null; zona_hi: number | null; zona_skor: number | null; zona_sumber: string | null;
  sentuh_pada: number | null; sentuh_harga: number | null;
  valid_pada: number | null; valid_harga: number | null; konfirmasi_vol: string | null;
  entry_pada: number | null; entry_harga: number | null; pos_id: number | null; percobaan_id: number | null;
  keluar_pada: number | null; keluar_alasan: string | null;
  horizon_habis: number; versi_aturan: string; kartu: number;
}

export const emberBd = (pada: number, jam: number): number => Math.floor(pada / (jam * 3600e3)) * (jam * 3600e3);

/**
 * Simpan satu kandidat baru (idempoten per kunci `chain|ca|ember`). Diekspor supaya SQL-nya benar-benar diuji:
 * seluruh tulisan BD dibungkus `aman()` sehingga query yang salah akan GAGAL DIAM-DIAM di produksi.
 */
export function simpanKandidatBd(db: Database.Database, c: KandidatBd, now: number, p: ParamBd): number | null {
  const kunci = `${c.chain}|${c.ca.toLowerCase()}|${emberBd(now, p.dedupJam)}`;
  if (aman(() => db.prepare("SELECT 1 FROM bd_kandidat WHERE kunci = ?").get(kunci), undefined)) return null;
  const umurJam = c.pca !== null ? (now - c.pca) / 3600e3 : 0;
  return aman(() => {
    const r = db.prepare(
      `INSERT OR IGNORE INTO bd_kandidat (kunci, pada, chain, ca, token_id, symbol, sumber, state, alasan, state_pada, umur_jam, horizon_habis, versi_aturan)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PANTAU', 'kandidat baru — menunggu gerbang', ?, ?, ?, ?)`,
    ).run(kunci, now, c.chain, c.ca, c.tokenId, c.symbol, c.sumber.join("+"), now, umurJam, now + p.umurMaksJam * 3600e3, p.versiAturan);
    return r.changes > 0 ? Number(r.lastInsertRowid) : null;
  }, null);
}

/** Kandidat yang masih hidup, paling lama tidak dilayani lebih dulu (antrean berputar, bounded). */
export const kandidatAktifBd = (db: Database.Database, limit: number): BarisBd[] =>
  aman(() => db.prepare(
    "SELECT * FROM bd_kandidat WHERE state NOT IN ('TOLAK','BATAL','KADALUARSA','KELUAR','ENTRY') ORDER BY state_pada ASC LIMIT ?",
  ).all(limit) as BarisBd[], []);

export function transisiBd(db: Database.Database, k: BarisBd, ke: StateBd, alasan: string, now: number, input: unknown, cakupan: string, p: ParamBd): void {
  if (k.state !== ke) {
    aman(() => db.prepare("INSERT INTO bd_transisi (pada, kandidat_id, dari, ke, alasan, input_json, cakupan, versi_aturan) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(now, k.id, k.state, ke, alasan.slice(0, 600), JSON.stringify(input ?? null).slice(0, 4000), cakupan, p.versiAturan), undefined);
  }
  aman(() => db.prepare("UPDATE bd_kandidat SET state = ?, alasan = ?, state_pada = ? WHERE id = ?").run(ke, alasan.slice(0, 600), now, k.id), undefined);
  k.state = ke;
}

/** Catat kandidat BD ke shadow ledger `observasi_ledger` (varian BD). UNKNOWN → status `observasi`, bukan lolos. */
export function rekamObservasiBd(k: BarisBd, g: HasilGerbang, harga: number | null, quotePada: number | null, now: number, kartu: boolean, posisi: boolean, catatan: string): void {
  const wajibUnknown = g.baris.filter((b) => b.wajib && b.vonis === "unknown").map((b) => `${b.nama} (❔ ${b.detail})`);
  catatObservasi({
    varian: "BD", aturan: "BD_DIP2TAHAP", pada: now,
    chain: k.chain, ca: k.ca, tokenId: k.token_id, symbol: k.symbol,
    status: g.vonis === "REJECT" ? "ditolak" : g.vonis === "UNKNOWN" ? "observasi" : k.state === "ENTRY" || k.state === "VALID" ? "lulus" : "observasi",
    missingRequired: wajibUnknown,
    hilang: harga !== null && harga > 0 ? [] : ["harga"],
    alasan: `${g.alasan} · ${catatan}`.slice(0, 1000),
    observedScore: g.skorKepatuhanPct, observedMax: 100,
    coverage: g.baris.length ? (g.baris.length - g.baris.filter((b) => b.vonis === "unknown").length) / g.baris.length : null,
    entryHarga: harga, entrySumber: "token_snapshots (harga as-of)",
    quotePada, pemicuPada: now, alertDilihatPada: null,
    horizonJam: HORIZON_BEKU.BD,
    invalidasiHarga: harga !== null ? harga * (1 - 50 / 100) : null,
    tp1Harga: harga !== null ? harga * 2 : null, tp2Harga: null,
    kartuDikirim: kartu, posisiDibuka: posisi,
    catatan: `sumber ${k.sumber} · state ${k.state} · dip ${k.dip_pct === null ? "?" : `${k.dip_pct.toFixed(0)} %`} · vol ${k.vol_sumber ?? "?"}`,
  });
}

// ═══════════════════════════ 11. Posisi paper & exit ═══════════════════════════

const posisiBd = (): PositionRow[] => listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === KODE_BD);

interface MasukPosBd { kandidatId: number; tokenId: number; chain: string; harga: number; ts: number; horizonHabis: number; modal: number }

function jualBd(pos: PositionRow, harga: number, porsi: number, alasan: string): boolean {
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

/** Pantau exit posisi BD terbuka dengan aturan MEREKA (lengan `mereka`). */
export function pantauExitBd(db: Database.Database, now: number, p: ParamBd): { tp1: number; keluar: number } {
  const ring = { tp1: 0, keluar: 0 };
  for (const pos of posisiBd()) {
    const m = kvGetJson<MasukPosBd | null>(`bd_masuk_${pos.id}`, null);
    if (!m || !(m.harga > 0)) continue;
    const s = bacaJalurBd(db, m.tokenId, m.ts, now);
    if (s.length === 0) continue;
    const deret: BacaanExitBd[] = s.map((r) => ({ ts: r.ts, harga: r.p, mcap: r.mcap, vol24: r.vol24, liq: r.liq }));
    const tp1Selesai = kvGet(`bd_tp1_${pos.id}`) !== null;
    const k = putusanKeluarBd({ harga: m.harga, ts: m.ts, tp1Selesai, horizonHabis: m.horizonHabis }, deret, now, p);
    const token = getTokenById(m.tokenId);
    if (k.aksi === "tp1") {
      const harga = fillTpPaper(k.level, k.puncak, k.hargaKini);
      if (harga === null) continue;
      jualBd(pos, harga, p.tpPorsi, `BD TP ${p.tpKali}×`);
      kvSet(`bd_tp1_${pos.id}`, String(now));
      ring.tp1++;
      aman(() => db.prepare("UPDATE bd_kandidat SET alasan = ? WHERE id = ?").run(`TP ${p.tpKali}× terisi — moonbag ${Math.round((1 - p.tpPorsi) * 100)} % berjalan`, m.kandidatId), undefined);
      kirimKartuBd([
        `🎯 BD TP ${p.tpKali}× · $${token?.symbol ?? "?"} (${m.chain.toUpperCase()}) — eksperimen paper`,
        k.detail,
        `Sisa ${Math.round((1 - p.tpPorsi) * 100)} % moonbag dengan trailing ${p.moonbagTrailPct} % dari puncak (angka kami).`,
        `Posisi paper #${pos.id} · aturan ${VERSI_ATURAN_BD}`,
        `CA (ketuk untuk salin):\n\`${token?.address ?? "?"}\``,
      ].join("\n"), now, p);
      continue;
    }
    if (k.aksi === null) {
      if (tp1Selesai && k.trailLevel > 0) {
        const kini = getPosition(pos.id);
        if (kini && (kini.sl_price === null || k.trailLevel > kini.sl_price)) updatePositionSl(pos.id, k.trailLevel);
      }
      continue;
    }
    if (jualBd(pos, k.level > 0 ? k.level : k.hargaKini, 1, `BD keluar — ${k.alasan}`)) {
      ring.keluar++;
      aman(() => db.prepare("UPDATE bd_kandidat SET state = 'KELUAR', keluar_pada = ?, keluar_alasan = ?, state_pada = ? WHERE id = ?")
        .run(now, `${k.alasan}: ${k.detail}`.slice(0, 600), now, m.kandidatId), undefined);
      const pnlPct = ((k.level > 0 ? k.level : k.hargaKini) / m.harga - 1) * 100;
      kirimKartuBd([
        `🔴 BD KELUAR · $${token?.symbol ?? "?"} (${m.chain.toUpperCase()}) — **${k.alasan}**`,
        k.detail,
        `Posisi paper #${pos.id} ditutup pada ${pnlPct >= 0 ? "+" : ""}${pnlPct.toFixed(1)} % (sebelum ongkos paper).`,
        `CA (ketuk untuk salin):\n\`${token?.address ?? "?"}\``,
      ].join("\n"), now, p);
      logger.info(`BD #${pos.id}: keluar — ${k.alasan} (${pnlPct.toFixed(1)} %)`);
    }
  }
  return ring;
}

// ═══════════════════════════ 12. Mesin state per kandidat ═══════════════════════════

function rencanaBd(modal: number, harga: number, horizonHabis: number, now: number, teks: string, p: ParamBd): TradePlan {
  return {
    capitalUsd: modal,
    rungs: [{ label: "UJI_BD", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    // SL NYATA = CL −50 % mereka, dijalankan `pantauExitBd` dengan konfirmasi 2 bacaan & fill di harga terburuk.
    slPct: p.clPct, slStrukturalPrice: harga * (1 - p.clPct / 100),
    tps: [], trailingPct: null,
    expiresAtMs: now + 3600e3, hargaSaatRencana: harga,
    catatan: [
      `Varian BD (${VERSI_ATURAN_BD}, alur MEMEBADI apa adanya, docs/riset/RANCANGAN-BD.md). ${teks} ` +
      `Exit MEREKA: TP ${p.tpKali}× jual ${Math.round(p.tpPorsi * 100)} %, moonbag ${Math.round((1 - p.tpPorsi) * 100)} % trailing ${p.moonbagTrailPct} %, ` +
      `CL −${p.clPct} % (${p.clBacaan} bacaan, harga terburuk), churn exit vol24/MC > ${p.churnExitVolMcKali}×, likuiditas < ${p.liqDitarikPct} % puncak, horizon ${p.horizonHari} hari. ` +
      `TANPA AVERAGING. EKSPERIMEN paper: BD tidak ada di pt.varianGerbang.`,
    ],
  };
}

export interface RingkasTickBd { baru: number; dievaluasi: number; tolak: number; observasi: number; dip: number; sentuh: number; valid: number; batal: number; masuk: number; noFill: number; tp1: number; keluar: number }

async function cobaMasukBd(db: Database.Database, k: BarisBd, harga: number, pemicuTs: number, now: number, teks: string, f: FaktaKartuBd, p: ParamBd, ring: RingkasTickBd): Promise<void> {
  const permintaan = (lengan: Lengan): PermintaanEntry => ({
    varian: KODE_BD, lengan, exit: "dip2tahap", sumber: SUMBER_BD, chain: k.chain, ca: k.ca, symbol: k.symbol,
    aturanUsd: p.modalUsd, pada: now, peluangRef: `bd_kandidat:${k.id}`,
    quote: { harga, pada: pemicuTs, latensiMs: now - pemicuTs },
  });
  const catatDua = (status: StatusPercobaan, alasan: string): void => { for (const l of LENGAN_BD) catatPercobaan(permintaan(l), status, alasan); };

  if (now - pemicuTs > p.ttlDetik * 1000) {
    catatDua("expired", `TTL masuk ${p.ttlDetik} dtk lewat (pemicu ${Math.round((now - pemicuTs) / 1000)} dtk lalu)`);
    transisiBd(db, k, "BATAL", `no_fill: TTL masuk ${p.ttlDetik} dtk lewat`, now, { harga, pemicuTs }, "snapshot", p);
    ring.noFill++;
    return;
  }
  // TIRUAN LIMIT ORDER MEREKA: "kejemput" hanya bila harga ≤ pemicu + 1 %. Gagal isi DICATAT, bukan dibuang.
  if (!isiTerpenuhi(k.valid_harga ?? harga, harga, p)) {
    catatDua("no_quote", `limit tidak kejemput: harga ${harga.toPrecision(4)} > pemicu + ${p.isiMaksDiAtasPemicuPct} %`);
    transisiBd(db, k, "BATAL", `no_fill: limit tidak kejemput (harga ${harga.toPrecision(4)} > pemicu +${p.isiMaksDiAtasPemicuPct} %)`, now, { harga, pemicu: k.valid_harga }, "snapshot", p);
    ring.noFill++;
    return;
  }
  const terbuka = posisiBd().length;
  if (terbuka >= p.maksPosisiTerbuka) {
    catatDua("slot_penuh", `slot paper BD penuh (${terbuka}/${p.maksPosisiTerbuka})`);
    ring.noFill++;
    return;
  }
  // Gerbang rekening $40 pada kebijakan `BD:mereka:dip2tahap`; lengan `pw` memakai ENTRY yang sama dan direplay offline.
  const izin = mintaEntry(permintaan("mereka"));
  catatPercobaan(permintaan("pw"), izin.boleh ? "skipped" : izin.status,
    izin.boleh ? "entry & ukuran sama dengan BD:mereka; exit pw direplay offline (belum punya posisi paper sendiri)" : izin.alasan);
  if (!izin.boleh) { ring.noFill++; return; }

  const token = k.token_id !== null ? getTokenById(k.token_id) : null;
  if (!token) { batalkanEntry(izin.id, "error", "token tidak dikenal", now); ring.noFill++; return; }
  const pos = await bukaPosisiUji(token, rencanaBd(p.modalUsd, harga, k.horizon_habis, now, teks, p), KODE_BD);
  if (!pos) {
    batalkanEntry(izin.id, "no_quote", "bukaPosisiUji menolak (harga tidak segar / penjaga harga / pajak)", now);
    transisiBd(db, k, "BATAL", "no_fill: bukaPosisiUji menolak", now, { harga }, "snapshot", p);
    ring.noFill++;
    return;
  }
  const hargaMasuk = (pos.avg_entry_price ?? 0) > 0 ? pos.avg_entry_price! : harga;
  daftarkanPosisi(izin.id, pos.id, {
    hargaFill: hargaMasuk, investedUsd: pos.invested_usd || p.modalUsd,
    chain: k.chain, liqUsd: token.liquidity_usd ?? null, pairAddress: token.pair_address ?? null, tokenId: k.token_id,
  }, now);
  kvSetJson(`uji_posisi_${pos.id}`, { kode: KODE_BD, timeStopMenit: Math.max(1, Math.round((k.horizon_habis - now) / 60e3)), minNaikPct: 1e9, trailingSetelahTp: 0, lantaiProfitPct: 0 });
  kvSetJson(`bd_masuk_${pos.id}`, { kandidatId: k.id, tokenId: k.token_id!, chain: k.chain, harga: hargaMasuk, ts: now, horizonHabis: k.horizon_habis, modal: p.modalUsd } satisfies MasukPosBd);
  aman(() => db.prepare("UPDATE bd_kandidat SET entry_pada = ?, entry_harga = ?, pos_id = ?, percobaan_id = ? WHERE id = ?").run(now, hargaMasuk, pos.id, izin.id, k.id), undefined);
  transisiBd(db, k, "ENTRY", `masuk ${hargaMasuk.toPrecision(4)} — ${teks}`, now, { harga: hargaMasuk, pemicuTs }, "snapshot", p);
  ring.masuk++;
  const pertama = kvGet("bd_kartu_pertama") === null;
  if (pertama) kvSet("bd_kartu_pertama", String(now));
  if (kirimKartuBd(kartuBd("VALID", f, [
    `Masuk ${hargaMasuk.toPrecision(4)} (limit ditiru: isi hanya bila ≤ pemicu ${(k.valid_harga ?? harga).toPrecision(4)} + ${p.isiMaksDiAtasPemicuPct} %)`,
    teks,
    `Exit MEREKA: TP ${p.tpKali}× jual ${Math.round(p.tpPorsi * 100)} % · moonbag ${Math.round((1 - p.tpPorsi) * 100)} % trailing ${p.moonbagTrailPct} % · CL −${p.clPct} % (${p.clBacaan} bacaan) · churn > ${p.churnExitVolMcKali}× · horizon ${p.horizonHari} hari`,
    `Posisi paper BD #${pos.id} $${p.modalUsd} (uji berjalan, BUKAN perintah beli)`,
  ], pertama), now, p)) aman(() => db.prepare("UPDATE bd_kandidat SET kartu = kartu + 1 WHERE id = ?").run(k.id), undefined);
  rekamObservasiBd(k, f.gerbang, hargaMasuk, pemicuTs, now, true, true, teks);
  logger.info(`BD: posisi #${pos.id} $${k.symbol ?? "?"} (${k.chain}) — ${teks}`);
}

async function evaluasiKandidatBd(db: Database.Database, k: BarisBd, now: number, p: ParamBd, ring: RingkasTickBd): Promise<void> {
  ring.dievaluasi++;
  if (k.token_id === null) { transisiBd(db, k, "TOLAK", "token tidak dikenal", now, null, "tokens", p); ring.tolak++; return; }
  if (now >= k.horizon_habis && k.state !== "ENTRY") { transisiBd(db, k, "KADALUARSA", "horizon kandidat habis tanpa entry", now, null, "-", p); return; }

  const lahir = k.pada - (k.umur_jam ?? 0) * 3600e3;
  const s = bacaJalurBd(db, k.token_id, Math.min(lahir, now - p.barJam * 3600e3), now);
  if (s.length < 8) { transisiBd(db, k, "OBSERVASI", `jalur harga terlalu tipis (${s.length} titik) — UNKNOWN, bukan lolos`, now, { nSnap: s.length }, "snapshot tipis", p); ring.observasi++; return; }
  const akhir = s[s.length - 1]!;
  const tok = k.token_id !== null ? aman(() => db.prepare("SELECT security_json, gmgn_json FROM tokens WHERE id = ?").get(k.token_id) as { security_json: string | null; gmgn_json: string | null } | undefined, undefined) : undefined;

  // ── gerbang fast (8) ──
  const vol1j = volIntervalDari(s, lahir, 3_600_000);
  const g = gerbangBd({
    mcapUsd: akhir.mcap, liqUsd: akhir.liq, vol24Usd: akhir.vol24, holder: akhir.hold,
    swapPerJam: null,                                  // Solana produksi tidak punya tape swap penuh → ❔ (limb OR)
    top10Pct: top10Pct(tok ?? null),
    rug: rugAsOf(db, k.token_id, now),
  }, p);
  const dip = hitungDip(s.map((r) => ({ ts: r.ts, p: r.p })), now, p);
  const vh = volMasihHidup(vol1j.nilai, s.length - 1, p);
  const f: FaktaKartuBd = {
    symbol: k.symbol, chain: k.chain, ca: k.ca, mcap: akhir.mcap, liq: akhir.liq,
    dipPct: dip.dipPct, ath: dip.ath, harga: akhir.p,
    zonaLo: k.zona_lo, zonaHi: k.zona_hi, zonaSkor: k.zona_skor, zonaSumber: k.zona_sumber ?? "belum ada",
    gerbang: g, sumber: k.sumber.split("+") as SumberKandidat[], volDetail: `Volume: ${vh.detail} (sumber ${vol1j.sumber})`,
  };
  aman(() => db.prepare(
    `UPDATE bd_kandidat SET gerbang_vonis = ?, gerbang_json = ?, skor_kepatuhan = ?, n_gagal = ?, n_unknown = ?,
       mcap_usd = ?, liq_usd = ?, ath_harga = ?, dip_pct = ?, vol1j_usd = ?, vol1j_puncak = ?, vol_sumber = ? WHERE id = ?`,
  ).run(g.vonis, JSON.stringify(g.baris).slice(0, 4000), g.skorKepatuhanPct, g.nGagal, g.nUnknown,
    akhir.mcap, akhir.liq, dip.ath, dip.dipPct, vh.nilai, vh.puncak, vol1j.sumber, k.id), undefined);

  if (g.vonis === "REJECT") {
    transisiBd(db, k, "TOLAK", g.alasan, now, { gerbang: g.baris }, vol1j.sumber, p);
    rekamObservasiBd(k, g, akhir.p, akhir.ts, now, false, false, "REJECT gerbang fast");
    ring.tolak++;
    return;
  }
  if (g.vonis === "UNKNOWN") {
    transisiBd(db, k, "OBSERVASI", g.alasan, now, { gerbang: g.baris }, vol1j.sumber, p);
    rekamObservasiBd(k, g, akhir.p, akhir.ts, now, false, false, "UNKNOWN gerbang wajib — tidak boleh entry");
    ring.observasi++;
    return;
  }

  // ── sudah punya sentuhan? lanjutkan mesin dua tahap ──
  if (k.state === "SENTUH" && k.sentuh_pada !== null && k.sentuh_harga !== null) {
    const vol5 = volIntervalDari(s, lahir, p.konfirmasiBarMenit * 60e3);
    const deret: BacaanBd[] = s.map((r, i) => ({ ts: r.ts, harga: r.p, vol5m: vol5.nilai[i] ?? null }));
    const h = evaluasiDuaTahap(k.sentuh_harga, k.sentuh_pada, deret, p);
    if (h.status === "BATAL") {
      transisiBd(db, k, "BATAL", h.alasan, now, h, vol5.sumber, p);
      ring.batal++;
      if (kirimKartuBd(kartuBd("BATAL", f, [h.alasan, `Sentuhan ${k.sentuh_harga.toPrecision(4)} pada ${new Date(k.sentuh_pada).toISOString().slice(11, 16)} UTC → rencana DIBATALKAN, tidak ada averaging.`], false), now, p)) {
        aman(() => db.prepare("UPDATE bd_kandidat SET kartu = kartu + 1 WHERE id = ?").run(k.id), undefined);
      }
      rekamObservasiBd(k, g, akhir.p, akhir.ts, now, true, false, `dua tahap BATAL: ${h.alasan}`);
      return;
    }
    if (h.status === "KADALUARSA") {
      transisiBd(db, k, "KADALUARSA", h.alasan, now, h, vol5.sumber, p);
      rekamObservasiBd(k, g, akhir.p, akhir.ts, now, false, false, `dua tahap KADALUARSA: ${h.alasan}`);
      return;
    }
    if (h.status === "VALID" && h.harga !== null && h.ts !== null) {
      aman(() => db.prepare("UPDATE bd_kandidat SET valid_pada = ?, valid_harga = ?, konfirmasi_vol = ? WHERE id = ?").run(h.ts, h.harga, "ya", k.id), undefined);
      k.valid_harga = h.harga;
      transisiBd(db, k, "VALID", h.alasan, now, h, vol5.sumber, p);
      ring.valid++;
      await cobaMasukBd(db, k, akhir.p, h.ts, now, `dip ${dip.dipPct?.toFixed(0)} % dari ATH · ${h.alasan}`, f, p, ring);
      return;
    }
    // masih SENTUH (termasuk kasus "pantul +3 % tetapi konfirmasi volume ❔")
    aman(() => db.prepare("UPDATE bd_kandidat SET konfirmasi_vol = ?, alasan = ? WHERE id = ?").run(h.konfirmasiVol === null ? "unknown" : h.konfirmasiVol ? "ya" : "tidak", h.alasan.slice(0, 600), k.id), undefined);
    if (h.konfirmasiVol === null) rekamObservasiBd(k, g, akhir.p, akhir.ts, now, false, false, `dua tahap menunggu; ${h.alasan}`);
    return;
  }

  // ── Pola 1: dip 50–80 % + volume 1 jam hidup ──
  if (dip.batal) { transisiBd(db, k, "BATAL", dip.alasan, now, dip, vol1j.sumber, p); ring.batal++; return; }
  if (!dip.lolos) {
    if (k.state !== "PANTAU") transisiBd(db, k, "PANTAU", `lolos gerbang; ${dip.alasan}`, now, dip, vol1j.sumber, p);
    if (k.kartu === 0) {
      const pertama = kvGet("bd_kartu_pertama") === null;
      if (pertama) kvSet("bd_kartu_pertama", String(now));
      if (kirimKartuBd(kartuBd("PANTAU", f, [dip.alasan, `Menunggu dip ${p.dipMinPct}–${p.dipMaksPct} % dari ATH teramati + volume 1 j masih hidup.`], pertama), now, p)) {
        aman(() => db.prepare("UPDATE bd_kandidat SET kartu = kartu + 1 WHERE id = ?").run(k.id), undefined);
        rekamObservasiBd(k, g, akhir.p, akhir.ts, now, true, false, "PANTAU — lolos gerbang, menunggu dip");
      }
    }
    return;
  }
  if (vh.hidup !== true) {
    transisiBd(db, k, "OBSERVASI", vh.hidup === null ? `dip ${dip.dipPct?.toFixed(0)} % TETAPI volume 1 j ❔ tidak terukur — UNKNOWN` : `dip ${dip.dipPct?.toFixed(0)} % tetapi volume 1 j mati: ${vh.detail}`, now, vh, vol1j.sumber, p);
    ring.observasi++;
    rekamObservasiBd(k, g, akhir.p, akhir.ts, now, false, false, `dip lolos, volume ${vh.hidup === null ? "UNKNOWN" : "mati"}`);
    return;
  }
  ring.dip++;

  // ── Pola 2 tahap 1: zona support valid (atau low dip as-of sebagai pengganti, DITANDAI) ──
  const bar: BarHarga[] = s.filter((r) => r.ts >= now - p.barJam * 3600e3).map((r) => ({ ts: r.ts, harga: r.p, vol: null }));
  const tape = bacaTapeBd(db, k.ca, now - p.barJam * 3600e3, now);
  const sup = deteksiSupport(bar, tape, now, { invalidasiPct: 3 });
  const z: ZonaSupport | null = zonaAktif(sup, p.supportMinSkor, p.supportTolPct);
  const zonaLo = z ? z.lo : dip.lowSejakAth;
  const zonaHi = z ? z.hi : dip.lowSejakAth;
  const zonaSumber = z ? "support" : "lowDip";
  if (zonaLo === null || !(zonaLo > 0)) {
    transisiBd(db, k, "OBSERVASI", "tidak ada zona support valid maupun low dip as-of — UNKNOWN", now, { nZona: sup.zona.length }, vol1j.sumber, p);
    ring.observasi++;
    return;
  }
  const tersentuh = akhir.p <= (zonaHi ?? zonaLo) * (1 + p.supportTolPct / 100);
  f.zonaLo = zonaLo; f.zonaHi = zonaHi; f.zonaSkor = z?.skor ?? null; f.zonaSumber = zonaSumber;
  aman(() => db.prepare("UPDATE bd_kandidat SET zona_lo = ?, zona_hi = ?, zona_skor = ?, zona_sumber = ? WHERE id = ?").run(zonaLo, zonaHi, z?.skor ?? null, zonaSumber, k.id), undefined);
  if (!tersentuh) {
    if (k.state !== "DIP") transisiBd(db, k, "DIP", `dip ${dip.dipPct?.toFixed(0)} % & volume hidup; menunggu harga menyentuh zona ${zonaLo.toPrecision(4)} (${zonaSumber})`, now, { dip, zonaLo }, vol1j.sumber, p);
    return;
  }
  aman(() => db.prepare("UPDATE bd_kandidat SET sentuh_pada = ?, sentuh_harga = ? WHERE id = ?").run(akhir.ts, akhir.p, k.id), undefined);
  k.sentuh_pada = akhir.ts; k.sentuh_harga = akhir.p;
  transisiBd(db, k, "SENTUH", `zona tersentuh pada ${akhir.p.toPrecision(4)} (${zonaSumber}) — JANGAN beli, tunggu +${p.pantulPct} % / −${p.jebolPct} %`, now, { harga: akhir.p, zonaLo, zonaSumber }, vol1j.sumber, p);
  ring.sentuh++;
  if (kirimKartuBd(kartuBd("SENTUH", f, [
    `Tersentuh ${akhir.p.toPrecision(4)} — **JANGAN beli sekarang** (aturan mereka: tunggu pantulan +${p.pantulPct} % dengan konfirmasi volume ${p.konfirmasiBar} bar ${p.konfirmasiBarMenit} mnt, atau batal bila jebol −${p.jebolPct} %).`,
    `${dip.alasan} · ${vh.detail}`,
  ], false), now, p)) {
    aman(() => db.prepare("UPDATE bd_kandidat SET kartu = kartu + 1 WHERE id = ?").run(k.id), undefined);
  }
  rekamObservasiBd(k, g, akhir.p, akhir.ts, now, true, false, "SENTUH tahap 1 — belum boleh beli");
}

// ═══════════════════════════ 13. Job ═══════════════════════════

const jeda = (): Promise<void> => new Promise((r) => { setImmediate(r); });
let jalanBd = false;

/**
 * Job 60 detik BD. RINGAN dan BOUNDED (server 1 core): kandidat baru dibatasi `maksKandidatBaruPerTick`, evaluasi
 * dibatasi `maksEvalPerTick`, dan `setImmediate` dipanggil tiap 5 kandidat supaya event loop tidak kelaparan.
 * Satu-satunya jaringan ada di `bukaPosisiUji` (penyegaran harga masuk).
 */
export async function bdTick(): Promise<RingkasTickBd | null> {
  const cfg = getConfig();
  if (!cfg.bd.aktif || jalanBd) return null;
  jalanBd = true;
  const ring: RingkasTickBd = { baru: 0, dievaluasi: 0, tolak: 0, observasi: 0, dip: 0, sentuh: 0, valid: 0, batal: 0, masuk: 0, noFill: 0, tp1: 0, keluar: 0 };
  try {
    const db = getDb();
    if (!adaTabel(db, "bd_kandidat")) return null;
    const p = paramBd();
    const now = Date.now();
    daftarSumber(SUMBER_BD, p.umurMaksJam * 3600e3, "varian BD (alur MEMEBADI) — pengamatan mulai saat sumber didaftarkan");
    denyutSumber(SUMBER_BD, now);

    const e = pantauExitBd(db, now, p);
    ring.tp1 = e.tp1; ring.keluar = e.keluar;
    await jeda();

    // (1) kandidat baru (bounded)
    const aktif = aman(() => (db.prepare("SELECT COUNT(*) n FROM bd_kandidat WHERE state NOT IN ('TOLAK','BATAL','KADALUARSA','KELUAR')").get() as { n: number }).n, 0);
    if (aktif < p.maksAktif) {
      for (const chain of p.chains) {
        const semesta = semestaBd(db, chain, now, p, p.maksKandidatBaruPerTick * 4);
        let n = 0;
        for (const c of semesta) {
          if (n >= p.maksKandidatBaruPerTick) break;
          if (simpanKandidatBd(db, c, now, p) === null) continue;
          n++; ring.baru++;
          if (n % 5 === 0) await jeda();
        }
      }
    }

    // (2) evaluasi kandidat aktif (bounded, paling lama tidak dilayani lebih dulu)
    const daftar = kandidatAktifBd(db, p.maksEvalPerTick);
    let i = 0;
    for (const k of daftar) {
      try { await evaluasiKandidatBd(db, k, now, p, ring); }
      catch (err) { logger.debug(`BD: kandidat #${k.id} gagal dievaluasi — ${String(err)}`); }
      if (++i % 5 === 0) await jeda();
    }
    logger.debug(`BD: baru ${ring.baru} · dievaluasi ${ring.dievaluasi} · tolak ${ring.tolak} · observasi ${ring.observasi} · dip ${ring.dip} · sentuh ${ring.sentuh} · valid ${ring.valid} · masuk ${ring.masuk} · noFill ${ring.noFill}`);
    return ring;
  } catch (err) {
    logger.warn({ err: String(err) }, "bdTick gagal");
    return null;
  } finally {
    jalanBd = false;
  }
}

// ═══════════════════════════ 14. Rapor /bd ═══════════════════════════

export function teksBd(db: Database.Database = getDb(), now = Date.now()): string {
  if (!adaTabel(db, "bd_kandidat")) return "BD: tabel belum ada (migrasi 095 belum jalan).";
  const p = paramBd();
  const per = aman(() => db.prepare("SELECT state, COUNT(*) n FROM bd_kandidat GROUP BY state ORDER BY n DESC").all() as Array<{ state: string; n: number }>, []);
  const sumber = aman(() => db.prepare("SELECT sumber, COUNT(*) n FROM bd_kandidat GROUP BY sumber ORDER BY n DESC LIMIT 6").all() as Array<{ sumber: string; n: number }>, []);
  const gerbang = aman(() => db.prepare("SELECT gerbang_vonis v, COUNT(*) n FROM bd_kandidat WHERE gerbang_vonis IS NOT NULL GROUP BY gerbang_vonis").all() as Array<{ v: string; n: number }>, []);
  const entry = aman(() => db.prepare("SELECT COUNT(*) n FROM bd_kandidat WHERE pos_id IS NOT NULL").get() as { n: number }, { n: 0 });
  return [
    `🧭 BD — alur MEMEBADI apa adanya (${VERSI_ATURAN_BD}, ${getConfig().bd.aktif ? "aktif" : "MATI"})`,
    `State: ${per.map((r) => `${r.state} ${r.n}`).join(" · ") || "—"}`,
    `Gerbang fast: ${gerbang.map((r) => `${r.v} ${r.n}`).join(" · ") || "—"}`,
    `Sumber kandidat: ${sumber.map((r) => `${r.sumber} ${r.n}`).join(" · ") || "—"}`,
    `Entry terisi: ${entry.n} · posisi BD terbuka: ${posisiBd().length}/${p.maksPosisiTerbuka}`,
    vonisBacktestBd(),
    `Pra-registrasi: docs/riset/RANCANGAN-BD.md · dinilai ${new Date(now).toISOString().slice(0, 16)}Z`,
  ].join("\n");
}
