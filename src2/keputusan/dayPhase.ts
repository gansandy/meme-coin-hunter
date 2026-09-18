// ============================================================================================================
// DAY PHASE — DEFINISI OBSERVABLE FINAL (PY-DAYPHASE-1, beku 18 Sep 2026 08:20 UTC).
//
// Modul ini MURNI: tidak menyentuh DB, jaringan, kas, kartu, maupun posisi. Ia hanya menerjemahkan definisi
// yang sudah dibekukan di `aturanVersi.ts` menjadi fungsi yang bisa diuji, supaya definisinya tidak bisa
// bergeser diam-diam ketika kandidat pertama muncul.
//
// LIMA ATURAN YANG DIJAGA DI SINI (balasan lanjutan Astra, `astra/jawaban/STATUS-20260918.md`):
//   1. TIDAK ADA FUTURE-DATA FILTER. Setiap fungsi hanya menerima data ≤ `tsKeputusan`; `saringAsOf()` membuang
//      bar/observasi yang lebih baru SEBELUM apa pun dihitung. Kelayakan tidak boleh menyebut satu pun fakta
//      sesudah keputusan — termasuk "token ini masih punya harga 10 hari kemudian".
//   2. `observed_peak` AS-OF, bukan "ATH". Riwayat tidak mencakup peluncuran → `ATH_TERPOTONG`: kandidat masuk
//      OBSERVASI, bukan lengan utama.
//   3. SIDEWAYS = 72 jam bar 1 jam TERTUTUP UTC, (H/L − 1) ≤ 0,25 sebagai RANGE PENUH, plus
//      recent_min(24 j) ≥ prior_min(48 j sebelumnya). Coverage ≥ 90 % bar, tidak ada gap > 2 jam, bar hilang
//      TIDAK di-forward-fill. Gagal coverage = `MISSING_HISTORY`, bukan "bukan sideways" dan bukan "sideways".
//   4. NARASI butuh baris `tesis_ledger` (bukti sebelum keputusan + invalidasi). Satu sebutan = ATENSI, disimpan
//      sebagai kovariat. Sumber tipis = UNKNOWN.
//   5. HOLDER butuh DUA pembacaan endpoint valid (histori 72 j & kini) dengan metode SAMA dan provenance.
//      `source_as_of` yang sama = SATU observasi. Jumlah holder tidak ada → JANGAN diganti jumlah buyer.
//
// Status kandidat SELALU salah satu dari: `eligible` | `observasi` | `ditolak` | `missing`. `missing` BUKAN
// penolakan dan BUKAN return nol — ia masuk penyebut COVERAGE, tidak masuk penyebut RETURN TERUKUR.
// Diuji: `src2/alat/uji-dayphase.ts`.
// ============================================================================================================
import { aturanAktif } from "./aturanVersi.js";

export const VERSI_DAYPHASE = "PY-DAYPHASE-1";

/** Label `missing_required` yang dipakai lintas modul — jangan mengarang varian ejaannya di tempat lain. */
export const MISSING_HISTORY = "MISSING_HISTORY";
export const ATH_TERPOTONG = "ATH_TERPOTONG";

const N = (v: unknown, jatuh: number): number => (typeof v === "number" && Number.isFinite(v) ? v : jatuh);

/** Ambang beku PY-DAYPHASE-1, dibaca dari `aturanVersi` supaya tidak ada salinan kedua yang bisa bergeser. */
export function ambangDayPhase(): {
  mcapMinUsd: number; liqMinUsd: number; dipMinPct: number; dipMaksPct: number; peakMinHari: number;
  sidewaysJam: number; sidewaysBarMenit: number; sidewaysRangeMaks: number; sidewaysCoverageMin: number;
  sidewaysGapMaksJam: number; recentMinJam: number; priorMinJam: number;
  holderHistoriJam: number; timeStopHari: number; modalUsd: number; maksSlot: number;
} {
  const a = aturanAktif("PY_DAYPHASE");
  const v = (a?.versi === VERSI_DAYPHASE ? a.nilai : {}) as Record<string, unknown>;
  return {
    mcapMinUsd: N(v.mcapMinUsd, 1_000_000), liqMinUsd: N(v.liqMinUsd, 50_000),
    dipMinPct: N(v.dipMinPct, 50), dipMaksPct: N(v.dipMaksPct, 70), peakMinHari: N(v.peakMinHari, 3),
    sidewaysJam: N(v.sidewaysJam, 72), sidewaysBarMenit: N(v.sidewaysBarMenit, 60),
    sidewaysRangeMaks: N(v.sidewaysRangeMaks, 0.25), sidewaysCoverageMin: N(v.sidewaysCoverageMin, 0.9),
    sidewaysGapMaksJam: N(v.sidewaysGapMaksJam, 2), recentMinJam: N(v.recentMinJam, 24),
    priorMinJam: N(v.priorMinJam, 48), holderHistoriJam: N(v.holderHistoriJam, 72),
    timeStopHari: N(v.timeStopHari, 7), modalUsd: N(v.modalUsd, 38), maksSlot: N(v.maksSlot, 1),
  };
}

// ═══════════════════════════ 0. penjaga as-of ═══════════════════════════

/**
 * Buang SEMUA titik yang lebih baru daripada `tsKeputusan`. Dipanggil di kepala setiap fungsi di bawah, bukan
 * dipercayakan kepada pemanggil: satu pemanggil yang lupa = look-ahead yang tidak terlihat di hasil.
 */
export function saringAsOf<T extends { ts: number }>(titik: T[], tsKeputusan: number): T[] {
  return titik.filter((t) => t.ts <= tsKeputusan).sort((a, b) => a.ts - b.ts);
}

// ═══════════════════════════ 1. observed_peak as-of ═══════════════════════════

export interface TitikHarga { ts: number; harga: number }

export interface PuncakAsOf {
  /** puncak yang DIKETAHUI pada ts keputusan dari riwayat yang kita punya. null = tidak ada data. */
  observedPeak: number | null;
  observedPeakPada: number | null;
  /** true = riwayat tidak mencakup peluncuran/puncak relevan → OBSERVASI, bukan lengan utama drawdown. */
  athTerpotong: boolean;
  /** drawdown dari observed_peak dalam persen (positif = turun). null = tak terukur. */
  dipPct: number | null;
  /** umur puncak dalam hari pada ts keputusan. */
  peakUmurHari: number | null;
  alasan: string;
}

/**
 * `awalRiwayat` = ts data paling awal yang kita miliki untuk token ini; `lahirTs` = ts kelahiran token bila
 * diketahui. Riwayat yang mulai SESUDAH kelahiran (atau kelahiran tidak diketahui, atau puncaknya berada di
 * bar PERTAMA riwayat — tanda potongan) → `ATH_TERPOTONG`.
 */
export function puncakAsOf(
  jalur: TitikHarga[], tsKeputusan: number, opsi: { lahirTs?: number | null; toleransiMs?: number } = {},
): PuncakAsOf {
  const s = saringAsOf(jalur.filter((t) => t.harga > 0), tsKeputusan);
  if (!s.length) {
    return { observedPeak: null, observedPeakPada: null, athTerpotong: true, dipPct: null, peakUmurHari: null, alasan: "tidak ada jalur harga ≤ ts keputusan" };
  }
  let peak = s[0]!;
  for (const t of s) if (t.harga > peak.harga) peak = t;
  const terakhir = s[s.length - 1]!;
  const lahir = opsi.lahirTs ?? null;
  const tol = opsi.toleransiMs ?? 3600e3;
  const riwayatMulaiTerlambat = lahir === null || s[0]!.ts > lahir + tol;
  const puncakDiBarPertama = peak.ts === s[0]!.ts && s.length > 1;
  const athTerpotong = riwayatMulaiTerlambat || puncakDiBarPertama;
  return {
    observedPeak: peak.harga, observedPeakPada: peak.ts, athTerpotong,
    dipPct: peak.harga > 0 ? (1 - terakhir.harga / peak.harga) * 100 : null,
    peakUmurHari: (tsKeputusan - peak.ts) / 86400e3,
    alasan: athTerpotong
      ? (lahir === null ? "kelahiran token tidak diketahui → puncak hanya observed_peak as-of"
        : puncakDiBarPertama ? "puncak berada di bar PERTAMA riwayat → riwayat kemungkinan terpotong"
          : "riwayat mulai sesudah kelahiran token → puncak sebelum itu tidak terlihat")
      : "riwayat mencakup kelahiran token",
  };
}

// ═══════════════════════════ 2. sideways 72 jam, bar 1 jam TERTUTUP UTC ═══════════════════════════

export interface BarTertutup { mulai: number; high: number; low: number; n: number }

/**
 * Bentuk bar 1 jam TERTUTUP pada batas UTC dari tick tidak teratur. Bar yang JAMNYA BELUM SELESAI pada
 * `tsKeputusan` dibuang (itulah arti "tertutup"), dan jam tanpa satu pun tick TIDAK dibuat — ia HILANG, bukan
 * di-forward-fill menjadi flat.
 */
export function barTertutupUtc(jalur: TitikHarga[], tsKeputusan: number, barMenit = 60): BarTertutup[] {
  const ms = Math.max(1, barMenit) * 60e3;
  const peta = new Map<number, BarTertutup>();
  for (const t of saringAsOf(jalur.filter((x) => x.harga > 0), tsKeputusan)) {
    const mulai = Math.floor(t.ts / ms) * ms;
    if (mulai + ms > tsKeputusan) continue;                     // bar belum TERTUTUP pada ts keputusan
    const b = peta.get(mulai);
    if (!b) peta.set(mulai, { mulai, high: t.harga, low: t.harga, n: 1 });
    else { b.high = Math.max(b.high, t.harga); b.low = Math.min(b.low, t.harga); b.n++; }
  }
  return [...peta.values()].sort((a, b) => a.mulai - b.mulai);
}

export type StatusSideways = "sideways" | "bukan_sideways" | "missing_history";

export interface HasilSideways {
  status: StatusSideways;
  /** (H/L − 1) atas seluruh jendela — RANGE PENUH, bukan pita ± . null = tak terukur. */
  range: number | null;
  coverage: number | null;
  /** gap terpanjang antar bar yang ADA, dalam jam. */
  gapMaksJam: number | null;
  recentMin: number | null;
  priorMin: number | null;
  /** true = tidak ada low baru: recent_min(24 j) ≥ prior_min(48 j sebelumnya). null-safe. */
  tanpaLowBaru: boolean | null;
  nBar: number; nBarDiharapkan: number;
  alasan: string;
}

/**
 * SIDEWAYS FINAL. Gagal coverage → `missing_history` (BUKAN "bukan sideways"): ketiadaan data bukan bukti
 * bahwa harganya bergerak, dan bukan bukti bahwa harganya diam.
 */
export function nilaiSideways(jalur: TitikHarga[], tsKeputusan: number, a = ambangDayPhase()): HasilSideways {
  const ms = a.sidewaysBarMenit * 60e3;
  const akhir = Math.floor(tsKeputusan / ms) * ms;              // batas bar tertutup terakhir
  const mulai = akhir - a.sidewaysJam * 3600e3;
  const bar = barTertutupUtc(jalur, tsKeputusan, a.sidewaysBarMenit).filter((b) => b.mulai >= mulai && b.mulai < akhir);
  const nDiharapkan = Math.round((a.sidewaysJam * 3600e3) / ms);
  const kosong = (status: StatusSideways, alasan: string): HasilSideways => ({
    status, range: null, coverage: bar.length / nDiharapkan, gapMaksJam: null, recentMin: null, priorMin: null,
    tanpaLowBaru: null, nBar: bar.length, nBarDiharapkan: nDiharapkan, alasan,
  });
  if (!bar.length) return kosong("missing_history", `${MISSING_HISTORY}: tidak ada bar ${a.sidewaysBarMenit} mnt tertutup dalam ${a.sidewaysJam} j`);
  const coverage = bar.length / nDiharapkan;
  let gapMaks = (bar[0]!.mulai - mulai) / 3600e3;
  for (let i = 1; i < bar.length; i++) gapMaks = Math.max(gapMaks, (bar[i]!.mulai - bar[i - 1]!.mulai - ms) / 3600e3);
  gapMaks = Math.max(gapMaks, (akhir - ms - bar[bar.length - 1]!.mulai) / 3600e3);
  if (coverage < a.sidewaysCoverageMin || gapMaks > a.sidewaysGapMaksJam) {
    const h = kosong("missing_history", `${MISSING_HISTORY}: coverage ${(coverage * 100).toFixed(0)} % (min ${(a.sidewaysCoverageMin * 100).toFixed(0)} %), gap maks ${gapMaks.toFixed(1)} j (maks ${a.sidewaysGapMaksJam} j)`);
    h.coverage = coverage; h.gapMaksJam = gapMaks;
    return h;
  }
  const high = Math.max(...bar.map((b) => b.high));
  const low = Math.min(...bar.map((b) => b.low));
  const range = low > 0 ? high / low - 1 : null;
  const batasRecent = akhir - a.recentMinJam * 3600e3;
  const batasPrior = batasRecent - a.priorMinJam * 3600e3;
  const recent = bar.filter((b) => b.mulai >= batasRecent);
  const prior = bar.filter((b) => b.mulai >= batasPrior && b.mulai < batasRecent);
  const recentMin = recent.length ? Math.min(...recent.map((b) => b.low)) : null;
  const priorMin = prior.length ? Math.min(...prior.map((b) => b.low)) : null;
  const tanpaLowBaru = recentMin !== null && priorMin !== null ? recentMin >= priorMin : null;
  if (range === null || tanpaLowBaru === null) {
    const h = kosong("missing_history", `${MISSING_HISTORY}: jendela recent/prior tidak lengkap (recent ${recent.length} bar, prior ${prior.length} bar)`);
    h.coverage = coverage; h.gapMaksJam = gapMaks; h.range = range; h.recentMin = recentMin; h.priorMin = priorMin;
    return h;
  }
  const lolos = range <= a.sidewaysRangeMaks && tanpaLowBaru;
  return {
    status: lolos ? "sideways" : "bukan_sideways",
    range, coverage, gapMaksJam: gapMaks, recentMin, priorMin, tanpaLowBaru,
    nBar: bar.length, nBarDiharapkan: nDiharapkan,
    alasan: lolos
      ? `range ${(range * 100).toFixed(1)} % ≤ ${(a.sidewaysRangeMaks * 100).toFixed(0)} % DAN recent_min ≥ prior_min`
      : `range ${(range * 100).toFixed(1)} % (maks ${(a.sidewaysRangeMaks * 100).toFixed(0)} %)${tanpaLowBaru ? "" : " · ADA low baru 24 j"}`,
  };
}

// ═══════════════════════════ 3. holder: dua pembacaan endpoint + provenance ═══════════════════════════

export interface BacaanHolder {
  titik: "kini" | "histori72j";
  /** null = endpoint tidak memberi jumlah holder. JANGAN diganti jumlah buyer. */
  nHolder: number | null;
  metode: string;
  sumber: string;
  fetchedAt: number;
  /** kapan SUMBER menyatakan datanya berlaku. null = sumber tidak menyatakan → tidak bisa dipakai membandingkan. */
  sourceAsOf: number | null;
  feedSehat: boolean;
  supplyTotal?: number | null;
}

export type StatusHolder = "stabil" | "turun" | "missing_history" | "supply_berubah";

export interface HasilHolder {
  status: StatusHolder; deltaPct: number | null; alasan: string;
  kini: BacaanHolder | null; histori: BacaanHolder | null;
}

/**
 * Bandingkan holder sekarang vs 72 jam lalu. Menolak membandingkan bila: salah satu endpoint hilang, metodenya
 * berbeda, `source_as_of` tidak ada atau SAMA (itu satu observasi, bukan dua), umpannya tidak terbukti sehat,
 * atau supply berubah (rebase/migrasi) — semuanya `missing_history`/`supply_berubah`, bukan "stabil".
 */
export function nilaiHolder(bacaan: BacaanHolder[], tsKeputusan: number, a = ambangDayPhase()): HasilHolder {
  const sah = bacaan.filter((b) => b.fetchedAt <= tsKeputusan && b.nHolder !== null);
  const kini = sah.filter((b) => b.titik === "kini").sort((x, y) => y.fetchedAt - x.fetchedAt)[0] ?? null;
  const histori = sah.filter((b) => b.titik === "histori72j").sort((x, y) => y.fetchedAt - x.fetchedAt)[0] ?? null;
  const out = (status: StatusHolder, alasan: string, deltaPct: number | null = null): HasilHolder =>
    ({ status, deltaPct, alasan, kini, histori });
  if (!kini || !histori) return out("missing_history", `${MISSING_HISTORY}: butuh DUA endpoint valid (kini & histori ${a.holderHistoriJam} j); ada ${[kini && "kini", histori && "histori"].filter(Boolean).join("+") || "tidak satu pun"}`);
  if (kini.metode !== histori.metode) return out("missing_history", `${MISSING_HISTORY}: metode hitung berbeda ("${histori.metode}" vs "${kini.metode}") → angkanya tidak sebanding`);
  if (kini.sourceAsOf === null || histori.sourceAsOf === null) return out("missing_history", `${MISSING_HISTORY}: source_as_of tidak dinyatakan sumber → umur data tidak diketahui`);
  if (kini.sourceAsOf === histori.sourceAsOf) return out("missing_history", `${MISSING_HISTORY}: source_as_of identik → SATU observasi diulang, bukan dua titik waktu`);
  if (!kini.feedSehat || !histori.feedSehat) return out("missing_history", `${MISSING_HISTORY}: kesehatan umpan tidak terbukti sepanjang periode (nilai sama berulang bukan bukti sehat maupun beku)`);
  const supplyBeda = kini.supplyTotal != null && histori.supplyTotal != null && histori.supplyTotal > 0
    && Math.abs(kini.supplyTotal / histori.supplyTotal - 1) > 0.01;
  const delta = histori.nHolder! > 0 ? (kini.nHolder! / histori.nHolder! - 1) * 100 : null;
  if (supplyBeda) return out("supply_berubah", `supply berubah > 1 % (rebase/migrasi) → perbandingan holder tidak sah`, delta);
  return delta !== null && delta >= 0
    ? out("stabil", `holder ${histori.nHolder} → ${kini.nHolder} (${delta.toFixed(1)} %)`, delta)
    : out("turun", `holder ${histori.nHolder} → ${kini.nHolder} (${delta === null ? "?" : delta.toFixed(1)} %)`, delta);
}

// ═══════════════════════════ 4. narasi: tesis, bukan frekuensi sebutan ═══════════════════════════

export type StatusNarasi = "tesis" | "atensi" | "unknown";

export interface BuktiNarasi {
  /** baris `tesis_ledger`: identitas token jelas, bukti SEBELUM keputusan, dan invalidasi tertulis. */
  tesisId: number | null;
  tesisDibuatPada: number | null;
  adaInvalidasi: boolean;
  /** jumlah sebutan dalam jendela — KOVARIAT, tidak pernah menaikkan status sendirian. */
  nSebut: number;
  /** false = sumber (mis. Nitter) sedang tipis → UNKNOWN, bukan "narasi mati". */
  sumberSehat: boolean;
}

export function nilaiNarasi(b: BuktiNarasi, tsKeputusan: number): { status: StatusNarasi; alasan: string } {
  if (b.tesisId !== null && b.tesisDibuatPada !== null && b.tesisDibuatPada <= tsKeputusan && b.adaInvalidasi) {
    return { status: "tesis", alasan: `tesis_ledger #${b.tesisId} dibuat sebelum keputusan, punya invalidasi (sebutan ${b.nSebut} = kovariat)` };
  }
  if (!b.sumberSehat) return { status: "unknown", alasan: "sumber narasi tipis/tidak sehat → UNKNOWN, bukan narasi mati" };
  if (b.nSebut > 0) return { status: "atensi", alasan: `${b.nSebut} sebutan tanpa baris tesis (bukti sebelum keputusan + invalidasi) → ATENSI/kovariat, bukan tesis` };
  return { status: "unknown", alasan: "tidak ada sebutan dan tidak ada tesis → UNKNOWN" };
}

// ═══════════════════════════ 5. sampling prospektif deterministik ═══════════════════════════

/**
 * Apakah kandidat ini diikuti follow-up prospektif? Keputusannya DETERMINISTIK dari identitasnya (hash chain|ca)
 * dan diambil SEJAK keputusan — tidak pernah sesudah outcome terlihat. Probabilitasnya dicatat bersama barisnya
 * supaya penyebutnya bisa dikoreksi. Kandidat DITOLAK dan DITERIMA memakai fungsi & `p` yang SAMA.
 */
export function ikutSampling(chain: string, ca: string, p = 1): { diikuti: boolean; p: number; h: number } {
  const s = `${chain.toLowerCase()}|${ca.toLowerCase()}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  const pp = Math.min(1, Math.max(0, p));
  return { diikuti: h / 0xffffffff < pp, p: pp, h };
}

// ═══════════════════════════ 6. status kandidat (discovery + coverage audit) ═══════════════════════════

export type StatusKandidat = "eligible" | "observasi" | "ditolak" | "missing";

export interface MasukanKandidat {
  tsKeputusan: number;
  jalur: TitikHarga[];
  lahirTs?: number | null;
  holder: BacaanHolder[];
  narasi: BuktiNarasi;
  /** FDV atau circulating mcap — dasarnya WAJIB dinyatakan, tidak pernah dipertukarkan diam-diam. */
  kapitalisasiUsd: number | null;
  dasarKapitalisasi: "fdv" | "mcap" | "unknown";
  likuiditasUsd: number | null;
}

export interface HasilKandidat {
  status: StatusKandidat;
  versi: string;
  missingRequired: string[];
  alasan: string;
  puncak: PuncakAsOf;
  sideways: HasilSideways;
  holder: HasilHolder;
  narasi: { status: StatusNarasi; alasan: string };
  dipPct: number | null;
}

/**
 * Penilaian kelayakan Day Phase — HANYA dari data ≤ ts keputusan. Tidak menyebut satu pun fakta sesudahnya.
 * `missing` berarti definisi tidak bisa DIUKUR (masuk penyebut coverage); `ditolak` berarti definisi DIUKUR dan
 * tidak terpenuhi (masuk penyebut keputusan). Keduanya tetap direkam dan diikuti pada cadence yang sama.
 */
export function nilaiKandidatDayPhase(m: MasukanKandidat, a = ambangDayPhase()): HasilKandidat {
  const puncak = puncakAsOf(m.jalur, m.tsKeputusan, { lahirTs: m.lahirTs ?? null });
  const sideways = nilaiSideways(m.jalur, m.tsKeputusan, a);
  const holder = nilaiHolder(m.holder, m.tsKeputusan, a);
  const narasi = nilaiNarasi(m.narasi, m.tsKeputusan);
  const missing: string[] = [];
  const tolak: string[] = [];

  if (puncak.observedPeak === null) missing.push(`${MISSING_HISTORY}: observed_peak tidak terukur`);
  else if (puncak.athTerpotong) missing.push(`${ATH_TERPOTONG}: ${puncak.alasan}`);
  if (sideways.status === "missing_history") missing.push(sideways.alasan);
  else if (sideways.status === "bukan_sideways") tolak.push(`bukan sideways — ${sideways.alasan}`);
  if (holder.status === "missing_history" || holder.status === "supply_berubah") missing.push(holder.alasan);
  else if (holder.status === "turun") tolak.push(`holder turun — ${holder.alasan}`);
  if (narasi.status === "unknown") missing.push(`${MISSING_HISTORY}: narasi — ${narasi.alasan}`);
  else if (narasi.status === "atensi") tolak.push(`narasi belum tesis — ${narasi.alasan}`);

  if (m.kapitalisasiUsd === null || m.dasarKapitalisasi === "unknown") missing.push(`${MISSING_HISTORY}: kapitalisasi/dasarnya (FDV vs mcap) tidak dinyatakan`);
  else if (m.kapitalisasiUsd < a.mcapMinUsd) tolak.push(`${m.dasarKapitalisasi} $${Math.round(m.kapitalisasiUsd).toLocaleString("en-US")} < $${a.mcapMinUsd.toLocaleString("en-US")}`);
  if (m.likuiditasUsd === null) missing.push(`${MISSING_HISTORY}: likuiditas tidak terukur`);
  else if (m.likuiditasUsd < a.liqMinUsd) tolak.push(`likuiditas $${Math.round(m.likuiditasUsd).toLocaleString("en-US")} < $${a.liqMinUsd.toLocaleString("en-US")}`);

  const dip = puncak.dipPct;
  if (dip === null) missing.push(`${MISSING_HISTORY}: dip dari observed_peak tidak terukur`);
  else if (dip < a.dipMinPct || dip > a.dipMaksPct) tolak.push(`dip ${dip.toFixed(1)} % di luar ${a.dipMinPct}–${a.dipMaksPct} %`);
  if (puncak.peakUmurHari !== null && puncak.peakUmurHari < a.peakMinHari) tolak.push(`observed_peak baru ${puncak.peakUmurHari.toFixed(1)} hari (min ${a.peakMinHari})`);

  // ATH_TERPOTONG sendirian TIDAK membuat kandidat "missing": ia masuk OBSERVASI (lengan utama saja yang tertutup).
  const missingKeras = missing.filter((x) => !x.startsWith(ATH_TERPOTONG));
  const status: StatusKandidat = missingKeras.length ? "missing"
    : tolak.length ? "ditolak"
      : puncak.athTerpotong ? "observasi" : "eligible";
  return {
    status, versi: VERSI_DAYPHASE, missingRequired: missing,
    alasan: status === "missing" ? missingKeras.join(" · ")
      : status === "ditolak" ? tolak.join(" · ")
        : status === "observasi" ? `memenuhi seluruh definisi TERUKUR, tetapi ${ATH_TERPOTONG} → observasi, bukan lengan utama drawdown`
          : "memenuhi seluruh definisi PY-DAYPHASE-1 dari data ≤ ts keputusan",
    puncak, sideways, holder, narasi, dipPct: dip,
  };
}
