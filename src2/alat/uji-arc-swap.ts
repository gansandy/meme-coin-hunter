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
//   5. migrasi 064 & 065 benar-benar bisa diterapkan dan tabel barunya menerima baris;
//   6. PENARIKAN likuiditas (delta negatif) terbaca & tercatat sebagai USDC yang keluar — tanpa ini rug tidak
//      terlihat sama sekali di DB, yang persis membuat "sel sniper" Riset N lolos berbulan-bulan (audit-arc-30);
//   7. agregat peluncur sintetis: rug-rate, median detik ke rug, median setoran, pool yang bertahan.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pemicuAs, type FaktaAs, type OpsiAs } from "../belajar/arcSniper.js";
import {
  ambilLogsTerbatas, anggaranBaru, anggaranHabis, arahSwap, bacaLiqLog, bacaSwapLog, BatasKerja, denganBatasWaktu,
  hargaIsiAmm, int256, isiPosisiLp, type LogRpc, type PanggilLogs,
} from "../belajar/arcSwap.js";
import {
  agregatPeluncur, median, rugRate24, statPool, type OpsiPeluncur, type PoolPeluncur,
} from "../belajar/arcPeluncur.js";

// Potongan yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" — penyaring yang sama
// dengan adaSqlNyata() di src2/db/database.ts, supaya uji ini tidak pecah oleh migrasi orang lain.
const adaSqlNyata = (s: string): boolean =>
  s.split(/\r?\n/).some((b) => { const t = b.trim(); return t.length > 0 && !t.startsWith("--"); });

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
console.log("\n== 6. PENARIKAN likuiditas (delta negatif) ==");
// ===========================================================================================================
// Audit 30 pool (docs/riset/audit-arc-30.md): 93 % pool sel sniper menarik likuiditasnya kembali pada median
// +259 dtk. Itu tidak pernah terlihat di DB karena penarikan tidak pernah dipisahkan dari setoran.
const tarik = isiPosisiLp(P2_96, -L, -13863, 13863, 1, 6);
harap(dekat(tarik.usdc, -5000), "burn penuh mengembalikan USDC NEGATIF ≈ −$5.000 (cermin setoran)", tarik.usdc.toFixed(2));
harap(dekat(tarik.kedalaman, -10_000), "kedalaman burn negatif", tarik.kedalaman.toFixed(2));
const tarikSetengah = isiPosisiLp(P2_96, -L / 2n, -13863, 13863, 1, 6);
harap(dekat(tarikSetengah.usdc, -2500), "burn separuh = separuh USDC keluar", tarikSetengah.usdc.toFixed(2));
harap(Math.abs(tarik.usdc) > Math.abs(tarikSetengah.usdc), "burn penuh mengeluarkan lebih banyak dari burn separuh");
// Penarikan pada pool SATU SISI tidak mengeluarkan USDC (memang tidak ada USDC di dalamnya)
harap(Math.abs(isiPosisiLp(P2_96, -L, 0, 13863, 1, 6).usdc) < 1, "burn pool satu sisi: USDC keluar ≈ $0 (tidak mengarang uang)");

// ===========================================================================================================
console.log("\n== 7. agregat peluncur (sintetis) ==");
// ===========================================================================================================
const JAM = 3_600_000, KINI = 1_800_000_000_000;
const OPSI_P: OpsiPeluncur = { kini: KINI, rugJendelaMenit: 60, rugTarikPct: 80, bertahanJam: 6, bertahanVolUsd: 1000 };
const poolRug = (id: string, umurJam: number, setor: number, tarikUsd: number, detikTarik: number, vol = 0): PoolPeluncur => ({
  id, induk: "0xlp1", kodeHash: "0xkode1", volUsd: vol,
  liq: [
    { pada: KINI - umurJam * JAM, usdcDelta: setor, usdcTarik: 0 },
    ...(tarikUsd > 0 ? [{ pada: KINI - umurJam * JAM + detikTarik * 1000, usdcDelta: -tarikUsd, usdcTarik: tarikUsd }] : []),
  ],
});

harap(statPool(poolRug("a", 3, 7000.53, 7000.53, 259), OPSI_P)?.rug === true, "tarik 100 % dalam 259 dtk = RUG");
harap(statPool(poolRug("a", 3, 7000.53, 7000.53, 259), OPSI_P)?.detikRug === 259, "detik ke rug terbaca dari event penarikan");
harap(statPool(poolRug("b", 3, 10_000, 7900, 100), OPSI_P)?.rug === false, "tarik 79 % (di bawah ambang 80 %) BUKAN rug", String(statPool(poolRug("b", 3, 10_000, 7900, 100), OPSI_P)?.rug));
harap(statPool(poolRug("c", 3, 10_000, 8000, 100), OPSI_P)?.rug === true, "tarik tepat 80 % = rug");
harap(statPool(poolRug("d", 3, 10_000, 9500, 4000), OPSI_P)?.rug === false, "tarik 95 % tetapi SESUDAH jendela 60 mnt = bukan rug jendela ini");
harap(statPool(poolRug("e", 0.2, 5000, 0, 0), OPSI_P)?.matang === false, "pool berumur 12 mnt BELUM matang (tidak boleh dihitung 'tidak rug')");
harap(statPool(poolRug("f", 3, 5000, 0, 0), OPSI_P)?.matang === true, "pool berumur 3 jam sudah matang");
harap(statPool(poolRug("g", 8, 5000, 0, 0, 5000), OPSI_P)?.bertahan === true, "pool 8 jam, volume $5k, tanpa rug = BERTAHAN");
harap(statPool(poolRug("h", 8, 5000, 0, 0, 100), OPSI_P)?.bertahan === false, "pool 8 jam tapi volume $100 = tidak dihitung bertahan");
harap(statPool(poolRug("i", 8, 5000, 5000, 30, 9000), OPSI_P)?.bertahan === false, "pool yang sudah rug tidak pernah dihitung bertahan");
harap(statPool({ id: "j", induk: "0xlp1", kodeHash: null, volUsd: 0, liq: [] }, OPSI_P) === null, "pool tanpa event likuiditas = null (bukan baris nol palsu)");

// 3 pool peluncur rug (semuanya ditarik), 1 pool peluncur bersih yang bertahan, 1 pool peluncur rug masih muda
const bersih = (id: string, umurJam: number, vol: number): PoolPeluncur => ({ id, induk: "0xlp2", kodeHash: "0xkode2", volUsd: vol, liq: [{ pada: KINI - umurJam * JAM, usdcDelta: 12_000, usdcTarik: 0 }] });
const agg = agregatPeluncur([
  poolRug("r1", 2, 7000.53, 7000.53, 200), poolRug("r2", 5, 7000.53, 7000.53, 300),
  poolRug("r3", 30, 7000.53, 7000.53, 400), poolRug("r4", 0.1, 7000.53, 0, 0),
  bersih("s1", 9, 4000), bersih("s2", 40, 9000),
], OPSI_P);
// Tiap pool kini menghasilkan DUA baris: kunci peluncur (pemilik LP + bytecode) dan kunci template (bytecode).
harap(agg.filter((x) => x.jenis === "peluncur").length === 2, "dua peluncur berbeda (pemilik LP + bytecode) jadi dua baris", String(agg.length));
harap(agg.filter((x) => x.jenis === "template").length === 2, "dua template bytecode jadi dua baris terpisah");
const p1 = agg.find((x) => x.jenis === "peluncur" && x.induk === "0xlp1")!, p2 = agg.find((x) => x.jenis === "peluncur" && x.induk === "0xlp2")!;
harap(p1.kunci === "0xlp1|0xkode1", "kunci = PEMILIK LP + hash bytecode (BUKAN position manager)", p1.kunci);
harap(p1.nPool24 === 3 && p1.nPool72 === 4, "pool 24 j / 72 j dihitung terpisah", `${p1.nPool24}/${p1.nPool72}`);
harap(p1.nMatang24 === 2 && p1.nRug24 === 2, "pool 6 menit tidak masuk penyebut rug 24 j", `${p1.nRug24}/${p1.nMatang24}`);
harap(rugRate24(p1) === 1, "rug-rate 24 j peluncur rug = 100 %", String(rugRate24(p1)));
harap(p1.nRug72 === 3 && p1.nMatang72 === 3, "rug 72 j = 3/3", `${p1.nRug72}/${p1.nMatang72}`);
harap(p1.medDetikRug === 300, "median detik ke rug = 300", String(p1.medDetikRug));
harap(p1.medUsdcSetor !== null && dekat(p1.medUsdcSetor, 7000.53), "median setoran = $7000,53 (tanda tangan template)", String(p1.medUsdcSetor));
harap(p1.nBertahan === 0, "peluncur rug tidak punya pool yang bertahan");
harap(rugRate24(p2) === 0 && p2.nBertahan === 2, "peluncur bersih: rug 0 %, 2 pool bertahan > 6 j", `${rugRate24(p2)} / ${p2.nBertahan}`);
harap(agg.filter((x) => x.jenis === "peluncur")[0]?.induk === "0xlp1", "urutan: peluncur paling sibuk 24 j di atas");
harap(rugRate24({ ...p2, nMatang24: 0, nRug24: 0 }) === null, "tanpa pool matang, rug-rate = null (bukan 0 %)");
harap(median([]) === null && median([3, 1, 2]) === 2 && median([4, 1, 2, 3]) === 2.5, "median: kosong/ganjil/genap");
harap(agregatPeluncur([{ id: "x", induk: "0xlp3", kodeHash: null, volUsd: 0, liq: [{ pada: KINI - JAM, usdcDelta: 500, usdcTarik: 0 }] }], OPSI_P)[0]?.kodeHash === "?",
  "bytecode belum diambil → kunci memakai '?', peluncur tetap terlihat");

// ===========================================================================================================
console.log("\n== 5. migrasi 064/065 & tabel baru ==");
// ===========================================================================================================
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = new Database(":memory:");
const dir = path.join(__dirname, "..", "db", "migrations");
let migrasiOk = true, pesanMigrasi = "";
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
  const sql = fs.readFileSync(path.join(dir, f), "utf8");
  // pemecah yang SAMA dengan database.ts runSqlScript — potongan berisi komentar saja = bot gagal start
  for (const s of sql.split(/;\s*(?:\r?\n|$)/).map((x) => x.trim()).filter((x) => x.length > 0 && adaSqlNyata(x))) {
    try { db.prepare(s).run(); } catch (e) { migrasiOk = false; pesanMigrasi = `${f}: ${String(e).slice(0, 120)}`; }
  }
}
harap(migrasiOk, "semua migrasi (termasuk 064 & 065) diterapkan dengan pemecah database.ts", pesanMigrasi);

db.prepare("INSERT INTO arc_pool (id, jenis, token, usdc_sisi, usdc_dec, token_dec, pada_catat, hooks, fee_init, tick_spacing, sqrt0, quote_aset) VALUES (?, 'v4', ?, 1, 6, 18, ?, ?, 3000, 60, ?, 'erc20')")
  .run(POOL, "0x" + "cd".repeat(20), Date.now(), "0x0000000000000000000000000000000000000000", P2_96.toString());
db.prepare("INSERT INTO arc_pool_liq (pool_id, blok, log_index, tx, pada, tick_bawah, tick_atas, delta_liq, liq_kumulatif, usdc_nyata, kedalaman_usd, satu_sisi, pengirim, usdc_delta, tarik, usdc_tarik) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run(POOL, 100, 0, "0xtx", Date.now(), -13863, 13863, L.toString(), L.toString(), 5000, 10_000, 0, "0xlaunchpad", 5000, 0, 0);
// Penarikan: delta negatif WAJIB bisa masuk tabel dengan usdc_tarik > 0 (kalau tidak, rug tidak terlihat di DB)
db.prepare("INSERT INTO arc_pool_liq (pool_id, blok, log_index, tx, pada, tick_bawah, tick_atas, delta_liq, liq_kumulatif, usdc_nyata, kedalaman_usd, satu_sisi, pengirim, usdc_delta, tarik, usdc_tarik) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run(POOL, 620, 1, "0xtx3", Date.now(), -13863, 13863, (-L).toString(), "0", 0, 0, 1, "0xlaunchpad", -5000, 1, 5000);
db.prepare("INSERT INTO arc_swap (pool_id, blok, log_index, tx, pada, arah, usd, jumlah_token, harga, sqrt, liq, fee_ppm, pengirim) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run(POOL, 105, 2, "0xtx2", Date.now(), 1, 250, "1000", 0.0001, P2_96.toString(), L.toString(), 3000, "0xrouter");
db.prepare("INSERT INTO arc_as_kandidat (pool_id, blok_liq, pada, jeda_ms, usdc_nyata, kedalaman_usd, fee_ppm, hook, quote_aset, satu_sisi, ada_swap, lolos, alasan) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run(POOL, 100, Date.now(), 21_000, 5000, 10_000, 3000, "0x0", "erc20", 0, 0, 1, "dua sisi");
const cek = db.prepare("SELECT (SELECT COUNT(*) FROM arc_swap) s, (SELECT COUNT(*) FROM arc_pool_liq) l, (SELECT COUNT(*) FROM arc_as_kandidat) k, (SELECT hooks FROM arc_pool WHERE id = ?) h").get(POOL) as { s: number; l: number; k: number; h: string | null };
harap(cek.s === 1 && cek.l === 2 && cek.k === 1, "arc_swap / arc_pool_liq / arc_as_kandidat menerima baris", JSON.stringify(cek));
harap(cek.h !== null, "kolom baru arc_pool.hooks ada dan terisi");
// 065: sidik jari peluncur + ringkasan
db.prepare("UPDATE arc_pool SET pm_liq = ?, kode_hash = ?, kode_pada = ? WHERE id = ?").run("0xlaunchpad", "0xkode", Date.now(), POOL);
const t65 = db.prepare("SELECT SUM(usdc_tarik) t, SUM(tarik) n, (SELECT pm_liq FROM arc_pool WHERE id = ?) pm, (SELECT kode_hash FROM arc_pool WHERE id = ?) kh FROM arc_pool_liq").get(POOL, POOL) as { t: number; n: number; pm: string | null; kh: string | null };
harap(t65.t === 5000 && t65.n === 1, "penarikan tersimpan: 1 event, $5.000 USDC keluar", JSON.stringify(t65));
harap(t65.pm === "0xlaunchpad" && t65.kh === "0xkode", "arc_pool.pm_liq & kode_hash (kunci peluncur) tersimpan");
db.prepare("INSERT INTO arc_peluncur (kunci, pm, kode_hash, n_pool_24, n_pool_72, n_matang_24, n_matang_72, n_rug_24, n_rug_72, med_detik_rug, med_usdc_setor, n_bertahan, pada) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run("0xlaunchpad|0xkode", "0xlaunchpad", "0xkode", 3, 4, 2, 3, 2, 3, 259, 7000.53, 0, Date.now());
harap((db.prepare("SELECT COUNT(*) n FROM arc_peluncur").get() as { n: number }).n === 1, "arc_peluncur menerima baris");

// ISI ULANG baris lama: pernyataan UPDATE yang SAMA dari 065 dijalankan atas baris bergaya 064 (usdc_nyata
// kumulatif, tanpa usdc_delta/tarik). Ini yang membuat riwayat yang sudah terkumpul di server tetap terpakai.
const LAMA = "0x" + "ef".repeat(32);
db.prepare("INSERT INTO arc_pool (id, jenis, token, usdc_sisi, usdc_dec, token_dec, pada_lahir, pada_catat, sqrt0) VALUES (?, 'v4', ?, 1, 6, 18, ?, ?, ?)")
  .run(LAMA, "0x" + "12".repeat(20), Date.now(), Date.now(), P2_96.toString());
const insLama = db.prepare("INSERT INTO arc_pool_liq (pool_id, blok, log_index, pada, tick_bawah, tick_atas, delta_liq, liq_kumulatif, usdc_nyata, kedalaman_usd, satu_sisi, pengirim) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
insLama.run(LAMA, 10, 0, Date.now(), -13863, 13863, L.toString(), L.toString(), 7000.53, 14_000, 0, "0x6049c9a0");
insLama.run(LAMA, 90, 1, Date.now(), -13863, 13863, (-L).toString(), "0", 0, 0, 1, "0x6049c9a0");
const sql065 = fs.readFileSync(path.join(dir, "065_arc_peluncur.sql"), "utf8");
for (const s of sql065.split(/;\s*(?:\r?\n|$)/).map((x) => x.trim()).filter((x) => /^UPDATE/im.test(x))) db.prepare(s).run();
const bf = db.prepare("SELECT blok, usdc_delta ud, tarik t, usdc_tarik ut FROM arc_pool_liq WHERE pool_id = ? ORDER BY blok").all(LAMA) as Array<{ blok: number; ud: number; t: number; ut: number }>;
harap(bf.length === 2 && dekat(bf[0]!.ud, 7000.53) && bf[0]!.t === 0, "isi ulang: setoran lama → usdc_delta +$7000,53, bukan penarikan", JSON.stringify(bf[0]));
harap(bf[1]!.t === 1 && dekat(bf[1]!.ud, -7000.53) && dekat(bf[1]!.ut, 7000.53), "isi ulang: burn lama → tarik = 1, USDC keluar $7000,53", JSON.stringify(bf[1]));
harap((db.prepare("SELECT pm_liq FROM arc_pool WHERE id = ?").get(LAMA) as { pm_liq: string | null }).pm_liq === "0x6049c9a0", "isi ulang: pm_liq lama diambil dari pengirim ModifyLiquidity pertama");
// kunci utama menolak duplikat (kolektor dijalankan ulang pada rentang blok yang sama = tidak menggandakan data)
let duplikatDitolak = false;
try {
  db.prepare("INSERT INTO arc_swap (pool_id, blok, log_index, pada, sqrt, liq) VALUES (?, 105, 2, 1, '1', '1')").run(POOL);
} catch { duplikatDitolak = true; }
harap(duplikatDitolak, "swap yang sama tidak bisa masuk dua kali (kunci pool+blok+logIndex)");
db.close();


// ---------------------------------------------------------------------------------------------------------
// 8. ANGGARAN TICK (18 Sep 2026): tick HARUS selesai walau RPC menggantung selamanya.
//
// Bug produksi yang diperbaiki: satu tick arc-swap tidak pernah selesai (penanda beban basi 48 menit) karena
// (a) getLogs membelah dua rentang "max results" tanpa batas jumlah panggilan, dan (b) tidak ada satu pun batas
// waktu yang mengakhiri penungguan. `jalan` + j.running lalu memblokir semua tick berikutnya tanpa log.
// Uji di bawah memakai getLogs TIRUAN (tanpa jaringan) dan anggaran mini supaya cepat & deterministik.
// ---------------------------------------------------------------------------------------------------------
console.log("\n— anggaran & batas waktu tick —");
const ujiAnggaran = async (): Promise<void> => {
  // (a) RPC yang tidak pernah menjawab: tick berhenti pada batas waktu, bukan menggantung.
  const menggantung: PanggilLogs = () => new Promise<LogRpc[]>(() => { /* tidak pernah selesai */ });
  const t0 = Date.now();
  const a1 = anggaranBaru(300, 3, 6);
  const h1 = await ambilLogsTerbatas(menggantung, "0xswap", 1000, 1200, a1);
  const lama = Date.now() - t0;
  harap(lama < 3000, `RPC menggantung → tetap kembali dalam ${lama} ms (< 3 dtk)`);
  harap(h1.penuh === false && h1.logs.length === 0, "RPC menggantung → hasil ditandai TIDAK penuh");
  harap(/batas waktu|waktu tick habis/.test(h1.alasan ?? ""), "alasan berhenti tercatat", String(h1.alasan));
  harap(h1.sampai === 999, "kursor TIDAK maju saat tidak ada blok yang terbaca", String(h1.sampai));

  // (b) "max results" terus-menerus: pembelahan dua dibatasi anggaran chunk, tidak meledak jadi ribuan panggilan.
  let nPanggil = 0;
  const selaluPenuh: PanggilLogs = async () => { nPanggil++; throw new Error("query returned more than 2000 max results"); };
  const a2 = anggaranBaru(10_000, 3, 6);
  const h2 = await ambilLogsTerbatas(selaluPenuh, "0xswap", 1, 20_000, a2);
  harap(nPanggil <= 3, `pembelahan "max results" berhenti pada anggaran (${nPanggil} panggilan ≤ 3)`);
  harap(h2.penuh === false && /anggaran getLogs habis/.test(h2.alasan ?? ""), "alasan = anggaran getLogs habis", String(h2.alasan));

  // (c) jalur normal: semua blok terbaca, kursor maju sampai blok terakhir.
  const baik: PanggilLogs = async (_t, d) => [logSwap(POOL, -1n, 1n, P2_96, 1n, 0, 3000, "0x" + "ab".repeat(20))].map((l) => ({ ...l, blockNumber: String(d) }));
  const a3 = anggaranBaru(10_000, 3, 6);
  const h3 = await ambilLogsTerbatas(baik, "0xswap", 1, 7000, a3);
  harap(h3.penuh && h3.sampai === 7000 && h3.logs.length === 2, "jalur normal: 2 potongan terbaca, kursor maju ke blok akhir", JSON.stringify({ p: h3.penuh, s: h3.sampai, n: h3.logs.length }));
  harap(a3.chunk === 1, "anggaran chunk berkurang sesuai jumlah panggilan", String(a3.chunk));

  // (d) anggaran tx & batas waktu umum
  const a4 = anggaranBaru(10_000, 3, 0);
  harap(anggaranHabis(a4, "tx") === "anggaran tx habis" && anggaranHabis(a4, "chunk") === null, "anggaran tx terpisah dari anggaran getLogs");
  let kenaBatas = false;
  try { await denganBatasWaktu(new Promise<void>(() => {}), 50, "uji"); } catch (e) { kenaBatas = e instanceof BatasKerja; }
  harap(kenaBatas, "denganBatasWaktu melempar BatasKerja, bukan menggantung");
};
await ujiAnggaran();

console.log(gagal === 0 ? "\n✅ semua uji arc-swap/AS lulus" : `\n❌ ${gagal} uji GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
