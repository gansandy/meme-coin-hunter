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
//   I. Resolusi sebutan tersimpan (kol_sebut_resolusi): ticker kembar yang sudah diputus dipakai apa adanya,
//      baris ber-`ambigu` TIDAK dipakai, dan jalur harga boleh datang dari harga_backfill dengan LABEL.
//   J. Horizon belum terbaca: handle TIDAK boleh ditolak dengan penggaris 24 jam — kecuali call-nya sudah
//      matang penuh (30 hari) dan tetap jarang ≥2×.
//
// KOREKSI ASISTEN PM (18 Sep 2026) — empat bagian baru, semuanya menguji cara lama untuk berbohong:
//   K. MATURITAS: call yang jendelanya belum lewat masuk `pending`, TIDAK PERNAH masuk penyebut; call pending
//      yang kebetulan sudah 2× juga tidak masuk pembilang; rug pun butuh jendela 7 hari yang lengkap.
//   L. HORIZON TANPA HINDSIGHT: dari rencana tertulis ("scalp"/"tahan"), atau dari histori call SEBELUMNYA yang
//      puncaknya sudah terjadi — puncak call yang sedang dinilai tidak boleh menentukan penggarisnya sendiri.
//   M. RETROSPECTIVE BUKAN CALL: "$X udah 10× dari call ane" tidak masuk n_call mana pun.
//   N. IDENTITAS DUA BENDERA: timeline terbaca (`xAda`) ≠ tautan lintas-platform terbukti (`identitasTerverifikasi`).
import Database from "better-sqlite3";
import {
  AMBANG_BAKU, bacaRoster, callDariPosting, cariToken, ekstrakTwitterFomoscan, handleSah, handleValid,
  hitAlert, horizonDari, horizonDariHistori, kumpulkanKandidat, labelJenisMain, nilaiCall, normHandle,
  simpanRoster, susunRoster, tierDari, vonis,
  type CallX, type DasarVonis,
} from "../belajar/kolRoster.js";
import { horizonDariRencana, kelasDariPosting } from "../belajar/kolCall.js";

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
  "CREATE TABLE tokens (id INTEGER PRIMARY KEY, chain TEXT, address TEXT, symbol TEXT, last_updated_at INTEGER, price_usd REAL, mcap_usd REAL)",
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
    n_call_backfill INTEGER NOT NULL DEFAULT 0,
    n_alert INTEGER NOT NULL DEFAULT 0, alert_hit18 REAL,
    status TEXT NOT NULL DEFAULT 'belum', alasan TEXT, pertama INTEGER NOT NULL, diperbarui INTEGER NOT NULL,
    -- migrasi 078 (maturitas, horizon tanpa hindsight, identitas dua bendera)
    x_ada INTEGER NOT NULL DEFAULT 0, identitas_verif INTEGER NOT NULL DEFAULT 0, identitas_sumber TEXT,
    horizon_sumber TEXT, hit30h REAL, n_call_prospektif INTEGER NOT NULL DEFAULT 0,
    n_retrospektif INTEGER NOT NULL DEFAULT 0,
    n_eligible24 INTEGER NOT NULL DEFAULT 0, n_eligible7d INTEGER NOT NULL DEFAULT 0,
    n_eligible30d INTEGER NOT NULL DEFAULT 0, n_pending24 INTEGER NOT NULL DEFAULT 0,
    n_pending7d INTEGER NOT NULL DEFAULT 0, n_pending30d INTEGER NOT NULL DEFAULT 0,
    n_eligible_horizon INTEGER NOT NULL DEFAULT 0, n_pending_horizon INTEGER NOT NULL DEFAULT 0,
    hit_horizon_prospektif REAL, n_eligible_horizon_pro INTEGER NOT NULL DEFAULT 0,
    n_eligible_rug INTEGER NOT NULL DEFAULT 0, kelas_json TEXT NOT NULL DEFAULT '{}')`,
  "CREATE UNIQUE INDEX uq_kol_roster ON kol_roster(handle_x)",
  `CREATE TABLE harga_backfill (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, chain TEXT NOT NULL, ca TEXT NOT NULL,
    pool TEXT, ts INTEGER NOT NULL, harga REAL NOT NULL, tinggi REAL, rendah REAL, volume REAL, sumber TEXT NOT NULL,
    diambil_pada INTEGER NOT NULL)`,
  `CREATE TABLE kol_sebut_resolusi (id INTEGER PRIMARY KEY AUTOINCREMENT, handle TEXT NOT NULL, tweet_id TEXT NOT NULL,
    ticker TEXT NOT NULL DEFAULT '', ca_disebut TEXT, waktu INTEGER NOT NULL, chain TEXT, ca TEXT, token_id INTEGER,
    symbol TEXT, ambigu INTEGER NOT NULL DEFAULT 0, jalur TEXT NOT NULL, sebab TEXT,
    kandidat_json TEXT NOT NULL DEFAULT '[]', pada INTEGER NOT NULL)`,
  "CREATE UNIQUE INDEX uq_kol_sebut_resolusi ON kol_sebut_resolusi(handle, tweet_id, ticker)",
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
  handle: "uji", tweetId: "1", teks: "", ticker: [], ca: [], chain: null,
  jenis: "sebut", kelas: "mention", horizonRencana: null, zona: null, ...x,
});

/** Bahan vonis minimum — bagian yang sedang diuji ditimpa per pemanggilan. */
const dv = (x: Partial<DasarVonis>): DasarVonis => ({
  nCall: 0, rug7: null, nEligibleRug: 0, xAda: true,
  horizon: null, horizonSumber: null, hitHorizon: null, nEligibleHorizon: 0, nPendingHorizon: 0,
  hit30h: null, nEligible30d: 0, ...x,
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
  // DUA BENDERA (18 Sep): tautan fomoscan membuktikan IDENTITAS, bukan bahwa timeline-nya sudah kita baca.
  cek("tautan resmi = identitas X↔Fomo terbukti", pindah?.identitasTerverifikasi === true);
  cek("tautan resmi TIDAK membuat timeline terbaca", pindah?.xAda === false, JSON.stringify({ xAda: pindah?.xAda }));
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
  cek("timeline X belum terbaca → belum dinilai", vonis(dv({ nCall: 9, xAda: false, horizon: "harian", hitHorizon: 1, nEligibleHorizon: 9 }), false, A).status === "belum");
  const empat = vonis(dv({ nCall: 4, horizon: "harian", hitHorizon: 1, nEligibleHorizon: 4 }), false, A);
  cek("4 call sempurna tetap 'belum dinilai'", empat.status === "belum" && /butuh ≥5/.test(empat.alasan));
  // horizon disebut EKSPLISIT: sejak 18 Sep 2026 vonis angka hanya sah kalau penggarisnya sudah diketahui
  // (tanpa horizon, hasilnya "belum" — diuji tersendiri di bagian J).
  cek("5 call MATANG bagus (horizon diketahui) → valid",
    vonis(dv({ nCall: 5, rug7: 0.2, nEligibleRug: 5, horizon: "harian", horizonSumber: "rencana", hitHorizon: 0.6, nEligibleHorizon: 5 }), false, A).status === "valid");
  cek("rug mayoritas (jendela 7 h lengkap) → ditolak",
    vonis(dv({ nCall: 8, rug7: 0.8, nEligibleRug: 8, horizon: "harian", hitHorizon: 0.9, nEligibleHorizon: 8 }), false, A).status === "ditolak");
  cek("hit di bawah ambang + call sudah matang penuh → ditolak",
    vonis(dv({ nCall: 8, rug7: 0, nEligibleRug: 8, horizon: "harian", hitHorizon: 0.1, nEligibleHorizon: 8, nEligible30d: 8 }), false, A).status === "ditolak");
  // hit rendah TANPA call matang penuh = belum jatuh tempo, bukan gagal: call yang belum 2× dalam 24 jam masih
  // mungkin 2× dalam 30 hari, dan penggaris horizon kita sendiri tersensor panjang jendela data.
  const dini = vonis(dv({ nCall: 18, rug7: 0, nEligibleRug: 13, horizon: "harian", horizonSumber: "histori", hitHorizon: 0.11, nEligibleHorizon: 18, nEligible30d: 0 }), false, A);
  cek("hit rendah tetapi belum ada call matang penuh → belum, BUKAN ditolak", dini.status === "belum", dini.alasan);
  cek("alasannya menyebut vonis ditolak ditahan", /ditahan sampai jendela terpanjang/.test(dini.alasan), dini.alasan);
  cek("diblokir pemilik → ditolak tanpa melihat angka", vonis(dv({ nCall: 99, horizon: "harian", hitHorizon: 1, nEligibleHorizon: 99 }), true, A).status === "ditolak");
  cek("nCall 0 tidak pernah 'ditolak' karena angka", vonis(dv({ nCall: 0 }), false, A).status === "belum");

  // jalur penuh: 5 call terverifikasi dari x_sebut, horizon dari RENCANA tertulis ("scalp") → status berubah
  const db = dbUji();
  const t0 = NOW - 9 * HARI;
  for (let i = 0; i < 5; i++) {
    const ca = `0x${String(i + 1).repeat(40)}`;                 // alamat EVM sah (40 hex) supaya parser CA benar-benar bekerja
    tokenJalur(db, 10 + i, "bsc", ca, `R${i}`, t0 + i * JAM, 1e-6, 4, 0.6);
    db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("goodcaller", `t${i}`, t0 + i * JAM, `scalp ${ca} hari ini juga`);
  }
  const b = susunRoster(14, db, NOW).find((x) => x.handleX === "goodcaller");
  cek("5 call terverifikasi dari x_sebut → valid", b?.status === "valid" && b.nCall === 5, JSON.stringify({ s: b?.status, a: b?.alasan }));
  cek("horizon harian datang dari rencana tertulis, bukan waktu puncak", b?.horizon === "harian" && b.horizonSumber === "rencana");
  cek("hit24 100 % terhitung dengan penyebut call matang", b?.hit24 === 1 && b.j24.eligible === 5 && b.j24.pending === 0);
  cek("alasan vonis mencetak penyebutnya", /5 call matang harian/.test(b?.alasan ?? ""), b?.alasan);
  simpanRoster(susunRoster(14, db, NOW), db, NOW);
  cek("handleValid hanya mengembalikan yang valid", handleValid(db).join() === "goodcaller");
  const kembali = bacaRoster(db).find((x) => x.handleX === "goodcaller");
  cek("kolom maturitas bulat kembali sesudah simpan → baca",
    kembali?.j24.eligible === 5 && kembali.nEligibleHorizon === 5 && kembali.horizonSumber === "rencana",
    JSON.stringify({ e: kembali?.j24, h: kembali?.nEligibleHorizon, s: kembali?.horizonSumber }));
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
  // KOL MINGGUAN: menulis "swing" sendiri, puncaknya baru datang di hari ke-4. Call ≥7 hari umurnya, jadi
  // jendela mingguannya SUDAH lengkap dan ia boleh divonis.
  const t0 = NOW - 13 * HARI;
  for (let i = 0; i < 5; i++) {
    const ca = `0x${String(i + 1).repeat(39)}b`;
    tokenJalur(db, 30 + i, "bsc", ca, `M${i}`, t0 + i * JAM, 1e-6, 4, 0.7, 250_000, 96, 150);
    db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("slowcaller", `m${i}`, t0 + i * JAM, `narasi panjang, swing ane nunggu di 300k - 250k ${ca}`);
  }
  const b = susunRoster(14, db, NOW).find((x) => x.handleX === "slowcaller");
  cek("horizon mingguan dari kata 'swing' yang ia tulis sendiri", b?.horizon === "mingguan" && b.horizonSumber === "rencana", JSON.stringify({ h: b?.horizon, s: b?.horizonSumber }));
  cek("24 jam pertama sepi (hit24 = 0)", b?.hit24 === 0);
  cek("hit 7 hari penuh (hit7h = 1) dengan 5 call matang", b?.hit7h === 1 && b.j7d.eligible === 5, JSON.stringify(b?.j7d));
  cek("vonis memakai horizon sendiri → valid, bukan ditolak", b?.status === "valid", b?.alasan);
  cek("alasan menyebut jendela 7 hari", /≥2×\/7 h/.test(b?.alasan ?? ""), b?.alasan);
  cek("tier mcap dari median mcap saat posting", b?.tierMcap === "kecil" && b.mcapMed === 250_000);
  cek("posting bergaya rencana+zona dihitung", (b?.nRencana ?? 0) === 5);
  cek("zona tersentuh tercatat", (b?.nZona ?? 0) === 5 && (b?.nZonaSentuh ?? 0) === 5);
  cek("drawdown setelah zona tersentuh terukur", b?.ddMed !== null && Math.abs((b?.ddMed ?? 0) - 0.3) < 1e-6, String(b?.ddMed));
  cek("simpan → baca kembali mempertahankan horizon & tier",
    (simpanRoster(susunRoster(14, db, NOW), db, NOW), bacaRoster(db).find((x) => x.handleX === "slowcaller")?.horizon) === "mingguan");

  // KOL harian: menulis "scalp", puncak di jam ke-3, dinilai pada 24 jam
  const t1 = NOW - 10 * HARI;
  for (let i = 0; i < 5; i++) {
    const ca = `0x${String(i + 1).repeat(39)}c`;
    tokenJalur(db, 40 + i, "bsc", ca, `H${i}`, t1 + i * JAM, 1e-6, 3, 0.7, 50_000, 3, 100);
    db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("fastcaller", `h${i}`, t1 + i * JAM, `scalp ${ca}`);
  }
  const f = susunRoster(14, db, NOW).find((x) => x.handleX === "fastcaller");
  cek("horizon harian terbaca dari rencana", f?.horizon === "harian" && f.horizonSumber === "rencana", JSON.stringify({ h: f?.horizon, s: f?.horizonSumber }));
  cek("KOL harian dinilai pada 24 jam", f?.hitHorizon === f?.hit24 && f?.status === "valid", f?.alasan);
  cek("tier mikro terbaca", f?.tierMcap === "mikro");
  cek("tanpa zona: dd tetap null (tidak dikarang)", f?.ddMed === null);

  // KOL BULANAN yang call-nya baru 12 hari: jendela 30 harinya BELUM lewat → pending, bukan gagal.
  const t2 = NOW - 12 * HARI;
  for (let i = 0; i < 6; i++) {
    const ca = `0x${String(i + 1).repeat(39)}d`;
    tokenJalur(db, 50 + i, "bsc", ca, `B${i}`, t2 + i * JAM, 1e-6, 4, 0.7, 250_000, 96, 150);
    db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("holdcaller", `b${i}`, t2 + i * JAM, `narasi ${ca}, ane tahan jangka panjang`);
  }
  const hc = susunRoster(14, db, NOW).find((x) => x.handleX === "holdcaller");
  cek("horizon bulanan dari kata 'tahan/jangka'", hc?.horizon === "bulanan" && hc.horizonSumber === "rencana", JSON.stringify({ h: hc?.horizon }));
  cek("jendela 30 hari belum lewat → 0 eligible, 6 pending", hc?.j30d.eligible === 0 && hc.j30d.pending === 6, JSON.stringify(hc?.j30d));
  cek("call bulanan yang belum matang = 'belum', BUKAN ditolak", hc?.status === "belum", hc?.alasan);
  cek("alasannya menyebut pending & vonis ditunda", /pending/.test(hc?.alasan ?? "") && /ditunda/.test(hc?.alasan ?? ""), hc?.alasan);
  cek("hit 7 hari tetap terhitung sebagai informasi (bukan vonis)", hc?.hit7h === 1 && hc.j7d.eligible === 6, JSON.stringify(hc?.j7d));
  db.close();
}

// ==========================================================================
console.log("\nI. Resolusi sebutan tersimpan + jalur harga dari backfill (berlabel)");
{
  const db = dbUji();
  const t0 = NOW - 6 * HARI;
  // dua token bersimbol sama → cariToken lama membuangnya sebagai ambigu
  db.prepare("INSERT INTO tokens (id, chain, address, symbol, last_updated_at) VALUES (61, 'bsc', '0xkembar1', 'TWIN', ?)").run(NOW);
  db.prepare("INSERT INTO tokens (id, chain, address, symbol, last_updated_at) VALUES (62, 'solana', 'SoTwin2', 'TWIN', ?)").run(NOW);
  db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd) VALUES (61, ?, 0.001, 1000000)").run(t0 - 60_000);
  db.prepare("INSERT INTO mikro_token (token_id, ts, harga) VALUES (61, ?, 0.004)").run(t0 + 5 * JAM);

  const c: CallX = call({ handle: "pemutus", tweetId: "t1", waktu: t0, teks: "$TWIN", ticker: ["TWIN"] });
  cek("ticker kembar tanpa resolusi → tidak dipetakan (perilaku lama tetap)", cariToken(c, db, NOW) === null);

  db.prepare(`INSERT INTO kol_sebut_resolusi (handle, tweet_id, ticker, waktu, chain, ca, token_id, symbol, ambigu, jalur, pada)
    VALUES ('pemutus', 't1', 'TWIN', ?, 'bsc', '0xkembar1', 61, 'TWIN', 0, 'dexscreener', ?)`).run(t0, NOW);
  cek("resolusi tersimpan dipakai cariToken", cariToken(c, db, NOW)?.id === 61);
  cek("call kembar kini bisa dinilai", (nilaiCall(c, db, NOW)?.puncak ?? 0) >= 4);
  cek("jalur harga snapshot TIDAK berlabel backfill", nilaiCall(c, db, NOW)?.dariBackfill === false);

  // baris ambigu tetap dibuang — "tidak tahu" bukan tebakan
  const c2: CallX = { ...c, tweetId: "t2" };
  db.prepare(`INSERT INTO kol_sebut_resolusi (handle, tweet_id, ticker, waktu, chain, ca, token_id, symbol, ambigu, jalur, pada)
    VALUES ('pemutus', 't2', 'TWIN', ?, 'bsc', '0xkembar1', 61, 'TWIN', 1, 'dexscreener', ?)`).run(t0, NOW);
  cek("baris ambigu tidak dipakai (tetap tak terpetakan)", cariToken(c2, db, NOW) === null);

  // token yang TIDAK pernah kita potret: jalur harga hanya dari backfill → hasil WAJIB berlabel
  db.prepare("INSERT INTO tokens (id, chain, address, symbol, last_updated_at, price_usd, mcap_usd) VALUES (63, 'robinhood', '0xbf', 'BFONLY', ?, 0.002, 2000000)").run(NOW);
  const insBf = db.prepare("INSERT INTO harga_backfill (token_id, chain, ca, ts, harga, sumber, diambil_pada) VALUES (63, 'robinhood', '0xbf', ?, ?, 'gmgn:1h', ?)");
  insBf.run(t0, 0.001, NOW);
  insBf.run(t0 + 6 * JAM, 0.0035, NOW);
  insBf.run(t0 + 100 * JAM, 0.0009, NOW);
  const cb: CallX = call({ handle: "backfiller", tweetId: "b1", waktu: t0, teks: "$BFONLY", ticker: ["BFONLY"] });
  const hb = nilaiCall(cb, db, NOW);
  cek("token tanpa snapshot kini terverifikasi lewat backfill", hb !== null && hb.puncak >= 3, JSON.stringify(hb?.puncak));
  cek("hasilnya BERLABEL dari backfill", hb?.dariBackfill === true);
  cek("hit 24 jam terbaca dari candle backfill", hb?.hit24 === true);

  // supaya handle ini jadi kandidat roster (susunRoster membaca posting dari x_sebut, bukan dari CallX lepas)
  db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("backfiller", "b1", t0, "serok $BFONLY di sini");
  const baris = susunRoster(14, db, NOW, new Map(), new Map()).find((x) => x.handleX === "backfiller");
  cek("roster menghitung call backfill di kolom terpisah", baris?.nCall === 1 && baris.nCallBackfill === 1, JSON.stringify({ n: baris?.nCall, bf: baris?.nCallBackfill }));
  simpanRoster([baris!], db, NOW);
  cek("n_call_backfill bulat kembali sesudah simpan → baca", bacaRoster(db).find((x) => x.handleX === "backfiller")?.nCallBackfill === 1);
  db.close();
}

// ==========================================================================
console.log("\nJ. Horizon belum terbaca: jangan dijatuhkan dengan penggaris 24 jam");
{
  const dasar = { nCall: 6, rug7: 0, nEligibleRug: 6, horizon: null };
  const belum = vonis(dv({ ...dasar, hit30h: 0.5, nEligible30d: 1 }), false, AMBANG_BAKU);
  cek("horizon null + call belum matang → belum, BUKAN ditolak", belum.status === "belum", belum.alasan);
  cek("alasannya menyebut horizon belum terbaca", /horizon belum terbaca/.test(belum.alasan), belum.alasan);

  const cukupMatang = vonis(dv({ ...dasar, hit30h: 0.1, nEligible30d: 6 }), false, AMBANG_BAKU);
  cek("≥5 call matang penuh + jarang ≥2× di 30 hari → ditolak (bukan celah)", cukupMatang.status === "ditolak", cukupMatang.alasan);

  const masihNaik = vonis(dv({ ...dasar, hit30h: 0.6, nEligible30d: 6 }), false, AMBANG_BAKU);
  cek("call matang penuh tetapi sering ≥2× → tetap belum (horizon masih dibutuhkan)", masihNaik.status === "belum", masihNaik.alasan);

  const bf = vonis(dv({ nCall: 6, rug7: 0, nEligibleRug: 6, horizon: "harian", horizonSumber: "histori", hitHorizon: 0.8, nEligibleHorizon: 6, nCallBackfill: 4 }), false, AMBANG_BAKU);
  cek("vonis valid ikut mencetak berapa call yang dari backfill", bf.status === "valid" && /4 dari backfill/.test(bf.alasan), bf.alasan);

  const rug = vonis(dv({ nCall: 6, rug7: 0.9, nEligibleRug: 6, horizon: null }), false, AMBANG_BAKU);
  cek("rug tinggi tetap ditolak walau horizon belum terbaca", rug.status === "ditolak", rug.alasan);
}

// ==========================================================================
console.log("\nK. MATURITAS: pending tidak pernah masuk penyebut (censored ≠ negatif)");
{
  const A = AMBANG_BAKU;
  // Inti koreksi Asisten PM: 20 call dengan 2 hit, TETAPI hanya 6 yang jendelanya lengkap dan 2 hit itu
  // memang di antara yang lengkap → 33 %, bukan 10 %. Versi lama membagi dengan 20 dan menolaknya.
  const adil = vonis(dv({ nCall: 20, rug7: 0, nEligibleRug: 6, horizon: "mingguan", horizonSumber: "rencana", hitHorizon: 2 / 6, nEligibleHorizon: 6, nPendingHorizon: 14 }), false, A);
  cek("penyebut = call matang, bukan seluruh call → valid", adil.status === "valid", adil.alasan);
  cek("alasan mencetak jumlah pending", /14 pending/.test(adil.alasan), adil.alasan);

  const ditunda = vonis(dv({ nCall: 20, rug7: 0, nEligibleRug: 2, horizon: "bulanan", horizonSumber: "rencana", hitHorizon: null, nEligibleHorizon: 0, nPendingHorizon: 20 }), false, A);
  cek("20 call tetapi 0 matang → belum (vonis ditunda), bukan ditolak", ditunda.status === "belum", ditunda.alasan);
  cek("alasan menyebut jendela bulanan belum lengkap", /bulanan/.test(ditunda.alasan) && /20 masih pending/.test(ditunda.alasan), ditunda.alasan);

  const rugMuda = vonis(dv({ nCall: 6, rug7: 1, nEligibleRug: 1, horizon: "harian", horizonSumber: "rencana", hitHorizon: 0.5, nEligibleHorizon: 6 }), false, A);
  cek("rug 100 % dari SATU call matang tidak menolak siapa pun", rugMuda.status === "valid", rugMuda.alasan);

  // jalur penuh lewat susunRoster: call 2 hari (jendela 7 hari belum lewat) tetap masuk n_call, tidak ke j7d
  const db = dbUji();
  const tuaJ = NOW - 9 * HARI, mudaJ = NOW - 2 * HARI;
  tokenJalur(db, 70, "bsc", `0x${"7".repeat(40)}`, "TUA", tuaJ, 1e-6, 4, 0.8);
  tokenJalur(db, 71, "bsc", `0x${"8".repeat(40)}`, "MUDA", mudaJ, 1e-6, 4, 0.8);
  db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("campur", "c1", tuaJ, `swing 0x${"7".repeat(40)}`);
  db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("campur", "c2", mudaJ, `swing 0x${"8".repeat(40)}`);
  const c = susunRoster(14, db, NOW).find((x) => x.handleX === "campur");
  cek("dua call terverifikasi", c?.nCall === 2, JSON.stringify({ n: c?.nCall }));
  cek("jendela 24 jam: keduanya matang", c?.j24.eligible === 2 && c.j24.pending === 0, JSON.stringify(c?.j24));
  cek("jendela 7 hari: satu matang, satu pending", c?.j7d.eligible === 1 && c.j7d.pending === 1, JSON.stringify(c?.j7d));
  cek("hit 7 hari = 1/1, BUKAN 1/2", c?.hit7h === 1, String(c?.hit7h));
  cek("call muda yang sudah 2× tidak diangkat ke pembilang 7 hari", (c?.j7d.hit ?? 0) === 1 && c?.j7d.eligible === 1);
  db.close();
}

// ==========================================================================
console.log("\nL. Horizon tanpa hindsight (rencana tertulis / histori call sebelumnya)");
{
  cek("kata 'scalp' → harian", horizonDariRencana("scalp cepat $X") === "harian");
  cek("kata 'swing' → mingguan", horizonDariRencana("swing $X") === "mingguan");
  cek("kata 'serok' BUKAN horizon (itu cara masuk, bukan lama pegang)", horizonDariRencana("serokan ane di 2m") === null);
  cek("kata 'tahan'/'jangka panjang' → bulanan", horizonDariRencana("ane tahan $X jangka panjang") === "bulanan");
  cek("komitmen terpanjang menang saat dua kata bertemu", horizonDariRencana("serok lalu tahan sampai matang") === "bulanan");
  cek("tanpa kata rencana waktu → null", horizonDariRencana("$X cakep nih") === null);

  const T = NOW - 60 * HARI;
  const lalu = [
    { waktu: T, jamPuncak: 5 },
    { waktu: T + 3 * HARI, jamPuncak: 8 },
    { waktu: T + 6 * HARI, jamPuncak: 10 },
  ];
  cek("3 call lama yang puncaknya sudah terjadi → horizon harian", horizonDariHistori(lalu, T + 14 * HARI) === "harian");
  cek("<3 sampel → null (bukan 'harian' karena kebetulan)", horizonDariHistori(lalu.slice(0, 2), T + 14 * HARI) === null);
  // waktu-ke-puncak itu sendiri TERSENSOR: histori 2 hari tidak mungkin memperlihatkan puncak hari ke-20, jadi
  // ia selalu berbunyi "harian". Karena itu penggaris menuntut ≥1 jendela mingguan tindak lanjut per call lama.
  cek("call yang tindak lanjutnya <7 hari saat call baru ditulis tidak dipakai", horizonDariHistori(lalu, T + 6 * HARI + JAM) === null);
  // puncak yang baru terjadi SESUDAH call baru ditulis adalah hindsight — harus dibuang
  const puncakBelakangan = [
    { waktu: T, jamPuncak: 500 },
    { waktu: T + 3 * HARI, jamPuncak: 500 },
    { waktu: T + 6 * HARI, jamPuncak: 500 },
  ];
  cek("puncak yang terjadi sesudah call baru ditulis dibuang (hindsight)", horizonDariHistori(puncakBelakangan, T + 14 * HARI) === null);
  // penggaris harus bisa melihat lebih jauh dari jawabannya sendiri: "mingguan" dari histori yang hanya
  // ditonton ~2 minggu bisa saja berarti "puncak sebenarnya belum datang" → null, bukan vonis mingguan
  const mingguanTersensor = [
    { waktu: T, jamPuncak: 100 },
    { waktu: T + 1 * HARI, jamPuncak: 100 },
    { waktu: T + 2 * HARI, jamPuncak: 100 },
  ];
  cek("'mingguan' dari histori yang belum ditonton sebulan → null", horizonDariHistori(mingguanTersensor, T + 14 * HARI) === null);
  cek("histori yang sudah ditonton sebulan boleh berbunyi mingguan", horizonDariHistori(mingguanTersensor, T + 35 * HARI) === "mingguan");

  // jalur penuh: handle tanpa kata rencana sama sekali → 3 call pertama tanpa horizon, sesudahnya dari histori
  const db = dbUji();
  const t0 = NOW - 13 * HARI;
  const jamCall = [0, 12, 24, 9 * 24, 9 * 24 + 12, 10 * 24];   // 3 call awal jadi penggaris untuk 3 call akhir
  for (let i = 0; i < jamCall.length; i++) {
    const ca = `0x${String(i + 1).repeat(39)}e`;
    const t = t0 + jamCall[i]! * JAM;
    tokenJalur(db, 80 + i, "bsc", ca, `N${i}`, t, 1e-6, 3, 0.8, 50_000, 3, 100);
    db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("diamcaller", `n${i}`, t, `${ca}`);
  }
  const d = susunRoster(14, db, NOW).find((x) => x.handleX === "diamcaller");
  cek("horizon datang dari HISTORI call sebelumnya", d?.horizon === "harian" && d.horizonSumber === "histori", JSON.stringify({ h: d?.horizon, s: d?.horizonSumber }));
  cek("jam-ke-puncak tetap dicatat sebagai keterangan", (d?.jamPuncakMed ?? 0) === 3);
  db.close();
}

// ==========================================================================
console.log("\nM. Retrospective bukan call & pemisahan backfill/prospektif");
{
  cek("cerita hasil = retrospective", kelasDariPosting("$PONS udah 10x dari call ane", "sebut") === "retrospective");
  cek("rencana berzona = plan", kelasDariPosting("$ARGUS 25M - 20M - 15M", "rencana") === "plan");
  cek("kabar posisi berjalan = update", kelasDariPosting("$X masih hold, belum jual", "sudah-beli") === "update");
  cek("aku sudah masuk = entry", kelasDariPosting("$X terjemput semua", "sudah-beli") === "entry");
  cek("tp/jual = exit", kelasDariPosting("$X panen dulu", "tp") === "exit");
  cek("sebutan biasa = mention", kelasDariPosting("$X cakep nih", "sebut") === "mention");
  cek("'kemarin' saja bukan retrospective", kelasDariPosting("kemarin ane serok $X, hari ini nambah", "rencana") === "plan");

  const db = dbUji();
  const t0 = NOW - 9 * HARI;
  tokenJalur(db, 90, "bsc", `0x${"9".repeat(40)}`, "RETRO", t0, 1e-6, 5, 0.8);
  db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("pamer", "p1", t0, `scalp 0x${"9".repeat(40)}`);
  db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("pamer", "p2", t0 + JAM, `0x${"9".repeat(40)} udah 5x dari call ane kemarin`);
  const p = susunRoster(14, db, NOW).find((x) => x.handleX === "pamer");
  cek("posting pamer hasil TIDAK dihitung sebagai call", p?.nCall === 1, JSON.stringify({ n: p?.nCall, retro: p?.nRetrospektif }));
  cek("tetapi dilaporkan di kolomnya sendiri", p?.nRetrospektif === 1);
  cek("kelas posting terhitung", p?.kelas.retrospective === 1 && p.kelas.mention === 1, JSON.stringify(p?.kelas));
  cek("call snapshot kita sendiri = prospektif, bukan backfill", p?.nCallProspektif === 1 && p.nCallBackfill === 0);
  cek("hit horizon prospektif punya penyebut sendiri", p?.nEligibleHorizonProspektif === 1 && p.hitHorizonProspektif === 1,
    JSON.stringify({ e: p?.nEligibleHorizonProspektif, h: p?.hitHorizonProspektif }));
  db.close();
}

// ==========================================================================
console.log("\nN. Identitas: timeline terbaca ≠ identitas lintas-platform terbukti");
{
  const db = dbUji();
  db.prepare("INSERT INTO fomo_wallet VALUES (?,?,?,?)").run("samarudin", "bsc", "0xsam", 4);
  db.prepare("INSERT INTO x_sebut VALUES (?,?,?,?)").run("samarudin", "s1", NOW - 3 * HARI, "gm");
  const tanpaTautan = susunRoster(14, db, NOW).find((x) => x.handleX === "samarudin");
  cek("timeline terbaca → xAda true", tanpaTautan?.xAda === true);
  cek("tanpa tautan fomoscan → identitas MASIH dugaan", tanpaTautan?.identitasTerverifikasi === false && tanpaTautan.identitasSumber === null);

  const dgnTautan = susunRoster(14, db, NOW, new Map([["samarudin", "samarudin"]])).find((x) => x.handleX === "samarudin");
  cek("tautan fomoscan → identitas terbukti, sumbernya tercatat", dgnTautan?.identitasTerverifikasi === true && dgnTautan.identitasSumber === "fomoscan");
  cek("vonis digerbangi timeline terbaca, bukan identitas", vonis(dv({ nCall: 9, xAda: false, horizon: "harian", hitHorizon: 1, nEligibleHorizon: 9 }), false, AMBANG_BAKU).status === "belum");
  db.close();
}

console.log(`\n${gagal === 0 ? "SEMUA LULUS" : "ADA YANG GAGAL"}: ${lulus} lulus, ${gagal} gagal\n`);
process.exit(gagal === 0 ? 0 : 1);
