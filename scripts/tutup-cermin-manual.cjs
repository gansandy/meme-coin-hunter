#!/usr/bin/env node
// TUTUP posisi paper "cermin" varian MANUAL saat pemilik keluar dari posisi nyatanya.
//
// SQL langsung (better-sqlite3), BUKAN lewat mesin bot. Alasannya: proses bot produksi sedang jalan dan
// `finishPosition()` menyentuh state global (progresi modal, vault, rekening paper) yang hidup di MEMORI proses
// itu — memanggilnya dari proses kedua akan membuat dua salinan state berbeda. Yang ditulis di sini hanya
// baris `trades`, `positions`, dan `orders` milik posisi ini.
//
//   node scripts/tutup-cermin-manual.cjs --pos=4740 --harga=0.0180043 --alasan=EXIT_PEMILIK \
//        [--feePct=1] [--slipPct=] [--catatan="…"] [--root=/opt/memehunter] [--kering]
//
// --kering = hitung & cetak saja, tidak menulis. Harga = harga JUAL yang dipakai (tandai perkiraannya di catatan).
const fs = require("node:fs");
const path = require("node:path");

const arg = (nama, bawaan = null) => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${nama}=`));
  return p ? p.slice(nama.length + 3) : bawaan;
};
const ada = (nama) => process.argv.slice(2).includes(`--${nama}`);

const akar = arg("root", process.cwd());
const posId = Number(arg("pos", "0"));
const harga = Number(arg("harga", "0"));
const alasan = arg("alasan", "EXIT_PEMILIK");
const catatan = arg("catatan", "");
if (!posId || !(harga > 0)) { console.error("--pos dan --harga wajib"); process.exit(1); }

const cfg = JSON.parse(fs.readFileSync(path.join(akar, "config", "config.json"), "utf8"));
const paper = cfg.paper ?? {};
const Database = require(path.join(akar, "node_modules", "better-sqlite3"));
const db = new Database(arg("db", path.join(akar, "data", "hunter.db")));
db.pragma("busy_timeout = 15000");

const pos = db.prepare(
  `SELECT p.*, t.symbol, t.chain, t.address FROM positions p JOIN tokens t ON t.id = p.token_id WHERE p.id = ?`,
).get(posId);
if (!pos) { console.error(`posisi #${posId} tidak ada`); process.exit(1); }
if (pos.status !== "OPEN") { console.log(`posisi #${posId} sudah ${pos.status} (${pos.close_reason ?? "-"}) — tidak diubah`); process.exit(0); }

const qty = Number(pos.tokens_qty) || 0;
if (qty <= 0) { console.error(`posisi #${posId} qty 0 — periksa manual`); process.exit(1); }

// Biaya: fee persen satu leg (fee pool; ARGUS pool utama 1 %) + biaya tetap per tx chain; slippage dasar paper.
const feePct = Number(arg("feePct", "1"));
const slipPct = arg("slipPct") !== null ? Number(arg("slipPct")) : Number(paper.slippageDasarPct ?? 0.5);
const tetap = Number((paper.biayaTetapPerTxUsd ?? {})[String(pos.chain).toLowerCase()] ?? 0);
const hargaFill = harga * (1 - slipPct / 100);
const kotor = qty * hargaFill;
const fee = (kotor * feePct) / 100 + tetap;
const bersih = Math.max(0, kotor - fee);
const basis = (pos.avg_entry_price ?? 0) * qty;
const pnl = bersih - basis;
const pnlPct = basis > 0 ? (pnl / basis) * 100 : 0;

console.log(`#${posId} $${pos.symbol ?? "?"} (${pos.chain}) qty ${qty} @ masuk ${pos.avg_entry_price}`);
console.log(`jual ${harga} → fill ${hargaFill.toPrecision(6)} (slip ${slipPct}%), kotor $${kotor.toFixed(2)}, fee $${fee.toFixed(2)} (${feePct}% + tetap $${tetap})`);
console.log(`bersih $${bersih.toFixed(2)} − basis $${basis.toFixed(2)} = PnL ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)} (${pnlPct.toFixed(1)} %)`);
if (ada("kering")) { console.log("KERING — tidak ada tulisan"); process.exit(0); }

const kini = Date.now();
const alasanPenuh = `${alasan}${catatan ? ` — ${catatan}` : ""}`.slice(0, 300);
db.transaction(() => {
  db.prepare(
    `INSERT INTO trades (position_id, order_id, ts, side, price, qty, usd, fee_usd, slippage_pct, reason)
     VALUES (?, NULL, ?, 'SELL', ?, ?, ?, ?, ?, ?)`,
  ).run(posId, kini, hargaFill, qty, bersih, fee, slipPct, alasanPenuh);
  db.prepare(
    `UPDATE positions SET tokens_qty = 0, realized_pnl_usd = realized_pnl_usd + ?, status = 'CLOSED',
       closed_at = ?, close_reason = ? WHERE id = ?`,
  ).run(pnl, kini, alasanPenuh, posId);
  db.prepare("UPDATE orders SET status = 'CANCELLED' WHERE position_id = ? AND status = 'PENDING'").run(posId);
})();

const sesudah = db.prepare("SELECT status, closed_at, realized_pnl_usd, tokens_qty, close_reason FROM positions WHERE id = ?").get(posId);
console.log(`DITUTUP: ${JSON.stringify(sesudah)}`);
db.close();
