// UJI PRAREGISTRASI "TANPA KEJAR" (24 Sep 2026): naik1jPct murni, toleransi snapshot hitungNaik1j, keputusan bolehCatatTk.
//   npx tsx src2/alat/uji-conviction-tk.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import { naik1jPct, hitungNaik1j, bolehCatatTk, dalamJamWib, bolehCatatGrup } from "../belajar/conviction.js";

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

console.log("== dalamJamWib: jendela WIB (UTC+7), melewati tengah malam ==");
{
  // WIB tengah malam (00:00) = UTC 17:00 hari sebelumnya. wibMs(h, m) = ms epoch pada jam WIB h:m di tanggal acuan.
  const wibMidnightUtc = Date.UTC(2026, 0, 1, 0, 0, 0) - 7 * 3_600_000;
  const wibMs = (h: number, m = 0) => wibMidnightUtc + h * 3_600_000 + m * 60_000;
  const jendela = { dari: 21, sampai: 7 };
  uji("null → selalu true (tanpa saringan)", dalamJamWib(wibMs(12), null));
  uji("20:59 WIB → tidak (sebelum jendela)", !dalamJamWib(wibMs(20, 59), jendela));
  uji("21:00 WIB → ya (tepat mulai)", dalamJamWib(wibMs(21, 0), jendela));
  uji("23:59 WIB → ya (dalam jendela, sebelum tengah malam)", dalamJamWib(wibMs(23, 59), jendela));
  uji("00:00 WIB → ya (sesudah tengah malam)", dalamJamWib(wibMs(0, 0), jendela));
  uji("06:59 WIB → ya (tepat sebelum akhir)", dalamJamWib(wibMs(6, 59), jendela));
  uji("07:00 WIB → tidak (tepat akhir, eksklusif)", !dalamJamWib(wibMs(7, 0), jendela));
  uji("12:00 WIB → tidak (siang, luar jendela)", !dalamJamWib(wibMs(12, 0), jendela));
  const siang = { dari: 7, sampai: 21 }; // jendela biasa (tanpa lewat tengah malam)
  uji("jendela biasa 7→21: 12:00 → ya", dalamJamWib(wibMs(12, 0), siang));
  uji("jendela biasa 7→21: 21:00 → tidak (eksklusif)", !dalamJamWib(wibMs(21, 0), siang));
  uji("jendela biasa 7→21: 06:59 → tidak", !dalamJamWib(wibMs(6, 59), siang));
}

console.log("== bolehCatatGrup: gabungan chain + jam WIB + maksNaik1jPct ==");
{
  const wibMidnightUtc = Date.UTC(2026, 0, 1, 0, 0, 0) - 7 * 3_600_000;
  const wibMs = (h: number, m = 0) => wibMidnightUtc + h * 3_600_000 + m * 60_000;
  const malam = wibMs(22, 0), siang = wibMs(12, 0);
  uji("grup lama (semua null/absen) → selalu catat siang & malam", bolehCatatGrup({ maksNaik1jPct: null }, "solana", siang, null).catat && bolehCatatGrup({ maksNaik1jPct: null }, "bsc", malam, 999).catat);
  const gChain = { maksNaik1jPct: null, chains: ["solana"] };
  uji("chain cocok (solana) → catat", bolehCatatGrup(gChain, "solana", siang, null).catat);
  const rTolakChain = bolehCatatGrup(gChain, "bsc", siang, null);
  uji("chain tidak cocok (bsc, grup solana-only) → lewati alasan 'chain'", !rTolakChain.catat && rTolakChain.alasanLewat === "chain", JSON.stringify(rTolakChain));
  const gJam = { maksNaik1jPct: null, jamWib: { dari: 21, sampai: 7 } };
  uji("dalam jam WIB (malam) → catat", bolehCatatGrup(gJam, "solana", malam, null).catat);
  const rTolakJam = bolehCatatGrup(gJam, "solana", siang, null);
  uji("di luar jam WIB (siang) → lewati alasan 'jam'", !rTolakJam.catat && rTolakJam.alasanLewat === "jam", JSON.stringify(rTolakJam));
  // gabungan: chain & jam lolos, lalu maksNaik1jPct tetap berlaku sesudahnya
  const gGabung = { maksNaik1jPct: 50, chains: ["solana"], jamWib: { dari: 21, sampai: 7 } };
  uji("chain & jam lolos, naik1j 80% > ambang 50% → tetap lewati (alasan naik)", !bolehCatatGrup(gGabung, "solana", malam, 80).catat && bolehCatatGrup(gGabung, "solana", malam, 80).alasanLewat === "naik 80%");
  uji("chain & jam & naik1j semua lolos → catat", bolehCatatGrup(gGabung, "solana", malam, 20).catat);
  uji("chain gagal duluan (bsc) → alasan 'chain', bukan dievaluasi jam/naik dulu", bolehCatatGrup(gGabung, "bsc", siang, 20).alasanLewat === "chain");
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
