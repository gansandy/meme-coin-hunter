// Uji GERBANG PELUNCUR ARC (17 Sep 2026, post-mortem docs/riset/postmortem-nala.md):
//   npx tsx src2/alat/uji-arc-peluncur.ts
//
// TANPA jaringan, TANPA DB produksi, TANPA Telegram. Semua angka sintetis; yang diuji adalah fungsi murni:
//   1. statusPeluncur  — hitam / abu / putih / belum, termasuk daftar hitam config dan sampel kecil
//   2. barisPeluncur   — baris wajib di kartu (⛔ / ⚠ / ✅ / ❔)
//   3. agregat + status ujung-ke-ujung dari riwayat likuiditas mentah (peluncur rug vs peluncur jujur)
//   4. kelas wallet A/B — pembeli skrip peluncur hitam TIDAK boleh jadi A/B (kasus NALA: 0x00d78daf…)
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hitungKelasWalletArc, type OpsiKelasArc } from "../belajar/arcKelasWallet.js";
import {
  agregatPeluncur, barisPeluncur, statusPeluncur,
  type BarisPeluncur, type OpsiGerbang, type OpsiPeluncur, type PoolPeluncur,
} from "../belajar/arcPeluncur.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string, info = ""): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}${ok || !info ? "" : " — " + info}`); if (!ok) gagal++; };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
function dbMemori(): Database.Database {
  const db = new Database(":memory:");
  const dir = path.join(__dirname, "..", "db", "migrations");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    for (const s of sql.split(/;\s*(?:\r?\n|$)/).map((x) => x.trim()).filter((x) => x.length > 0)) db.prepare(s).run();
  }
  return db;
}

const KINI = Date.parse("2026-09-17T12:00:00Z");
const MENIT = 60e3;
const PM_AUDIT = "0x6049c9a0e26405c0985f9e3685c87d0ae917f82b"; // launchpad audit-arc-30 (selalu hitam)
const PM_RUG = "0x1111111111111111111111111111111111111111";
const PM_JUJUR = "0x2222222222222222222222222222222222222222";
const PM_KECIL = "0x3333333333333333333333333333333333333333";

const O: OpsiGerbang = { hitam: [PM_AUDIT], hitamMinPool: 10, hitamRugPct: 50, abuRugPct: 20 };

const baris = (pm: string, o: Partial<BarisPeluncur> = {}): BarisPeluncur => ({
  kunci: `${pm}|0xkode`, pm, kodeHash: "0xkode",
  nPool24: o.nPool24 ?? 0, nPool72: o.nPool72 ?? 0, nMatang24: o.nMatang24 ?? 0, nMatang72: o.nMatang72 ?? 0,
  nRug24: o.nRug24 ?? 0, nRug72: o.nRug72 ?? 0, medDetikRug: o.medDetikRug ?? null,
  medUsdcSetor: o.medUsdcSetor ?? null, nBertahan: o.nBertahan ?? 0,
});

// ===========================================================================================================
console.log("\n== 1. statusPeluncur ==");
// ===========================================================================================================
harap(
  statusPeluncur(PM_RUG, baris(PM_RUG, { nPool72: 40, nMatang72: 30, nRug72: 21, medDetikRug: 70 }), O).status === "hitam",
  "rug 70 % atas 30 pool matang = HITAM",
);
harap(
  statusPeluncur(PM_RUG, baris(PM_RUG, { nPool72: 14, nMatang72: 12, nRug72: 6 }), O).status === "hitam",
  "rug tepat 50 % atas 12 pool matang = HITAM (ambang inklusif)",
);
harap(
  statusPeluncur(PM_RUG, baris(PM_RUG, { nPool72: 20, nMatang72: 20, nRug72: 6 }), O).status === "abu",
  "rug 30 % = abu",
);
harap(
  statusPeluncur(PM_KECIL, baris(PM_KECIL, { nPool72: 4, nMatang72: 3, nRug72: 1 }), O).status === "abu",
  "sampel kecil (3 pool) dengan 1 rug = abu, BUKAN hitam (n < 10)",
);
harap(
  statusPeluncur(PM_JUJUR, baris(PM_JUJUR, { nPool72: 25, nMatang72: 22, nRug72: 2 }), O).status === "putih",
  "rug 9 % atas 22 pool matang = putih",
);
harap(statusPeluncur(PM_JUJUR, null, O).status === "belum", "tanpa baris agregat = belum");
harap(
  statusPeluncur(PM_KECIL, baris(PM_KECIL, { nPool72: 5, nMatang72: 4, nRug72: 0 }), O).status === "belum",
  "4 pool matang tanpa rug belum boleh disebut putih",
);
harap(
  statusPeluncur(PM_KECIL, baris(PM_KECIL, { nPool72: 5, nMatang72: 0, nRug72: 0 }), O).status === "belum",
  "pool ada tapi belum matang = belum (penyebut rug kosong)",
);
// daftar hitam config: menang atas apa pun, termasuk data yang terlihat bersih atau tidak ada sama sekali
harap(statusPeluncur(PM_AUDIT, null, O).status === "hitam", "pm di daftar hitam config = HITAM walau tanpa data (kasus NALA)");
harap(
  statusPeluncur(PM_AUDIT, baris(PM_AUDIT, { nPool72: 30, nMatang72: 30, nRug72: 0 }), O).status === "hitam",
  "pm di daftar hitam config tetap HITAM walau rug-rate 0 %",
);
harap(statusPeluncur(PM_AUDIT.toUpperCase(), null, O).status === "hitam", "daftar hitam tidak peduli besar/kecil huruf");
harap(statusPeluncur(null, null, O).status === "belum", "pool tanpa pm_liq = belum");

// ===========================================================================================================
console.log("\n== 2. barisPeluncur (baris wajib di kartu) ==");
// ===========================================================================================================
const bAbu = barisPeluncur(statusPeluncur(PM_RUG, baris(PM_RUG, { nPool72: 20, nMatang72: 20, nRug72: 6, medDetikRug: 90 }), O));
harap(bAbu.startsWith("Peluncur: ⚠ abu") && /20 pool 72 j/.test(bAbu) && /rug 30 %/.test(bAbu), "baris abu memuat n pool & rug %", bAbu);
const bPutih = barisPeluncur(statusPeluncur(PM_JUJUR, baris(PM_JUJUR, { nPool72: 25, nMatang72: 22, nRug72: 2 }), O));
harap(bPutih.startsWith("Peluncur: ✅ putih"), "baris putih", bPutih);
harap(barisPeluncur(statusPeluncur(PM_JUJUR, null, O)) === "Peluncur: ❔ belum diketahui", "baris belum diketahui");
harap(barisPeluncur(statusPeluncur(PM_AUDIT, null, O)).startsWith("Peluncur: ⛔ HITAM"), "baris hitam (hanya untuk log/penyebut)");

// ===========================================================================================================
console.log("\n== 3. riwayat likuiditas mentah → agregat → status ==");
// ===========================================================================================================
const oAgg: OpsiPeluncur = { kini: KINI, rugJendelaMenit: 60, rugTarikPct: 80, bertahanJam: 6, bertahanVolUsd: 1000 };
/** Pool gaya launchpad NALA: setor $7.000, lalu tarik semuanya `detik` detik kemudian. */
const poolRug = (id: string, pm: string, lahirMenitLalu: number, detik: number): PoolPeluncur => ({
  id, pm, kodeHash: "0xkode", volUsd: 500,
  liq: [
    { pada: KINI - lahirMenitLalu * MENIT, usdcDelta: 7000, usdcTarik: 0 },
    { pada: KINI - lahirMenitLalu * MENIT + detik * 1000, usdcDelta: -7000, usdcTarik: 7000 },
  ],
});
const poolBertahan = (id: string, pm: string, lahirMenitLalu: number): PoolPeluncur => ({
  id, pm, kodeHash: "0xkode", volUsd: 50_000,
  liq: [{ pada: KINI - lahirMenitLalu * MENIT, usdcDelta: 7000, usdcTarik: 0 }],
});
const pools: PoolPeluncur[] = [];
for (let i = 0; i < 12; i++) pools.push(poolRug(`rug${i}`, PM_RUG, 120 + i, 70));
for (let i = 0; i < 12; i++) pools.push(poolBertahan(`jujur${i}`, PM_JUJUR, 600 + i));
// pool yang BELUM matang (umur 10 menit) tidak boleh masuk penyebut
pools.push(poolBertahan("muda", PM_JUJUR, 10));

const agg = agregatPeluncur(pools, oAgg);
const gRug = agg.find((b) => b.pm === PM_RUG)!;
const gJujur = agg.find((b) => b.pm === PM_JUJUR)!;
harap(gRug.nMatang72 === 12 && gRug.nRug72 === 12, "peluncur rug: 12/12 pool matang rug", JSON.stringify(gRug));
harap(gRug.medDetikRug === 70, "median detik ke rug = 70 dtk", String(gRug.medDetikRug));
harap(statusPeluncur(PM_RUG, gRug, O).status === "hitam", "agregat peluncur rug → HITAM");
harap(
  gJujur.nPool72 === 13 && gJujur.nMatang72 === 12 && gJujur.nRug72 === 0,
  "peluncur jujur: 13 pool, hanya 12 masuk penyebut (pool umur 10 mnt belum matang), 0 rug",
  JSON.stringify(gJujur),
);
harap(statusPeluncur(PM_JUJUR, gJujur, O).status === "putih", "agregat peluncur jujur → putih");

// ===========================================================================================================
console.log("\n== 4. kelas wallet: pembeli skrip peluncur hitam BUKAN A/B ==");
// ===========================================================================================================
// Kasus NALA: 0x00d78daf… "kelas B — pembeli awal runner". Dia memang membeli lebih dulu, tetapi di SETIAP pool
// launchpad yang sama, karena dia bagian dari skrip peluncurnya.
const db = dbMemori();
const OPSI_KELAS: OpsiKelasArc = {
  hari: 7, botMaksTxJendela: 25, aNetMinUsd: 500, aMinTokenMenang: 2, bMinTokenMenang: 2,
  runnerKaliMin: 3, runnerKaliMaks: 500, runnerMinVolUsd: 2000, runnerMenitAwal: 10, jendelaMaksBlok: 2000,
  walletHitamPct: 50,
};
const w = (n: number) => "0x" + n.toString(16).padStart(40, "0");
const tok = (nama: string) => "0x" + Buffer.from(nama.padEnd(20, "_")).toString("hex").slice(0, 40);
const insPool = db.prepare("INSERT INTO arc_pool (id, jenis, token, usdc_sisi, usdc_dec, token_dec, simbol, nama, supply, blok_lahir, pada_lahir, pada_catat, fee_ppm) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)");
const insEmber = db.prepare("INSERT INTO arc_pool_5m (pool_id, ember, n_swap, n_beli, n_jual, vol_usd, harga_buka, harga_tutup, harga_maks, harga_min) VALUES (?,?,?,?,?,?,?,?,?,?)");
const insTrader = db.prepare("INSERT INTO arc_trader (wallet, pada, blok_awal, blok_akhir, beli_usd, jual_usd, net_usd, token_n, tx_n, detail_json) VALUES (?,?,?,?,?,?,?,?,?,?)");

// dua token runner: satu dari peluncur HITAM, satu dari peluncur bersih
const TOK_HITAM = tok("nala"), TOK_BERSIH = tok("bersih");
for (const [id, t] of [["pool_hitam", TOK_HITAM], ["pool_bersih", TOK_BERSIH]] as const) {
  insPool.run(id, "v4", t, 0, 18, 18, id.toUpperCase(), id, 1e9, 1000, KINI - 60 * MENIT, KINI, 3000);
  insEmber.run(id, KINI - 60 * MENIT, 40, 30, 10, 3000, 0.001, 0.002, 0.002, 0.001);
  insEmber.run(id, KINI - 30 * MENIT, 40, 20, 20, 3000, 0.002, 0.010, 0.010, 0.002);
}
const d = (o: Record<string, { b: number; j: number }>) => JSON.stringify({ token: o, bot: false });
const W_SKRIP = w(0xdd);   // 100 % beli di token peluncur hitam → pembeli skrip
const W_CAMPUR = w(0xde);  // 30 % di token hitam → masih trader
const W_BERSIH = w(0xdf);  // 0 % di token hitam
insTrader.run(W_SKRIP, KINI - 20 * MENIT, 1100, 2000, 50, 0, -50, 1, 2, d({ [TOK_HITAM]: { b: 50, j: 0 } }));
insTrader.run(W_CAMPUR, KINI - 20 * MENIT, 1100, 2000, 100, 0, -100, 2, 3, d({ [TOK_HITAM]: { b: 30, j: 0 }, [TOK_BERSIH]: { b: 70, j: 0 } }));
insTrader.run(W_BERSIH, KINI - 20 * MENIT, 1100, 2000, 50, 0, -50, 1, 2, d({ [TOK_BERSIH]: { b: 50, j: 0 } }));

const tanpaGerbang = hitungKelasWalletArc(db, KINI, OPSI_KELAS, new Map());
harap(tanpaGerbang.get(W_SKRIP)?.kelas === "B", "sebelum gerbang: pembeli skrip terlihat 'B pembeli awal runner' (bug NALA)", JSON.stringify(tanpaGerbang.get(W_SKRIP)));

const denganGerbang = hitungKelasWalletArc(db, KINI, OPSI_KELAS, new Map(), new Set([TOK_HITAM]));
harap(!denganGerbang.has(W_SKRIP), "sesudah gerbang: pembeli skrip peluncur hitam TANPA KELAS");
harap(denganGerbang.get(W_CAMPUR)?.kelas === "B", "wallet dengan 30 % beli di pool hitam tetap B (di bawah ambang 50 %)", JSON.stringify(denganGerbang.get(W_CAMPUR)));
harap(denganGerbang.get(W_BERSIH)?.kelas === "B", "wallet tanpa pool hitam tidak terpengaruh");
harap((denganGerbang.get(W_CAMPUR)?.porsiHitam ?? 0) === 0.3, "porsi hitam tercatat di rekam wallet", String(denganGerbang.get(W_CAMPUR)?.porsiHitam));
// wallet terpantau (rekam jejaknya di chain lain) tidak boleh dibuang aturan ini
const dgnHandle = hitungKelasWalletArc(db, KINI, OPSI_KELAS, new Map([[W_SKRIP, "fibs"]]), new Set([TOK_HITAM]));
harap(dgnHandle.get(W_SKRIP)?.kelas === "A", "wallet terpantau tetap A walau belinya di pool hitam");

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
