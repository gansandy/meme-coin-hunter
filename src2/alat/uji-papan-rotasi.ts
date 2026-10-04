// Uji PAPAN BUKTI ROTASI MODAL (4 Okt 2026): npx tsx src2/alat/uji-papan-rotasi.ts
// TANPA jaringan, TANPA Telegram, TANPA DB produksi — SQLite in-memory + migrasi asli, pengambil JSON palsu.
// Yang diuji: persen & null, perubahan titik (TVL/stablecoin) + pembanding bolong, jumlah 1/7 hari lengkap (hari berjalan dibuang,
// hari hilang → null), pangsa (null bila satu chain kosong), pengurai respon provider, cohort beku (sekali, tidak bertambah,
// kandidat 0 tidak membekukan, token hilang tetap di sampel), dan satu run penuh dengan fetch palsu.
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import {
  amatiKohort, bekukanKohort, hariLengkap, hitungPangsa, jalankanPapanRotasi, laporanTerakhir, median, perubahanJumlah, perubahanTitik, persen,
  susunShortlist, uraiDex, uraiDexScreener, uraiStablecoin, uraiTvl, type Titik,
} from "../belajar/papanRotasi.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string, info = ""): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}${ok || !info ? "" : " — " + info}`); if (!ok) gagal++; };
const dekat = (a: number | null, b: number, eps = 1e-6) => a != null && Math.abs(a - b) < eps;
function dbMemori(): Database.Database { const db = new Database(":memory:"); jalankanMigrasiKe(db); return db; }

const HARI = 86_400_000;
const D0 = Date.parse("2026-09-20T00:00:00Z");
const KINI = Date.parse("2026-10-04T15:00:00Z");
const hari = (i: number) => D0 + i * HARI; // i = 14 → 4 Okt 00:00 (hari berjalan)

console.log("\n== 1. persen & null ==");
harap(dekat(persen(110, 100), 10), "110 vs 100 = +10 %");
harap(persen(null, 100) === null && persen(100, null) === null, "null → null (bukan 0)");
harap(persen(100, 0) === null, "pembanding 0 → null");
harap(median([3, null, 1, 2]) === 2 && median([]) === null && median([1, 4]) === 2.5, "median abaikan null");

console.log("\n== 2. perubahan titik (TVL/stablecoin) ==");
const seriTvl: Titik[] = Array.from({ length: 15 }, (_, i) => ({ ts: hari(i), nilai: 100 + i }));
const p24 = perubahanTitik(seriTvl, HARI), p7 = perubahanTitik(seriTvl, 7 * HARI);
harap(p24.nilai === 114 && p24.banding === 113 && dekat(p24.pct, (1 / 113) * 100), "24j: titik terakhir vs kemarin");
harap(p7.banding === 107 && p7.tsBanding === hari(7), "7h: pembanding tepat 7 hari sebelumnya");
const bolong = seriTvl.filter((t) => t.ts < hari(3) || t.ts > hari(9));
const pB = perubahanTitik(bolong, 7 * HARI);
harap(pB.nilai === 114 && pB.banding === null && pB.pct === null && pB.alasan != null, "pembanding bolong > 36 jam → null + alasan", JSON.stringify(pB));
harap(perubahanTitik([], HARI).nilai === null, "seri kosong → null");
const acak = [...seriTvl].reverse();
harap(perubahanTitik(acak, HARI).nilai === 114, "seri tak terurut dirapikan");

console.log("\n== 3. jumlah hari lengkap (volume DEX) ==");
const seriVol: Titik[] = Array.from({ length: 15 }, (_, i) => ({ ts: hari(i), nilai: i < 7 ? 10 : 20 }));
harap(hariLengkap(seriVol, KINI).length === 14, "hari berjalan (4 Okt) dibuang");
const v7 = perubahanJumlah(seriVol, 7, KINI);
// lengkap: hari 0..13; kini = 7..13 (7×20=140), banding = 0..6 (7×10=70)
harap(v7.nilai === 140 && v7.banding === 70 && dekat(v7.pct, 100), "7h: 140 vs 70 = +100 %", JSON.stringify(v7));
harap(v7.ts === hari(14) && v7.tsBanding === hari(7), "ts akhir periode kini & pembanding");
const v1 = perubahanJumlah(seriVol, 1, KINI);
harap(v1.nilai === 20 && v1.banding === 20 && dekat(v1.pct, 0), "24j: hari lengkap terakhir vs sebelumnya");
const hilang = seriVol.filter((t) => t.ts !== hari(3));
const vH = perubahanJumlah(hilang, 7, KINI);
harap(vH.nilai === 140 && vH.banding === null && vH.pct === null, "satu hari pembanding hilang → banding null, bukan diisi 0", JSON.stringify(vH));
const vK = perubahanJumlah(seriVol.filter((t) => t.ts !== hari(12)), 7, KINI);
harap(vK.nilai === null && vK.pct === null, "hari periode kini hilang → null");

console.log("\n== 4. pangsa ==");
const pg = hitungPangsa({ bsc: 50, solana: 30, base: 20 });
harap(dekat(pg.bsc!, 50) && dekat(pg.base!, 20), "pangsa 50/30/20");
const pgN = hitungPangsa({ bsc: 50, solana: null, base: 20 });
harap(pgN.bsc === null && pgN.base === null && pgN.solana === null, "satu chain null → semua null");
harap(hitungPangsa({ a: 0, b: 0 }).a === null, "total 0 → null");

console.log("\n== 5. pengurai respon ==");
harap(uraiTvl([{ date: 1791072000, tvl: 5 }, { date: "x", tvl: 1 }]).length === 1 && uraiTvl({}).length === 0, "uraiTvl: titik rusak dibuang, bukan array → []");
const st = uraiStablecoin([{ date: "1791072000", totalCirculatingUSD: { peggedUSD: 9, peggedEUR: 4 } }, { date: "1790985600", totalCirculatingUSD: {} }]);
harap(st.length === 1 && st[0]!.nilai === 9 && st[0]!.ts === 1791072000_000, "uraiStablecoin: peggedUSD saja, tanpa peggedUSD → dibuang (bukan 0)");
harap(uraiDex({ totalDataChart: [[1791072000, 7], [1790985600, 3]] }).map((t) => t.nilai).join() === "3,7", "uraiDex terurut");
const CA1 = "0x" + "a".repeat(40), CA2 = "0x" + "b".repeat(40), CA3 = "0x" + "c".repeat(40);
const ds = uraiDexScreener([
  { baseToken: { address: CA1.toUpperCase().replace("0X", "0x"), symbol: "CATBNB", name: "Cat BNB" }, pairAddress: "p1", liquidity: { usd: 1000 }, volume: { h24: 5 } },
  { baseToken: { address: CA1, symbol: "CATBNB" }, pairAddress: "p2", liquidity: { usd: 50_000 }, volume: { h24: 90_000 }, priceChange: { h24: 12 }, pairCreatedAt: KINI - 48 * 3_600_000 },
  { baseToken: { address: CA2, symbol: "X" }, pairAddress: "p3" },
]);
harap(ds.get(CA1)?.pair === "p2", "pair likuiditas terbesar dipilih, CA huruf kecil");
harap(ds.get(CA2)?.likuiditas === null && ds.get(CA2)?.vol24h === null, "field tak ada → null (bukan 0)");

console.log("\n== 6. cohort beku ==");
const db = dbMemori();
harap(bekukanKohort(db, "bsc", KINI, 7, 300).n === 0 && (db.prepare("SELECT COUNT(*) n FROM papan_rotasi_kohort").get() as { n: number }).n === 0, "kandidat 0 → tidak dibekukan");
const insA = db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca) VALUES (?,?,?,?,?,?)");
insA.run(KINI - 2 * HARI, "kolA", "beli", "CATBNB", "bsc", CA1.toUpperCase().replace("0X", "0x"));
insA.run(KINI - 1 * HARI, "kolB", "beli", "CATBNB", "BSC", CA1);
insA.run(KINI - 1 * HARI, "kolC", "jual", "ZZZ", "bsc", "0x" + "d".repeat(40));       // jual → bukan cohort
insA.run(KINI - 10 * HARI, "kolD", "beli", "OLD", "bsc", "0x" + "e".repeat(40));     // di luar 7 hari
insA.run(KINI - 1 * HARI, "kolE", "beli", "SOLX", "solana", "So1anaCaXXXXXXXXXXXXXXXXXXXXXXXXXXXX");  // chain lain
insA.run(KINI - 1 * HARI, "kolF", "beli", "BAD", "bsc", "bukan-alamat");              // CA rusak
db.prepare("INSERT INTO buku_call (sumber, caller, jenis_caller, aksi, chain, ca, pada) VALUES (?,?,?,?,?,?,?)").run("ggxyz", "budi", "manusia", "call", "bsc", CA2, KINI - 3 * HARI);
db.prepare("INSERT INTO buku_call (sumber, caller, jenis_caller, aksi, chain, ca, pada) VALUES (?,?,?,?,?,?,?)").run("degentape", "0xw", "wallet", "buy", "bsc", "0x" + "f".repeat(40), KINI - 3 * HARI);
db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at) VALUES (?,?,?,?,?)").run("bsc", CA3, "DEADY", KINI - 5 * HARI, KINI);
const b1 = bekukanKohort(db, "bsc", KINI, 7, 300);
const isi = (db.prepare("SELECT ca, symbol, reason FROM papan_rotasi_kohort WHERE chain='bsc' ORDER BY ca").all() as Array<{ ca: string; symbol: string; reason: string }>);
harap(b1.baru && b1.n === 3, "3 token dibekukan (alert beli, call manusia, tokens)", JSON.stringify(isi));
harap(isi.map((r) => r.ca).join() === [CA1, CA2, CA3].join(), "CA dinormalisasi huruf kecil, tanpa jual/luar jendela/chain lain/CA rusak/wallet degentape");
harap(isi[0]!.reason.includes("kol_alert(2") && isi[0]!.symbol === "CATBNB", "alasan menyimpan sumber & jumlah handle", isi[0]!.reason);
// sesudah beku: token baru TIDAK masuk
insA.run(KINI, "kolG", "beli", "NEW", "bsc", "0x" + "9".repeat(40));
const b2 = bekukanKohort(db, "bsc", KINI + HARI, 7, 300);
harap(!b2.baru && b2.n === 3 && b2.dibekukanPada === KINI, "run kedua: cohort tetap 3, tidak bertambah");
// batas maks: atensi dulu
const db2 = dbMemori();
db2.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at) VALUES (?,?,?,?,?)").run("bsc", CA3, "T", KINI - 6 * HARI, KINI);
db2.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca) VALUES (?,?,?,?,?,?)").run(KINI - HARI, "k", "beli", "A", "bsc", CA1);
bekukanKohort(db2, "bsc", KINI, 7, 1);
harap((db2.prepare("SELECT ca FROM papan_rotasi_kohort").get() as { ca: string }).ca === CA1, "dipotong maks → token ber-atensi didahulukan");

console.log("\n== 7. amati cohort: token hilang tetap di sampel, gagal ≠ mati ==");
const respDs = [{ baseToken: { address: CA1, symbol: "CATBNB", name: "Cat" }, pairAddress: "p2", dexId: "pancakeswap", liquidity: { usd: 50_000 }, volume: { h24: 90_000 }, priceChange: { h24: 12 }, pairCreatedAt: KINI - 48 * 3_600_000 }];
const k1 = await amatiKohort(db, "bsc", async () => respDs, 0);
harap(k1.length === 3, "semua 3 token cohort dicatat");
harap(k1.find((k) => k.ca === CA1)?.ditemukan === 1 && k1.find((k) => k.ca === CA1)?.tema === "kucing", "CA1 ber-pair, tema kucing (metaTema)");
harap(k1.find((k) => k.ca === CA3)?.ditemukan === 0 && k1.find((k) => k.ca === CA3)?.p === null, "CA3 tanpa pair → ditemukan 0, pasar null");
const kGagal = await amatiKohort(db, "bsc", async () => { throw new Error("429"); }, 0);
harap(kGagal.every((k) => k.ditemukan === null), "fetch gagal → ditemukan null (bukan mati)");
const sl = susunShortlist(k1, 20_000, 20_000, 8);
harap(sl.length === 1 && sl[0]!.ca === CA1 && sl[0]!.belumAda.some((x) => x.includes("UNKNOWN")), "shortlist hanya token hidup; data belum ada = UNKNOWN");

console.log("\n== 8. run penuh dengan fetch palsu ==");
const nowRun = KINI;
const chartTvl = Array.from({ length: 15 }, (_, i) => ({ date: hari(i) / 1000, tvl: 1e9 + i * 1e7 }));
const chartSt = Array.from({ length: 15 }, (_, i) => ({ date: String(hari(i) / 1000), totalCirculatingUSD: { peggedUSD: 5e9 + i * 1e7 } }));
const chartDex = { totalDataChart: Array.from({ length: 15 }, (_, i) => [hari(i) / 1000, i < 7 ? 1e8 : 2e8]) };
const palsu = async (url: string): Promise<unknown> => {
  if (url.includes("historicalChainTvl")) return chartTvl;
  if (url.includes("stablecoincharts/Base")) throw new Error("HTTP 404");
  if (url.includes("stablecoincharts")) return chartSt;
  if (url.includes("overview/dexs")) return chartDex;
  if (url.includes("coins.llama.fi")) return { coins: { "coingecko:binancecoin": 1.5, "coingecko:solana": -2 } };
  if (url.includes("dexscreener")) return respDs;
  throw new Error("url tak dikenal " + url);
};
const teks = await jalankanPapanRotasi({ db, ambil: palsu, now: nowRun, jedaMs: 0 });
const snap = db.prepare("SELECT chain, metrik, jendela, nilai, perubahan_pct, status, alasan, ts_sumber, diambil_pada FROM papan_rotasi_snapshot WHERE run_pada = ?").all(nowRun) as Array<Record<string, any>>;
const s = (c: string, m: string, j: string) => snap.find((r) => r.chain === c && r.metrik === m && r.jendela === j);
harap(s("base", "stablecoin", "7h")?.status === "gagal" && s("base", "stablecoin", "7h")?.nilai === null, "stablecoin Base 404 → gagal + null");
harap(s("bsc", "bridge_net", "24j")?.status === "tidak_tersedia" && s("bsc", "bridge_net", "24j")?.nilai === null, "bridge = tidak_tersedia, null");
harap(s("base", "harga_native", "7h")?.perubahan_pct === null && s("base", "harga_native", "7h")?.status === "gagal", "koin ETH tak ada di respon → null");
harap(dekat(s("bsc", "dex_pangsa", "7h")?.nilai, 100 / 3, 1e-6), "pangsa DEX tiga chain sama → 33,3 %");
harap(s("bsc", "tvl", "24j")?.ts_sumber === hari(14) && s("bsc", "tvl", "24j")?.diambil_pada != null, "ts sumber & waktu ambil tersimpan");
harap(snap.every((r) => r.status !== "ok" || r.nilai !== null || r.metrik === "harga_native"), "tidak ada baris ok bernilai null (kecuali harga = persen saja)");
harap(teks.includes("BUKAN sinyal beli") && teks.includes("Celah data") && teks.includes("UNKNOWN"), "laporan memuat penafian, celah data, UNKNOWN");
harap(laporanTerakhir(db)?.runPada === nowRun, "laporan tersimpan & terbaca /rotasi");
const nK = (db.prepare("SELECT COUNT(*) n FROM papan_rotasi_kohort_snap WHERE run_pada = ?").get(nowRun) as { n: number }).n;
harap(nK === 3, "snapshot cohort 3 baris termasuk token mati");
const teks2 = await jalankanPapanRotasi({ db, ambil: palsu, now: nowRun + 6 * 3_600_000, jedaMs: 0 });
harap(teks2.includes("vs run lalu"), "run kedua membandingkan cohort yang sama dengan run lalu");

console.log(gagal ? `\n${gagal} UJI GAGAL` : "\nSEMUA UJI LULUS");
process.exit(gagal ? 1 : 0);
