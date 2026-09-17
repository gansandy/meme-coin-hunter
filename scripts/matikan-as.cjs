// MATIKAN VARIAN PAPER AS (ARC SNIPER) DI CONFIG SERVER — 17 Sep 2026.
//
// Dasar: docs/riset/audit-arc-30.md. "Sel sniper" Riset N ternyata artefak SATU launchpad yang menarik kembali
// likuiditasnya (93 % pool rug, median +259 dtk; 149/168 bytecode token identik; 167/168 LP lewat satu position
// manager 0x6049c9a0…; setoran USDC identik 7000,53). Jalur sniper ditutup: kartu "ARC SNIPER" tidak boleh
// terkirim lagi. Kolektor arc-swap / arc-peluncur TETAP HIDUP (datanya yang berguna, bukan sinyalnya).
//
// Default zod sudah diubah ke false di src2/config.ts; skrip ini mengurus config.json server yang mungkin
// menyimpan nilai lama secara eksplisit. Aman dijalankan berkali-kali.
//
// Pakai:  node scripts/matikan-as.cjs [path config.json]
// Isi config TIDAK PERNAH dicetak (berisi token Telegram & kunci RPC). Yang dicetak hanya nama berkas cadangan
// dan daftar perubahan.
const fs = require("node:fs");
const path = require("node:path");

const berkas = process.argv[2] || path.join(__dirname, "..", "config", "config.json");
if (!fs.existsSync(berkas)) {
  console.error(`config tidak ditemukan: ${berkas}`);
  process.exit(1);
}

const mentah = fs.readFileSync(berkas, "utf8");
let cfg;
try {
  cfg = JSON.parse(mentah);
} catch (e) {
  console.error(`config bukan JSON sah: ${String(e).slice(0, 120)}`);
  process.exit(1);
}

// Cadangan dulu, baru tulis. 600 supaya token di dalamnya tidak terbaca pengguna lain.
const stempel = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
const cadangan = `${berkas}.bak-${stempel}`;
fs.writeFileSync(cadangan, mentah, { mode: 0o600 });
fs.chmodSync(cadangan, 0o600);

const catatan = [];
if (!cfg.as) {
  catatan.push("as: tidak ada di config.json → default zod (false) yang berlaku");
} else if (cfg.as.aktif === false) {
  catatan.push("as.aktif: sudah false");
} else {
  cfg.as.aktif = false;
  catatan.push("as.aktif: true → false");
}
// Kolektor harus tetap hidup — kalau tidak, seluruh tugas ini sia-sia. Hanya dilaporkan, tidak diubah diam-diam.
for (const k of ["arcSwap", "arcPeluncur"]) {
  if (cfg[k] && cfg[k].aktif === false) catatan.push(`PERINGATAN: ${k}.aktif = false di server (kolektor mati)`);
}

fs.writeFileSync(berkas, JSON.stringify(cfg, null, 2), { mode: 0o600 });
fs.chmodSync(berkas, 0o600);

console.log(`cadangan: ${path.basename(cadangan)}`);
for (const c of catatan) console.log(c);
