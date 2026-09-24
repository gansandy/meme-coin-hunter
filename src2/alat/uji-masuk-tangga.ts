// UJI MASUK BERTAHAP "T1" (25 Sep 2026) — fungsi murni jalankanMasukTangga/nilaiMasukTangga. Tanpa jaringan/DB.
//   npx tsx src2/alat/uji-masuk-tangga.ts
// Dasar: docs/riset/skrip/tangga-avg-bt/HASIL-TANGGA-AVG.md "v2 — kronologis" + bt-tangga-avg-v2.cjs (simulasiTangga):
// T1 = 10% di sinyal, +20% (kumulatif 30%) bila harga <=0,70×, +70% (kumulatif 100%) bila <=0,50×; masa isi 7 hari;
// exit E3 = jual SEMUA yang dipegang begitu harga >= 3× rata-rata BERJALAN (dipatok persis di target); sesudah jual,
// level belum terisi DIBATALKAN; porsi tak terisi = TUNAI (bukan rugi).
import { jalankanMasukTangga, nilaiMasukTangga, porsiTerisiMasuk, type CfgMasukTangga, type StateMasukTangga } from "../belajar/ujiKertas.js";

let lulus = 0, gagal = 0;
function uji(nama: string, ok: boolean, detail?: unknown) {
  if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail === undefined ? "" : JSON.stringify(detail)); }
}
const dekat = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;
const HARI = 86_400_000;
const T1: CfgMasukTangga = { level: [{ x: 1, porsi: 0.10 }, { x: 0.70, porsi: 0.20 }, { x: 0.50, porsi: 0.70 }], hariIsi: 7, batalSetelahJual: true };
const ST0: StateMasukTangga = { terisi: [], ladderDibatalkan: false, sudahJual: false, grossXTerjual: 0 };
// lilin dalam DETIK (sama seperti TitikLilin.ts nyata) — helper: hari ke-n, harga tunggal (high=low=close)
const L = (a: Array<[number, number]>) => a.map(([hari, harga]) => ({ ts: Math.round((hari * HARI) / 1000), high: harga, low: harga, close: harga }));

console.log("== T1: isi bertahap kronologis, gap-down mengisi 2 level sekaligus, lalu TP dari rata-rata berjalan ==");
{
  // hari0: sinyal @1,0 (level0 terisi otomatis, tanpa lilin). hari1: 0,8 (belum kena level1/0,70). hari2: 0,45
  // (GAP-DOWN melewati 0,70 DAN 0,50 sekaligus -> level1 & level2 terisi bersamaan di harga 0,45).
  // avg = (0,10+0,20+0,70) / (0,10/1 + 0,20/0,45 + 0,70/0,45) = 1 / (0,10 + 2,0) = 1/2,10 = 0,476190...
  // hari3: high 1,5 -> 1,5/0,47619 = 3,15 >= 3 -> TP terpicu, dipatok di 3×avg PERSIS (bukan 1,5).
  const st = jalankanMasukTangga(ST0, L([[1, 0.8], [2, 0.45], [3, 1.5]]), 1, 0, T1, 3);
  uji("level1 & level2 terisi bersamaan (gap-down)", st.terisi[1] !== null && st.terisi[2] !== null && dekat(st.terisi[1]!.harga, 0.45) && dekat(st.terisi[2]!.harga, 0.45), st);
  uji("TP kena (sudahJual), ladder dibatalkan (batalSetelahJual)", st.sudahJual && st.ladderDibatalkan, st);
  uji("modal terpakai 100% (semua level terisi) -> hasil_x = 3,0 PERSIS (dipatok, bukan overshoot 1,5)", dekat(porsiTerisiMasuk(st.terisi), 1) && dekat(nilaiMasukTangga(st, st.terakhirHarga!), 3, 1e-9), { porsi: porsiTerisiMasuk(st.terisi), hasil: nilaiMasukTangga(st, st.terakhirHarga!) });
}

console.log("== T1: TP dari rata-rata berjalan menjual HANYA modal yang dipegang (level dalam belum sempat terisi) ==");
{
  // hari1: low TEPAT 0,70 -> level1 terisi (0,20) di harga 0,70; level2 (ambang 0,50) BELUM tersentuh.
  // avg = (0,10+0,20)/(0,10/1 + 0,20/0,70) = 0,30/(0,10+0,285714...) = 0,30/0,385714... = 7/9 = 0,777778
  // hari2: high 3x avg = 2,33333 -> TP kena dgn HANYA 30% modal terisi -> sisa 70% TETAP TUNAI (bukan ikut terjual).
  const st = jalankanMasukTangga(ST0, L([[1, 0.70], [2, 2.4]]), 1, 0, T1, 3);
  uji("level1 terisi, level2 TIDAK (belum sentuh 0,50)", st.terisi[1] !== null && st.terisi[2] === null, st);
  uji("modal terpakai 30%", dekat(porsiTerisiMasuk(st.terisi), 0.30, 1e-9), st);
  uji("hasil_x = 0,30×3 + 0,70×1 = 1,6 (porsi tak terisi = tunai, bukan ikut dijual)", dekat(nilaiMasukTangga(st, st.terakhirHarga!), 1.6, 1e-6), { hasil: nilaiMasukTangga(st, st.terakhirHarga!) });
}

console.log("== T1: level sisa BATAL sesudah jual — crash sesudahnya tidak lagi mengisi ==");
{
  const stJual = jalankanMasukTangga(ST0, L([[1, 0.70], [2, 2.4]]), 1, 0, T1, 3); // sama seperti di atas: sudahJual, level2 kosong
  const stLanjut = jalankanMasukTangga(stJual, L([[3, 0.05]]), 1, 0, T1, 3); // crash jauh di bawah ambang 0,50
  uji("level2 TETAP kosong walau harga crash jauh di bawah 0,50 (ladder dibatalkan sesudah jual)", stLanjut.terisi[2] === null, stLanjut);
  uji("hasil_x tidak berubah (posisi sudah selesai)", dekat(nilaiMasukTangga(stLanjut, stLanjut.terakhirHarga!), 1.6, 1e-6), stLanjut);
}

console.log("== T1: masa isi 7 hari — level yang baru tersentuh SESUDAH jendela isi TIDAK terisi (tetap tunai) ==");
{
  // level1 (ambang 0,70) baru tersentuh hari ke-8 (lewat hariIsi=7) -> tidak terisi; tidak pernah TP (avg tak pernah terbentuk selain level0).
  const st = jalankanMasukTangga(ST0, L([[8, 0.60], [10, 0.3]]), 1, 0, T1, 3);
  uji("level1 TIDAK terisi (lewat masa isi 7 hari)", st.terisi[1] === null && st.terisi[2] === null, st);
  uji("modal terpakai hanya 10% (level0 saja)", dekat(porsiTerisiMasuk(st.terisi), 0.10, 1e-9), st);
  // avg = harga sinyal (1,0) dari level0 saja; harga terakhir 0,3 -> hasil = 0,10×(0,3/1,0) + 0,90×1 = 0,93
  uji("hasil_x = 0,10×0,3 + 0,90×1 = 0,93 (mark-to-last porsi terisi, sisanya tunai)", dekat(nilaiMasukTangga(st, st.terakhirHarga!), 0.93, 1e-9), { hasil: nilaiMasukTangga(st, st.terakhirHarga!) });
}

console.log("== T1: bertahap (state lama + lilin baru) = TANPA look-ahead, identik satu panggilan penuh ==");
{
  const semua = L([[1, 0.8], [2, 0.45], [3, 1.5]]);
  const sekaligus = jalankanMasukTangga(ST0, semua, 1, 0, T1, 3);
  const tahap1 = jalankanMasukTangga(ST0, semua.slice(0, 2), 1, 0, T1, 3);
  const tahap2 = jalankanMasukTangga(tahap1, semua.slice(2), 1, 0, T1, 3);
  uji("dipecah dua panggilan = hasil identik dengan satu panggilan penuh",
    tahap2.sudahJual === sekaligus.sudahJual && tahap2.ladderDibatalkan === sekaligus.ladderDibatalkan &&
    dekat(porsiTerisiMasuk(tahap2.terisi), porsiTerisiMasuk(sekaligus.terisi)) &&
    dekat(nilaiMasukTangga(tahap2, tahap2.terakhirHarga!), nilaiMasukTangga(sekaligus, sekaligus.terakhirHarga!)),
    { sekaligus, tahap2 });
}

console.log("== cocok dengan referensi independen (disalin trimmed dari bt-tangga-avg-v2.cjs simulasiTangga, T1+E3, tanpa biaya) ==");
{
  // Referensi berjalan atas array {ts(ms), price_usd} SEKALIGUS (bukan bertahap) — oracle silang untuk memverifikasi
  // hasil_x jalankanMasukTangga/nilaiMasukTangga TIDAK menyimpang dari algoritma backtest yang sudah divalidasi.
  function referensiT1E3(path: Array<{ ts: number; price_usd: number }>, entry: number): number {
    const levels = [{ porsi: 0.10, kind: "awal" as const }, { porsi: 0.20, kind: "turun" as const, ambang: 0.70 }, { porsi: 0.70, kind: "turun" as const, ambang: 0.50 }];
    const windowMs = 7 * HARI;
    const filled = levels.map(() => false);
    let investedTotalPorsi = 0;
    levels.forEach((lv, i) => { if (lv.kind === "awal") { investedTotalPorsi += lv.porsi; filled[i] = true; } });
    const lots: Array<{ porsiRemaining: number; harga: number }> = [{ porsiRemaining: levels[0]!.porsi, harga: entry }];
    function avgBerjalan(): number | null {
      let sp = 0, sph = 0;
      for (const lot of lots) if (lot.porsiRemaining > 1e-12) { sp += lot.porsiRemaining; sph += lot.porsiRemaining / lot.harga; }
      return sp > 0 ? sp / sph : null;
    }
    const t0 = path[0]!.ts, batasWindow = t0 + windowMs;
    let grossXWUnnorm = 0, ladderCancelled = false;
    for (const row of path) {
      if (row.ts < t0) continue;
      const price = row.price_usd;
      if (!ladderCancelled && row.ts <= batasWindow) {
        const ratio = price / entry;
        levels.forEach((lv, i) => {
          if (filled[i] || lv.kind === "awal") return;
          if (ratio <= lv.ambang!) { lots.push({ porsiRemaining: lv.porsi, harga: price }); investedTotalPorsi += lv.porsi; filled[i] = true; }
        });
      }
      const avg = avgBerjalan();
      if (avg !== null && price / avg >= 3) { grossXWUnnorm = investedTotalPorsi * 3; ladderCancelled = true; break; } // dipatok persis di 3x avg
    }
    const grossXW = investedTotalPorsi > 0 ? grossXWUnnorm / investedTotalPorsi : 0;
    return investedTotalPorsi * grossXW + (1 - investedTotalPorsi) * 1;
  }
  // kasus 1: terisi penuh lalu TP (sama seperti uji pertama di atas)
  const path1 = [{ ts: 0, price_usd: 1 }, { ts: 1 * HARI, price_usd: 0.8 }, { ts: 2 * HARI, price_usd: 0.45 }, { ts: 3 * HARI, price_usd: 1.5 }];
  const ref1 = referensiT1E3(path1, 1);
  const mine1 = jalankanMasukTangga(ST0, L([[1, 0.8], [2, 0.45], [3, 1.5]]), 1, 0, T1, 3);
  uji("kasus terisi-penuh: hasil_x sama persis dengan referensi (3,0)", dekat(ref1, 3, 1e-9) && dekat(nilaiMasukTangga(mine1, mine1.terakhirHarga!), ref1, 1e-9), { ref1, mine: nilaiMasukTangga(mine1, mine1.terakhirHarga!) });
  // kasus 2: terisi sebagian (30%) lalu TP (sama seperti uji kedua di atas)
  const path2 = [{ ts: 0, price_usd: 1 }, { ts: 1 * HARI, price_usd: 0.70 }, { ts: 2 * HARI, price_usd: 2.4 }];
  const ref2 = referensiT1E3(path2, 1);
  const mine2 = jalankanMasukTangga(ST0, L([[1, 0.70], [2, 2.4]]), 1, 0, T1, 3);
  uji("kasus terisi-sebagian (30%): hasil_x sama persis dengan referensi (1,6)", dekat(ref2, 1.6, 1e-9) && dekat(nilaiMasukTangga(mine2, mine2.terakhirHarga!), ref2, 1e-9), { ref2, mine: nilaiMasukTangga(mine2, mine2.terakhirHarga!) });
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal > 0) process.exit(1);
