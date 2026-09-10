// Uji VALIDASI TRADER INTI (belajar/validasiTrader.ts) — murni + DB sementara sintetis; tanpa jaringan, tanpa bot,
// tanpa menyentuh data/hunter.db maupun server. Ditulis 10 Sep 2026 (rencana cari-runner §6).
//   npx tsx src2/alat/uji-validasi-trader.ts
// (1) nilaiValidasi murni: hit TP1 7 hari vs baseline 30 hari, peringatan hanya untuk handle inti dengan n_dinilai ≥ 5
//     (< 25 % ATAU < 50 % × baseline); handle bukan inti tidak diperingatkan walau buruk; n_dinilai < 5 tidak diperingatkan.
// (2) kumpulkanBeliPertama dari kol_alert: hanya BELI PERTAMA per (handle, ca) (huruf handle/CA diabaikan), lari 24 jam dari
//     snapshot, jendela belum genap → lari null; (3) simpan ke trader_validasi & ringkasHitTrader untuk /trader.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { DATA_DIR, ensureDataDirs } from "../config.js";
import { jalankanValidasi, nilaiValidasi, kumpulkanBeliPertama, ringkasHitTrader, type BeliPertama } from "../belajar/validasiTrader.js";

let lulus = 0, gagal = 0;
function cek(nama: string, kondisi: boolean, detail = ""): void {
  if (kondisi) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? " — " + detail : ""}`); }
}
const H = 3_600_000, D = 86_400_000;
const now = Date.UTC(2026, 8, 10, 8, 0, 0);

// ---- (1) murni
console.log("\n[1] nilaiValidasi (murni)");
const beli: BeliPertama[] = [];
const tambah = (handle: string, hariLalu: number, lari: number | null, i: number): void => { beli.push({ handle, chain: "robinhood", ca: `0x${i.toString(16).padStart(40, "0")}`, pada: now - hariLalu * D, harga: 1, lari }); };
let i = 0;
// inti1: 30 hari = 10 beli lama (6 hit) + 7 hari = 6 beli (1 hit) → 7h 17 % (< 25 %) → peringatan
for (const l of [2, 1.5, 3, 1.6, 1.1, 0.9, 2.2, 1.0, 1.7, 1.2]) tambah("Inti1", 20, l, i++);
for (const l of [1.1, 1.2, 1.0, 1.5, 1.1, 0.9]) tambah("inti1", 3, l, i++);
// inti2: 10 beli lama semua hit + 7 hari 2/6 → baseline 30h 12/16 = 75 %, 7h 33 % < 50 % × 75 % = 37,5 % → peringatan (meski ≥ 25 %)
for (let j = 0; j < 10; j++) tambah("inti2", 20, 2, i++);
for (const l of [1.5, 1.5, 1, 1, 1, 1]) tambah("inti2", 3, l, i++);
// inti3: 7 hari hanya 4 dinilai (semua buruk) + 1 belum dinilai → n_dinilai < 5 → tidak diperingatkan
for (const l of [1, 1, 1, 1, null]) tambah("inti3", 3, l, i++);
// bukan inti: buruk tapi bukan inti → tidak diperingatkan
for (const l of [1, 1, 1, 1, 1, 1]) tambah("baru", 3, l, i++);
// inti4: bagus
for (const l of [3, 1.5, 4, 1.2, 2]) tambah("inti4", 3, l, i++);
const hasil = nilaiValidasi(beli, now, new Set(["inti1", "inti2", "inti3", "inti4"]));
const h = (x: string) => hasil.find((r) => r.handle === x)!;
cek("inti1: handle dinormalkan huruf kecil (Inti1 + inti1 = satu baris)", hasil.filter((r) => r.handle.startsWith("inti1")).length === 1);
cek("inti1: 7h 1/6 (17 %), baseline 30h 7/16 (44 %) → peringatan (< 25 %)", h("inti1").nTp1 === 1 && h("inti1").nDinilai === 6 && Math.abs((h("inti1").baseline30HitTp1 ?? 0) - 7 / 16) < 1e-9 && h("inti1").peringatan, JSON.stringify(h("inti1")));
cek("inti2: 7h 2/6 (33 %) < 50 % × baseline 75 % (12/16) → peringatan lewat aturan baseline", h("inti2").peringatan && String(h("inti2").alasan).includes("baseline") && Math.abs((h("inti2").baseline30HitTp1 ?? 0) - 0.75) < 1e-9, JSON.stringify(h("inti2")));
cek("inti3: n_dinilai 4 < 5 → tidak diperingatkan, nBeli 5", !h("inti3").peringatan && h("inti3").nDinilai === 4 && h("inti3").nBeli === 5);
cek("baru: bukan inti → tidak diperingatkan walau 0 %", !h("baru").peringatan && h("baru").hitTp1 === 0);
cek("inti4: bagus → tidak diperingatkan, runner 2, lari median 2", !h("inti4").peringatan && h("inti4").nRunner === 2 && h("inti4").lariMedian === 2, JSON.stringify(h("inti4")));
cek("urutan: hit TP1 tertinggi dulu", hasil[0]!.handle === "inti4");

// ---- (2)+(3) DB sementara
console.log("\n[2] kumpulkanBeliPertama + trader_validasi (DB sementara)");
ensureDataDirs();
const dbPath = path.join(DATA_DIR, "uji-validasi-trader.db");
for (const f of [dbPath, dbPath + "-wal", dbPath + "-shm"]) if (fs.existsSync(f)) fs.unlinkSync(f);
const db = new Database(dbPath);
const dirMig = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
for (const f of fs.readdirSync(dirMig).filter((x) => x.endsWith(".sql")).sort()) {
  for (const st of fs.readFileSync(path.join(dirMig, f), "utf8").split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter(Boolean)) db.prepare(st).run();
}
const CA = "0x00000000000000000000000000000000000000f1";
const t0 = now - 3 * D;
const tokenId = Number(db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at, pair_created_at, price_usd) VALUES ('robinhood', ?, 'T', ?, ?, ?, 1)").run(CA, t0, now, t0 - H).lastInsertRowid);
const snap = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (?, ?, ?)");
for (let m = 0; m <= 30 * 60; m += 15) snap.run(tokenId, t0 + m * 60_000, m <= 6 * 60 ? 1 + (m / 60) * 0.5 : 2); // puncak 4× di jam ke-6
const ka = db.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca, size_usd, harga, mcap_usd, umur_menit) VALUES (?, ?, ?, 'robinhood', ?, 500, ?, 100000, 60)");
ka.run(t0, "Picadura", "beli", CA.toUpperCase(), 1); // beli pertama (harga 1)
ka.run(t0 + 2 * H, "picadura", "beli", CA, 2); // beli kedua — harus diabaikan
ka.run(t0 + 5 * H, "picadura", "jual", CA, 3.5);
ka.run(now - 2 * H, "picadura", "beli", "0x00000000000000000000000000000000000000f2", 1); // jendela 24 jam belum genap → lari null
db.prepare("INSERT INTO kv (key, value) VALUES ('trader_inti', ?)").run(JSON.stringify(["picadura"]));
const bp = kumpulkanBeliPertama(db, now);
cek("(2) dua beli pertama (dua CA), beli kedua CA yang sama diabaikan", bp.length === 2, JSON.stringify(bp));
const b1 = bp.find((b) => b.ca.toLowerCase() === CA)!;
cek("(2) lari beli pertama = puncak 24 jam / harga alert = 4 (bukan dari beli kedua harga 2)", b1 && Math.abs((b1.lari ?? 0) - 4) < 1e-9 && b1.harga === 1, JSON.stringify(b1));
cek("(2) jendela belum genap → lari null", bp.find((b) => b.ca.endsWith("f2"))?.lari === null);
const hv = jalankanValidasi(db, now);
const row = db.prepare("SELECT * FROM trader_validasi WHERE handle = 'picadura'").get() as { n_beli: number; n_dinilai: number; n_tp1: number; n_runner: number; hit_tp1: number; peringatan: number } | undefined;
cek("(3) trader_validasi picadura: n_beli 2, n_dinilai 1, TP1 1, runner 1, tanpa peringatan (n<5)", !!row && row.n_beli === 2 && row.n_dinilai === 1 && row.n_tp1 === 1 && row.n_runner === 1 && row.peringatan === 0, JSON.stringify(row ?? hv));
const ringkas = ringkasHitTrader(["Picadura", "tidakada"], db);
cek("(3) ringkasHitTrader: baris untuk picadura, tidak ada untuk handle asing", ringkas.get("picadura")?.includes("hit TP1 7h 1/1 (100%)") === true && !ringkas.has("tidakada"), String(ringkas.get("picadura")));

db.close();
console.log(`\n${lulus} lulus, ${gagal} gagal (DB uji: ${dbPath})`);
process.exit(gagal ? 1 : 0);
