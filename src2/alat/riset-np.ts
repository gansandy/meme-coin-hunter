// CLI RISET NEW PAIR (24 Sep 2026) — dipakai sesi Claude tiap 30 mnt lewat ssh; hanya membaca/menulis DB (tanpa klien bot kedua).
// Jalankan dengan log senyap supaya stdout = JSON murni:
//   LOG_LEVEL=error nice -n 19 node_modules/.bin/tsx src2/alat/riset-np.ts daftar [n]   → radar, kandidat antre ≤ 3 j, PANTAU, LIMIT menunggu, posisi np_riset
//   LOG_LEVEL=error nice -n 19 node_modules/.bin/tsx src2/alat/riset-np.ts putusan <file> → terapkan putusan JSON [{ca, putusan, skor, thesis, invalidasi, sumber, limitMc, berlakuJam}]
//   LOG_LEVEL=error nice -n 19 node_modules/.bin/tsx src2/alat/riset-np.ts ringkas      → ringkasan radar & tiga arm paper
import fs from "node:fs";
import { daftarKandidatNp, terapkanPutusanNp, ringkasRisetNp } from "../belajar/risetNp.js";

const [perintah, arg] = process.argv.slice(2);
if (perintah === "daftar") {
  console.log(JSON.stringify(daftarKandidatNp(Number(arg ?? 8))));
} else if (perintah === "putusan" && arg) {
  console.log(JSON.stringify(terapkanPutusanNp(JSON.parse(fs.readFileSync(arg, "utf8")))));
} else if (perintah === "ringkas") {
  console.log(ringkasRisetNp().replace(/<\/?b>/g, ""));
} else {
  console.log("pakai: daftar [n] | putusan <file.json> | ringkas");
  process.exit(1);
}
