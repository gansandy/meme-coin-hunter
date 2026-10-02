// UJI SINTETIS PARSER CALL KOL (17 Sep 2026) — TANPA jaringan, TANPA LLM.
//   npx tsx src2/alat/uji-kol-call.ts
//
// Bahan uji adalah POSTING NYATA @lordjewawut yang sudah diarsipkan (lihat docs/riset/rekam-jejak-jewawut.md)
// plus beberapa bentuk yang sengaja dibuat untuk menjebak parser. Yang diuji:
//   A. Zona mcap: tangga "25M - 20M - 15M", rentang "3.5m - 2m", satu angka "nunggu di 10M", "MC 8.5m - 9m".
//   B. Ticker & CA: cashtag diambil, saham pasangan Robinhood ($GOOGL/$LLY) dan singkatan ($TP) TIDAK.
//   C. Jenis: rencana / sudah-beli / tp / exit / peringatan / sebut — dari kata yang benar-benar ada di teks.
//   D. Angka yang BUKAN zona (supply burn, saldo wallet) tidak boleh menjadi zona beli.
//   E. hitungHasilCall: zona tersentuh, dasar pengukuran, puncak 24 j/72 j/7 hr, dasar 7 hr — dan `null`
//      ketika data memang tidak ada (tidak pernah dikarang jadi 0).
//   F. pilihSebutan: kembaran sama kuat = AMBIGU (bukan tebakan), chain asing dilaporkan apa adanya,
//      zona mcap & chain eksplisit memutus pilihan.
//   G. resolusiSebutan: urutan DB → cache harian → DexScreener → GeckoTerminal, dengan sumber sintetis.
//   H. hitungHasilCall dari harga_backfill: hasilnya berlabel `dariBackfill`, snapshot nyata selalu menang,
//      dan tanpa rasio mcap hasilnya KOSONG (mcap tidak pernah dikarang dari harga).
import Database from "better-sqlite3";
import {
  bacaAngkaSkala, ekstrakCall, ekstrakCallTicker, hitungHasilCall, horizonDariRencana, kelasDariPosting,
  pilihKandidat, pilihSebutan, resolusiSebutan,
  arahCall, callMasukSebelumnya, formatKartuCall, jendelaTicker, koreksiArah, ringkasRekamJejak, simpanCall, susunKartuKeluar, porsiTpDariTeks,
  type KandidatSebutan, type SumberSebutan,
} from "../belajar/kolCall.js";
import { jalankanMigrasiKe } from "../db/database.js";
import type { TokenRow } from "../db/repos.js";

let lulus = 0, gagal = 0;
function cek(nama: string, kondisi: boolean, detail = ""): void {
  if (kondisi) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? " — " + detail : ""}`); }
}

console.log("\nA. Angka berskala");
cek("3.5m = 3,5 jt", bacaAngkaSkala("3.5", "m") === 3_500_000);
cek("800k = 800 rb", bacaAngkaSkala("800", "k") === 800_000);
cek("42,042 tanpa satuan = 42.042 (ribuan, kartu badidogbot)", bacaAngkaSkala("42,042", "") === 42_042);
cek("1,234,567 = 1.234.567", bacaAngkaSkala("1,234,567", "") === 1_234_567);
cek("1,5 jt tetap desimal", bacaAngkaSkala("1,5", "jt") === 1_500_000);
cek("1B = 1 miliar", bacaAngkaSkala("1", "B") === 1_000_000_000);
cek("2,5 jt = 2,5 jt", bacaAngkaSkala("2,5", "jt") === 2_500_000);

console.log("\nB. Zona & jenis dari posting nyata");
const argus = ekstrakCall("gamble gembel with size $ARGUS @Arguspad 25M - 20M - 15M 0xece5ca8bf9220718e5727754026757512212cb3c");
cek("ARGUS: ticker terbaca", argus.ticker[0] === "ARGUS", JSON.stringify(argus.ticker));
cek("ARGUS: CA terbaca", argus.ca[0] === "0xece5ca8bf9220718e5727754026757512212cb3c");
cek("ARGUS: chain arc (dari @Arguspad)", argus.chain === "arc", String(argus.chain));
cek("ARGUS: tangga 25/20/15 jt", JSON.stringify(argus.zona) === JSON.stringify([25e6, 20e6, 15e6]), JSON.stringify(argus.zona));
cek("ARGUS: zona 15–25 jt", argus.zonaLo === 15e6 && argus.zonaHi === 25e6);

const optimus = ekstrakCall("rencana serokan ke 2 @Optimus_RH , ane nunggu di 3.5m - 2m siapa tau terjemput $OPTIMUS");
cek("OPTIMUS: jenis rencana", optimus.jenis === "rencana", optimus.jenis);
cek("OPTIMUS: zona 2–3,5 jt", optimus.zonaLo === 2e6 && optimus.zonaHi === 3.5e6, JSON.stringify(optimus.zona));
cek("OPTIMUS: satuan mcap", optimus.satuan === "mcap");

const kamis = ekstrakCall("list kamis serok ane : $INDEX - MC 8.5m - 9m $VEX - MC 3m - 3.5m $PONS MC 38m - 40m slow cook - play with size");
cek("kamis serok: 3 ticker", JSON.stringify(kamis.ticker) === JSON.stringify(["INDEX", "VEX", "PONS"]), JSON.stringify(kamis.ticker));
cek("kamis serok: jenis rencana", kamis.jenis === "rencana", kamis.jenis);
cek("kamis serok: rentang penuh 3–40 jt", kamis.zonaLo === 3e6 && kamis.zonaHi === 40e6, JSON.stringify(kamis.zona));

const index10 = ekstrakCall("$INDEX ane nunggu di 10M , aped with size ambil 20-30% sepertinya bisa 0x56910d4409f3a0c78c64dd8d0545ff0705389870");
cek("INDEX: jenis rencana", index10.jenis === "rencana", index10.jenis);
cek("INDEX: zona 10 jt", index10.zonaLo === 10e6 && index10.zonaHi === 10e6, JSON.stringify(index10.zona));

console.log("\nC. Jenis lain");
cek("terjemput = sudah-beli", ekstrakCall("kebangun ada notif,terjemput semua $PONS $VEX $INDEX , lanjut turu").jenis === "sudah-beli");
const akum = ekstrakCall("ane akumulasi $QUBIT gaes, ga tau ke depan bagaimana cuma masih yakin aja");
cek("akumulasi = sudah-beli", akum.jenis === "sudah-beli", akum.jenis);
const tp1b = ekstrakCall("$PONS set limit TP di 1B");
cek("limit TP = tp", tp1b.jenis === "tp", tp1b.jenis);
cek("limit TP: target 1B", tp1b.target === 1_000_000_000, String(tp1b.target));
cek("sell init = exit", ekstrakCall("ane sudah sell init $QUBIT di 800 an tadi, sisa bag doang").jenis === "exit");
cek("rug = peringatan", ekstrakCall("kebanyakan coin rug, $VYNEX hati-hati").jenis === "peringatan");
cek("obrolan biasa = sebut", ekstrakCall("$PONS world order 🚀").jenis === "sebut");

console.log("\nC2. Zona per ticker pada posting multi-token");
const TEKS_KAMIS = "list kamis serok ane : $INDEX - MC 8.5m - 9m $VEX - MC 3m - 3.5m $PONS MC 38m - 40m slow cook - play with size";
const kIndex = ekstrakCallTicker(TEKS_KAMIS, "INDEX");
const kVex = ekstrakCallTicker(TEKS_KAMIS, "VEX");
const kPons = ekstrakCallTicker(TEKS_KAMIS, "PONS");
cek("INDEX dapat 8,5–9 jt", kIndex.zonaLo === 8.5e6 && kIndex.zonaHi === 9e6, JSON.stringify(kIndex.zona));
cek("VEX dapat 3–3,5 jt", kVex.zonaLo === 3e6 && kVex.zonaHi === 3.5e6, JSON.stringify(kVex.zona));
cek("PONS dapat 38–40 jt", kPons.zonaLo === 38e6 && kPons.zonaHi === 40e6, JSON.stringify(kPons.zona));
cek("jenis tetap rencana untuk ketiganya", kIndex.jenis === "rencana" && kVex.jenis === "rencana" && kPons.jenis === "rencana");
const satu = ekstrakCallTicker("rencana serokan ke 2 @Optimus_RH , ane nunggu di 3.5m - 2m siapa tau terjemput $OPTIMUS", "OPTIMUS");
cek("satu ticker di akhir kalimat tetap dapat zonanya", satu.zonaLo === 2e6 && satu.zonaHi === 3.5e6, JSON.stringify(satu.zona));

console.log("\nD. Jebakan");
const burn = ekstrakCall("Over 25% of the total $PONS supply has now been burned, 30% burn");
cek("supply burn bukan zona", burn.zona.length === 0 && burn.zonaLo === null, JSON.stringify(burn.zona));
const saham = ekstrakCall("conviction play - slow cook - longterm $QUBIT token yang paired $GOOGL , masih undervalue");
cek("saham pasangan dibuang", JSON.stringify(saham.ticker) === JSON.stringify(["QUBIT"]), JSON.stringify(saham.ticker));
cek("tanpa token = tanpa ticker/CA", ekstrakCall("selamat pagi gaes, jangan lupa maem!").ticker.length === 0);
const tpZona = ekstrakCall("serok $TENDIES di 12m - 10m lalu TP bertahap");
cek("rencana+TP: zona tetap terbaca", tpZona.jenis === "rencana" && tpZona.zonaLo === 10e6, `${tpZona.jenis} ${JSON.stringify(tpZona.zona)}`);

console.log("D2. Token kembar: zona mcap memilih token yang benar");
const barisTok = (id: number, chain: string, mcap: number, liq: number): TokenRow => ({
  id, chain, address: "0x" + id, pair_address: null, symbol: "OPTIMUS", name: null, first_seen_at: 0, last_updated_at: 0,
  pair_created_at: null, price_usd: null, mcap_usd: mcap, liquidity_usd: liq, vol24h_usd: null, vol1h_usd: null,
  buys1h: null, sells1h: null, buys24h: null, sells24h: null, holder_count: null, source: null, status: "NEW",
  reject_reason: null, security_json: null, holders_json: null, narrative_tags: null, last_score: null,
  last_scored_at: null, gmgn_json: null,
});
const tokRh = barisTok(1, "robinhood", 6_256_624, 221_146);
const tokSol = barisTok(2, "solana", 74_926, 29_877);
cek("zona 3,5 jt memilih token Robinhood, bukan kembaran Solana $75 rb",
  pilihKandidat([tokSol, tokRh], { chainPetunjuk: "solana", zonaHi: 3.5e6 })?.id === 1);
cek("tanpa zona jatuh ke likuiditas terbesar",
  pilihKandidat([tokSol, tokRh], { chainPetunjuk: null, zonaHi: null })?.id === 1);
cek("daftar kosong menghasilkan null", pilihKandidat([], { chainPetunjuk: null, zonaHi: 1e6 }) === null);
cek("semua kandidat mustahil untuk zona → null (lebih baik tak dikenali daripada mcap salah)",
  pilihKandidat([tokSol], { chainPetunjuk: "solana", zonaHi: 3.5e6 }) === null);

console.log("\nE. hitungHasilCall (DB memori)");
const db = new Database(":memory:");
db.prepare("CREATE TABLE token_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, ts INTEGER, price_usd REAL, mcap_usd REAL)").run();
const T0 = 1_789_000_000_000;
const J = 3_600_000;
const ins = db.prepare("INSERT INTO token_snapshots (token_id, ts, mcap_usd) VALUES (?, ?, ?)");
// call di mcap 5 jt; turun ke zona 3,5–2 jt pada +52 j; dasar 2,6 jt; puncak 10 jt pada +160 j
ins.run(1, T0, 5e6);
ins.run(1, T0 + 24 * J, 4.2e6);
ins.run(1, T0 + 52 * J, 3.0e6);          // masuk zona
ins.run(1, T0 + 60 * J, 2.6e6);          // drawdown
ins.run(1, T0 + 100 * J, 5.0e6);
ins.run(1, T0 + 160 * J, 10.0e6);        // puncak dalam 7 hr sesudah sentuh
const h = hitungHasilCall(db, { tokenId: 1, waktu: T0, zonaHi: 3.5e6, mcapSaat: 5e6 }, T0 + 200 * J);
cek("zona tersentuh di +52 j", h.zonaSentuhPada === T0 + 52 * J, String(h.zonaSentuhPada));
cek("dasar ukur = mcap saat sentuh", h.dasarUkur === 3.0e6, String(h.dasarUkur));
cek("puncak 24 j sesudah sentuh = 3,0 jt", h.puncak24j === 3.0e6, String(h.puncak24j));
cek("puncak 72 j = 5,0 jt", h.puncak72j === 5.0e6, String(h.puncak72j));
cek("puncak 7 hr = 10 jt (> 3,3×)", h.puncak7h === 10e6 && h.puncak7h! / h.dasarUkur! > 3.3);
cek("dasar 7 hr = 2,6 jt", h.dasar7h === 2.6e6);

const kosong = hitungHasilCall(db, { tokenId: 99, waktu: T0, zonaHi: 1e6, mcapSaat: null }, T0 + 200 * J);
cek("tanpa snapshot → semua null (bukan 0)", kosong.puncak7h === null && kosong.dasarUkur === null && kosong.zonaSentuhPada === null);

const takSentuh = hitungHasilCall(db, { tokenId: 1, waktu: T0, zonaHi: 1e6, mcapSaat: 5e6 }, T0 + 200 * J);
cek("zona tak pernah tersentuh → sentuh null, dasar = mcap saat call", takSentuh.zonaSentuhPada === null && takSentuh.dasarUkur === 5e6);

// snapshot pertama baru muncul jauh sesudah call (kasus nyata PONS Agustus, snapshot pertama 8 hari sesudahnya):
// dasar TIDAK boleh dikarang dari harga yang bukan harga saat call — kalau dikarang, rasionya jadi palsu 1,00×.
ins.run(2, T0 + 13 * J, 400e6);
ins.run(2, T0 + 20 * J, 600e6);
const jauh = hitungHasilCall(db, { tokenId: 2, waktu: T0, zonaHi: null, mcapSaat: null }, T0 + 14 * 24 * J);
cek("snapshot pertama > 12 j sesudah call → dasar null (bukan 1,00×)", jauh.dasarUkur === null, String(jauh.dasarUkur));
cek("puncak 24 j tetap dilaporkan apa adanya", jauh.puncak24j === 600e6, String(jauh.puncak24j));
ins.run(3, T0 + 8 * 24 * J, 400e6);
const luar = hitungHasilCall(db, { tokenId: 3, waktu: T0, zonaHi: null, mcapSaat: null }, T0 + 14 * 24 * J);
cek("snapshot di luar horizon 7 hari → puncak 7 hr null", luar.puncak7h === null, String(luar.puncak7h));

// ===========================================================================
console.log("\nF. Resolusi sebutan: pilih kandidat, ambigu, chain asing");
{
  const k = (chain: string, ca: string, symbol: string, liq: number, mcap: number | null, didukung = true): KandidatSebutan => ({
    chain, chainDidukung: didukung, ca, symbol, pair: null, liq, mcap, harga: null, pairCreatedAt: null, sumber: "dexscreener",
  });
  const satu = pilihSebutan([k("bsc", "0xa", "MIMI", 90_000, 400_000)], { ticker: "MIMI" });
  cek("satu kandidat: terpilih & tidak ambigu", satu.utama?.ca === "0xa" && !satu.ambigu);

  const dua = pilihSebutan([k("bsc", "0xa", "MIMI", 90_000, 400_000), k("solana", "So1", "MIMI", 80_000, 380_000)], { ticker: "MIMI" });
  cek("dua kandidat sama kuat -> ambigu (semua kandidat tetap dikembalikan)", dua.ambigu && dua.urut.length === 2);

  const kerdil = pilihSebutan([k("bsc", "0xa", "MIMI", 90_000, 400_000), k("solana", "So1", "MIMI", 4_000, 9_000)], { ticker: "MIMI" });
  cek("kembaran kerdil (<30 % likuiditas) bukan ambigu", !kerdil.ambigu && kerdil.utama?.chain === "bsc");

  const pasti = pilihSebutan([k("bsc", "0xa", "MIMI", 90_000, 400_000), k("solana", "So1", "MIMI", 80_000, 380_000)],
    { ticker: "MIMI", chainPetunjuk: "solana", chainPasti: true });
  cek("chain eksplisit memutus ambigu", !pasti.ambigu && pasti.utama?.chain === "solana");

  const zona = pilihSebutan([k("robinhood", "0xr", "OPTIMUS", 220_000, 6_000_000), k("solana", "So2", "OPTIMUS", 30_000, 75_000)],
    { ticker: "OPTIMUS", zonaHi: 3_500_000 });
  cek("zona 3,5 jt memilih token Robinhood, bukan kembaran Solana $75 rb", zona.utama?.chain === "robinhood");

  const asing = pilihSebutan([k("ethereum", "0xe", "MIMI", 900_000, 40_000_000, false)], { ticker: "MIMI" });
  cek("chain tak didukung -> utama null + sebab menyebut chainnya",
    asing.utama === null && (asing.sebab ?? "").includes("ethereum"), String(asing.sebab));

  const beda = pilihSebutan([k("bsc", "0xa", "MIMIX", 900_000, 9e6), k("bsc", "0xb", "MIMI", 50_000, 300_000)], { ticker: "MIMI" });
  cek("simbol persis menang atas simbol mirip yang lebih likuid", beda.utama?.ca === "0xb");

  cek("tanpa kandidat -> sebab 'tidak ditemukan'", (pilihSebutan([], { ticker: "MIMI" }).sebab ?? "").includes("tidak ditemukan"));
}

console.log("\nG. resolusiSebutan: DB -> cache harian -> DexScreener -> Gecko (sumber sintetis, tanpa jaringan)");
{
  const dbS = new Database(":memory:");
  dbS.prepare("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)").run();
  dbS.prepare(`CREATE TABLE tokens (id INTEGER PRIMARY KEY, chain TEXT, address TEXT, pair_address TEXT, symbol TEXT, name TEXT,
    first_seen_at INTEGER, last_updated_at INTEGER, pair_created_at INTEGER, price_usd REAL, mcap_usd REAL, liquidity_usd REAL,
    vol24h_usd REAL, vol1h_usd REAL, buys1h INTEGER, sells1h INTEGER, buys24h INTEGER, sells24h INTEGER, holder_count INTEGER,
    source TEXT, status TEXT, reject_reason TEXT, security_json TEXT, holders_json TEXT, narrative_tags TEXT,
    last_score REAL, last_scored_at INTEGER, gmgn_json TEXT)`).run();
  dbS.prepare("INSERT INTO tokens (id, chain, address, symbol, last_updated_at, liquidity_usd, mcap_usd) VALUES (1, 'bsc', '0xdb', 'SUDAHADA', ?, 100000, 500000)").run(T0);

  const buat = (chain: string, ca: string, symbol: string, liq: number): KandidatSebutan => ({
    chain, chainDidukung: true, ca, symbol, pair: null, liq, mcap: 1_000_000, harga: 0.001, pairCreatedAt: null, sumber: "dexscreener",
  });
  let nDex = 0, nGecko = 0;
  const sumber: SumberSebutan = {
    dex: async (q) => { nDex++; return q.toUpperCase() === "BARU" ? [buat("bsc", "0xbaru", "BARU", 70_000)] : []; },
    gecko: async (q) => { nGecko++; return q.toUpperCase() === "GTONLY" ? [{ ...buat("solana", "SoGT", "GTONLY", 40_000), sumber: "geckoterminal" as const }] : []; },
  };
  const opsi = { db: dbS, sumber, now: T0, jedaMs: 0 };

  const dariDb = await resolusiSebutan("SUDAHADA", null, null, opsi);
  cek("ticker yang sudah dikenal: jalur db, tanpa jaringan", dariDb.jalur === "db" && dariDb.utama?.ca === "0xdb" && nDex === 0);

  const dariDex = await resolusiSebutan("BARU", null, null, opsi);
  cek("ticker asing: jatuh ke DexScreener", dariDex.jalur === "dexscreener" && dariDex.utama?.ca === "0xbaru", `${dariDex.jalur} ${nDex}`);
  cek("GeckoTerminal tidak dipanggil bila DexScreener sudah menemukan", nGecko === 0);

  const lagi = await resolusiSebutan("BARU", null, null, opsi);
  cek("permintaan kedua hari yang sama dilayani CACHE", lagi.jalur === "cache" && nDex === 1, `${lagi.jalur} nDex=${nDex}`);
  cek("cache menyimpan jawaban yang sama", lagi.utama?.ca === "0xbaru");

  const besok = await resolusiSebutan("BARU", null, null, { ...opsi, now: T0 + 26 * 3_600_000 });
  cek("hari berikutnya: cache tidak dipakai lagi (kunci per hari)", besok.jalur === "dexscreener" && nDex === 2, `${besok.jalur} nDex=${nDex}`);

  const gt = await resolusiSebutan("GTONLY", null, null, opsi);
  cek("DexScreener kosong -> cadangan GeckoTerminal", gt.jalur === "geckoterminal" && gt.utama?.ca === "SoGT", gt.jalur);

  const hilang = await resolusiSebutan("TIDAKADA", null, null, opsi);
  cek("tidak ada di mana pun -> jalur gagal + sebab", hilang.jalur === "gagal" && hilang.utama === null && !!hilang.sebab);

  const caTahu = await resolusiSebutan(null, "0xdb", "bsc", opsi);
  cek("CA yang sudah dikenal: jalur ca, tanpa jaringan", caTahu.jalur === "ca" && caTahu.utama?.ca === "0xdb");
}

console.log("\nH. hitungHasilCall dari harga_backfill (selalu berlabel)");
{
  const dbB = new Database(":memory:");
  dbB.prepare("CREATE TABLE token_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, ts INTEGER, price_usd REAL, mcap_usd REAL)").run();
  dbB.prepare(`CREATE TABLE harga_backfill (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, chain TEXT, ca TEXT, pool TEXT,
    ts INTEGER, harga REAL, tinggi REAL, rendah REAL, volume REAL, sumber TEXT, diambil_pada INTEGER)`).run();
  const insB = dbB.prepare("INSERT INTO harga_backfill (token_id, chain, ca, ts, harga, sumber, diambil_pada) VALUES (?, 'bsc', '0xzz', ?, ?, 'gecko:hour', 0)");
  // harga 0,001 dengan rasio 1e9 = mcap 1 jt; puncak 0,003 pada +30 j; dasar 0,0004 pada +100 j
  insB.run(7, T0, 0.001);
  insB.run(7, T0 + 30 * J, 0.003);
  insB.run(7, T0 + 100 * J, 0.0004);
  const bf = hitungHasilCall(dbB, { tokenId: 7, waktu: T0, zonaHi: null, mcapSaat: 1e6, chain: "bsc", ca: "0xzz", rasioMcap: 1e9 }, T0 + 200 * J);
  cek("tanpa snapshot: jalur harga diambil dari backfill", bf.dariBackfill === true);
  cek("puncak 72 j dari backfill = 3 jt mcap", bf.puncak72j === 3e6, String(bf.puncak72j));
  cek("dasar 7 hr dari backfill = 400 rb mcap", bf.dasar7h === 400_000, String(bf.dasar7h));

  const tanpaRasio = hitungHasilCall(dbB, { tokenId: 7, waktu: T0, zonaHi: null, mcapSaat: null, chain: "bsc", ca: "0xzz", rasioMcap: null }, T0 + 200 * J);
  cek("tanpa rasio mcap: hasil kosong, bukan mcap karangan", tanpaRasio.puncak72j === null && tanpaRasio.dariBackfill === false);

  dbB.prepare("INSERT INTO token_snapshots (token_id, ts, mcap_usd) VALUES (7, ?, 2e6)").run(T0);
  dbB.prepare("INSERT INTO token_snapshots (token_id, ts, mcap_usd) VALUES (7, ?, 5e6)").run(T0 + 10 * J);
  const nyata = hitungHasilCall(dbB, { tokenId: 7, waktu: T0, zonaHi: null, mcapSaat: 2e6, chain: "bsc", ca: "0xzz", rasioMcap: 1e9 }, T0 + 200 * J);
  cek("snapshot langsung menang atas backfill & tidak berlabel backfill", nyata.dariBackfill === false && nyata.puncak24j === 5e6, String(nyata.puncak24j));
}

console.log("\nI. PARSER BEKU: kelas call & horizon rencana (koreksi Asisten PM 18 Sep 2026)");
{
  // I.1 retrospective — cerita hasil SESUDAH naik. Ini yang paling berbahaya kalau salah: posting semacam ini
  // ditulis justru karena harganya sudah naik, jadi menghitungnya sebagai call = hit rate gratis.
  cek("'udah 10x' = retrospective", kelasDariPosting("$PONS udah 10x, gila", "sebut") === "retrospective");
  cek("'5x dari call' = retrospective", kelasDariPosting("$ARGUS 5x dari call kemarin", "sebut") === "retrospective");
  cek("'dari 3m ke 30m' = retrospective", kelasDariPosting("$OPTIMUS dari 3m ke 30m dalam sepekan", "sebut") === "retrospective");
  cek("'rekap' = retrospective", kelasDariPosting("rekap cuan minggu ini $X", "tp") === "retrospective");
  cek("'call ane kemarin' = retrospective", kelasDariPosting("$X call ane kemarin, cek sendiri", "sebut") === "retrospective");
  // yang TIDAK boleh ikut tertarik ke retrospective
  cek("rencana berzona tetap plan", kelasDariPosting("ane nunggu di 3.5m - 2m $OPTIMUS", "rencana") === "plan");
  cek("tangga zona ARGUS tetap plan", kelasDariPosting("$ARGUS @Arguspad 25M - 20M - 15M", "rencana") === "plan");
  cek("'kemarin serok, hari ini nambah' tetap plan", kelasDariPosting("kemarin ane serok $X, hari ini nambah lagi", "rencana") === "plan");
  cek("target masa depan bukan retrospective", kelasDariPosting("$X siapa tau tembus 60m", "sebut") === "mention");

  // I.2 kelas lainnya
  cek("'masih hold' = update, bukan entry", kelasDariPosting("$X masih hold, belum jual", "sudah-beli") === "update");
  cek("'hari ke-3' = update", kelasDariPosting("$X hari ke-3, adem", "sebut") === "update");
  cek("'terjemput' = entry", kelasDariPosting("$X terjemput semua di 2m", "sudah-beli") === "entry");
  cek("exit & tp jatuh ke kelas exit", kelasDariPosting("$X jual semua", "exit") === "exit" && kelasDariPosting("$X panen", "tp") === "exit");
  cek("peringatan rug = mention (bukan ajakan beli)", kelasDariPosting("$X hati-hati, bau rug", "peringatan") === "mention");

  // I.3 horizon dari rencana yang ia tulis SENDIRI (bebas hindsight)
  cek("scalp/intraday → harian", horizonDariRencana("scalping $X hari ini juga") === "harian");
  cek("swing → mingguan", horizonDariRencana("swing $X") === "mingguan" && horizonDariRencana("diswing dulu") === "mingguan");
  // "serok" = CARA MASUK, bukan lama memegang. Memetakannya ke mingguan membuat @lordjewawut (9 posting "serok",
  // arsip 6 minggu: ≥2× baru setelah 19-23 hari) dinilai dengan penggaris 7 hari.
  cek("serok BUKAN penanda horizon", horizonDariRencana("serokan ane di 2m") === null && horizonDariRencana("diserok pelan-pelan") === null);
  cek("hold/tahan/jangka → bulanan", horizonDariRencana("$X ane hold jangka panjang") === "bulanan");
  cek("scalp menang atas hold (paling spesifik)", horizonDariRencana("scalp dulu, sisanya hold") === "harian");
  cek("tanpa kata waktu → null (bukan ditebak 'harian')", horizonDariRencana("$X likuiditas tebel") === null);

  // I.4 ekstrakCall membawa kedua kolom itu keluar
  const e = ekstrakCall("$ARGUS @Arguspad 25M - 20M - 15M, ane tahan sampai matang");
  cek("ekstrakCall membawa kelas", e.kelas === "plan", e.kelas);
  cek("ekstrakCall membawa horizon rencana", e.horizonRencana === "bulanan", String(e.horizonRencana));
  const eT = ekstrakCallTicker("list serok ane, slow cook : $INDEX - MC 8.5m - 9m $VEX - MC 3m - 3.5m", "VEX");
  cek("ekstrakCallTicker mewarisi kelas & horizon", eT.kelas === "plan" && eT.horizonRencana === "bulanan", JSON.stringify({ k: eT.kelas, h: eT.horizonRencana }));
}

// ===========================================================================
// J. ARAH POSTING (3 Okt 2026, boss: "call TP dari jemawut itu kalau dia bilang TP bukan signal masuk itu signal keluar. aneh juga
//    ini malah jadi signal"). Parser BARU arahCall; ekstrakCall/KATA_* di atas tetap beku (asersi lama dibiarkan).
// ===========================================================================
console.log("\nJ. Arah posting: TP/jual = KELUAR, bukan sinyal masuk");
{
  const arah = (t: string, tick: string | null) => { const e = tick ? ekstrakCallTicker(t, tick) : ekstrakCall(t); const a = arahCall(t, e, tick); return { a, e, k: koreksiArah(e, a) }; };
  const keluar = (t: string, tick: string) => arah(t, tick).a.arah === "KELUAR";
  // J.1 posting keluar nyata / bentuk Jewawut
  const r1 = arah("udah jual 80% $PONS… sisa bag", "PONS");
  cek("'udah jual 80%… sisa bag' → KELUAR (parser lama: sudah-beli karena 'sisa bag')", r1.a.arah === "KELUAR" && !r1.a.campuran && r1.e.jenis === "sudah-beli" && r1.k.jenis === "tp", JSON.stringify(r1.a));
  cek("'gue jual $OPTIMUS di 5m' → KELUAR", keluar("gue jual $OPTIMUS di 5m", "OPTIMUS"));
  const r3 = arah("$ARGUS tp done di 3m dari entry 1m", "ARGUS");
  cek("'tp done di 3m dari entry 1m' → KELUAR, entry lampau bukan masuk ulang", r3.a.arah === "KELUAR" && !r3.a.campuran, JSON.stringify(r3.a));
  const r4 = arah("$PONS TP 50% dulu, sisa nunggu 20m", "PONS");
  cek("'TP 50% … sisa nunggu 20m' → KELUAR + campuran, zona masuk ulang 20 jt", r4.a.arah === "KELUAR" && r4.a.campuran && r4.a.zonaMasukUlang.join() === "20000000", JSON.stringify(r4.a));
  cek("KELUAR disimpan sebagai 'tp' TANPA zona (angka = level jual, bukan zona beli)", r4.k.jenis === "tp" && r4.k.zona.length === 0 && r4.k.zonaLo === null && r4.k.zonaHi === null, JSON.stringify(r4.k));
  cek("'cut $VEX' → KELUAR", keluar("cut $VEX", "VEX"));
  cek("'sold $ARGUS, aped $PONS' → ARGUS KELUAR", keluar("sold $ARGUS, aped $PONS", "ARGUS"));
  cek("'sold $ARGUS, aped $PONS' → PONS MASUK (arah per ticker)", arah("sold $ARGUS, aped $PONS", "PONS").a.arah === "MASUK");
  cek("TP1 / TPed / took profits / secured / free ride → KELUAR",
    keluar("TP1 $X hit", "X") && keluar("TPed $X", "X") && keluar("took profits on $X", "X") && keluar("secured $X", "X") && keluar("free ride $X now", "X"));
  cek("'exit' dipertahankan sebagai jenis exit", arah("$X exit semua, jual all", "X").k.jenis === "exit");
  cek("kata untung lemah tanpa kata masuk ('$X cuan') → KELUAR", keluar("$X cuan", "X"));
  // J.2 posting masuk tetap MASUK
  const r9 = arah("1. $PAIR | 5m - 4.5m | TP 15m", "PAIR");
  cek("'1. $PAIR | 5m - 4.5m | TP 15m' → MASUK (TP = target di posting tangga)", r9.a.arah === "MASUK" && r9.e.jenis === "tp", JSON.stringify({ a: r9.a, e: r9.e.jenis }));
  cek("MASUK-dengan-target: jenis 'rencana' & zona 5 jt→4,5 jt dipulihkan", r9.k.jenis === "rencana" && r9.k.zona.join() === "5000000,4500000" && r9.k.zonaHi === 5e6, JSON.stringify(r9.k));
  cek("tangga ARGUS 25M - 20M - 15M → MASUK", arah("gamble gembel with size $ARGUS @Arguspad 25M - 20M - 15M", "ARGUS").a.arah === "MASUK");
  cek("'nunggu di 3.5m - 2m … terjemput $OPTIMUS' → MASUK, zona tetap", (() => { const r = arah("ane nunggu di 3.5m - 2m siapa tau terjemput $OPTIMUS", "OPTIMUS"); return r.a.arah === "MASUK" && r.k.zonaHi === 3.5e6; })());
  cek("list serok multi-ticker: ticker tengah tanpa kata → arah seluruh posting (MASUK)", arah("list serok ane : $INDEX - MC 8.5m - 9m $VEX - MC 3m - 3.5m $PONS MC 38m - 40m", "VEX").a.arah === "MASUK");
  // J.3 INFO
  cek("peringatan rug → INFO", arah("$X hati-hati bau rug", "X").a.arah === "INFO");
  cek("cerita hasil ('udah 10x dari call ane') → INFO", arah("$X udah 10x dari call ane kemarin", "X").a.arah === "INFO");
  cek("negasi 'jangan jual' bukan KELUAR", arah("jangan jual $X dulu, masih hold", "X").a.arah !== "KELUAR");
  cek("'baru keluar' (baru rilis) bukan KELUAR", arah("$X baru keluar, cek", "X").a.arah !== "KELUAR");
  cek("jendela ticker dipisah koma", jendelaTicker("sold $ARGUS, aped $PONS", "PONS") === " aped $PONS" && jendelaTicker("sold $ARGUS", "ARGUS") === "sold $ARGUS");
  // J.5 temuan peninjau 3 Okt: rencana MASUK yang menyebut level jual/stop BUKAN kartu KELUAR; TP yang sudah terjadi = KELUAR
  const masuk = (t: string, tick: string) => arah(t, tick).a.arah === "MASUK";
  const zonaK = (t: string, tick: string) => arah(t, tick).k.zona.join();
  cek("'$PAIR | 5m - 4.5m | TP 15m | cut 4m' → MASUK, zona 5m→4,5m (cut 4m = stop, bukan zona)", masuk("1. $PAIR | 5m - 4.5m | TP 15m | cut 4m", "PAIR") && zonaK("1. $PAIR | 5m - 4.5m | TP 15m | cut 4m", "PAIR") === "5000000,4500000", JSON.stringify(arah("1. $PAIR | 5m - 4.5m | TP 15m | cut 4m", "PAIR").a));
  cek("'serok 5m - 4.5m, cut loss kalau close di bawah 4m' → MASUK, zona 5m→4,5m", masuk("$PAIR serok 5m - 4.5m, cut loss kalau close di bawah 4m", "PAIR") && zonaK("$PAIR serok 5m - 4.5m, cut loss kalau close di bawah 4m", "PAIR") === "5000000,4500000");
  cek("'nunggu 3m - 2.5m, invalid / cut di 2m' → MASUK, simpan rencana", (() => { const r = arah("$PAIR nunggu 3m - 2.5m, invalid / cut di 2m", "PAIR"); return r.a.arah === "MASUK" && r.k.jenis === "rencana" && r.k.zona.join() === "3000000,2500000"; })());
  cek("'nunggu 3m, cut kalau kena 2m' → MASUK (syarat, bukan TP kena)", masuk("$PAIR nunggu 3m, cut kalau kena 2m", "PAIR"));
  cek("'entry 1m, sell sebagian di 3m' → MASUK, zona 1m saja", masuk("$PAIR entry 1m, sell sebagian di 3m", "PAIR") && zonaK("$PAIR entry 1m, sell sebagian di 3m", "PAIR") === "1000000");
  cek("'sell pressure kecil, serok' / 'banyak yang jual, saya serok' / 'cut the noise, serok 3m' → MASUK",
    masuk("$X sell pressure kecil, serok", "X") && masuk("$X banyak yang jual, saya serok", "X") && masuk("cut the noise, serok $X 3m", "X") && masuk("$X sell pressure gede tapi ane serok 3m", "X"));
  cek("'beli di 1m, jual di 3m' / 'entry 1m, target jual 3m' → MASUK, zona 1m (level jual dibuang)",
    masuk("beli $X di 1m, jual di 3m", "X") && zonaK("beli $X di 1m, jual di 3m", "X") === "1000000" && masuk("entry $X 1m, target jual 3m", "X") && zonaK("entry $X 1m, target jual 3m", "X") === "1000000");
  cek("'aped $X, will sell half at 2x' → MASUK", masuk("aped $X, will sell half at 2x", "X"));
  cek("'serok di 3m, kalau sentuh 10m ane jual' → MASUK, zona 3m (10m = level jual)", masuk("ane serok $X di 3m, kalau sentuh 10m ane jual", "X") && zonaK("ane serok $X di 3m, kalau sentuh 10m ane jual", "X") === "3000000");
  cek("korpus lama 'serok $TENDIES di 12m - 10m lalu TP bertahap' → MASUK (bukan 🔴)", masuk("serok $TENDIES di 12m - 10m lalu TP bertahap", "TENDIES"));
  cek("'$PONS entry 50k, TP 2x' / 'serok 3m - 2.5m, TP1 2x TP2 5x' → MASUK", masuk("$PONS entry 50k, TP 2x", "PONS") && masuk("$PONS serok 3m - 2.5m, TP1 2x TP2 5x", "PONS"));
  cek("'zona 3m' / 'support 3m' / 'rencana di 3m' / 'watch list 3m' → MASUK (parser lama: rencana, dulu dikartu)",
    ["$PONS zona 3m", "$PONS support 3m", "$PONS rencana di 3m", "$PONS watch list 3m"].every((t) => masuk(t, "PONS")));
  cek("'ane hold $X' tanpa kata arah → ikut parser lama (sudah-beli) → MASUK", masuk("ane hold $X", "X"));
  cek("TP sudah terjadi: 'udah TP di 5m' / 'sudah tp di 4.2m, sisa moonbag' / 'kena TP1 di 6m' / 'dah 3x, TP di 6m done' → KELUAR",
    keluar("udah TP di 5m $PONS", "PONS") && keluar("$PONS sudah tp di 4.2m, sisa moonbag", "PONS") && keluar("$X kena TP1 di 6m", "X") && keluar("$X dah 3x, TP di 6m done", "X"));
  cek("'set limit TP di 1B' → KELUAR; 'TP di 10m' tanpa rencana masuk → KELUAR", keluar("$PONS set limit TP di 1B", "PONS") && keluar("$PONS TP di 10m", "PONS"));
  cek("aksi lampau/sekarang sesudah masuk tetap KELUAR: 'aped at 500k, sold half at 2m' / 'sekarang jual di 3m' / '3x dari entry, TP sebagian'",
    keluar("aped $X at 500k, sold half at 2m", "X") && keluar("beli $X di 1m kemarin, sekarang jual di 3m", "X") && keluar("$X 3x dari entry, TP sebagian", "X"));

  // J.4 kartu KELUAR dengan & tanpa call masuk sebelumnya (DB memori, migrasi asli)
  const dbk = new Database(":memory:");
  jalankanMigrasiKe(dbk);
  const W = Date.UTC(2026, 9, 3, 7, 5, 0);
  const tokPons = { chain: "robinhood", ca: "0xpons000000000000000000000000000000000001", tokenId: null, symbol: "PONS", mcap: 4.2e6, harga: null, liq: null, umurJam: null, row: null };
  const simpanMasuk = (handle: string, waktu: number, mcap: number, tweet: string) => simpanCall(dbk, {
    handle, tweetId: tweet, waktu, teks: "serok $PONS 5m - 4.5m", url: `https://x.com/${handle}/status/${tweet}`, ticker: "PONS", tickerSemua: ["PONS"],
    e: { ...ekstrakCall("serok $PONS 5m - 4.5m"), zona: [5e6, 4.5e6], zonaLo: 4.5e6, zonaHi: 5e6 }, tok: { ...tokPons, mcap }, backfill: false, kartu: true, tesisId: null,
  }, waktu);
  simpanMasuk("lordjewawut", W - 5 * 24 * J, 5.1e6, "111");
  simpanMasuk("orangx", W - 4 * 24 * J, 4.9e6, "222");
  const teksK = "TP 50% $PONS di 4.2m, sisa nunggu 3m buat serok lagi";
  const eK = ekstrakCallTicker(teksK, "PONS"), aK = arahCall(teksK, eK, "PONS");
  const bK = { handle: "lordjewawut", tweetId: "999", waktu: W, teks: teksK, url: "https://x.com/lordjewawut/status/999", ticker: "PONS", tickerSemua: ["PONS"], e: koreksiArah(eK, aK), tok: tokPons, backfill: false, kartu: true, tesisId: null };
  const sebelum = callMasukSebelumnya(dbk, "robinhood", tokPons.ca, "lordjewawut", "PONS", W);
  cek("call masuk sebelumnya: handle sendiri didahulukan, 2 baris", sebelum.length === 2 && sebelum[0]!.handle === "lordjewawut", JSON.stringify(sebelum));
  const kartuK = susunKartuKeluar(bK, sebelum, aK);
  cek("kartu KELUAR: judul 🔴 TP/KELUAR @handle · $PONS (robinhood) · MC kini", kartuK.startsWith("🔴 <b>TP/KELUAR @lordjewawut</b> · $PONS (robinhood) · MC kini $4.20jt"), kartuK.split("\n")[0]);
  cek("kartu KELUAR: call masuk sebelumnya + MC saat call → kini 0,82×", /↩ call masuk sebelumnya: 09-28 14:05 WIB RENCANA zona \$5\.00jt→\$4\.50jt · MC saat call \$5\.10jt → kini 0,82×/.test(kartuK), kartuK);
  cek("kartu KELUAR: call orang lain disebut terpisah", kartuK.includes("(juga di-call @orangx 09-29 14:05 WIB)"), kartuK);
  cek("kartu KELUAR: rencana masuk ulang ditulis BUKAN sinyal sekarang", kartuK.includes("↪ rencana masuk ulang yang ia sebut: zona $3.00jt (bukan sinyal sekarang)"), kartuK);
  cek("kartu KELUAR: penutup 'BUKAN sinyal masuk. Tidak ada posisi dibuka.'", kartuK.endsWith("Ini sinyal KELUAR dari @lordjewawut, BUKAN sinyal masuk. Tidak ada posisi dibuka."), kartuK);
  const tanpa = susunKartuKeluar({ ...bK, ticker: "BARU", tok: { ...tokPons, ca: "0xbaru00000000000000000000000000000000000002" } }, callMasukSebelumnya(dbk, "robinhood", "0xbaru00000000000000000000000000000000000002", "lordjewawut", "BARU", W), aK);
  cek("kartu KELUAR: porsi TP 50% ditulis 'sebagian' (TP sebagian ≠ habis)", kartuK.includes("📦 porsi yang ia sebut: 50% (sebagian — sisa masih dipegang)"), kartuK);
  cek("porsiTpDariTeks: 'sold all' → semua; tanpa angka → null; 'jual 30%' → 30%", porsiTpDariTeks("sold all $X")?.penuh === true && porsiTpDariTeks("$X naik terus") === null && porsiTpDariTeks("jual 30% di 2x")?.teks === "30%");
  cek("kartu KELUAR tanpa call sebelumnya → 'tidak tercatat (sebelum pemantauan / tanpa CA)'", tanpa.includes("↩ call masuk sebelumnya dari @lordjewawut tidak tercatat (sebelum pemantauan / tanpa CA)"), tanpa);
  cek("cadangan tanpa CA: handle + ticker ≤ 30 hari", callMasukSebelumnya(dbk, null, null, "lordjewawut", "PONS", W).length === 1);
  const kMasuk = formatKartuCall({ ...bK, teks: "serok $PONS 5m - 4.5m", e: { ...ekstrakCall("serok $PONS 5m - 4.5m"), zona: [5e6, 4.5e6], zonaLo: 4.5e6, zonaHi: 5e6, jenis: "rencana" } });
  cek("kartu MASUK: '🟢 CALL MASUK @h · RENCANA $PONS'", kMasuk.startsWith("🟢 <b>CALL MASUK @lordjewawut</b> · RENCANA $PONS (robinhood)"), kMasuk.split("\n")[0]);
  const kInfo = formatKartuCall({ ...bK, teks: "$PONS hati-hati rug", e: ekstrakCall("$PONS hati-hati rug") });
  cek("kartu INFO peringatan: '⚠️ PERINGATAN @h' (judul bukan CALL)", kInfo.startsWith("⚠️ <b>PERINGATAN @lordjewawut</b> · $PONS") && !kInfo.includes("CALL"), kInfo.split("\n")[0]);
  simpanCall(dbk, { ...bK, url: null }, W);
  const rj = ringkasRekamJejak("lordjewawut", dbk);
  cek("rekam jejak memisahkan call MASUK dan posting TP/KELUAR", rj.includes("call MASUK 1") && rj.includes("posting TP/KELUAR 1"), rj);
}

console.log(`\n${gagal === 0 ? "✅" : "❌"} lulus ${lulus}, gagal ${gagal}`);
process.exit(gagal === 0 ? 0 : 1);
