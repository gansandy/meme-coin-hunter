// Uji parser + pencocokan varian T (pemicu tweet) TANPA membuka posisi dan TANPA menulis DB.
//   npx tsx src2/alat/uji-tweet.ts                          → parse 3 contoh bawaan (tanpa kandidat)
//   npx tsx src2/alat/uji-tweet.ts --db data/hunter.db      → + kandidat mode a/b dari DB (dibuka READONLY)
//   npx tsx src2/alat/uji-tweet.ts --tokens-json dump.json  → + kandidat dari salinan tabel tokens (JSON, dari DB server readonly)
//   npx tsx src2/alat/uji-tweet.ts --teks pesan.txt [--pada <ms>]  → parse pesan repost nyata dari file
//   npx tsx src2/alat/uji-tweet.ts --db data/hunter.db --latensi   → statistik latensi channel dari tweet_pemicu
// Tidak memuat config: daftar akun dan chain ditetapkan di sini (sama dengan default config tweet).
import fs from "node:fs";
import Database from "better-sqlite3";
import type { Chain } from "../collectors/types.js";
import {
  cariTokenBaru, cariTokenLama, ekstrakKataKunci, parsePesanTweet, pilihPemimpinPerChain, statistikLatensi, waktuDariSnowflake,
  type KandidatToken,
} from "../belajar/tweetPemicu.js";

const AKUN = ["elonmusk", "realDonaldTrump", "cz_binance", "heyibinance"];
const CHAIN_PRIORITAS: Record<string, Chain> = { elonmusk: "robinhood", realdonaldtrump: "robinhood", cz_binance: "bsc", heyibinance: "bsc" };
const SEMUA_CHAIN: Chain[] = ["robinhood", "bsc", "base", "solana"];
const SARING = { liqMinUsd: 5_000, pajakMaksPct: 2, bundleMaksPct: 30 };

// Tiga bentuk pesan repost yang lazim (ID snowflake berbentuk nyata: (id >> 22) + 1288834974657 = waktu buat).
const CONTOH: Array<{ nama: string; pada: number; teks: string }> = [
  {
    nama: "Elon via X, cashtag + frasa nama",
    pada: Date.parse("2026-09-10T02:30:27.000Z"),
    teks: "🐦 Elon Musk (@elonmusk) tweeted:\n\nKekius Maximus returns 🐸⚔️ $KEKIUS\n\nhttps://x.com/elonmusk/status/2097875267736310324",
  },
  {
    nama: "Trump, huruf besar semua, tautan tanpa protokol",
    pada: Date.parse("2026-09-09T22:11:20.000Z"),
    teks: "Donald J. Trump @realDonaldTrump\nTHE GOLDEN AGE OF AMERICA IS HERE. DOGE will save trillions. MAGA!\nx.com/realDonaldTrump/status/2097809947227073151",
  },
  {
    nama: "CZ, kata di awal kalimat + emoji",
    pada: Date.parse("2026-09-10T03:05:09.000Z"),
    teks: "📢 New tweet from @cz_binance\nJust had a great lunch with the team. Broccoli 🥦 is underrated.\n🔗 https://x.com/cz_binance/status/2097884020774801169",
  },
  {
    // Mode b: waktu tweet dibuat 1 menit SEBELUM token BROCCOLI di BSC lahir (7 Sep 2026 10:11 UTC di DB server)
    // sehingga cluster token baru 0–15 mnt sesudah tweet bisa diperagakan dengan data nyata.
    nama: "He Yi, mode b (tweet 1 mnt sebelum token BROCCOLI BSC lahir)",
    pada: Date.parse("2026-09-07T10:10:09.000Z"),
    teks: `He Yi 何一 @heyibinance\nBroccoli 🥦 for everyone!\nhttps://x.com/heyibinance/status/${snowflakeDariWaktu(Date.parse("2026-09-07T10:10:00.000Z"))}`,
  },
];

/** Kebalikan waktuDariSnowflake — hanya untuk membuat contoh uji. */
function snowflakeDariWaktu(ms: number): string {
  return (((BigInt(ms) - 1288834974657n) << 22n) + 4660n).toString();
}

function arg(nama: string): string | null {
  const i = process.argv.indexOf(nama);
  return i > 0 ? process.argv[i + 1] ?? null : null;
}

/** Salinan tabel tokens (JSON dari DB server readonly) → SQLite in-memory dengan kolom yang dipakai pencocokan. */
function dbDariJson(path: string): Database.Database {
  const raw = JSON.parse(fs.readFileSync(path, "utf8")) as { tokens: Array<Record<string, unknown>>; snapshots?: Array<Record<string, unknown>> };
  const db = new Database(":memory:");
  db.prepare(`CREATE TABLE tokens (id INTEGER PRIMARY KEY, chain TEXT, address TEXT, symbol TEXT, name TEXT, first_seen_at INTEGER, pair_created_at INTEGER,
      price_usd REAL, liquidity_usd REAL, holder_count INTEGER, gmgn_json TEXT, security_json TEXT)`).run();
  db.prepare("CREATE TABLE token_snapshots (token_id INTEGER, ts INTEGER, price_usd REAL, holder_count INTEGER)").run();
  const ins = db.prepare("INSERT OR IGNORE INTO tokens (id, chain, address, symbol, name, first_seen_at, pair_created_at, price_usd, liquidity_usd, holder_count, gmgn_json, security_json) VALUES (@id, @chain, @address, @symbol, @name, @first_seen_at, @pair_created_at, @price_usd, @liquidity_usd, @holder_count, @gmgn_json, @security_json)");
  for (const t of raw.tokens) ins.run({ symbol: null, name: null, pair_created_at: null, price_usd: null, liquidity_usd: null, holder_count: null, gmgn_json: null, security_json: null, ...t });
  const insS = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, holder_count) VALUES (@token_id, @ts, @price_usd, @holder_count)");
  for (const s of raw.snapshots ?? []) insS.run({ price_usd: null, holder_count: null, ...s });
  return db;
}

function cetakKandidat(judul: string, daftar: KandidatToken[], pemimpin: Map<Chain, KandidatToken>): void {
  console.log(`  ${judul}: ${daftar.length} kandidat`);
  for (const k of daftar.slice(0, 10)) {
    const lahir = k.pairCreatedAt ?? k.firstSeenAt;
    console.log(
      `    ${pemimpin.get(k.chain) === k ? "★" : " "} $${(k.symbol ?? "?").replace(/^\$/, "")} "${k.name ?? ""}" ${k.chain} ${k.address.slice(0, 10)}… liq $${Math.round(k.liqUsd).toLocaleString("en-US")} holder ${k.holders ?? "?"}` +
        ` (${k.holderPerMenit !== null ? k.holderPerMenit.toFixed(2) + "/mnt" : "?"}) lahir ${lahir ? new Date(lahir).toISOString() : "?"} cocok "${k.cocok}" skor ${k.skor.toFixed(2)}${k.alasanTolak ? ` ✗ ${k.alasanTolak}` : ""}`,
    );
  }
  if (pemimpin.size === 0) console.log("    (tidak ada pemimpin yang lolos)");
}

(async () => {
  const dbPath = arg("--db");
  const jsonPath = arg("--tokens-json");
  const db: Database.Database | null = dbPath ? new Database(dbPath, { readonly: true }) : jsonPath ? dbDariJson(jsonPath) : null;

  if (process.argv.includes("--latensi")) {
    if (!db) { console.log("--latensi butuh --db"); process.exit(1); }
    const st = statistikLatensi(db);
    if (st.length === 0) console.log("tweet_pemicu masih kosong — belum ada pesan channel repost yang terekam.");
    for (const s of st) console.log(`${s.chat}: n=${s.n} median ${s.medianDtk.toFixed(1)} dtk, p90 ${s.p90Dtk.toFixed(1)} dtk, tercepat ${s.minDtk.toFixed(1)} dtk`);
    process.exit(0);
  }

  const teksFile = arg("--teks");
  const contoh = teksFile
    ? [{ nama: teksFile, pada: Number(arg("--pada") ?? Date.now()), teks: fs.readFileSync(teksFile, "utf8") }]
    : CONTOH;
  for (const c of contoh) {
    console.log(`\n=== ${c.nama} ===`);
    const t = parsePesanTweet(c.teks, c.pada, AKUN);
    console.log(`  penulis @${t.penulis ?? "?"} (${t.penulisDikenal ? "dikenal" : "TIDAK dikenal"}) sumber ${t.sumber ?? "-"} id ${t.tweetId ?? "-"}`);
    console.log(`  waktu tweet ${t.waktuTweet ? new Date(t.waktuTweet).toISOString() : "?"} | diterima ${new Date(c.pada).toISOString()} | latensi channel ${t.latensiMs !== null ? (t.latensiMs / 1000).toFixed(1) + " dtk" : "?"}`);
    console.log(`  teks bersih: "${t.teks.replace(/\n/g, " / ")}"`);
    console.log(`  kata kunci: cashtag [${t.kata.cashtag.join(", ")}] kata [${t.kata.kata.join(", ")}] emoji [${t.kata.emoji.join(" ")}] → urutan cocok [${t.kata.semua.join(", ")}]`);
    if (!db || !t.waktuTweet || !t.penulis) continue;
    const chains: Chain[] = [CHAIN_PRIORITAS[t.penulis] ?? "bsc"];
    const lama = cariTokenLama(db, t.kata, t.waktuTweet, SEMUA_CHAIN, SARING.liqMinUsd);
    cetakKandidat(`mode a (token lahir SEBELUM tweet; chain prioritas ${chains.join("/")}, ditampilkan 4 chain)`, lama, pilihPemimpinPerChain(lama, SEMUA_CHAIN));
    const sampai = t.waktuTweet + 15 * 60_000;
    const baru = cariTokenBaru(db, t.kata, t.waktuTweet, SEMUA_CHAIN, sampai, SARING);
    cetakKandidat("mode b (token lahir 0–15 mnt SESUDAH tweet)", baru, pilihPemimpinPerChain(baru, SEMUA_CHAIN));
  }
  // Pemeriksaan snowflake terhadap tweet nyata (ID 1585841080431321088 = 28 Okt 2022, "the bird is freed")
  console.log(`\nsnowflake 1585841080431321088 → ${new Date(waktuDariSnowflake("1585841080431321088") ?? 0).toISOString()} (harapan 28 Okt 2022)`);
  console.log(`ekstrak cepat: ${JSON.stringify(ekstrakKataKunci("Doge to the moon 🚀 $DOGE #Dogecoin").semua)}`);
  process.exit(0);
})().catch((err) => { console.error("GAGAL:", String(err)); process.exit(1); });
