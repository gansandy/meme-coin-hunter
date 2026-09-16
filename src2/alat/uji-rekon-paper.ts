// Uji rekonsiliasi paper (17 Sep 2026, docs/riset/rekon-paper.md).
//   npx tsx src2/alat/uji-rekon-paper.ts
// TANPA jaringan, TANPA menulis DB produksi: DB in-memory berisi kasus sintetis untuk membuktikan bahwa
// pnlKonservatifPosisi menghukum persis pengisian yang membuat tabel `positions` terlalu manis:
//   1. TP "terisi di level" padahal snapshot sesudahnya jauh lebih rendah;
//   2. SL menembus (terisi di harga terburuk, bukan di level SL);
//   3. fee & biaya tetap (aturan lib-bt) pada harga datar;
//   4. harga masuk paper yang basi (snapshot pertama ≥ +45 dtk jauh lebih mahal);
//   5. posisi tak terverifikasi (tanpa jalur snapshot / DIBATALKAN) → min(paper, 0);
//   6. statPaperKonservatif memakai angka konservatif, bukan realized_pnl_usd.
import Database from "better-sqlite3";
import { FEE_DEFAULT } from "./lib-bt.js";
import { bersihkanCacheRekon, pnlKonservatifPosisi, rencanaDariPosisi, simulasiKonservatif, statPaperKonservatif } from "../belajar/rekonPaper.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }
const dekat = (a: number, b: number, tol = 0.02) => Math.abs(a - b) <= tol;

const DDL = [
  `CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT, symbol TEXT)`,
  `CREATE TABLE token_snapshots (token_id INTEGER, ts INTEGER, price_usd REAL)`,
  `CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE positions (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, opened_at INTEGER, closed_at INTEGER,
     status TEXT, close_reason TEXT, capital_usd REAL, invested_usd REAL, tokens_qty REAL, avg_entry_price REAL,
     realized_pnl_usd REAL, sl_price REAL, sl_pct REAL, tp_json TEXT, trailing_pct REAL, highest_price REAL)`,
];
const T0 = 1_780_000_000_000;
const MENIT = 60_000;

function dbUji(): Database.Database {
  const db = new Database(":memory:");
  for (const d of DDL) db.prepare(d).run();
  return db;
}
/** Token + jalur harga: `harga` = daftar harga per menit mulai T0 (menit 0 = saat posisi dibuka). */
function tokenJalur(db: Database.Database, chain: string, harga: number[]): number {
  const id = Number(db.prepare("INSERT INTO tokens (chain, address, symbol) VALUES (?, ?, 'TES')").run(chain, `a${Math.random()}`).lastInsertRowid);
  const ins = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (?, ?, ?)");
  harga.forEach((p, i) => ins.run(id, T0 + i * MENIT, p));
  return id;
}
function posisi(db: Database.Database, o: {
  tokenId: number; inv: number; entry: number; pnl: number; slPct: number | null; tp: Array<{ naikPct: number; jualPorsi: number }>;
  trail?: number | null; menit: number; varian?: string; alasan?: string;
}): number {
  const id = Number(db.prepare(
    `INSERT INTO positions (token_id, opened_at, closed_at, status, close_reason, capital_usd, invested_usd, tokens_qty,
       avg_entry_price, realized_pnl_usd, sl_price, sl_pct, tp_json, trailing_pct, highest_price)
     VALUES (?, ?, ?, 'CLOSED', ?, ?, ?, 0, ?, ?, NULL, ?, ?, ?, NULL)`,
  ).run(o.tokenId, T0, T0 + o.menit * MENIT, o.alasan ?? "Take-profit selesai", o.inv, o.inv, o.entry, o.pnl, o.slPct, JSON.stringify(o.tp.map((t) => ({ ...t, done: true }))), o.trail ?? null).lastInsertRowid);
  if (o.varian) db.prepare("INSERT INTO kv (key, value) VALUES (?, ?)").run(`varian_posisi_${id}`, o.varian);
  return id;
}
const opsi = (db: Database.Database) => ({ db, jedaDetik: 45, tanpaCache: true });

// ---------------------------------------------------------------------------
console.log("[1] TP terisi di level vs snapshot lebih rendah");
{
  const db = dbUji();
  // Harga masuk snapshot menit 1 = 1,00. Paper mengaku TP +100 % (level 2,00) tercapai karena candle/​tik menyentuh,
  // tapi snapshot TIDAK PERNAH ≥ 2,00: puncaknya 1,60 lalu jatuh ke 0,50 (SL −50 % kena).
  const tok = tokenJalur(db, "solana", [1.0, 1.0, 1.2, 1.6, 1.5, 0.5, 0.45]);
  const id = posisi(db, { tokenId: tok, inv: 40, entry: 1.0, pnl: +38.0, slPct: 50, tp: [{ naikPct: 100, jualPorsi: 1 }], menit: 6 });
  const h = pnlKonservatifPosisi(id, opsi(db));
  harap(h.ok, `dinilai ulang (${h.alasan})`);
  harap(h.alasan === "SL", `snapshot tidak pernah ≥ level TP → keluar lewat SL, bukan TP (${h.alasan})`);
  harap(h.kons < -15, `PnL konservatif ${h.kons.toFixed(2)} ≪ paper +38.00 (selisih ${(h.paper - h.kons).toFixed(2)})`);

  // Pembanding: jalur yang BENAR-BENAR menyentuh 2,00 → TP terisi persis di level (bukan di harga puncak 2,60)
  const tok2 = tokenJalur(db, "solana", [1.0, 1.0, 1.5, 2.6, 0.4]);
  const id2 = posisi(db, { tokenId: tok2, inv: 40, entry: 1.0, pnl: +38.0, slPct: 50, tp: [{ naikPct: 100, jualPorsi: 1 }], menit: 4 });
  const h2 = pnlKonservatifPosisi(id2, opsi(db));
  const f = FEE_DEFAULT.solana!;
  const masuk = 1.0 * (1 + f.slip);
  const qty = (40 - 40 * f.pct - f.tetap) / masuk;
  const harapan = qty * (masuk * 2) * (1 - f.slip) * (1 - f.pct) - f.tetap - 40;
  harap(dekat(h2.kons, harapan, 0.05), `TP tersentuh → terisi di level 2× harga masuk, bukan di puncak 2,6× (kons ${h2.kons.toFixed(2)}, harapan ${harapan.toFixed(2)})`);
  harap(h2.kons < 40 * 0.9, `TP di level tetap jauh di bawah "2× modal" karena fee & slippage (${h2.kons.toFixed(2)})`);
}

// ---------------------------------------------------------------------------
console.log("\n[2] SL menembus — terisi di harga TERBURUK, bukan di level SL");
{
  const db = dbUji();
  // SL −50 % (level 0,5×) tapi snapshot berikutnya langsung 0,20× → isi di 0,20×, bukan 0,50×.
  const tok = tokenJalur(db, "solana", [1.0, 1.0, 0.2, 0.18, 0.15]);
  const id = posisi(db, { tokenId: tok, inv: 40, entry: 1.0, pnl: -21.0, slPct: 50, tp: [{ naikPct: 100, jualPorsi: 1 }], menit: 4, alasan: "Stop-loss" });
  const h = pnlKonservatifPosisi(id, opsi(db));
  const f = FEE_DEFAULT.solana!;
  const masuk = 1.0 * (1 + f.slip);
  const qty = (40 - 40 * f.pct - f.tetap) / masuk;
  const harapan = qty * 0.2 * (1 - f.slip) * (1 - f.pct) - f.tetap - 40;
  harap(h.alasan === "SL" && dekat(h.kons, harapan, 0.05), `terisi di 0,20 (kons ${h.kons.toFixed(2)}, harapan ${harapan.toFixed(2)})`);
  harap(h.kons < -30, `rugi ${h.kons.toFixed(2)} ≫ rugi "SL rapi" −$20 yang dicatat paper (${h.paper.toFixed(2)})`);

  // SL yang TIDAK menembus: snapshot berhenti tepat di level → terisi di level
  const tok2 = tokenJalur(db, "solana", [1.0, 1.0, 0.505, 0.5, 0.49]);
  const id2 = posisi(db, { tokenId: tok2, inv: 40, entry: 1.0, pnl: -21.0, slPct: 50, tp: [{ naikPct: 100, jualPorsi: 1 }], menit: 4, alasan: "Stop-loss" });
  const h2 = pnlKonservatifPosisi(id2, opsi(db));
  harap(h2.kons > h.kons + 10, `SL di level jauh lebih baik daripada SL menembus (${h2.kons.toFixed(2)} vs ${h.kons.toFixed(2)})`);
}

// ---------------------------------------------------------------------------
console.log("\n[3] fee & biaya tetap (harga datar)");
{
  const db = dbUji();
  for (const [chain, modal] of [["solana", 40], ["robinhood", 40], ["bsc", 40], ["solana", 8]] as Array<[string, number]>) {
    const tok = tokenJalur(db, chain, [1, 1, 1, 1, 1]);
    const id = posisi(db, { tokenId: tok, inv: modal, entry: 1.0, pnl: 0, slPct: 50, tp: [{ naikPct: 500, jualPorsi: 1 }], menit: 4 });
    const h = pnlKonservatifPosisi(id, opsi(db));
    const f = FEE_DEFAULT[chain]!;
    const qty = (modal - modal * f.pct - f.tetap) / (1 * (1 + f.slip));
    const tepat = qty * 1 * (1 - f.slip) * (1 - f.pct) - f.tetap - modal;
    harap(dekat(h.kons, tepat, 0.01), `${chain} $${modal}: harga datar → ${h.kons.toFixed(2)} (lantai ongkos ${((-h.kons / modal) * 100).toFixed(2)} % modal)`);
  }
  // Lantai ongkos $40 Solana harus cocok dengan angka riset (SINTESIS: 8,5 % Solana / 8,3 % Robinhood)
  const tok = tokenJalur(db, "solana", [1, 1, 1]);
  const id = posisi(db, { tokenId: tok, inv: 40, entry: 1, pnl: 0, slPct: 50, tp: [{ naikPct: 500, jualPorsi: 1 }], menit: 2 });
  const pct = (-pnlKonservatifPosisi(id, opsi(db)).kons / 40) * 100;
  harap(pct > 7.5 && pct < 9.5, `lantai ongkos Solana $40 = ${pct.toFixed(2)} % (riset 8,54 %)`);
}

// ---------------------------------------------------------------------------
console.log("\n[4] harga masuk paper yang basi");
{
  const db = dbUji();
  // Paper membeli di 1,00 (harga tersimpan/basi); snapshot pertama ≥ +45 dtk sudah 1,50.
  const tok = tokenJalur(db, "solana", [1.0, 1.5, 1.6, 1.4, 0.9]);
  const id = posisi(db, { tokenId: tok, inv: 40, entry: 1.0, pnl: +14.0, slPct: 50, tp: [{ naikPct: 100, jualPorsi: 1 }], menit: 4 });
  const h = pnlKonservatifPosisi(id, opsi(db));
  harap(dekat(h.hargaSnap ?? 0, 1.5 * (1 + FEE_DEFAULT.solana!.slip), 0.01), `harga masuk konservatif = snapshot menit 1 + slippage (${(h.hargaSnap ?? 0).toFixed(4)})`);
  harap(h.kons < h.konsEntriPaper - 10, `entri jujur jauh lebih mahal: kons ${h.kons.toFixed(2)} vs entri-paper ${h.konsEntriPaper.toFixed(2)}`);
}

// ---------------------------------------------------------------------------
console.log("\n[5] posisi tak terverifikasi → min(paper, 0)");
{
  const db = dbUji();
  const tokKosong = Number(db.prepare("INSERT INTO tokens (chain, address, symbol) VALUES ('solana','kosong','X')").run().lastInsertRowid);
  const untung = posisi(db, { tokenId: tokKosong, inv: 40, entry: 1, pnl: +25, slPct: 50, tp: [{ naikPct: 100, jualPorsi: 1 }], menit: 4 });
  const rugi = posisi(db, { tokenId: tokKosong, inv: 40, entry: 1, pnl: -18, slPct: 50, tp: [{ naikPct: 100, jualPorsi: 1 }], menit: 4 });
  const hU = pnlKonservatifPosisi(untung, opsi(db)), hR = pnlKonservatifPosisi(rugi, opsi(db));
  harap(!hU.ok && hU.kons === 0, `tanpa jalur snapshot: untung +25 TIDAK diakui (${hU.kons}, ${hU.alasan})`);
  harap(!hR.ok && hR.kons === -18, `tanpa jalur snapshot: rugi −18 TETAP dihitung (${hR.kons})`);

  const tok = tokenJalur(db, "solana", [1, 1, 1, 1]);
  const batal = posisi(db, { tokenId: tok, inv: 40, entry: 1, pnl: +12, slPct: 50, tp: [{ naikPct: 100, jualPorsi: 1 }], menit: 3, alasan: "DIBATALKAN (data): harga masuk basi (snapshot 31 mnt sebelum isi)" });
  const hB = pnlKonservatifPosisi(batal, opsi(db));
  harap(!hB.ok && hB.kons === 0 && hB.alasan === "dibatalkan (data)", `posisi DIBATALKAN tidak menyumbang untung (${hB.kons})`);
}

// ---------------------------------------------------------------------------
console.log("\n[6] statPaperKonservatif dipakai gerbang, bukan realized_pnl_usd");
{
  const db = dbUji();
  // 3 posisi PT solana: paper +38/+38/−21, konservatif harus jauh lebih buruk (jalur tidak mendukung TP).
  for (let i = 0; i < 3; i++) {
    const tok = tokenJalur(db, "solana", [1.0, 1.0, 1.3, 1.5, 0.45, 0.4]);
    posisi(db, { tokenId: tok, inv: 40, entry: 1.0, pnl: i < 2 ? +38 : -21, slPct: 50, tp: [{ naikPct: 100, jualPorsi: 1 }], menit: 5, varian: "PT" });
  }
  const st = statPaperKonservatif("solana", "PT", undefined, opsi(db));
  harap(st.n === 3, `3 posisi PT solana terbaca (${st.n})`);
  harap(dekat(st.paper, 55, 0.01), `paper mentah +$55 (${st.paper.toFixed(2)})`);
  harap(st.pnl < 0 && st.menang === 0, `konservatif ${st.pnl.toFixed(2)} dengan ${st.menang} menang → gerbang TIDAK menyalakan live`);
  harap(statPaperKonservatif("solana", "PT", 1, opsi(db)).n === 1, "batas 10-terakhir (LIMIT) bekerja");
}

// ---------------------------------------------------------------------------
console.log("\n[7] rencanaDariPosisi & simulasi tangga TP");
{
  harap(rencanaDariPosisi({ sl_pct: 30, trailing_pct: 45, tp_json: '[{"naikPct":40,"jualPorsi":0.5,"done":true},{"naikPct":100,"jualPorsi":0.3,"done":false}]' }).tp.length === 2, "tp_json 2 tingkat terbaca");
  harap(rencanaDariPosisi({ sl_pct: null, trailing_pct: null, tp_json: "bukan json" }).tp.length === 0, "tp_json rusak → tangga kosong (tanpa lempar)");
  const s = [0, 1, 2, 3, 4, 5].map((i) => ({ ts: T0 + i * MENIT, p: [1, 1, 1.5, 2.2, 1.2, 1.0][i]! }));
  const f = FEE_DEFAULT.solana!;
  const tangga = simulasiKonservatif(s, 1, { slPct: 50, tp: [{ naikPct: 40, jualPorsi: 0.5 }, { naikPct: 100, jualPorsi: 1 }], trailPct: null }, 40, f);
  harap(tangga.alasan === "TP habis", `tangga TP 40 % lalu 100 % selesai sebelum harga balik (${tangga.alasan})`);
  const trail = simulasiKonservatif(s, 1, { slPct: 50, tp: [{ naikPct: 40, jualPorsi: 0.5 }], trailPct: 30 }, 40, f);
  harap(trail.alasan === "trailing", `sesudah TP1 sisa dijual trailing 30 % dari puncak (${trail.alasan})`);
}

bersihkanCacheRekon();
console.log(gagal === 0 ? "\n✅ SEMUA UJI REKON PAPER LULUS" : `\n❌ ${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
