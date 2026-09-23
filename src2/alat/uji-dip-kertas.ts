// UJI PAPER conv_d70 (24 Sep 2026) — fungsi murni langkahD70 & pemicuD. Tanpa jaringan.
//   npx tsx src2/alat/uji-dip-kertas.ts
import { langkahD70, langkahS50, langkahK15, pemicuD, type KeadaanD } from "../belajar/dipKonfluensi.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const t0 = 1_790_000_000;
const L = (xs: Array<[number, number, number, number]>) => xs.map(([h, l, c, i]) => ({ ts: t0 + 900 * (i + 1), open: c, high: h, low: l, close: c }));
const kosong: KeadaanD = { puncak: null, masukTs: null, hargaMasuk: null, keluarTs: null, hargaKeluar: null, alasan: null, terakhir: null };

console.log("== langkahD70 ==");
{
  // lilin pertama: high 10, close 2 → belum masuk (puncak baru dari lilin ini); lilin 2 close 2,9 ≤ 3 → masuk 2,958; lilin 3 close 4,5 ≥ 4,437 → keluar 4,41
  const s = langkahD70(kosong, L([[10, 2, 2, 0], [3, 2.8, 2.9, 1], [4.6, 3, 4.5, 2]]), t0);
  uji("puncak tidak dipakai di lilin yang sama; masuk di close×1,02", Math.abs((s.hargaMasuk ?? 0) - 2.958) < 1e-9, s);
  uji("keluar saat close ≥ 1,5× → close×0,98", s.alasan === "tp" && Math.abs((s.hargaKeluar ?? 0) - 4.41) < 1e-9 && s.selesai, s);
  // bertahap: proses dua batch = satu batch
  const a = langkahD70(kosong, L([[10, 2, 2, 0]]), t0);
  const b = langkahD70(a, L([[3, 2.8, 2.9, 1], [4.6, 3, 4.5, 2]]), t0);
  uji("bertahap sama dengan sekaligus", b.hargaKeluar === s.hargaKeluar && b.hargaMasuk === s.hargaMasuk, b);
  // tidak pernah koreksi 70 % → kedaluwarsa saat lilin melewati 7 hari
  const tanpa = langkahD70(kosong, [...L([[10, 8, 9, 0], [9, 5, 5, 1]]), { ts: t0 + 169 * 3600, open: 5, high: 5, low: 5, close: 5 }], t0);
  uji("tanpa koreksi → selesai tanpa masuk", tanpa.selesai && tanpa.hargaMasuk === null, tanpa);
  // masuk lalu tidak pulih → keluar hari7 di close terakhir sebelum batas
  const mati = langkahD70(kosong, [...L([[10, 2, 2, 0], [3, 2, 2.5, 1], [2.6, 0.5, 0.6, 2]]), { ts: t0 + 170 * 3600, open: 0.5, high: 0.5, low: 0.5, close: 0.5 }], t0);
  uji("masuk tanpa pulih → hari7 di close terakhir (0,6)", mati.alasan === "hari7" && mati.hargaKeluar === 0.6, mati);
  // lilin sebelum t0+120 dtk diabaikan
  const awal = langkahD70(kosong, [{ ts: t0, open: 1, high: 100, low: 1, close: 1 }, ...L([[2, 1.9, 2, 0]])], t0);
  uji("lilin sebelum t0+120 dtk tidak masuk puncak", awal.puncak === 2, awal);
}

console.log("== langkahS50 ==");
{
  // patokan = close lilin pertama (4); masuk saat close ≤ 2 → lilin 3 close 1,9 → 1,938; keluar close ≥ 2,907 → lilin 4 close 3 → 2,94
  const s = langkahS50(kosong, L([[5, 3, 4, 0], [9, 3, 8, 1], [2.5, 1.8, 1.9, 2], [3.1, 2, 3, 3]]), t0);
  uji("patokan = close lilin pertama, BUKAN puncak (8)", s.puncak === 4, s);
  uji("masuk close ≤ 0,5×patokan → close×1,02", Math.abs((s.hargaMasuk ?? 0) - 1.938) < 1e-9, s);
  uji("keluar close ≥ 1,5× → close×0,98", s.alasan === "tp" && Math.abs((s.hargaKeluar ?? 0) - 2.94) < 1e-9, s);
}

console.log("== langkahK15 (kontrol) ==");
{
  const s = langkahK15(kosong, L([[5, 3, 4, 0], [9, 3, 6.2, 1]]), t0);
  uji("kontrol masuk di close lilin pertama ×1,02", Math.abs((s.hargaMasuk ?? 0) - 4.08) < 1e-9, s);
  uji("kontrol keluar close ≥ 1,5× (6,2 ≥ 6,12)", s.alasan === "tp" && Math.abs((s.hargaKeluar ?? 0) - 6.076) < 1e-9, s);
}

console.log("== pemicuD ==");
{
  const H = 3_600_000;
  const al = [{ id: 1, pada: 0, handle: "A" }, { id: 2, pada: H, handle: "A" }, { id: 3, pada: 5 * H, handle: "B" }, { id: 4, pada: 6 * H, handle: "C" }, { id: 5, pada: 7 * H, handle: "B" }];
  uji("KOL ke-2 berbeda (B) ≤ 24 j → pemicu", pemicuD(al, al[2]!));
  uji("KOL ke-3 (C) bukan pemicu", !pemicuD(al, al[3]!));
  uji("beli ulang B bukan pemicu", !pemicuD(al, al[4]!));
  const lambat = [{ id: 1, pada: 0, handle: "A" }, { id: 2, pada: 30 * H, handle: "B" }];
  uji("KOL ke-2 sesudah 24 j → bukan pemicu", !pemicuD(lambat, lambat[1]!));
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
