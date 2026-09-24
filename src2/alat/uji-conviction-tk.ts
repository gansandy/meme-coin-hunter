// UJI PRAREGISTRASI "TANPA KEJAR" (24 Sep 2026): naik1jPct murni, toleransi snapshot hitungNaik1j, keputusan bolehCatatTk.
//   npx tsx src2/alat/uji-conviction-tk.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import { naik1jPct, hitungNaik1j, bolehCatatTk } from "../belajar/conviction.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const T0 = 1_790_000_000_000;
const M = 60_000;

console.log("== naik1jPct: fungsi murni ==");
{
  uji("naik 100 → 150 = +50%", naik1jPct(150, 100) === 50);
  uji("turun 100 → 90 = -10%", Math.abs(naik1jPct(90, 100)! - -10) < 1e-9);
  uji("harga sekarang 0 → null", naik1jPct(0, 100) === null);
  uji("harga lalu negatif → null", naik1jPct(100, -1) === null);
}

console.log("== bolehCatatTk: keputusan catat/lewati ==");
{
  uji("grup lama (maksNaik1jPct null) → selalu catat, walau naik1j apa pun", bolehCatatTk(null, 999).catat && bolehCatatTk(null, null).catat);
  uji("grup tk, naik 80% > ambang 50% → lewati", !bolehCatatTk(50, 80).catat && bolehCatatTk(50, 80).alasanLewat === "naik 80%");
  uji("grup tk, data kurang (null) → lewati", !bolehCatatTk(50, null).catat && bolehCatatTk(50, null).alasanLewat === "data kurang");
  uji("grup tk, naik 20% ≤ ambang 50% → catat", bolehCatatTk(50, 20).catat && bolehCatatTk(50, 20).alasanLewat === null);
  uji("grup tk, turun -10% ≤ ambang 50% → catat", bolehCatatTk(50, -10).catat);
  uji("grup tk, tepat di ambang (50% ≤ 50%) → catat", bolehCatatTk(50, 50).catat);
}

console.log("== hitungNaik1j: query DB berindeks + toleransi snapshot ==");
{
  const db = new Database(":memory:");
  jalankanMigrasiKe(db);
  _pakaiDbUntukUji(db);
  db.prepare(`INSERT INTO tokens (id, chain, address, first_seen_at, last_updated_at) VALUES (1, 'solana', 'CA1', ?, ?)`).run(T0 - 10 * 24 * 3_600_000, T0);
  const snap = (ts: number, harga: number) => db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (1, ?, ?)").run(ts, harga);

  // kartu di T0: "sekarang" @ T0-3mnt (dalam toleransi 10 mnt) = 1,50; "60 mnt lalu" @ T0-70mnt (dalam 45-90 mnt) = 1,00 → +50%
  snap(T0 - 70 * M, 1.0);
  snap(T0 - 3 * M, 1.5);
  const r1 = hitungNaik1j("solana", "CA1", T0);
  uji("kasus normal: 1,00 → 1,50 dalam jendela toleransi = +50%", r1 !== null && Math.abs(r1 - 50) < 1e-6, r1);

  // token lain: snapshot "sekarang" terlalu basi (15 mnt sebelum kartu, > toleransi 10 mnt) → null walau snapshot 60 mnt ada
  db.prepare(`INSERT INTO tokens (id, chain, address, first_seen_at, last_updated_at) VALUES (2, 'solana', 'CA2', ?, ?)`).run(T0 - 10 * 24 * 3_600_000, T0);
  const snap2 = (ts: number, harga: number) => db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (2, ?, ?)").run(ts, harga);
  snap2(T0 - 80 * M, 1.0);
  snap2(T0 - 15 * M, 2.0); // basi > 10 mnt
  uji("snapshot 'sekarang' basi (15 mnt) → null", hitungNaik1j("solana", "CA2", T0) === null);

  // token lain: snapshot "60 mnt lalu" di luar rentang 45-90 mnt (hanya 30 mnt sebelum kartu) → null
  db.prepare(`INSERT INTO tokens (id, chain, address, first_seen_at, last_updated_at) VALUES (3, 'solana', 'CA3', ?, ?)`).run(T0 - 10 * 24 * 3_600_000, T0);
  const snap3 = (ts: number, harga: number) => db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (3, ?, ?)").run(ts, harga);
  snap3(T0 - 30 * M, 1.0); // hanya 30 mnt sebelum kartu, di luar 45-90
  snap3(T0 - 2 * M, 2.0);
  uji("snapshot '60 mnt lalu' di luar rentang 45-90 mnt → null", hitungNaik1j("solana", "CA3", T0) === null);

  // token lain: tidak ada snapshot sama sekali → null (bukan lempar exception)
  db.prepare(`INSERT INTO tokens (id, chain, address, first_seen_at, last_updated_at) VALUES (4, 'solana', 'CA4', ?, ?)`).run(T0 - 10 * 24 * 3_600_000, T0);
  uji("tanpa snapshot sama sekali → null", hitungNaik1j("solana", "CA4", T0) === null);

  // token tak dikenal (tidak ada di tabel tokens) → null
  uji("token tidak ada di DB → null", hitungNaik1j("solana", "CA_TIDAK_ADA", T0) === null);

  // snapshot 60 mnt: pilih yang PALING DEKAT ke tanda 60 mnt dalam rentang, bukan sekadar yang pertama ditemukan
  db.prepare(`INSERT INTO tokens (id, chain, address, first_seen_at, last_updated_at) VALUES (5, 'solana', 'CA5', ?, ?)`).run(T0 - 10 * 24 * 3_600_000, T0);
  const snap5 = (ts: number, harga: number) => db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (5, ?, ?)").run(ts, harga);
  snap5(T0 - 88 * M, 4.0);  // di ujung rentang, jauh dari tanda 60 mnt
  snap5(T0 - 61 * M, 2.0);  // paling dekat ke 60 mnt → dipakai
  snap5(T0 - 5 * M, 3.0);
  const r5 = hitungNaik1j("solana", "CA5", T0);
  uji("snapshot 60 mnt terdekat ke tanda dipakai (2,0 bukan 4,0) → +50%", r5 !== null && Math.abs(r5 - 50) < 1e-6, r5);

  _pakaiDbUntukUji(null);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
