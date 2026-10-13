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
} else if (perintah === "mirip") {
  // SUMBER 3 (14 Okt, boss: "cara menemukan rikz_ … cari lagi yang seperti itu"): wallet ber-handle di tape degentape/Fomo yang membeli
  // AWAL/PRA_PUMP di ≥ 2 runner, kelas bukan BAHAYA, median pegang ≤ 60 mnt (scalper), belum di dompet_pilihan & belum dinilai ≤ 7 hari.
  const pil = new Set(((JSON.parse(((db.prepare("SELECT value FROM kv WHERE key = 'dompet_pilihan'").get() as { value?: string } | undefined)?.value) ?? "[]")) as Array<{ wallet?: string }>).map((x) => x.wallet));
  const sudah = new Set((db.prepare("SELECT wallet FROM ct_kandidat WHERE dinilai_pada > ?").all(Date.now() - 7 * 86_400_000) as Array<{ wallet: string }>).map((r) => r.wallet));
  const pp = db.prepare(`SELECT wallet, count(DISTINCT ca) n FROM pump_pembeli WHERE chain = 'solana' AND peran IN ('AWAL','PRA_PUMP') AND COALESCE(bahaya,0) = 0
    AND buy_usd > 0 GROUP BY wallet HAVING n >= 2 ORDER BY n DESC`).all() as Array<{ wallet: string; n: number }>;
  const tape = db.prepare("SELECT handle FROM dt_tape WHERE chain = 'solana' AND wallet_chain = ? AND handle IS NOT NULL AND handle <> '' LIMIT 1");
  const sk = db.prepare("SELECT kelas, hold_median_menit h FROM dompet_skor WHERE chain = 'solana' AND wallet = ?");
  const out: Array<{ wallet: string; handle: string; sumber: string; izinkanPopuler: true }> = [];
  for (const r of pp) {
    if (out.length >= Number(arg ?? 5)) break;
    if (pil.has(r.wallet) || sudah.has(r.wallet)) continue;
    const t = tape.get(r.wallet) as { handle: string } | undefined; if (!t) continue;
    const s = sk.get(r.wallet) as { kelas: string | null; h: number | null } | undefined;
    if (!s || s.kelas === "BAHAYA" || s.h === null || s.h > 60) continue;
    out.push({ wallet: r.wallet, handle: t.handle, sumber: `tape+${r.n} runner awal (mirip rikz_)`, izinkanPopuler: true });
  }
  console.log(JSON.stringify(out));
} else if (perintah === "daftar") {
  console.log(JSON.stringify(db.prepare("SELECT wallet, handle, skor, pengaturan, dinilai_pada FROM ct_kandidat WHERE lolos = 1 ORDER BY skor DESC LIMIT 30").all(), null, 1));
} else {
  console.error("pakai: ct-kandidat.ts calon [n] | runner [n] | masuk <file.json> | daftar");
  process.exit(1);
}
process.exit(0);
