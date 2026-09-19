// CEK MIKRO #1 — ABSORPTION > MOMENTUM (★5). Definisi pemilik: buy pressure naik, harga hampir tidak turun, supply terus
// diserap; harga 100→92→95→91→96→94→99 sementara VOLUME naik tiap bar, LIKUIDITAS stabil/naik pelan, WALLET mengakumulasi.
// Menutup kekurangan §2a atas `belajar/absorpsi.ts:137` (tidak diubah): tren volume per bin 5 m DIUJI, likuiditas harus
// stabil/naik (bukan sekadar "tidak anjlok"), bukti akumulasi wallet ≥ 1 WAJIB (tak terukur → UNKNOWN, bukan lolos).
import type { BinArus } from "../../keputusan/arusBin.js";
import { binSampai, hasil, jumlah, kunciW, nilaiAsOf, pct, berkode, takTerukur, volBin, type HasilMikro, type PembeliMikro, type TitikSeri } from "./tipe.js";

export interface MasukanAbsorpsi { asOf: number; bin: ReadonlyArray<BinArus>; seri: ReadonlyArray<TitikSeri>; pembeli?: ReadonlyArray<PembeliMikro> | null }
export const OPSI_ABSORPSI = {
  nBin: 7, minBinTerukur: 5,
  akhirMinPct: -5, lembahMinPct: -12,          // "hampir tidak turun": akhir ≥ −5 %, lembah ≥ −12 % (contoh pemilik: lembah −9 %, akhir −1 %)
  volNaikPorsiMin: 0.6, volParuhKali: 1.2,     // ≥ 60 % bar naik DAN rata paruh akhir ≥ 1,2× paruh awal
  serapRasioMin: 0.9,                          // Σ beli ≥ 0,9 × Σ jual, dan memang ADA jual yang diserap
  liqMinPct: -5, liqMaksPct: 25,               // stabil / naik pelan
  minAkumulator: 1,
};

export function cekAbsorpsi(m: MasukanAbsorpsi, o = OPSI_ABSORPSI): HasilMikro {
  const K = "absorpsi" as const;
  const bin = binSampai(m.bin, m.asOf, o.nBin);
  const terukur = bin.filter((b) => volBin(b) !== null);
  if (terukur.length < o.minBinTerukur) return berkode(terukur.length === 0 ? "FETCH_FAILED" : "PARTIAL_COVERAGE", takTerukur(K, m.asOf, `arus terukur hanya ${terukur.length}/${o.nBin} bin (minimum ${o.minBinTerukur})`, { nBin: bin.length, nTerukur: terukur.length }));
  const awal = terukur[0]!.mulai; const akhir = terukur[terukur.length - 1]!.akhir;
  const hAwal = nilaiAsOf(m.seri, awal, "harga"); const harga = terukur.map((b) => nilaiAsOf(m.seri, b.akhir, "harga"));
  const hTerbaca = harga.filter((h): h is number => h !== null);
  if (hAwal === null || hTerbaca.length < Math.ceil(terukur.length / 2) || harga[harga.length - 1] === null) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, "harga as-of per bin tidak terbaca", { nHarga: hTerbaca.length }));
  const dAkhirPct = (harga[harga.length - 1]! / hAwal - 1) * 100;
  const lembahPct = (Math.min(...hTerbaca) / hAwal - 1) * 100;
  const vol = terukur.map((b) => volBin(b)!);
  let naik = 0; for (let i = 1; i < vol.length; i++) if (vol[i]! > vol[i - 1]!) naik++;
  const porsiNaik = naik / (vol.length - 1);
  const tengah = Math.floor(vol.length / 2);
  const rata = (v: number[]): number => (v.length ? jumlah(v) / v.length : 0);
  const volKali = rata(vol.slice(0, tengah)) > 0 ? rata(vol.slice(vol.length - tengah)) / rata(vol.slice(0, tengah)) : null;
  const beli = terukur.map((b) => b.beliUsd!); const jual = terukur.map((b) => b.jualUsd!);
  const beliNaik = rata(beli.slice(beli.length - tengah)) > rata(beli.slice(0, tengah));
  const sBeli = jumlah(beli), sJual = jumlah(jual);
  const liqAwal = nilaiAsOf(m.seri, awal, "liq"); const liqAkhir = nilaiAsOf(m.seri, akhir, "liq");
  const dLiqPct = liqAwal !== null && liqAkhir !== null ? (liqAkhir / liqAwal - 1) * 100 : null;

  // Wallet mengakumulasi: beli di ≥ 2 bin dan TIDAK pernah menjual di jendela; atau daftar pembeli (nBeli ≥ 2, nJual 0, bukan transfer).
  const nBeliBin = new Map<string, number>(); const penjual = new Set<string>();
  for (const b of terukur) { for (const w of b.pembeli) nBeliBin.set(kunciW(w), (nBeliBin.get(kunciW(w)) ?? 0) + 1); for (const w of b.penjual) penjual.add(kunciW(w)); }
  const akum = new Set<string>();
  for (const [w, n] of nBeliBin) if (n >= 2 && !penjual.has(w)) akum.add(w);
  for (const p of m.pembeli ?? []) if (!p.viaTransfer && p.nBeli >= 2 && p.nJual === 0 && (p.masukTs === null || p.masukTs <= m.asOf)) akum.add(kunciW(p.wallet));
  const walletTerukur = nBeliBin.size > 0 || (m.pembeli?.length ?? 0) > 0;

  const syarat = {
    hargaTahan: dAkhirPct >= o.akhirMinPct && lembahPct >= o.lembahMinPct,
    volumeNaik: porsiNaik >= o.volNaikPorsiMin && volKali !== null && volKali >= o.volParuhKali,
    tekananBeli: beliNaik && sJual > 0 && sBeli >= sJual * o.serapRasioMin,
    likuiditas: dLiqPct === null ? null : dLiqPct >= o.liqMinPct && dLiqPct <= o.liqMaksPct,
    walletAkumulasi: walletTerukur ? akum.size >= o.minAkumulator : null,
  };
  const mentah = { nBin: terukur.length, dAkhirPct, lembahPct, porsiVolNaik: porsiNaik, volParuhKali: volKali, beliUsd: sBeli, jualUsd: sJual, beliNaik, liqAwal, liqAkhir, dLiqPct, nAkumulator: walletTerukur ? akum.size : null, syarat };
  const hilang = (Object.entries(syarat) as Array<[string, boolean | null]>).filter(([, v]) => v === null).map(([k]) => k);
  if (hilang.length) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, `syarat WAJIB tidak terukur: ${hilang.join(", ")} (UNKNOWN ≠ lolos)`, mentah, "UNKNOWN", 1 - hilang.length / 5));
  const ya = Object.values(syarat).filter((v) => v === true).length;
  const semua = ya === 5;
  const gagal = (Object.entries(syarat) as Array<[string, boolean | null]>).filter(([, v]) => v === false).map(([k]) => k);
  const nilai = semua ? 80 + Math.min(20, (volKali! - o.volParuhKali) * 20 + Math.min(akum.size, 3) * 3) : Math.min(49, ya * 12);
  return hasil(K, m.asOf, {
    nilai, vonis: semua ? "LOLOS" : ya >= 3 ? "WASPADA" : "GAGAL", label: semua ? "ABSORPSI" : "BUKAN_ABSORPSI", cakupan: 1, mentah,
    bukti: semua
      ? `harga ${pct(dAkhirPct)} (lembah ${pct(lembahPct)}) padahal volume ${volKali!.toFixed(1)}× & beli naik, likuiditas ${pct(dLiqPct)}, ${akum.size} wallet mengakumulasi`
      : `tidak terpenuhi: ${gagal.join(", ")} — harga ${pct(dAkhirPct)}, volume ${volKali === null ? "❔" : `${volKali.toFixed(1)}×`}, ${akum.size} wallet akumulasi`,
  });
}
