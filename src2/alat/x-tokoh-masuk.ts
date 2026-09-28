// CLI CUITAN TOKOH DARI PEMBACA X (28 Sep 2026, P4) — dipanggil lewat src2/alat/pembaca-masuk.sh (kunci SSH perintah-paksa).
//   npx tsx src2/alat/x-tokoh-masuk.ts masuk <file.json>  → array [{handle, tweetId, waktu (ms/ISO/klasik X), teks, url}] → x_tokoh
//   npx tsx src2/alat/x-tokoh-masuk.ts daftar [n]         → n cuitan tokoh terbaru
// Tidak ada jaringan; tidak ada posisi/uang.
import fs from "node:fs";
import { cuitanTokohTerbaru, simpanCuitanTokoh } from "../belajar/xTokoh.js";

const [perintah, arg] = process.argv.slice(2);
if (perintah === "masuk") {
  if (!arg || !fs.existsSync(arg)) { console.error("pakai: x-tokoh-masuk.ts masuk <file.json>"); process.exit(1); }
  let data: unknown;
  try { data = JSON.parse(fs.readFileSync(arg, "utf8")); } catch (err) { console.error(`JSON tidak terbaca: ${String(err).slice(0, 120)}`); process.exit(1); }
  if (!Array.isArray(data)) { console.error("isi harus array cuitan"); process.exit(1); }
  console.log(JSON.stringify(simpanCuitanTokoh(data)));
} else if (perintah === "daftar") {
  console.log(JSON.stringify(cuitanTokohTerbaru(Number(arg ?? 20)), null, 2));
} else {
  console.error("pakai: x-tokoh-masuk.ts masuk <file.json> | daftar [n]");
  process.exit(1);
}
process.exit(0);
