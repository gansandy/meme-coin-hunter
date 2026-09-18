#!/usr/bin/env node
// TUTUP satu posisi kawalManual — dipakai saat PEMILIK sudah keluar dari posisi manualnya.
//
// Kenapa dua tempat sekaligus:
//   1. `config/config.json` → baris posisi diberi `status:"ditutup"` + `tutup_pada` (jejak niat yang bisa dibaca
//      manusia, dan bertahan walau DB dipindah);
//   2. `kv` DB → kunci `kawal_manual_tutup_<ca>` (INI yang benar-benar menghentikan pengawalan: `daftarPosisi()`
//      di src2/belajar/kawalManual.ts menyaring posisi yang punya kunci ini, jadi job `kawal-manual` yang hidup
//      setelah deploy berikutnya TIDAK membuka kembali posisi yang sudah mati).
//   Skema zod config MEMBUANG kunci yang tidak dikenal, jadi (1) saja tidak cukup — karena itu (2) ada.
//
// Jalankan DI SERVER, dari root repo:
//   node scripts/tutup-kawal-manual.cjs --ca=0x… [--alasan="EXIT_PEMILIK"] [--root=/opt/memehunter]
//
// Isi config TIDAK PERNAH dicetak (token bot ada di berkas yang sama). Backup mode 600.
const fs = require("node:fs");
const path = require("node:path");

const arg = (nama, bawaan = null) => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${nama}=`));
  return p ? p.slice(nama.length + 3) : bawaan;
};

const akar = arg("root", process.cwd());
const ca = (arg("ca") || "").toLowerCase();
const alasan = arg("alasan", "EXIT_PEMILIK");
if (!/^0x[0-9a-f]{40}$/.test(ca)) { console.error("--ca wajib alamat 0x… (40 hex)"); process.exit(1); }

// ── 1. config ────────────────────────────────────────────────────────────────────────────────────────────
const berkas = path.join(akar, "config", "config.json");
if (!fs.existsSync(berkas)) { console.error(`config tidak ditemukan: ${berkas}`); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync(berkas, "utf8"));
const km = cfg.kawalManual;
if (!km || !Array.isArray(km.posisi)) { console.error("config tidak punya blok kawalManual.posisi"); process.exit(1); }
const i = km.posisi.findIndex((p) => String(p.ca).toLowerCase() === ca);
if (i < 0) { console.error(`posisi ${ca} tidak ada di kawalManual.posisi`); process.exit(1); }

const stempel = new Date().toISOString();
km.posisi[i].status = "ditutup";
km.posisi[i].tutup_pada = stempel;
km.posisi[i].tutup_alasan = alasan;
// Bila SEMUA posisi sudah ditutup, pengawalan dimatikan sekalian: tidak ada yang perlu dijaga.
const masihHidup = km.posisi.filter((p) => p.status !== "ditutup").length;
if (masihHidup === 0) km.aktif = false;
cfg.kawalManual = km;

const dirBackup = path.join(akar, "backup");
fs.mkdirSync(dirBackup, { recursive: true });
const salinan = path.join(dirBackup, `config-${stempel.replace(/[:.]/g, "-")}.json`);
fs.copyFileSync(berkas, salinan);
fs.chmodSync(salinan, 0o600);
fs.writeFileSync(berkas, JSON.stringify(cfg, null, 2) + "\n");
fs.chmodSync(berkas, 0o600);
console.log(`backup: ${salinan}`);
console.log(`config: posisi[${i}] (${km.posisi[i].symbol ?? "?"}) status=ditutup tutup_pada=${stempel}; kawalManual.aktif=${km.aktif}; posisi hidup=${masihHidup}`);

// ── 2. kv DB (penjaga sebenarnya) ─────────────────────────────────────────────────────────────────────────
const dbPath = arg("db", path.join(akar, "data", "hunter.db"));
try {
  const Database = require(path.join(akar, "node_modules", "better-sqlite3"));
  const db = new Database(dbPath);
  db.pragma("busy_timeout = 15000");
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(`kawal_manual_tutup_${ca}`, JSON.stringify({ pada: Date.now(), iso: stempel, alasan }));
  const cek = db.prepare("SELECT value FROM kv WHERE key = ?").get(`kawal_manual_tutup_${ca}`);
  console.log(`kv kawal_manual_tutup_${ca}: ${cek ? "TERPASANG" : "GAGAL"}`);
  db.close();
} catch (err) {
  console.error(`kv GAGAL (${String(err)}) — config sudah ditandai, tetapi daftarPosisi() belum tentu menyaring. Periksa manual.`);
  process.exitCode = 2;
}
