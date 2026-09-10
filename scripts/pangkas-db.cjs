#!/usr/bin/env node
// 10 Sep 2026: pangkas DB hunter.db yang tumbuh ~120 MB/hari (1,9 GB; tabel
// keputusan 62%, 98% baris penolakan dengan jejak_json ~5,4 KB).
//
// DEFAULT = DRY-RUN: buka DB readonly, hanya mencetak berapa baris & MB yang
// AKAN dihapus. Tidak ada yang berubah. Aman dijalankan saat bot hidup.
//
// Pakai:
//   node scripts/pangkas-db.cjs                      # dry-run (readonly)
//   node scripts/pangkas-db.cjs --jalankan           # benar-benar menghapus
//   node scripts/pangkas-db.cjs --jalankan --vacuum  # + VACUUM (butuh ruang 2×)
//   --db=/path/hunter.db          (default: data/hunter.db relatif cwd)
//   --hari-keputusan=3            keputusan hasil != LOLOS lebih tua dari N hari dihapus
//   --hari-snapshot=30            token_snapshots lebih tua dari N hari dijarangkan 1/jam/token
//   --hari-holder=14              holder_snapshots lebih tua dari N hari dihapus
//
// Aturan:
//   keputusan        hasil != 'LOLOS' AND pada < now-3 hari → hapus. LOLOS disimpan selamanya.
//   token_snapshots  ts < now-30 hari → sisakan 1 baris per (token, jam), yaitu id terkecil.
//   holder_snapshots ts < now-14 hari → hapus.
//
// Mode --jalankan menghapus per batch kecil (transaksi pendek + busy_timeout)
// supaya bot yang sedang menulis tidak tertahan lama. Ruang yang dibebaskan
// baru kembali ke OS setelah VACUUM; tanpa VACUUM halaman kosong dipakai ulang
// oleh tulisan baru (DB berhenti tumbuh, tidak mengecil).
const D = require("better-sqlite3");
const fs = require("fs");
const path = require("path");

const arg = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] ?? "1"] : [a, "1"];
  }),
);
const JALANKAN = arg["jalankan"] === "1";
const VACUUM = arg["vacuum"] === "1";
const dbPath = arg["db"] || path.join(process.cwd(), "data", "hunter.db");
const hariKeputusan = Number(arg["hari-keputusan"] ?? 3);
const hariSnapshot = Number(arg["hari-snapshot"] ?? 30);
const hariHolder = Number(arg["hari-holder"] ?? 14);
const HARI = 86400e3;
const JAM = 3600e3;
const now = Date.now();
const batasKeputusan = now - hariKeputusan * HARI;
const batasSnapshot = now - hariSnapshot * HARI;
const batasHolder = now - hariHolder * HARI;
const BATCH = 5000;

const mb = (b) => (b / 1e6).toFixed(1) + " MB";
const wib = (ms) => new Date(ms + 7 * JAM).toISOString().replace("T", " ").slice(0, 16) + " WIB";

if (!fs.existsSync(dbPath)) {
  console.error("DB tidak ditemukan:", dbPath);
  process.exit(1);
}
const ukuranAwal = fs.statSync(dbPath).size;
const db = new D(dbPath, { readonly: !JALANKAN });
db.pragma("busy_timeout = 15000");

// Ukuran tabel nyata lewat dbstat (better-sqlite3 dibangun dengan DBSTAT_VTAB).
// Bila tidak tersedia, jatuh ke taksiran panjang kolom teks + ~60 byte/baris.
function ukuranTabel(nama) {
  try {
    const r = db.prepare("SELECT SUM(pgsize) b FROM dbstat WHERE name = ?").get(nama);
    return r && r.b ? Number(r.b) : null;
  } catch {
    return null;
  }
}
function jumlah(sql, ...p) {
  return Number(db.prepare(sql).get(...p).n || 0);
}

console.log(`${JALANKAN ? "MODE JALANKAN (menghapus!)" : "DRY-RUN (readonly, tidak mengubah apa pun)"}`);
console.log(`DB: ${dbPath}  ukuran berkas: ${mb(ukuranAwal)}  sekarang: ${wib(now)}`);
console.log("");

// ---------- 1. keputusan ----------
const kepTotal = jumlah("SELECT COUNT(*) n FROM keputusan");
const kepHapus = jumlah("SELECT COUNT(*) n FROM keputusan WHERE hasil != 'LOLOS' AND pada < ?", batasKeputusan);
const kepLolos = jumlah("SELECT COUNT(*) n FROM keputusan WHERE hasil = 'LOLOS'");
const kepByteHapus = Number(
  db
    .prepare("SELECT COALESCE(SUM(length(jejak_json) + COALESCE(length(fakta_json), 0)), 0) b FROM keputusan WHERE hasil != 'LOLOS' AND pada < ?")
    .get(batasKeputusan).b,
);
const kepUkuran = ukuranTabel("keputusan");
const kepMbHapus = kepUkuran && kepTotal ? (kepUkuran * kepHapus) / kepTotal : kepByteHapus + kepHapus * 60;
const kepPerHasil = db
  .prepare("SELECT hasil, COUNT(*) n FROM keputusan WHERE pada < ? GROUP BY hasil ORDER BY n DESC")
  .all(batasKeputusan);
console.log(`[keputusan] total ${kepTotal.toLocaleString("id")} baris${kepUkuran ? ", ukuran tabel " + mb(kepUkuran) : ""}; LOLOS ${kepLolos.toLocaleString("id")} (disimpan selamanya)`);
console.log(`  lebih tua dari ${hariKeputusan} hari (< ${wib(batasKeputusan)}): ` + kepPerHasil.map((r) => `${r.hasil}=${r.n.toLocaleString("id")}`).join(", "));
console.log(`  AKAN DIHAPUS: ${kepHapus.toLocaleString("id")} baris ≈ ${mb(kepMbHapus)} (json saja ${mb(kepByteHapus)})`);

// ---------- 2. token_snapshots: jarangkan 1/jam/token ----------
const snapTotal = jumlah("SELECT COUNT(*) n FROM token_snapshots");
const snapTua = jumlah("SELECT COUNT(*) n FROM token_snapshots WHERE ts < ?", batasSnapshot);
const snapSisa = jumlah(
  "SELECT COUNT(*) n FROM (SELECT 1 FROM token_snapshots WHERE ts < ? GROUP BY token_id, CAST(ts / ? AS INTEGER))",
  batasSnapshot,
  JAM,
);
const snapHapus = snapTua - snapSisa;
const snapUkuran = ukuranTabel("token_snapshots");
const snapMbHapus = snapUkuran && snapTotal ? (snapUkuran * snapHapus) / snapTotal : snapHapus * 80;
console.log(`[token_snapshots] total ${snapTotal.toLocaleString("id")} baris${snapUkuran ? ", ukuran tabel " + mb(snapUkuran) : ""}`);
console.log(`  lebih tua dari ${hariSnapshot} hari: ${snapTua.toLocaleString("id")} → disisakan ${snapSisa.toLocaleString("id")} (1/jam/token)`);
console.log(`  AKAN DIHAPUS: ${snapHapus.toLocaleString("id")} baris ≈ ${mb(snapMbHapus)}`);

// ---------- 3. holder_snapshots ----------
const hsTotal = jumlah("SELECT COUNT(*) n FROM holder_snapshots");
const hsHapus = jumlah("SELECT COUNT(*) n FROM holder_snapshots WHERE ts < ?", batasHolder);
const hsUkuran = ukuranTabel("holder_snapshots");
const hsMbHapus = hsUkuran && hsTotal ? (hsUkuran * hsHapus) / hsTotal : hsHapus * 90;
console.log(`[holder_snapshots] total ${hsTotal.toLocaleString("id")} baris${hsUkuran ? ", ukuran tabel " + mb(hsUkuran) : ""}`);
console.log(`  AKAN DIHAPUS (lebih tua dari ${hariHolder} hari): ${hsHapus.toLocaleString("id")} baris ≈ ${mb(hsMbHapus)}`);

console.log("");
console.log(`TOTAL ≈ ${mb(kepMbHapus + snapMbHapus + hsMbHapus)} dari ${mb(ukuranAwal)} akan dibebaskan (kembali ke OS hanya setelah --vacuum).`);

if (!JALANKAN) {
  console.log("\nDry-run selesai. Tambahkan --jalankan untuk benar-benar menghapus.");
  db.close();
  process.exit(0);
}

// ================= MODE JALANKAN =================
// Hapus per batch: tiap transaksi pendek, jeda kecil, checkpoint WAL berkala
// supaya WAL tidak membengkak sebesar data yang dihapus.
function hapusBatch(label, sqlHapus, ...p) {
  let total = 0;
  let n = 0;
  const stmt = db.prepare(sqlHapus);
  for (;;) {
    const r = db.transaction(() => stmt.run(...p))();
    total += r.changes;
    if (r.changes === 0) break;
    if (++n % 20 === 0) {
      db.pragma("wal_checkpoint(PASSIVE)");
      process.stdout.write(`  ${label}: ${total.toLocaleString("id")} baris dihapus...\r`);
    }
  }
  db.pragma("wal_checkpoint(PASSIVE)");
  console.log(`  ${label}: ${total.toLocaleString("id")} baris dihapus.        `);
  return total;
}

console.log("\nMulai menghapus...");
const t0 = Date.now();
hapusBatch(
  "keputusan",
  `DELETE FROM keputusan WHERE id IN (SELECT id FROM keputusan WHERE hasil != 'LOLOS' AND pada < ? LIMIT ${BATCH})`,
  batasKeputusan,
);

// token_snapshots: kumpulkan id yang DISIMPAN (id terkecil per token per jam) di
// tabel temp, lalu hapus sisanya yang lebih tua dari batas.
db.prepare("CREATE TEMP TABLE IF NOT EXISTS simpan_snap (id INTEGER PRIMARY KEY)").run();
db.prepare("DELETE FROM simpan_snap").run();
db.prepare("INSERT INTO simpan_snap SELECT MIN(id) FROM token_snapshots WHERE ts < ? GROUP BY token_id, CAST(ts / ? AS INTEGER)").run(batasSnapshot, JAM);
hapusBatch(
  "token_snapshots",
  `DELETE FROM token_snapshots WHERE id IN (SELECT id FROM token_snapshots WHERE ts < ? AND id NOT IN (SELECT id FROM simpan_snap) LIMIT ${BATCH})`,
  batasSnapshot,
);
db.prepare("DROP TABLE simpan_snap").run();

hapusBatch(
  "holder_snapshots",
  `DELETE FROM holder_snapshots WHERE id IN (SELECT id FROM holder_snapshots WHERE ts < ? LIMIT ${BATCH})`,
  batasHolder,
);
console.log(`Penghapusan selesai dalam ${((Date.now() - t0) / 1000).toFixed(0)} dtk.`);

if (VACUUM) {
  // VACUUM menulis ulang seluruh DB ke berkas sementara: butuh ruang kosong
  // ≥ 2× ukuran DB, memegang kunci tulis selama berjalan (bot akan menunggu /
  // SQLITE_BUSY), dan bisa memakan beberapa menit pada DB ~2 GB.
  let bebas = null;
  try {
    const s = fs.statfsSync(path.dirname(dbPath));
    bebas = s.bavail * s.bsize;
  } catch {}
  console.log(`\nPERINGATAN VACUUM: butuh ruang kosong ≥ 2× ukuran DB (${mb(ukuranAwal * 2)}); ruang kosong sekarang: ${bebas === null ? "tidak diketahui" : mb(bebas)}.`);
  console.log("Selama VACUUM, DB terkunci untuk penulisan — sebaiknya bot dihentikan dulu (systemctl stop memecoinhunter) atau terima jeda tulis beberapa menit.");
  if (bebas !== null && bebas < ukuranAwal * 2) {
    console.error("VACUUM DIBATALKAN: ruang kosong kurang dari 2× ukuran DB.");
    db.close();
    process.exit(2);
  }
  const t1 = Date.now();
  db.pragma("wal_checkpoint(TRUNCATE)");
  db.prepare("VACUUM").run();
  console.log(`VACUUM selesai dalam ${((Date.now() - t1) / 1000).toFixed(0)} dtk. Ukuran berkas: ${mb(ukuranAwal)} → ${mb(fs.statSync(dbPath).size)}`);
} else {
  console.log("\nTanpa --vacuum: berkas tidak mengecil, tetapi halaman kosong dipakai ulang oleh tulisan baru.");
}
db.close();
