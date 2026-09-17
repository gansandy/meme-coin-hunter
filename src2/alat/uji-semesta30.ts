// Uji SEMESTA 30 (17 Sep 2026, kritik user "semestamu ngawur").
//   npx tsx src2/alat/uji-semesta30.ts
// TANPA Telegram, TANPA jaringan, TANPA menyentuh DB produksi: skor tiap sumber, saringan keras, aturan
// "10 besar wajib konfluensi + data lengkap", copycat, episode masuk/keluar, dedup & rem kartu, format baris,
// rapor ukur (semesta vs populasi alert), dan sanity config.
import Database from "better-sqlite3";
import {
  barisSemesta, bolehKartu10, copycat, faktaToken, hitungSemesta, kartuMasuk10, kumpulkanMentah, labelSemesta,
  metaAktif, puncakSesudah, raporSemesta, saringanKeras, simpanSemesta, skorAtensi, teksRapor, teksSemesta,
  type OpsiSemesta,
} from "../belajar/semesta30.js";
import { getConfig } from "../config.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }

const DDL = [
  "CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)",
  "CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT, symbol TEXT, name TEXT, pair_created_at INTEGER, mcap_usd REAL)",
  "CREATE TABLE token_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, ts INTEGER, price_usd REAL, mcap_usd REAL, liquidity_usd REAL, vol1h_usd REAL, buys1h INTEGER, sells1h INTEGER)",
  "CREATE TABLE kol_alert (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, handle TEXT, arah TEXT, chain TEXT, ca TEXT, symbol TEXT, nama TEXT)",
  "CREATE TABLE dex_trending (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, chain TEXT, ca TEXT, symbol TEXT, nama TEXT, mcap_usd REAL, liq_usd REAL, vol1h_usd REAL, umur_menit REAL, sumber TEXT, honeypot INTEGER, pajak_maks_pct REAL, skor_rug INTEGER, bersih INTEGER)",
  "CREATE TABLE caller_post (id INTEGER PRIMARY KEY AUTOINCREMENT, caller TEXT, ca TEXT, chain TEXT, pada INTEGER)",
  "CREATE TABLE wallet_emas (chain TEXT, wallet TEXT, handle TEXT, pada INTEGER, peringkat INTEGER)",
  "CREATE TABLE wb_tape (id INTEGER PRIMARY KEY AUTOINCREMENT, ts_ms INTEGER, chain TEXT, wallet TEXT, side TEXT, token_address TEXT)",
  "CREATE TABLE rh_tape (id INTEGER PRIMARY KEY AUTOINCREMENT, ts_ms INTEGER, wallet TEXT, side TEXT, token TEXT)",
  "CREATE TABLE arc_trader (id INTEGER PRIMARY KEY AUTOINCREMENT, wallet TEXT, pada INTEGER, detail_json TEXT)",
  "CREATE TABLE arc_pool (id TEXT PRIMARY KEY, token TEXT, fee_ppm INTEGER, pada_catat INTEGER)",
  "CREATE TABLE skor_rug (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, pada INTEGER, skor INTEGER)",
  `CREATE TABLE semesta30 (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT NOT NULL, ca TEXT NOT NULL, token_id INTEGER, symbol TEXT,
     masuk_pada INTEGER NOT NULL, keluar_pada INTEGER, diperbarui_pada INTEGER NOT NULL, skor REAL NOT NULL DEFAULT 0,
     skor_maks REAL NOT NULL DEFAULT 0, peringkat INTEGER, peringkat_terbaik INTEGER, n_sumber INTEGER NOT NULL DEFAULT 0,
     lengkap INTEGER NOT NULL DEFAULT 0, sumber TEXT, mcap_usd REAL, liq_usd REAL, umur_jam REAL, harga_masuk REAL,
     puncak_6j REAL, puncak_24j REAL, dilabel_pada INTEGER)`,
  "CREATE UNIQUE INDEX uq_semesta30 ON semesta30(chain, ca, masuk_pada)",
];
const dbMemori = (): Database.Database => { const db = new Database(":memory:"); for (const d of DDL) db.prepare(d).run(); return db; };

const KINI = Date.parse("2026-09-17T12:00:00Z");
const JAM = 3600e3, MENIT = 60e3;
const OPSI: OpsiSemesta = { maksToken: 30, umurMaksJam: 48, liqMinUsd: 15_000, mcapMinUsd: 30_000, mcapMaksUsd: 10_000_000 };
const CA = "Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump";
const CA2 = "9wFFyRfZBsuAha4YcuxcXLKwMxJR43S7fPfQLusDBzvT";

interface Bentuk { umurJam?: number; liq?: number; mcap?: number; harga?: number; vol1h?: number; beli?: number; jual?: number; skorRug?: number; simbol?: string; nama?: string }
function buatToken(db: Database.Database, chain = "solana", ca = CA, b: Bentuk = {}): number {
  const id = (db.prepare("INSERT INTO tokens (chain, address, symbol, name, pair_created_at, mcap_usd) VALUES (?,?,?,?,?,?) RETURNING id")
    .get(chain, ca, b.simbol ?? "TES", b.nama ?? "Token Tes", KINI - (b.umurJam ?? 6) * JAM, b.mcap ?? 400_000) as { id: number }).id;
  db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd, liquidity_usd, vol1h_usd, buys1h, sells1h) VALUES (?,?,?,?,?,?,?,?)")
    .run(id, KINI - 2 * MENIT, b.harga ?? 0.002, b.mcap ?? 400_000, b.liq ?? 40_000, b.vol1h ?? 10_000, b.beli ?? 50, b.jual ?? 40);
  db.prepare("INSERT INTO skor_rug (token_id, pada, skor) VALUES (?,?,?)").run(id, KINI - 10 * MENIT, b.skorRug ?? 20);
  // bendera keamanan hanya ada di dex_trending; tanpa baris ini "pajak" dianggap belum diketahui
  db.prepare("INSERT INTO dex_trending (ts, chain, ca, symbol, mcap_usd, liq_usd, umur_menit, sumber, honeypot, pajak_maks_pct, skor_rug, bersih) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(KINI - 5 * MENIT, chain, ca, b.simbol ?? "TES", b.mcap ?? 400_000, b.liq ?? 40_000, (b.umurJam ?? 6) * 60, "gt:trending", 0, 0, b.skorRug ?? 20, 1);
  return id;
}
const alert = (db: Database.Database, handle: string, menitLalu: number, chain = "solana", ca = CA) =>
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca, symbol) VALUES (?,?,'beli',?,?,'TES')").run(KINI - menitLalu * MENIT, handle, chain, ca);
const kvSet = (db: Database.Database, k: string, v: unknown) =>
  db.prepare("INSERT INTO kv (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(k, typeof v === "string" ? v : JSON.stringify(v));

// ---------------------------------------------------------------------------
console.log("[1] skor per sumber");
{
  const db = dbMemori();
  buatToken(db);
  alert(db, "a", 30); alert(db, "b", 40);
  const m = [...kumpulkanMentah(db, KINI).values()][0]!;
  const f = faktaToken(db, "solana", CA, KINI);
  const s = skorAtensi(m, f, new Set());
  const poin = Object.fromEntries(s.sumber.map((x) => [x.nama, x.poin]));
  harap(poin.trending === 2, `trending bersih +2 (dapat ${poin.trending})`);
  harap(poin.kol === 2, `2 handle KOL/6 j +2 (dapat ${poin.kol})`);
  harap(poin.konfluensi === 2, "2 sumber berbeda → konfluensi +2");
  harap(s.nSumber === 2 && s.skor === 6, `nSumber 2, skor total 6 (dapat ${s.nSumber}/${s.skor})`);
}
{
  const db = dbMemori(); buatToken(db);
  for (const h of ["a", "b", "c", "d", "e", "f"]) alert(db, h, 30);
  const m = [...kumpulkanMentah(db, KINI).values()][0]!;
  const s = skorAtensi(m, faktaToken(db, "solana", CA, KINI), new Set());
  harap(s.sumber.find((x) => x.nama === "kol")!.poin === 4, "6 handle → poin KOL dibatasi +4");
}
{
  const db = dbMemori(); buatToken(db);
  alert(db, "rugdalio", 30); alert(db, "b", 40);
  kvSet(db, "trader_inti", ["rugdalio"]);
  const m = [...kumpulkanMentah(db, KINI).values()][0]!;
  const s = skorAtensi(m, faktaToken(db, "solana", CA, KINI), new Set());
  harap(s.sumber.find((x) => x.nama === "kol")!.poin === 3, "handle inti dihitung ganda (2 handle + 1 inti = 3 → +3)");
  harap(s.sumber.some((x) => x.nama === "wallet" && x.poin === 2), "alert trader inti juga memberi sumber wallet +2");
}
{
  const db = dbMemori(); buatToken(db);
  alert(db, "a", 400); alert(db, "b", 420); // > 6 jam lalu (masih < 24 jam)
  const m = [...kumpulkanMentah(db, KINI).values()][0]!;
  const s = skorAtensi(m, faktaToken(db, "solana", CA, KINI), new Set());
  harap(!s.sumber.some((x) => x.nama === "kol"), "alert lebih tua dari 6 jam tidak memberi poin KOL");
}
{
  const db = dbMemori(); buatToken(db);
  db.prepare("INSERT INTO caller_post (caller, ca, chain, pada) VALUES ('kucing', ?, 'solana', ?)").run(CA, KINI - 20 * MENIT);
  const m = [...kumpulkanMentah(db, KINI).values()][0]!;
  const s = skorAtensi(m, faktaToken(db, "solana", CA, KINI), new Set());
  harap(s.sumber.some((x) => x.nama === "alpha" && x.poin === 2), "posting grup alpha +2");
}
{
  const db = dbMemori(); buatToken(db);
  db.prepare("INSERT INTO wallet_emas (chain, wallet, handle, pada, peringkat) VALUES ('solana', 'WALLETemas1', NULL, ?, 1)").run(KINI);
  db.prepare("INSERT INTO wb_tape (ts_ms, chain, wallet, side, token_address) VALUES (?, 'solana', 'walletemas1', 'BUY', ?)").run(KINI - 10 * MENIT, CA);
  const m = [...kumpulkanMentah(db, KINI).values()][0]!;
  const s = skorAtensi(m, faktaToken(db, "solana", CA, KINI), new Set());
  harap(s.sumber.some((x) => x.nama === "wallet" && x.poin === 2), "beli wallet papan pemenang +2 (cocok tanpa peduli huruf besar/kecil)");
}
{
  const db = dbMemori(); buatToken(db, "arc", "0xaa11", { simbol: "ARCTES" });
  kvSet(db, "arc_kelas_wallet", { pada: KINI, peta: { "0xw1": { kelas: "A" } } });
  db.prepare("INSERT INTO arc_trader (wallet, pada, detail_json) VALUES ('0xW1', ?, ?)").run(KINI - 30 * MENIT, JSON.stringify({ token: { "0xaa11": { b: 120, j: 0 } } }));
  const m = kumpulkanMentah(db, KINI).get("arc|0xaa11")!;
  harap(m.wallet.some((w) => w.startsWith("kelas A")), "wallet kelas A Arc yang membeli → sumber wallet");
}
{
  const db = dbMemori(); buatToken(db, "solana", CA, { vol1h: 80_000, beli: 120, jual: 60 });
  alert(db, "a", 30); alert(db, "b", 31);
  const m = [...kumpulkanMentah(db, KINI).values()][0]!;
  const s = skorAtensi(m, faktaToken(db, "solana", CA, KINI), new Set());
  harap(s.sumber.some((x) => x.nama === "volume" && x.poin === 1), "vol 1 j $80k dengan beli > jual → +1");
}
{
  const db = dbMemori(); buatToken(db, "solana", CA, { vol1h: 80_000, beli: 40, jual: 90 });
  const m = [...kumpulkanMentah(db, KINI).values()][0]!;
  const s = skorAtensi(m, faktaToken(db, "solana", CA, KINI), new Set());
  harap(!s.sumber.some((x) => x.nama === "volume"), "vol besar TAPI penjual > pembeli → tidak dapat poin volume");
}
{
  const db = dbMemori();
  buatToken(db, "solana", CA, { simbol: "MEOWDOG", nama: "Meow Dog" });
  db.prepare("UPDATE dex_trending SET bersih = 0, sumber = 'ds:boost-top'").run();
  const m = [...kumpulkanMentah(db, KINI).values()][0]!;
  const s = skorAtensi(m, faktaToken(db, "solana", CA, KINI), new Set(["kucing"]));
  harap(s.sumber.some((x) => x.nama === "boost" && x.poin === -1), "hanya boost/iklan → −1");
  harap(s.sumber.some((x) => x.nama === "meta" && x.poin === 1), "nama masuk meta aktif → +1");
  harap(!s.sumber.some((x) => x.nama === "trending"), "boost saja bukan trending bersih");
}
{
  const db = dbMemori();
  kvSet(db, "meta_tema_terakhir", { pada: KINI - 10 * MENIT, meta: [{ keluarga: "kucing", nAlert6j: 99, momentum: 9, nToken24j: 9 }] });
  harap(metaAktif(db, KINI).has("kucing"), "meta aktif dibaca dari kv meta_tema_terakhir");
  harap(!metaAktif(db, KINI + 5 * JAM).has("kucing"), "kv meta basi (> 2 jam) diabaikan");
}

// ---------------------------------------------------------------------------
console.log("\n[2] saringan keras & field belum diketahui");
{
  const f = faktaToken(dbMemori(), "solana", CA, KINI);
  const r = saringanKeras(f, OPSI);
  harap(r.tolak.length === 0, "token tanpa data apa pun TIDAK ditolak (hanya belum diketahui)");
  harap(r.belum.length >= 4, `field belum diketahui tercatat: ${r.belum.join(", ")}`);
}
for (const [b, cocok, nama] of [
  [{ umurJam: 80 }, /umur/, "umur 80 jam ditolak"],
  [{ liq: 5000 }, /liq/, "likuiditas $5k ditolak"],
  [{ mcap: 10_000 }, /MC/, "MC $10k ditolak (di bawah lantai)"],
  [{ mcap: 50_000_000 }, /MC/, "MC $50 jt ditolak (di atas plafon)"],
  [{ skorRug: 90 }, /skor rug/, "skor rug 90 ditolak"],
] as Array<[Bentuk, RegExp, string]>) {
  const db = dbMemori(); buatToken(db, "solana", CA, b);
  const r = saringanKeras(faktaToken(db, "solana", CA, KINI), OPSI);
  harap(r.tolak.some((x) => cocok.test(x)), `${nama} (${r.tolak.join("; ") || "tidak ditolak"})`);
}
{
  const db = dbMemori(); buatToken(db);
  db.prepare("UPDATE dex_trending SET honeypot = 1").run();
  harap(saringanKeras(faktaToken(db, "solana", CA, KINI), OPSI).tolak.includes("honeypot"), "honeypot ditolak");
  db.prepare("UPDATE dex_trending SET honeypot = 0, pajak_maks_pct = 12").run();
  harap(saringanKeras(faktaToken(db, "solana", CA, KINI), OPSI).tolak.some((x) => /pajak/.test(x)), "pajak 12 % ditolak");
}
{
  const db = dbMemori(); buatToken(db, "arc", "0xbb22", { simbol: "ARC2" });
  db.prepare("INSERT INTO arc_pool (id, token, fee_ppm, pada_catat) VALUES ('p1', '0xbb22', 600000, ?)").run(KINI);
  harap(saringanKeras(faktaToken(db, "arc", "0xbb22", KINI), OPSI).tolak.some((x) => /fee pool/.test(x)), "fee pool Arc 60 % ditolak");
  db.prepare("UPDATE arc_pool SET fee_ppm = 10000").run();
  harap(!saringanKeras(faktaToken(db, "arc", "0xbb22", KINI), OPSI).tolak.some((x) => /fee pool/.test(x)), "fee pool Arc 1 % diterima");
}
{
  const db = dbMemori();
  buatToken(db, "solana", CA, { simbol: "PEPE", mcap: 200_000 });
  db.prepare("INSERT INTO tokens (chain, address, symbol, mcap_usd) VALUES ('solana', 'lainnya', 'PEPE', 50000000)").run();
  harap(copycat(db, "solana", CA, "PEPE", 200_000).ya, "simbol sama dengan token $50 jt = copycat");
  harap(!copycat(db, "solana", CA, "UNIK", 200_000).ya, "simbol unik bukan copycat");
}

// ---------------------------------------------------------------------------
console.log("\n[3] daftar & aturan 10 besar");
function semestaPenuh(): { db: Database.Database; hasil: ReturnType<typeof hitungSemesta> } {
  const db = dbMemori();
  // token lengkap & konfluensi (trending + KOL)
  buatToken(db, "solana", CA, { simbol: "LENGKAP" });
  alert(db, "a", 30); alert(db, "b", 31); alert(db, "c", 32);
  // token skor lebih tinggi TAPI data belum lengkap (tanpa baris dex_trending → pajak tak diketahui)
  const id2 = (db.prepare("INSERT INTO tokens (chain, address, symbol, pair_created_at, mcap_usd) VALUES ('solana', ?, 'BELUM', ?, 500000) RETURNING id")
    .get(CA2, KINI - 3 * JAM) as { id: number }).id;
  db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd, liquidity_usd, vol1h_usd, buys1h, sells1h) VALUES (?,?,?,?,?,?,?,?)")
    .run(id2, KINI - MENIT, 0.01, 500_000, 60_000, 90_000, 200, 50);
  db.prepare("INSERT INTO skor_rug (token_id, pada, skor) VALUES (?,?,20)").run(id2, KINI);
  for (const h of ["p", "q", "r", "s"]) alert(db, h, 20, "solana", CA2);
  db.prepare("INSERT INTO caller_post (caller, ca, chain, pada) VALUES ('x', ?, 'solana', ?)").run(CA2, KINI - 30 * MENIT);
  return { db, hasil: hitungSemesta(db, KINI, OPSI) };
}
{
  const { hasil } = semestaPenuh();
  const lengkap = hasil.daftar.find((k) => k.ca === CA)!;
  const belum = hasil.daftar.find((k) => k.ca === CA2)!;
  harap(hasil.daftar.length === 2, `2 token masuk semesta (dapat ${hasil.daftar.length})`);
  harap(belum.skor > lengkap.skor, `token BELUM berskor lebih tinggi (${belum.skor} > ${lengkap.skor})`);
  harap(lengkap.peringkat === 1 && belum.peringkat === 2, "10 besar hanya untuk data lengkap — skor tinggi tanpa data lengkap dilempar ke bawah");
  harap(!belum.lengkap && belum.belum.includes("pajak"), `token BELUM ditandai (${belum.belum.join(", ")})`);
  harap(barisSemesta(belum).includes("❔"), "baris token tak lengkap memakai tanda ❔");
  harap(barisSemesta(lengkap).includes("`" + CA + "`"), "CA penuh dalam backtick");
  harap(/skor \d+/.test(barisSemesta(lengkap)) && barisSemesta(lengkap).includes("MC"), "baris memuat skor & MC");
}
{
  const db = dbMemori();
  buatToken(db, "solana", CA, { simbol: "SENDIRI" });   // hanya trending, satu sumber
  const h = hitungSemesta(db, KINI, OPSI);
  harap(h.daftar.length === 1 && h.daftar[0]!.peringkat === 1, "satu sumber tetap masuk semesta…");
  harap(!h.daftar[0]!.konfluensi, "…tetapi ditandai tanpa konfluensi");
}
{
  const db = dbMemori();
  buatToken(db, "solana", CA, { simbol: "TUA", umurJam: 100 });
  alert(db, "a", 30); alert(db, "b", 31);
  const h = hitungSemesta(db, KINI, OPSI);
  harap(h.daftar.length === 0 && h.nTolak === 1, "token umur 100 jam gugur saringan keras (tidak masuk semesta)");
}

// ---------------------------------------------------------------------------
console.log("\n[4] episode masuk / keluar");
{
  const { db, hasil } = semestaPenuh();
  const a = simpanSemesta(db, hasil.daftar, KINI);
  harap(a.baru.length === 2, "2 episode baru pada tick pertama");
  const b = simpanSemesta(db, hasil.daftar, KINI + 10 * MENIT);
  harap(b.baru.length === 0 && b.keluar === 0, "tick kedua tidak menggandakan episode");
  const c = simpanSemesta(db, hasil.daftar.slice(0, 1), KINI + 20 * MENIT);
  harap(c.keluar === 1, "token yang hilang dari daftar diberi keluar_pada");
  const tutup = db.prepare("SELECT COUNT(*) n FROM semesta30 WHERE keluar_pada IS NOT NULL").get() as { n: number };
  harap(tutup.n === 1, "tepat 1 episode tertutup");
  const d = simpanSemesta(db, hasil.daftar, KINI + 30 * MENIT);
  harap(d.baru.length === 1, "token yang masuk lagi mendapat episode BARU (bukan menimpa yang lama)");
  const total = db.prepare("SELECT COUNT(*) n FROM semesta30").get() as { n: number };
  harap(total.n === 3, `total 3 baris episode (dapat ${total.n})`);
}

// ---------------------------------------------------------------------------
console.log("\n[5] dedup & rem kartu 10 besar");
{
  const db = dbMemori();
  harap(bolehKartu10(db, "solana", CA, KINI), "kartu pertama boleh");
  harap(!bolehKartu10(db, "solana", CA, KINI + 60 * MENIT), "token yang sama 1 jam kemudian ditahan");
  harap(!bolehKartu10(db, "solana", CA, KINI + 20 * JAM), "masih ditahan sebelum 24 jam");
  harap(bolehKartu10(db, "solana", CA, KINI + 25 * JAM), "lewat 24 jam boleh lagi");
  harap(bolehKartu10(db, "solana", CA2, KINI), "token lain tidak terpengaruh");
}
{
  const db = dbMemori();
  let n = 0;
  for (let i = 0; i < 30; i++) if (bolehKartu10(db, "solana", `ca${i}`, KINI)) n++;
  harap(n === 20, `rem 20 kartu/jam bekerja (dapat ${n})`);
  harap(bolehKartu10(db, "solana", "cabaru", KINI + JAM), "jam berikutnya rem disetel ulang");
}

// ---------------------------------------------------------------------------
console.log("\n[6] kartu & teks daftar");
{
  const { hasil } = semestaPenuh();
  const k = hasil.daftar.find((x) => x.ca === CA)!;
  const kartu = kartuMasuk10(k);
  for (const potong of ["⭐ MASUK SEMESTA 10 BESAR", "peringkat 1", "MC", "liq", "sumber berbeda", "BUKAN perintah beli"]) {
    harap(kartu.includes(potong), `kartu memuat "${potong}"`);
  }
  harap(kartu.includes("`" + CA + "`"), "kartu memuat CA penuh dalam backtick");
  const teks = teksSemesta(hasil, KINI);
  harap(teks.includes("SEMESTA 2") && teks.includes("1. $"), "teks daftar memuat kepala & baris berperingkat");
  console.log("\n--- contoh kartu ---\n" + kartu + "\n--- contoh daftar ---\n" + teks + "\n--- selesai ---");
}

// ---------------------------------------------------------------------------
console.log("\n[7] rapor ukur (semesta vs populasi alert)");
{
  const db = dbMemori();
  const id = buatToken(db, "solana", CA);
  // jalur harga: masuk 1,0 lalu naik ke 2,5 dalam 6 jam
  const masuk = KINI - 8 * JAM;
  for (let t = masuk - 5 * MENIT; t <= masuk + 7 * JAM; t += 10 * MENIT) {
    const naik = t <= masuk ? 1 : 1 + 1.5 * Math.min(1, (t - masuk) / (5 * JAM));
    db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (?,?,?)").run(id, t, naik);
  }
  db.prepare("INSERT INTO semesta30 (chain, ca, token_id, symbol, masuk_pada, diperbarui_pada, skor, skor_maks) VALUES ('solana',?,?,'TES',?,?,6,6)")
    .run(CA, id, masuk, masuk);
  const n = labelSemesta(db, KINI);
  harap(n === 1, "1 episode dilabel");
  const row = db.prepare("SELECT harga_masuk, puncak_6j, dilabel_pada FROM semesta30 WHERE token_id = ?").get(id) as { harga_masuk: number; puncak_6j: number; dilabel_pada: number | null };
  // snapshot tiap 10 mnt: yang pertama ≥ masuk + 45 dtk ada di menit +5 (harga 1,025), BUKAN harga tepat saat masuk
  harap(Math.abs(row.harga_masuk - 1.025) < 0.001, `harga masuk = snapshot pertama ≥ waktu + jeda, bukan harga saat masuk (${row.harga_masuk})`);
  harap(row.puncak_6j > 2.4 && row.puncak_6j < 2.6, `puncak 6 jam ≈ 2,5× (dapat ${row.puncak_6j?.toFixed(2)})`);
  harap(row.dilabel_pada === null, "belum ditutup sebelum 24 jam (puncak 24 j masih bisa berubah)");
  alert(db, "a", 8 * 60);
  const r = raporSemesta(7, db, KINI);
  harap(r.semesta.n === 1 && r.semesta.x2 === 1 && r.semesta.x3 === 0, `rapor semesta: n ${r.semesta.n}, ≥2× ${r.semesta.x2}, ≥3× ${r.semesta.x3}`);
  harap(r.alert.n === 1 && r.alert.x2 === 1, `populasi alert dihitung dengan aturan harga yang sama (n ${r.alert.n})`);
  harap(teksRapor(r).includes("RAPOR SEMESTA"), "teks rapor terbentuk");
  console.log("\n--- contoh rapor ---\n" + teksRapor(r) + "\n--- selesai ---");
}
{
  const s = [{ ts: 1000, p: 1 }, { ts: 61_000, p: 2 }, { ts: 121_000, p: 1.5 }];
  const a = puncakSesudah(s, 0, 6, 0);
  harap(a.masuk === 1 && a.puncak === 2, "puncakSesudah: masuk di snapshot pertama ≥ waktu, puncak = kelipatan tertinggi");
  harap(puncakSesudah(s, 200_000, 6, 0).puncak === null, "tanpa snapshot sesudah waktu → null (tidak dianggap 1×)");
}

// ---------------------------------------------------------------------------
console.log("\n[8] config semesta30");
{
  const c = getConfig().semesta30;
  harap(c.maksToken === 30 && c.umurMaksJam === 48, `maksToken 30, umur ≤ 48 j (dapat ${c.maksToken}/${c.umurMaksJam})`);
  harap(c.liqMinUsd === 15_000 && c.mcapMinUsd === 30_000 && c.mcapMaksUsd === 10_000_000, "liq ≥ $15k, MC $30k–$10 jt");
  harap(c.intervalMenit === 10 && c.jamKartuHarian === 8, "interval 10 mnt, kartu harian 08:00 WIB");
}

console.log(gagal === 0 ? "\n✅ semua uji Semesta 30 lulus" : `\n❌ ${gagal} uji Semesta 30 gagal`);
process.exit(gagal === 0 ? 0 : 1);
