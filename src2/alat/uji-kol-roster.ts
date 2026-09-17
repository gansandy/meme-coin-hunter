// UJI SINTETIS ROSTER KOL (17 Sep 2026) — TANPA jaringan, TANPA hunter.db (DB memori).
//   npx tsx src2/alat/uji-kol-roster.ts
//
// Yang diuji adalah PERILAKU yang bisa salah diam-diam, bukan rumus yang mengulang dirinya:
//   A. Pemetaan handle: bentuk handle X, normalisasi, handle pemilik selalu masuk, wallet & chain fokus ikut.
//   B. fomoscan: tautan x.com resmi MEMINDAHKAN baris ke handle X yang berbeda dari handle Fomo (dan wallet ikut).
//   C. Pembungkus posting → call: parser kolCall dipakai apa adanya (zona & jenis ikut), bukan parser kedua.
//   D. Penilaian call: call <24 jam tidak dinilai, ticker ambigu ditolak, puncak/rug dari jalur harga.
//   E. Ambang ≥5 call: 4 call sempurna tetap "belum dinilai" (bukan "valid", bukan "jelek"); 5 call jelek ditolak.
//   F. Kolom alert copyfomo TERPISAH: alert hebat tidak pernah menaikkan status handle tanpa call.
//   G. Simpan → baca kembali: nilai bulat kembali utuh, handle ganda tidak menggandakan baris.
//   H. Jenis main (perintah pemilik): horizon dari jam-ke-puncak, tier mcap, drawdown setelah zona, dan
//      VONIS DI HORIZON SENDIRI — KOL mingguan tidak boleh gugur hanya karena 24 jam pertamanya sepi.
import Database from "better-sqlite3";
import {
  AMBANG_BAKU, bacaRoster, callDariPosting, ekstrakTwitterFomoscan, handleSah, handleValid,
  hitAlert, horizonDari, kumpulkanKandidat, labelJenisMain, nilaiCall, normHandle, simpanRoster,
  susunRoster, tierDari, vonis,
  type CallX,
} from "../belajar/kolRoster.js";

let lulus = 0, gagal = 0;
function cek(nama: string, kondisi: boolean, detail = ""): void {
  if (kondisi) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? " — " + detail : ""}`); }
}

const JAM = 3_600_000, HARI = 86_400_000;
const NOW = 1_789_600_000_000;

// --------------------------------------------------------------------------
// DB memori: hanya tabel yang benar-benar dibaca modul.
// --------------------------------------------------------------------------
const SKEMA = [
  "CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  "CREATE TABLE fomo_wallet (handle TEXT, chain TEXT, wallet TEXT, hits INTEGER)",
  "CREATE TABLE kol_fomo (handle TEXT, chain TEXT, wallet TEXT, aktif INTEGER DEFAULT 1)",
  "CREATE TABLE sumber_china (handle TEXT, chain TEXT, wallet TEXT)",
  "CREATE TABLE x_sebut (handle TEXT, tweet_id TEXT, waktu INTEGER, teks TEXT)",
  "CREATE TABLE kol_alert (handle TEXT, arah TEXT, chain TEXT, ca TEXT, harga REAL, pada INTEGER)",
  "CREATE TABLE tokens (id INTEGER PRIMARY KEY, chain TEXT, address TEXT, symbol TEXT, last_updated_at INTEGER)",
  "CREATE TABLE token_snapshots (token_id INTEGER, ts INTEGER, price_usd REAL, mcap_usd REAL)",
  "CREATE TABLE mikro_token (token_id INTEGER, ts INTEGER, harga REAL)",
  `CREATE TABLE kol_roster (
    id INTEGER PRIMARY KEY AUTOINCREMENT, handle_x TEXT NOT NULL, handle_fomo TEXT,
    wallet_json TEXT NOT NULL DEFAULT '{}', chain TEXT, sumber TEXT NOT NULL,
    x_terkonfirmasi INTEGER NOT NULL DEFAULT 0, n_call INTEGER NOT NULL DEFAULT 0,
    hit24 REAL, hit72 REAL, rug7 REAL, puncak_med REAL,
    n_zona INTEGER NOT NULL DEFAULT 0, n_zona_sentuh INTEGER NOT NULL DEFAULT 0,
    horizon TEXT, jam_puncak_med REAL, jam_2x_med REAL, hit_horizon REAL, hit7h REAL,
    tier_mcap TEXT, mcap_med REAL, dd_med REAL, n_rencana INTEGER NOT NULL DEFAULT 0,
    n_alert INTEGER NOT NULL DEFAULT 0, alert_hit18 REAL,
    status TEXT NOT NULL DEFAULT 'belum', alasan TEXT, pertama INTEGER NOT NULL, diperbarui INTEGER NOT NULL)`,
  "CREATE UNIQUE INDEX uq_kol_roster ON kol_roster(handle_x)",
];

function dbUji(): Database.Database {
  const db = new Database(":memory:");
  for (const s of SKEMA) db.prepare(s).run();
  return db;
}

/** Token sintetis dengan jalur harga: harga0 pada t0, lalu puncak `kali` dan dasar `dasar` (rasio terhadap harga0). */
function tokenJalur(db: Database.Database, id: number, chain: string, ca: string, symbol: string, t0: number, harga0: number, kali: number, dasar: number, mcap0 = 1_000_000, jamPuncak = 3, jamDasar = 120): void {
  db.prepare("INSERT INTO tokens (id, chain, address, symbol, last_updated_at) VALUES (?, ?, ?, ?, ?)").run(id, chain, ca, symbol, NOW);
  db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd) VALUES (?, ?, ?, ?)").run(id, t0 - 60_000, harga0, mcap0);
  db.prepare("INSERT INTO mikro_token (token_id, ts, harga) VALUES (?, ?, ?)").run(id, t0 + jamPuncak * JAM, harga0 * kali);
  db.prepare("INSERT INTO mikro_token (token_id, ts, harga) VALUES (?, ?, ?)").run(id, t0 + jamDasar * JAM, harga0 * dasar);
}

const call = (x: Partial<CallX> & { waktu: number }): CallX => ({
  handle: "uji", tweetId: "1", teks: "", ticker: [], ca: [], chain: null, jenis: "sebut", zona: null, ...x,
});

// ==========================================================================
console.log("\nA. Pemetaan handle & kandidat");
{
  cek("normHandle membuang @, KANDIDAT:, spasi, besar-kecil", normHandle("  @KANDIDAT:FrankDeGods ") === "frankdegods");
  cek("handle X tak sah ditolak (titik, spasi, >20)", !handleSah("frank.degods") && !handleSah("frank degods") && !handleSah("a".repeat(21)));

  const db = dbUji();
  db.prepare("INSERT INTO kv (key, value) VALUES ('trader_inti', ?)").run(JSON.stringify(["Binkieee", "rugdalio"]));
  db.prepare("INSERT INTO fomo_wallet VALUES (?,?,?,?)").run("Binkieee", "bsc", "0xaaa", 11);
  db.prepare("INSERT INTO fomo_wallet VALUES (?,?,?,?)").run("Binkieee", "solana", "SoLaaa", 3);
  db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("econoar", "t1", NOW - JAM, "gm @magersih and @magersih again");
  const k = kumpulkanKandidat(db, NOW);

  cek("handle pemilik selalu masuk walau tanpa jejak DB", k.has("lordjewawut") && k.has("socratesxbt") && k.has("talonxbt"));
  cek("handle Fomo masuk dengan wallet per chain", Object.keys(k.get("binkieee")?.wallet ?? {}).length === 2);
  cek("chain fokus = chain dengan bukti terbanyak", k.get("binkieee")?.chain === "bsc");
  cek("penulis timeline x_sebut jadi kandidat", k.get("econoar")?.sumber.has("x_sebut") === true);
  cek("di-mention ≥2× jadi kandidat", k.get("magersih")?.sumber.has("x_sebut") === true);
  cek("trader_inti tanpa wallet tetap masuk", k.get("rugdalio")?.sumber.has("fomo") === true);
  db.close();
}

// ==========================================================================
console.log("\nB. fomoscan: tautan X resmi");
{
  cek("bentuk ter-escape di HTML terbaca", ekstrakTwitterFomoscan('x:\\"twitter\\":\\"https://x.com/frankdegods\\",\\"fomoCreatedAt\\"') === "frankdegods");
  cek("bentuk JSON polos terbaca", ekstrakTwitterFomoscan('{"twitter":"https://twitter.com/Some_One","x":1}') === "some_one");
  cek("profil tanpa X → null", ekstrakTwitterFomoscan('\\"twitter\\":null,\\"fomoCreatedAt\\"') === null);

  const db = dbUji();
  db.prepare("INSERT INTO fomo_wallet VALUES (?,?,?,?)").run("kucing123", "bsc", "0xbbb", 7);
  const baris = susunRoster(14, db, NOW, new Map([["kucing123", "realcatguy"]]));
  const pindah = baris.find((b) => b.handleX === "realcatguy");
  cek("baris pindah ke handle X resmi", !!pindah && !baris.some((b) => b.handleX === "kucing123"));
  cek("handle Fomo tetap tercatat setelah pindah", pindah?.handleFomo === "kucing123");
  cek("wallet ikut pindah", pindah?.wallet["bsc"] === "0xbbb");
  cek("tautan resmi = X terkonfirmasi walau timeline belum terbaca", pindah?.xTerkonfirmasi === true);
  db.close();
}

// ==========================================================================
console.log("\nC. Pembungkus posting → call (parser dipinjam dari kolCall)");
{
  cek("tweet tanpa ticker/CA bukan call", callDariPosting("gm everyone, great day", "x", "1", NOW) === null);
  const c = callDariPosting("$PEPE ane nunggu di 3.5m - 2m", "X", "9", NOW);
  cek("call membawa handle ternormalisasi + ticker", c?.handle === "x" && c.ticker.includes("PEPE"));
  cek("zona rencana ikut dari kolCall (mcap)", c?.zona?.satuan === "mcap" && c.zona.hi === 3_500_000 && c.zona.lo === 2_000_000, JSON.stringify(c));
  cek("jenis posting ikut terbawa", c?.jenis === "rencana", c?.jenis);
  cek("cashtag bursa/quote dibuang", callDariPosting("$BTC $ETH to the moon", "x", "1", NOW) === null);
  const tanpaZona = callDariPosting("$PEPE cakep nih", "x", "2", NOW);
  cek("sebutan biasa: tetap call, tanpa zona", tanpaZona !== null && tanpaZona.zona === null);
  const ca = callDariPosting(`beli ${"0x" + "a".repeat(40)} sekarang`, "x", "3", NOW);
  cek("CA EVM terbaca sebagai call", ca?.ca[0] === "0x" + "a".repeat(40));
}

// ==========================================================================
console.log("\nD. Penilaian satu call terhadap jalur harga");
{
  const db = dbUji();
  const t0 = NOW - 8 * HARI;
  tokenJalur(db, 1, "bsc", "0xtoken1", "AAA", t0, 1e-6, 3.0, 0.5);          // 3× lalu turun setengah
  tokenJalur(db, 2, "bsc", "0xtoken2", "BBB", t0, 1e-6, 1.2, 0.05);         // gagal + rug
  db.prepare("INSERT INTO tokens (id, chain, address, symbol, last_updated_at) VALUES (3,'solana','SoAmbigu','AAA',?)").run(NOW);

  const r1 = nilaiCall(call({ waktu: t0, ca: ["0xtoken1"] }), db, NOW);
  cek("hit24 saat puncak ≥2×", r1?.hit24 === true && Math.abs((r1.puncak ?? 0) - 3) < 1e-9);
  cek("bukan rug saat dasar 7 hari −50 %", r1?.rug7 === false);
  const r2 = nilaiCall(call({ waktu: t0, ca: ["0xtoken2"] }), db, NOW);
  cek("rug7 saat dasar 7 hari ≤ −90 %", r2?.rug7 === true && r2.hit24 === false);

  cek("call <24 jam belum dinilai", nilaiCall(call({ waktu: NOW - 2 * JAM, ca: ["0xtoken1"] }), db, NOW) === null);
  cek("CA asing → tidak terverifikasi (bukan dihitung 0)", nilaiCall(call({ waktu: t0, ca: ["0xentahapa"] }), db, NOW) === null);
  cek("ticker ambigu (2 token 'AAA') ditolak", nilaiCall(call({ waktu: t0, ticker: ["AAA"] }), db, NOW) === null);
  cek("ticker unik dipercaya", nilaiCall(call({ waktu: t0, ticker: ["BBB"] }), db, NOW)?.rug7 === true);

  const zHarga = nilaiCall(call({ waktu: t0, ca: ["0xtoken1"], zona: { lo: 0.9e-6, hi: 1.1e-6, satuan: "harga" } }), db, NOW);
  cek("zona harga tersentuh saat dasar 24 jam masuk zona", zHarga?.zonaSentuh === true);
  const zJauh = nilaiCall(call({ waktu: t0, ca: ["0xtoken1"], zona: { lo: 1e-9, hi: 2e-9, satuan: "harga" } }), db, NOW);
  cek("zona jauh di bawah tidak tersentuh", zJauh?.zonaSentuh === false);
  cek("tanpa zona → zonaSentuh null (tidak dihitung salah)", nilaiCall(call({ waktu: t0, ca: ["0xtoken1"] }), db, NOW)?.zonaSentuh === null);
  db.close();
}

// ==========================================================================
console.log("\nE. Ambang ≥5 call & vonis");
{
  const A = AMBANG_BAKU;
  cek("X belum terkonfirmasi → belum dinilai", vonis({ nCall: 9, hit24: 1, rug7: 0, xTerkonfirmasi: false }, false, A).status === "belum");
  const empat = vonis({ nCall: 4, hit24: 1, rug7: 0, xTerkonfirmasi: true }, false, A);
  cek("4 call sempurna tetap 'belum dinilai'", empat.status === "belum" && /butuh ≥5/.test(empat.alasan));
  cek("5 call bagus → valid", vonis({ nCall: 5, hit24: 0.6, rug7: 0.2, xTerkonfirmasi: true }, false, A).status === "valid");
  cek("rug mayoritas → ditolak", vonis({ nCall: 8, hit24: 0.9, rug7: 0.8, xTerkonfirmasi: true }, false, A).status === "ditolak");
  cek("hit24 di bawah ambang → ditolak", vonis({ nCall: 8, hit24: 0.1, rug7: 0, xTerkonfirmasi: true }, false, A).status === "ditolak");
  cek("diblokir pemilik → ditolak tanpa melihat angka", vonis({ nCall: 99, hit24: 1, rug7: 0, xTerkonfirmasi: true }, true, A).status === "ditolak");
  cek("nCall 0 tidak pernah 'ditolak' karena angka", vonis({ nCall: 0, hit24: null, rug7: null, xTerkonfirmasi: true }, false, A).status === "belum");

  // jalur penuh: 5 call terverifikasi dari x_sebut → status berubah
  const db = dbUji();
  const t0 = NOW - 9 * HARI;
  for (let i = 0; i < 5; i++) {
    const ca = `0x${String(i + 1).repeat(40)}`;                 // alamat EVM sah (40 hex) supaya parser CA benar-benar bekerja
    tokenJalur(db, 10 + i, "bsc", ca, `R${i}`, t0 + i * JAM, 1e-6, 4, 0.6);
    db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("goodcaller", `t${i}`, t0 + i * JAM, `aping ${ca} hard`);
  }
  const b = susunRoster(14, db, NOW).find((x) => x.handleX === "goodcaller");
  cek("5 call terverifikasi dari x_sebut → valid", b?.status === "valid" && b.nCall === 5, JSON.stringify(b));
  cek("hit24 100 % terhitung", b?.hit24 === 1);
  simpanRoster(susunRoster(14, db, NOW), db, NOW);
  cek("handleValid hanya mengembalikan yang valid", handleValid(db).join() === "goodcaller");
  db.close();
}

// ==========================================================================
console.log("\nF. Kolom alert copyfomo TERPISAH");
{
  const db = dbUji();
  const t0 = NOW - 6 * HARI;
  tokenJalur(db, 20, "bsc", "0xalert1", "AL1", t0, 1e-6, 5, 0.9);
  tokenJalur(db, 21, "bsc", "0xalert2", "AL2", t0, 1e-6, 1.1, 0.9);
  db.prepare("INSERT INTO kol_alert VALUES ('AlertGuy','beli','bsc','0xalert1',?,?)").run(1e-6, t0);
  db.prepare("INSERT INTO kol_alert VALUES ('AlertGuy','beli','bsc','0xalert1',?,?)").run(1e-6, t0 + JAM); // ulangan token sama
  db.prepare("INSERT INTO kol_alert VALUES ('AlertGuy','beli','bsc','0xalert2',?,?)").run(1e-6, t0);
  db.prepare("INSERT INTO kol_alert VALUES ('AlertGuy','jual','bsc','0xalert1',?,?)").run(1e-6, t0);       // jual diabaikan
  const a = hitAlert(14, db, NOW).get("alertguy");
  cek("batas CPU dihormati: maks 1 pasangan → n = 1", hitAlert(14, db, NOW, 1).get("alertguy")?.n === 1);
  cek("alert pertama handle×token saja (ulangan tidak dihitung)", a?.n === 2, JSON.stringify(a));
  cek("alert_hit18 = 1 dari 2", Math.abs((a?.hit18 ?? 0) - 0.5) < 1e-9);

  db.prepare("INSERT INTO fomo_wallet VALUES ('AlertGuy','bsc','0xccc',5)").run();
  const b = susunRoster(14, db, NOW).find((x) => x.handleX === "alertguy");
  cek("alert bagus TIDAK menaikkan status tanpa call X", b?.status === "belum" && b.nCall === 0);
  cek("alert tetap tercatat di kolomnya sendiri", b?.nAlert === 2 && b.alertHit18 === 0.5);
  db.close();
}

// ==========================================================================
console.log("\nG. Simpan → baca kembali");
{
  const db = dbUji();
  db.prepare("INSERT INTO fomo_wallet VALUES ('Dua','bsc','0xd1',4)").run();
  db.prepare("INSERT INTO fomo_wallet VALUES ('dua','solana','SoD1',9)").run();      // handle sama, beda kapital
  const baris = susunRoster(14, db, NOW);
  simpanRoster(baris, db, NOW);
  simpanRoster(baris, db, NOW + 1000);                                               // jalan kedua tidak menggandakan
  const n = (db.prepare("SELECT COUNT(*) c FROM kol_roster WHERE handle_x = 'dua'").get() as { c: number }).c;
  cek("handle beda kapital = satu baris", n === 1);
  const b = bacaRoster(db).find((x) => x.handleX === "dua");
  cek("wallet dua chain bulat kembali", b?.wallet["bsc"] === "0xd1" && b.wallet["solana"] === "SoD1");
  cek("chain fokus = solana (hits 9 > 4)", b?.chain === "solana");
  cek("sumber bulat kembali sebagai daftar", (b?.sumber.length ?? 0) >= 1 && b!.sumber.includes("fomo"));
  cek("status tersimpan apa adanya", b?.status === "belum");
  db.close();
}

// ==========================================================================
console.log("\nH. Jenis main: horizon, tier mcap, drawdown, vonis per horizon");
{
  cek("horizon harian ≤24 j", horizonDari(9) === "harian" && horizonDari(24) === "harian");
  cek("horizon mingguan ≤7 hari", horizonDari(25) === "mingguan" && horizonDari(168) === "mingguan");
  cek("horizon bulanan >7 hari", horizonDari(200) === "bulanan");
  cek("horizon tak diketahui bila sampel kurang", horizonDari(null) === null);
  cek("tier mcap sesuai batas pemilik", tierDari(80_000) === "mikro" && tierDari(500_000) === "kecil" && tierDari(4e6) === "menengah" && tierDari(2e7) === "besar");
  cek("tier null bila mcap tak diketahui", tierDari(null) === null && tierDari(0) === null);
  cek("label kartu memuat horizon + tier + dd + chain",
    labelJenisMain({ horizon: "harian", tierMcap: "mikro", mcapMed: 80_000, ddMed: 0.38, chain: "bsc" }) === "harian · mikro <$100k · dd setelah zona −38 % · bsc");

  const db = dbUji();
  const t0 = NOW - 12 * HARI;
  // token yang puncaknya baru datang di hari ke-4 → KOL ini "mingguan", bukan "harian"
  for (let i = 0; i < 5; i++) {
    const ca = `0x${String(i + 1).repeat(39)}b`;
    tokenJalur(db, 30 + i, "bsc", ca, `M${i}`, t0 + i * JAM, 1e-6, 4, 0.7, 250_000, 96, 150);
    db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("slowcaller", `m${i}`, t0 + i * JAM, `narasi panjang, ane nunggu di 300k - 250k ${ca}, tahan sampai matang`);
  }
  const b = susunRoster(14, db, NOW).find((x) => x.handleX === "slowcaller");
  cek("horizon mingguan terbaca dari jam ke puncak", b?.horizon === "mingguan", JSON.stringify({ h: b?.horizon, j: b?.jamPuncakMed }));
  cek("24 jam pertama sepi (hit24 = 0)", b?.hit24 === 0);
  cek("hit 7 hari penuh (hit7h = 1)", b?.hit7h === 1);
  cek("vonis memakai horizon sendiri → valid, bukan ditolak", b?.status === "valid", b?.alasan);
  cek("alasan menyebut jendela 7 hari", /≥2×\/7 h/.test(b?.alasan ?? ""), b?.alasan);
  cek("tier mcap dari median mcap saat posting", b?.tierMcap === "kecil" && b.mcapMed === 250_000);
  cek("posting bergaya rencana+zona dihitung", (b?.nRencana ?? 0) === 5);
  cek("zona tersentuh tercatat", (b?.nZona ?? 0) === 5 && (b?.nZonaSentuh ?? 0) === 5);
  cek("drawdown setelah zona tersentuh terukur", b?.ddMed !== null && Math.abs((b?.ddMed ?? 0) - 0.3) < 1e-6, String(b?.ddMed));
  cek("simpan → baca kembali mempertahankan horizon & tier",
    (simpanRoster(susunRoster(14, db, NOW), db, NOW), bacaRoster(db).find((x) => x.handleX === "slowcaller")?.horizon) === "mingguan");

  // KOL harian: puncak di jam ke-3, dinilai pada 24 jam
  const t1 = NOW - 10 * HARI;
  for (let i = 0; i < 5; i++) {
    const ca = `0x${String(i + 1).repeat(39)}c`;
    tokenJalur(db, 40 + i, "bsc", ca, `H${i}`, t1 + i * JAM, 1e-6, 3, 0.7, 50_000, 3, 100);
    db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("fastcaller", `h${i}`, t1 + i * JAM, `aping ${ca}`);
  }
  const f = susunRoster(14, db, NOW).find((x) => x.handleX === "fastcaller");
  cek("horizon harian terbaca", f?.horizon === "harian", JSON.stringify({ h: f?.horizon, j: f?.jamPuncakMed }));
  cek("KOL harian dinilai pada 24 jam", f?.hitHorizon === f?.hit24 && f?.status === "valid", f?.alasan);
  cek("tier mikro terbaca", f?.tierMcap === "mikro");
  cek("tanpa zona: dd tetap null (tidak dikarang)", f?.ddMed === null);
  db.close();
}

console.log(`\n${gagal === 0 ? "SEMUA LULUS" : "ADA YANG GAGAL"}: ${lulus} lulus, ${gagal} gagal\n`);
process.exit(gagal === 0 ? 0 : 1);
