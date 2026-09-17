// Uji KOLEKTOR SWAP ARC + VARIAN PAPER AS (18 Sep 2026): npx tsx src2/alat/uji-arc-swap.ts
// TANPA jaringan, TANPA Telegram, TANPA menyentuh DB produksi — SQLite in-memory + migrasi asli.
//
// Yang diuji:
//   1. pembacaan ABI int128/int24 (SIGN-EXTEND di bit 255, bukan 127/23 — bug 17 Sep yang membuat semua swap
//      terlihat "jual" bernilai $1,16e71) dan arah beli/jual V4;
//   2. estimasi USDC NYATA di pool dari rentang tick: dua sisi vs SATU SISI (75 % pool Arc; memakai L×√P untuk
//      pool satu sisi = mengarang uang yang tidak ada di pool);
//   3. dampak harga beli & jual kita sendiri (x·y=k) beserta fee pool + slippage pelaksana;
//   4. tiap cabang pemicu AS, termasuk penolakan yang WAJIB tercatat sebagai penyebut (sudah ada swap, satu sisi,
//      fee > 1 %, ada hook, USDC di luar $5–20k, latensi deteksi terlalu besar);
//   5. migrasi 064 benar-benar bisa diterapkan dan ketiga tabel baru menerima baris.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pemicuAs, type FaktaAs, type OpsiAs } from "../belajar/arcSniper.js";
import {
  arahSwap, bacaLiqLog, bacaSwapLog, hargaIsiAmm, int256, isiPosisiLp, type LogRpc,
} from "../belajar/arcSwap.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string, info = ""): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}${ok || !info ? "" : " — " + info}`); if (!ok) gagal++; };
const dekat = (a: number, b: number, toleransi = 0.01): boolean => Math.abs(a - b) <= toleransi * Math.max(Math.abs(b), 1e-12);

const P2_96 = 2n ** 96n;
const w256 = (v: bigint): string => (v < 0n ? (1n << 256n) + v : v).toString(16).padStart(64, "0");
const logSwap = (poolId: string, a0: bigint, a1: bigint, sqrt: bigint, liq: bigint, tick: number, fee: number, pengirim: string): LogRpc => ({
  address: "0xpm", topics: ["0xswap", poolId, "0x" + pengirim.replace(/^0x/, "").padStart(64, "0")],
  data: "0x" + [a0, a1, sqrt, liq, BigInt(tick), BigInt(fee)].map(w256).join(""),
  transactionHash: "0xtx", blockNumber: "0x1", logIndex: "0x0",
});
const logLiq = (poolId: string, tb: number, ta: number, delta: bigint, pengirim: string): LogRpc => ({
  address: "0xpm", topics: ["0xliq", poolId, "0x" + pengirim.replace(/^0x/, "").padStart(64, "0")],
  data: "0x" + [BigInt(tb), BigInt(ta), delta, 0n].map(w256).join(""),
  transactionHash: "0xtx", blockNumber: "0x1", logIndex: "0x0",
});

// ===========================================================================================================
console.log("\n== 1. pembacaan ABI: sign-extend & arah swap ==");
// ===========================================================================================================
harap(int256(w256(-1n)) === -1n, "int256(-1) = -1");
harap(int256(w256(-123456789n)) === -123456789n, "int256 angka negatif besar utuh");
// INTI BUG 17 Sep: 2^127 adalah angka POSITIF yang sah pada word 256 bit. Ambang 2^127 (bukan 2^255)
// membuatnya terbaca negatif ~−1,7e38 dan seluruh statistik arah/volume rusak.
harap(int256(w256(1n << 127n)) === 1n << 127n, "word 2^127 tetap POSITIF (ambang tanda di bit 255, bukan 127)");
harap(int256(w256(1n << 200n)) === 1n << 200n, "word 2^200 tetap positif");

// Swap: pemanggil membayar 1.000 USDC (currency1, 6 desimal) dan menerima token → BELI
const POOL = "0x" + "ab".repeat(32);
const sw = bacaSwapLog(logSwap(POOL, 5_000_000_000_000_000_000n, -1_000_000_000n, P2_96, 10n ** 10n, -200, 3000, "0xrouter"));
harap(sw.a1 === -1_000_000_000n && sw.a0 > 0n, "amount bertanda terbaca utuh", `${sw.a0} / ${sw.a1}`);
harap(sw.tick === -200, "tick negatif terbaca", String(sw.tick));
harap(sw.feePpm === 3000, "fee ppm terbaca", String(sw.feePpm));
harap(arahSwap(sw.a1) === 1, "USDC negatif (pemanggil membayar USDC) = BELI");
harap(arahSwap(-sw.a1) === 0, "USDC positif = JUAL");
harap(arahSwap(0n) === null, "USDC 0 = arah tidak jelas");

const lq = bacaLiqLog(logLiq(POOL, -13863, 13863, 10n ** 10n, "0xlaunchpad"));
harap(lq.tickBawah === -13863 && lq.tickAtas === 13863, "rentang tick bertanda terbaca", `${lq.tickBawah}..${lq.tickAtas}`);
harap(lq.delta === 10n ** 10n, "liquidityDelta terbaca");
harap(lq.pengirim.endsWith("launchpad"), "pengirim ModifyLiquidity (penanda template launchpad) terbaca", lq.pengirim);
harap(bacaLiqLog(logLiq(POOL, -13863, 13863, -(10n ** 10n), "0x0")).delta === -(10n ** 10n), "burn (delta negatif) terbaca negatif");

// ===========================================================================================================
console.log("\n== 2. USDC nyata di pool: dua sisi vs satu sisi ==");
// ===========================================================================================================
// Harga √P = 1 (sqrtX96 = 2^96), L = 1e10, USDC 6 desimal. Rentang √0,5…√2 (tick ±13863) → pool memegang
// L × (1 − 0,5) / 1e6 = $5.000 USDC, sedangkan L×√P = $10.000.
const L = 10n ** 10n;
const dua = isiPosisiLp(P2_96, L, -13863, 13863, 1, 6);
harap(dekat(dua.usdc, 5000), "dua sisi (USDC currency1): USDC nyata ≈ $5.000", dua.usdc.toFixed(2));
harap(dekat(dua.kedalaman, 10_000), "kedalaman L×√P = $10.000", dua.kedalaman.toFixed(2));
harap(!dua.satuSisi, "dua sisi tidak ditandai satu sisi");

const dua0 = isiPosisiLp(P2_96, L, -13863, 13863, 0, 6);
harap(dekat(dua0.usdc, 5000), "dua sisi (USDC currency0): USDC nyata ≈ $5.000", dua0.usdc.toFixed(2));

// Peluncuran SATU SISI: rentang dimulai PERSIS di harga lahir → pool tidak memegang USDC sama sekali.
const satu = isiPosisiLp(P2_96, L, 0, 13863, 1, 6);
harap(satu.usdc < 1, "satu sisi (USDC currency1): USDC nyata ≈ $0", satu.usdc.toFixed(6));
harap(satu.satuSisi, "satu sisi DITANDAI — inilah 75 % pool Arc");
harap(dekat(satu.kedalaman, 10_000), "kedalaman satu sisi tetap $10.000 (karena itu L×√P menipu)", satu.kedalaman.toFixed(2));
harap(isiPosisiLp(P2_96, L, -13863, 0, 0, 6).satuSisi, "satu sisi sisi lain (USDC currency0) juga ditandai");

// Rentang penuh (tick min/maks Uniswap): usdc = kedalaman
const penuh = isiPosisiLp(P2_96, L, -887272, 887272, 1, 6);
harap(dekat(penuh.usdc, penuh.kedalaman), "rentang penuh: USDC nyata = kedalaman", `${penuh.usdc.toFixed(0)} vs ${penuh.kedalaman.toFixed(0)}`);
harap(isiPosisiLp(P2_96, L, null, null, 1, 6).usdc === isiPosisiLp(P2_96, L, null, null, 1, 6).kedalaman, "rentang tidak diketahui → dianggap penuh (optimistis)");
harap(isiPosisiLp(0n, L, 0, 1, 1, 6).kedalaman === 0, "sqrt 0 tidak meledak");

// ===========================================================================================================
console.log("\n== 3. dampak harga beli & jual kita sendiri ==");
// ===========================================================================================================
// Beli $8 pada kedalaman $8.000 = harga isi 1,001× spot; ditambah fee pool 0,3 % dan slippage pelaksana 1,5 %.
const beli8 = hargaIsiAmm(1, 8, 8000, 0.3, 1.5, 1);
harap(dekat(beli8, 1.001 * 1.003 * 1.015), "beli $8 pada kedalaman $8k = +0,1 % dampak + fee + slip", beli8.toFixed(6));
const beli40 = hargaIsiAmm(1, 40, 8000, 0.3, 1.5, 1);
harap(beli40 > beli8, "beli $40 lebih mahal dari beli $8 (dampak harga naik)", `${beli40.toFixed(6)} > ${beli8.toFixed(6)}`);
harap(dekat(beli40, 1.005 * 1.003 * 1.015), "beli $40 pada kedalaman $8k = +0,5 % dampak", beli40.toFixed(6));
const jual40 = hargaIsiAmm(1, 40, 8000, 0.3, 1.5, -1);
harap(dekat(jual40, 0.995 / (1.003 * 1.015)), "jual $40 menekan harga isi ke bawah spot", jual40.toFixed(6));
harap(jual40 < 1 && beli8 > 1, "beli di atas spot, jual di bawah spot");
// Pool sangat dangkal: dampak dibatasi supaya harga tidak pernah ≤ 0
harap(hargaIsiAmm(1, 100, 10, 0.3, 1.5, -1) > 0, "jual lebih besar dari kedalaman tidak menghasilkan harga ≤ 0");

// ===========================================================================================================
console.log("\n== 4. pemicu AS (tiap cabang penolakan = penyebut yang wajib tercatat) ==");
// ===========================================================================================================
const OPSI: OpsiAs = { usdcMinUsd: 5000, usdcMaksUsd: 20_000, feeMaksPct: 1, maksJedaDetik: 120, hookPutih: [] };
const BAIK: FaktaAs = {
  poolId: POOL, usdcNyata: 8000, kedalamanUsd: 16_000, satuSisi: false, feePpm: 3000,
  hook: "0x0000000000000000000000000000000000000000", adaSwap: false, jedaMs: 20_000, hargaAda: true,
};
harap(pemicuAs(BAIK, OPSI).lolos, "sel sah Riset N (dua sisi, $8k, fee 0,3 %, tanpa hook, belum ada swap) LOLOS", pemicuAs(BAIK, OPSI).alasan);
harap(pemicuAs({ ...BAIK, satuSisi: true }, OPSI).alasan === "likuiditas satu sisi", "satu sisi ditolak");
harap(pemicuAs({ ...BAIK, adaSwap: true }, OPSI).alasan === "sudah ada swap", "pool yang sudah diperdagangkan ditolak (kita terlambat)");
harap(/latensi deteksi/.test(pemicuAs({ ...BAIK, jedaMs: 300_000 }, OPSI).alasan), "latensi deteksi > 120 dtk ditolak");
harap(pemicuAs({ ...BAIK, feePpm: null }, OPSI).alasan === "fee pool belum diketahui", "fee belum diketahui ditolak");
harap(pemicuAs({ ...BAIK, feePpm: 0x800000 }, OPSI).alasan === "fee dinamis", "fee dinamis ditolak");
harap(/fee 2,00|fee 2\.00/.test(pemicuAs({ ...BAIK, feePpm: 20_000 }, OPSI).alasan), "fee 2 % ditolak (fee > 1 % beracun: menang 1 %, −$7,2/posisi)", pemicuAs({ ...BAIK, feePpm: 20_000 }, OPSI).alasan);
harap(pemicuAs({ ...BAIK, feePpm: 10_000 }, OPSI).lolos, "fee tepat 1 % masih lolos");
harap(pemicuAs({ ...BAIK, hook: "0x1111111111111111111111111111111111111111" }, OPSI).alasan === "ada hook (launchpad)", "pool ber-hook ditolak (≥2× hanya 4,3 % vs 19,9 %)");
harap(pemicuAs({ ...BAIK, hook: "0x1111111111111111111111111111111111111111" }, { ...OPSI, hookPutih: ["0x1111111111111111111111111111111111111111"] }).lolos, "hook dalam daftar putih lolos");
harap(/USDC nyata/.test(pemicuAs({ ...BAIK, usdcNyata: 3000 }, OPSI).alasan), "USDC $3k (sel $1–5k: ≥2× hanya 4,8 %) ditolak");
harap(/USDC nyata/.test(pemicuAs({ ...BAIK, usdcNyata: 30_000 }, OPSI).alasan), "USDC $30k (sel > $20k: 0 % ≥2×) ditolak");
harap(pemicuAs({ ...BAIK, hargaAda: false }, OPSI).alasan === "tanpa_quote", "state harga belum ada saat tenggat → tanpa_quote, bukan tebakan");
harap(pemicuAs({ ...BAIK, usdcNyata: 5000 }, OPSI).lolos && pemicuAs({ ...BAIK, usdcNyata: 20_000 }, OPSI).lolos, "batas $5k dan $20k inklusif");

// ===========================================================================================================
console.log("\n== 5. migrasi 064 & tabel baru ==");
// ===========================================================================================================
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = new Database(":memory:");
const dir = path.join(__dirname, "..", "db", "migrations");
let migrasiOk = true, pesanMigrasi = "";
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
  const sql = fs.readFileSync(path.join(dir, f), "utf8");
  // pemecah yang SAMA dengan database.ts runSqlScript — potongan berisi komentar saja = bot gagal start
  for (const s of sql.split(/;\s*(?:\r?\n|$)/).map((x) => x.trim()).filter((x) => x.length > 0)) {
    try { db.prepare(s).run(); } catch (e) { migrasiOk = false; pesanMigrasi = `${f}: ${String(e).slice(0, 120)}`; }
  }
}
harap(migrasiOk, "semua migrasi (termasuk 064) diterapkan dengan pemecah database.ts", pesanMigrasi);

db.prepare("INSERT INTO arc_pool (id, jenis, token, usdc_sisi, usdc_dec, token_dec, pada_catat, hooks, fee_init, tick_spacing, sqrt0, quote_aset) VALUES (?, 'v4', ?, 1, 6, 18, ?, ?, 3000, 60, ?, 'erc20')")
  .run(POOL, "0x" + "cd".repeat(20), Date.now(), "0x0000000000000000000000000000000000000000", P2_96.toString());
db.prepare("INSERT INTO arc_pool_liq (pool_id, blok, log_index, tx, pada, tick_bawah, tick_atas, delta_liq, liq_kumulatif, usdc_nyata, kedalaman_usd, satu_sisi, pengirim) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run(POOL, 100, 0, "0xtx", Date.now(), -13863, 13863, L.toString(), L.toString(), 5000, 10_000, 0, "0xlaunchpad");
db.prepare("INSERT INTO arc_swap (pool_id, blok, log_index, tx, pada, arah, usd, jumlah_token, harga, sqrt, liq, fee_ppm, pengirim) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run(POOL, 105, 2, "0xtx2", Date.now(), 1, 250, "1000", 0.0001, P2_96.toString(), L.toString(), 3000, "0xrouter");
db.prepare("INSERT INTO arc_as_kandidat (pool_id, blok_liq, pada, jeda_ms, usdc_nyata, kedalaman_usd, fee_ppm, hook, quote_aset, satu_sisi, ada_swap, lolos, alasan) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run(POOL, 100, Date.now(), 21_000, 5000, 10_000, 3000, "0x0", "erc20", 0, 0, 1, "dua sisi");
const cek = db.prepare("SELECT (SELECT COUNT(*) FROM arc_swap) s, (SELECT COUNT(*) FROM arc_pool_liq) l, (SELECT COUNT(*) FROM arc_as_kandidat) k, (SELECT hooks FROM arc_pool WHERE id = ?) h").get(POOL) as { s: number; l: number; k: number; h: string | null };
harap(cek.s === 1 && cek.l === 1 && cek.k === 1, "arc_swap / arc_pool_liq / arc_as_kandidat menerima baris", JSON.stringify(cek));
harap(cek.h !== null, "kolom baru arc_pool.hooks ada dan terisi");
// kunci utama menolak duplikat (kolektor dijalankan ulang pada rentang blok yang sama = tidak menggandakan data)
let duplikatDitolak = false;
try {
  db.prepare("INSERT INTO arc_swap (pool_id, blok, log_index, pada, sqrt, liq) VALUES (?, 105, 2, 1, '1', '1')").run(POOL);
} catch { duplikatDitolak = true; }
harap(duplikatDitolak, "swap yang sama tidak bisa masuk dua kali (kunci pool+blok+logIndex)");
db.close();

console.log(gagal === 0 ? "\n✅ semua uji arc-swap/AS lulus" : `\n❌ ${gagal} uji GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
