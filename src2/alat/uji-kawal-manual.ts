// UJI SINTETIS ATURAN KAWAL POSISI MANUAL (17 Sep 2026) — TANPA jaringan, TANPA DB.
//   npx tsx src2/alat/uji-kawal-manual.ts
// Yang diuji (semua di evaluasiKawal / ringkasArus, inti murni modul src2/belajar/kawalManual.ts):
//   1) SL butuh DUA bacaan berturut di bawah ambang; satu bacaan saja tidak mengirim kartu, dan bacaan yang
//      kembali naik me-reset hitungannya (pagar terhadap satu tick harga cacat);
//   2) kartu AMBIL UNTUNG hanya setelah harga pernah +20 % DAN volume 5 mnt turun dua ember berturut < 60 % puncak;
//   3) holder turun ≥ 2 % dari puncak → kartu; holder null = tak terukur, tidak pernah mengarang kartu;
//   4) distribusi ≥ $5k/15 mnt → kartu; di bawah ambang tidak;
//   5) TP1 +30 % sekali saja, lalu trailing 25 % dari puncak menutup posisi;
//   6) anti-spam: satu kartu per jenis per 15 menit;
//   7) ringkasArus: arah beli/jual dari sisi pool, netto USD, pembeli baru, wallet besar tambah/kurang;
//   8) BIN NON-TUMPANG-TINDIH (koreksi pemilik 17 Sep): binArus memisah 6×5 mnt / 4×15 mnt tanpa saling menimpa,
//      menghitung jual ≥$1k per bin, dan vonisArus memberi "YA/SEBAGIAN/BELUM" + pemicu 🟢 BALIK ARAH;
//   9) kartu BALIK ARAH hanya keluar bila pemicu bin terpenuhi (dan tetap tunduk anti-spam 15 menit).
import {
  binArus, evaluasiKawal, opsiBaku, ringkasArus, statusAwal, vonisArus,
  type BacaanKawal, type BinArus, type LogTransfer,
} from "../belajar/kawalManual.js";

let lulus = 0, gagal = 0;
function cek(nama: string, kondisi: boolean, detail = ""): void {
  if (kondisi) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? " — " + detail : ""}`); }
}

const MASUK = 0.0153;
const ZONA_LO = 0.014557;
const O = opsiBaku(ZONA_LO); // slHarga ≈ 0,01419
const T0 = 1_700_000_000_000;

const bacaan = (x: Partial<BacaanKawal> & { kini: number; harga: number }): BacaanKawal => ({
  ember: null, holder: null, jualInti15m: null, penjual: null, ...x,
});

// ── 1) SL: dua bacaan berturut ───────────────────────────────────────────────────────────────────────────
console.log("SL dua bacaan:");
{
  let st = statusAwal(MASUK, T0);
  let r = evaluasiKawal(st, bacaan({ kini: T0 + 30_000, harga: 0.0141 }), O);
  cek("satu bacaan di bawah ambang belum mengirim kartu", r.kartu.length === 0);
  cek("hitungan bacaan rusak = 1", r.st.bawahBerturut === 1);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 60_000, harga: 0.0150 }), O);
  cek("harga pulih me-reset hitungan", r.st.bawahBerturut === 0 && r.kartu.length === 0);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 90_000, harga: 0.0140 }), O);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 120_000, harga: 0.01395 }), O);
  cek("dua bacaan berturut → kartu KELUAR", r.kartu.some((k) => k.jenis === "sl"), JSON.stringify(r.kartu));
  cek("status menjadi keluar", r.st.keluar);
  st = r.st;
  const sesudah = evaluasiKawal(st, bacaan({ kini: T0 + 150_000, harga: 0.0139 }), O);
  cek("setelah keluar tidak ada kartu lagi", sesudah.kartu.length === 0);
  cek("ambang SL ≈ 2,5 % di bawah dasar zona", Math.abs(O.slHarga - ZONA_LO * 0.975) < 1e-8, String(O.slHarga));
}

// ── 2) volume mengempis setelah +20 % ────────────────────────────────────────────────────────────────────
console.log("Volume mengempis:");
{
  let r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK, ember: { ember: 1, vol: 10_000 } }), O);
  // belum pernah +20 % → ember kecil tidak boleh memicu apa pun
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 300_000, harga: MASUK, ember: { ember: 2, vol: 1_000 } }), O);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 600_000, harga: MASUK, ember: { ember: 3, vol: 900 } }), O);
  cek("tanpa kenaikan +20 % tidak ada kartu volume", !r.kartu.some((k) => k.jenis === "volume"));
  // harga naik +25 % → syarat pertama terpenuhi, puncak volume ikut naik
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 900_000, harga: MASUK * 1.25, ember: { ember: 4, vol: 20_000 } }), O);
  cek("pernahNaik20 menyala", r.st.pernahNaik20);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 1_200_000, harga: MASUK * 1.22, ember: { ember: 5, vol: 9_000 } }), O);
  cek("satu ember sepi belum cukup", !r.kartu.some((k) => k.jenis === "volume"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 1_500_000, harga: MASUK * 1.2, ember: { ember: 6, vol: 8_000 } }), O);
  cek("dua ember < 60 % puncak → kartu AMBIL UNTUNG", r.kartu.some((k) => k.jenis === "volume"), JSON.stringify(r.kartu));
  // ember yang sama (belum tertutup baru) tidak boleh dihitung dua kali
  const ulang = evaluasiKawal(r.st, bacaan({ kini: T0 + 1_530_000, harga: MASUK * 1.2, ember: { ember: 6, vol: 8_000 } }), O);
  cek("ember yang sama tidak dihitung ulang", ulang.st.volTurunBerturut === r.st.volTurunBerturut);
}

// ── 3) holder ────────────────────────────────────────────────────────────────────────────────────────────
console.log("Holder:");
{
  let r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK, holder: 15_800 }), O);
  cek("puncak holder tercatat", r.st.puncakHolder === 15_800);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 60_000, harga: MASUK, holder: 15_650 }), O);
  cek("turun 0,95 % belum mengirim kartu", !r.kartu.some((k) => k.jenis === "holder"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 120_000, harga: MASUK, holder: 15_400 }), O);
  cek("turun ≥ 2 % dari puncak → kartu holder", r.kartu.some((k) => k.jenis === "holder"));
  const takTerukur = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK, holder: null }), O);
  cek("holder null tidak pernah mengarang kartu", takTerukur.kartu.length === 0 && takTerukur.st.puncakHolder === null);
}

// ── 4) distribusi ────────────────────────────────────────────────────────────────────────────────────────
console.log("Distribusi:");
{
  let r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK, jualInti15m: 4_900 }), O);
  cek("jual $4,9k di bawah ambang", !r.kartu.some((k) => k.jenis === "distribusi"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 60_000, harga: MASUK, jualInti15m: 7_200, penjual: "0x1234…abcd" }), O);
  cek("jual $7,2k ≥ $5k → kartu DISTRIBUSI", r.kartu.some((k) => k.jenis === "distribusi"));
  cek("nama penjual ikut di alasan", r.kartu.some((k) => k.alasan.includes("0x1234…abcd")));
}

// ── 5) TP bertahap + trailing ────────────────────────────────────────────────────────────────────────────
console.log("TP & trailing:");
{
  let r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK * 1.31 }), O);
  cek("+31 % → kartu TP1", r.kartu.some((k) => k.jenis === "tp1"));
  cek("tp1 ditandai", r.st.tp1);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 20 * 60_000, harga: MASUK * 1.4 }), O);
  cek("TP1 tidak terkirim dua kali", !r.kartu.some((k) => k.jenis === "tp1"));
  cek("puncak terbarui", Math.abs(r.st.puncakHarga - MASUK * 1.4) < 1e-12);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 40 * 60_000, harga: MASUK * 1.4 * 0.8 }), O);
  cek("turun 20 % dari puncak belum kena trailing", !r.kartu.some((k) => k.jenis === "trailing"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 60 * 60_000, harga: MASUK * 1.4 * 0.74 }), O);
  cek("turun 26 % dari puncak → kartu TRAILING", r.kartu.some((k) => k.jenis === "trailing"));
  cek("posisi ditandai keluar", r.st.keluar);
}

// ── 6) anti-spam 15 menit ────────────────────────────────────────────────────────────────────────────────
console.log("Anti-spam:");
{
  let r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK, jualInti15m: 9_000 }), O);
  cek("kartu pertama terkirim", r.kartu.length === 1);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 5 * 60_000, harga: MASUK, jualInti15m: 9_000 }), O);
  cek("5 menit kemudian ditahan", r.kartu.length === 0);
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 16 * 60_000, harga: MASUK, jualInti15m: 9_000 }), O);
  cek("16 menit kemudian boleh lagi", r.kartu.some((k) => k.jenis === "distribusi"));
}

// ── 7) ringkasArus ───────────────────────────────────────────────────────────────────────────────────────
console.log("Ringkas arus wallet:");
{
  const POOL = "0x6a3bacaa6493734c1ac221ebf42cf530a96c1e02";
  const W1 = "0x1111111111111111111111111111111111111111";
  const W2 = "0x2222222222222222222222222222222222222222";
  const W3 = "0x3333333333333333333333333333333333333333";
  const satu = 10n ** 18n;
  const logs: LogTransfer[] = [
    { from: POOL, to: W1, jumlah: 100_000n * satu },   // beli $1.530
    { from: POOL, to: W2, jumlah: 50_000n * satu },    // beli $765
    { from: W3, to: POOL, jumlah: 400_000n * satu },   // jual $6.120
    { from: W1, to: W2, jumlah: 10_000n * satu },      // transfer antar wallet: diabaikan
  ];
  const arus = ringkasArus(logs, POOL, MASUK, 18, new Set([W2]));
  cek("beli USD benar", Math.round(arus.beliUsd) === Math.round(150_000 * MASUK), String(arus.beliUsd));
  cek("jual USD benar", Math.round(arus.jualUsd) === Math.round(400_000 * MASUK), String(arus.jualUsd));
  cek("netto negatif", arus.netoUsd < 0);
  cek("2 pembeli, 1 penjual", arus.pembeli === 2 && arus.penjual === 1);
  cek("pembeli baru hanya yang belum dikenal", arus.pembeliBaru === 1);
  cek("wallet besar menambah = W1 teratas", arus.besarTambah[0]?.wallet === W1);
  cek("wallet besar mengurangi = W3", arus.besarKurang[0]?.wallet === W3);
  cek("penjual terbesar = W3", arus.jualTerbesar?.wallet === W3);
  cek("transfer antar wallet tidak dihitung sebagai beli/jual", arus.pembeli === 2 && !arus.besarTambah.some((w) => w.wallet === POOL));
}

// ── 8) bin non-tumpang-tindih & vonis ────────────────────────────────────────────────────────────────────
console.log("Bin 5/15 menit (non-tumpang-tindih):");
{
  const POOL = "0x6a3bacaa6493734c1ac221ebf42cf530a96c1e02";
  const W = (n: number) => "0x" + String(n).padStart(40, "0");
  const satu = 10n ** 18n;
  const AKHIR = T0 + 60 * 60_000;
  const tok = (usd: number) => BigInt(Math.round(usd / MASUK)) * satu; // jumlah token senilai `usd`
  // bin 5 mnt paling baru (AKHIR−5..AKHIR): dua beli, satu jual kecil
  const logs: LogTransfer[] = [
    { from: POOL, to: W(1), jumlah: tok(2_000), ts: AKHIR - 2 * 60_000 },
    { from: POOL, to: W(2), jumlah: tok(1_500), ts: AKHIR - 1 * 60_000 },
    { from: W(3), to: POOL, jumlah: tok(300), ts: AKHIR - 3 * 60_000 },
    // bin 5 mnt sebelumnya (AKHIR−10..−5): jual besar $6k oleh satu wallet
    { from: W(4), to: POOL, jumlah: tok(6_000), ts: AKHIR - 7 * 60_000 },
    // jauh di belakang (bin 15 mnt pertama): jual besar lama yang TIDAK boleh mencemari bin baru
    { from: W(5), to: POOL, jumlah: tok(50_000), ts: AKHIR - 55 * 60_000 },
  ];
  const b5 = binArus(logs, POOL, MASUK, 18, AKHIR, 5, 6);
  cek("6 bin 5 menit terbentuk", b5.length === 6);
  cek("bin terbaru hanya memuat transaksinya sendiri", Math.round(b5[5]!.beliUsd) === 3_500 && Math.round(b5[5]!.jualUsd) === 300, JSON.stringify(b5[5]));
  cek("bin sebelumnya memuat jual $6k", Math.round(b5[4]!.jualUsd) === 6_000);
  cek("jual lama tidak bocor ke bin baru", b5[5]!.jualUsd < 1_000 && b5[4]!.beliUsd === 0);
  cek("jual ≥$1k dihitung per bin", b5[5]!.jualBesar === 0 && b5[4]!.jualBesar === 1);
  cek("pembeli/penjual unik per bin", b5[5]!.pembeli === 2 && b5[5]!.penjual === 1);
  cek("netto bin terbaru positif, bin sebelumnya negatif", b5[5]!.netto > 0 && b5[4]!.netto < 0);
  const b15 = binArus(logs, POOL, MASUK, 18, AKHIR, 15, 4);
  cek("4 bin 15 menit terbentuk", b15.length === 4);
  cek("jual $50k lama masuk bin 15 mnt tertua saja", Math.round(b15[0]!.jualUsd) === 50_000 && b15[3]!.jualUsd < 7_000);
  cek("bin tidak tumpang tindih (total jual = jumlah bin)",
    Math.round(b15.reduce((a, x) => a + x.jualUsd, 0)) === Math.round(50_000 + 6_000 + 300));
}

console.log("Vonis & BALIK ARAH:");
{
  const bin = (netto: number, jualBesar: number, pembeli = 3, penjual = 1): BinArus => ({
    mulai: 0, akhir: 0, beliUsd: Math.max(netto, 0), jualUsd: Math.max(-netto, 0), netto,
    pembeli, penjual, jualBesar, jualWallet: [],
  });
  const naik5 = [bin(-500, 2), bin(-200, 1), bin(-100, 1), bin(400, 0), bin(600, 0), bin(900, 0)];
  const naik15 = [bin(-900, 3), bin(200, 1), bin(700, 1), bin(1_500, 0)];
  const v = vonisArus(naik5, naik15, 0.0162, 0.015717);
  cek("kemiringan positif saat 3 bin terakhir membaik", v.kemiringan > 0, String(v.kemiringan));
  cek("penjual mengering", v.mengering);
  cek("pembeli mendominasi", v.dominan);
  cek("vonis YA", v.teks === "YA");
  cek("BALIK ARAH menyala (3 bin 15 mnt positif, jual≥$1k ≤1, harga di atas zona)", v.balikArah);
  const dibawah = vonisArus(naik5, naik15, 0.0150, 0.015717);
  cek("harga masih di bawah batas atas zona → BALIK ARAH mati", !dibawah.balikArah);
  const masihJual = vonisArus(naik5, [bin(-900, 3), bin(200, 1), bin(700, 3), bin(1_500, 0)], 0.0162, 0.015717);
  cek("satu bin dengan 3 jual besar membatalkan BALIK ARAH", !masihJual.balikArah);
  const turun5 = [bin(900, 0), bin(600, 0), bin(400, 0), bin(-100, 2), bin(-200, 2), bin(-500, 3)];
  const turun15 = [bin(1_500, 0), bin(700, 1), bin(200, 2), bin(-900, 3)];
  const vt = vonisArus(turun5, turun15, 0.0150, 0.015717);
  cek("arus memburuk → kemiringan negatif", vt.kemiringan < 0);
  cek("arus memburuk → vonis BELUM", vt.teks === "BELUM");
  cek("arus memburuk → tidak ada BALIK ARAH", !vt.balikArah);
}

console.log("Kartu BALIK ARAH:");
{
  let r = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK, balikArah: { ok: false, detail: "belum" } }), O);
  cek("pemicu mati → tidak ada kartu", !r.kartu.some((k) => k.jenis === "balik"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 60_000, harga: MASUK * 1.05, balikArah: { ok: true, detail: "3 bin 15 mnt netto positif" } }), O);
  cek("pemicu hidup → kartu BALIK ARAH", r.kartu.some((k) => k.jenis === "balik"));
  r = evaluasiKawal(r.st, bacaan({ kini: T0 + 5 * 60_000, harga: MASUK * 1.06, balikArah: { ok: true, detail: "masih" } }), O);
  cek("anti-spam 15 mnt berlaku juga untuk BALIK ARAH", !r.kartu.some((k) => k.jenis === "balik"));
  const takTerukur = evaluasiKawal(statusAwal(MASUK, T0), bacaan({ kini: T0, harga: MASUK, balikArah: null }), O);
  cek("arus tak terukur tidak memunculkan kartu", takTerukur.kartu.length === 0);
}

console.log(`\n${gagal === 0 ? "SEMUA LULUS" : "ADA GAGAL"}: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
