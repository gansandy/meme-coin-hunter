// Uji pembanding FW vs alert copyfomo dari chain (lambat). Jalankan di server:
//   cd /opt/memehunter && npx tsx src2/alat/banding-fw.ts 24
// Hanya membaca DB & RPC; tidak mengubah apa pun.
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { backfillBandingFw, laporanBandingFw } from "../belajar/bandingFw.js";

loadConfig();
getDb();
const jam = Number(process.argv[2] ?? 24);
const mode = process.argv[3] ?? "chain"; // "chain" = cek mundur dari blok (lambat); "db" = laporan dari DB (sama dengan /fw_banding)
if (mode === "db") {
  console.log(laporanBandingFw(jam));
  process.exit(0);
}
backfillBandingFw(jam)
  .then((t) => { console.log(t); process.exit(0); })
  .catch((err) => { console.error(String(err)); process.exit(1); });
