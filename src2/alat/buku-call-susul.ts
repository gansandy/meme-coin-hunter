// BACKFILL BUKU CALL — proses SEMUA riwayat dm_pantau + kol_alert (sudah tersimpan sejak ±5 Sep) ke buku_call.
//   npx tsx src2/alat/buku-call-susul.ts [--dari-awal]
//
// Idempoten: bukuCallTick() memakai kursor id di kv (buku_call_kursor_dm/_kol) dan INSERT ... ON CONFLICT DO
// NOTHING (UNIQUE(sumber, msg_id, ca)) — menjalankan alat ini berkali-kali aman. `--dari-awal` mereset kursor
// ke 0 dulu (dipakai kalau pengurai diperbaiki dan riwayat perlu diurai ulang).
import { loadConfig } from "../config.js";
import { getDb, kvSet } from "../db/database.js";
import { bukuCallTick } from "../belajar/bukuCall.js";
import { logger } from "../util/logger.js";

async function main(): Promise<void> {
  loadConfig();
  getDb();
  if (process.argv.includes("--dari-awal")) {
    kvSet("buku_call_kursor_dm", "0");
    kvSet("buku_call_kursor_kol", "0");
    console.log("Kursor direset ke 0 — mengurai ulang seluruh riwayat.");
  }
  let totalDm = 0, totalKol = 0, totalDt = 0, totalDisimpan = 0, putaran = 0;
  for (;;) {
    const r = await bukuCallTick();
    totalDm += r.dmDiproses;
    totalKol += r.kolDiproses;
    totalDt += r.dtDiproses;
    totalDisimpan += r.disimpan;
    putaran++;
    if (r.dmDiproses === 0 && r.kolDiproses === 0 && r.dtDiproses === 0) break;
    if (putaran % 10 === 0) console.log(`… putaran ${putaran}: ${totalDm} dm_pantau, ${totalKol} kol_alert, ${totalDt} dt_tape, ${totalDisimpan} tersimpan sejauh ini`);
  }
  console.log(`Selesai — ${putaran} putaran. dm_pantau diproses: ${totalDm}, kol_alert diproses: ${totalKol}, dt_tape diproses: ${totalDt}, baris buku_call tersimpan: ${totalDisimpan}.`);

  const db = getDb();
  const perSumber = db.prepare(`SELECT sumber, COUNT(*) n, COUNT(DISTINCT caller) callers FROM buku_call GROUP BY sumber ORDER BY n DESC`).all() as Array<{ sumber: string; n: number; callers: number }>;
  console.log("\nRingkasan per sumber:");
  for (const s of perSumber) console.log(`  ${s.sumber}: ${s.n} baris, ${s.callers} caller unik`);

  const caUnik = (db.prepare(`SELECT COUNT(DISTINCT ca) n FROM buku_call`).get() as { n: number }).n;
  console.log(`\nCA unik (untuk perkiraan panggilan GMGN backfill): ${caUnik}`);
}

main().catch((err) => { logger.error({ err: String(err) }, "buku-call-susul gagal"); process.exit(1); });
