// FIXTURE dipKertasTick (24 Sep 2026, arahan Astra): quote gagal, rute hilang, lilin belum tutup, batch berhenti di peristiwa,
// batas 7 hari, modal/slot penuh, quote jual gagal = belum terselesaikan (v5). SQLite in-memory + migrasi; lilin & quote palsu (tanpa jaringan).
//   npx tsx src2/alat/uji-dip-kertas-tick.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import { dipKertasTick, type DepsDip, type LilinD } from "../belajar/dipKonfluensi.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const T0 = 1_790_000_000; // sinyal (detik)
const baru = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };
const tambah = (d: Database.Database, arm: string, ca = "CA1", pada = T0 * 1000) =>
  d.prepare("INSERT INTO dip_kertas (arm, ca, chain, pada, handle, mc_sinyal, status) VALUES (?, ?, 'solana', ?, 'kol', 500000, 'pantau')").run(arm, ca, pada);
const baris = (d: Database.Database, arm = "s50", ca = "CA1") => d.prepare("SELECT * FROM dip_kertas WHERE arm = ? AND ca = ?").get(arm, ca) as Record<string, number | string | null>;
// lilin 1 mnt mulai T0+120: [close]; lilin i di ts T0+120+60i
const lilin1m = (closes: number[]): LilinD[] => closes.map((c, i) => ({ ts: T0 + 120 + 60 * i, open: c, high: c, low: c, close: c }));
const deps = (lil: LilinD[], qm: number | null, qk: number | null): DepsDip => ({
  lilin: async (_ca, res, a, b) => (res === "1m" ? lil.filter((c) => c.ts * 1000 >= a && c.ts * 1000 <= b) : []),
  qMasuk: async () => (qm === null ? { harga: null, raw: null, gagal: "beli: tanpa rute" } : { harga: qm, raw: "1000", gagal: null }),
  qKeluar: async () => (qk === null ? { harga: null, gagal: "jual: tanpa rute" } : { harga: qk, gagal: null }),
});

console.log("== quote beli gagal → tidak_terisi ==");
{
  const d = baru(); tambah(d, "s50");
  await dipKertasTick((T0 + 600) * 1000, 12, deps(lilin1m([10, 9, 4.5, 4]), null, null));
  const r = baris(d);
  uji("status tidak_terisi + alasan quote", r.status === "tidak_terisi" && String(r.alasan_status).includes("quote beli gagal"), r);
}

console.log("== masuk: berhenti di pemicu, isi = quote, lilin sesudahnya tidak dipakai keluar ==");
{
  const d = baru(); tambah(d, "s50");
  // patokan 10; lilin ke-3 close 4,5 ≤ 5 → pemicu; lilin ke-4 close 20 (≥1,5×) di batch yang sama → TIDAK boleh keluar
  const now = T0 + 120 + 60 * 4 + 60;
  await dipKertasTick(now * 1000, 12, deps(lilin1m([10, 9, 4.5, 20]), 6, 9));
  const r = baris(d);
  uji("aktif, harga_masuk = quote 6, pemicu 4,59, masuk_ts = waktu proses", r.status === "aktif" && r.harga_masuk === 6 && Math.abs(Number(r.harga_pemicu_masuk) - 4.59) < 1e-9 && r.masuk_ts === now, r);
  uji("tidak keluar di batch yang sama; cap waktu lilin & quote tercatat", r.keluar_ts === null && r.lilin_masuk_ts === T0 + 240 && r.q_masuk_pada === now * 1000, r);
  // tick berikut: lilin baru sesudah isi, close 9,1 ≥ 6×1,5 → keluar dengan quote jual 8,8
  const lil2 = [...lilin1m([10, 9, 4.5, 20]), { ts: now + 60, open: 9.1, high: 9.1, low: 9.1, close: 9.1 }];
  await dipKertasTick((now + 180) * 1000, 12, deps(lil2, 6, 8.8));
  const r2 = baris(d);
  uji("keluar pada lilin sesudah isi → tutup, harga_keluar = quote 8,8", r2.status === "tutup" && r2.harga_keluar === 8.8 && r2.alasan_keluar === "tp" && r2.lilin_keluar_ts === now + 60, r2);
}

console.log("== lilin belum tutup diabaikan ==");
{
  const d = baru(); tambah(d, "s50");
  const now = T0 + 120 + 60 * 2 + 30; // lilin ke-3 (ts T0+240) belum tutup
  await dipKertasTick(now * 1000, 12, deps(lilin1m([10, 9, 4.5]), 6, 9));
  const r = baris(d);
  uji("pemicu di lilin belum tutup tidak dipakai → masih pantau", r.status === "pantau" && r.masuk_ts === null, r);
}

console.log("== quote jual gagal → BELUM TERSELESAIKAN (bukan tutup, tanpa harga 0) ==");
{
  const d = baru(); tambah(d, "k15");
  const now = T0 + 120 + 120;
  await dipKertasTick(now * 1000, 12, deps(lilin1m([10, 10]), 10, null)); // k15 masuk di lilin pertama
  const lil = [...lilin1m([10, 10]), { ts: now + 60, open: 16, high: 16, low: 16, close: 16 }];
  await dipKertasTick((now + 180) * 1000, 12, deps(lil, 10, null)); // keluar diputuskan, quote jual gagal
  const r = baris(d, "k15");
  uji("keluar diputuskan tapi quote gagal → tetap aktif + q_gagal", r.status === "aktif" && r.keluar_ts !== null && String(r.q_gagal).includes("jual"), r);
  await dipKertasTick((now + 180 + 3700) * 1000, 12, deps(lil, 10, null));
  const r2 = baris(d, "k15");
  uji("> 1 jam tanpa rute jual → tetap aktif, harga_keluar NULL (bukan 0)", r2.status === "aktif" && r2.harga_keluar === null, r2);
  await dipKertasTick((now + 180 + 3700) * 1000, 12, deps(lil, 10, 15.5));
  const r3 = baris(d, "k15");
  uji("quote jual muncul kemudian → tutup dengan harga quote 15,5", r3.status === "tutup" && r3.harga_keluar === 15.5, r3);
  const d2 = baru(); tambah(d2, "k15");
  await dipKertasTick(now * 1000, 12, deps(lilin1m([10, 10]), 10, null));
  await dipKertasTick((now + 180) * 1000, 12, deps(lil, 10, null));
  await dipKertasTick((now + 180 + 8 * 86_400) * 1000, 12, deps(lil, 10, null));
  const r4 = baris(d2, "k15");
  uji("7 hari tanpa rute jual → belum_selesai (final), harga_keluar tetap NULL", r4.status === "belum_selesai" && r4.harga_keluar === null, r4);
}

console.log("== batas 7 hari ==");
{
  const d = baru(); tambah(d, "d70");
  await dipKertasTick((T0 + 169 * 3600) * 1000, 12, deps([], 1, 1));
  uji("tanpa masuk, tanpa lilin, lewat 7 hari → kedaluwarsa", baris(d, "d70").status === "kedaluwarsa", baris(d, "d70"));
}

console.log("== slot penuh → tidak_terisi ==");
{
  const d = baru();
  for (let i = 0; i < 10; i++) d.prepare("INSERT INTO dip_kertas (arm, ca, chain, pada, status, harga_masuk, harga_terakhir, dinilai_sampai, masuk_ts) VALUES ('s50', ?, 'solana', ?, 'aktif', 1, 1, ?, ?)").run(`X${i}`, T0 * 1000, T0 + 500, T0 + 400);
  tambah(d, "s50", "BARU");
  await dipKertasTick((T0 + 600) * 1000, 30, deps(lilin1m([10, 9, 4.5, 4]), 6, 9));
  const r = baris(d, "s50", "BARU");
  uji("slot 10/10 → tidak_terisi (alasan slot)", r.status === "tidak_terisi" && String(r.alasan_status).includes("slot"), r);
}

_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
