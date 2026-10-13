// CLI KANDIDAT COPY TRADE (14 Okt 2026) — jembatan pipeline browser laptop (scripts/ct-pencari/pipeline.js) ↔ bot.
//   npx tsx src2/alat/ct-kandidat.ts calon [n]          → JSON [{wallet, sumber, handle}] untuk dinilai hari ini
//   npx tsx src2/alat/ct-kandidat.ts masuk <file.json>  → terima array hasil (belajar/ctKandidat.ts HasilCt); job ct-kandidat kirim kartu
//   npx tsx src2/alat/ct-kandidat.ts runner [n]         → JSON [ca] token runner Solana 10 hari (sumber calon 2, ctCariRunner)
//   npx tsx src2/alat/ct-kandidat.ts daftar             → kandidat lolos terakhir
// Tidak ada jaringan, tidak ada uang.
import fs from "node:fs";
import { getDb } from "../db/database.js";
import { calonCt, tulisHasilCt, type HasilCt } from "../belajar/ctKandidat.js";

const [perintah, arg] = process.argv.slice(2);
const db = getDb();
if (perintah === "calon") {
  console.log(JSON.stringify(calonCt(db, Number(arg ?? 8))));
} else if (perintah === "masuk") {
  if (!arg || !fs.existsSync(arg)) { console.error("pakai: ct-kandidat.ts masuk <file.json>"); process.exit(1); }
  let data: unknown;
  try { data = JSON.parse(fs.readFileSync(arg, "utf8")); } catch (err) { console.error(`JSON tidak terbaca: ${String(err).slice(0, 120)}`); process.exit(1); }
  if (!Array.isArray(data)) { console.error("isi harus array hasil"); process.exit(1); }
  console.log(JSON.stringify(tulisHasilCt(db, data as HasilCt[])));
} else if (perintah === "runner") {
  // CA token runner Solana 10 hari terakhir (dari buku pra-pump: token yang betul-betul pump) — bahan ctCariRunner di pipeline browser
  const rows = db.prepare(`SELECT ca, max(t_masuk) t FROM pump_pembeli WHERE chain = 'solana' AND t_masuk > ? GROUP BY ca ORDER BY t DESC LIMIT ?`)
    .all(Date.now() - 10 * 86_400_000, Number(arg ?? 40)) as Array<{ ca: string }>;
  console.log(JSON.stringify(rows.map((r) => r.ca)));
} else if (perintah === "daftar") {
  console.log(JSON.stringify(db.prepare("SELECT wallet, handle, skor, pengaturan, dinilai_pada FROM ct_kandidat WHERE lolos = 1 ORDER BY skor DESC LIMIT 30").all(), null, 1));
} else {
  console.error("pakai: ct-kandidat.ts calon [n] | runner [n] | masuk <file.json> | daftar");
  process.exit(1);
}
process.exit(0);
