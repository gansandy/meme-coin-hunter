// REKONSILIASI `ca_kunci` PIPA (koreksi P1-1, 19 Sep 2026) — memulihkan huruf besar/kecil alamat Solana yang oleh
// PIPA-1 disimpan huruf kecil. Logika: `src2/pipa/rekonsiliasiCa.ts`.
//   DRY-RUN (default, tidak menulis apa pun selain migrasi yang memang tertunda):
//     nice -n 19 npx tsx src2/alat/pipa-rekonsiliasi-ca.ts
//   TERAPKAN:
//     nice -n 19 npx tsx src2/alat/pipa-rekonsiliasi-ca.ts --terapkan
// URUTAN DEPLOY: hentikan bot → jalankan DRY-RUN → periksa `ambigu`/`tak_ditemukan` → --terapkan → nyalakan bot.
// (`getDb()` menerapkan migrasi 100 yang menambah kolom `ca_kunci_status`; tanpa kolom itu skrip tidak bisa jalan.)
// Bila bot telanjur hidup dengan kode baru sebelum skrip ini: aman — baris bentrok ditandai `ambigu`, tidak ditimpa;
// akibatnya hanya dedup 6 jam Solana yang sempat "lupa" (kartu/antre ganda sekali).
import { getDb } from "../db/database.js";
import { rekonsiliasiCa } from "../pipa/rekonsiliasiCa.js";

const terapkan = process.argv.includes("--terapkan");
const h = await rekonsiliasiCa(getDb(), { terapkan });
console.log(JSON.stringify({ terapkan: h.terapkan, nDiperiksa: h.nDiperiksa, nTokensDipindai: h.nTokensDipindai, perStatus: h.perStatus }, null, 1));
const perlu = h.baris.filter((b) => b.status === "ambigu" || b.status === "tak_ditemukan");
if (perlu.length) { console.log(`\nPERLU DILIHAT (${perlu.length}) — baris ini TIDAK diubah:`); for (const b of perlu.slice(0, 60)) console.log(`  ${b.tabel}#${b.id} ${b.chain} ${b.kunciLama} → ${b.status}: ${b.catatan}`); }
const pulih = h.baris.filter((b) => b.kunciBaru !== null);
console.log(`\n${terapkan ? "DIPULIHKAN" : "AKAN dipulihkan (dry-run)"}: ${pulih.length}`);
for (const b of pulih.slice(0, 20)) console.log(`  ${b.tabel}#${b.id} ${b.kunciLama} → ${b.kunciBaru} (${b.status})`);
if (!terapkan) console.log("\nDRY-RUN — tidak ada baris yang diubah. Tambahkan --terapkan untuk menulis.");
process.exit(0);
