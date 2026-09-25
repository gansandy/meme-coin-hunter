// FIXTURE tangga_kol (24 Sep 2026): fungsi murni langkahTangga/nilaiTangga + tanggaKolTick dengan MC palsu (tanpa jaringan).
//   LOG_LEVEL=error npx tsx src2/alat/uji-tangga-kol.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import {
  langkahTangga, nilaiTangga, tanggaKolTick, bacaStateTangga, validasiLevelMc, validasiPorsi,
  type StateTangga, type DepsTangga, type BarisTanggaKol,
} from "../belajar/tanggaKol.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const baru = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };
const T0 = 1_790_000_000_000;
const HARI = 86_400_000;

const stateBaru = (over: Partial<StateTangga> = {}): StateTangga => ({
  levelMc: [15_000_000, 11_000_000, 6_000_000],
  porsi: [0.1, 0.2, 0.7],
  terisi: [null, null, null],
  berlakuSampai: T0 + 14 * HARI,
  mcAwal: null,
  mcTerakhir: null,
  puncakMcSesudahIsi: null,
  dasarMcSesudahIsi: null,
  status: "menunggu",
  ...over,
});

console.log("== level terisi berurutan saat MC turun bertahap ==");
{
  let s = stateBaru();
  s = langkahTangga(s, 16_000_000, T0); // di atas level1 → belum terisi apa pun
  uji("belum ada isi @16M, status menunggu", s.terisi.every((t) => t === null) && s.status === "menunggu", s);
  s = langkahTangga(s, 15_000_000, T0 + 60_000); // == level1 → terisi
  uji("level1 terisi @15M, status sebagian", s.terisi[0]?.mc === 15_000_000 && s.terisi[1] === null && s.status === "sebagian", s);
  s = langkahTangga(s, 13_000_000, T0 + 120_000); // di atas level2 → tidak nambah
  uji("belum turun ke level2 → tetap 1 terisi", s.terisi.filter((t) => t !== null).length === 1, s);
  s = langkahTangga(s, 11_000_000, T0 + 180_000); // == level2 → terisi
  uji("level2 terisi @11M, level3 belum", s.terisi[1]?.mc === 11_000_000 && s.terisi[2] === null && s.status === "sebagian", s);
  s = langkahTangga(s, 6_000_000, T0 + 240_000); // == level3 → penuh
  uji("level3 terisi @6M → status penuh", s.terisi[2]?.mc === 6_000_000 && s.status === "penuh", s);
}

console.log("== gap-down: MC langsung jatuh ke bawah level3 → 3 level terisi SEKALIGUS ==");
{
  let s = stateBaru();
  s = langkahTangga(s, 5_000_000, T0); // di bawah ketiga level dalam satu langkah
  uji("3 level terisi serentak @5M, status penuh", s.terisi.every((t) => t?.mc === 5_000_000) && s.status === "penuh", s);
}

console.log("== tidak ada isi ganda: MC naik lagi ke atas level1 tidak mengisi ulang / membatalkan ==");
{
  let s = stateBaru();
  s = langkahTangga(s, 14_000_000, T0); // isi level1
  const level1Pertama = s.terisi[0];
  s = langkahTangga(s, 20_000_000, T0 + 60_000); // naik jauh di atas level1 lagi
  uji("level1 tetap terisi dengan nilai semula (tidak berubah)", s.terisi[0]?.pada === level1Pertama?.pada && s.terisi[0]?.mc === level1Pertama?.mc, s);
  s = langkahTangga(s, 14_500_000, T0 + 120_000); // turun lagi tapi masih di atas level2 → tidak nambah level2 walau ≤ level1
  uji("level2 belum terisi (14,5M > 11M)", s.terisi[1] === null, s);
}

console.log("== rata-rata tertimbang harmonik: isi @15M (porsi 0,1) & @11M (porsi 0,2) ==");
{
  let s = stateBaru();
  s = langkahTangga(s, 15_000_000, T0);
  s = langkahTangga(s, 11_000_000, T0 + 60_000);
  const nv = nilaiTangga(s);
  const diharapkan = 0.3 / (0.1 / 15_000_000 + 0.2 / 11_000_000);
  uji("mcRataTertimbang = Σporsi / Σ(porsi/mc)", nv.mcRataTertimbang !== null && Math.abs(nv.mcRataTertimbang - diharapkan) < 1, { nv, diharapkan });
  uji("porsiTerisi = 0,3 (belum level3)", Math.abs(nv.porsiTerisi - 0.3) < 1e-9, nv);
  uji("xSekarang = mcTerakhir / mcRata", nv.xSekarang !== null && Math.abs(nv.xSekarang - 11_000_000 / diharapkan) < 1e-6, nv);
}

console.log("== puncak & dasar MC dilacak hanya SESUDAH level pertama terisi ==");
{
  let s = stateBaru();
  s = langkahTangga(s, 20_000_000, T0); // belum terisi — tidak dilacak
  uji("belum terisi → puncak/dasar tetap null", s.puncakMcSesudahIsi === null && s.dasarMcSesudahIsi === null, s);
  s = langkahTangga(s, 15_000_000, T0 + 60_000); // level1 terisi, mulai lacak dari 15M
  uji("puncak = dasar = 15M saat baru terisi", s.puncakMcSesudahIsi === 15_000_000 && s.dasarMcSesudahIsi === 15_000_000, s);
  s = langkahTangga(s, 18_000_000, T0 + 120_000); // naik → puncak baru
  uji("puncak naik ke 18M, dasar tetap 15M", s.puncakMcSesudahIsi === 18_000_000 && s.dasarMcSesudahIsi === 15_000_000, s);
  s = langkahTangga(s, 9_000_000, T0 + 180_000); // turun jauh (mengisi level2) → dasar baru
  uji("dasar turun ke 9M, puncak tetap 18M", s.puncakMcSesudahIsi === 18_000_000 && s.dasarMcSesudahIsi === 9_000_000, s);
}

console.log("== kedaluwarsa tanpa isi sama sekali → status kedaluwarsa lalu beku (tidak diproses lagi) ==");
{
  let s = stateBaru({ berlakuSampai: T0 + HARI });
  s = langkahTangga(s, 20_000_000, T0 + HARI + 1); // masih di atas semua level, sudah lewat berlaku_sampai
  uji("kedaluwarsa: tidak ada isi + lewat batas", s.status === "kedaluwarsa" && s.terisi.every((t) => t === null), s);
  const sBeku = langkahTangga(s, 1_000_000, T0 + 2 * HARI); // turun jauh sesudahnya — TIDAK boleh mengisi apa pun (beku)
  uji("beku: MC jatuh sesudah kedaluwarsa tidak mengisi level", sBeku.terisi.every((t) => t === null) && sBeku.status === "kedaluwarsa", sBeku);
}

console.log("== sebagian terisi lalu lewat berlaku_sampai → beku (level sisa TIDAK terisi lagi) ==");
{
  let s = stateBaru({ berlakuSampai: T0 + HARI });
  s = langkahTangga(s, 15_000_000, T0); // level1 terisi sebelum kedaluwarsa
  uji("sebagian sebelum kedaluwarsa", s.status === "sebagian", s);
  const puncakSebelum = s.puncakMcSesudahIsi;
  const sBeku = langkahTangga(s, 6_000_000, T0 + HARI + 1); // sesudah berlaku_sampai, MC jatuh ke level3 — seharusnya TIDAK terisi (beku)
  uji("beku: level2/level3 TIDAK terisi walau MC sudah di bawahnya", sBeku.terisi[1] === null && sBeku.terisi[2] === null && sBeku.status === "sebagian", sBeku);
  uji("beku: puncak/dasar tidak diperbarui lagi", sBeku.puncakMcSesudahIsi === puncakSebelum, sBeku);
}

console.log("== horizon tepat di berlaku_sampai (belum ada isi) → kedaluwarsa, bukan menunggu ==");
{
  let s = stateBaru({ berlakuSampai: T0 + HARI });
  s = langkahTangga(s, 20_000_000, T0 + HARI); // nowMs == berlakuSampai persis
  uji("nowMs == berlakuSampai & belum terisi → kedaluwarsa", s.status === "kedaluwarsa", s);
}

console.log("== tanggaKolTick: memuat baris aktif dari DB, mengisi level, menyimpan state ==");
{
  const d = baru();
  const now = T0;
  const berlakuSampai = now + 14 * HARI;
  d.prepare(
    `INSERT INTO tangga_kol (sumber, chain, ca, simbol, dibuat_pada, berlaku_sampai, level_mc, porsi, terisi, mc_awal, mc_terakhir, status)
     VALUES ('lord_jewawut','robinhood','CA1','MUSEBOOK',?,?,?,?,?,?,?,'menunggu')`,
  ).run(now, berlakuSampai, JSON.stringify([15_000_000, 11_000_000, 6_000_000]), JSON.stringify([0.1, 0.2, 0.7]), JSON.stringify([null, null, null]), 20_000_000, 20_000_000);
  let jam = now + 60_000;
  const deps: DepsTangga = { mc: async () => 14_000_000, now: () => jam };
  const n = await tanggaKolTick(deps);
  uji("1 baris diproses", n === 1, n);
  const r = d.prepare("SELECT * FROM tangga_kol WHERE ca = 'CA1'").get() as BarisTanggaKol;
  const st = bacaStateTangga(r);
  uji("level1 terisi @14M, status sebagian, dicek_pada terisi", st.terisi[0]?.mc === 14_000_000 && r.status === "sebagian" && r.dicek_pada === jam, r);

  console.log("== tanggaKolTick: MC gagal diambil (null) → galat dicatat, baris tetap aktif, tidak melempar ==");
  jam += 60_000;
  const depsGagal: DepsTangga = { mc: async () => null, now: () => jam };
  const n2 = await tanggaKolTick(depsGagal);
  uji("baris masih diproses (dicoba), galat tercatat", n2 === 1, n2);
  const r2 = d.prepare("SELECT * FROM tangga_kol WHERE ca = 'CA1'").get() as BarisTanggaKol;
  uji("galat tercatat, status/terisi tidak berubah", r2.galat === "MC tidak tersedia" && r2.status === "sebagian" && JSON.parse(r2.terisi)[0].mc === 14_000_000, r2);

  console.log("== tanggaKolTick: baris kedua melempar exception → tidak menggagalkan proses, galat dicatat ==");
  jam += 60_000;
  const depsLempar: DepsTangga = { mc: async () => { throw new Error("RPC down"); }, now: () => jam };
  const n3 = await tanggaKolTick(depsLempar);
  uji("tetap 1 baris diproses walau exception", n3 === 1, n3);
  const r3 = d.prepare("SELECT * FROM tangga_kol WHERE ca = 'CA1'").get() as BarisTanggaKol;
  uji("galat exception tercatat (bukan crash)", (r3.galat ?? "").includes("RPC down"), r3);

  console.log("== tanggaKolTick: baris berstatus 'penuh' atau lewat berlaku_sampai TIDAK ikut termuat ==");
  d.prepare("UPDATE tangga_kol SET status = 'penuh' WHERE ca = 'CA1'").run();
  d.prepare(
    `INSERT INTO tangga_kol (sumber, chain, ca, simbol, dibuat_pada, berlaku_sampai, level_mc, porsi, terisi, status)
     VALUES ('lord_jewawut','solana','CA2','X',?,?,?,?,?,'menunggu')`,
  ).run(now, now - 1000, JSON.stringify([9, 8, 7]), JSON.stringify([0.1, 0.2, 0.7]), JSON.stringify([null, null, null])); // sudah kedaluwarsa waktunya
  const n4 = await tanggaKolTick({ mc: async () => 5, now: () => jam });
  uji("tidak ada baris aktif tersisa → 0 diproses", n4 === 0, n4);
}

console.log("== validasi CLI: level_mc & porsi ==");
{
  uji("3 angka positif menurun → ok", validasiLevelMc([15_000_000, 11_000_000, 6_000_000]).ok === true);
  uji("naik (bukan menurun) → ditolak", validasiLevelMc([6_000_000, 11_000_000, 15_000_000]).ok === false);
  uji("angka sama (tidak strict turun) → ditolak", validasiLevelMc([10, 10, 5]).ok === false);
  uji("negatif → ditolak", validasiLevelMc([15, -11, 6]).ok === false);
  // 25 Sep malam: 1–3 level sah (zona support grafik bisa hanya 1–2); 0 atau > 3 level tetap ditolak
  uji("2 angka menurun → ok (1–3 level sah)", validasiLevelMc([15, 11]).ok === true);
  uji("1 angka → ok", validasiLevelMc([15]).ok === true);
  uji("0 atau 4 angka → ditolak", validasiLevelMc([]).ok === false && validasiLevelMc([15, 11, 6, 3]).ok === false);
  uji("porsi 2 angka untuk 2 level → ok; untuk 3 level → ditolak", validasiPorsi([0.3, 0.7], 2).ok === true && validasiPorsi([0.3, 0.7], 3).ok === false);
  uji("NaN → ditolak", validasiLevelMc([15, NaN, 6]).ok === false);
  uji("porsi positif → ok", validasiPorsi([0.1, 0.2, 0.7]).ok === true);
  uji("porsi nol/negatif → ditolak", validasiPorsi([0.1, 0, 0.7]).ok === false);
}

_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
