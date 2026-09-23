// UJI PAPER conv_d70/s50/k15 (24 Sep 2026, v3 berbasis peristiwa) — fungsi murni langkah* & pemicuD. Tanpa jaringan.
//   npx tsx src2/alat/uji-dip-kertas.ts
import { langkahD70, langkahS50, langkahK15, pemicuD, type KeadaanD } from "../belajar/dipKonfluensi.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const t0 = 1_790_000_000;
const L = (xs: Array<[number, number, number, number]>) => xs.map(([h, l, c, i]) => ({ ts: t0 + 900 * (i + 1), open: c, high: h, low: l, close: c }));
const kosong: KeadaanD = { puncak: null, masukTs: null, hargaMasuk: null, keluarTs: null, hargaKeluar: null, alasan: null, terakhir: null };

console.log("== langkahD70 (berhenti di peristiwa) ==");
{
  const lil = L([[10, 2, 2, 0], [3, 2.8, 2.9, 1], [4.6, 3, 4.5, 2]]);
  const m = langkahD70(kosong, lil, t0);
  uji("puncak tidak dipakai di lilin yang sama; peristiwa masuk di lilin 2, pemicu close×1,02", m.peristiwa === "masuk" && Math.abs((m.pemicuMasuk ?? 0) - 2.958) < 1e-9 && m.sampai === lil[1]!.ts, m);
  uji("BERHENTI: lilin 3 (sudah lewat) tidak dipakai untuk keluar di batch yang sama", m.keluarTs === null, m);
  // pemanggil mengisi harga nyata (quote) 3,0 pada waktu isi = ts lilin 2 + 300; lilin 3 (ts lilin2+900) boleh dinilai
  const isi: KeadaanD = { ...m, hargaMasuk: 3.0, masukTs: lil[1]!.ts + 300 };
  const k = langkahD70(isi, [lil[2]!], t0);
  uji("keluar dinilai terhadap harga isi nyata: close 4,5 ≥ 3×1,5 → pemicu 4,41", k.peristiwa === "keluar" && k.alasan === "tp" && Math.abs((k.pemicuKeluar ?? 0) - 4.41) < 1e-9, k);
  const isiTelat: KeadaanD = { ...m, hargaMasuk: 3.0, masukTs: lil[2]!.ts };
  uji("lilin ≤ waktu isi nyata diabaikan", langkahD70(isiTelat, [lil[2]!], t0).peristiwa === null);
  const tanpa = langkahD70(kosong, [...L([[10, 8, 9, 0], [9, 5, 5, 1]]), { ts: t0 + 169 * 3600, open: 5, high: 5, low: 5, close: 5 }], t0);
  uji("tanpa koreksi → kedaluwarsa", tanpa.peristiwa === "kedaluwarsa" && tanpa.hargaMasuk === null, tanpa);
  const posisi: KeadaanD = { ...kosong, puncak: 10, hargaMasuk: 3, masukTs: t0 + 100, terakhir: 0.6 };
  const mati = langkahD70(posisi, [{ ts: t0 + 170 * 3600, open: 0.5, high: 0.5, low: 0.5, close: 0.5 }], t0);
  uji("berposisi lewat 7 hari → keluar hari7 di close terakhir (0,6)", mati.peristiwa === "keluar" && mati.alasan === "hari7" && mati.pemicuKeluar === 0.6, mati);
  const awal = langkahD70(kosong, [{ ts: t0, open: 1, high: 100, low: 1, close: 1 }, ...L([[2, 1.9, 2, 0]])], t0);
  uji("lilin sebelum t0+120 dtk tidak masuk puncak", awal.puncak === 2, awal);
}

console.log("== langkahS50 ==");
{
  const s = langkahS50(kosong, L([[5, 3, 4, 0], [9, 3, 8, 1], [2.5, 1.8, 1.9, 2], [3.1, 2, 3, 3]]), t0);
  uji("patokan = close lilin pertama (4), bukan puncak", s.puncak === 4, s);
  uji("masuk close ≤ 0,5×patokan → pemicu 1,938, berhenti", s.peristiwa === "masuk" && Math.abs((s.pemicuMasuk ?? 0) - 1.938) < 1e-9, s);
}

console.log("== langkahK15 (kontrol) ==");
{
  const s = langkahK15(kosong, L([[5, 3, 4, 0], [9, 3, 6.2, 1]]), t0);
  uji("kontrol masuk di lilin pertama, pemicu close×1,02", s.peristiwa === "masuk" && Math.abs((s.pemicuMasuk ?? 0) - 4.08) < 1e-9, s);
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
