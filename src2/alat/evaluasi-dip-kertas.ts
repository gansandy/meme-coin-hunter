// EVALUASI PRASPESIFIKASI paper conv_d70 / conv_s50 / conv_k15 (ditulis 24 Sep 2026, SEBELUM data prospektif; arahan Astra).
// Jalankan sekali di akhir periode (18 Okt 2026) atau kapan saja untuk laporan sementara (label "SEMENTARA").
//   npx tsx src2/alat/evaluasi-dip-kertas.ts [--sejak <ms>] [--sampai <ms>]
// Endpoint PRIMER (praregistrasi, docs/riset/D70-paper-beku.md §VERSI 4): PnL bersih rekening S50 + drawdown, dan selisih S50 − k15
// per PELUANG yang sama. Semua status dilaporkan (tidak ada yang dibuang dari penyebut). Ketidakpastian: bootstrap blok per HARI
// sinyal (pasangan antar-arm dijaga dalam satu blok). D70 & subgroup = eksploratif.
import Database from "better-sqlite3";
import path from "node:path";

type Baris = { arm: string; ca: string; pada: number; status: string; harga_masuk: number | null; harga_keluar: number | null; harga_terakhir: number | null;
  mc_sinyal: number | null; q_gagal: string | null; keluar_ts: number | null; alasan_status: string | null };

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : null; };
const MODAL = 5, FEE_LEG = 0.0125, TETAP = 0.002; // biaya model Jupiter (quote sudah memuat fee AMM; ini cadangan konservatif)

/** Hasil bersih per 1 modal untuk satu baris; null = tidak berposisi (pantau/kedaluwarsa/tidak_terisi/dikecualikan). */
export function hasilBaris(b: Baris, stres: boolean): number | null {
  if (!b.harga_masuk || !["aktif", "tutup", "belum_selesai"].includes(b.status)) return null;
  let x: number | null;
  if (b.status === "tutup" && b.harga_keluar !== null) x = b.harga_keluar / b.harga_masuk;
  else x = stres ? 0 : b.harga_terakhir ? b.harga_terakhir / b.harga_masuk : null; // terbuka/belum terselesaikan
  if (x === null) return null;
  return (x * (1 - FEE_LEG) ** 2 * MODAL - 2 * TETAP) / MODAL - 1;
}

/** Bootstrap blok harian: rata-rata selisih per peluang (S50 − k15), 2000 ulangan, benih tetap. */
export function bootstrapBlok(blok: number[][], ulang = 2000, benih = 7): { rata: number; p5: number; p95: number } {
  let s = benih; const acak = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const rata = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const semua = blok.flat(); const hasil: number[] = [];
  for (let i = 0; i < ulang; i++) { const ambil: number[] = []; for (let j = 0; j < blok.length; j++) ambil.push(...blok[Math.floor(acak() * blok.length)]!); hasil.push(rata(ambil)); }
  hasil.sort((a, b) => a - b);
  return { rata: rata(semua), p5: hasil[Math.floor(ulang * 0.05)] ?? 0, p95: hasil[Math.floor(ulang * 0.95)] ?? 0 };
}

function main(): void {
  const db = new Database(path.join(process.cwd(), "data", "hunter.db"), { readonly: true });
  const sejak = arg("--sejak") ?? 0, sampai = arg("--sampai") ?? Date.now();
  const rows = db.prepare("SELECT arm, ca, pada, status, harga_masuk, harga_keluar, harga_terakhir, mc_sinyal, q_gagal, keluar_ts, alasan_status FROM dip_kertas WHERE status <> 'batal_bug' AND pada BETWEEN ? AND ?").all(sejak, sampai) as Baris[];
  const selesai = Date.now() > Date.parse("2026-10-18T00:00:00+07:00");
  console.log(`EVALUASI conv_* ${selesai ? "AKHIR" : "SEMENTARA (belum 18 Okt — tidak boleh dipakai untuk keputusan)"} · ${rows.length} baris`);
  for (const arm of ["s50", "d70", "k15"]) {
    const a = rows.filter((r) => r.arm === arm);
    const st: Record<string, number> = {}; for (const r of a) st[r.status] = (st[r.status] ?? 0) + 1;
    const v = a.map((r) => hasilBaris(r, false)).filter((x): x is number => x !== null);
    const vs = a.map((r) => hasilBaris(r, true)).filter((x): x is number => x !== null);
    const rata = (x: number[]) => (x.length ? (x.reduce((p, q) => p + q, 0) / x.length) * 100 : NaN);
    const urut = [...v].sort((p, q) => p - q);
    console.log(`\n[${arm}${arm === "s50" ? " · PRIMER" : arm === "k15" ? " · KONTROL" : " · eksploratif"}] status ${JSON.stringify(st)}`);
    console.log(`  per trade terisi: n ${v.length} · rata ${rata(v).toFixed(1)} % · median ${urut.length ? (urut[urut.length >> 1]! * 100).toFixed(1) : "-"} % · tanpa terbaik ${rata(urut.slice(0, -1)).toFixed(1)} % · stres ${rata(vs).toFixed(1)} %`);
    console.log(`  rugi terburuk ${urut.length ? (urut[0]! * 100).toFixed(0) : "-"} % · tanpa quote jual ${a.filter((r) => (r.q_gagal ?? "").includes("jual")).length}`);
    for (const [nm, f] of [["MC ≥ $200k", (r: Baris) => (r.mc_sinyal ?? 0) >= 2e5], ["MC < $200k", (r: Baris) => (r.mc_sinyal ?? 0) < 2e5]] as const) {
      const w = a.filter(f).map((r) => hasilBaris(r, false)).filter((x): x is number => x !== null);
      console.log(`  subgroup ${nm}: n ${w.length} · rata ${rata(w).toFixed(1)} %`);
    }
  }
  // selisih per peluang (S50 − k15), idle = 0 untuk arm yang tidak berposisi (kas idle tetap bagian portofolio)
  const perCa = new Map<string, { hari: string; s50: number; k15: number }>();
  for (const r of rows) {
    if (r.arm !== "s50" && r.arm !== "k15") continue;
    const k = perCa.get(r.ca) ?? { hari: new Date(r.pada + 7 * 3600_000).toISOString().slice(0, 10), s50: 0, k15: 0 };
    k[r.arm as "s50" | "k15"] = hasilBaris(r, false) ?? 0;
    perCa.set(r.ca, k);
  }
  const perHari = new Map<string, number[]>();
  for (const v of perCa.values()) (perHari.get(v.hari) ?? perHari.set(v.hari, []).get(v.hari)!).push(v.s50 - v.k15);
  const bs = bootstrapBlok([...perHari.values()]);
  console.log(`\nSELISIH PER PELUANG S50 − k15: n ${perCa.size} peluang / ${perHari.size} hari · rata ${(bs.rata * 100).toFixed(1)} poin · interval bootstrap blok 90 % [${(bs.p5 * 100).toFixed(1)}; ${(bs.p95 * 100).toFixed(1)}]`);
  console.log("Catatan: rekening per arm & drawdown ada di /ujikertas (ringkasDipKertas). 14 hari bisa kurang → laporkan 'belum konklusif' bila interval memuat 0.");
}

if (process.argv[1]?.includes("evaluasi-dip-kertas")) main();
