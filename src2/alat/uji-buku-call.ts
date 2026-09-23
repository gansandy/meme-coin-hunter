// UJI BUKU CALL PER CALLER — pengurai per sumber (fungsi murni) + alur DB (pertama_di_chat, penautan kartu bot
// ke pemicu manusia) + penilaian hasil dari lilin sintetis + papan caller + kompatibilitas config lama.
//   npx tsx src2/alat/uji-buku-call.ts
import fs from "node:fs";
import { ConfigSchema, getConfig, loadConfig, CONFIG_PATH } from "../config.js";
import { getDb } from "../db/database.js";
import {
  parseLeaderboardMsg, parseGgxyzRelay, isGgxyzKartu, parseGgxyzKartu, isCheckCmd, isWhaleCard, parseWhaleCard,
  pecahDari, normCaller, hitungHasilDariLilin, bukuCallTick, papanCaller, rincianCaller, CHAT_MEMEBADI,
} from "../belajar/bukuCall.js";

let lulus = 0, gagal = 0;
function uji(nama: string, ok: boolean, detail?: unknown) {
  if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail === undefined ? "" : JSON.stringify(detail)); }
}

// DB laptop mungkin sudah berisi banyak baris dm_pantau lama (kursor kv jalan sejak proses pertama) — satu tick
// dibatasi cfg.bukuCall.batch, jadi baris uji yang BARU disisipkan (id tertinggi) bisa butuh beberapa putaran
// sebelum kursor mengejarnya. Panggil sampai tidak ada lagi baris baru.
async function jalankanSampaiHabis(maksPutaran = 200): Promise<void> {
  for (let i = 0; i < maksPutaran; i++) {
    const r = await bukuCallTick();
    if (r.dmDiproses === 0 && r.kolDiproses === 0 && r.dtDiproses === 0) return;
  }
}

// ---------------------------------------------------------------------------
console.log("== pecahDari / normCaller ==");
uji("DM: dari = pengirim langsung", pecahDari("copyfomo_bot").chat === "copyfomo_bot" && pecahDari("copyfomo_bot").pengirim === null);
uji("chat dipantau: namaChat/pengirim", JSON.stringify(pecahDari("ggxyztrading/davyrbs")) === JSON.stringify({ chat: "ggxyztrading", pengirim: "davyrbs" }));
uji("normCaller: @Handle -> handle", normCaller("@Aras09l") === "aras09l");

// ---------------------------------------------------------------------------
console.log("\n== fomoleaderboardfeed ==");
const tsBase = 1789140000000;
const jual = "$CATE sell HermitTheThugg (@Aras09l)\n\nSale: $323.30\nRealized PnL: $120.00 (+59%)\nMarket cap: $42.98M\nSolana: DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263\ngmgn · fomo";
const eJual = parseLeaderboardMsg(jual);
uji("sell terurai", !!eJual, eJual);
uji("caller = hermitthethugg (NAMA TAMPILAN, bukan @handle)", eJual?.caller === "hermitthethugg", eJual?.caller);
uji("aksi sell", eJual?.aksi === "sell");
uji("chain solana + CA", eJual?.chain === "solana" && eJual?.ca === "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", [eJual?.chain, eJual?.ca]);
uji("market cap 42.98jt", eJual?.mcTeks === 42_980_000, eJual?.mcTeks);

const beli = "$CME buy solo6666 (@solo666)\n\nBought: $4,000.00\nPosition: $123,010.85\nMarket cap: $9.9M\nRobinhood: 0xe2324ff2a59f8ecba8c321c6466e59121c00e795\ngmgn · fomo";
const eBeli = parseLeaderboardMsg(beli);
uji("buy terurai, robinhood", eBeli?.aksi === "buy" && eBeli?.chain === "robinhood" && eBeli?.caller === "solo6666", eBeli);

const thesis = "$plumber thesis angery (@0xangeryy)\n\nplumber in disguise\nMarket cap: $1.53M\nBase: 0xb20000000000000000000029440a9564b59129b1\ngmgn · fomo";
const eThesis = parseLeaderboardMsg(thesis);
uji("thesis diurai (aksi thesis, BUKAN diabaikan — beda dari kolPlus)", eThesis?.aksi === "thesis" && eThesis?.caller === "angery", eThesis);

uji("pesan acak -> null", parseLeaderboardMsg("halo semua") === null);

// ---------------------------------------------------------------------------
console.log("\n== ggxyztrading ==");
const relay = "🚨 farmerbrowndefi just called $DEMO 💰 Price $0.001234 📊 FDV $234K";
const eRelay = parseGgxyzRelay(relay);
uji("relay: caller farmerbrowndefi", eRelay?.caller === "farmerbrowndefi", eRelay);
uji("relay: FDV 234000", eRelay?.mcTeks === 234_000 && eRelay?.mcJenis === "fdv", eRelay);

const kartu = "🪙 Name [$20K / +2045%] ($TICK) ⛓ ROBINHOOD\n🛡 Risk: 🟠 Caution — abnormal buyer pattern\n👥 Holders: 83 · Top 10: 49.02%";
uji("kartu ggxyz terdeteksi (Risk: + Holders:)", isGgxyzKartu(kartu));
uji("relay BUKAN kartu", !isGgxyzKartu(relay));
const pKartu = parseGgxyzKartu(kartu);
uji("label risiko: abnormal buyer pattern", pKartu.labelRisiko === "abnormal buyer pattern", pKartu.labelRisiko);
uji("chain robinhood dari kartu", pKartu.chain === "robinhood", pKartu.chain);
const kartuOk = "🪙 Name ($TICK) ⛓ SOLANA\n🛡 Risk: 🟢 OK\n👥 Holders: 500";
uji("label OK (tanpa pemisah) tetap terbaca", parseGgxyzKartu(kartuOk).labelRisiko === "ok", parseGgxyzKartu(kartuOk).labelRisiko);

// ---------------------------------------------------------------------------
console.log("\n== whale_ai_net ==");
uji("/check terdeteksi", isCheckCmd("/check 0xC57Aa24860b56eAe71E1e3e6d558D9c3F238D07c"));
uji("bukan /check", !isCheckCmd("halo /check di kalimat"));
const kartuWhale = "⚡ Powered by WhaleAI $HETH\n💵 Price $0.0000123\n📊 MCap: $11.4K";
uji("kartu WhaleAI terdeteksi", isWhaleCard(kartuWhale));
uji("MCap 11.4K terurai", parseWhaleCard(kartuWhale).mcTeks === 11_400, parseWhaleCard(kartuWhale));

// ---------------------------------------------------------------------------
console.log("\n== alur DB: pertama_di_chat + penautan kartu bot -> manusia (kasus $HETH) ==");
loadConfig();
const db = getDb();
const CA_HETH = "0xC57Aa24860b56eAe71E1e3e6d558D9c3F238D07c".toLowerCase();
const chatIdUji = "uji-whale-" + Date.now();
const msgBase = Math.floor(Date.now() / 1000) - 999_000_000; // range msg_id yang tidak akan bentrok
const padaCheck = tsBase;
try {
  db.prepare("DELETE FROM dm_pantau WHERE chat_id = ?").run(chatIdUji);
  db.prepare(
    "INSERT INTO dm_pantau (pada, dari, chat_id, msg_id, teks, ca_json) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(padaCheck, `whale_ai_net/davyrbs`, chatIdUji, msgBase + 1, "/check " + CA_HETH, JSON.stringify([CA_HETH]));
  db.prepare(
    "INSERT INTO dm_pantau (pada, dari, chat_id, msg_id, teks, ca_json) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(padaCheck + 5_000, `whale_ai_net/mymanus_assistant_bot`, chatIdUji, msgBase + 2, kartuWhale, JSON.stringify([CA_HETH]));
  await jalankanSampaiHabis();

  const baris = db.prepare("SELECT * FROM buku_call WHERE chat_id = ? ORDER BY msg_id ASC").all(chatIdUji) as Array<Record<string, unknown>>;
  uji("2 baris tersimpan (check + kartu_bot)", baris.length === 2, baris.length);
  const check = baris.find((b) => b.aksi === "check");
  const kartuBot = baris.find((b) => b.aksi === "kartu_bot");
  uji("check: caller davyrbs, pertama_di_chat=1", check?.caller === "davyrbs" && check?.pertama_di_chat === 1, check);
  uji("kartu_bot DITAUTKAN ke davyrbs (BUKAN bot sebagai caller)", kartuBot?.caller === "davyrbs" && kartuBot?.jenis_caller === "manusia", kartuBot);
  uji("CA disimpan huruf kecil (EVM)", check?.ca === CA_HETH, check?.ca);
} finally {
  db.prepare("DELETE FROM dm_pantau WHERE chat_id = ?").run(chatIdUji);
  db.prepare("DELETE FROM buku_call WHERE chat_id = ?").run(chatIdUji);
}

// grup MEMEBADI dikecualikan (perintah pemilik 23 Sep): pesan dari chat "memebadi" tidak pernah masuk buku_call
console.log("\n== memebadi dikecualikan ==");
const chatIdBadi = "uji-badi-" + Date.now();
try {
  db.prepare("DELETE FROM dm_pantau WHERE chat_id = ?").run(chatIdBadi);
  db.prepare("INSERT INTO dm_pantau (pada, dari, chat_id, msg_id, teks, ca_json) VALUES (?, ?, ?, ?, ?, ?)")
    .run(Date.now(), `${CHAT_MEMEBADI}/seseorang`, chatIdBadi, msgBase + 3, "cek token ini", JSON.stringify(["11111111111111111111111111111111"]));
  await jalankanSampaiHabis();
  const barisBadi = db.prepare("SELECT * FROM buku_call WHERE chat_id = ?").all(chatIdBadi) as unknown[];
  uji("chat memebadi tidak masuk buku_call", barisBadi.length === 0, barisBadi.length);
} finally {
  db.prepare("DELETE FROM dm_pantau WHERE chat_id = ?").run(chatIdBadi);
}

// ---------------------------------------------------------------------------
console.log("\n== hitungHasilDariLilin (kline sintetis) ==");
const t0 = 1_700_000_000_000; // waktu call (ms)
const menit = (n: number) => t0 + n * 60_000;
const cakupanOpts = { nilaiSetelahJam: 24, perbaruiSetelahJam: 72 };

// 2x dulu, lalu -50% (sentuh_min50_dulu = 0)
const lilin2xDulu = [
  { ts: (t0 - 60_000) / 1000, open: 1, high: 1, low: 1, close: 1 },
  { ts: t0 / 1000, open: 1, high: 1, low: 1, close: 1 },
  { ts: menit(10) / 1000, open: 1, high: 2.5, low: 1, close: 2 }, // 2x dulu
  { ts: menit(20) / 1000, open: 2, high: 2, low: 0.4, close: 0.5 }, // -50% belakangan
];
const h1 = hitungHasilDariLilin(lilin2xDulu, t0, t0 + 73 * 3_600_000, cakupanOpts);
uji("2x dulu: sentuh_2x=1, sentuhMin50Dulu=0", h1.sentuh2x24j === 1 && h1.sentuhMin50Dulu === 0, h1);
uji("cakupan lengkap (umur >= 72j)", h1.cakupan === "lengkap", h1.cakupan);

// -50% dulu, lalu 2x (sentuh_min50_dulu = 1)
const lilinMin50Dulu = [
  { ts: t0 / 1000, open: 1, high: 1, low: 1, close: 1 },
  { ts: menit(10) / 1000, open: 1, high: 1, low: 0.4, close: 0.45 }, // -50% dulu
  { ts: menit(20) / 1000, open: 0.45, high: 2.2, low: 0.45, close: 2 }, // 2x belakangan
];
const h2 = hitungHasilDariLilin(lilinMin50Dulu, t0, t0 + 73 * 3_600_000, cakupanOpts);
uji("-50% dulu: sentuhMin50Dulu=1", h2.sentuhMin50Dulu === 1, h2);

// ambigu: 2x dan -50% di lilin yang SAMA
const lilinAmbigu = [
  { ts: t0 / 1000, open: 1, high: 1, low: 1, close: 1 },
  { ts: menit(10) / 1000, open: 1, high: 2.1, low: 0.4, close: 1 }, // keduanya di lilin ini
];
const h3 = hitungHasilDariLilin(lilinAmbigu, t0, t0 + 73 * 3_600_000, cakupanOpts);
uji("ambigu (lilin sama): sentuhMin50Dulu = null (bukan tebakan)", h3.sentuhMin50Dulu === null, h3);

// tanpa data
const h4 = hitungHasilDariLilin([], t0, t0 + 73 * 3_600_000, cakupanOpts);
uji("tanpa data: cakupan tanpa_data, bukan 0", h4.cakupan === "tanpa_data" && h4.hargaCall === null, h4);

// harga_masuk_pengikut = harga pada call+2 menit (bukan harga_call)
const lilinPengikut = [
  { ts: t0 / 1000, open: 1, high: 1, low: 1, close: 1 },
  { ts: menit(2) / 1000, open: 1.3, high: 1.3, low: 1.3, close: 1.3 },
  { ts: menit(5) / 1000, open: 2, high: 2, low: 2, close: 2 },
];
const h5 = hitungHasilDariLilin(lilinPengikut, t0, t0 + 73 * 3_600_000, cakupanOpts);
uji("harga_call = open lilin call (1)", h5.hargaCall === 1, h5.hargaCall);
uji("harga_masuk_pengikut = open lilin +2 mnt (1.3, bukan 1 atau 2)", h5.hargaMasukPengikut === 1.3, h5.hargaMasukPengikut);

// ---------------------------------------------------------------------------
// Regresi 23 Sep (validasi vs GeckoTerminal, token Robinhood 0xdb9016…): call 07:09:54, lonjakan +33 % di lilin 07:10.
// Harga call = OPEN lilin yang MEMUAT waktu call (07:09), BUKAN lilin sesudahnya.
{
  const tc = Date.UTC(2026, 8, 23, 7, 9, 54), m0 = Date.UTC(2026, 8, 23, 7, 9) / 1000;
  const lil = [0, 1, 2, 3].map((k) => ({ ts: m0 + k * 60, open: [0.000765, 0.001015, 0.000982, 0.001003][k]!, high: 0.00105, low: 0.00073, close: [0.001015, 0.000982, 0.001003, 0.001034][k]! }));
  const hr = hitungHasilDariLilin(lil, tc, tc + 2 * 3_600_000, { nilaiSetelahJam: 1, perbaruiSetelahJam: 168 });
  uji("call di tengah menit → harga call = open lilin yang memuat call (0.000765)", hr.hargaCall === 0.000765, hr.hargaCall);
  uji("harga masuk pengikut = close lilin yang memuat call+2 mnt (07:11 → 0.001003)", hr.hargaMasukPengikut === 0.001003, hr.hargaMasukPengikut);
}

console.log("\n== hitungHasilDariLilin: jendela 7 hari (168 j), puncak di hari ke-5 ==");
const jam = (n: number) => t0 + n * 3_600_000;
// Lilin sintetis kasar (1j) menutupi 0..168j; puncak (5x) terjadi di hari ke-5 (jam 120), jauh di luar
// jendela 24j lama — kalau kode masih memotong di 72j/24j, puncak_7h akan salah/null.
const lilin7Hari = [
  { ts: t0 / 1000, open: 1, high: 1, low: 1, close: 1 },
  { ts: t0 / 1000 + 120, open: 1.3, high: 1.3, low: 1.3, close: 1.3 }, // lilin yang MEMUAT call+2 mnt → harga_masuk_pengikut = 1.3
  { ts: jam(24) / 1000, open: 1.3, high: 1.8, low: 1.2, close: 1.5 }, // puncak_24j = 1.8
  { ts: jam(72) / 1000, open: 1.5, high: 1.95, low: 1.4, close: 1.9 }, // puncak_72j = 1.95 (< 2x, belum sentuh_2x)
  { ts: jam(96) / 1000, open: 1.9, high: 1.95, low: 0.4, close: 0.5 }, // -50% dulu di jam 96
  { ts: jam(120) / 1000, open: 0.5, high: 5.0, low: 0.5, close: 4.8 }, // PUNCAK 5x di hari ke-5 (jam 120) — 2x pertama kali di sini
  { ts: jam(150) / 1000, open: 4.8, high: 4.9, low: 3.0, close: 3.5 },
  { ts: jam(168) / 1000, open: 3.5, high: 3.6, low: 3.0, close: 3.2 },
];
const h7 = hitungHasilDariLilin(lilin7Hari, t0, t0 + 169 * 3_600_000, { nilaiSetelahJam: 1, perbaruiSetelahJam: 168 });
uji("puncak_24j = 1.8x (tidak terpengaruh puncak hari-5)", h7.puncak24j === 1.8, h7.puncak24j);
uji("puncak_72j = 1.95x (tidak terpengaruh puncak hari-5)", h7.puncak72j === 1.95, h7.puncak72j);
uji("puncak_7h = 5.0x (menangkap puncak di hari ke-5, DI LUAR jendela 24j/72j)", h7.puncak7h === 5.0, h7.puncak7h);
uji("ret_7h = 4.0 (5x - 1)", h7.ret7h === 4.0, h7.ret7h);
uji("kelipatan_pengikut_7h = puncak(5.0)/harga_masuk_pengikut(1.3)", Math.abs((h7.kelipatanPengikut7h ?? 0) - 5.0 / 1.3) < 1e-9, h7.kelipatanPengikut7h);
uji("waktu_ke_puncak_7h_jam = 120 (jam call+120)", h7.waktuKePuncak7hJam === 120, h7.waktuKePuncak7hJam);
uji("sentuh_2x_7h = 1", h7.sentuh2x7h === 1, h7.sentuh2x7h);
uji("sentuh_min50_dulu_7h = 1 (-50% di jam 96 sebelum 2x/5x di jam 120)", h7.sentuhMin50Dulu7h === 1, h7.sentuhMin50Dulu7h);
uji("cakupan = lengkap (umur >= 168j)", h7.cakupan === "lengkap", h7.cakupan);

// umur belum 168 j → cakupan parsial meski sudah lewat 72 j (aturan baru: "lengkap" baru sesudah 168 j)
const h7Parsial = hitungHasilDariLilin(lilin7Hari, t0, t0 + 100 * 3_600_000, { nilaiSetelahJam: 1, perbaruiSetelahJam: 168 });
uji("umur 100 j (< 168 j): cakupan parsial, BUKAN lengkap", h7Parsial.cakupan === "parsial", h7Parsial.cakupan);

// ---------------------------------------------------------------------------
console.log("\n== papanCaller: tanpa 3 terbaik ==");
const sumberUji = "uji_papan_" + Date.now();
const callerUji = "ujicaller" + Date.now();
try {
  const insBc = db.prepare(
    `INSERT INTO buku_call (sumber, chat_id, msg_id, pengirim_mentah, caller, jenis_caller, aksi, chain, ca, pada, pertama_di_chat, pertama_global)
     VALUES (?, NULL, ?, ?, ?, 'manusia', 'call', 'solana', ?, ?, 1, 1)`,
  );
  const insHasil = db.prepare(`INSERT INTO buku_call_hasil (call_id, dinilai_pada, kelipatan_pengikut_24j, puncak_24j, sentuh_min50_dulu, cakupan) VALUES (?, ?, ?, ?, ?, 'lengkap')`);
  const kelipatanUji = [10, 8, 6, 1.5, 1.2]; // 5 call, 3 terbaik = 10,8,6 ; sisanya (tanpa 3 terbaik) = median(1.5,1.2)=1.35
  const now = Date.now();
  kelipatanUji.forEach((kk, i) => {
    const ca = `ujitoken${i}${"1".repeat(20)}`;
    const r = insBc.run(sumberUji, 5000 + i, callerUji, callerUji, ca, now - 48 * 3_600_000 - i * 60_000); // papan hanya menghitung call >= 24 j
    insHasil.run(Number(r.lastInsertRowid), now, kk, kk, kk >= 2 ? 1 : 0);
  });
  const papan = papanCaller({ sejakHari: 3650, minCall: 5 });
  const barisUji = papan.find((b) => b.caller === callerUji && b.sumber === sumberUji);
  uji("caller uji muncul di papan (n=5)", barisUji?.nCall === 5, barisUji);
  uji("median tanpa 3 terbaik = 1.35 (median dari 1.5 & 1.2)", barisUji?.medianTanpa3Terbaik === 1.35, barisUji?.medianTanpa3Terbaik);
  uji("median kelipatan_pengikut_24j = 6 (median penuh 5 nilai)", barisUji?.medianKelipatanPengikut24j === 6, barisUji?.medianKelipatanPengikut24j);

  const rincian = rincianCaller(callerUji, { sejakHari: 3650 });
  uji("rincianCaller mengembalikan 5 baris", rincian.length === 5, rincian.length);
} finally {
  db.prepare("DELETE FROM buku_call_hasil WHERE call_id IN (SELECT id FROM buku_call WHERE sumber = ?)").run(sumberUji);
  db.prepare("DELETE FROM buku_call WHERE sumber = ?").run(sumberUji);
}

// ---------------------------------------------------------------------------
// PENTING: skema ini TIDAK menerima ConfigSchema.parse({}) — kebanyakan objek top-level (dashboard, sumberData,
// dst.) hanya punya default per-FIELD, bukan default di level objek, jadi kuncinya sendiri wajib ada di input.
// "config lama valid" yang sah adalah: config NYATA di disk (config/config.json, sudah dipakai produksi, TIDAK
// punya kunci "bukuCall") tetap lolos ConfigSchema.parse() dan mendapat default bukuCall — karena field itu yang
// SENGAJA diberi default di level objek (lihat config.ts: `.default({ aktif: true, ... })`).
console.log("\n== config: bukuCall & hanyaData.jobIzin baru, config lama tetap valid ==");
const cfgAktif = loadConfig();
uji("bukuCall default aktif=true, batch=2000", cfgAktif.bukuCall.aktif === true && cfgAktif.bukuCall.batch === 2000, cfgAktif.bukuCall);
uji("hanyaData.jobIzin default (config baru) memuat buku-call & buku-call-hasil", cfgAktif.hanyaData.jobIzin.includes("buku-call") && cfgAktif.hanyaData.jobIzin.includes("buku-call-hasil"), cfgAktif.hanyaData.jobIzin);

const rawDisk = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")) as Record<string, unknown>;
const rawLama = { ...rawDisk };
delete rawLama.bukuCall; // simulasikan config SEBELUM migrasi ini ditambahkan
const cfgLama = ConfigSchema.parse(rawLama);
uji("config nyata TANPA kunci bukuCall tetap valid (default terisi)", cfgLama.bukuCall.aktif === true && cfgLama.bukuCall.jedaGmgnMs === 1_500, cfgLama.bukuCall);
uji("kunci hanyaData yang sudah ada di config nyata tidak berubah bentuknya", Array.isArray(cfgLama.hanyaData.jobIzin), cfgLama.hanyaData.jobIzin);
uji("getConfig().bukuCall setelah loadConfig() bekerja", getConfig().bukuCall.jedaGmgnMs === 1_500, getConfig().bukuCall);

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
