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

// ─────────── ARUS-2: pelengkap TINGKAT-AGREGAT (PIPA-RD-3) ───────────
// Dipakai HANYA bila arus per-trade (bin baku maupun jendela efektif) tidak terukur. Dua total volume 1 jam DexScreener yang TIDAK
// tumpang tindih (as-of asOf−60 m dan as-of asOf) — BUKAN bin 5 menit tiruan, BUKAN transaksi. Agregat TIDAK punya wallet dan TIDAK
// memisahkan USD beli/jual, jadi: (1) yang dibandingkan volume TOTAL; (2) cabang SERAP vs DISTRIBUSI (butuh smart wallet) SELALU
// ❔; hanya VOLUME_DATAR dan EKSPANSI_SEHAT yang bisa diputuskan; (3) cakupan 0,5 + `mentah.sumber = "agregat"` — komponen arus
// WAJIB yang HANYA terisi dari agregat tetap dianggap tidak terukur (runnerDetection.tandaiArusAgregat).
export interface AgregatVolume { tsAwal: number; tsAkhir: number; volAwalUsd: number; volAkhirUsd: number; nBeliAkhir: number | null; nJualAkhir: number | null; sumber: string }
export interface MasukanVolumeAgregat { asOf: number; agregat: AgregatVolume | null; seri: ReadonlyArray<TitikSeri> }

export function cekVolumeAgregat(m: MasukanVolumeAgregat, o = OPSI_VOLUME): HasilMikro {
  const K = "volumeTanpaHarga" as const; const JAM = 3600e3;
  const a = m.agregat;
  if (!a || a.tsAkhir > m.asOf || a.tsAwal > m.asOf - JAM) return berkode("FETCH_FAILED", takTerukur(K, m.asOf, "agregat volume 1 jam as-of tidak tersedia", { sumber: "agregat" }));
  const h = (ts: number): number | null => nilaiAsOf(m.seri, ts, "harga");
  const h0 = h(m.asOf - 2 * JAM), h1 = h(m.asOf - JAM), h2 = h(m.asOf);
  if (h0 === null || h1 === null || h2 === null) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, "agregat: harga as-of 2 jam/1 jam/kini tidak terbaca", { sumber: "agregat", volAwalUsd: a.volAwalUsd, volAkhirUsd: a.volAkhirUsd }));
  const dA = (h1 / h0 - 1) * 100, dB = (h2 / h1 - 1) * 100;
  const volKali = a.volAwalUsd > 0 ? a.volAkhirUsd / a.volAwalUsd : null;
  const volNaik = volKali !== null ? volKali >= o.volNaikKali : a.volAkhirUsd > 0;
  const rA = a.volAwalUsd > 0 ? dA / (a.volAwalUsd / 1000) : null; const rB = a.volAkhirUsd > 0 ? dB / (a.volAkhirUsd / 1000) : null;
  const responsTurun = dB <= o.hargaDatarPct || (rA !== null && rB !== null && rA > 0 && rB < rA * o.responsTurunKali);
  const mentah = { sumber: "agregat", keterangan: a.sumber, jendela: "1 jam vs 1 jam sebelumnya (volume TOTAL)", volAwalUsd: a.volAwalUsd, volAkhirUsd: a.volAkhirUsd, volKali, dHargaAwalPct: dA, dHargaAkhirPct: dB, volNaik, responsTurun, nBeliAkhir: a.nBeliAkhir, nJualAkhir: a.nJualAkhir, smartArah: null };
  const teks = `[AGREGAT 1 j vs 1 j, volume total, tanpa wallet] volume ${volKali === null ? "❔" : `${volKali.toFixed(1)}×`}, harga jam terakhir ${pct(dB)}`;
  if (!volNaik) return hasil(K, m.asOf, { status: "NO_PATTERN", nilai: 40, vonis: "WASPADA", label: "VOLUME_DATAR", cakupan: 0.5, mentah, bukti: `volume tidak berekspansi — ${teks}` });
  if (!responsTurun) return hasil(K, m.asOf, { nilai: 75, vonis: "LOLOS", label: "EKSPANSI_SEHAT", cakupan: 0.5, mentah, bukti: `volume naik DAN harga merespons — ${teks}` });
  return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, `volume naik tanpa respons harga — SERAP vs DISTRIBUSI butuh smart wallet per transaksi; agregat TIDAK boleh mengisinya — ${teks}`, mentah, "UNKNOWN", 0.3));
}
