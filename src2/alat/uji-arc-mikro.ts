// Uji ARC MIKRO (17 Sep 2026): npx tsx src2/alat/uji-arc-mikro.ts
// TANPA jaringan, TANPA Telegram, TANPA menyentuh DB produksi — SQLite in-memory + migrasi asli.
// Yang diuji: kelas wallet A/B (termasuk "jual saja" bukan pemenang & bot ditolak), saringan kandidat
// (umur/MC/pool V3 yang umurnya palsu/pool sepi), pembacaan event Swap V4 (fee, likuiditas, arah, menit ke-),
// holder puncak & deployer dari log Transfer, tiap syarat anti-rug, dedup 2 kartu, dan format kartu.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hitungKelasWalletArc, tokenRunnerArc, type OpsiKelasArc } from "../belajar/arcKelasWallet.js";
import {
  bacaSwapPool, holderPuncakPct, kandidatMikro, kartuArcMikro, putusanKartu, remJam, saringAntiRug, txMintPertama,
  type FaktaMikro, type KandidatMikro, type LogRpc, type OpsiRug, type StatusMikro,
} from "../belajar/arcMikro.js";

// Potongan yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" — penyaring yang sama
// dengan adaSqlNyata() di src2/db/database.ts, supaya uji ini tidak pecah oleh migrasi orang lain.
const adaSqlNyata = (s: string): boolean =>
  s.split(/\r?\n/).some((b) => { const t = b.trim(); return t.length > 0 && !t.startsWith("--"); });

// 18 Sep 2026: dbMemori() menjalankan SEMUA migrasi berturut-turut pada SATU DB baru dalam satu jalan —
// dan 081_kol_roster_maturitas.sql sengaja menambal drift skema 076 lama lewat ALTER TABLE ADD COLUMN
// (horizon dkk) yang di 076 versi SEKARANG sudah ada langsung di CREATE TABLE. Jalan tunggal itu pun kena
// "duplicate column name", persis seperti pemutar migrasi asli — jadi dilewati dengan cara yang SAMA PERSIS
// dengan kolomSudahAda()/PEMISAH_STATEMEN di src2/db/database.ts, bukan penyaring terpisah yang bisa lupa disamakan.
const sqlPertama = (stmt: string): string =>
  stmt.split(/\r?\n/).map((b) => b.trim()).find((b) => b.length > 0 && !b.startsWith("--")) ?? "";
const kolomSudahAda = (stmt: string, err: unknown): boolean =>
  /^alter\s+table\b/i.test(sqlPertama(stmt)) && /duplicate column name/i.test(String(err));
const PEMISAH_STATEMEN = /;[ \t]*(?:--[^\r\n]*)?(?:\r?\n|$)/;

let gagal = 0;
const harap = (ok: boolean, pesan: string, info = ""): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}${ok || !info ? "" : " — " + info}`); if (!ok) gagal++; };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
function dbMemori(): Database.Database {
  const db = new Database(":memory:");
  const dir = path.join(__dirname, "..", "db", "migrations");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    for (const s of sql.split(PEMISAH_STATEMEN).map((x) => x.trim()).filter((x) => x.length > 0 && adaSqlNyata(x))) {
      try {
        db.prepare(s).run();
      } catch (err) {
        if (kolomSudahAda(s, err)) continue;
        throw err;
      }
    }
  }
  return db;
}

const KINI = Date.parse("2026-09-17T12:00:00Z");
const MENIT = 60e3;
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const NOL = "0x0000000000000000000000000000000000000000";
const w = (n: number) => "0x" + n.toString(16).padStart(40, "0");
const tok = (nama: string) => "0x" + Buffer.from(nama.padEnd(20, "_")).toString("hex").slice(0, 40);

// ===========================================================================================================
console.log("\n== 1. kelas wallet A/B ==");
// ===========================================================================================================
const db = dbMemori();
const OPSI_KELAS: OpsiKelasArc = {
  hari: 7, botMaksTxJendela: 25, aNetMinUsd: 500, aMinTokenMenang: 2, bMinTokenMenang: 2,
  runnerKaliMin: 3, runnerKaliMaks: 500, runnerMinVolUsd: 2000, runnerMenitAwal: 10, jendelaMaksBlok: 2000,
  walletHitamPct: 50,
};

const TOKR = tok("runner"), TOKX = tok("x"), TOKY = tok("y"), TOKD = tok("dud"), TOKRUSAK = tok("rusak");
const insPool = db.prepare("INSERT INTO arc_pool (id, jenis, token, usdc_sisi, usdc_dec, token_dec, simbol, nama, supply, blok_lahir, pada_lahir, pada_catat, fee_ppm) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)");
const insEmber = db.prepare("INSERT INTO arc_pool_5m (pool_id, ember, n_swap, n_beli, n_jual, vol_usd, harga_buka, harga_tutup, harga_maks, harga_min) VALUES (?,?,?,?,?,?,?,?,?,?)");
const insTrader = db.prepare("INSERT INTO arc_trader (wallet, pada, blok_awal, blok_akhir, beli_usd, jual_usd, net_usd, token_n, tx_n, detail_json) VALUES (?,?,?,?,?,?,?,?,?,?)");

// pool runner: 0,001 → 0,010 (10×) dengan volume nyata; lahir di blok 1000
insPool.run("pool_runner", "v4", TOKR, 0, 18, 18, "RUN", "Runner", 1e9, 1000, KINI - 60 * MENIT, KINI, 10_000);
insEmber.run("pool_runner", KINI - 60 * MENIT, 40, 30, 10, 3000, 0.001, 0.002, 0.002, 0.001);
insEmber.run("pool_runner", KINI - 30 * MENIT, 40, 20, 20, 3000, 0.002, 0.010, 0.010, 0.002);
// pool biasa: naik 20 % saja
insPool.run("pool_dud", "v4", TOKD, 0, 18, 18, "DUD", "Dud", 1e9, 5000, KINI - 60 * MENIT, KINI, 10_000);
insEmber.run("pool_dud", KINI - 60 * MENIT, 20, 10, 10, 4000, 0.001, 0.0012, 0.0012, 0.001);
// pool harga rusak: 1e6× (desimal salah) — TIDAK boleh dihitung runner
insPool.run("pool_rusak", "v4", TOKRUSAK, 0, 18, 18, "RSK", "Rusak", 1e9, 7000, KINI - 60 * MENIT, KINI, 10_000);
insEmber.run("pool_rusak", KINI - 60 * MENIT, 20, 10, 10, 5000, 1e-12, 1e-6, 1e-6, 1e-12);

const runner = tokenRunnerArc(db, KINI, OPSI_KELAS);
harap(runner.has(TOKR) && Math.round(runner.get(TOKR)!.kali) === 10, "token runner 10× terdeteksi", JSON.stringify([...runner.keys()]));
harap(!runner.has(TOKD), "token naik 20 % bukan runner");
harap(!runner.has(TOKRUSAK), "harga rusak (1e6×) dibuang, bukan runner");

const W_A = w(0xa1), W_JUAL = w(0xa2), W_BOT = w(0xa3), W_B = w(0xb1), W_AWAL = w(0xb2);
const W_TERPANTAU = w(0xc1), W_LAMBAT = w(0xd1), W_LEBAR = w(0xd2);
const d = (o: Record<string, { b: number; j: number }>, bot = false) => JSON.stringify({ token: o, bot });
// A lewat PnL: beli DAN jual teramati, net 1.400, 2 token untung
insTrader.run(W_A, KINI - 20 * MENIT, 900, 1800, 1500, 2900, 1400, 2, 6, d({ [TOKX]: { b: 1000, j: 2000 }, [TOKY]: { b: 500, j: 900 } }));
// "jual saja": net besar tapi tidak pernah terlihat membeli → BUKAN pemenang (pelajaran user 16 Sep)
insTrader.run(W_JUAL, KINI - 20 * MENIT, 900, 1800, 0, 5000, 5000, 1, 3, d({ [TOKX]: { b: 0, j: 5000 } }));
// bot: tx sangat banyak dalam satu jendela
insTrader.run(W_BOT, KINI - 20 * MENIT, 900, 1800, 2000, 5000, 3000, 2, 30, d({ [TOKX]: { b: 1000, j: 3000 }, [TOKY]: { b: 1000, j: 2000 } }));
// B lewat PnL: untung kecil, 2 token untung
insTrader.run(W_B, KINI - 20 * MENIT, 900, 1800, 200, 270, 70, 2, 4, d({ [TOKX]: { b: 100, j: 150 }, [TOKY]: { b: 100, j: 120 } }));
// B lewat pembeli awal runner: jendela pendek (900 blok) yang dimulai di menit-menit pertama token runner
insTrader.run(W_AWAL, KINI - 20 * MENIT, 1100, 2000, 50, 0, -50, 1, 2, d({ [TOKR]: { b: 50, j: 0 } }));
// trader yang kita kenal dari chain lain: A tanpa syarat PnL Arc
insTrader.run(W_TERPANTAU, KINI - 20 * MENIT, 900, 1800, 30, 0, -30, 1, 1, d({ [TOKX]: { b: 30, j: 0 } }));
// beli runner tapi TERLAMBAT (jendela mulai jauh sesudah 10 menit pertama)
insTrader.run(W_LAMBAT, KINI - 20 * MENIT, 3000, 3900, 50, 0, -50, 1, 2, d({ [TOKR]: { b: 50, j: 0 } }));
// jendela LEBAR (7.200 blok = 60 mnt): tidak boleh disebut "pembeli awal"
insTrader.run(W_LEBAR, KINI - 20 * MENIT, 1100, 8300, 50, 0, -50, 1, 2, d({ [TOKR]: { b: 50, j: 0 } }));

const kelas = hitungKelasWalletArc(db, KINI, OPSI_KELAS, new Map([[W_TERPANTAU, "fibs"]]));
harap(kelas.get(W_A)?.kelas === "A", "wallet untung besar + beli&jual teramati = A", JSON.stringify(kelas.get(W_A)));
harap(!kelas.has(W_JUAL), "wallet 'jual saja' BUKAN pemenang (tanpa kelas)");
harap(!kelas.has(W_BOT), "bot ditolak walau net besar");
harap(kelas.get(W_B)?.kelas === "B", "net kecil + 2 token untung = B");
harap(kelas.get(W_AWAL)?.kelas === "B" && kelas.get(W_AWAL)!.awalRunner.length === 1, "pembeli awal runner = B", JSON.stringify(kelas.get(W_AWAL)));
harap(kelas.get(W_TERPANTAU)?.kelas === "A" && kelas.get(W_TERPANTAU)!.handle === "fibs", "wallet terpantau = A");
harap(!kelas.has(W_LAMBAT), "pembeli runner yang terlambat tanpa kelas");
harap(!kelas.has(W_LEBAR), "jendela pindaian lebar tidak dihitung 'pembeli awal'");
harap(kelas.get(W_A)!.tokenTerbaik?.ca === TOKX, "token terbaik = yang untungnya terbesar");

// ===========================================================================================================
console.log("\n== 2. kandidat (umur / MC / jenis pool / keramaian) ==");
// ===========================================================================================================
const db2 = dbMemori();
const p2 = db2.prepare("INSERT INTO arc_pool (id, jenis, token, usdc_sisi, usdc_dec, token_dec, simbol, supply, blok_lahir, pada_lahir, pada_catat, fee_ppm) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
const e2 = db2.prepare("INSERT INTO arc_pool_5m (pool_id, ember, n_swap, n_beli, n_jual, vol_usd, harga_buka, harga_tutup, harga_maks, harga_min) VALUES (?,?,?,?,?,?,?,?,?,?)");
const buat = (id: string, o: { jenis?: string; umurMenit?: number; harga?: number; supply?: number | null; nBeli?: number; vol?: number; blokLahir?: number | null }) => {
  p2.run(id, o.jenis ?? "v4", tok(id), 0, 18, 18, id.toUpperCase(), o.supply === undefined ? 1e9 : o.supply, o.blokLahir === undefined ? 1000 : o.blokLahir, KINI - (o.umurMenit ?? 10) * MENIT, KINI, 10_000);
  e2.run(id, KINI - (o.umurMenit ?? 10) * MENIT, 10, o.nBeli ?? 6, 3, o.vol ?? 600, o.harga ?? 2e-6, o.harga ?? 2e-6, o.harga ?? 2e-6, o.harga ?? 2e-6);
};
buat("baik", {});                                   // MC 2.000, umur 10 mnt → lolos
buat("tua", { umurMenit: 55 });                     // umur 55 mnt → ditolak
buat("mahal", { harga: 2e-5 });                     // MC 20.000 → ditolak
buat("v3lama", { jenis: "v3" });                    // pool V3: umur palsu → ditolak
buat("sepi", { nBeli: 1, vol: 20 });                // terlalu sepi untuk kuota RPC → ditolak
buat("tanpasupply", { supply: null });              // supply belum terbaca → ditolak
buat("tanpalahir", { blokLahir: null });            // tanpa event Initialize → ditolak

const kand = kandidatMikro(db2, KINI, { umurMaksMenit: 40, mcapMaksUsd: 8000, minBeliTeramati: 3, minVolUsd: 250 });
const idKand = kand.map((k) => k.poolId).sort();
harap(idKand.length === 1 && idKand[0] === "baik", "hanya pool V4 muda & ber-MC kecil yang jadi kandidat", JSON.stringify(idKand));
harap(kand[0]!.mcUsd === 2000 && Math.round(kand[0]!.umurMenit) === 10, "MC & umur kandidat benar", JSON.stringify({ mc: kand[0]!.mcUsd, umur: kand[0]!.umurMenit }));

// ===========================================================================================================
console.log("\n== 3. baca event Swap V4 (fee, likuiditas, arah, menit ke-) ==");
// ===========================================================================================================
const hex = (v: bigint) => { const b = v < 0n ? (1n << 256n) + v : v; return b.toString(16).padStart(64, "0"); };
const sqrtDari = (r: number) => BigInt(Math.round(Math.sqrt(r) * 2 ** 48)) * (1n << 48n);
const logSwap = (blok: number, usdcMentah: bigint, tokenMentah: bigint, sqrtP: bigint, L: bigint, feePpm: bigint, tx: string): LogRpc => ({
  address: PM, topics: ["0x40", "0xpool"], transactionHash: tx, blockNumber: String(blok),
  data: "0x" + hex(usdcMentah) + hex(tokenMentah) + hex(sqrtP) + hex(L) + hex(0n) + hex(feePpm),
});
const KAND: KandidatMikro = {
  poolId: "0xpool", token: TOKX, simbol: "MIK", nama: "Mikro", supply: 1e9, tokenDec: 18, usdcSisi: 0, usdcDec: 18,
  blokLahir: 1000, padaLahir: KINI - 10 * MENIT, umurMenit: 10, harga: 2e-6, mcUsd: 2000,
  nBeliEmber: 6, nJualEmber: 3, volUsd: 600,
};
const SQRT = sqrtDari(1 / 2e-6); // USDC currency0 (18 dec), token 18 dec → harga = 1/r = 2e-6
const fp = bacaSwapPool([
  logSwap(1060, -10n * 10n ** 18n, 5n * 10n ** 24n, SQRT, 10n ** 21n, 10_000n, "0xtx1"),  // beli $10 di menit ke-0,5
  logSwap(1240, -25n * 10n ** 18n, 12n * 10n ** 24n, SQRT, 10n ** 21n, 10_000n, "0xtx2"), // beli $25 di menit ke-2
  logSwap(1600, 8n * 10n ** 18n, -4n * 10n ** 24n, SQRT, 10n ** 21n, 10_000n, "0xtx3"),   // jual $8
], KAND, 2000, KINI);
harap(fp.nBeli === 2 && fp.nJual === 1, "arah beli/jual V4 (USDC negatif = beli)", JSON.stringify({ beli: fp.nBeli, jual: fp.nJual }));
harap(fp.feePct === 1, "fee pool 10.000 ppm = 1 %", String(fp.feePct));
harap(fp.liqUsd !== null && fp.liqUsd > 0, "likuiditas sisi USDC terbaca", String(fp.liqUsd));
harap(fp.harga !== null && Math.abs(fp.harga - 2e-6) / 2e-6 < 1e-6, "harga dari sqrtPriceX96 cocok", String(fp.harga));
harap(Math.abs(fp.swap[0]!.menitKe - 0.5) < 1e-9 && Math.abs(fp.swap[1]!.menitKe - 2) < 1e-9, "menit ke-berapa pembelian dihitung dari blok lahir", JSON.stringify(fp.swap.map((s) => s.menitKe)));
harap(Math.round(fp.swap[0]!.usd) === 10 && Math.round(fp.swap[1]!.usd) === 25, "ukuran beli USD benar", JSON.stringify(fp.swap.map((s) => s.usd)));

// ===========================================================================================================
console.log("\n== 4. holder puncak & deployer dari log Transfer ==");
// ===========================================================================================================
const T_TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const pad = (a: string) => "0x" + a.replace(/^0x/, "").padStart(64, "0");
const tf = (blok: number, dari: string, ke: string, jumlah: bigint, tx: string): LogRpc => ({
  address: TOKX, topics: [T_TRANSFER, pad(dari), pad(ke)], transactionHash: tx, blockNumber: String(blok), data: "0x" + hex(jumlah),
});
const DEV = w(0xdeadb), HOLDER = w(0xf00d);
const logTf = [
  tf(1000, NOL, DEV, 10n ** 27n, "0xmint"),        // mint 1e9 token (18 desimal)
  tf(1001, DEV, PM, 8n * 10n ** 26n, "0xlp"),      // 80 % masuk pool
  tf(1002, DEV, HOLDER, 10n ** 26n, "0xbeli"),     // 10 % ke satu holder
];
const h = holderPuncakPct(logTf, 18, 1e9);
harap(h.pct !== null && Math.abs(h.pct - 10) < 1e-6, "holder non-pool terbesar 10 % supply", JSON.stringify(h));
harap(h.nHolder === 2, "saldo PoolManager tidak dihitung sebagai holder", String(h.nHolder));
harap(txMintPertama(logTf) === "0xmint", "tx mint pertama (Transfer dari 0x0) ditemukan");
harap(txMintPertama([tf(1001, DEV, PM, 1n, "0xlp")]) === null, "tanpa mint → deployer tidak ditebak");

// ===========================================================================================================
console.log("\n== 5. saringan anti-rug ==");
// ===========================================================================================================
const O_RUG: OpsiRug = { feeMaksPct: 3, wajibFeeDiketahui: true, minJualTeramati: 1, topHolderMaksPct: 30, deployerMaksTokenPer7Hari: 3, liqMinUsd: 300, mcapMaksUsd: 8000, umurMaksMenit: 40 };
const faktaDasar = (o: Partial<FaktaMikro> = {}): FaktaMikro => ({
  token: TOKX, poolId: "0xpool", simbol: "MIK", nama: "Mikro", mcUsd: 2000, liqUsd: 900, umurMenit: 12, feePct: 1,
  harga: 2e-6, nBeli: 14, nJual: 6, pembeliUnik: 9, nHolder: 21, topHolderPct: 11, topHolder: HOLDER,
  deployer: DEV, deployerTokenN: 1, copycatN: 0, copycatMcLebihBesar: false,
  wallet: [{ alamat: W_A, kelas: "A", rekam: kelas.get(W_A) ?? null, usd: 45, menitKe: 3.2 }], ...o,
});
const bersih = saringAntiRug(faktaDasar(), O_RUG);
harap(bersih.tolak === null && bersih.item.every((i) => i.status === "ok"), "token bersih lolos, semua item ✅", JSON.stringify(bersih));
harap(saringAntiRug(faktaDasar({ feePct: 5 }), O_RUG).tolak !== null, "fee pool 5 % ditolak");
const feeNull = saringAntiRug(faktaDasar({ feePct: null }), O_RUG);
harap(feeNull.tolak !== null && feeNull.item.some((i) => i.status === "?"), "fee belum diketahui ditolak (wajibFeeDiketahui)");
harap(saringAntiRug(faktaDasar({ nJual: 0 }), O_RUG).tolak !== null, "0 jual sukses = indikasi honeypot, ditolak");
harap(saringAntiRug(faktaDasar({ topHolderPct: 45 }), O_RUG).tolak !== null, "holder non-pool 45 % ditolak");
const holderNull = saringAntiRug(faktaDasar({ topHolderPct: null }), O_RUG);
harap(holderNull.tolak === null && holderNull.item.some((i) => i.status === "?"), "holder tak diketahui = ❔, BUKAN tolak & BUKAN lolos");
harap(saringAntiRug(faktaDasar({ deployerTokenN: 3 }), O_RUG).tolak !== null, "deployer 3 token/7 hari ditolak");
const devNull = saringAntiRug(faktaDasar({ deployer: null, deployerTokenN: null }), O_RUG);
harap(devNull.tolak === null && devNull.item.some((i) => i.teks.includes("deployer") && i.status === "?"), "deployer tak diketahui = ❔");
harap(saringAntiRug(faktaDasar({ liqUsd: 100 }), O_RUG).tolak !== null, "likuiditas $100 < $300 ditolak");
harap(saringAntiRug(faktaDasar({ umurMenit: 55 }), O_RUG).tolak !== null, "umur 55 mnt ditolak");
harap(saringAntiRug(faktaDasar({ mcUsd: 9000 }), O_RUG).tolak !== null, "MC $9k ditolak");

// ===========================================================================================================
console.log("\n== 6. dedup kartu & rem per jam ==");
// ===========================================================================================================
let status: StatusMikro | null = null;
const p1 = putusanKartu(status, [W_A], 2);
harap(p1.kirim && p1.kartuKe === 1, "kartu pertama dikirim");
status = p1.status;
const p2b = putusanKartu(status, [W_A], 2);
harap(!p2b.kirim, "wallet A/B sama → tidak ada kartu kedua", p2b.alasan);
const p3 = putusanKartu(status, [W_A, W_B], 2);
harap(p3.kirim && p3.kartuKe === 2 && p3.baru.length === 1, "wallet A/B baru → kartu kedua", JSON.stringify(p3.baru));
status = p3.status;
const p4 = putusanKartu(status, [W_A, W_B, W_AWAL], 2);
harap(!p4.kirim, "maks 2 kartu per token dihormati", p4.alasan);
harap(!putusanKartu(null, [], 2).kirim, "tanpa wallet A/B tidak ada kartu");
const rem = remJam([KINI - 30 * MENIT, KINI - 2 * 3600e3], KINI, 1);
harap(!rem.boleh && rem.sisa.length === 1, "rem per jam menghitung stempel < 1 jam saja", JSON.stringify(rem));
harap(remJam([KINI - 2 * 3600e3], KINI, 1).boleh, "stempel lama tidak menahan kartu");

// ===========================================================================================================
console.log("\n== 7. format kartu ==");
// ===========================================================================================================
const faktaKartu = faktaDasar({
  copycatN: 5, copycatMcLebihBesar: true,
  wallet: [
    { alamat: W_A, kelas: "A", rekam: kelas.get(W_A) ?? null, usd: 45, menitKe: 3.2 },
    { alamat: W_AWAL, kelas: "B", rekam: kelas.get(W_AWAL) ?? null, usd: 18, menitKe: 7.5 },
  ],
});
const teks = kartuArcMikro(faktaKartu, saringAntiRug(faktaKartu, O_RUG).item, 1);
console.log("\n--- CONTOH KARTU ---\n" + teks + "\n--- SELESAI ---");
harap(teks.startsWith("🧪 ARC MIKRO"), "judul kartu benar");
harap(teks.includes("`" + TOKX + "`"), "CA lengkap dalam backtick");
harap(teks.includes("`" + W_A + "`") && teks.includes("`" + W_AWAL + "`"), "alamat wallet lengkap dalam backtick");
harap(!/0x[0-9a-f]{4}\.\.\./i.test(teks), "tidak ada alamat terpotong");
harap(teks.includes("kelas A") && teks.includes("kelas B"), "kelas tiap wallet tertulis");
harap(teks.includes("✅"), "status anti-rug ✅ tertulis");
harap(teks.includes("token lain bernama"), "peringatan copycat tertulis");
harap(teks.includes("TIDAK membuka posisi"), "kartu menegaskan tidak ada posisi paper/live");
harap(kartuArcMikro(faktaKartu, [], 2).includes("kartu ke-2"), "kartu kedua diberi label");

db.close(); db2.close();
console.log(gagal === 0 ? "\nSEMUA UJI LOLOS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
