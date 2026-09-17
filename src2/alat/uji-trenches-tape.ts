import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { DATA_DIR, ensureDataDirs } from "../config.js";
import { SITUS, barisValid, petaHandleWallet, simpanTapeTrenches, type TrenchesTapeRow, type TrenchesTraderRow } from "../collectors/trenchesTape.js";

// UJI KOLEKTOR TAPE TRENCHES (17 Sep 2026) — DB SEMENTARA, TANPA JARINGAN, tidak menyentuh data/hunter.db.
//   npx tsx src2/alat/uji-trenches-tape.ts
// Yang diuji:
//   1) parser payload contoh (bentuk REST /api/tape dan bentuk WS: boolean di tempat 0/1) → baris arc_tape/bsc_tape;
//   2) dedup: baris yang sama lewat WS lalu lewat polling cadangan hanya masuk sekali (id_sumber), dan id situs
//      yang berubah untuk fill yang sama tetap tertolak lewat (tx, side, wallet, token, amount);
//   3) id situs bertabrakan antar chain (Arc dan BSC sama-sama mulai dari 1) tidak saling menimpa — prefiks chain;
//   4) baris cacat (tanpa id / ts bukan angka / side aneh) dilewati tanpa melempar;
//   5) label flags/funding/payer & priced/two_sided tersimpan sebagai INFO;
//   6) petaHandleWallet menolak alamat non-EVM dan handle kosong, serta menormalkan @handle/huruf besar.

let lulus = 0, gagal = 0;
function cek(nama: string, kondisi: boolean, detail = ""): void {
  if (kondisi) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? " — " + detail : ""}`); }
}

// ── DB sementara dengan semua migrasi worktree ──
ensureDataDirs();
const dbPath = path.join(DATA_DIR, "uji-trenches-tape.db");
for (const f of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) if (fs.existsSync(f)) fs.unlinkSync(f);
const db = new Database(dbPath);
const dirMig = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
for (const f of fs.readdirSync(dirMig).filter((x) => x.endsWith(".sql")).sort()) {
  const sql = fs.readFileSync(path.join(dirMig, f), "utf8");
  for (const st of sql.split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter((s) => s && s.split(/\r?\n/).some((b) => b.trim() && !b.trim().startsWith("--")))) db.prepare(st).run();
}

const TS = Math.floor(Date.now() / 1000) - 60;

// Payload contoh REST (bentuk /api/tape circletrenches, disalin dari riset 17 Sep 2026)
const restArc: TrenchesTapeRow = {
  id: 1319, ts: TS, tx: "0xaaa1", side: "buy", usd: 12.29, amount: 91234.5, price: 0.000134,
  new_position: 1, is_stock: 0, block: 21340934, priced: "cash_leg", quote_token: "0xusdc", two_sided: 1,
  funding: "stranger", payer: "0xPAYER1", handle: "frankdegods", display_name: "Frank", followers: 412000,
  wallet: "0xWALLET1", token: "0xCREO", symbol: "creo", name: "Creo", mark: 0.000134, liquidity: 48000,
  pair_url: "https://dexscreener.com/arc/0xpair", mcap: 134000, buys24: 210, sells24: 88,
  pair_created_at: TS - 3600, flags: ["not a real buy (planted)"],
};
// Bentuk WS: boolean di tempat 0/1 (pelajaran rhtrenches — SQLite menolak boolean)
const wsArc = { ...restArc, id: 1320, tx: "0xaaa2", new_position: true, is_stock: false, two_sided: true, flags: [] } as unknown as TrenchesTapeRow;
// Fill BSC dengan ID YANG SAMA dengan Arc (situs kembar mulai penomoran sendiri-sendiri)
const restBsc: TrenchesTapeRow = {
  ...restArc, id: 1319, tx: "0xbbb1", usd: 4055, handle: "Binkieee", wallet: "0xWALLET2", token: "0xELON",
  symbol: "ELON", flags: ["not a real buy (spoofed)"], funding: null, payer: null, priced: "estimate", two_sided: 0,
};
const cacat = [
  null, 42, "bukan objek",
  { ts: TS, side: "buy" },                                   // tanpa id
  { id: 9, ts: "kemarin", side: "buy" },                     // ts bukan angka
  { id: 10, ts: TS, side: "transfer" },                      // side aneh
];

console.log("1. parser payload contoh");
const b1 = simpanTapeTrenches(SITUS.arc, [restArc, wsArc], Date.now(), db);
cek("2 fill Arc tersimpan", b1.length === 2, `dapat ${b1.length}`);
const r1 = db.prepare("SELECT * FROM arc_tape WHERE id_sumber = 'arc:1319'").get() as Record<string, unknown> | undefined;
cek("id_sumber berprefiks chain", !!r1);
cek("usd/price/mcap terbaca", r1?.usd === 12.29 && r1?.mcap === 134000);
cek("wallet & token dinormalkan huruf kecil", r1?.wallet === "0xwallet1" && r1?.token === "0xcreo");
cek("pair_created_at jadi ms", r1?.pair_created_at === (TS - 3600) * 1000 && r1?.ts_ms === TS * 1000);
cek("handle & followers tersimpan", r1?.handle === "frankdegods" && r1?.followers === 412000);

console.log("2. boolean WS dipaksa ke angka (tidak melempar)");
const r2 = db.prepare("SELECT * FROM arc_tape WHERE id_sumber = 'arc:1320'").get() as Record<string, unknown> | undefined;
cek("new_position true → 1", r2?.new_position === 1);
cek("is_stock false → 0", r2?.is_stock === 0);
cek("two_sided true → 1", r2?.two_sided === 1);

console.log("3. label INFO (flags/funding/payer/priced)");
cek("flags tersimpan sebagai JSON", String(r1?.flags ?? "").includes("planted"));
cek("flags kosong → null", r2?.flags === null);
cek("funding & payer tersimpan", r1?.funding === "stranger" && r1?.payer === "0xpayer1");
cek("priced tersimpan", r1?.priced === "cash_leg");

console.log("4. dedup (WS lalu polling cadangan)");
const b2 = simpanTapeTrenches(SITUS.arc, [restArc, wsArc], Date.now(), db);
cek("baris yang sama tidak masuk dua kali", b2.length === 0, `dapat ${b2.length}`);
const idBaru = { ...restArc, id: 99999 };  // fill sama, id situs berubah
const b3 = simpanTapeTrenches(SITUS.arc, [idBaru], Date.now(), db);
cek("id baru untuk fill yang sama tetap ditolak", b3.length === 0, `dapat ${b3.length}`);
cek("total baris arc_tape tetap 2", (db.prepare("SELECT COUNT(*) n FROM arc_tape").get() as { n: number }).n === 2);

console.log("5. dua chain, id situs bertabrakan");
const b4 = simpanTapeTrenches(SITUS.bsc, [restBsc], Date.now(), db);
cek("fill BSC id 1319 tetap masuk", b4.length === 1);
const rb = db.prepare("SELECT * FROM bsc_tape WHERE id_sumber = 'bsc:1319'").get() as Record<string, unknown> | undefined;
cek("chain kolom = bsc", rb?.chain === "bsc" && rb?.symbol === "ELON");
cek("arc_tape tidak tersentuh", (db.prepare("SELECT COUNT(*) n FROM arc_tape").get() as { n: number }).n === 2);

console.log("6. baris cacat (fallback polling mengembalikan sampah)");
let lempar = false;
let b5: TrenchesTapeRow[] = [];
try { b5 = simpanTapeTrenches(SITUS.arc, cacat, Date.now(), db); } catch { lempar = true; }
cek("tidak melempar", !lempar);
cek("semua baris cacat dilewati", b5.length === 0, `dapat ${b5.length}`);
cek("barisValid menolak sampah", cacat.every((c) => !barisValid(c)));
cek("barisValid menerima payload asli", barisValid(restArc) && barisValid(wsArc));

console.log("7. fallback: array kosong / bukan array");
cek("array kosong aman", simpanTapeTrenches(SITUS.arc, [], Date.now(), db).length === 0);

console.log("8. petaHandleWallet (/api/traders)");
const trader = [
  { address: "0xAbC0000000000000000000000000000000000001", handle: "@Frankdegods", followers: 1 },
  { address: "0xabc0000000000000000000000000000000000002", handle: "", followers: 2 },          // handle kosong
  { address: "bukan-alamat", handle: "someone", followers: 3 },                                  // bukan EVM
  { address: "", handle: "kosong", followers: 4 },
] as unknown as TrenchesTraderRow[];
const peta = petaHandleWallet(trader);
cek("hanya pasangan sah yang lolos", peta.length === 1, `dapat ${peta.length}`);
cek("alamat huruf kecil & @ dibuang", peta[0]?.wallet === "0xabc0000000000000000000000000000000000001" && peta[0]?.handle === "Frankdegods");

db.close();
for (const f of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) if (fs.existsSync(f)) fs.unlinkSync(f);
console.log(`\n${gagal === 0 ? "SEMUA LULUS" : "ADA GAGAL"}: ${lulus} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
