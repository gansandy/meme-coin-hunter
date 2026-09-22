// UJI PEREKAM DEGENTAPE — parse baris nyata (fixture dari API 23 Sep 2026), alamat Solana benar, dedup id,
// airdrop tidak jadi beli, masuk buku_call, config lama valid.
//   npx tsx src2/alat/uji-degentape.ts
import { ConfigSchema, getConfig, loadConfig, CONFIG_PATH } from "../config.js";
import fs from "node:fs";
import { getDb } from "../db/database.js";
import { alamatChainBenar, simpanBarisTape, buildTapeUrl, type DtTapeRowMentah } from "../collectors/degentape.js";
import { bukuCallTick } from "../belajar/bukuCall.js";

let lulus = 0, gagal = 0;
function uji(nama: string, ok: boolean, detail?: unknown) {
  if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail === undefined ? "" : JSON.stringify(detail)); }
}
async function jalankanSampaiHabis(maksPutaran = 200): Promise<void> {
  for (let i = 0; i < maksPutaran; i++) {
    const r = await bukuCallTick();
    if (r.dmDiproses === 0 && r.kolDiproses === 0 && r.dtDiproses === 0) return;
  }
}

// ---------------------------------------------------------------------------
// FIXTURE: 3 baris nyata diambil dari GET https://degentape.com/api/tape?chains=solana,robinhood&limit=5&window=30d
// (23 Sep 2026, belajar format sesuai izin — id dibuat unik jauh di atas jangkauan produksi supaya tidak
// bentrok/mengganggu data nyata, field lain APA ADANYA dari respons API).
const ID_BASE = 987_650_000;
const fixtureSolanaSwap: DtTapeRowMentah = {
  id: ID_BASE + 1, chain: "solana", tx: "3abzLHyK7HPyq1a1TW9oFUZJyq4GCTRJs1NyEVzJaE6HKmuEMQees4apzPzWmHkTbXkGw1gEBuD7yF8qdYsx2dsB",
  wallet: "0xaf0aade3250a1ea70a4fcfff15dce9f878e36cc0", solana: "BXLEfLN8bHsQCn81rFZebcavP1JSory1XbSDoeYQxJPc",
  handle: "zakum", followers: 4241, platform: "fomo", side: "sell", kind: "swap",
  token: "XsvNBAYkrDRNhA7wPHQfX3ZUXZyZLdnCQDfHZ56bzpg", symbol: "HOODx", usd: 11.620421, price: 121.176152354408,
  mcap: 11_438_785.85711483, first_buy: 0, is_stock: 0, verified: 1, flags: [], ts: 1790117580,
};
const fixtureRobinhoodSwap: DtTapeRowMentah = {
  id: ID_BASE + 2, chain: "robinhood", tx: "0x7d804052aa7afb26b81d484403ed1d33015f43ba263cd53e9e1046fe5e3c72f1",
  wallet: "0x56612ed804fcef43f86baed0c616d3ae9a0d0bf7", solana: "E9aGsDLRYTfz3JMZYKq4JaGmw8j5Nb55fhfQDHNH7GXA",
  handle: "XbtPika", followers: 19398, platform: "fomo", side: "sell", kind: "swap",
  token: "0xddd4947010496b500abe96ab0965c38584413ba3", symbol: "Nautilo", usd: 2421.094341, price: 0.000017473522077865203,
  mcap: 1_747_352.20778652, first_buy: 0, is_stock: 0, verified: 1, flags: [], ts: 1790108095,
};
const fixtureAirdrop: DtTapeRowMentah = {
  id: ID_BASE + 3, chain: "robinhood", tx: "0xd61c836433d54ff67ae6df17b09cade0ff5d48fec4ac042607eb9de1b6527508",
  wallet: "0x000000000000000000000000000000000000dead", solana: "6NLVQPnCrPbgzcyDuYQaFh1mib1mtVNMCPUu4Kx9SJei",
  handle: "Big kol", followers: 0, platform: "fomo", side: "buy", kind: "airdrop",
  token: "0xc1114b50d594b7e5895070ecbe693b7f7eec1e18", symbol: "TIMMY", usd: null, price: null,
  mcap: null, first_buy: 0, is_stock: 0, verified: 1, flags: ["airdrop"], ts: 1790108093,
};

console.log("== buildTapeUrl ==");
const url = buildTapeUrl(["solana", "robinhood"], 300, 123);
uji("chains, limit, window, before terisi", url.includes("chains=solana%2Crobinhood") && url.includes("limit=300") && url.includes("window=30d") && url.includes("before=123"), url);
const urlTanpaBefore = buildTapeUrl(["solana"], 300);
uji("tanpa before: parameter tidak ada", !urlTanpaBefore.includes("before="), urlTanpaBefore);

console.log("\n== alamatChainBenar: solana pakai kolom `solana`, EVM pakai kolom `wallet` ==");
uji("chain solana -> alamat Solana (BUKAN wallet EVM)", alamatChainBenar(fixtureSolanaSwap) === "BXLEfLN8bHsQCn81rFZebcavP1JSory1XbSDoeYQxJPc", alamatChainBenar(fixtureSolanaSwap));
uji("chain robinhood (EVM) -> kolom wallet apa adanya", alamatChainBenar(fixtureRobinhoodSwap) === "0x56612ed804fcef43f86baed0c616d3ae9a0d0bf7", alamatChainBenar(fixtureRobinhoodSwap));

// ---------------------------------------------------------------------------
console.log("\n== simpanBarisTape: parse + dedup id ==");
loadConfig();
const db = getDb();
try {
  db.prepare(`DELETE FROM dt_tape WHERE id >= ?`).run(ID_BASE);
  db.prepare(`DELETE FROM buku_call WHERE sumber = 'degentape' AND msg_id >= ?`).run(ID_BASE);
  db.prepare(`DELETE FROM kv WHERE key = 'buku_call_kursor_dt_tape'`).run(); // uji harus bisa diulang: kursor sisa run sebelumnya melewatkan fixture
  const n1 = simpanBarisTape([fixtureSolanaSwap, fixtureRobinhoodSwap, fixtureAirdrop]);
  uji("3 baris baru tersimpan", n1 === 3, n1);
  const n2 = simpanBarisTape([fixtureSolanaSwap, fixtureRobinhoodSwap, fixtureAirdrop]);
  uji("dedup: kirim ulang baris yang sama -> 0 baris baru", n2 === 0, n2);
  const total = (db.prepare(`SELECT COUNT(*) n FROM dt_tape WHERE id >= ?`).get(ID_BASE) as { n: number }).n;
  uji("total baris di tabel tetap 3 (bukan 6)", total === 3, total);

  const solRow = db.prepare(`SELECT * FROM dt_tape WHERE id = ?`).get(fixtureSolanaSwap.id) as Record<string, unknown>;
  uji("wallet_akun = kolom wallet mentah (EVM meski chain solana)", solRow.wallet_akun === "0xaf0aade3250a1ea70a4fcfff15dce9f878e36cc0", solRow.wallet_akun);
  uji("wallet_chain = alamat Solana benar (peka huruf, apa adanya)", solRow.wallet_chain === "BXLEfLN8bHsQCn81rFZebcavP1JSory1XbSDoeYQxJPc", solRow.wallet_chain);
  uji("token Solana disimpan apa adanya (peka huruf)", solRow.token === "XsvNBAYkrDRNhA7wPHQfX3ZUXZyZLdnCQDfHZ56bzpg", solRow.token);
  uji("ts dikonversi ke milidetik", solRow.ts === 1790117580_000, solRow.ts);

  const rhRow = db.prepare(`SELECT * FROM dt_tape WHERE id = ?`).get(fixtureRobinhoodSwap.id) as Record<string, unknown>;
  uji("wallet_chain EVM dihuruf-kecilkan (kunciCa)", rhRow.wallet_chain === "0x56612ed804fcef43f86baed0c616d3ae9a0d0bf7", rhRow.wallet_chain);
  uji("token EVM dihuruf-kecilkan", rhRow.token === "0xddd4947010496b500abe96ab0965c38584413ba3", rhRow.token);

  const airRow = db.prepare(`SELECT * FROM dt_tape WHERE id = ?`).get(fixtureAirdrop.id) as Record<string, unknown>;
  uji("airdrop disimpan (kind='airdrop', flags_json berisi airdrop)", airRow.kind === "airdrop" && String(airRow.flags_json).includes("airdrop"), airRow);

  // -------------------------------------------------------------------------
  console.log("\n== bukuCallTick: swap+verified masuk buku_call, airdrop TIDAK jadi beli ==");
  await jalankanSampaiHabis();
  const bcSol = db.prepare(`SELECT * FROM buku_call WHERE sumber = 'degentape' AND msg_id = ?`).get(fixtureSolanaSwap.id) as Record<string, unknown> | undefined;
  uji("swap solana masuk buku_call", !!bcSol, bcSol);
  uji("aksi=sell, chain=solana, caller=zakum, jenis_caller=wallet", bcSol?.aksi === "sell" && bcSol?.chain === "solana" && bcSol?.caller === "zakum" && bcSol?.jenis_caller === "wallet", bcSol);
  uji("ca = kolom token Solana (bukan wallet EVM)", bcSol?.ca === "XsvNBAYkrDRNhA7wPHQfX3ZUXZyZLdnCQDfHZ56bzpg", bcSol?.ca);
  uji("pengirim_mentah = wallet_chain (alamat Solana benar)", bcSol?.pengirim_mentah === "BXLEfLN8bHsQCn81rFZebcavP1JSory1XbSDoeYQxJPc", bcSol?.pengirim_mentah);

  const bcRh = db.prepare(`SELECT * FROM buku_call WHERE sumber = 'degentape' AND msg_id = ?`).get(fixtureRobinhoodSwap.id) as Record<string, unknown> | undefined;
  uji("swap robinhood masuk buku_call, aksi=sell", bcRh?.aksi === "sell" && bcRh?.caller === "xbtpika", bcRh);

  const bcAir = db.prepare(`SELECT * FROM buku_call WHERE sumber = 'degentape' AND msg_id = ?`).get(fixtureAirdrop.id) as Record<string, unknown> | undefined;
  uji("airdrop TIDAK masuk buku_call (bukan beli)", bcAir === undefined, bcAir);
} finally {
  db.prepare(`DELETE FROM buku_call WHERE sumber = 'degentape' AND msg_id >= ?`).run(ID_BASE);
  db.prepare(`DELETE FROM buku_call_hasil WHERE call_id NOT IN (SELECT id FROM buku_call)`).run();
  db.prepare(`DELETE FROM dt_tape WHERE id >= ?`).run(ID_BASE);
}

// ---------------------------------------------------------------------------
console.log("\n== config: degentape baru, hanyaData.jobIzin memuat 'degentape', config lama tetap valid ==");
const cfgAktif = loadConfig();
uji("degentape default aktif=true, chains=[solana,robinhood], pollDetik=20", cfgAktif.degentape.aktif === true && JSON.stringify(cfgAktif.degentape.chains) === JSON.stringify(["solana", "robinhood"]) && cfgAktif.degentape.pollDetik === 20, cfgAktif.degentape);
uji("hanyaData.jobIzin memuat 'degentape'", cfgAktif.hanyaData.jobIzin.includes("degentape"), cfgAktif.hanyaData.jobIzin);

const rawDisk = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")) as Record<string, unknown>;
const rawLama = { ...rawDisk };
delete rawLama.degentape; // simulasikan config SEBELUM fitur ini ditambahkan
const cfgLama = ConfigSchema.parse(rawLama);
uji("config nyata TANPA kunci degentape tetap valid (default terisi)", cfgLama.degentape.aktif === true && cfgLama.degentape.pollDetik === 20, cfgLama.degentape);
uji("getConfig().degentape setelah loadConfig() bekerja", getConfig().degentape.pollDetik === 20, getConfig().degentape);

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
