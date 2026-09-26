// CLI POSTING KOL DARI AGEN X (27 Sep 2026) — pengganti RSS Nitter yang mati (belajar/kolCallMasuk.ts).
//
//   npx tsx src2/alat/kol-call-masuk.ts handle            → JSON [{handle, tweetIdTerakhir, waktuTerakhir}] dari kolCall.handle
//   npx tsx src2/alat/kol-call-masuk.ts masuk <file.json> → terima array [{handle, tweetId, waktu (ISO/ms), teks, url}]; job kol-call
//                                                          (≤ intervalMenit) mengekstrak call, resolusi token, menyimpan kol_call dan
//                                                          mengirim kartu 📣 CALL ke topik kolCall.topik (baku "riset").
// Hanya posting yang MENYEBUT token ($TICKER atau CA) yang berguna; posting lain boleh ikut (diabaikan ekstraktor).
// Tidak ada jaringan di sini; tidak ada posisi/uang.
import fs from "node:fs";
import { getDb } from "../db/database.js";
import { getConfig } from "../config.js";
import { terakhirPerHandle, tulisPostingAgen } from "../belajar/kolCallMasuk.js";

const [perintah, arg] = process.argv.slice(2);
const db = getDb();
if (perintah === "handle") {
  const handles = getConfig().kolCall.handle.map((h) => h.trim().replace(/^@/, "").toLowerCase());
  console.log(JSON.stringify(terakhirPerHandle(db, handles), null, 2));
} else if (perintah === "masuk") {
  if (!arg || !fs.existsSync(arg)) { console.error("pakai: kol-call-masuk.ts masuk <file.json>"); process.exit(1); }
  let data: unknown;
  try { data = JSON.parse(fs.readFileSync(arg, "utf8")); } catch (err) { console.error(`JSON tidak terbaca: ${String(err).slice(0, 120)}`); process.exit(1); }
  if (!Array.isArray(data)) { console.error("isi harus array posting"); process.exit(1); }
  const h = tulisPostingAgen(db, data as never);
  console.log(JSON.stringify({ diterima: h.diterima, ditolak: h.ditolak }));
} else {
  console.error("pakai: kol-call-masuk.ts handle | masuk <file.json>");
  process.exit(1);
}
process.exit(0);
