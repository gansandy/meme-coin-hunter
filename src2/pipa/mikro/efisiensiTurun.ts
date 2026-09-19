// CEK MIKRO #3 — DOWNSIDE EFFICIENCY (★5). Definisi pemilik: Price Response = ΔPrice ÷ Net Flow; jual $100k → −25 %, lalu
// jual $100k → −4 % = absorpsi; apakah pasar merespons BELI lebih efisien daripada JUAL.
// Koreksi PM: respons JUAL dan BELI DIPISAH (dua deret, bukan satu rasio campur); net flow ≈ 0 → UNKNOWN/tidak stabil,
// bukan rasio ekstrem; gross buy, gross sell, depth, respons harga DISIMPAN; guard `runner/metrik.ts` dipertahankan
// (|net flow| < 0,05 % depth → tidak dihitung; net sell < 0,2 % depth → tidak bermakna). Penyebut kanonik = net flow ÷ depth
// AWAL periode (`depthAsOf.ts`, dipanggil apa adanya: `responsPeriode` untuk angka bruto + `perubahanLp` untuk kesebandingan).
import type { BinArus } from "../../keputusan/arusBin.js";
import { OPSI_DEPTH, depthAsOf, perubahanLp, responsPeriode, type PeriodeDepth, type TitikDepth } from "../../keputusan/depthAsOf.js";
import { binSampai, hasil, median, nilaiAsOf, berkode, takTerukur, usd, type HasilMikro, type TitikSeri } from "./tipe.js";

export const GUARD_NET_FLOW_PCT = 0.05;   // = metrik.ts:161
export const GUARD_NET_ARAH_PCT = 0.2;    // = metrik.ts:164 (netSell ≥ 0,2 % likuiditas); dipakai simetris untuk sisi beli
export const OPSI_EFISIENSI = { maksPeriode: 8, lpUbahMaksPct: OPSI_DEPTH.lpUbahMaksPct };

export type KelasPeriode = "JUAL" | "BELI" | "TAK_STABIL" | "KECIL" | "UNKNOWN";
export interface ResponsMikro {
  t0: number; t1: number; kelas: KelasPeriode;
  beliUsd: number | null; jualUsd: number | null; netUsd: number | null; depthAwal: number | null;
  dHargaPct: number | null; netPctDepth: number | null;
  /** poin-persen harga per 1 % depth net flow SEARAH (jual: turun per net jual; beli: naik per net beli). */
  efisiensi: number | null;
  /** angka bruto `depthAsOf.responsPeriode` (penyebut jual bruto) — disimpan supaya rumus lama tetap terbaca. */
  perPctDepthBruto: number | null;
}

/** BARU (§2a: sisi BELI tidak pernah dihitung). Satu periode → kelas + efisiensi searah. */
export function responsDuaSisi(p: PeriodeDepth): ResponsMikro {
  const bruto = responsPeriode(p);
  const net = p.beliUsd !== null && p.jualUsd !== null ? p.beliUsd - p.jualUsd : null;
  const netPct = net !== null && p.depthAwal !== null && p.depthAwal > 0 ? (net / p.depthAwal) * 100 : null;
  const d = bruto.dHargaPct;
  let kelas: KelasPeriode = "UNKNOWN"; let ef: number | null = null;
  if (netPct !== null && d !== null) {
    if (Math.abs(netPct) < GUARD_NET_FLOW_PCT) kelas = "TAK_STABIL";
    else if (Math.abs(netPct) < GUARD_NET_ARAH_PCT) kelas = "KECIL";
    else if (netPct < 0) { kelas = "JUAL"; ef = Math.max(0, -d) / -netPct; }
    else { kelas = "BELI"; ef = Math.max(0, d) / netPct; }
  }
  return { t0: p.t0, t1: p.t1, kelas, beliUsd: p.beliUsd, jualUsd: p.jualUsd, netUsd: net, depthAwal: p.depthAwal, dHargaPct: d, netPctDepth: netPct, efisiensi: ef, perPctDepthBruto: bruto.perPctDepth };
}

/** Bin arus + seri (harga, likuiditas as-of) → periode. Depth = likuiditas pool yang DIKETAHUI pada awal periode. */
export function periodeDariBin(bin: ReadonlyArray<BinArus>, seri: ReadonlyArray<TitikSeri>, asOf: number): PeriodeDepth[] {
  const deret: TitikDepth[] = seri.filter((s) => s.ts <= asOf).map((s) => ({ ts: s.ts, depthUsd: s.liq })).sort((a, b) => a.ts - b.ts);
  return binSampai(bin, asOf).map((b) => ({
    t0: b.mulai, t1: b.akhir, hargaAwal: nilaiAsOf(seri, b.mulai, "harga"), hargaAkhir: nilaiAsOf(seri, b.akhir, "harga"),
    jualUsd: b.jualUsd, beliUsd: b.beliUsd, depthAwal: depthAsOf(deret, b.mulai), depthAkhir: depthAsOf(deret, b.akhir),
  }));
}

export interface MasukanEfisiensi { asOf: number; periode: ReadonlyArray<PeriodeDepth> }

export function cekEfisiensiTurun(m: MasukanEfisiensi, o = OPSI_EFISIENSI): HasilMikro {
  const K = "efisiensiTurun" as const;
  const per = m.periode.filter((p) => p.t1 <= m.asOf).sort((a, b) => a.t0 - b.t0).slice(-o.maksPeriode);
  if (!per.length) return berkode("FETCH_FAILED", takTerukur(K, m.asOf, "tidak ada periode arus tertutup", {}));
  const r = per.map(responsDuaSisi);
  const hitung = (k: KelasPeriode): number => r.filter((x) => x.kelas === k).length;
  const jual = r.filter((x) => x.kelas === "JUAL"); const beli = r.filter((x) => x.kelas === "BELI");
  const mentahDasar = { periode: r, nJual: jual.length, nBeli: beli.length, nTakStabil: hitung("TAK_STABIL"), nKecil: hitung("KECIL"), nUnknown: hitung("UNKNOWN"), guard: { netFlowPct: GUARD_NET_FLOW_PCT, netArahPct: GUARD_NET_ARAH_PCT } };
  const efBeli = beli.length ? beli[beli.length - 1]!.efisiensi : null;
  if (!jual.length) {
    const alasan = hitung("UNKNOWN") === r.length ? "depth/harga/arus periode tidak terukur"
      : hitung("TAK_STABIL") + hitung("KECIL") === r.length - hitung("UNKNOWN") ? "net flow ≈ 0 di semua periode — rasio TIDAK STABIL, tidak dihitung"
        : "tidak ada periode net jual bermakna (tidak ada tekanan untuk diserap)";
    return berkode(beli.length || hitung("TAK_STABIL") + hitung("KECIL") > 0 ? "NO_PATTERN" : "FETCH_FAILED", takTerukur(K, m.asOf, alasan, { ...mentahDasar, efBeliKini: efBeli }, beli.length ? "TANPA_TEKANAN_JUAL" : hitung("TAK_STABIL") ? "TAK_STABIL" : "UNKNOWN", 0.3));
  }
  const kini = jual[jual.length - 1]!; const lalu = jual.slice(0, -1);
  if (!lalu.length) return berkode("WARMING_UP", takTerukur(K, m.asOf, `baru satu periode net jual (${usd(kini.jualUsd)} → ${kini.dHargaPct!.toFixed(1)} %) — belum ada pembanding`, { ...mentahDasar, efJualKini: kini.efisiensi, efBeliKini: efBeli }, "SATU_PERIODE", 0.5));
  // Kesebandingan: LP berubah besar antar periode = perubahan kedalaman menyamar sebagai perubahan respons.
  const pKini = per.find((p) => p.t0 === kini.t0)!; const pLalu = per.find((p) => p.t0 === lalu[lalu.length - 1]!.t0)!;
  const lpUbah = perubahanLp(pKini, pLalu);
  if (lpUbah !== null && lpUbah > o.lpUbahMaksPct) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, `LP berubah ${lpUbah.toFixed(0)} % antar periode — TAK SEBANDING`, { ...mentahDasar, lpUbahPct: lpUbah }, "TAK_SEBANDING", 0.5));
  const efLalu = median(lalu.map((x) => x.efisiensi!))!;
  const efKini = kini.efisiensi!;
  // efLalu = 0 → jual sebelumnya pun tidak menekan harga: tidak ada yang bisa "membaik"; nilai dari efKini absolut.
  const rasioJual = efLalu > 0 ? efKini / efLalu : null;
  const rasioBeliJual = efBeli !== null && efKini > 0 ? efBeli / efKini : null;
  let nilai = rasioJual === null ? (efKini <= 0.3 ? 70 : efKini <= 1 ? 50 : 25)
    : rasioJual <= 0.25 ? 90 : rasioJual <= 0.5 ? 78 : rasioJual <= 0.8 ? 62 : rasioJual <= 1.2 ? 45 : 20;
  if (rasioBeliJual !== null) nilai += rasioBeliJual > 1 ? 8 : rasioBeliJual < 0.5 ? -8 : 0;
  const membaik = rasioJual !== null ? rasioJual <= 0.8 : efKini <= 0.3;
  const memburuk = rasioJual !== null && rasioJual > 1.2;
  const sblm = lalu[lalu.length - 1]!;
  return hasil(K, m.asOf, {
    nilai, vonis: membaik ? "LOLOS" : memburuk ? "GAGAL" : "WASPADA", label: membaik ? "ABSORPSI" : memburuk ? "MAKIN_RAPUH" : "DATAR",
    cakupan: efBeli !== null ? 1 : 0.8,
    mentah: { ...mentahDasar, efJualKini: efKini, efJualLalu: efLalu, rasioJual, efBeliKini: efBeli, rasioBeliJual, lpUbahPct: lpUbah },
    bukti: `net jual ${usd(-(sblm.netUsd ?? 0))} → ${sblm.dHargaPct!.toFixed(1)} %, kini net jual ${usd(-(kini.netUsd ?? 0))} → ${kini.dHargaPct!.toFixed(1)} % (respons ${rasioJual === null ? "❔" : `${rasioJual.toFixed(2)}×`}); beli ${efBeli === null ? "❔" : efBeli.toFixed(2)} vs jual ${efKini.toFixed(2)} pp/%depth`,
  });
}
