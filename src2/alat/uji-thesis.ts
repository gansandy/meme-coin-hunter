// Uji lapisan Thesis KOL (10 Sep 2026, rencana cari-runner §7) TANPA Telegram, TANPA menulis DB produksi.
//   npx tsx src2/alat/uji-thesis.ts                         → (1) parser pada contoh sintetis dari format nyata copyfomo,
//                                                             (2) conviction sintetis di SQLite in-memory: 3 alert beli + thesis → 1 sinyal;
//                                                                 alert jual → tidak ada; (3) konfluensi alpha 2 caller → 1 notify;
//                                                             (4) thesisToken & sumberThesisTerbaru pada DB in-memory itu.
//   npx tsx src2/alat/uji-thesis.ts --json thesis_dump.json  → rasio terparse pada dump dm_pantau server ({thesis:[{id,pada,teks}]},
//                                                             dari skrip readonly di scratchpad) + 5 contoh mentah dipangkas + yang gagal
//   npx tsx src2/alat/uji-thesis.ts --db data/hunter.db      → sama, DB lokal dibuka READONLY (dm_pantau dari='copyfomo_bot')
import fs from "node:fs";
import Database from "better-sqlite3";
import {
  cekKeluarKonfluensi, cekKonfluensiAlpha, hitungRekamCallerAlpha, labelCallerAlpha, nilaiConviction, parseThesisCopyfomo, prosesAlertBaru, simpanThesisCopyfomo,
  sumberThesisTerbaru, thesisTokenDb, type EfekThesis, type ParamConviction,
} from "../belajar/thesisKol.js";

function arg(nama: string): string | null {
  const i = process.argv.indexOf(nama);
  return i > 0 ? process.argv[i + 1] ?? null : null;
}
let gagal = 0;
function harap(kondisi: boolean, pesan: string): void {
  console.log(`  ${kondisi ? "OK " : "GAGAL"} ${pesan}`);
  if (!kondisi) gagal++;
}
const potong = (s: string, n: number): string => (s.length > n ? s.slice(0, n) + "…" : s);

// ---------------------------------------------------------------------------
// 1. Parser — contoh sintetis meniru format nyata (dm_pantau server 10 Sep 2026)
// ---------------------------------------------------------------------------
const CA_EVM = "0x12d834f0780c367909319c73f42310dc0b201e18";
const CA_SOL = "Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump";
const CONTOH = {
  baru: `💭 ResellCalendar posted a thesis on CYBERBEER\n📊  mcap  $113.4k\n💰  ResellCalendar bag  $1.0k\n⛓  chain  robinhood chain\n\ndo not tail I haven't checked if larp or not\n\n${CA_EVM}`,
  diperbarui: `💭 sadcrissy updated their thesis on memestock\n📊  mcap  $6.27m\n💰  sadcrissy bag  $133.8k\n⛓  chain  bnb\n💬  thesis  #8 on this trade\n\nslowly then all at once !\naccumulation is happening here\n\n0x6ff45323817d1d53bbb8a8dfba9245ae74057777`,
  tanpaMcap: `💭 m0f0 posted a thesis on WIF\n💰  m0f0 bag  $2.3k\n⛓  chain  solana\n\nsend it\n\n${CA_SOL}`,
  bukanThesis: `🟢 loganlim_x bought STOX\n💵 size $1,200\n🏷 price $0.0001\n📊 mcap $148.7k\n🐣 age 3h\n🔁 pair x\n⛓ chain robinhood chain\n${CA_EVM}`,
  tanpaCa: `💭 x posted a thesis on Y\n📊  mcap  $1k\n⛓  chain  base\n\nisi saja`,
};

function ujiParser(): void {
  console.log("[1] parser thesis copyfomo (sintetis)");
  const a = parseThesisCopyfomo(CONTOH.baru);
  harap(!!a && a.handle === "ResellCalendar" && a.jenis === "baru" && a.symbol === "CYBERBEER", `baru: handle/jenis/symbol → ${JSON.stringify(a && [a.handle, a.jenis, a.symbol])}`);
  harap(!!a && a.mcap === 113_400 && a.bag === 1_000 && a.chain === "robinhood", `baru: mcap ${a?.mcap} bag ${a?.bag} chain ${a?.chain}`);
  harap(!!a && a.ca === CA_EVM && a.isi === "do not tail I haven't checked if larp or not" && a.thesisKe === null, `baru: ca & isi & thesisKe=null`);
  const b = parseThesisCopyfomo(CONTOH.diperbarui);
  harap(!!b && b.jenis === "diperbarui" && b.thesisKe === 8 && b.mcap === 6_270_000 && b.bag === 133_800 && b.chain === "bsc", `diperbarui: jenis ${b?.jenis} #${b?.thesisKe} mcap ${b?.mcap} bag ${b?.bag} chain ${b?.chain}`);
  harap(!!b && b.isi === "slowly then all at once !\naccumulation is happening here", `diperbarui: isi multi-baris → ${JSON.stringify(b?.isi)}`);
  const c = parseThesisCopyfomo(CONTOH.tanpaMcap);
  harap(!!c && c.mcap === null && c.bag === 2_300 && c.chain === "solana" && c.ca === CA_SOL, `tanpa mcap: mcap null, chain solana, CA Solana peka huruf`);
  harap(parseThesisCopyfomo(CONTOH.bukanThesis) === null, "alert beli (bukan thesis) → null");
  harap(parseThesisCopyfomo(CONTOH.tanpaCa) === null, "thesis tanpa CA → null");
}

// ---------------------------------------------------------------------------
// 2–4. DB in-memory: conviction, konfluensi alpha, thesisToken, sumberThesisTerbaru
// ---------------------------------------------------------------------------
const DDL_MEMORI = [
  "CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)",
  "CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT, symbol TEXT, price_usd REAL, mcap_usd REAL, liquidity_usd REAL, pair_created_at INTEGER)",
  "CREATE TABLE sinyal (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, token_id INTEGER, sumber TEXT, kekuatan REAL, detail TEXT)",
  "CREATE TABLE dm_pantau (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, dari TEXT, chat_id TEXT, msg_id INTEGER, teks TEXT, ca_json TEXT)",
  "CREATE TABLE kol_alert (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, handle TEXT, arah TEXT, symbol TEXT, nama TEXT, chain TEXT, ca TEXT, size_usd REAL, harga REAL, mcap_usd REAL, umur_menit REAL, pair TEXT, kelipatan REAL, teks TEXT)",
  "CREATE TABLE narasi_pesan (id INTEGER PRIMARY KEY AUTOINCREMENT, dm_id INTEGER, pada INTEGER, chat TEXT, ca_json TEXT, simbol TEXT, chain TEXT, narasi TEXT, tema TEXT, jenis TEXT, caller TEXT, callers_json TEXT, sentimen TEXT, model TEXT, status TEXT, diproses_pada INTEGER)",
  "CREATE TABLE caller_stat (caller TEXT PRIMARY KEY, n_ca INTEGER, n_dinilai INTEGER, n_lari INTEGER, n_belum_ada INTEGER, hit_rate REAL, lari_median REAL, lari_maks REAL, pertama_pada INTEGER, terakhir_pada INTEGER, diperbarui_pada INTEGER)",
  "CREATE TABLE sumber_china (id INTEGER PRIMARY KEY AUTOINCREMENT, sumber TEXT, jenis TEXT, chain TEXT, handle TEXT, wallet TEXT, ca TEXT, skor REAL, peringkat INTEGER, kunci TEXT UNIQUE, json_mentah TEXT, pada INTEGER, dicatat INTEGER)",
  "CREATE TABLE rh_tape (id INTEGER PRIMARY KEY AUTOINCREMENT, id_sumber TEXT UNIQUE, ts_ms INTEGER, tx TEXT, side TEXT, usd REAL, amount REAL, price REAL, handle TEXT, wallet TEXT, token TEXT, symbol TEXT, chain TEXT, mcap REAL, liquidity REAL, pair_created_at INTEGER, new_position INTEGER, is_stock INTEGER, json_mentah TEXT, diterima_pada INTEGER)",
  "CREATE TABLE token_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, ts INTEGER, price_usd REAL, mcap_usd REAL)",
  "CREATE TABLE wb_tape (id INTEGER PRIMARY KEY AUTOINCREMENT, id_sumber TEXT UNIQUE, ts_ms INTEGER, chain TEXT, sumber TEXT, handle TEXT, wallet TEXT, side TEXT, usd REAL, token_symbol TEXT, token_name TEXT, pair_address TEXT, token_address TEXT, json_mentah TEXT, diterima_pada INTEGER)",
  "CREATE TABLE kol_fomo_events (id TEXT PRIMARY KEY, trader_id TEXT, handle TEXT, type TEXT, chain TEXT, token_address TEXT, ticker TEXT, usd_value REAL, mcap_usd REAL, price_usd REAL, is_first_buy INTEGER, occurred_at INTEGER, captured_at INTEGER, payload_json TEXT)",
];

/** Skema minimal tabel yang dibaca thesisKol.ts + migrasi 047 asli (dijalankan per statement, pola database.ts). */
function dbMemori(): Database.Database {
  const db = new Database(":memory:");
  const m047 = fs.readFileSync(new URL("../db/migrations/047_thesis_kol.sql", import.meta.url), "utf8");
  const stmts = [...DDL_MEMORI, ...m047.split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter((s) => s.length > 0)];
  for (const s of stmts) db.prepare(s).run();
  return db;
}

interface EfekUji extends EfekThesis { sinyal: string[]; umum: string[]; catatan: Array<{ tokenId: number; sumber: string; kekuatan: number }>; db: Database.Database | null }
function efekUji(): EfekUji {
  const e: EfekUji = {
    sinyal: [], umum: [], catatan: [], db: null,
    kirimSinyal: (k) => { e.sinyal.push(k); },
    kirimUmum: (p) => { e.umum.push(p); },
    catat: (p) => { e.catatan.push(p); e.db?.prepare("INSERT INTO sinyal (pada, token_id, sumber, kekuatan, detail) VALUES (?, ?, ?, ?, ?)").run(Date.now(), p.tokenId, p.sumber, p.kekuatan, p.detail); },
    skorWallet: async () => 61,
  };
  return e;
}
type BarisAlertUji = Parameters<typeof nilaiConviction>[1];

// [3c] rekam jejak caller alpha & label good caller di kartu konfluensi (user 14 Sep 2026) — DB in-memory TERPISAH
// supaya hitungan caller di [4] tidak berubah.
async function ujiRekamCaller(): Promise<void> {
  console.log("[3c] rekam caller alpha & label GOOD CALLER (DB in-memory)");
  const db = dbMemori();
  const efek = efekUji(); efek.db = db;
  const kini = Date.now();
  const insTok = db.prepare("INSERT INTO tokens (chain, address, symbol, price_usd, mcap_usd) VALUES ('solana', ?, ?, 1, 100000)");
  const insSnap = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd) VALUES (?, ?, ?, ?)");
  const insPost = db.prepare("INSERT INTO caller_post (caller, ca, chain, chat, dm_id, pada, ke_n) VALUES (?, ?, 'solana', 'fomomulti', ?, ?, 1)");
  let dm = 100;
  const tanam = (caller: string, awalan: string, larian: number[]): void => {
    larian.forEach((lari, i) => {
      const ca = `${awalan}${i}`.padEnd(44, "x");
      const tid = Number(insTok.run(ca, `${awalan}${i}`).lastInsertRowid);
      const pada = kini - 30 * 3600e3 - i * 60e3;
      for (const [dt, p] of [[60e3, 1], [3600e3, lari], [7200e3, lari * 0.9], [10800e3, 1.05]] as const) insSnap.run(tid, pada + dt, p, p * 1e5);
      insPost.run(caller, ca, dm++, pada);
    });
  };
  tanam("fomo 940", "GOOD", [3.5, 3.5, 3.5, 3.5, 1.2, 1.2]);            // 4/6 ≥3×
  tanam("dns_err", "LEMAH", [2, 1.1, 1.1, 1.1, 1.1, 1.1, 1.1, 1.1]);     // 1/8 ≥1,8×
  tanam("biasa_saja", "BIASA", [2, 2, 1.1, 1.1, 1.1, 1.1]);              // 2/6 ≥1,8×, 0 ≥3×
  const rekam = hitungRekamCallerAlpha(db, kini);
  harap(rekam["fomo 940"]?.dinilai === 6 && rekam["fomo 940"]?.x18 === 4 && rekam["fomo 940"]?.x3 === 4, `fomo 940: 6 ternilai, 4 ≥1,8×, 4 ≥3× (dapat ${JSON.stringify(rekam["fomo 940"])})`);
  harap(labelCallerAlpha(rekam["fomo 940"]).jenis === "good" && labelCallerAlpha(rekam["dns_err"]).jenis === "lemah" && labelCallerAlpha(rekam["biasa_saja"]).jenis === "biasa" && labelCallerAlpha(undefined).jenis === "kurang",
    "label: good / lemah / biasa / belum terbukti");
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?)").run("alpha_caller_rekam", JSON.stringify({ pada: kini, hari: 14, data: rekam }));
  const CAK = "KONFBARU".padEnd(44, "x");
  insPost.run("fomo 940", CAK, dm++, kini - 5 * 60e3);
  insPost.run("pendatang", CAK, dm++, kini - 3 * 60e3);
  harap(cekKonfluensiAlpha(db, efek, kini) === 1, "konfluensi baru terkirim");
  const kartu = efek.sinyal[efek.sinyal.length - 1] ?? "";
  harap(/⭐ Good caller ikut: fomo 940/.test(kartu), "kartu menyebut good caller di baris atas");
  harap(/fomo 940@fomomulti 🔎penemu — ✅ GOOD CALLER 67% ≥1,8× · 67% ≥3× dari 6 token/.test(kartu), "baris penemu: label GOOD CALLER + angka rekam jejak");
  harap(/pendatang@fomomulti — ❔ belum terbukti \(0 token ternilai\)/.test(kartu) && !/pendatang@fomomulti 🔎penemu/.test(kartu), "caller baru 2 mnt kemudian: bukan penemu, belum terbukti");
  console.log("    " + potong(kartu.replace(/\n/g, " | "), 300));
}

async function ujiConviction(): Promise<void> {
  console.log("[2] conviction sintetis (DB in-memory)");
  const db = dbMemori();
  const efek = efekUji(); efek.db = db;
  const param: ParamConviction = { beliKeN: 3, thesisJam: 48, maksKelipatanDariPertama: 2.5 };
  const t0 = Date.now() - 3 * 3600e3;
  db.prepare("INSERT INTO tokens (chain, address, symbol, price_usd, mcap_usd) VALUES ('robinhood', ?, 'INCEL', 0.0009, 900000)").run(CA_EVM);
  const insAlert = db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, harga, mcap_usd) VALUES (?, ?, ?, 'INCEL', 'robinhood', ?, ?, ?, ?)");
  const alertTerakhir = (): BarisAlertUji => db.prepare("SELECT * FROM kol_alert ORDER BY id DESC LIMIT 1").get() as BarisAlertUji;
  // kursor pertama kali: MAX(id) → tidak ada sinyal dari alert lama
  insAlert.run(t0, "DegenToDisciple", "beli", CA_EVM, 500, 0.0005, 500_000);
  let r = await prosesAlertBaru(db, param, efek);
  harap(r.dibaca === 0 && efek.sinyal.length === 0, "tick pertama hanya memasang kursor (tidak menyemprot alert lama)");
  insAlert.run(t0 + 30 * 60e3, "DegenToDisciple", "beli", CA_EVM, 700, 0.0006, 600_000);
  r = await prosesAlertBaru(db, param, efek);
  harap(r.dibaca === 1 && efek.sinyal.length === 0, "beli ke-2 tanpa thesis diperbarui → belum conviction");
  // thesis diperbarui + beli ke-3
  const idTh = simpanThesisCopyfomo(CONTOH.diperbarui.replace("0x6ff45323817d1d53bbb8a8dfba9245ae74057777", CA_EVM).replace("sadcrissy", "DegenToDisciple"), { dmId: 11535, pada: t0 + 40 * 60e3 }, db);
  harap(idTh !== null, `thesis diperbarui tersimpan (id ${idTh}, ke_n dari '#8')`);
  harap(simpanThesisCopyfomo(CONTOH.diperbarui, { dmId: 11535, pada: t0 }, db) === null, "dm_id sama → tidak disimpan dua kali");
  insAlert.run(t0 + 60 * 60e3, "DegenToDisciple", "beli", CA_EVM, 900, 0.0009, 900_000);
  r = await prosesAlertBaru(db, param, efek);
  harap(efek.sinyal.length === 1 && efek.catatan.length === 1 && efek.catatan[0]!.sumber === "conviction" && efek.catatan[0]!.kekuatan === 3, "3 alert beli + thesis → 1 sinyal conviction (kekuatan 3)");
  harap(/CONVICTION DegenToDisciple beli ke-3 \$INCEL \(robinhood\)/.test(efek.sinyal[0] ?? "") && /wallet: 61/.test(efek.sinyal[0] ?? "") && /thesis: 'slowly/.test(efek.sinyal[0] ?? ""), "kartu memuat handle, ke-N, wallet, thesis");
  console.log("    " + potong((efek.sinyal[0] ?? "").replace(/\n/g, " | "), 260));
  // beli ke-4 dalam 24 jam tanpa thesis baru → direm
  insAlert.run(t0 + 70 * 60e3, "DegenToDisciple", "beli", CA_EVM, 100, 0.001, 1_000_000);
  r = await prosesAlertBaru(db, param, efek);
  harap(efek.sinyal.length === 1, "beli ke-4 <24 jam tanpa thesis baru → direm (tidak menyemprot trader DCA)");
  // alert jual lalu beli lagi → tidak ada conviction
  insAlert.run(t0 + 80 * 60e3, "DegenToDisciple", "jual", CA_EVM, 300, 0.0012, 1_200_000);
  insAlert.run(t0 + 90 * 60e3, "DegenToDisciple", "beli", CA_EVM, 300, 0.0012, 1_200_000);
  r = await prosesAlertBaru(db, param, efek);
  const nilaiTerakhir = nilaiConviction(db, alertTerakhir(), param);
  harap(efek.sinyal.length === 1 && !nilaiTerakhir.ya && /sudah jual/.test(nilaiTerakhir.alasan), `alert jual → beli berikutnya bukan conviction (${nilaiTerakhir.alasan})`);
  // harga sudah lari > 2,5× dari beli pertama → ditolak
  insAlert.run(t0 + 100 * 60e3, "loganlim_x", "beli", CA_EVM, 100, 0.001, 1_000_000);
  insAlert.run(t0 + 101 * 60e3, "loganlim_x", "beli", CA_EVM, 100, 0.002, 2_000_000);
  insAlert.run(t0 + 102 * 60e3, "loganlim_x", "beli", CA_EVM, 100, 0.003, 3_000_000);
  r = await prosesAlertBaru(db, param, efek);
  const n3 = nilaiConviction(db, alertTerakhir(), param);
  harap(efek.sinyal.length === 1 && !n3.ya && /harga sudah/.test(n3.alasan), `beli ke-3 tapi harga 3× dari pertama → ditolak (${n3.alasan})`);

  console.log("[3] konfluensi alpha sintetis");
  const now = Date.now();
  db.prepare("INSERT INTO caller_post (caller, ca, chain, chat, dm_id, pada, ke_n) VALUES ('xbrazilzz', ?, 'robinhood', 'alphachat', 1, ?, 1)").run(CA_EVM, now - 50 * 60e3);
  db.prepare("INSERT INTO caller_stat (caller, n_ca, n_dinilai, n_lari, n_belum_ada, hit_rate, diperbarui_pada) VALUES ('xbrazilzz', 20, 20, 11, 0, 0.55, ?)").run(now);
  db.prepare("INSERT INTO narasi_pesan (dm_id, pada, chat, ca_json, chain, narasi, jenis, caller, callers_json, status, diproses_pada) VALUES (1, ?, 'alphachat', ?, 'robinhood', 'komunitas incel kuat, dev doxxed', 'thesis', 'xbrazilzz', '[\"xbrazilzz\"]', 'ok', ?)").run(now - 50 * 60e3, JSON.stringify([CA_EVM]), now);
  const nSinyalSebelum = efek.sinyal.length;
  harap(cekKonfluensiAlpha(db, efek, now) === 0 && efek.umum.length === 0, "1 caller → belum konfluensi");
  db.prepare("INSERT INTO caller_post (caller, ca, chain, chat, dm_id, pada, ke_n) VALUES ('DNS_ERR', ?, 'robinhood', 'alphachat', 2, ?, 1)").run(CA_EVM, now - 10 * 60e3);
  db.prepare("INSERT INTO narasi_pesan (dm_id, pada, chat, ca_json, chain, narasi, jenis, caller, callers_json, status, diproses_pada) VALUES (2, ?, 'alphachat', ?, 'robinhood', 'incel runner ke-2', 'call', 'DNS_ERR', '[\"DNS_ERR\"]', 'ok', ?)").run(now - 10 * 60e3, JSON.stringify([CA_EVM]), now);
  harap(cekKonfluensiAlpha(db, efek, now) === 1 && efek.umum.length === 1 && /KONFLUENSI ALPHA \$INCEL/.test(efek.umum[0] ?? "") && /hit 55%/.test(efek.umum[0] ?? ""), "2 caller berbeda ≤2 jam → 1 notify dengan hit rate caller");
  harap(efek.catatan.some((c) => c.sumber === "alpha-konfluensi" && c.kekuatan === 2), "catatSinyal alpha-konfluensi kekuatan 2");
  harap(efek.sinyal.length === nSinyalSebelum + 1 && efek.sinyal[efek.sinyal.length - 1] === efek.umum[0], "kartu konfluensi juga ke penerima sinyal (13 Sep 2026, $CATS)");
  harap(cekKonfluensiAlpha(db, efek, now + 60e3) === 0, "tick berikutnya → dedup kv (tidak dikirim ulang)");
  console.log("    " + potong((efek.umum[0] ?? "").replace(/\n/g, " | "), 220));

  console.log("[3b] kartu KELUAR konfluensi (DB in-memory, user 13 Sep 2026)");
  const nS = efek.sinyal.length;
  harap(cekKeluarKonfluensi(db, efek, now) === 0 && efek.sinyal.length === nS, "tick pertama hanya memasang kursor (jual lama tidak disemprot)");
  // pemegang copyfomo: DegenToDisciple punya alert beli CA ini di [2] → jual sekarang
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, harga, mcap_usd, kelipatan) VALUES (?, 'DegenToDisciple', 'jual', 'INCEL', 'robinhood', ?, 800, 0.002, 2000000, 3.1)").run(now + 60e3, CA_EVM);
  // penjual acak tanpa beli tercatat → diabaikan
  db.prepare("INSERT INTO rh_tape (id_sumber, ts_ms, side, usd, handle, wallet, token, chain, mcap, diterima_pada) VALUES ('rhJ1', ?, 'sell', 50, 'orangacak', '0xdead', ?, 'robinhood', 2000000, ?)").run(now + 60e3, CA_EVM, now);
  // caller yang disebut kartu konfluensi (xbrazilzz) jual lewat rh_tape → kartu walau belinya tidak tercatat
  db.prepare("INSERT INTO rh_tape (id_sumber, ts_ms, side, usd, handle, wallet, token, chain, mcap, diterima_pada) VALUES ('rhJ2', ?, 'sell', 400, 'xbrazilzz', '0xbeef', ?, 'robinhood', 2100000, ?)").run(now + 90e3, "0x" + CA_EVM.slice(2).toUpperCase(), now);
  // token tanpa konfluensi → diabaikan
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd) VALUES (?, 'DegenToDisciple', 'jual', 'LAIN', 'solana', ?, 100, 50000)").run(now + 60e3, CA_SOL);
  const nKel = cekKeluarKonfluensi(db, efek, now + 2 * 60e3);
  harap(nKel === 2 && efek.sinyal.length === nS + 2 && efek.umum.length >= 3, `2 pemegang jual → 2 kartu KELUAR ke sinyal & umum (dapat ${nKel})`);
  const kA = efek.sinyal[nS] ?? "", kB = efek.sinyal[nS + 1] ?? "";
  harap(/🔴 KELUAR KONFLUENSI \$INCEL \(robinhood\): DegenToDisciple \(ikut pegang\) JUAL \$800 di 3\.1x · via copyfomo/.test(kA) && /ℹ️ Jual wallet grup alpha/.test(kA), "kartu copyfomo: handle, ikut pegang, ukuran, kelipatan, catatan grup tak terlihat");
  harap(/xbrazilzz \(disebut di kartu\)/.test(kB) && /Sudah keluar: DegenToDisciple, xbrazilzz \(1 dari 2 yang disebut\)/.test(kB) && /📋 CA: /.test(kB), "kartu caller disebut: daftar keluar & hitungan yang disebut, ada CA");
  console.log("    " + potong(kB.replace(/\n/g, " | "), 260));
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd) VALUES (?, 'DegenToDisciple', 'jual', 'INCEL', 'robinhood', ?, 200, 1900000)").run(now + 150e3, CA_EVM);
  harap(cekKeluarKonfluensi(db, efek, now + 3 * 60e3) === 0, "jual lagi oleh handle yang sama ≤6 jam → direm");
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd) VALUES (?, 'loganlim_x', 'jual', 'INCEL', 'robinhood', ?, 300, 1800000)").run(now + 70 * 60e3, CA_EVM);
  harap(cekKeluarKonfluensi(db, efek, now + 71 * 60e3) === 0, "jual > 1 jam setelah kartu konfluensi → tidak dilapor (user 14 Sep)");
  // bersihkan baris [3b] supaya hitungan caller/jual di [4] tetap seperti semula
  db.prepare("DELETE FROM kol_alert WHERE arah = 'jual' AND pada >= ?").run(now + 60e3);
  db.prepare("DELETE FROM rh_tape WHERE id_sumber IN ('rhJ1', 'rhJ2')").run();

  console.log("[4] thesisToken & sumberThesisTerbaru (DB in-memory)");
  const caHurufBesar = "0x" + CA_EVM.slice(2).toUpperCase();
  db.prepare("INSERT INTO rh_tape (id_sumber, ts_ms, side, usd, handle, wallet, token, chain, mcap, diterima_pada) VALUES ('rh1', ?, 'buy', 250, 'degenwin67', '0xabc', ?, 'robinhood', 800000, ?)").run(now - 30 * 60e3, caHurufBesar, now);
  db.prepare("INSERT INTO sumber_china (sumber, jenis, chain, handle, ca, skor, kunci, json_mentah, pada, dicatat) VALUES ('985monitor', 'event', 'robinhood', 'onepeterrr', ?, 400, '985:ev:1', '{\"sisi\":\"buy\",\"symbol\":\"INCEL\"}', ?, ?)").run(CA_EVM, now - 20 * 60e3, now);
  db.prepare("INSERT INTO kol_fomo_events (id, trader_id, handle, type, chain, token_address, usd_value, occurred_at, payload_json) VALUES ('k1', 't1', 'equivocal', 'thesis', 'robinhood', ?, 0, ?, '{\"comment\":\"pretty sure hit 10m\"}')").run(CA_EVM, now - 15 * 60e3);
  const t = thesisTokenDb(db, caHurufBesar, undefined, now);
  const per = new Map(t.perCaller.map((c) => [c.handle.toLowerCase(), c]));
  harap(t.ca === CA_EVM && t.chain === "robinhood", `CA dinormalkan & chain terdeteksi (${t.chain})`);
  harap(t.jumlahCaller === 7, `jumlah caller lintas sumber = 7 (dapat ${t.jumlahCaller}: ${t.perCaller.map((c) => c.handle + "[" + c.sumber.join("+") + "]").join(", ")})`);
  const d = per.get("degentodisciple");
  // 5 beli (t0, +30, +60, +70, +90 mnt) $500+700+900+100+300, 1 jual
  harap(!!d && d.nBeli === 5 && d.nJual === 1 && d.keN === 5 && d.usdTotal === 2500 && d.mcapPertama === 500_000 && d.thesisTerakhir?.jenis === "diperbarui", `DegenToDisciple: beli 5 jual 1 usd 2500 MC awal 500k thesis diperbarui (dapat beli ${d?.nBeli} jual ${d?.nJual} usd ${d?.usdTotal})`);
  const x = per.get("xbrazilzz");
  harap(!!x && x.sumber.includes("alpha") && x.hitRateCaller === 0.55 && (x.thesisTerakhir?.teks ?? "").includes("incel kuat"), "xbrazilzz: alpha, hit rate 0.55, thesis dari narasi_pesan");
  harap(per.get("degenwin67")?.sumber.includes("rh_tape") === true && per.get("onepeterrr")?.sumber.includes("985") === true && per.get("equivocal")?.thesisTerakhir?.teks === "pretty sure hit 10m", "rh_tape, 985, kolfomo (komentar thesis) terbaca");
  harap(t.konfluensi.copyfomo === 2 && t.konfluensi.alpha === 2 && t.konfluensi.china === 1 && t.konfluensi.rhTape === 1 && t.konfluensi.total === 6, `konfluensi 24 jam: ${JSON.stringify(t.konfluensi)}`);
  harap(t.conviction.some((c) => c.handle === "DegenToDisciple" && c.keN === 5 && !c.belumJual) && t.conviction.some((c) => c.handle === "loganlim_x" && c.keN === 3 && c.belumJual), `conviction[]: ${JSON.stringify(t.conviction.map((c) => [c.handle, c.keN, c.belumJual]))}`);
  console.log("    ringkasan:\n      " + t.ringkasan.replace(/\n/g, "\n      "));
  const s = sumberThesisTerbaru(6, db, now);
  const s0 = s.find((r2) => r2.ca === CA_EVM);
  harap(!!s0 && s0.skor === 100 && s0.sumber.includes("conviction") && s0.sumber.includes("thesis") && s0.sumber.includes("alpha-konfluensi") && s0.sumber.includes("narasi"), `sumberThesisTerbaru: skor ${s0?.skor} sumber ${s0?.sumber.join(",")}`);
  console.log("    " + potong(s0?.alasan ?? "", 200));
}

// ---------------------------------------------------------------------------
// Rasio parse pada data nyata (dump JSON dari server readonly, atau DB lokal readonly)
// ---------------------------------------------------------------------------
function ujiNyata(rows: Array<{ id: number; pada: number; teks: string }>): void {
  console.log(`[nyata] ${rows.length} pesan thesis copyfomo`);
  let ok = 0; const gagalRows: typeof rows = [];
  const jenis = { baru: 0, diperbarui: 0 }; const chains = new Map<string, number>(); let mcapAda = 0, keAda = 0;
  for (const r of rows) {
    const p = parseThesisCopyfomo(r.teks);
    if (!p) { gagalRows.push(r); continue; }
    ok++; jenis[p.jenis]++; chains.set(p.chain ?? "?", (chains.get(p.chain ?? "?") ?? 0) + 1);
    if (p.mcap !== null) mcapAda++; if (p.thesisKe !== null) keAda++;
  }
  console.log(`  terparse ${ok}/${rows.length} = ${(100 * ok / Math.max(1, rows.length)).toFixed(1)} % (target ≥95 %) · baru ${jenis.baru} diperbarui ${jenis.diperbarui} · mcap ada ${mcapAda} · '#N' ada ${keAda} · chain ${[...chains].map(([c, n]) => `${c}:${n}`).join(" ")}`);
  console.log("  5 contoh mentah dipangkas → hasil parse:");
  for (const r of rows.slice(-5)) {
    const p = parseThesisCopyfomo(r.teks);
    console.log(`   #${r.id} ${JSON.stringify(potong(r.teks.replace(/\n/g, "⏎"), 150))}`);
    console.log(`      → ${p ? `${p.handle} ${p.jenis} $${p.symbol} ${p.chain} mcap ${p.mcap} bag ${p.bag} #${p.thesisKe} ca ${p.ca.slice(0, 10)}… isi "${potong(p.isi.replace(/\n/g, " "), 60)}"` : "GAGAL"}`);
  }
  if (gagalRows.length > 0) {
    console.log(`  gagal parse (${gagalRows.length}):`);
    for (const r of gagalRows.slice(0, 10)) console.log(`   #${r.id} ${JSON.stringify(potong(r.teks.replace(/\n/g, "⏎"), 200))}`);
  }
  if (ok / Math.max(1, rows.length) < 0.95) gagal++;
}

(async () => {
  const jsonPath = arg("--json");
  const dbPath = arg("--db");
  if (jsonPath) {
    const raw = JSON.parse(fs.readFileSync(jsonPath, "utf8")) as { thesis: Array<{ id: number; pada: number; teks: string }> };
    ujiNyata(raw.thesis);
  } else if (dbPath) {
    const db = new Database(dbPath, { readonly: true });
    const rows = db.prepare("SELECT id, pada, teks FROM dm_pantau WHERE dari = 'copyfomo_bot' AND (teks LIKE '%posted a thesis on%' OR teks LIKE '%updated their thesis%') ORDER BY id DESC LIMIT 3000").all() as Array<{ id: number; pada: number; teks: string }>;
    db.close();
    ujiNyata(rows.reverse());
  } else {
    ujiParser();
    await ujiConviction();
    await ujiRekamCaller();
  }
  console.log(gagal === 0 ? "\nSEMUA UJI LOLOS" : `\n${gagal} UJI GAGAL`);
  process.exit(gagal === 0 ? 0 : 1);
})().catch((err) => { console.error(err); process.exit(1); });
