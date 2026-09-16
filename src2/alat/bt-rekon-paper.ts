// DIAGNOSA SELISIH PAPER vs RISET (17 Sep 2026) — docs/riset/hasil-h.md butir 8.
// Tabel `positions` mencatat +$3.558 pada jendela yang sama ketika riset (lib-bt, fee nyata) bilang ikut alert RUGI.
// Skrip ini menilai ulang SETIAP posisi paper tertutup dengan aturan lib-bt lewat src2/belajar/rekonPaper.ts dan
// memisahkan selisihnya menjadi lapisan sebab (masing-masing hanya mengubah SATU hal):
//
//   P0 paper (DB) → A (fill jujur, entri paper, fee paper) → B (fill jujur, entri paper, fee lib) → H (semua lib)
//     (b)+(c) fill TP / SL & trailing = P0 − A   (dipecah per alasan tutup paper)
//     (d) fee & biaya tetap                       = A − B
//     (a) harga masuk                             = B − H
//   (e) posisi "DIBATALKAN (data)" dan (f) posisi tanpa jalur snapshot dilaporkan terpisah.
//
// HANYA BACA. Jalankan:
//   BT_DB="<...>/bt-data.db" npx tsx src2/alat/bt-rekon-paper.ts
import Database from "better-sqlite3";
import path from "node:path";
import { getConfig } from "../config.js";
import { biayaTetapPerTxUsd } from "../dagang/biaya.js";
import { pnlKonservatifPosisi } from "../belajar/rekonPaper.js";
import { FEE_DEFAULT, type Fee } from "./lib-bt.js";

const dbPath = process.env.BT_DB ?? path.join(process.cwd(), "data", "hunter.db");
const db = new Database(dbPath, { readonly: true, fileMustExist: true });

const p = getConfig().paper;
const feePaper = (chain: string): Fee => ({
  pct: (p.feeDexPct + p.feeGmgnPct) / 100,
  tetap: biayaTetapPerTxUsd(chain),
  slip: p.slippageDasarPct / 100,
});

interface Baris { id: number; chain: string; varian: string; pnl: number; inv: number; alasanTutup: string }
const rows = db.prepare(
  `SELECT p.id, t.chain, k.value varian, p.realized_pnl_usd pnl, p.invested_usd inv, COALESCE(p.close_reason, '-') alasanTutup
     FROM positions p JOIN tokens t ON t.id = p.token_id JOIN kv k ON k.key = 'varian_posisi_' || p.id
    WHERE p.status != 'OPEN' AND p.invested_usd > 0 ORDER BY p.id`,
).all() as Baris[];

const tanpaToken = db.prepare(
  `SELECT COUNT(*) n, COALESCE(SUM(p.realized_pnl_usd), 0) pnl FROM positions p
    WHERE p.status != 'OPEN' AND p.invested_usd > 0 AND NOT EXISTS (SELECT 1 FROM tokens t WHERE t.id = p.token_id)`,
).get() as { n: number; pnl: number };

interface Akum {
  n: number; paper: number; A: number; B: number; H: number; inv: number;
  menangPaper: number; menangKons: number;
  nDibatalkan: number; paperDibatalkan: number; nTanpaJalur: number; paperTanpaJalur: number;
  fillTp: number; fillSl: number; fillLain: number;
}
const kosong = (): Akum => ({ n: 0, paper: 0, A: 0, B: 0, H: 0, inv: 0, menangPaper: 0, menangKons: 0, nDibatalkan: 0, paperDibatalkan: 0, nTanpaJalur: 0, paperTanpaJalur: 0, fillTp: 0, fillSl: 0, fillLain: 0 });
const perVarian = new Map<string, Akum>();
const total = kosong();
const rasioEntri: number[] = []; // harga masuk snapshot ÷ harga masuk paper (>1 = paper beli lebih murah)

const golongan = (alasan: string): "tp" | "sl" | "lain" =>
  /take-profit|^TP/i.test(alasan) ? "tp" : /stop-loss|trailing|^SL|rug/i.test(alasan) ? "sl" : "lain";

for (const r of rows) {
  const lib = pnlKonservatifPosisi(r.id, { db, tanpaCache: true });
  const pap = pnlKonservatifPosisi(r.id, { db, tanpaCache: true, fee: feePaper(r.chain) });
  if (lib.ok && lib.hargaPaper && lib.hargaSnap) rasioEntri.push(lib.hargaSnap / lib.hargaPaper);
  for (const a of [total, (() => { const k = r.varian; let v = perVarian.get(k); if (!v) { v = kosong(); perVarian.set(k, v); } return v; })()]) {
    a.n++; a.paper += r.pnl; a.inv += r.inv;
    a.A += pap.konsEntriPaper; a.B += lib.konsEntriPaper; a.H += lib.kons;
    if (r.pnl > 0) a.menangPaper++;
    if (lib.kons > 0) a.menangKons++;
    if (!lib.ok) {
      if (lib.alasan === "dibatalkan (data)") { a.nDibatalkan++; a.paperDibatalkan += r.pnl; }
      else { a.nTanpaJalur++; a.paperTanpaJalur += r.pnl; }
    } else {
      const d = r.pnl - pap.konsEntriPaper;
      if (golongan(r.alasanTutup) === "tp") a.fillTp += d; else if (golongan(r.alasanTutup) === "sl") a.fillSl += d; else a.fillLain += d;
    }
  }
}

const u = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(0);
const baris = (nama: string, a: Akum): string =>
  [nama.padEnd(10), String(a.n).padStart(5), u(a.paper).padStart(8), u(a.H).padStart(8), u(a.paper - a.H).padStart(8),
    u(a.fillTp).padStart(8), u(a.fillSl).padStart(8), u(a.fillLain).padStart(7), u(a.A - a.B).padStart(7), u(a.B - a.H).padStart(8),
    `${a.nDibatalkan}/${u(a.paperDibatalkan)}`.padStart(10), `${a.nTanpaJalur}/${u(a.paperTanpaJalur)}`.padStart(11),
    `${((a.menangPaper / Math.max(1, a.n)) * 100).toFixed(0)}→${((a.menangKons / Math.max(1, a.n)) * 100).toFixed(0)}%`.padStart(9)].join(" ");

console.log(`DB ${dbPath}`);
console.log(`Posisi tertutup ber-varian & ber-token: ${rows.length}. Posisi tanpa baris tokens di ekspor: ${tanpaToken.n} (paper ${u(tanpaToken.pnl)}) — tidak bisa dinilai ulang di sini.`);
console.log(`FEE lib: ${Object.entries(FEE_DEFAULT).map(([c, f]) => `${c} ${(f.pct * 100).toFixed(2)}%+$${f.tetap}/tx slip ${(f.slip * 100).toFixed(1)}%`).join(" | ")}`);
console.log(`FEE paper: ${(p.feeDexPct + p.feeGmgnPct).toFixed(2)}% + tetap per chain, slip dasar ${p.slippageDasarPct}% (+price impact)\n`);
console.log(["varian".padEnd(10), "n".padStart(5), "paper".padStart(8), "kons".padStart(8), "selisih".padStart(8),
  "b:fillTP".padStart(8), "c:fillSL".padStart(8), "lain".padStart(7), "d:fee".padStart(7), "a:entri".padStart(8),
  "e:batal".padStart(10), "f:tanpaJl".padStart(11), "menang".padStart(9)].join(" "));
for (const [nama, a] of [...perVarian.entries()].sort((x, y) => y[1].paper - x[1].paper)) console.log(baris(nama, a));
console.log("-".repeat(120));
console.log(baris("TOTAL", total));

const kuantil = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(q * (s.length - 1))] ?? 0; };
console.log(`\nHarga masuk snapshot ÷ harga masuk paper (n ${rasioEntri.length}): median ${kuantil(rasioEntri, 0.5).toFixed(3)}, p75 ${kuantil(rasioEntri, 0.75).toFixed(3)}, p90 ${kuantil(rasioEntri, 0.9).toFixed(3)}` +
  ` — posisi yang entri jujurnya ≥ 5 % lebih mahal: ${((rasioEntri.filter((v) => v > 1.05).length / Math.max(1, rasioEntri.length)) * 100).toFixed(0)} %, ≥ 20 %: ${((rasioEntri.filter((v) => v > 1.2).length / Math.max(1, rasioEntri.length)) * 100).toFixed(0)} %`);

const jsonOut = process.argv.includes("--json") ? process.argv[process.argv.indexOf("--json") + 1] : null;
if (jsonOut) {
  const fs = await import("node:fs");
  fs.writeFileSync(jsonOut, JSON.stringify({ total, perVarian: Object.fromEntries(perVarian), tanpaToken }, null, 1));
  console.log(`\n→ ${jsonOut}`);
}
