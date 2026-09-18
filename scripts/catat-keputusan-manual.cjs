#!/usr/bin/env node
// CATAT satu keputusan manual pemilik ke ledger `keputusan_manual` (+ kartu yang kita kirim untuk keputusan itu).
//
// Isi baris datang dari berkas JSON supaya angka & alasan bisa diperiksa sebelum ditulis, dan supaya skrip ini
// tidak pernah "tahu" satu token tertentu. Idempoten: `kunci` UNIQUE → jalan kedua kali memperbarui baris yang
// sama, bukan menggandakannya.
//
//   node scripts/catat-keputusan-manual.cjs --json=/path/argus.json [--migrasi=…/085_keputusan_manual.sql] \
//        [--root=/opt/memehunter] [--kering]
const fs = require("node:fs");
const path = require("node:path");

const arg = (nama, bawaan = null) => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${nama}=`));
  return p ? p.slice(nama.length + 3) : bawaan;
};
const kering = process.argv.slice(2).includes("--kering");
const akar = arg("root", process.cwd());
const berkas = arg("json");
if (!berkas || !fs.existsSync(berkas)) { console.error("--json=<berkas> wajib"); process.exit(1); }
const isi = JSON.parse(fs.readFileSync(berkas, "utf8"));
const kartu = Array.isArray(isi.kartu) ? isi.kartu : [];
delete isi.kartu;

const Database = require(path.join(akar, "node_modules", "better-sqlite3"));
const db = new Database(arg("db", path.join(akar, "data", "hunter.db")));
db.pragma("busy_timeout = 15000");

// Tabel dibuat dari berkas migrasi yang sama dengan yang akan dijalankan bot (CREATE TABLE IF NOT EXISTS →
// aman dijalankan dua kali; bot tetap mencatatnya di _migrations saat start berikutnya).
const migrasi = arg("migrasi", path.join(akar, "src2", "db", "migrations", "085_keputusan_manual.sql"));
if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='keputusan_manual'").get()) {
  if (!fs.existsSync(migrasi)) { console.error(`tabel belum ada dan migrasi tidak ditemukan: ${migrasi}`); process.exit(1); }
  const jalankanSkrip = db.exec.bind(db);
  jalankanSkrip(fs.readFileSync(migrasi, "utf8"));
  console.log(`tabel keputusan_manual dibuat dari ${path.basename(migrasi)}`);
}

const kolom = Object.keys(isi);
const sql = `INSERT INTO keputusan_manual (${kolom.join(", ")}) VALUES (${kolom.map(() => "?").join(", ")})
  ON CONFLICT(kunci) DO UPDATE SET ${kolom.filter((k) => k !== "kunci").map((k) => `${k} = excluded.${k}`).join(", ")}`;
if (kering) { console.log(sql); console.log(JSON.stringify(isi, null, 2)); process.exit(0); }

db.prepare(sql).run(...kolom.map((k) => isi[k]));
const row = db.prepare("SELECT * FROM keputusan_manual WHERE kunci = ?").get(isi.kunci);
console.log(`keputusan_manual #${row.id} ${row.symbol} ${row.chain}: masuk ${row.masuk_wib} @ ${row.masuk_harga}, keluar ${row.keluar_wib ?? "-"} @ ${row.keluar_harga ?? "UNKNOWN"}, hasil ${row.hasil_pct ?? "UNKNOWN"} % (${row.hasil_status ?? "-"}), ukuran ${row.ukuran_status}`);

const ins = db.prepare(
  `INSERT INTO keputusan_manual_kartu (keputusan_id, pada, wib, judul, tujuan, msg_id, relasi, catatan)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(keputusan_id, pada, judul) DO NOTHING`,
);
let n = 0;
for (const k of kartu) { ins.run(row.id, k.pada, k.wib, k.judul, k.tujuan ?? null, k.msg_id ?? null, k.relasi ?? null, k.catatan ?? null); n++; }
console.log(`kartu tercatat: ${n} (total ${db.prepare("SELECT COUNT(*) c FROM keputusan_manual_kartu WHERE keputusan_id = ?").get(row.id).c})`);
db.close();
