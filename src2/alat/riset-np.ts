// CLI RISET NEW PAIR (24 Sep 2026) — dipakai sesi Claude tiap 30 mnt lewat ssh; hanya membaca/menulis DB (tanpa klien bot kedua).
// Jalankan dengan log senyap supaya stdout = JSON murni:
//   LOG_LEVEL=error nice -n 19 node_modules/.bin/tsx src2/alat/riset-np.ts daftar [n]   → radar, kandidat antre ≤ 3 j, PANTAU, LIMIT menunggu, posisi np_riset
//   LOG_LEVEL=error nice -n 19 node_modules/.bin/tsx src2/alat/riset-np.ts putusan <file> → terapkan putusan JSON [{ca, putusan, skor, thesis, invalidasi, sumber, limitMc, berlakuJam}]
//   LOG_LEVEL=error nice -n 19 node_modules/.bin/tsx src2/alat/riset-np.ts ringkas      → ringkasan radar & tiga arm paper
//   LOG_LEVEL=error nice -n 19 node_modules/.bin/tsx src2/alat/riset-np.ts tambah <ca> [x|manual] → token temuan X masuk antrean riset (v3)
import fs from "node:fs";
import { daftarKandidatNp, terapkanPutusanNp, ringkasRisetNp, tambahTokenNp } from "../belajar/risetNp.js";
import { fetchTokenInfo, buildUrl, kunciOpenApi } from "../collectors/gmgnOpen.js";
import { getJson } from "../util/http.js";

const [perintah, arg] = process.argv.slice(2);
if (perintah === "daftar") {
  console.log(JSON.stringify(daftarKandidatNp(Number(arg ?? 8))));
} else if (perintah === "putusan" && arg) {
  console.log(JSON.stringify(terapkanPutusanNp(JSON.parse(fs.readFileSync(arg, "utf8")))));
} else if (perintah === "tambah" && arg) {
  const deps = {
    info: async (ca: string) => (await fetchTokenInfo("solana", ca, 0))?.raw ?? null,
    keamanan: async (ca: string) => {
      const k = kunciOpenApi();
      if (!k) return null;
      const j = await getJson<{ code?: number; data?: Record<string, unknown> }>(buildUrl("/v1/token/security", { chain: "sol", address: ca }), { retries: 0, timeoutMs: 15_000, headers: { "X-APIKEY": k } });
      return j.code === 0 ? j.data ?? null : null;
    },
  };
  const sumber = process.argv[4] === "manual" ? "manual" : "x";
  console.log(JSON.stringify(await tambahTokenNp(arg, sumber, deps)));
  process.exit(0);
} else if (perintah === "ringkas") {
  console.log(ringkasRisetNp().replace(/<\/?b>/g, ""));
} else {
  console.log("pakai: daftar [n] | putusan <file.json> | ringkas | tambah <ca> [x|manual]");
  process.exit(1);
}
