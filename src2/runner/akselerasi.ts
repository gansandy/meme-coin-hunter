// AKSELERASI SKOR + STATE MACHINE PRA-ENTRY (10 Sep 2026, rencana cari-runner §2 & §3, PDF Mage bab 8
// "cari perubahan regime, bukan threshold statis": 42 → 47 → 51 → 58 → 64 → 72 → 81).
// Semua fungsi MURNI: dipakai bot (belajar/runnerWatch.ts), backtest, dan uji. Riwayat skor disimpan bot di kv
// rw_riwayat_<tokenId> (≤ 30 titik per menit); keadaan state di kv rw_state_<tokenId>.
//
// TIMING ENTRY (10 Sep 2026 sore, permintaan user setelah backtest: ENTRY lama = skor melonjak cepat = puncak pump, precision
// 5 %). ENTRY hanya bila skor naik DARI DASAR YANG STABIL, bukan lonjakan mendadak:
//   (a) sebelum KANDIDAT token pernah ≥ timing.kompresiMenitMin menit di WATCH/SETUP dengan |Δharga 15 mnt| ≤ kompresiD15MaksPct
//       (kompresi/absorpsi terekam, akumulasi menitKompresi) ATAU reclaim/higher-low terjadi ≤ strukturJendelaMenit lalu;
//   (b) harga saat ENTRY ≤ antiKejarDasarKali × median harga 15 mnt SEBELUM SETUP (hargaDasar; anti-kejar dari dasar, bukan
//       dari harga SETUP — anti-kejar lama 1,5× harga SETUP tetap berlaku);
//   (c) rezimBerubah WAJIB untuk ENTRY (skor ≥ entry saja tidak cukup) bila timing.rezimWajib.
// Jalur EARLY (skorMasuk.jalur): ambang KANDIDAT/ENTRY/entryAksel + earlyTambahAmbang.
// Keadaan lama di kv (tanpa kolom baru) tetap terbaca: kolom baru diisi default di transisiState.
import type { HasilSkorMasuk } from "./skorMasuk.js";

export interface TitikSkor { ts: number; skor: number }
export interface ParamAkselerasi { akselD15: number; akselNaikBerturut: number; batasSetup: number; halusMenit: number }
export interface Akselerasi {
  skorHalus: number; // rata-rata skor sesaat halusMenit terakhir (termasuk kini)
  d5: number | null; // skorHalus kini − skorHalus 5 mnt lalu
  d15: number | null;
  naikBerturut: number; // jumlah langkah naik berturut sampai titik kini (skor mentah per menit)
  rezimBerubah: boolean; // d15 ≥ akselD15 && naikBerturut ≥ akselNaikBerturut && skorHalus ≥ batasSetup
  lintasan: Array<number | null>; // skorHalus pada −15, −10, −5, kini (null bila tak ada titik)
  nTitik: number;
}
export const MAKS_RIWAYAT = 30;

/** Tambah titik ke riwayat; titik pada menit yang sama mengganti yang terakhir (job + panggilan dashboard dalam satu menit). */
export function tambahRiwayat(riwayat: TitikSkor[], titik: TitikSkor, maks = MAKS_RIWAYAT): TitikSkor[] {
  const bersih = riwayat.filter((r) => Number.isFinite(r.skor) && r.ts < titik.ts - 45_000);
  return [...bersih, titik].slice(-maks);
}

function halusPada(riwayat: TitikSkor[], ts: number, halusMenit: number, toleransiMs: number): number | null {
  // butuh titik dekat ts (≤ toleransi) supaya tidak menebak
  let terdekat: TitikSkor | null = null;
  for (const r of riwayat) if (r.ts <= ts + toleransiMs && (!terdekat || Math.abs(r.ts - ts) < Math.abs(terdekat.ts - ts))) terdekat = r;
  if (!terdekat || Math.abs(terdekat.ts - ts) > toleransiMs) return null;
  const jendela = riwayat.filter((r) => r.ts <= terdekat!.ts && r.ts > terdekat!.ts - halusMenit * 60_000);
  return jendela.reduce((a, b) => a + b.skor, 0) / jendela.length;
}

/** @param riwayat sudah memuat titik kini (hasil tambahRiwayat). */
export function hitungAkselerasi(riwayat: TitikSkor[], tsKini: number, p: ParamAkselerasi): Akselerasi {
  const urut = [...riwayat].filter((r) => r.ts <= tsKini).sort((a, b) => a.ts - b.ts);
  const kini = halusPada(urut, tsKini, p.halusMenit, 90_000) ?? (urut.length ? urut[urut.length - 1]!.skor : 0);
  const l5 = halusPada(urut, tsKini - 5 * 60_000, p.halusMenit, 2 * 60_000);
  const l10 = halusPada(urut, tsKini - 10 * 60_000, p.halusMenit, 2 * 60_000);
  const l15 = halusPada(urut, tsKini - 15 * 60_000, p.halusMenit, 3 * 60_000);
  let naik = 0;
  for (let i = urut.length - 1; i > 0; i--) { if (urut[i]!.skor > urut[i - 1]!.skor + 0.05) naik++; else break; }
  const d5 = l5 === null ? null : kini - l5;
  const d15 = l15 === null ? null : kini - l15;
  const b = (v: number | null) => (v === null ? null : Math.round(v));
  return {
    skorHalus: Math.round(kini * 10) / 10, d5: d5 === null ? null : Math.round(d5 * 10) / 10, d15: d15 === null ? null : Math.round(d15 * 10) / 10, naikBerturut: naik,
    rezimBerubah: d15 !== null && d15 >= p.akselD15 && naik >= p.akselNaikBerturut && kini >= p.batasSetup,
    lintasan: [b(l15), b(l10), b(l5), Math.round(kini)], nTitik: urut.length,
  };
}
export function lintasanTeks(a: Akselerasi): string {
  return a.lintasan.filter((v): v is number => v !== null).join("→");
}

// ---------------------------------------------------------------------------------------------
// STATE MACHINE PRA-ENTRY: WATCH → SETUP → KANDIDAT → ENTRY, turun dengan histeresis, DROP.
// ---------------------------------------------------------------------------------------------
export type StatePra = "WATCH" | "SETUP" | "KANDIDAT" | "ENTRY" | "DROP";
export const URUTAN_PRA: StatePra[] = ["WATCH", "SETUP", "KANDIDAT", "ENTRY"];
export interface KeadaanPra {
  state: StatePra;
  sejak: number;
  masukPada: number; // masuk watchlist
  hargaSetup: number | null; // harga saat naik ke SETUP (anti-kejar ENTRY ≤ antiKejarKali × ini)
  setupPernah: boolean;
  bawah45Sejak: number | null; // skor < setup−10 terus-menerus sejak (histeresis turun ke WATCH)
  bawah55Sejak: number | null; // skor < setup terus-menerus sejak (turun ke SETUP)
  tertinggi: StatePra;
  // --- timing ENTRY (10 Sep 2026 sore); opsional supaya kv lama tetap terbaca
  hargaDasar?: number | null; // median harga 15 mnt sebelum SETUP (anti-kejar dari dasar)
  menitKompresi?: number; // akumulasi menit di WATCH/SETUP dengan |Δ15| ≤ kompresiD15MaksPct (sebelum KANDIDAT)
  strukturPada?: number | null; // ts terakhir reclaim / higher-low terlihat
  tickTerakhir?: number | null; // ts tick sebelumnya (untuk menghitung menit kompresi)
}
export interface BatasPra { setup: number; setupAksel: number; kandidat: number; entry: number; entryAksel: number }
export interface ParamTiming { kompresiMenitMin: number; kompresiD15MaksPct: number; strukturJendelaMenit: number; antiKejarDasarKali: number; rezimWajib: boolean }
export interface ParamTransisi { batas: BatasPra; antiKejarKali: number; turunWatchMenit: number; turunSetupMenit: number; dropTanpaSetupJam: number; dropLiqPct: number; tier2MinKonfirmasi: number; timing: ParamTiming; earlyTambahAmbang: number; distribusi: ParamDistribusi }
/**
 * DISTRIBUSI TIDAK TERSERAP (user 10 Sep 2026 malam, kasus $HEY: net buy 5m & 15m minus, harga −7%, tetap ENTRY).
 * Histeresis skor butuh 10 menit di bawah 55; selama itu token yang sedang didistribusikan tetap berlabel ENTRY.
 * Aturan ini menurunkan KANDIDAT/ENTRY SEKETIKA bila tiga syarat terpenuhi bersamaan:
 *   net jual 15 mnt ≥ netSellPctLiqMin % likuiditas, harga 15 mnt turun ≥ d15TurunPct %, dan absorpsi rasioMin×
 *   mekanis atau lebih (jatuh secepat/lebih cepat dari hitungan AMM = tidak ada yang menyerap).
 * Net sell yang TERSERAP (rasio < 1, contoh $AI: 1,4% likuiditas dijual tapi harga hanya −1%) sengaja tidak kena.
 */
export interface ParamDistribusi { aktif: boolean; netSellPctLiqMin: number; d15TurunPct: number; rasioMin: number }
export const DISTRIBUSI_DEFAULT: ParamDistribusi = { aktif: true, netSellPctLiqMin: 1, d15TurunPct: 3, rasioMin: 1 };
/** Default timing (kunci config yang disarankan: runnerWatch.timing.{kompresiMenitMin,kompresiD15MaksPct,strukturJendelaMenit,antiKejarDasarKali,rezimWajib}). */
export const TIMING_DEFAULT: ParamTiming = { kompresiMenitMin: 10, kompresiD15MaksPct: 8, strukturJendelaMenit: 30, antiKejarDasarKali: 1.25, rezimWajib: true };
/** Timing dimatikan (perilaku sebelum 10 Sep sore) — untuk banding backtest. */
export const TIMING_MATI: ParamTiming = { kompresiMenitMin: 0, kompresiD15MaksPct: 999, strukturJendelaMenit: 0, antiKejarDasarKali: 999, rezimWajib: false };
export const PARAM_TRANSISI_DEFAULT: ParamTransisi = { batas: { setup: 55, setupAksel: 48, kandidat: 65, entry: 75, entryAksel: 65 }, antiKejarKali: 1.5, turunWatchMenit: 15, turunSetupMenit: 10, dropTanpaSetupJam: 24, dropLiqPct: 50, tier2MinKonfirmasi: 3, timing: { ...TIMING_DEFAULT }, earlyTambahAmbang: 5, distribusi: { ...DISTRIBUSI_DEFAULT } };

export interface MasukanTransisi {
  ts: number;
  skor: number; // skor halus
  aksel: Akselerasi;
  hasil: HasilSkorMasuk;
  harga: number | null;
  tier: number;
  konfirmasiTier2: number;
  liqKini: number | null;
  liqMasukWatch: number | null; // likuiditas saat token masuk watchlist (DROP bila kini < 50%-nya)
  /** Median harga 15 mnt terakhir (deretHarga) — dicatat sebagai hargaDasar saat naik ke SETUP. Opsional: null → pakai harga. */
  hargaMedian15?: number | null;
}
export interface HasilTransisi {
  keadaan: KeadaanPra;
  dari: StatePra;
  ke: StatePra;
  arah: "naik" | "turun" | "drop" | null;
  alasan: string[];
  /** ENTRY hampir terpenuhi tetapi ditahan (anti-kejar / hard filter) — dicatat sebagai keputusan 'lewat'/'tolak' */
  entryDitahan: { jenis: "lewat" | "tolak"; alasan: string } | null;
}

export function keadaanAwal(ts: number, state: StatePra = "WATCH"): KeadaanPra {
  return { state, sejak: ts, masukPada: ts, hargaSetup: null, setupPernah: state !== "WATCH", bawah45Sejak: null, bawah55Sejak: null, tertinggi: state, hargaDasar: null, menitKompresi: 0, strukturPada: null, tickTerakhir: null };
}
/** Median deret angka (null bila kosong). */
export function median(a: number[]): number | null {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Satu langkah transisi (maks satu tingkat naik per tick). Tidak mengubah objek masukan. */
/**
 * Alasan "distribusi tidak terserap" bila terpenuhi, null bila tidak. Murni; dipakai transisiState & bisa diuji sendiri.
 * t = HasilSkorMasuk.tanda (net15, d15Pct, rasioAbsorpsi15).
 */
export function distribusiTidakTerserap(
  t: { net15: number | null; d15Pct: number | null; rasioAbsorpsi15: number | null },
  liqKini: number | null,
  p: ParamDistribusi = DISTRIBUSI_DEFAULT,
): string | null {
  if (!p.aktif) return null;
  if (t.net15 === null || t.net15 >= 0) return null;
  if (t.d15Pct === null || t.d15Pct > -p.d15TurunPct) return null;
  if (t.rasioAbsorpsi15 === null || t.rasioAbsorpsi15 < p.rasioMin) return null;
  if (liqKini === null || liqKini <= 0) return null;
  const pctLiq = (-t.net15 / liqKini) * 100;
  if (pctLiq < p.netSellPctLiqMin) return null;
  return `distribusi tidak terserap: net jual ${pctLiq.toFixed(1)}% likuiditas, harga ${t.d15Pct.toFixed(1)}% (${t.rasioAbsorpsi15.toFixed(1)}× mekanis)`;
}

export function transisiState(kini: KeadaanPra, x: MasukanTransisi, p: ParamTransisi = PARAM_TRANSISI_DEFAULT): HasilTransisi {
  const k: KeadaanPra = { hargaDasar: null, menitKompresi: 0, strukturPada: null, tickTerakhir: null, ...kini };
  const early = x.hasil.jalur === "EARLY";
  const tambah = early ? p.earlyTambahAmbang : 0;
  const b: BatasPra = { ...p.batas, kandidat: p.batas.kandidat + tambah, entry: p.batas.entry + tambah, entryAksel: p.batas.entryAksel + tambah };
  const tm = p.timing ?? TIMING_DEFAULT;
  const alasan: string[] = [];
  const t = x.hasil.tanda;
  const dari = k.state;
  // --- pelacak timing (tiap tick, sebelum keputusan): struktur terakhir & menit kompresi (hanya di WATCH/SETUP)
  if (t.reclaim || t.higherLow) k.strukturPada = x.ts;
  if ((dari === "WATCH" || dari === "SETUP") && t.d15Pct !== null && Math.abs(t.d15Pct) <= tm.kompresiD15MaksPct && x.hasil.dataCukup) {
    const dMenit = k.tickTerakhir ? Math.min(2, Math.max(0, (x.ts - k.tickTerakhir) / 60_000)) : 1;
    k.menitKompresi = (k.menitKompresi ?? 0) + dMenit;
  }
  k.tickTerakhir = x.ts;
  const pindah = (ke: StatePra, arah: HasilTransisi["arah"]): HasilTransisi => {
    k.state = ke; k.sejak = x.ts;
    if (URUTAN_PRA.indexOf(ke) > URUTAN_PRA.indexOf(k.tertinggi)) k.tertinggi = ke;
    return { keadaan: k, dari, ke, arah, alasan, entryDitahan: null };
  };
  if (dari === "DROP") return { keadaan: k, dari, ke: dari, arah: null, alasan: ["sudah DROP"], entryDitahan: null };

  // ---- DROP
  if (x.hasil.hardFilter.alasan.includes("token RUGGED")) { alasan.push("RUGGED"); return pindah("DROP", "drop"); }
  if (x.liqKini !== null && x.liqMasukWatch !== null && x.liqMasukWatch > 0 && x.liqKini < x.liqMasukWatch * (1 - p.dropLiqPct / 100)) {
    alasan.push(`liq $${x.liqKini.toFixed(0)} < ${100 - p.dropLiqPct}% liq saat masuk watch ($${x.liqMasukWatch.toFixed(0)})`); return pindah("DROP", "drop");
  }
  if (!k.setupPernah && x.ts - k.masukPada >= p.dropTanpaSetupJam * 3600e3) { alasan.push(`${p.dropTanpaSetupJam} jam tanpa SETUP`); return pindah("DROP", "drop"); }

  // ---- histeresis turun (pelacak waktu di bawah ambang)
  k.bawah45Sejak = x.skor < b.setup - 10 ? (k.bawah45Sejak ?? x.ts) : null;
  k.bawah55Sejak = x.skor < b.setup ? (k.bawah55Sejak ?? x.ts) : null;
  if (dari !== "WATCH" && k.bawah45Sejak !== null && x.ts - k.bawah45Sejak >= p.turunWatchMenit * 60_000) {
    alasan.push(`skor < ${b.setup - 10} selama ${p.turunWatchMenit} mnt`); return pindah("WATCH", "turun");
  }
  if ((dari === "KANDIDAT" || dari === "ENTRY") && ((k.bawah55Sejak !== null && x.ts - k.bawah55Sejak >= p.turunSetupMenit * 60_000) || t.breakdown)) {
    alasan.push(t.breakdown ? "breakdown struktur" : `skor < ${b.setup} selama ${p.turunSetupMenit} mnt`); return pindah("SETUP", "turun");
  }
  // distribusi tidak terserap → turun seketika (tanpa menunggu histeresis 10 menit)
  const dis = distribusiTidakTerserap(t, x.liqKini, p.distribusi);
  if ((dari === "KANDIDAT" || dari === "ENTRY") && dis) { alasan.push(dis); return pindah("SETUP", "turun"); }

  const hf = x.hasil.hardFilter;
  // ---- naik (satu tingkat per tick): data mikro harus cukup (menitData ≥ 5 & aliran ada) dan hard filter lolos
  if (!x.hasil.dataCukup) { if (dari !== "ENTRY" && x.skor >= b.setupAksel) alasan.push("data mikro belum cukup (menitData < 5)"); return { keadaan: k, dari, ke: dari, arah: null, alasan, entryDitahan: null }; }
  if (dari === "WATCH") {
    const lolos = x.skor >= b.setup || (x.skor >= b.setupAksel && x.aksel.rezimBerubah);
    if (lolos && hf.lolos) {
      alasan.push(x.skor >= b.setup ? `skor ${x.skor.toFixed(0)} ≥ ${b.setup}` : `skor ${x.skor.toFixed(0)} ≥ ${b.setupAksel} + rezim berubah (d15 ${x.aksel.d15}, naik ${x.aksel.naikBerturut}×)`);
      k.hargaSetup = x.harga; k.setupPernah = true;
      k.hargaDasar = x.hargaMedian15 ?? x.harga; // dasar = median 15 mnt sebelum SETUP (anti-kejar dari dasar)
      return pindah("SETUP", "naik");
    }
    if (lolos && !hf.lolos) alasan.push(`ditahan hard filter: ${hf.alasan.join("; ")}`);
    return { keadaan: k, dari, ke: dari, arah: null, alasan, entryDitahan: null };
  }
  if (dari === "SETUP") {
    const syarat: Array<[boolean, string]> = [
      [x.skor >= b.kandidat, `skor ${x.skor.toFixed(0)} ≥ ${b.kandidat}`],
      [(x.aksel.d15 ?? -99) >= 5, `d15 ${x.aksel.d15 ?? "?"} ≥ +5`],
      [!t.breakdown, "bukan breakdown"],
      [(t.liqTren15Pct ?? 0) >= -5, `liq tren ${t.liqTren15Pct === null ? "?" : t.liqTren15Pct.toFixed(0) + "%"} ≥ −5%`],
      [t.walletQ === null || t.walletQ >= 40, `walletQ ${t.walletQ ?? "null"}`],
      [hf.lolos, hf.lolos ? "hard filter lolos" : `hard filter: ${hf.alasan.join("; ")}`],
      [x.tier !== 2 || x.konfirmasiTier2 >= p.tier2MinKonfirmasi, x.tier === 2 ? `tier 2 konfirmasi ${x.konfirmasiTier2}/4` : "bukan tier 2"],
    ];
    const gagal = syarat.filter(([ok]) => !ok);
    if (gagal.length === 0) { alasan.push(...syarat.map(([, s]) => s)); return pindah("KANDIDAT", "naik"); }
    if (x.skor >= b.kandidat) alasan.push(`KANDIDAT ditahan: ${gagal.map(([, s]) => s).join("; ")}`);
    return { keadaan: k, dari, ke: dari, arah: null, alasan, entryDitahan: null };
  }
  if (dari === "KANDIDAT") {
    const konfirmasiStruktur = t.reclaim || t.higherLow || t.flat;
    const lolosSkor = x.skor >= b.entry || (x.skor >= b.entryAksel && x.aksel.rezimBerubah && konfirmasiStruktur);
    if (!lolosSkor) return { keadaan: k, dari, ke: dari, arah: null, alasan, entryDitahan: null };
    const ket = x.skor >= b.entry ? `skor ${x.skor.toFixed(0)} ≥ ${b.entry}${early ? " (EARLY)" : ""}` : `skor ${x.skor.toFixed(0)} ≥ ${b.entryAksel} + rezim berubah + ${t.reclaim ? "reclaim" : t.higherLow ? "HL" : "flat"}`;
    // (c) rezim berubah wajib: skor tinggi yang datar/menurun bukan ENTRY (bukan keputusan lewat — hanya belum saatnya)
    if (tm.rezimWajib && !x.aksel.rezimBerubah) return { keadaan: k, dari, ke: dari, arah: null, alasan: [ket, `ENTRY menunggu rezim berubah (d15 ${x.aksel.d15 ?? "?"}, naik ${x.aksel.naikBerturut}×)`], entryDitahan: null };
    if (!hf.lolos) return { keadaan: k, dari, ke: dari, arah: null, alasan: [ket, `hard filter: ${hf.alasan.join("; ")}`], entryDitahan: { jenis: "tolak", alasan: `hard filter: ${hf.alasan.join("; ")}` } };
    // (a) dasar stabil: kompresi ≥ N menit di WATCH/SETUP ATAU reclaim/HL ≤ jendela
    const kompresi = k.menitKompresi ?? 0;
    const strukturBaru = k.strukturPada !== null && k.strukturPada !== undefined && x.ts - k.strukturPada <= tm.strukturJendelaMenit * 60_000;
    if (kompresi < tm.kompresiMenitMin && !strukturBaru) {
      const a = `tanpa dasar stabil: kompresi ${kompresi.toFixed(0)} mnt < ${tm.kompresiMenitMin} & tanpa reclaim/HL ${tm.strukturJendelaMenit} mnt terakhir`;
      return { keadaan: k, dari, ke: dari, arah: null, alasan: [ket, a], entryDitahan: { jenis: "lewat", alasan: a } };
    }
    // (b) anti-kejar dari dasar (median 15 mnt sebelum SETUP) + anti-kejar lama dari harga SETUP
    const dasar = k.hargaDasar ?? k.hargaSetup;
    if (x.harga !== null && dasar !== null && dasar !== undefined && dasar > 0 && x.harga > tm.antiKejarDasarKali * dasar) {
      const kali = x.harga / dasar;
      const a = `anti-kejar dasar: harga ${kali.toFixed(2)}× median 15 mnt pra-SETUP ${dasar.toPrecision(3)} (batas ${tm.antiKejarDasarKali}×)`;
      return { keadaan: k, dari, ke: dari, arah: null, alasan: [ket, a], entryDitahan: { jenis: "lewat", alasan: a } };
    }
    if (x.harga !== null && k.hargaSetup !== null && k.hargaSetup > 0 && x.harga > p.antiKejarKali * k.hargaSetup) {
      const kali = x.harga / k.hargaSetup;
      return { keadaan: k, dari, ke: dari, arah: null, alasan: [ket, `anti-kejar: harga ${kali.toFixed(2)}× harga SETUP (> ${p.antiKejarKali}×)`], entryDitahan: { jenis: "lewat", alasan: `anti-kejar: harga ${kali.toFixed(2)}× harga SETUP ${k.hargaSetup.toPrecision(3)} (batas ${p.antiKejarKali}×)` } };
    }
    alasan.push(ket, `dasar stabil (${strukturBaru ? "reclaim/HL baru" : `kompresi ${kompresi.toFixed(0)} mnt`}), harga ${x.harga?.toPrecision(3) ?? "?"} ≤ ${tm.antiKejarDasarKali}× dasar ${dasar?.toPrecision(3) ?? "?"}`);
    return pindah("ENTRY", "naik");
  }
  // ENTRY: bertahan sampai histeresis menurunkannya
  return { keadaan: k, dari, ke: dari, arah: null, alasan, entryDitahan: null };
}
