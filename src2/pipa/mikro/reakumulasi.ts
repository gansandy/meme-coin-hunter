// CEK MIKRO #4 — UGLY REACCUMULATION (★5). Definisi pemilik: kompresi volatilitas + likuiditas bertahan + absorpsi
// BERULANG, di chart DAN wallet. §2a: `runner/akselerasi.ts:171` hanya mengukur volatilitas harga (menit kompresi);
// ambang kompresinya (|Δ15 m| ≤ `TIMING_DEFAULT.kompresiD15MaksPct`) dipakai ulang di sini, lalu DITAMBAH: likuiditas
// bertahan + hitungan absorpsi berulang (periode net jual yang nyaris tidak menekan harga) + kualitas wallet tidak turun.
import type { BinArus } from "../../keputusan/arusBin.js";
import type { PeriodeDepth } from "../../keputusan/depthAsOf.js";
import type { LilinMc } from "../../belajar/penulisRencana.js";
import { TIMING_DEFAULT } from "../../runner/akselerasi.js";
import { responsDuaSisi } from "./efisiensiTurun.js";
import { bermutu, binSampai, hasil, kunciW, lilinTertutup, median, nilaiAsOf, pct, berkode, takTerukur, type HasilMikro, type TierWallet, type TitikSeri } from "./tipe.js";

export interface MasukanReakumulasi {
  asOf: number; lilin: ReadonlyArray<LilinMc>; seri: ReadonlyArray<TitikSeri>;
  periode: ReadonlyArray<PeriodeDepth>;
  bin?: ReadonlyArray<BinArus> | null;
  /** tier wallet as-of (lihat `tipe.tierSah`); null = kualitas wallet TIDAK terukur. */
  tier?: Map<string, TierWallet> | null;
}
export const OPSI_REAKUMULASI = {
  nKini: 8, nLalu: 16,               // 2 jam terakhir vs 4 jam sebelumnya
  rasioRentangMaks: 0.7,             // median rentang lilin kini ≤ 0,7 × sebelumnya
  barTenangMin: 4,                   // ≥ 4 lilin berturut |Δ| ≤ ambang kompresi
  liqBertahanMin: 0.9,
  efAbsorpsiMaks: 0.5,               // periode net jual dengan respons ≤ 0,5 pp per 1 % depth = terserap
  minAbsorpsi: 2,                    // "BERULANG"
};

export function cekReakumulasi(m: MasukanReakumulasi, o = OPSI_REAKUMULASI): HasilMikro {
  const K = "reakumulasi" as const;
  const l = lilinTertutup(m.lilin, m.asOf);
  if (l.length < o.nKini + o.nLalu) return berkode("WARMING_UP", takTerukur(K, m.asOf, `hanya ${l.length} lilin tertutup (butuh ${o.nKini + o.nLalu})`, { nLilin: l.length }));
  const kini = l.slice(-o.nKini); const lalu = l.slice(-(o.nKini + o.nLalu), -o.nKini);
  const rentang = (c: LilinMc): number => (c.high - c.low) / c.close * 100;
  const rKini = median(kini.map(rentang))!; const rLalu = median(lalu.map(rentang))!;
  const rasioRentang = rLalu > 0 ? rKini / rLalu : null;
  let barTenang = 0;
  for (let i = l.length - 1; i >= 0; i--) { const c = l[i]!; if (Math.abs(c.close / c.open - 1) * 100 <= TIMING_DEFAULT.kompresiD15MaksPct) barTenang++; else break; }
  const kompresi = rasioRentang !== null && rasioRentang <= o.rasioRentangMaks && barTenang >= o.barTenangMin;

  const t0 = kini[0]!.ts;
  const liqAwal = nilaiAsOf(m.seri, t0, "liq"); const liqAkhir = nilaiAsOf(m.seri, m.asOf, "liq");
  const liqBertahan = liqAwal !== null && liqAkhir !== null ? liqAkhir >= liqAwal * o.liqBertahanMin : null;

  const r = m.periode.filter((p) => p.t1 <= m.asOf && p.t0 >= t0).map(responsDuaSisi);
  const jual = r.filter((x) => x.kelas === "JUAL");
  const nAbsorpsi = jual.filter((x) => x.efisiensi !== null && x.efisiensi <= o.efAbsorpsiMaks).length;
  const arusTerukur = r.some((x) => x.kelas !== "UNKNOWN");
  const absorpsiBerulang = arusTerukur ? nAbsorpsi >= o.minAbsorpsi : null;

  // WALLET: jumlah pembeli bermutu (tier A/B) paruh akhir ≥ paruh awal DAN ≥ 1.
  let walletOk: boolean | null = null; let mutuAwal: number | null = null; let mutuAkhir: number | null = null;
  const bin = m.bin ? binSampai(m.bin, m.asOf).filter((b) => b.mulai >= t0) : [];
  if (m.tier && bin.some((b) => b.pembeli.length > 0)) {
    const tengah = Math.floor(bin.length / 2);
    const hit = (bs: BinArus[]): number => { const s = new Set<string>(); for (const b of bs) for (const w of b.pembeli) if (bermutu(m.tier!.get(kunciW(w)))) s.add(kunciW(w)); return s.size; };
    mutuAwal = hit(bin.slice(0, tengah)); mutuAkhir = hit(bin.slice(tengah));
    walletOk = mutuAkhir >= 1 && mutuAkhir >= mutuAwal;
  }
  const mentah = { rentangKiniPct: rKini, rentangLaluPct: rLalu, rasioRentang, barTenang, kompresi, liqAwal, liqAkhir, liqBertahan, nPeriodeJual: jual.length, nAbsorpsi, absorpsiBerulang, walletBermutuAwal: mutuAwal, walletBermutuAkhir: mutuAkhir, walletOk };
  if (liqBertahan === null || absorpsiBerulang === null) {
    return berkode("PARTIAL_COVERAGE", takTerukur(K, m.asOf, `sisi CHART tidak lengkap: ${[liqBertahan === null ? "likuiditas" : "", absorpsiBerulang === null ? "arus (absorpsi berulang)" : ""].filter(Boolean).join(", ")} tidak terukur`, mentah, "UNKNOWN", 0.4));
  }
  const chart = [kompresi, liqBertahan, absorpsiBerulang];
  const nChart = chart.filter(Boolean).length;
  const chartLolos = nChart === 3;
  let nilai: number; let vonis: HasilMikro["vonis"]; let label: string;
  if (chartLolos && walletOk === true) { nilai = 85 + Math.min(10, (nAbsorpsi - o.minAbsorpsi) * 5); vonis = "LOLOS"; label = "REAKUMULASI_CHART_DAN_WALLET"; }
  else if (chartLolos && walletOk === null) { nilai = 58; vonis = "WASPADA"; label = "REAKUMULASI_CHART_SAJA"; }   // wallet hilang TIDAK menaikkan
  else if (chartLolos) { nilai = 45; vonis = "WASPADA"; label = "CHART_TANPA_WALLET"; }
  // PIPA-RD-2: ★5 GAGAL kini MEMBLOKIR ready entry → GAGAL hanya untuk bukti MELAWAN (likuiditas tidak bertahan). Pola yang
  // sekadar TIDAK ADA (belum kompresi / absorpsi belum berulang) = WASPADA, sejajar dengan #2 TANPA_JEBOL. Nilai tidak berubah.
  else { nilai = nChart * 12; vonis = liqBertahan === false ? "GAGAL" : "WASPADA"; label = liqBertahan === false ? "LIKUIDITAS_TIDAK_BERTAHAN" : "BUKAN_REAKUMULASI"; }
  return hasil(K, m.asOf, {
    nilai, vonis, label, cakupan: walletOk === null ? 0.75 : 1, mentah,
    bukti: `rentang lilin ${rasioRentang === null ? "❔" : `${rasioRentang.toFixed(2)}×`} (${barTenang} lilin tenang), likuiditas ${pct(liqAwal && liqAkhir ? (liqAkhir / liqAwal - 1) * 100 : null)}, ${nAbsorpsi} jual terserap dari ${jual.length}; wallet bermutu ${walletOk === null ? "❔" : `${mutuAwal}→${mutuAkhir}`}`,
  });
}
