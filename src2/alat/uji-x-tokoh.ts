// UJI CUITAN TOKOH (28 Sep 2026, P4): validasi & simpan kiriman pembaca X ke x_tokoh (SQLite in-memory + migrasi).
//   npx tsx src2/alat/uji-x-tokoh.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import { normalCuitanTokoh, simpanCuitanTokoh, cuitanTokohTerbaru } from "../belajar/xTokoh.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const T = Date.UTC(2026, 8, 28, 3, 0, 0);
const db = new Database(":memory:"); jalankanMigrasiKe(db); _pakaiDbUntukUji(db);

const sah = { handle: "@ElonMusk", tweetId: "1971000000000000005", waktu: "2026-09-28T02:50:37.000Z", teks: "gm $DOGE  0x1111111111111111111111111111111111111111" };
const n = normalCuitanTokoh(sah, T);
uji("normal: handle kecil tanpa @, cashtag & CA terurai, url baku", "ok" in n && n.ok.handle === "elonmusk" && n.ok.ticker.join() === "DOGE" && n.ok.ca.length === 1 && n.ok.url === "https://x.com/elonmusk/status/1971000000000000005", n);
uji("tolak: tweetId bukan angka", "tolak" in normalCuitanTokoh({ ...sah, tweetId: "abc" }, T));
uji("tolak: waktu > 30 hari", "tolak" in normalCuitanTokoh({ ...sah, waktu: T - 31 * 86_400_000 }, T));
uji("tolak: url bukan x.com diganti url baku", "ok" in normalCuitanTokoh({ ...sah, url: "https://jahat.example/x" }, T) && (normalCuitanTokoh({ ...sah, url: "https://jahat.example/x" }, T) as { ok: { url: string } }).ok.url.startsWith("https://x.com/"));
const r1 = simpanCuitanTokoh([sah, { ...sah, tweetId: "x" }], T, db);
uji("simpan: 1 baru, 1 ditolak dengan alasan", r1.baru === 1 && r1.ditolak.length === 1 && r1.ditolak[0]!.i === 1, r1);
const r2 = simpanCuitanTokoh([sah], T, db);
uji("simpan ulang tweet sama → tidak dobel", r2.diterima === 1 && r2.baru === 0, r2);
uji("daftar terbaru", cuitanTokohTerbaru(5, db)[0]?.handle === "elonmusk");

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
