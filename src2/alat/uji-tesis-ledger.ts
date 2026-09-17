// Uji Ledger Tesis (17 Sep 2026):
//   npx tsx src2/alat/uji-tesis-ledger.ts
// TANPA jaringan, TANPA LLM (jawaban model di-mock), TANPA menulis DB produksi (better-sqlite3 :memory:).
// Yang diuji: pemetaan sumber independen ("dua feed yang menyalin sumber sama = satu"), batas kepercayaan,
// aturan kartu TESIS BARU, pembaca jawaban model, pengumpul kandidat (gerbang umur 7 hari, pemicu sebutan baru,
// pengecualian umur untuk token berpendapatan fee), job label, rapor, /tesis, dan parser papan Clawrena.
import Database from "better-sqlite3";
import {
  bacaJawabanTesis, batasiKepercayaan, bolehKartu, formatKartuTesis, kelompokSumber, kumpulkanKandidat,
  labelTesisTick, raporTesis, ringkasTesis, sidikKutipan, simpanTesis, sumberIndependen,
  type Bukti, type HasilModel, type KandidatTesis,
} from "../belajar/tesisLedger.js";
import { uraiAnalytics } from "../belajar/clawrenaFee.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const bukti = (sumber: string, aktor: string, pada: number, kutipan: string): Bukti => ({ sumber, aktor, pada, kutipan, mcap: null, url: null });
const KINI = Date.UTC(2026, 8, 17, 12, 0, 0);

// ---------------------------------------------------------------------------
console.log("[1] sumber independen — dua feed yang menyalin sumber yang sama = satu");
const samaOrang = [
  bukti("x", "@YeoN__", KINI - 3600e3, "ape-ing $MI here, arc discord all using the pixel cat"),
  bukti("alert", "yeon__", KINI - 1800e3, "yeon__ beli $MI $250 di mcap $364k"),
];
harap(sumberIndependen(samaOrang) === 1, `handle yang sama lintas feed = 1 sumber (${sumberIndependen(samaOrang)})`);

const salinan = [
  bukti("x", "akunA", KINI - 3600e3, "MI is the arc community coin, sub 200k feels cheap right now"),
  bukti("alpha", "akunB", KINI - 3500e3, "MI is the arc community coin, sub 200k feels cheap right now"),
];
harap(sumberIndependen(salinan) === 1, `dua akun menyalin teks yang sama = 1 sumber (${sumberIndependen(salinan)})`);

const beda = [
  bukti("x", "socratesxbt", KINI - 7200e3, "sub 200k feels cheap for the arc community coin"),
  bukti("alert", "yeon__", KINI - 3600e3, "yeon__ beli $MI $250 di mcap $364k"),
  bukti("trending", "", KINI - 1800e3, "masuk daftar gt:trending peringkat 4"),
];
harap(sumberIndependen(beda) === 3, `tiga saksi berbeda = 3 sumber (${sumberIndependen(beda)})`);
harap(sumberIndependen([...beda, bukti("semesta", "", KINI, "masuk semesta30 (skor maks 41, 3 sumber penemuan)")]) === 4, "feed anonim berbeda dihitung terpisah");
harap(sumberIndependen([...beda, bukti("trending", "", KINI, "masuk daftar ds:profil peringkat 9")]) === 3, "dua baris dari feed yang sama tetap 1 sumber");
harap(sidikKutipan("pendek") === null, "kutipan terlalu pendek tidak dipakai untuk menyatukan sumber");
harap(kelompokSumber([]).length === 0, "bukti kosong = 0 sumber");

// ---------------------------------------------------------------------------
console.log("\n[2] kepercayaan dibatasi oleh bukti (bukan skor profit)");
harap(batasiKepercayaan("tinggi", 1) === "rendah", "1 sumber → selalu rendah");
harap(batasiKepercayaan("sedang", 1) === "rendah", "1 sumber tidak bisa sedang");
harap(batasiKepercayaan("tinggi", 2) === "sedang", "2 sumber → maksimal sedang");
harap(batasiKepercayaan("tinggi", 3) === "tinggi", "3 sumber boleh tinggi");
harap(batasiKepercayaan("rendah", 5) === "rendah", "model boleh tetap konservatif");

// ---------------------------------------------------------------------------
console.log("\n[3] aturan kartu 📜 TESIS BARU");
const dasar = { kepercayaan: "sedang", nIndependen: 2, mcap: 400_000, sudahPernah: false, kartuJamIni: 0 };
harap(bolehKartu(dasar).boleh, "kepercayaan sedang + 2 sumber + mcap $400k = kartu");
harap(!bolehKartu({ ...dasar, kepercayaan: "rendah" }).boleh, "kepercayaan rendah ditolak");
harap(!bolehKartu({ ...dasar, nIndependen: 1 }).boleh, "1 sumber independen ditolak");
harap(!bolehKartu({ ...dasar, mcap: 1_400_000 }).boleh, "mcap > $1 jt ditolak");
harap(bolehKartu({ ...dasar, mcap: 1_000_000 }).boleh, "mcap tepat $1 jt masih boleh");
harap(!bolehKartu({ ...dasar, mcap: null }).boleh, "mcap tidak terbaca ditolak");
harap(!bolehKartu({ ...dasar, sudahPernah: true }).boleh, "token yang sudah pernah dikartukan ditolak");
harap(!bolehKartu({ ...dasar, kartuJamIni: 6 }).boleh, "batas 6 kartu/jam ditegakkan");
harap(bolehKartu({ ...dasar, kartuJamIni: 5 }).boleh, "kartu ke-6 dalam satu jam masih boleh");

// ---------------------------------------------------------------------------
console.log("\n[4] pembaca jawaban model (mock, tanpa jaringan)");
const jawabanBagus = 'Ini penjelasan yang tidak diminta {"tesis":"Token komunitas Arc.","jenis":"komunitas-internal","n_sumber_independen":3,"kepercayaan":"tinggi"}';
const b4 = bacaJawabanTesis(jawabanBagus);
harap(!!b4 && b4.jenis === "komunitas-internal" && b4.kepercayaan === "tinggi" && b4.nSumberModel === 3, "JSON di tengah teks tetap terbaca");
harap(bacaJawabanTesis('{"tesis":"x","jenis":"ngawur","kepercayaan":"pasti untung"}')?.jenis === "tanpa-tesis", "jenis tak dikenal → tanpa-tesis");
harap(bacaJawabanTesis('{"tesis":"x","jenis":"ngawur","kepercayaan":"pasti untung"}')?.kepercayaan === "rendah", "kepercayaan tak dikenal → rendah");
harap(bacaJawabanTesis('{"tesis":"Fee nyata.","jenis":"pendapatan-fee/buyback","kepercayaan":"sedang"}')?.jenis === "pendapatan-fee/buyback", "jenis pendapatan-fee/buyback dikenali");
harap(bacaJawabanTesis("maaf saya tidak bisa menjawab") === null, "jawaban tanpa JSON ditolak");
harap(bacaJawabanTesis('{"jenis":"meta-tema"}') === null, "tesis kosong ditolak");

// ---------------------------------------------------------------------------
console.log("\n[5] pengumpul kandidat (DB memori)");
const DDL = [
  "CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT, symbol TEXT, first_seen_at INTEGER, last_updated_at INTEGER, pair_created_at INTEGER, price_usd REAL, mcap_usd REAL)",
  "CREATE TABLE token_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, ts INTEGER, price_usd REAL, mcap_usd REAL)",
  "CREATE TABLE x_sebut (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, handle TEXT, tweet_id TEXT, waktu INTEGER, teks TEXT, ticker_json TEXT, ca_json TEXT, chain TEXT, sumber TEXT, url TEXT)",
  "CREATE TABLE kol_alert (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, handle TEXT, arah TEXT, symbol TEXT, chain TEXT, ca TEXT, size_usd REAL, mcap_usd REAL)",
  "CREATE TABLE caller_post (id INTEGER PRIMARY KEY AUTOINCREMENT, caller TEXT, ca TEXT, chain TEXT, chat TEXT, dm_id INTEGER, pada INTEGER, ke_n INTEGER)",
  "CREATE TABLE clawrena_fee (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, mint TEXT, symbol TEXT, project_name TEXT, x_handle TEXT, peringkat INTEGER, gross_fees_sol REAL, platform_fees_sol REAL, buyback_sol REAL, buyback_usd REAL, volume_sol REAL, volume_usd REAL, volume24h_usd REAL, collections INTEGER, first_fee_at INTEGER, last_fee_at INTEGER)",
  `CREATE TABLE tesis_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, chain TEXT, ca TEXT, token_id INTEGER, symbol TEXT,
     tesis TEXT, jenis TEXT, n_sumber_independen INTEGER, kepercayaan TEXT, mcap_saat REAL, harga_saat REAL,
     bukti_json TEXT, n_bukti INTEGER, umur_jam REAL, model TEXT, backfill INTEGER DEFAULT 0, kartu INTEGER DEFAULT 0,
     puncak_6j REAL, puncak_24j REAL, puncak_72j REAL, dilabel_pada INTEGER)`,
];
const db = new Database(":memory:");
for (const d of DDL) db.prepare(d).run();

const CA_MI = "0x1e849f5960f02503939cbcbd44ab99b6dfcc4735";       // $MI di Arc (contoh pemilik)
const CA_TUA = "0x2222222222222222222222222222222222222222";      // token 30 hari
const CA_MADE = "EpXtn6xGoZ4Y45vRjiDUHSCGbBoJD5FaEqZbF98YswH1";    // $MADE, 28 hari, punya fee Clawrena
const jam = (n: number) => KINI - n * 3_600_000;
const tokenBaru = (chain: string, ca: string, sym: string, lahir: number, harga: number, mcap: number): number => {
  const r = db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at, pair_created_at, price_usd, mcap_usd) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(chain, ca, sym, lahir, KINI, lahir, harga, mcap);
  return Number(r.lastInsertRowid);
};
const idMi = tokenBaru("arc", CA_MI, "MI", jam(30), 0.0004, 400_000);
tokenBaru("bsc", CA_TUA, "TUA", KINI - 30 * 86_400_000, 0.001, 300_000);
const idMade = tokenBaru("solana", CA_MADE, "MADE", KINI - 28 * 86_400_000, 0.0007, 742_000);

db.prepare("INSERT INTO x_sebut (pada, handle, tweet_id, waktu, teks, ticker_json, ca_json, chain, sumber, url) VALUES (?,?,?,?,?,?,?,?,?,?)")
  .run(jam(2), "socratesxbt", "1", jam(2), "sub 200k feels cheap for the arc pixel cat", "[]", JSON.stringify([CA_MI]), "arc", "nitter:x", null);
db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd) VALUES (?,?,?,?,?,?,?,?)")
  .run(jam(5), "yeon__", "beli", "MI", "arc", CA_MI, 250, 364_000);
db.prepare("INSERT INTO caller_post (caller, ca, chain, chat, dm_id, pada, ke_n) VALUES (?,?,?,?,?,?,?)")
  .run("mage", CA_MI, "arc", "fomomulti", 1, jam(26), 1);
// token tua yang juga disebut → harus tersaring gerbang umur
db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd) VALUES (?,?,?,?,?,?,?,?)")
  .run(jam(1), "orangA", "beli", "TUA", "bsc", CA_TUA, 100, 300_000);

const kandidat = kumpulkanKandidat(db, KINI, { sejak: jam(6), hinggaUmurHari: 7 });
const mi = kandidat.find((k) => k.ca === CA_MI);
harap(!!mi, "token dengan sebutan baru masuk kandidat");
harap(!kandidat.some((k) => k.ca === CA_TUA), "token berumur 30 hari tersaring gerbang 7 hari");
harap(!!mi && mi.bukti.length === 3, `semua bukti 7 hari ditempelkan, termasuk yang lebih lama dari jendela pemicu (${mi?.bukti.length})`);
harap(!!mi && mi.nIndependen === 3, `socratesxbt + yeon__ + mage = 3 sumber independen (${mi?.nIndependen})`);
harap(!!mi && mi.chain === "arc" && mi.symbol === "MI", "chain & simbol terbaca dari tabel tokens");
harap(kumpulkanKandidat(db, KINI, { sejak: jam(0.5), hinggaUmurHari: 7 }).length === 0, "tanpa sebutan baru dalam jendela → tidak ada kandidat");

// pengecualian umur: token berpendapatan fee (papan Clawrena) boleh lebih tua dari 7 hari
db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd) VALUES (?,?,?,?,?,?,?,?)")
  .run(jam(1), "andri_snnn", "beli", "MADE", "solana", CA_MADE, 300, 742_000);
harap(!kumpulkanKandidat(db, KINI, { sejak: jam(6), hinggaUmurHari: 7 }).some((k) => k.ca === CA_MADE), "token 28 hari tanpa data fee tetap tersaring");
db.prepare("INSERT INTO clawrena_fee (ts, mint, symbol, project_name, x_handle, peringkat, gross_fees_sol, buyback_sol, volume24h_usd) VALUES (?,?,?,?,?,?,?,?,?)")
  .run(jam(1), CA_MADE, "MADE", "SelfMade by SP3ND", "SP3NDdotshop", 1, 1398.08, 119.17, 194_290);
const made = kumpulkanKandidat(db, KINI, { sejak: jam(6), hinggaUmurHari: 7 }).find((k) => k.ca === CA_MADE);
harap(!!made, "token berpendapatan fee dikecualikan dari gerbang umur");
harap(!!made && made.bukti.some((b) => b.sumber === "clawrena" && /fee kotor 1398 SOL/.test(b.kutipan)), "bukti papan fee ikut tercatat dengan angkanya");

// ---------------------------------------------------------------------------
console.log("\n[6] simpan baris + riwayat + label + rapor + /tesis");
const hMi: HasilModel = { tesis: "Komunitas Arc memakai kucing pixel MI sebagai lambang.", jenis: "komunitas-internal", nSumberModel: 3, kepercayaan: "tinggi" };
const id1 = simpanTesis(db, mi as KandidatTesis, hMi, { pada: jam(7), model: "uji", backfill: false, kartu: false, nIndependen: 3 });
const id2 = simpanTesis(db, { ...(mi as KandidatTesis), mcap: 900_000 }, hMi, { pada: jam(1), model: "uji", backfill: false, kartu: false, nIndependen: 4 });
harap(id2 > id1, "bukti bertambah = baris BARU, bukan menimpa");
harap((db.prepare("SELECT mcap_saat FROM tesis_ledger WHERE id = ?").get(id1) as { mcap_saat: number }).mcap_saat === 400_000, "baris lama tidak berubah");

// snapshot sesudah baris pertama: puncak 2x dalam 6 jam
const snap = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd) VALUES (?,?,?,?)");
snap.run(idMi, jam(4), 0.0006, 600_000);
snap.run(idMi, jam(3), 0.0008, 800_000);
snap.run(idMi, jam(2), 0.0005, 500_000);
labelTesisTick(db, KINI);
const baris1 = db.prepare("SELECT puncak_6j, puncak_24j, dilabel_pada FROM tesis_ledger WHERE id = ?").get(id1) as { puncak_6j: number | null; puncak_24j: number | null; dilabel_pada: number | null };
harap(!!baris1.puncak_6j && Math.abs(baris1.puncak_6j - 2) < 0.001, `puncak 6 jam sejak baris pertama = 2,00× (${baris1.puncak_6j?.toFixed(2)})`);
harap(baris1.puncak_24j === null, "puncak 24 jam belum diisi sebelum 24 jam lewat");
harap(baris1.dilabel_pada === null, "baris belum ditutup sebelum 72 jam");
harap((db.prepare("SELECT dilabel_pada FROM tesis_ledger WHERE id = ?").get(id2) as { dilabel_pada: number | null }).dilabel_pada === null, "hanya baris PERTAMA per token yang dilabel");

const rapor = raporTesis(7, db, KINI);
harap(rapor.nTotal === 1 && rapor.perJenis[0]?.kelompok === "komunitas-internal", `rapor mengelompokkan per jenis narasi (${rapor.perJenis[0]?.kelompok})`);
harap(rapor.perKepercayaan.some((x) => x.kelompok === "tinggi" && x.n === 1), "rapor mengelompokkan per kepercayaan");
harap(rapor.perJenis[0]?.x2Pct === 100, "hit ≥2× 6 jam terhitung");

const teks = ringkasTesis(10, db);
harap(teks.includes(`<code>${CA_MI}</code>`), "/tesis memuat CA penuh dalam <code>");
harap(teks.includes("bukan rekomendasi"), "/tesis memuat penegasan bukan rekomendasi");
harap(teks.includes("@socratesxbt") && teks.includes("@yeon__"), "/tesis menyebut sumbernya");

const kartu = formatKartuTesis(mi as KandidatTesis, hMi, 3);
harap(kartu.startsWith("📜 TESIS BARU"), "kartu memakai judul 📜 TESIS BARU");
harap(kartu.includes("tesis dari bukti, bukan rekomendasi"), "kartu memuat kalimat wajib");
harap(kartu.includes(CA_MI), "kartu memuat CA penuh");

// ---------------------------------------------------------------------------
console.log("\n[7] parser papan fee Clawrena (tanpa jaringan)");
const proyekUji = [{ mint: CA_MADE, symbol: "MADE", projectName: "SelfMade by SP3ND", xHandle: "SP3NDdotshop", grossFeesSol: 1398.082342, platformFeesSol: 476.69, buybackSol: 119.17, buybackUsd: 11931.8, volumeSol: 139808.2, volumeUsd: 13997754.8, volume24hUsd: 194290.11, collections: 587, firstFeeAt: "2026-08-20T01:01:51.862502", lastFeeAt: "2026-09-17T13:03:06.360744" },
  { mint: "61nBtbHTfxCJikoUQJUizYv2tKSHg2KJ3r9YsdLxpump", symbol: "PUMPRPG", projectName: "PUMP.RPG", xHandle: "pumprpg", grossFeesSol: 204.1, platformFeesSol: 70, buybackSol: 17.5, buybackUsd: 1750, volumeSol: 20410, volumeUsd: 2041000, volume24hUsd: 9372, collections: 90, firstFeeAt: "2026-08-18T00:49:36", lastFeeAt: "2026-09-17T12:00:00" }];
const potonganFlight = JSON.stringify(`25:["$","$L27",null,{"projects":${JSON.stringify(proyekUji)},"season":1}]`);
const htmlUji = `<html><body><script>self.__next_f.push([1,${potonganFlight}])</script></body></html>`;
const hasil = uraiAnalytics(htmlUji);
harap(hasil.length === 2, `dua proyek terbaca dari payload SSR (${hasil.length})`);
harap(hasil[0]?.symbol === "MADE" && hasil[0]?.grossFeesSol === 1398.082342, "angka fee kotor terbaca apa adanya");
harap(hasil[0]!.buybackSol === 119.17 && hasil[0]!.volume24hUsd === 194290.11, "buyback & volume 24 jam terbaca");
harap(typeof hasil[0]?.firstFeeAt === "number" && hasil[0]!.lastFeeAt! > hasil[0]!.firstFeeAt!, "tanggal fee menjadi ms");
harap(hasil[0]!.grossFeesSol! > hasil[1]!.grossFeesSol!, "diurutkan menurut fee kotor menurun");
harap(uraiAnalytics("<html><body>halaman berubah total</body></html>").length === 0, "halaman tanpa payload → daftar kosong (gagal-diam)");

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
