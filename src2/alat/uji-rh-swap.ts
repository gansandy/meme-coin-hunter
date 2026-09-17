// Uji KOLEKTOR SWAP ROBINHOOD `rh-swap` (18 Sep 2026): npx tsx src2/alat/uji-rh-swap.ts
// TANPA jaringan (RPC di-mock), TANPA Telegram, TANPA menyentuh DB produksi (SQLite in-memory + migrasi asli).
//
// Kenapa uji ini ada — BUG PRODUKSI 17 Sep: `rh_swap_tick` mencatat "lompat kursor: blok X-Y DILEWATI" pada
// SETIAP tick dengan `n_req 0`, dan `blok_awal` selalu angka yang sama; `max(blok)` di `rh_swap` beku ±3 jam.
// Sebabnya: cabang LOMPAT hanya MENCATAT lubang, kursor barunya baru disimpan di baris terakhir tick — jadi
// satu `fetch failed` membatalkan tick sebelum penyimpanan dan tick berikutnya melompat lagi dari kursor lama.
//
// Yang diuji di sini, semuanya pada tingkah laku yang bisa diamati di DB (bukan detail dalaman):
//   1. tertinggal ekstrem → kursor BARU tersimpan (= top − 600) sebelum tick selesai, dan tick BERIKUTNYA
//      benar-benar MENARIK log dari kursor baru itu (bukan melompat lagi);
//   2. mode kejar → tiap tarikan memajukan kursor dan menyimpannya (RPC berikutnya melihat rentang yang maju);
//   3. `fetch failed` → kursor TIDAK bergeser, gagal beruntun naik, baris gagal tercatat;
//   4. tick normal (menempel ujung) → satu tarikan saja, baris rh_swap terisi dengan wallet ujung yang benar.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { jalankanRhSwap, type LogRpc } from "../collectors/rhSwap.js";

const adaSqlNyata = (s: string): boolean =>
  s.split(/\r?\n/).some((b) => { const t = b.trim(); return t.length > 0 && !t.startsWith("--"); });

let gagal = 0;
const harap = (ok: boolean, pesan: string, info = ""): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}${ok || !info ? "" : " — " + info}`); if (!ok) gagal++; };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = new Database(":memory:");
{
  const dir = path.join(__dirname, "..", "db", "migrations");
  let ok = true, pesan = "";
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    for (const s of sql.split(/;\s*(?:\r?\n|$)/).map((x) => x.trim()).filter((x) => x.length > 0 && adaSqlNyata(x))) {
      try { db.prepare(s).run(); } catch (e) { ok = false; pesan = `${f}: ${String(e).slice(0, 120)}`; }
    }
  }
  db.prepare("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT)").run();
  console.log("\n== 0. migrasi asli di atas SQLite in-memory ==");
  harap(ok, "semua migrasi diterapkan (pemecah sama dengan database.ts)", pesan);
}

// ---- pabrik log sintetis ------------------------------------------------------------------------------------
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const T_SWAP_V4 = "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";
const T_TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ROUTER = "0x8876000000000000000000000000000000000904";
const TOKEN = "0x1111111111111111111111111111111111111111";
const WALLET = "0x2222222222222222222222222222222222222222";
const POOL = "0x" + "ab".repeat(32);
const w = (v: bigint): string => (v < 0n ? (1n << 256n) + v : v).toString(16).padStart(64, "0");
const topikAlamat = (a: string): string => "0x" + a.replace(/^0x/, "").padStart(64, "0");

/** Satu tx pembelian lengkap pada blok `blok`: Swap V4 + kaki token (PM → wallet) + kaki quote (wallet → PM). */
function txBeli(blok: number): LogRpc[] {
  const tx = "0xtx" + blok.toString(16);
  return [
    { address: PM, topics: [T_SWAP_V4, POOL, topikAlamat(ROUTER)],
      data: "0x" + [10n ** 18n, -1_000_000n, 2n ** 96n, 10n ** 10n, 0n, 3000n].map(w).join(""),
      transactionHash: tx, blockNumber: "0x" + blok.toString(16), logIndex: "0x0" },
    { address: TOKEN, topics: [T_TRANSFER, topikAlamat(PM), topikAlamat(WALLET)],
      data: "0x" + w(10n ** 18n), transactionHash: tx, blockNumber: "0x" + blok.toString(16), logIndex: "0x1" },
    { address: USDG, topics: [T_TRANSFER, topikAlamat(WALLET), topikAlamat(PM)],
      data: "0x" + w(1_000_000n), transactionHash: tx, blockNumber: "0x" + blok.toString(16), logIndex: "0x2" },
  ];
}

interface Tarikan { dari: number; sampai: number }
interface Mock { rpc: <T>(m: string, p: unknown[]) => Promise<T>; tarikan: Tarikan[]; nReq: number }
/** RPC palsu: `top` blok terakhir; `gagalGetLogs` membuat getLogs melempar TypeError seperti `fetch failed`. */
function mockRpc(top: number, opsi: { gagalGetLogs?: boolean } = {}): Mock {
  const m: Mock = {
    tarikan: [], nReq: 0,
    rpc: async <T,>(method: string, params: unknown[]): Promise<T> => {
      m.nReq++;
      if (method === "eth_blockNumber") return ("0x" + top.toString(16)) as unknown as T;
      if (method === "eth_getBlockByNumber") return { timestamp: "0x" + Math.floor(Date.now() / 1000).toString(16) } as unknown as T;
      if (method === "eth_getLogs") {
        if (opsi.gagalGetLogs) throw new TypeError("fetch failed");
        const f = (params[0] as { fromBlock: string; toBlock: string });
        const dari = parseInt(f.fromBlock, 16), sampai = parseInt(f.toBlock, 16);
        m.tarikan.push({ dari, sampai });
        return [...txBeli(dari), ...txBeli(sampai)] as unknown as T;
      }
      throw new Error("metode tak terduga: " + method);
    },
  };
  return m;
}

const kv = (k: string): string | null => ((db.prepare("SELECT value FROM kv WHERE key = ?").get(k) as { value: string } | undefined)?.value ?? null);
const kursor = (): number => Number(kv("rh_swap_blok") ?? 0);
const tickTerakhir = (): Record<string, unknown> => db.prepare("SELECT * FROM rh_swap_tick ORDER BY pada DESC LIMIT 1").get() as Record<string, unknown>;
const opsiUji = { db, jedaTarikanMs: 0 };

// ==============================================================================================================
console.log("\n== 1. tertinggal ekstrem: LOMPAT menyimpan kursor, tick berikutnya MENARIK ==");
// ==============================================================================================================
const TOP1 = 65_433_136;
db.prepare("INSERT INTO kv (key, value) VALUES ('rh_swap_blok', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run("65301916");
{
  const m = mockRpc(TOP1);
  await jalankanRhSwap({ ...opsiUji, rpc: m.rpc });
  const t = tickTerakhir();
  harap(kursor() === TOP1 - 600, "kursor BARU tersimpan saat lompat (top − 600)", `kursor ${kursor()} vs ${TOP1 - 600}`);
  harap(kursor() !== 65_301_916, "kursor tidak lagi menempel di nilai lama yang mandek");
  harap(String(t.gagal ?? "").startsWith("lompat kursor"), "lubang data tercatat di rh_swap_tick", String(t.gagal));
  harap(Number(t.tertinggal) === 600, "kolom `tertinggal` = jarak SESUDAH lompat (600), bukan jarak lama", String(t.tertinggal));
  harap(Number(t.blok_akhir) === TOP1 - 600 && Number(t.blok_awal) === 65_301_917, "blok_awal/blok_akhir = rentang yang DILEWATI", `${t.blok_awal}-${t.blok_akhir}`);
  harap(Number(t.n_req) >= 1, "n_req mencatat permintaan yang benar-benar dipakai (bukan 0 palsu)", String(t.n_req));
  harap(m.tarikan.length === 0, "tick lompat tidak menarik log (satu urusan per tick)");

  // TICK BERIKUTNYA: harus MENARIK dari kursor baru, bukan melompat lagi.
  const m2 = mockRpc(TOP1 + 20);
  await jalankanRhSwap({ ...opsiUji, rpc: m2.rpc });
  harap(m2.tarikan.length >= 1, "tick berikutnya benar-benar memanggil eth_getLogs");
  harap(m2.tarikan[0]?.dari === TOP1 - 599, "tarikan pertama mulai tepat sesudah kursor lompat", JSON.stringify(m2.tarikan[0]));
  harap(!String(tickTerakhir().gagal ?? "").startsWith("lompat"), "tick berikutnya bukan lompat lagi", String(tickTerakhir().gagal));
  harap(kursor() > TOP1 - 600, "kursor maju sesudah tarikan", String(kursor()));
  harap((db.prepare("SELECT count(*) n FROM rh_swap").get() as { n: number }).n > 0, "baris rh_swap benar-benar masuk");
}

// ==============================================================================================================
console.log("\n== 2. mode kejar: TIAP tarikan memajukan & menyimpan kursor ==");
// ==============================================================================================================
{
  db.prepare("UPDATE kv SET value = ? WHERE key = 'rh_swap_blok'").run(String(TOP1));
  const TOP2 = TOP1 + 5_000;                       // > KEJAR_AMBANG, < LOMPAT_AMBANG
  const m = mockRpc(TOP2);
  const sebelum = kursor();
  await jalankanRhSwap({ ...opsiUji, rpc: m.rpc, anggaranMs: 60_000 });
  harap(m.tarikan.length === 3, "3 tarikan dalam satu tick saat mengejar", JSON.stringify(m.tarikan.length));
  const maju = m.tarikan.every((t, i) => i === 0 || t.dari === (m.tarikan[i - 1]!.sampai + 1));
  harap(maju, "tiap tarikan mulai tepat sesudah tarikan sebelumnya (kursor benar-benar maju)", JSON.stringify(m.tarikan));
  harap(m.tarikan.every((t) => t.sampai - t.dari + 1 === 600), "rentang kejar 600 blok/tarikan", JSON.stringify(m.tarikan[0]));
  harap(kursor() === sebelum + 1800, "kursor tersimpan maju 3 × 600", `${sebelum} → ${kursor()}`);
  const baris = db.prepare("SELECT count(*) n FROM rh_swap_tick WHERE gagal IS NULL").get() as { n: number };
  harap(baris.n >= 4, "tiap tarikan mencatat barisnya sendiri di rh_swap_tick", String(baris.n));
  const t = tickTerakhir();
  harap(Number(t.n_swap) > 0 && Number(t.n_wallet) > 0, "n_swap/n_wallet terisi (wallet ujung dari kaki Transfer)", `${t.n_swap}/${t.n_wallet}`);
}

// ==============================================================================================================
console.log("\n== 3. `fetch failed`: kursor TIDAK bergeser ==");
// ==============================================================================================================
{
  db.prepare("UPDATE kv SET value = '0' WHERE key = 'rh_swap_gagal_beruntun'").run();
  db.prepare("INSERT INTO kv (key, value) VALUES ('rh_swap_backoff_sampai','0') ON CONFLICT(key) DO UPDATE SET value = '0'").run();
  const sebelum = kursor();
  const m = mockRpc(sebelum + 50, { gagalGetLogs: true });
  await jalankanRhSwap({ ...opsiUji, rpc: m.rpc });
  harap(kursor() === sebelum, "kursor tetap sesudah fetch gagal", `${sebelum} → ${kursor()}`);
  const t = tickTerakhir();
  harap(String(t.gagal ?? "").includes("fetch failed"), "kegagalan tercatat apa adanya", String(t.gagal));
  harap(Number(t.n_req) >= 1, "n_req tercatat pada baris gagal", String(t.n_req));
  harap(Number(kv("rh_swap_gagal_beruntun") ?? 0) === 1, "gagal beruntun naik (rentang berikutnya menyusut)");
  harap(Number(kv("rh_swap_backoff_sampai") ?? 0) > Date.now(), "backoff singkat dipasang");

  // Backoff aktif → tick berikutnya diam, TANPA menyentuh kursor.
  const m2 = mockRpc(sebelum + 100);
  await jalankanRhSwap({ ...opsiUji, rpc: m2.rpc });
  harap(m2.nReq === 0, "tick dalam masa backoff tidak memanggil RPC sama sekali", String(m2.nReq));
  harap(kursor() === sebelum, "kursor tetap selama backoff");

  // Sesudah backoff lewat → pulih dan menarik lagi dari kursor yang SAMA.
  db.prepare("UPDATE kv SET value = '0' WHERE key = 'rh_swap_backoff_sampai'").run();
  const m3 = mockRpc(sebelum + 100);
  await jalankanRhSwap({ ...opsiUji, rpc: m3.rpc });
  harap(m3.tarikan[0]?.dari === sebelum + 1, "pulih: tarikan mengulang dari kursor yang sama", JSON.stringify(m3.tarikan[0]));
  harap(kursor() > sebelum, "kursor maju lagi sesudah pulih", String(kursor()));
}

// ==============================================================================================================
console.log("\n== 4. tick normal menempel ujung: satu tarikan ==");
// ==============================================================================================================
{
  const m = mockRpc(kursor() + 30);
  await jalankanRhSwap({ ...opsiUji, rpc: m.rpc });
  harap(m.tarikan.length === 1, "menempel ujung = 1 tarikan/tick (beban RPC tetap ±1 req/dtk)", String(m.tarikan.length));
  const t = tickTerakhir();
  harap(Number(t.tertinggal) <= 0, "tertinggal ≈ 0 saat menempel ujung", String(t.tertinggal));
  const b = db.prepare("SELECT token, arah, wallet FROM rh_swap ORDER BY blok DESC LIMIT 1").get() as { token: string; arah: number; wallet: string };
  harap(b.wallet === WALLET && b.arah === 1 && b.token === TOKEN, "wallet ujung & arah beli terbaca benar", JSON.stringify(b));
}

console.log(gagal === 0 ? "\n✅ semua uji rh-swap lulus" : `\n❌ ${gagal} uji GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
