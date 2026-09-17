// Penjalan manual kolektor `rh-swap` (riset ST, 17 Sep 2026) — supaya kolektor bisa diuji TANPA deploy dan
// tanpa menyentuh `index.ts`. Direktur yang memutuskan kapan job ini didaftarkan ke scheduler produksi.
//
//   npx tsx src2/alat/jalankan-rh-swap.ts --tick 5 --jeda 2000
//
// CATATAN JARINGAN: RPC Robinhood hanya bisa dihubungi dari egress AS. Dari laptop (Indonesia) panggilan
// akan timeout — itu bukan bug kolektor. Jalankan di VPS produksi (162.243.55.229) untuk uji sungguhan.
import { getDb } from "../db/database.js";
import { jalankanRhSwap } from "../collectors/rhSwap.js";

const argN = (k: string, d: number): number => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const TICK = argN("tick", 3);
const JEDA = argN("jeda", 2000);
const tidur = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

for (let i = 0; i < TICK; i++) {
  await jalankanRhSwap();
  if (i < TICK - 1) await tidur(JEDA);
}

const db = getDb();
const t = db.prepare("SELECT * FROM rh_swap_tick ORDER BY pada DESC LIMIT ?").all(TICK) as Array<Record<string, unknown>>;
console.log("\n── tick terakhir ──");
for (const r of t.reverse()) console.log(`blok ${r.blok_awal}-${r.blok_akhir} tertinggal ${r.tertinggal} | ${r.n_log} log → ${r.n_swap} swap, ${r.n_wallet} berwallet | ${r.n_req} req / ${r.ms} ms${r.gagal ? ` | GAGAL ${String(r.gagal).slice(0, 80)}` : ""}`);

const s = db.prepare("SELECT count(*) n, count(DISTINCT wallet) w, count(DISTINCT token) tk, sum(arah = 1) beli, sum(usd IS NOT NULL) berUsd FROM rh_swap").get() as Record<string, number>;
console.log(`\nrh_swap total: ${s.n} baris, ${s.w} wallet unik, ${s.tk} token unik, ${s.beli} beli, ${s.berUsd} ber-USD`);
const contoh = db.prepare("SELECT pada, token, arah, wallet, usd FROM rh_swap WHERE wallet IS NOT NULL ORDER BY pada DESC LIMIT 5").all() as Array<Record<string, unknown>>;
for (const c of contoh) console.log(`  ${new Date(Number(c.pada)).toISOString().slice(11, 19)} ${c.arah === 1 ? "BELI " : "JUAL "} ${String(c.token).slice(0, 10)}… oleh ${String(c.wallet).slice(0, 10)}… ${c.usd === null ? "" : `$${Number(c.usd).toFixed(2)}`}`);
