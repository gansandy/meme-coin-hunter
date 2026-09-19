// CEK MIKRO #6 — WALLET ROTATION > WALLET COUNT (★4). Definisi pemilik: pembeli lama take profit → wallet baru
// BERKUALITAS menyerap → harga tidak runtuh. Koreksi PM: bedakan RETENSI wallet yang sama vs PERGANTIAN wallet.
// §2a: `metrik.hitungRotasiHolder` hanya menghitung alamat; `kawanan` = jual A→beli B (RH saja). Di sini rotasi berbobot
// KUALITAS (konsep `walletKonfirmasi.RotasiWallet.masukBerkualitas`): siapa yang keluar, siapa yang masuk, harga bertahan?
import type { BinArus } from "../../keputusan/arusBin.js";
import { bermutu, binSampai, hasil, kunciW, nilaiAsOf, pct, berkode, takTerukur, type HasilMikro, type TierWallet, type TitikSeri } from "./tipe.js";

export interface MasukanRotasi {
  asOf: number; bin: ReadonlyArray<BinArus>; seri: ReadonlyArray<TitikSeri>;
  /** wallet yang SUDAH membeli sebelum jendela (pemegang lama yang kita kenal). null = tidak diketahui. */
  pemegangLama: ReadonlyArray<string> | null;
  tier: Map<string, TierWallet> | null;
}
export const OPSI_ROTASI = { nBin: 8, minWallet: 4, hargaBertahanMinPct: -10, porsiBaruMin: 0.5, mutuMin: 1, porsiMutuMin: 0.2 };
export type KelasRotasi = "ROTASI_SEHAT" | "ROTASI_TANPA_MUTU" | "RETENSI_WALLET_SAMA" | "KELUAR_TANPA_PENGGANTI" | "TANPA_ROTASI" | "UNKNOWN";

export function cekRotasiWallet(m: MasukanRotasi, o = OPSI_ROTASI): HasilMikro {
  const K = "rotasiWallet" as const;
  const bin = binSampai(m.bin, m.asOf, o.nBin);
  const pembeli = new Set<string>(); const penjual = new Set<string>();
  for (const b of bin) { for (const w of b.pembeli) pembeli.add(kunciW(w)); for (const w of b.penjual) penjual.add(kunciW(w)); }
  if (!bin.length || pembeli.size + penjual.size < o.minWallet) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, `arus per-wallet tidak cukup (${pembeli.size} pembeli, ${penjual.size} penjual teratribusi)`, { nBin: bin.length }));
  if (!m.pemegangLama) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, "pemegang lama tidak diketahui — retensi vs pergantian tidak bisa dibedakan", { nPembeli: pembeli.size, nPenjual: penjual.size }, "UNKNOWN", 0.4));
  const lama = new Set(m.pemegangLama.map(kunciW));
  const lamaKeluar = [...penjual].filter((w) => lama.has(w) && !pembeli.has(w));      // pemegang lama yang menjual & tidak membeli lagi
  const samaBeliLagi = [...pembeli].filter((w) => lama.has(w));                       // RETENSI: wallet yang sama menambah
  const baru = [...pembeli].filter((w) => !lama.has(w));                              // PERGANTIAN: wallet baru masuk
  const baruBertahan = baru.filter((w) => !penjual.has(w));
  const tierTerukur = m.tier !== null && baru.some((w) => m.tier!.has(w));
  const baruBermutu = m.tier ? baruBertahan.filter((w) => bermutu(m.tier!.get(w))).length : null;
  const h0 = nilaiAsOf(m.seri, bin[0]!.mulai, "harga"); const h1 = nilaiAsOf(m.seri, m.asOf, "harga");
  const dHargaPct = h0 !== null && h1 !== null ? (h1 / h0 - 1) * 100 : null;
  const hargaBertahan = dHargaPct === null ? null : dHargaPct >= o.hargaBertahanMinPct;
  const porsiBaru = pembeli.size ? baru.length / pembeli.size : 0;
  const mentah = { nPembeli: pembeli.size, nPenjual: penjual.size, nLamaKeluar: lamaKeluar.length, nSamaBeliLagi: samaBeliLagi.length, nBaru: baru.length, nBaruBertahan: baruBertahan.length, nBaruBermutu: baruBermutu, tierTerukur, porsiBaru, dHargaPct, hargaBertahan };
  if (hargaBertahan === null) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, "harga as-of tidak terbaca — 'harga tidak runtuh' tidak bisa dinilai", mentah, "UNKNOWN", 0.6));

  let kelas: KelasRotasi; let nilai: number; let vonis: HasilMikro["vonis"];
  if (!lamaKeluar.length) {
    if (samaBeliLagi.length > baru.length) { kelas = "RETENSI_WALLET_SAMA"; nilai = hargaBertahan ? 55 : 35; vonis = "WASPADA"; }
    else { kelas = "TANPA_ROTASI"; nilai = hargaBertahan ? 50 : 30; vonis = "WASPADA"; }
  } else if (!baruBertahan.length || !hargaBertahan) { kelas = "KELUAR_TANPA_PENGGANTI"; nilai = hargaBertahan ? 30 : 12; vonis = "GAGAL"; }
  else if (baruBermutu === null || !tierTerukur) return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, `${lamaKeluar.length} pemegang lama keluar, ${baruBertahan.length} wallet baru masuk, harga ${pct(dHargaPct)} — KUALITAS wallet baru tidak terukur`, mentah, "ROTASI_MUTU_UNKNOWN", 0.7));
  else if (baruBermutu >= o.mutuMin && baruBermutu / baruBertahan.length >= o.porsiMutuMin) { kelas = "ROTASI_SEHAT"; nilai = Math.min(95, 75 + baruBermutu * 5); vonis = "LOLOS"; }
  else { kelas = "ROTASI_TANPA_MUTU"; nilai = 42; vonis = "WASPADA"; }
  return hasil(K, m.asOf, {
    nilai, vonis, label: kelas, cakupan: tierTerukur ? 1 : 0.7, mentah,
    bukti: `${lamaKeluar.length} pemegang lama keluar · ${baruBertahan.length} wallet BARU masuk (${baruBermutu ?? "❔"} bermutu) · ${samaBeliLagi.length} wallet SAMA menambah · harga ${pct(dHargaPct)}`,
  });
}
