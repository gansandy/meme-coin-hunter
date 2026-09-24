// UJI MODE EXIT TANGGA "M3" (25 Sep 2026) — fungsi murni jalankanTangga/nilaiTangga. Tanpa jaringan/DB.
//   npx tsx src2/alat/uji-tangga-exit.ts
// Aturan (docs/riset/skrip/moonbag-bt/HASIL-MOONBAG.md, bt-moonbag.cjs exitM3): jual 1/3 di 3×, 1/3 di 10×
// (TANPA trailing sama sekali sebelum 10× tercapai), sisa 1/3 trailing 50 % dari puncak MULAI SESUDAH 10×.
import { jalankanExit, jalankanTangga, nilaiHasil, nilaiTangga, type CfgTangga, type StateTangga } from "../belajar/ujiKertas.js";

let lulus = 0, gagal = 0;
function uji(nama: string, ok: boolean, detail?: unknown) {
  if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail === undefined ? "" : JSON.stringify(detail)); }
}
const dekat = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;
const ST0: StateTangga = { tahapIdx: 0, porsiTerjual: 0, grossX: 0, puncakX: 1, keluarSemua: false };
const CFG: CfgTangga = { tahap: [{ x: 3, porsi: 1 / 3 }, { x: 10, porsi: 1 / 3 }], trailingPctSesudahTerakhir: 50 };
const L = (a: Array<[number, number, number]>) => a.map(([high, low, close]) => ({ high, low, close }));

console.log("== tangga M3: kenaikan bertahap lalu trailing sesudah tahap terakhir ==");
{
  // 3,5× (jual 1/3) → 10,5× (jual 1/3) → puncak 12× → turun ke 6× (= puncak×0,5) → sisa 1/3 keluar di ambang 6×
  const st = jalankanTangga(ST0, L([[3.5, 1, 3], [10.5, 9, 10], [12, 11, 12], [12, 5, 6]]), 1, CFG);
  uji("kedua tahap tercapai, trailing memicu sisa keluar", st.tahapIdx === 2 && st.keluarSemua && dekat(st.porsiTerjual, 1));
  const nilai = nilaiTangga(st, st.terakhirX!);
  uji("x realisasi = 1/3×3 + 1/3×10 + 1/3×6 = 19/3", dekat(nilai, 19 / 3, 1e-9), { nilai, st });
}

console.log("== tangga M3: TANPA trailing sebelum tahap terakhir (10×) ==");
{
  // sentuh 3× (jual 1/3) lalu ANJLOK ke 0,2× — tahap terakhir (10×) belum tercapai → trailing TIDAK aktif sama sekali
  const st = jalankanTangga(ST0, L([[4, 1, 3.5], [4, 0.1, 0.2]]), 1, CFG);
  uji("tahap ke-2 belum tercapai, trailing tidak memicu meski anjlok", st.tahapIdx === 1 && !st.keluarSemua && dekat(st.porsiTerjual, 1 / 3));
  const nilai = nilaiTangga(st, st.terakhirX!);
  uji("sisa 2/3 dinilai di harga terakhir 0,2× → 1/3×3 + 2/3×0,2 = 1,1333…", dekat(nilai, 1 / 3 * 3 + 2 / 3 * 0.2, 1e-9), { nilai, st });
}

console.log("== tangga M3: horizon habis (belum kena tahap apa pun) → sisa penuh di harga terakhir ==");
{
  const st = jalankanTangga(ST0, L([[1.5, 0.8, 1.2], [2, 1.5, 1.8]]), 1, CFG);
  uji("belum ada tahap tersentuh → porsi terjual 0, nilai = x terakhir", st.tahapIdx === 0 && dekat(st.porsiTerjual, 0) && dekat(nilaiTangga(st, st.terakhirX!), 1.8), st);
}

console.log("== tangga M3: lilin gap melompati beberapa tahap sekaligus ==");
{
  // satu lilin high 15× melewati 3× DAN 10× tanpa lilin perantara — kedua tahap harus terpicu di lilin yang sama
  const st = jalankanTangga(ST0, L([[15, 14, 14.5]]), 1, CFG);
  uji("dua tahap terpicu dalam SATU lilin", st.tahapIdx === 2 && dekat(st.porsiTerjual, 2 / 3), st);
  uji("puncak tercatat dari high lilin itu (15×), trailing belum memicu (low 14× > ambang 7,5×)", dekat(st.puncakX, 15) && !st.keluarSemua, st);
}

console.log("== tangga M3: bertahap (state lama + lilin baru) = tanpa look-ahead ==");
{
  const semua = L([[3.5, 1, 3], [10.5, 9, 10], [12, 11, 12], [12, 5, 6]]);
  const sekaligus = jalankanTangga(ST0, semua, 1, CFG);
  const tahap1 = jalankanTangga(ST0, semua.slice(0, 2), 1, CFG);
  const tahap2 = jalankanTangga(tahap1, semua.slice(2), 1, CFG);
  uji("dipecah dua panggilan (bertahap) = hasil identik dengan satu panggilan penuh",
    tahap2.tahapIdx === sekaligus.tahapIdx && dekat(tahap2.porsiTerjual, sekaligus.porsiTerjual) && dekat(tahap2.grossX, sekaligus.grossX) &&
    dekat(tahap2.puncakX, sekaligus.puncakX) && tahap2.keluarSemua === sekaligus.keluarSemua, { sekaligus, tahap2 });
}

console.log("== nilaiTangga: fungsi murni langsung ==");
{
  uji("separuh terjual @2× + separuh sisa @4× = 1 + 2 = 3", dekat(nilaiTangga({ porsiTerjual: 0.5, grossX: 1 }, 4), 3));
  uji("semua sudah terjual (sisa 0) → nilai = grossX, x terakhir diabaikan", dekat(nilaiTangga({ porsiTerjual: 1, grossX: 5 }, 999), 5));
}

console.log("== grup TANPA tangga tetap identik (jalankanExit/nilaiHasil lama tidak berubah) ==");
{
  // kasus yang sama seperti src2/alat/uji-conviction.ts: naik ke 16× → TP modal & moonbag kena → 0,5×2 + 0,5×14 = 8×
  const a = jalankanExit({ puncakX: null, kenaTp: false, kenaMoon: false }, [{ high: 1.5, close: 1.4 }, { high: 2.2, close: 2 }, { high: 16, close: 12 }, { high: 9, close: 8 }], 1, 2, 14);
  uji("jalankanExit/nilaiHasil (grup lama) tidak terpengaruh penambahan tangga", a.kenaTp && a.kenaMoon && dekat(nilaiHasil(a.kenaTp, a.kenaMoon, a.terakhirX!, 2, 14), 8), a);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal > 0) process.exit(1);
