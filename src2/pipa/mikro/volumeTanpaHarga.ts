// CEK MIKRO #8 — VOLUME WITHOUT PRICE (★4). Definisi pemilik: buy volume ↑↑ + price response ↓ + likuiditas stabil +
// smart wallet ↑ = MENYERAP (bagus); volume ↑↑ + price response ↓ + smart wallet ↓ + likuiditas ↓ = DISTRIBUSI.
// §2a: `kualitasVolume` = deteksi volume PALSU (konsep lain, tidak dipakai). Volume yang SAMA bisa berarti dua hal —
// pembedanya smart wallet & likuiditas; bila keduanya tak terukur → UNKNOWN, bukan tebakan.
import type { BinArus } from "../../keputusan/arusBin.js";
import { bermutu, binSampai, hasil, jumlah, kunciW, nilaiAsOf, pct, berkode, takTerukur, type HasilMikro, type TierWallet, type TitikSeri } from "./tipe.js";

export interface MasukanVolume { asOf: number; bin: ReadonlyArray<BinArus>; seri: ReadonlyArray<TitikSeri>; tier: Map<string, TierWallet> | null }
export const OPSI_VOLUME = { nBin: 8, minBinTerukur: 6, volNaikKali: 1.5, responsTurunKali: 0.6, hargaDatarPct: 3, liqStabilPct: -5, liqTurunPct: -10 };
export type KelasVolume = "SERAP" | "DISTRIBUSI" | "EKSPANSI_SEHAT" | "VOLUME_DATAR" | "CAMPUR" | "UNKNOWN";

export function cekVolumeTanpaHarga(m: MasukanVolume, o = OPSI_VOLUME): HasilMikro {
  const K = "volumeTanpaHarga" as const;
  const bin = binSampai(m.bin, m.asOf, o.nBin).filter((b) => b.beliUsd !== null);
  if (bin.length < o.minBinTerukur) return berkode(bin.length === 0 ? "FETCH_FAILED" : "PARTIAL_COVERAGE", takTerukur(K, m.asOf, `volume beli terukur hanya ${bin.length} bin (minimum ${o.minBinTerukur})`, { nBin: bin.length }));
  const tengah = Math.floor(bin.length / 2);
  const A = bin.slice(0, tengah), B = bin.slice(bin.length - tengah);
  const beliA = jumlah(A.map((b) => b.beliUsd!)), beliB = jumlah(B.map((b) => b.beliUsd!));
  const h = (ts: number): number | null => nilaiAsOf(m.seri, ts, "harga");
  const dA = h(A[0]!.mulai) !== null && h(A[A.length - 1]!.akhir) !== null ? (h(A[A.length - 1]!.akhir)! / h(A[0]!.mulai)! - 1) * 100 : null;
  const dB = h(B[0]!.mulai) !== null && h(B[B.length - 1]!.akhir) !== null ? (h(B[B.length - 1]!.akhir)! / h(B[0]!.mulai)! - 1) * 100 : null;
  if (dA === null || dB === null) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, "harga as-of paruh jendela tidak terbaca", { beliA, beliB }));
  const liq0 = nilaiAsOf(m.seri, A[0]!.mulai, "liq"); const liq1 = nilaiAsOf(m.seri, m.asOf, "liq");
  const dLiqPct = liq0 !== null && liq1 !== null ? (liq1 / liq0 - 1) * 100 : null;
  // price response = Δharga % per $1k beli (paruh A vs B)
  const rA = beliA > 0 ? dA / (beliA / 1000) : null; const rB = beliB > 0 ? dB / (beliB / 1000) : null;
  const volNaik = beliA > 0 ? beliB / beliA >= o.volNaikKali : beliB > 0;
  const responsTurun = dB <= o.hargaDatarPct || (rA !== null && rB !== null && rA > 0 && rB < rA * o.responsTurunKali);
  // smart wallet: pembeli tier A/B unik paruh A vs B
  let smartA: number | null = null, smartB: number | null = null;
  if (m.tier && bin.some((b) => b.pembeli.length)) {
    const hit = (bs: BinArus[]): number => { const s = new Set<string>(); for (const b of bs) for (const w of b.pembeli) if (bermutu(m.tier!.get(kunciW(w)))) s.add(kunciW(w)); return s.size; };
    smartA = hit(A); smartB = hit(B);
  }
  const smartArah: "NAIK" | "TURUN" | "DATAR" | null = smartA === null || smartB === null ? null : smartB > smartA ? "NAIK" : smartB < smartA ? "TURUN" : smartB > 0 ? "DATAR" : "TURUN";
  const liqArah: "STABIL" | "TURUN" | "ANTARA" | null = dLiqPct === null ? null : dLiqPct >= o.liqStabilPct ? "STABIL" : dLiqPct <= o.liqTurunPct ? "TURUN" : "ANTARA";
  const mentah = { nBin: bin.length, beliAwalUsd: beliA, beliAkhirUsd: beliB, volKali: beliA > 0 ? beliB / beliA : null, dHargaAwalPct: dA, dHargaAkhirPct: dB, responsAwal: rA, responsAkhir: rB, volNaik, responsTurun, smartAwal: smartA, smartAkhir: smartB, smartArah, dLiqPct, liqArah };
  const teks = `beli ${beliA > 0 ? `${(beliB / beliA).toFixed(1)}×` : "❔"}, harga paruh akhir ${pct(dB)}, smart wallet ${smartArah === null ? "❔" : `${smartA}→${smartB}`}, likuiditas ${pct(dLiqPct)}`;
  if (!volNaik) return hasil(K, m.asOf, { status: "NO_PATTERN", nilai: 40, vonis: "WASPADA", label: "VOLUME_DATAR", cakupan: 1, mentah, bukti: `volume beli tidak berekspansi — ${teks}` });
  if (!responsTurun) return hasil(K, m.asOf, { nilai: 75, vonis: "LOLOS", label: "EKSPANSI_SEHAT", cakupan: smartArah === null ? 0.8 : 1, mentah, bukti: `volume naik DAN harga merespons — ${teks}` });
  if (smartArah === null || liqArah === null) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, `volume naik tanpa respons harga, tetapi ${[smartArah === null ? "smart wallet" : "", liqArah === null ? "likuiditas" : ""].filter(Boolean).join(" & ")} tidak terukur — SERAP vs DISTRIBUSI tidak bisa dibedakan`, mentah, "UNKNOWN", 0.5));
  const baik = (smartArah === "NAIK" || smartArah === "DATAR") && liqArah === "STABIL";
  const buruk = smartArah === "TURUN" && liqArah === "TURUN";
  const kelas: KelasVolume = baik ? "SERAP" : buruk ? "DISTRIBUSI" : "CAMPUR";
  return hasil(K, m.asOf, { nilai: baik ? (smartArah === "NAIK" ? 88 : 72) : buruk ? 10 : 42, vonis: baik ? "LOLOS" : buruk ? "GAGAL" : "WASPADA", label: kelas, cakupan: 1, mentah, bukti: `${kelas}: ${teks}` });
}
