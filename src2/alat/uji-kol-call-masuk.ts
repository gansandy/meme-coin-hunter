// Uji jalur posting KOL dari agen X (belajar/kolCallMasuk.ts) + topik riset (pipa/kartu.ts). Tanpa jaringan.
import Database from "better-sqlite3";
import { normalPosting, tulisPostingAgen, ambilPostingAgen } from "../belajar/kolCallMasuk.js";
import { pasangTopik, TOPIK_PIPA } from "../pipa/kartu.js";
import { getConfig } from "../config.js";

let lulus = 0, gagal = 0;
const cek = (nama: string, ok: boolean) => { if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`); } };
const now = Date.parse("2026-09-27T00:00:00Z");

const a = normalPosting({ handle: "@LordJewawut", tweetId: "2103990000000000001", waktu: "2026-09-26T23:50:00Z", teks: "1. $PAIR | 5m - 4.5m 0x6b1d42927b1a84ec28fa88d4fc6fa7af404966be" }, now);
cek("handle dinormalkan huruf kecil tanpa @", a.ok?.handle === "lordjewawut");
cek("CA EVM & ticker terbaca", a.ok?.ca[0] === "0x6b1d42927b1a84ec28fa88d4fc6fa7af404966be" && a.ok?.ticker[0] === "PAIR");
cek("url dibentuk dari handle + tweetId", a.ok?.url === "https://x.com/lordjewawut/status/2103990000000000001");
cek("waktu ISO → ms", a.ok?.waktu === Date.parse("2026-09-26T23:50:00Z"));
cek("tweetId bukan angka ditolak", normalPosting({ handle: "x", tweetId: "abc", waktu: now, teks: "$A" }, now).tolak !== null);
cek("waktu masa depan ditolak", normalPosting({ handle: "x", tweetId: "12345678", waktu: now + 3_600_000, teks: "$A" }, now).tolak !== null);
cek("teks kosong ditolak", normalPosting({ handle: "x", tweetId: "12345678", waktu: now, teks: "  " }, now).tolak !== null);

const db = new Database(":memory:");
db.prepare("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)").run();
const h = tulisPostingAgen(db, [
  { handle: "lordjewawut", tweetId: "2103990000000000001", waktu: now - 60_000, teks: "$PAIR 5m" },
  { handle: "bjornxbt", tweetId: "2103990000000000002", waktu: now - 30_000, teks: "$ORBIO" },
  { handle: "??", tweetId: "1", waktu: now, teks: "x" },
], now);
cek("2 diterima, 1 ditolak dengan alasan", h.diterima === 2 && h.ditolak.length === 1 && h.ditolak[0]!.i === 2);
tulisPostingAgen(db, [{ handle: "lordjewawut", tweetId: "2103990000000000003", waktu: now - 10_000, teks: "$MUSEBOOK" }], now + 1);
const m = ambilPostingAgen(db);
cek("dua kiriman terbaca, dikelompokkan per handle", m.get("lordjewawut")?.length === 2 && m.get("bjornxbt")?.length === 1);
cek("kunci kv dihapus sesudah diambil", ambilPostingAgen(db).size === 0);

cek("topik riset terdaftar", TOPIK_PIPA.includes("riset"));
const cfg = getConfig();
cfg.telegram.grupPipa = { chatId: -100, topik: { alpha: 0, cekStandar: 0, forensik: 0, deteksiRunner: 0, siapEntry: 0, pascaEntry: 0, conviction: 0, topTier: 0, early: 0, riset: 0, phoenix: 0, konfluensiTop: 0, ujiInti: 0, ujiInti2: 0 } };
let disimpan = false;
const p = pasangTopik("/pasang riset", -100, 77, () => { disimpan = true; });
cek("/pasang riset menyimpan thread 77", p.ok && p.topik === "riset" && cfg.telegram.grupPipa.topik.riset === 77 && disimpan);
cek("/pasang MedBigMC = alias riset", pasangTopik("/pasang MedBigMC", -100, 78, () => undefined).topik === "riset");

console.log(`\n${gagal ? "❌" : "✅"} lulus ${lulus}, gagal ${gagal}`);
process.exit(gagal ? 1 : 0);
