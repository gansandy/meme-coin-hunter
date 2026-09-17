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
import Database from "better-sqlite3";
import { bacaAngkaSkala, ekstrakCall, ekstrakCallTicker, hitungHasilCall, pilihKandidat } from "../belajar/kolCall.js";
import type { TokenRow } from "../db/repos.js";

let lulus = 0, gagal = 0;
function cek(nama: string, kondisi: boolean, detail = ""): void {
  if (kondisi) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail ? " — " + detail : ""}`); }
}

console.log("\nA. Angka berskala");
cek("3.5m = 3,5 jt", bacaAngkaSkala("3.5", "m") === 3_500_000);
cek("800k = 800 rb", bacaAngkaSkala("800", "k") === 800_000);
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

console.log(`\n${gagal === 0 ? "✅" : "❌"} lulus ${lulus}, gagal ${gagal}`);
process.exit(gagal === 0 ? 0 : 1);
