// UJI TANYA STATUS CONVICTION (26 Sep 2026) — fungsi murni di belajar/tanyaConviction.ts. Tanpa jaringan/DB.
//   npx tsx src2/alat/uji-tanya-conviction.ts
import { adaKataTanya, kataTicker, golonganKol } from "../belajar/tanyaConviction.js";
import type { PosisiKol } from "../belajar/posisiKol.js";

let lulus = 0, gagal = 0;
function uji(nama: string, ok: boolean, detail?: unknown) {
  if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail === undefined ? "" : JSON.stringify(detail)); }
}
uji("'quanta ini statusnya gimana?' = pertanyaan", adaKataTanya("Misal quanta ini statusnya gimana?"));
uji("'siapa saja yang hold' = pertanyaan", adaKataTanya("Convictionnya siapa saja yang hold"));
uji("obrolan biasa bukan pertanyaan", !adaKataTanya("mantap naik terus"));
const k = kataTicker("quanta ini statusnya gimana? $PAID juga");
uji("kata ticker memuat quanta & $PAID", k.kata.includes("quanta") && k.dolar.includes("paid"), k);
const p = (nJual: number, usdBeli: number, usdJual: number): PosisiKol => ({ handle: "x", nBeli: 1, usdBeli, nJual, usdJual, mcRataBeli: null, resmi: null });
uji("tanpa jual teramati & tanpa saldo on-chain → status tak terbaca (BUKAN hold)", golonganKol(p(0, 1000, 0), null) === "taktahu");
uji("jual ≥90% nilai beli TANPA bukti habis → sebagian (bisa jual sebagian di harga lebih tinggi)", golonganKol(p(1, 1000, 950), null) === "sebagian");
uji("alert 'bag sold all of it' → keluar", golonganKol(p(1, 1000, 300), null, Date.now(), true) === "keluar");
uji("jual sebagian → sebagian", golonganKol(p(1, 1000, 300), null) === "sebagian");
uji("on-chain 0 token menang atas feed (keluar)", golonganKol(p(0, 1000, 0), { token: 0, usd: 0, pctDariBeli: 0 }) === "keluar");
uji("on-chain masih pegang menang atas jual feed (hold)", golonganKol(p(2, 1000, 1200), { token: 5e6, usd: 800, pctDariBeli: 0.9 }) === "hold");
const r = (posisiUsd: number): PosisiKol => ({ ...p(1, 1000, 500), resmi: { posisiUsd, pnlUsd: null, pnlPct: null, pada: Date.now() } });
uji("posisi resmi Fomo $0 → keluar", golonganKol(r(0), null) === "keluar");
uji("posisi resmi Fomo masih ada + pernah jual → sebagian", golonganKol(r(33000), null) === "sebagian");
console.log(`${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
