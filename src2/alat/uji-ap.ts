// Uji varian AP — post pertama grup alpha (17 Sep 2026, riset docs/riset/hasil-b.md keluarga B).
//   npx tsx src2/alat/uji-ap.ts
// TANPA Telegram, TANPA jaringan, TANPA menulis DB produksi: parser CA pesan grup, syarat "token sudah dikenal
// sebelum post", syarat "post pertama" (caller_post + kv ap_sudah_), dedup post ke-2, dan sanity config exit.
import Database from "better-sqlite3";
import { caSolanaDariTeks, periksaAp } from "../belajar/apPostAlpha.js";
import { getConfig } from "../config.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }

const CA_SOL = "Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump";
const CA_SOL2 = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const CA_EVM = "0x12d834f0780c367909319c73f42310dc0b201e18";

// ---------------------------------------------------------------------------
// 1. Parser pesan grup alpha → CA Solana
// ---------------------------------------------------------------------------
console.log("[1] parser CA pesan grup alpha");
const pesanNyata = `🔥 New call\n$MOODENG on solana looking strong, dev burned lp\nmcap 180k, 420 holders\n${CA_SOL}`;
harap(JSON.stringify(caSolanaDariTeks(pesanNyata)) === JSON.stringify([CA_SOL]), `pesan call → 1 CA (${caSolanaDariTeks(pesanNyata).join(",")})`);
harap(caSolanaDariTeks(`beli sekarang ${CA_EVM} di bsc`).length === 0, "alamat EVM diabaikan (edge hanya terbukti di Solana)");
harap(caSolanaDariTeks("aku tidak menuliskan alamat apa pun sama sekali disini oke").length === 0, "kata biasa bukan CA");
harap(caSolanaDariTeks("1234567890123456789012345678901234567890").length === 0, "deretan angka bukan CA");
const dua = caSolanaDariTeks(`${CA_SOL} dan juga ${CA_SOL2} dan lagi ${CA_SOL}`);
harap(dua.length === 2 && dua.includes(CA_SOL) && dua.includes(CA_SOL2), `dua CA berbeda, tanpa duplikat (${dua.length})`);

// ---------------------------------------------------------------------------
// 2–4. Syarat masuk pada DB in-memory
// ---------------------------------------------------------------------------
const DDL = [
  "CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)",
  "CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT, symbol TEXT, first_seen_at INTEGER)",
  "CREATE TABLE caller_post (id INTEGER PRIMARY KEY AUTOINCREMENT, caller TEXT, ca TEXT, chain TEXT, chat TEXT, dm_id INTEGER, pada INTEGER, ke_n INTEGER)",
];
function dbMemori(): Database.Database {
  const db = new Database(":memory:");
  for (const d of DDL) db.prepare(d).run();
  return db;
}
const KINI = Date.now();
const OPSI = { chains: ["solana"] };
const tokenBaru = (db: Database.Database, ca: string, chain: string, firstSeen: number, simbol = "TES") =>
  db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at) VALUES (?, ?, ?, ?)").run(chain, ca, simbol, firstSeen);
const postLama = (db: Database.Database, ca: string, pada: number) =>
  db.prepare("INSERT INTO caller_post (caller, ca, chain, chat, dm_id, pada, ke_n) VALUES ('kolA', ?, 'solana', 'fomomulti', 1, ?, 1)").run(ca, pada);
const kv = (db: Database.Database, ca: string): string | null =>
  (db.prepare("SELECT value FROM kv WHERE key = ?").get("ap_sudah_" + ca.toLowerCase()) as { value: string } | undefined)?.value ?? null;

console.log("\n[2] token sudah dikenal sebelum post");
{
  const db = dbMemori();
  tokenBaru(db, CA_SOL, "solana", KINI - 6 * 3600e3, "MOODENG");
  const h = periksaAp(db, CA_SOL, KINI, OPSI);
  harap(h.ok && h.chain === "solana" && h.symbol === "MOODENG", `token first_seen_at 6 jam sebelum post → MASUK (${h.alasan ?? "ok"})`);
}
{
  const h = periksaAp(dbMemori(), CA_SOL, KINI, OPSI);
  harap(!h.ok && (h.alasan ?? "").includes("belum ada di tabel tokens"), `token belum pernah dilacak → tolak (${h.alasan})`);
}
{
  const db = dbMemori();
  tokenBaru(db, CA_SOL, "solana", KINI + 30e3); // baru ditemukan bot GARA-GARA post itu
  const h = periksaAp(db, CA_SOL, KINI, OPSI);
  harap(!h.ok && (h.alasan ?? "").includes("sesudah post"), `token ditemukan sesudah post → tolak bias survivorship (${h.alasan})`);
}
{
  const db = dbMemori();
  tokenBaru(db, CA_SOL, "robinhood", KINI - 3600e3);
  const h = periksaAp(db, CA_SOL, KINI, OPSI);
  harap(!h.ok, `token hanya ada di chain robinhood, ap.chains=[solana] → tolak (${h.alasan})`);
  const db2 = dbMemori();
  tokenBaru(db2, CA_SOL, "robinhood", KINI - 3600e3);
  harap(periksaAp(db2, CA_SOL, KINI, { chains: ["solana", "robinhood"] }).ok, "chain robinhood diterima bila ap.chains memuatnya");
}

console.log("\n[3] hanya POST PERTAMA");
{
  const db = dbMemori();
  tokenBaru(db, CA_SOL, "solana", KINI - 6 * 3600e3);
  postLama(db, CA_SOL, KINI - 40 * 60e3);
  const h = periksaAp(db, CA_SOL, KINI, OPSI);
  harap(!h.ok && (h.alasan ?? "").includes("caller_post"), `sudah ada caller_post 40 mnt sebelumnya → tolak (${h.alasan})`);
}
{
  const db = dbMemori();
  tokenBaru(db, CA_SOL, "solana", KINI - 6 * 3600e3);
  postLama(db, CA_SOL, KINI + 5 * 60e3); // pembacaAlpha menulis caller_post ±5 mnt SESUDAH pesan
  harap(periksaAp(db, CA_SOL, KINI, OPSI).ok, "caller_post yang ditulis belakangan (pipa LLM 5 mnt) tidak menghalangi");
}
{
  const db = dbMemori();
  tokenBaru(db, CA_SOL, "solana", KINI - 6 * 3600e3);
  const a = periksaAp(db, CA_SOL, KINI, OPSI);
  const b = periksaAp(db, CA_SOL, KINI + 3 * 60e3, OPSI);   // post ke-2 di grup yang sama
  const c = periksaAp(db, CA_SOL, KINI + 26 * 3600e3, OPSI); // sehari kemudian
  harap(a.ok && !b.ok && !c.ok, `post pertama masuk, post ke-2 & besoknya ditolak (${b.alasan})`);
  harap(kv(db, CA_SOL) === String(KINI), "kv ap_sudah_<ca> menyimpan waktu post pertama");
}
{
  // Token belum dikenal → tetap ditandai, supaya post lanjutan token itu tidak ikut masuk saat tokennya sudah muncul
  const db = dbMemori();
  harap(!periksaAp(db, CA_SOL, KINI, OPSI).ok, "post pertama token asing ditolak");
  tokenBaru(db, CA_SOL, "solana", KINI - 60e3);
  harap(!periksaAp(db, CA_SOL, KINI + 2 * 60e3, OPSI).ok, "post ke-2 tetap ditolak walau tokennya sudah dikenal sekarang");
}

// ---------------------------------------------------------------------------
// 5. Config exit AP = hasil riset, dan SL tidak melebihi pagar pt.slMaksPct
// ---------------------------------------------------------------------------
console.log("\n[4] config exit AP");
const cfg = getConfig();
harap(cfg.ap.exit.sl <= cfg.pt.slMaksPct, `SL AP ${cfg.ap.exit.sl} ≤ pt.slMaksPct ${cfg.pt.slMaksPct}`);
harap(cfg.ap.exit.porsi === 0.5, `TP1 menjual 50 % (porsi ${cfg.ap.exit.porsi})`);
harap(cfg.ap.exit.trail > 0 && cfg.ap.exit.ts > 0, `sisa trailing ${cfg.ap.exit.trail} % & time stop ${cfg.ap.exit.ts} mnt terisi`);
harap(cfg.ap.chains.length > 0 && cfg.ap.chains.every((c) => c === "solana"), `chains hanya solana (${cfg.ap.chains.join(",")})`);
harap(cfg.ap.maksLatensiDetik <= 180, `batas latensi ${cfg.ap.maksLatensiDetik} dtk masih di dalam umur edge (≤ 3 mnt)`);
harap(cfg.pt.varianGerbang.includes("AP") && cfg.pt.varianGerbang.includes("PT"), `gerbang paper→live meliputi PT & AP (${cfg.pt.varianGerbang.join(",")})`);

console.log(gagal === 0 ? "\nSEMUA UJI LOLOS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
