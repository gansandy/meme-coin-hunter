// Riset support-zona-1h-bt (hanya baca, LAPTOP): lilin GMGN 1H SEBELUM kartu untuk 198 token kartu conviction Solana.
// Data lama (support-zona-bt/data/lilin.json) hanya punya lilin 1H mulai kartu − 1 j dan TIDAK ADA satu pun lilin 1H yang
// sudah tutup sebelum kartu, jadi zona 1H tidak bisa dihitung tanpa tarikan ini.
// Rentang: dari open lilin 4H pertama di data lama (= lahir token, atau ±55–83 hari sebelum kartu untuk token tua) s/d waktu
// kartu — jendela sejarah yang SAMA dengan zona 4H. Jeda 1,1 dtk per halaman/token (≈ 1 req/dtk; paket gratis ±5 req/dtk).
//   npx tsx docs/riset/skrip/support-zona-1h-bt/tarik-1h-pra.ts   → data/lilin1h-pra.json
// Tidak menulis DB / config; mengimpor fetchKlineOpenRentang dari src2 tanpa mengubahnya (sama seperti tarik-lilin.ts.txt).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchKlineOpenRentang } from "../../../../src2/collectors/gmgnOpen.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const LAMA = path.join(DIR, "..", "support-zona-bt", "data");
const OUT = path.join(DIR, "data", "lilin1h-pra.json");
const JEDA = 1100, J = 3_600_000;
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));

const kartu = JSON.parse(fs.readFileSync(path.join(LAMA, "kartu.json"), "utf8")) as { token: Array<{ ca: string; pada: number; symbol: string | null }> };
const lilin = JSON.parse(fs.readFileSync(path.join(LAMA, "lilin.json"), "utf8")) as Record<string, { h4?: number[][] }>;
const out: Record<string, { dari: number; sampai: number; h1: number[][]; percobaan: number }> =
  fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};

async function main() {
  let i = 0, kosong = 0;
  for (const d of kartu.token) {
    i++;
    if (out[d.ca] && (out[d.ca]!.h1.length > 0 || out[d.ca]!.percobaan >= 2)) continue;
    const h4 = lilin[d.ca]?.h4 ?? [];
    const dari = Math.min(h4.length ? h4[0]![0]! * 1000 : d.pada - J, d.pada - J);
    const sampai = d.pada;
    let cs: number[][] = [];
    let percobaan = out[d.ca]?.percobaan ?? 0;
    for (let c = 0; c < 2 && cs.length === 0; c++) {
      percobaan++;
      const r = await fetchKlineOpenRentang("solana", d.ca, "1h", dari, sampai, 0, JEDA);
      cs = r.map((x) => [x.ts, x.open, x.high, x.low, x.close, x.volume]);
      await tidur(JEDA);
      // umur < 1 jam sebelum kartu → wajar kosong; jangan ulang
      if (cs.length === 0 && sampai - dari <= 2 * J) break;
    }
    if (cs.length === 0) kosong++;
    out[d.ca] = { dari, sampai, h1: cs, percobaan };
    if (i % 20 === 0) { console.log(i, d.symbol, cs.length, new Date().toISOString()); fs.writeFileSync(OUT, JSON.stringify(out)); }
  }
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log("selesai", i, "kosong", kosong);
  process.exit(0);
}
main();
