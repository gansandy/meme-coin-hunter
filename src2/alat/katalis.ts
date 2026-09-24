// CLI KATALIS (24 Sep 2026): lihat klaster ledakan token (simbol/URL status X sama) — HANYA DATA, TANPA eksekusi.
//   LOG_LEVEL=error npx tsx src2/alat/katalis.ts ringkas
//   LOG_LEVEL=error npx tsx src2/alat/katalis.ts daftar [n]
import { getDb } from "../db/database.js";
import { ringkasKatalis } from "../belajar/katalis.js";

const [, , cmd, arg] = process.argv;

function daftar(n: number): void {
  const rows = getDb().prepare(
    `SELECT id, kunci, pertama_pada, terdeteksi_pada, diperbarui_pada, n_token, tokoh, pemimpin_ca, pemimpin_mc, kartu_terkirim, riset_ditambah_pada, hasil_json
     FROM katalis_klaster ORDER BY terdeteksi_pada DESC LIMIT ?`,
  ).all(n);
  console.log(JSON.stringify(rows, null, 2));
}

if (cmd === "ringkas") console.log(ringkasKatalis().replace(/<\/?b>/g, ""));
else if (cmd === "daftar") daftar(Number(arg ?? 20));
else { console.log("pakai: ringkas | daftar [n]"); process.exit(1); }
