// CEK MIKRO #2 — FAILED BREAKDOWN RECLAIM (★5). Definisi pemilik: harga menembus support → diserap → merebut kembali
// support → pembeli kembali. Koreksi PM: WICK-SWEEP ≠ CLOSE-BREAKDOWN — DUA pola disimpan terpisah; support harus
// SUDAH TERBENTUK SEBELUM pemicu. §2a: tiga dari empat implementasi lama sebenarnya breakout atap zona; yang benar hanya
// `runner/metrik.ts:208` (jebol L×0,99 lalu rebut) — toleransi 1 % itu dipertahankan di sini. Support diambil dari
// `penulisRencana.levelStruktur` (dipanggil, tidak diubah) atas lilin SEBELUM lilin pemicu saja.
import type { BinArus } from "../../keputusan/arusBin.js";
import { levelStruktur, OPSI_RENCANA, type LevelStruktur, type LilinMc, type OpsiRencana } from "../../belajar/penulisRencana.js";
import { binSampai, hasil, lilinTertutup, median, berkode, takTerukur, usd, PANJANG_LILIN_MS, type HasilMikro } from "./tipe.js";

export interface MasukanReclaim { asOf: number; lilin: ReadonlyArray<LilinMc>; bin?: ReadonlyArray<BinArus> | null; opsiLevel?: Partial<OpsiRencana> }
export type PolaReclaim = "CLOSE_BREAKDOWN_RECLAIM" | "WICK_SWEEP_RECLAIM" | "JEBOL_BELUM_REBUT" | "BREAKDOWN" | "REBUT_LALU_JEBOL_LAGI" | "TANPA_JEBOL" | "UNKNOWN";
export const OPSI_RECLAIM = {
  minLilin: 12, jendelaBar: 12,      // pemicu dicari di 12 lilin 15 m terakhir (3 jam)
  tolJebol: 0.01,                    // = metrik.ts: tembus bila < garis × 0,99
  maksBarRebut: 4,                   // rebut ≤ 4 lilin (1 jam) sesudah tutup di bawah support
  maksTembusPct: 15,                 // "diserap": lembah selama di bawah support ≤ 15 % di bawah garis
  segarBar: 4, nBaseline: 8,
};

interface Peristiwa { jenis: "close" | "wick"; j: number; zona: LevelStruktur; garis: number }

export function cekReclaim(m: MasukanReclaim, o = OPSI_RECLAIM): HasilMikro {
  const K = "reclaim" as const;
  const l = lilinTertutup(m.lilin, m.asOf);
  const n = l.length;
  if (n < o.minLilin) return berkode("WARMING_UP", takTerukur(K, m.asOf, `hanya ${n} lilin 15 m tertutup (minimum ${o.minLilin})`, { nLilin: n }));
  const opsi: OpsiRencana = { ...OPSI_RENCANA, ...(m.opsiLevel ?? {}) };
  let ev: Peristiwa | null = null; let adaSupport = false;
  for (let j = Math.max(8, n - o.jendelaBar); j < n; j++) {
    const sebelum = l.slice(0, j);                                   // support HANYA dari lilin sebelum pemicu
    const zona = levelStruktur(sebelum, opsi).sort((a, b) => b.hi - a.hi).slice(0, 2);
    if (zona.length) adaSupport = true;
    const c = l[j]!; const p = l[j - 1]!;
    for (const z of zona) {
      const garis = z.lo;
      if (p.close < garis) continue;                                  // pemicu = tembusan PERTAMA
      if (c.close < garis * (1 - o.tolJebol)) { ev = { jenis: "close", j, zona: z, garis }; break; }
      if (c.low < garis * (1 - o.tolJebol) && c.close >= garis) { ev = { jenis: "wick", j, zona: z, garis }; break; }
    }
  }
  if (!ev) {
    if (!adaSupport) return berkode("NO_PATTERN", takTerukur(K, m.asOf, "belum ada support terbentuk di bawah harga (levelStruktur kosong)", { nLilin: n, pola: "UNKNOWN" }));
    return hasil(K, m.asOf, { status: "NO_PATTERN", nilai: 45, vonis: "WASPADA", label: "TANPA_JEBOL", cakupan: 1, mentah: { pola: "TANPA_JEBOL", nLilin: n }, bukti: `support ada tetapi tidak pernah ditembus dalam ${o.jendelaBar} lilin — BUKAN reclaim` });
  }
  const { j, garis, zona } = ev;
  let k = -1;
  if (ev.jenis === "wick") k = j;
  else for (let i = j + 1; i <= Math.min(n - 1, j + o.maksBarRebut); i++) if (l[i]!.close >= garis) { k = i; break; }
  const sampai = k >= 0 ? k : n - 1;
  const lembah = Math.min(...l.slice(j, sampai + 1).map((c) => c.low));
  const tembusPct = (1 - lembah / garis) * 100;
  const diserap = tembusPct <= o.maksTembusPct;
  const bertahan = l[n - 1]!.close >= garis;
  const basis = { jenisPemicu: ev.jenis, tsPemicu: l[j]!.ts, tsRebut: k >= 0 ? l[k]!.ts : null, garisSupport: garis, zona: { lo: zona.lo, hi: zona.hi, jenis: zona.jenis, sentuh: zona.sentuh }, tembusPct, diserap, bertahan, barSejakRebut: k >= 0 ? n - 1 - k : null };

  if (k < 0) {
    const masihBisa = n - 1 - j < o.maksBarRebut;
    const pola: PolaReclaim = masihBisa ? "JEBOL_BELUM_REBUT" : "BREAKDOWN";
    return hasil(K, m.asOf, { nilai: masihBisa ? 20 : 5, vonis: "GAGAL", label: pola, cakupan: 1, mentah: { ...basis, pola }, bukti: `tutup di bawah support ${usd(garis)} (tembus ${tembusPct.toFixed(1)} %) dan ${masihBisa ? "belum" : "TIDAK"} direbut kembali` });
  }
  if (!bertahan) return hasil(K, m.asOf, { nilai: 10, vonis: "GAGAL", label: "REBUT_LALU_JEBOL_LAGI", cakupan: 1, mentah: { ...basis, pola: "REBUT_LALU_JEBOL_LAGI" }, bukti: `support ${usd(garis)} sempat direbut lalu hilang lagi` });

  // "Pembeli kembali": beli sesudah rebut > median beli baseline SEBELUM pemicu. Arus tak ada → proksi volume lilin (berlabel).
  let pembeliKembali: boolean | null = null; let sumberPembeli: "arus" | "proksi-volume-lilin" | null = null; let beliSesudah: number | null = null; let beliBaseline: number | null = null;
  const bin = m.bin ? binSampai(m.bin, m.asOf) : [];
  const sesudah = bin.filter((b) => b.akhir > l[k]!.ts && b.beliUsd !== null);
  const dasar = bin.filter((b) => b.akhir <= l[j]!.ts && b.beliUsd !== null).slice(-o.nBaseline);
  if (sesudah.length && dasar.length >= 3) {
    beliSesudah = Math.max(...sesudah.map((b) => b.beliUsd!)); beliBaseline = median(dasar.map((b) => b.beliUsd!));
    pembeliKembali = beliBaseline !== null && beliSesudah > beliBaseline; sumberPembeli = "arus";
  } else {
    const vDasar = median(l.slice(Math.max(0, j - o.nBaseline), j).map((c) => c.vol));
    const c = l[k]!;
    if (vDasar !== null && vDasar > 0) { pembeliKembali = c.vol > vDasar && c.close > c.open; sumberPembeli = "proksi-volume-lilin"; beliSesudah = c.vol; beliBaseline = vDasar; }
  }
  const pola: PolaReclaim = ev.jenis === "close" ? "CLOSE_BREAKDOWN_RECLAIM" : "WICK_SWEEP_RECLAIM";
  const segar = n - 1 - k < o.segarBar;
  const lengkap = diserap && pembeliKembali === true;
  const nilai = ev.jenis === "close" ? (lengkap ? (segar ? 90 : 75) : 55) : (lengkap ? (segar ? 72 : 62) : 50);
  const menit = Math.round((l[k]!.ts - l[j]!.ts + PANJANG_LILIN_MS) / 60_000);
  return hasil(K, m.asOf, {
    nilai, vonis: lengkap ? "LOLOS" : "WASPADA", label: pola, cakupan: sumberPembeli === "arus" ? 1 : sumberPembeli ? 0.7 : 0.5,
    mentah: { ...basis, pola, pembeliKembali, sumberPembeli, beliSesudah, beliBaseline, segar },
    bukti: `${ev.jenis === "close" ? "TUTUP di bawah" : "sumbu menyapu"} support ${usd(garis)} (tembus ${tembusPct.toFixed(1)} %), direbut ${ev.jenis === "wick" ? "di lilin yang sama" : `dalam ${menit} mnt`}; pembeli kembali: ${pembeliKembali === null ? "❔" : pembeliKembali ? "ya" : "tidak"}${sumberPembeli === "proksi-volume-lilin" ? " (proksi volume lilin)" : ""}`,
  });
}
