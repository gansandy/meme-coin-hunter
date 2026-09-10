// AKSELERASI SKOR + STATE MACHINE PRA-ENTRY (10 Sep 2026, rencana cari-runner §2 & §3, PDF Mage bab 8
// "cari perubahan regime, bukan threshold statis": 42 → 47 → 51 → 58 → 64 → 72 → 81).
// Semua fungsi MURNI: dipakai bot (belajar/runnerWatch.ts), backtest, dan uji. Riwayat skor disimpan bot di kv
// rw_riwayat_<tokenId> (≤ 30 titik per menit); keadaan state di kv rw_state_<tokenId>.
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
}
export interface BatasPra { setup: number; setupAksel: number; kandidat: number; entry: number; entryAksel: number }
export interface ParamTransisi { batas: BatasPra; antiKejarKali: number; turunWatchMenit: number; turunSetupMenit: number; dropTanpaSetupJam: number; dropLiqPct: number; tier2MinKonfirmasi: number }
export const PARAM_TRANSISI_DEFAULT: ParamTransisi = { batas: { setup: 55, setupAksel: 48, kandidat: 65, entry: 75, entryAksel: 65 }, antiKejarKali: 1.5, turunWatchMenit: 15, turunSetupMenit: 10, dropTanpaSetupJam: 24, dropLiqPct: 50, tier2MinKonfirmasi: 3 };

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
  return { state, sejak: ts, masukPada: ts, hargaSetup: null, setupPernah: state !== "WATCH", bawah45Sejak: null, bawah55Sejak: null, tertinggi: state };
}

/** Satu langkah transisi (maks satu tingkat naik per tick). Tidak mengubah objek masukan. */
export function transisiState(kini: KeadaanPra, x: MasukanTransisi, p: ParamTransisi = PARAM_TRANSISI_DEFAULT): HasilTransisi {
  const k: KeadaanPra = { ...kini };
  const b = p.batas;
  const alasan: string[] = [];
  const t = x.hasil.tanda;
  const dari = k.state;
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

  const hf = x.hasil.hardFilter;
  // ---- naik (satu tingkat per tick): data mikro harus cukup (menitData ≥ 5 & aliran ada) dan hard filter lolos
  if (!x.hasil.dataCukup) { if (dari !== "ENTRY" && x.skor >= b.setupAksel) alasan.push("data mikro belum cukup (menitData < 5)"); return { keadaan: k, dari, ke: dari, arah: null, alasan, entryDitahan: null }; }
  if (dari === "WATCH") {
    const lolos = x.skor >= b.setup || (x.skor >= b.setupAksel && x.aksel.rezimBerubah);
    if (lolos && hf.lolos) {
      alasan.push(x.skor >= b.setup ? `skor ${x.skor.toFixed(0)} ≥ ${b.setup}` : `skor ${x.skor.toFixed(0)} ≥ ${b.setupAksel} + rezim berubah (d15 ${x.aksel.d15}, naik ${x.aksel.naikBerturut}×)`);
      k.hargaSetup = x.harga; k.setupPernah = true;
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
    const ket = x.skor >= b.entry ? `skor ${x.skor.toFixed(0)} ≥ ${b.entry}` : `skor ${x.skor.toFixed(0)} ≥ ${b.entryAksel} + rezim berubah + ${t.reclaim ? "reclaim" : t.higherLow ? "HL" : "flat"}`;
    if (!hf.lolos) return { keadaan: k, dari, ke: dari, arah: null, alasan: [ket, `hard filter: ${hf.alasan.join("; ")}`], entryDitahan: { jenis: "tolak", alasan: `hard filter: ${hf.alasan.join("; ")}` } };
    if (x.harga !== null && k.hargaSetup !== null && k.hargaSetup > 0 && x.harga > p.antiKejarKali * k.hargaSetup) {
      const kali = x.harga / k.hargaSetup;
      return { keadaan: k, dari, ke: dari, arah: null, alasan: [ket, `anti-kejar: harga ${kali.toFixed(2)}× harga SETUP (> ${p.antiKejarKali}×)`], entryDitahan: { jenis: "lewat", alasan: `anti-kejar: harga ${kali.toFixed(2)}× harga SETUP ${k.hargaSetup.toPrecision(3)} (batas ${p.antiKejarKali}×)` } };
    }
    alasan.push(ket, `harga ${x.harga?.toPrecision(3) ?? "?"} ≤ ${p.antiKejarKali}× harga SETUP ${k.hargaSetup?.toPrecision(3) ?? "?"}`);
    return pindah("ENTRY", "naik");
  }
  // ENTRY: bertahan sampai histeresis menurunkannya
  return { keadaan: k, dari, ke: dari, arah: null, alasan, entryDitahan: null };
}
