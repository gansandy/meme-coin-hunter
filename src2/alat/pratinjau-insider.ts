// PRATINJAU LAPORAN INSIDER DI ATAS DB PRODUKSI — HANYA BACA (28 Sep 2026, P2). Tidak pernah menulis ke data/hunter.db:
// produksi dibuka `readonly` (penulisan apa pun gagal), tabel baru migrasi 157 (dompet_susul, kosong) sebagai TEMP TABLE
// koneksi ini (skema temp dicari lebih dulu). Tanpa migrasi, tanpa Telegram.   nice -n 15 npx tsx src2/alat/pratinjau-insider.ts [data/hunter.db]
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _pakaiDbUntukUji } from "../db/database.js";
import { laporanKandidat, barisKandidat } from "../belajar/bukuPraPump.js";
import { paperBayangan, teksBayangan, teksRingkasHarianSekarang, bayanganTick, _pakaiLilinBayanganUntukUji } from "../belajar/laporanInsider.js";

const berkas = path.resolve(process.argv[2] ?? "data/hunter.db");
const d = new Database(berkas, { readonly: true, fileMustExist: true });
const sql157 = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../db/migrations/157_laporan_insider.sql"), "utf8");
if (!d.prepare("SELECT 1 FROM sqlite_master WHERE name = 'dompet_susul'").get()) {
  d.exec(sql157.split("\n").filter((l) => !/^ALTER TABLE|idx_pump_runner_tape|^CREATE INDEX/.test(l)).join("\n")
    .replace("CREATE TABLE IF NOT EXISTS dompet_susul", "CREATE TEMP TABLE dompet_susul").replace("CREATE TABLE IF NOT EXISTS dompet_bayangan", "CREATE TEMP TABLE dompet_bayangan"));
}
// kv TEMP (kosong) menutupi kv produksi: penanda giliran bayangan ditulis ke memori, bukan ke produksi
d.exec("CREATE TEMP TABLE kv (key TEXT PRIMARY KEY, value TEXT)");
// pratinjau TIDAK memanggil GMGN: hanya sinyal yang tokennya punya token_snapshots yang bisa dinilai
_pakaiLilinBayanganUntukUji(async () => null);
_pakaiDbUntukUji(d);
const now = Date.now();
const t0 = Date.now();
let nb = 0;
for (let i = 0; i < 200; i++) { const x = await bayanganTick(d, now, true); if (!x) break; nb += x; }
console.log(`bayangan dinilai dari snapshot: ${nb} baris`);
console.log(barisKandidat(laporanKandidat(d)));
console.log(teksBayangan(paperBayangan(d, now)));
console.log("\n--- RINGKAS HARIAN (pratinjau, tidak dikirim) ---");
console.log(teksRingkasHarianSekarang(now, d).replace(/<[^>]+>/g, ""));
console.log(`\n(${Date.now() - t0} ms)`);
