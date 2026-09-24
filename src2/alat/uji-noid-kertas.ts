// FIXTURE paper noid (24 Sep 2026): tiga aturan beku di belajar/noidKertas.ts dengan quote & waktu palsu (tanpa jaringan).
//   npx tsx src2/alat/uji-noid-kertas.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import { getConfig } from "../config.js";
import { catatCallNoid, noidKertasTick, ringkasNoidKertas, type DepsNoid } from "../belajar/noidKertas.js";
import { bersihPaper, bersihPraReg, putarRekening, REKENING_BAKU } from "../belajar/kontrakPaper.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const baru = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };
const T0 = 1_790_000_000_000;
const cfg = getConfig().ujiKertas;
cfg.aktif = true; cfg.noid.aktif = true; cfg.noid.sampaiMs = T0 + 86_400_000;

/** Jam palsu + deret harga beli (per panggilan) + harga jual tetap/berubah. */
function deps(hargaBeli: Array<number | null>, hargaJual: () => number | null): DepsNoid & { jam: { t: number } } {
  const jam = { t: T0 };
  let i = 0;
  return {
    jam,
    beli: async () => { const h = hargaBeli[Math.min(i++, hargaBeli.length - 1)]; return h === null || h === undefined ? { harga: null, raw: null, gagal: "beli: tanpa rute" } : { harga: h, raw: "1000", gagal: null }; },
    jual: async () => { const h = hargaJual(); return h === null ? { harga: null, gagal: "jual: tanpa rute" } : { harga: h, gagal: null }; },
    tidur: async (ms) => { jam.t += ms; },
    now: () => jam.t,
  };
}
const baris = (d: Database.Database, arm: string, ca = "CA1") => d.prepare("SELECT * FROM noid_kertas WHERE arm = ? AND ca = ?").get(arm, ca) as Record<string, number | string | null>;
const tungguPk20 = () => new Promise((r) => setTimeout(r, 20));

console.log("== quote pertama gagal → semua arm tidak_terisi ==");
{
  const d = baru();
  await catatCallNoid("CA1", T0, deps([null], () => 1));
  uji("3 arm tidak_terisi", (d.prepare("SELECT count(*) n FROM noid_kertas WHERE status = 'tidak_terisi'").get() as { n: number }).n === 3);
}

console.log("== n_langsung masuk quote pertama; n_pk20 masuk saat ≤ 80 % puncak SEBELUMNYA ==");
{
  const d = baru();
  // quote: 1 (awal), 1,5, 1,3, 1,19 (≤ 0,8×1,5 = 1,2 → masuk)
  await catatCallNoid("CA1", T0, deps([1, 1.5, 1.3, 1.19, 5], () => 1));
  await tungguPk20();
  const l = baris(d, "n_langsung"), k = baris(d, "n_pk20"), p = baris(d, "n_p50");
  uji("n_langsung aktif @1", l.status === "aktif" && l.harga_masuk === 1, l);
  uji("n_pk20 aktif @1,19 (puncak 1,5)", k.status === "aktif" && k.harga_masuk === 1.19 && k.puncak_masuk === 1.5, k);
  uji("n_p50 pantau, p0 = 1", p.status === "pantau" && p.p0 === 1, p);
}

console.log("== n_pk20 tidak turun 20 % dalam 60 dtk → tidak_terisi ==");
{
  const d = baru();
  await catatCallNoid("CA1", T0, deps([1, 1.1, 1.2, 1.3, 1.25, 1.2, 1.15, 1.1], () => 1));
  await tungguPk20();
  const k = baris(d, "n_pk20");
  uji("tidak_terisi sesudah jendela, n_quote ≤ 21", k.status === "tidak_terisi" && Number(k.n_quote) <= 21, k);
}

console.log("== n_p50: masuk saat ≤ 50 % p0 dalam 1 jam; lewat 1 jam → tidak_terisi ==");
{
  const d = baru();
  const dp = deps([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.6], () => 1);
  await catatCallNoid("CA1", T0, dp);
  await tungguPk20();
  dp.jam.t = T0 + 600_000;
  await noidKertasTick(dp); // quote 0,6 > 0,5 → tetap pantau
  uji("0,6 → masih pantau", baris(d, "n_p50").status === "pantau", baris(d, "n_p50"));
  const dp2 = deps([0.49], () => 1); dp2.jam.t = T0 + 900_000;
  await noidKertasTick(dp2);
  uji("0,49 ≤ 0,5 → aktif @0,49", baris(d, "n_p50").status === "aktif" && baris(d, "n_p50").harga_masuk === 0.49, baris(d, "n_p50"));
  const d2 = baru();
  const dp3 = deps([1], () => 1);
  await catatCallNoid("CA2", T0, dp3);
  await tungguPk20();
  dp3.jam.t = T0 + 3_700_000;
  await noidKertasTick(dp3);
  uji("lewat 1 jam → tidak_terisi", baris(d2, "n_p50", "CA2").status === "tidak_terisi", baris(d2, "n_p50", "CA2"));
}

console.log("== keluar: quote jual ≥ tpX × masuk → tutup; quote jual gagal → tetap aktif (bukan 0) ==");
{
  const d = baru();
  let jual: number | null = 2.5;
  const dp = deps([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], () => jual);
  await catatCallNoid("CA1", T0, dp);
  await tungguPk20();
  dp.jam.t = T0 + 120_000;
  await noidKertasTick(dp);
  uji("2,5× < 3× → n_langsung tetap aktif, puncak_x 2,5", baris(d, "n_langsung").status === "aktif" && baris(d, "n_langsung").puncak_x === 2.5, baris(d, "n_langsung"));
  jual = null;
  await noidKertasTick(dp);
  uji("tanpa rute jual → aktif + q_gagal, harga_keluar NULL", baris(d, "n_langsung").status === "aktif" && String(baris(d, "n_langsung").q_gagal).includes("jual") && baris(d, "n_langsung").harga_keluar === null, baris(d, "n_langsung"));
  jual = 3.1;
  await noidKertasTick(dp);
  uji("3,1× → tutup @3,1", baris(d, "n_langsung").status === "tutup" && baris(d, "n_langsung").harga_keluar === 3.1, baris(d, "n_langsung"));
}

console.log("== call kedua CA sama diabaikan; sesudah sampaiMs tidak dicatat; CA EVM diabaikan ==");
{
  const d = baru();
  await catatCallNoid("CA1", T0, deps([1], () => 1));
  await tungguPk20();
  uji("call kedua → false", (await catatCallNoid("CA1", T0 + 5000, deps([2], () => 1))) === false);
  const dl = deps([1], () => 1); dl.jam.t = cfg.noid.sampaiMs + 1;
  uji("sesudah sampaiMs → false", (await catatCallNoid("CA9", dl.jam.t, dl)) === false);
  uji("0x… → false", (await catatCallNoid("0x" + "a".repeat(40), T0, deps([1], () => 1))) === false);
  uji("hanya 3 baris", (d.prepare("SELECT count(*) n FROM noid_kertas").get() as { n: number }).n === 3);
}

console.log("== ringkasan kontrak v2: sukses_pada, mark basi = stres 0 (probe Astra) ==");
{
  const d = baru();
  const m = cfg.modalUsd;
  let jual: number | null = 2;
  const dp = deps([1], () => jual);
  await catatCallNoid("CA1", T0, dp);
  await tungguPk20();
  await noidKertasTick(dp);
  uji("quote jual sukses → sukses_pada terisi, q_gagal kosong", baris(d, "n_langsung").sukses_pada === dp.jam.t && baris(d, "n_langsung").q_gagal === null, baris(d, "n_langsung"));
  let t = ringkasNoidKertas(dp.jam.t);
  const v2 = (m * bersihPaper(2) - m).toFixed(2);
  uji("mark segar: belum terealisasi = stres; praregistrasi (biaya Jupiter) ikut", t.includes(`belum terealisasi (mark segar) $${v2}`) && t.includes(`stres $${v2}`)
    && t.includes(`belum $${(m * bersihPraReg(2) - m).toFixed(2)}`), t.split("\n")[1]);
  jual = null; dp.jam.t += 60_000;
  await noidKertasTick(dp);
  t = ringkasNoidKertas(dp.jam.t);
  uji("quote jual gagal → UNKNOWN (tidak masuk belum terealisasi / praregistrasi), stres = nilai 0, tidak ada penutupan", t.includes("1 UNKNOWN (mark basi/gagal)")
    && t.includes("belum terealisasi (mark segar) $0.00") && t.includes("belum $0.00") && t.includes(`stres $${(m * bersihPaper(0) - m).toFixed(2)}`) && baris(d, "n_langsung").status === "aktif", t.split("\n")[1]);
}

console.log("== rekening $50 kronologis (probe Astra: 11 entri serentak; tinjauan: saldo akhir saja tidak cukup) ==");
{
  const n11 = Array.from({ length: 11 }, (_, i) => ({ masuk: 1000 + i, keluar: i < 6 ? 5000 + i : null, nilaiKeluar: i < 6 ? 15 : null }));
  const r = putarRekening(n11, REKENING_BAKU, 5);
  uji("11 entri serentak → 10 terdanai, 1 TIDAK terdanai walau 6 kemudian untung (saldo akhir positif)", r.terdanai === 10 && r.tidakTerdanai === 1 && r.slotMaks === 10 && r.kasAkhir > 0, r);
  const berurutan = Array.from({ length: 11 }, (_, i) => ({ masuk: i * 10, keluar: i * 10 + 5, nilaiKeluar: 5 }));
  uji("11 entri berurutan (keluar sebelum masuk berikut) → semua terdanai", putarRekening(berurutan, REKENING_BAKU, 5).tidakTerdanai === 0);
  const rugi = Array.from({ length: 8 }, (_, i) => ({ masuk: i * 10, keluar: i * 10 + 5, nilaiKeluar: 0 }));
  uji("batas rugi $25: sesudah 5 rugi penuh, entri berikut ditolak", putarRekening(rugi, REKENING_BAKU, 5).tidakTerdanai === 3, putarRekening(rugi, REKENING_BAKU, 5));
}

_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
