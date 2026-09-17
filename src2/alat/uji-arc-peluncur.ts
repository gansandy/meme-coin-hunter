// Uji GERBANG PELUNCUR ARC (17 Sep 2026, atribusi diperbaiki di docs/riset/atribusi-peluncur-arc.md):
//   npx tsx src2/alat/uji-arc-peluncur.ts
//
// TANPA jaringan, TANPA DB produksi, TANPA Telegram. Semua angka sintetis; yang diuji adalah fungsi murni:
//   0. INFRASTRUKTUR — position manager / router TIDAK PERNAH boleh jadi kunci peluncur atau dihitamkan
//   1. statusPeluncur  — hitam / abu / putih / belum, termasuk daftar hitam config dan sampel kecil
//   2. barisPeluncur   — baris wajib di kartu, HARUS menampilkan kunci peluncur yang benar (pemilik LP)
//   3. agregat + status ujung-ke-ujung dari riwayat likuiditas mentah (peluncur rug vs peluncur jujur)
//   4. template bytecode sebagai LABEL RISIKO dengan penyebut sendiri (templateMinPool)
//   5. kelas wallet A/B — pembeli skrip peluncur hitam TIDAK boleh jadi A/B (kasus NALA: 0x00d78daf…)
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hitungKelasWalletArc, type OpsiKelasArc } from "../belajar/arcKelasWallet.js";
import {
  agregatPeluncur, barisPeluncur, infraArc, kunciPeluncur, kunciTemplate, statusPeluncur,
  type BarisPeluncur, type OpsiGerbang, type OpsiPeluncur, type PoolPeluncur,
} from "../belajar/arcPeluncur.js";

// Potongan yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" — penyaring yang sama
// dengan adaSqlNyata() di src2/db/database.ts, supaya uji ini tidak pecah oleh migrasi orang lain.
const adaSqlNyata = (s: string): boolean =>
  s.split(/\r?\n/).some((b) => { const t = b.trim(); return t.length > 0 && !t.startsWith("--"); });

let gagal = 0;
const harap = (ok: boolean, pesan: string, info = ""): void => { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}${ok || !info ? "" : " — " + info}`); if (!ok) gagal++; };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
function dbMemori(): Database.Database {
  const db = new Database(":memory:");
  const dir = path.join(__dirname, "..", "db", "migrations");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    for (const s of sql.split(/;\s*(?:\r?\n|$)/).map((x) => x.trim()).filter((x) => x.length > 0 && adaSqlNyata(x))) db.prepare(s).run();
  }
  return db;
}

const KINI = Date.parse("2026-09-17T12:00:00Z");
const MENIT = 60e3;
// INFRASTRUKTUR BERSAMA — PositionManager v4 resmi Arc. Sampai 17 Sep 18:04 alamat ini dipakai sebagai
// "kunci peluncur" dan ada di daftar hitam config; itu menolak 97,3 % pool chain.
const POSM = "0x6049c9a0e26405c0985f9e3685c87d0ae917f82b";
const ROUTER = "0xb021be536808f551b31789422fd28a6c9c6e97da";
// Pemilik LP (tx.from) — identitas peluncur yang sebenarnya.
const LP_RUG = "0x1111111111111111111111111111111111111111";
const LP_JUJUR = "0x2222222222222222222222222222222222222222";
const LP_KECIL = "0x3333333333333333333333333333333333333333";
const KODE = "0xkode";
const KODE_BUSUK = "0xkodebusuk";

const O: OpsiGerbang = { hitam: [], hitamMinPool: 10, hitamRugPct: 50, abuRugPct: 20, templateMinPool: 30 };
const O_HITAM: OpsiGerbang = { ...O, hitam: [LP_RUG, `*|${KODE_BUSUK}`] };

const baris = (induk: string, o: Partial<BarisPeluncur> = {}): BarisPeluncur => ({
  kunci: `${induk}|${o.kodeHash ?? KODE}`, jenis: o.jenis ?? "peluncur", induk, kodeHash: o.kodeHash ?? KODE,
  nPool24: o.nPool24 ?? 0, nPool72: o.nPool72 ?? 0, nMatang24: o.nMatang24 ?? 0, nMatang72: o.nMatang72 ?? 0,
  nRug24: o.nRug24 ?? 0, nRug72: o.nRug72 ?? 0, medDetikRug: o.medDetikRug ?? null,
  medUsdcSetor: o.medUsdcSetor ?? null, nBertahan: o.nBertahan ?? 0,
});
const barisTemplate = (kodeHash: string, o: Partial<BarisPeluncur> = {}): BarisPeluncur =>
  ({ ...baris("*", { ...o, kodeHash }), kunci: `*|${kodeHash}`, jenis: "template" });

// ===========================================================================================================
console.log("\n== 0. infrastruktur bersama tidak pernah jadi identitas ==");
// ===========================================================================================================
harap(infraArc(POSM), "PositionManager v4 dikenali sebagai infrastruktur");
harap(infraArc(POSM.toUpperCase()), "pengenalan infrastruktur tidak peduli besar/kecil huruf");
harap(infraArc(ROUTER), "router peluncuran 0xb021be53… dikenali sebagai infrastruktur");
harap(!infraArc(LP_RUG), "pemilik LP biasa bukan infrastruktur");
harap(kunciPeluncur(POSM, KODE) === null, "position manager TIDAK menghasilkan kunci peluncur");
harap(kunciPeluncur(LP_RUG, KODE) === `${LP_RUG}|${KODE}`, "pemilik LP menghasilkan kunci peluncur");
harap(kunciTemplate(KODE) === `*|${KODE}`, "kunci template dari hash bytecode");
harap(kunciTemplate("?") === null && kunciTemplate(null) === null, "bytecode tidak diketahui = tanpa kunci template");
// REGRESI UTAMA: walau seseorang menaruh lagi PositionManager di daftar hitam config, ia TIDAK boleh menolak.
harap(
  statusPeluncur(POSM, KODE, null, null, { ...O, hitam: [POSM] }).status !== "hitam",
  "PositionManager di daftar hitam config DIABAIKAN (kalau tidak, 97,3 % pool Arc ditolak)",
);
harap(
  statusPeluncur(POSM, KODE, baris(POSM, { nPool72: 6000, nMatang72: 6000, nRug72: 6000 }), null, O).status !== "hitam",
  "bahkan agregat rug 100 % atas kunci infrastruktur tidak boleh menghitamkan pool",
);

// ===========================================================================================================
console.log("\n== 1. statusPeluncur ==");
// ===========================================================================================================
harap(
  statusPeluncur(LP_RUG, KODE, baris(LP_RUG, { nPool72: 40, nMatang72: 30, nRug72: 21, medDetikRug: 70 }), null, O).status === "hitam",
  "rug 70 % atas 30 pool matang = HITAM",
);
harap(
  statusPeluncur(LP_RUG, KODE, baris(LP_RUG, { nPool72: 14, nMatang72: 12, nRug72: 6 }), null, O).status === "hitam",
  "rug tepat 50 % atas 12 pool matang = HITAM (ambang inklusif)",
);
harap(
  statusPeluncur(LP_RUG, KODE, baris(LP_RUG, { nPool72: 20, nMatang72: 20, nRug72: 6 }), null, O).status === "abu",
  "rug 30 % = abu",
);
harap(
  statusPeluncur(LP_KECIL, KODE, baris(LP_KECIL, { nPool72: 4, nMatang72: 3, nRug72: 1 }), null, O).status === "abu",
  "sampel kecil (3 pool) dengan 1 rug = abu, BUKAN hitam (n < 10)",
);
harap(
  statusPeluncur(LP_JUJUR, KODE, baris(LP_JUJUR, { nPool72: 25, nMatang72: 22, nRug72: 2 }), null, O).status === "putih",
  "rug 9 % atas 22 pool matang = putih",
);
harap(statusPeluncur(LP_JUJUR, KODE, null, null, O).status === "belum", "tanpa baris agregat = belum");
harap(
  statusPeluncur(LP_KECIL, KODE, baris(LP_KECIL, { nPool72: 5, nMatang72: 4, nRug72: 0 }), null, O).status === "belum",
  "4 pool matang tanpa rug belum boleh disebut putih",
);
harap(
  statusPeluncur(LP_KECIL, KODE, baris(LP_KECIL, { nPool72: 5, nMatang72: 0, nRug72: 0 }), null, O).status === "belum",
  "pool ada tapi belum matang = belum (penyebut rug kosong)",
);
// daftar hitam config: menang atas apa pun, termasuk data yang terlihat bersih atau tidak ada sama sekali
harap(statusPeluncur(LP_RUG, KODE, null, null, O_HITAM).status === "hitam", "pemilik LP di daftar hitam = HITAM walau tanpa data");
harap(
  statusPeluncur(LP_RUG, KODE, baris(LP_RUG, { nPool72: 30, nMatang72: 30, nRug72: 0 }), null, O_HITAM).status === "hitam",
  "pemilik LP di daftar hitam tetap HITAM walau rug-rate 0 %",
);
harap(statusPeluncur(LP_RUG.toUpperCase(), KODE, null, null, O_HITAM).status === "hitam", "daftar hitam tidak peduli besar/kecil huruf");
harap(
  statusPeluncur(LP_JUJUR, KODE_BUSUK, null, null, O_HITAM).status === "hitam",
  "daftar hitam bentuk '*|kodeHash' menolak template siapa pun pemiliknya",
);
harap(statusPeluncur(LP_JUJUR, KODE, null, null, O_HITAM).status === "belum", "pemilik & template bersih tidak tersentuh daftar hitam");
harap(
  statusPeluncur(LP_RUG, KODE, null, null, { ...O, hitam: [`${LP_RUG}|${KODE}`] }).status === "hitam",
  "daftar hitam bentuk kunci penuh 'induk|kodeHash'",
);
harap(statusPeluncur(null, null, null, null, O).status === "belum", "pool tanpa atribusi = belum, BUKAN hitam");

// ===========================================================================================================
console.log("\n== 2. barisPeluncur (baris wajib di kartu) ==");
// ===========================================================================================================
const bAbu = barisPeluncur(statusPeluncur(LP_RUG, KODE, baris(LP_RUG, { nPool72: 20, nMatang72: 20, nRug72: 6, medDetikRug: 90 }), null, O));
harap(/⚠ abu/.test(bAbu) && /20 pool 72 j/.test(bAbu) && /rug 30 %/.test(bAbu), "baris abu memuat n pool & rug %", bAbu);
const bPutih = barisPeluncur(statusPeluncur(LP_JUJUR, KODE, baris(LP_JUJUR, { nPool72: 25, nMatang72: 22, nRug72: 2 }), null, O));
harap(/✅ putih/.test(bPutih), "baris putih", bPutih);
const bBelum = barisPeluncur(statusPeluncur(LP_JUJUR, KODE, null, null, O));
harap(bBelum.includes("❔ belum diketahui"), "baris belum diketahui", bBelum);
const bHitam = barisPeluncur(statusPeluncur(LP_RUG, KODE, null, null, O_HITAM));
harap(bHitam.includes("⛔ HITAM"), "baris hitam", bHitam);
// PERINTAH PEMILIK: kartu Arc WAJIB menampilkan kunci peluncur yang benar (pemilik LP), bukan position manager.
for (const [nama, teks] of [["abu", bAbu], ["putih", bPutih], ["hitam", bHitam], ["belum", bBelum]] as const) {
  harap(teks.includes(LP_RUG.slice(0, 8)) || teks.includes(LP_JUJUR.slice(0, 8)), `baris ${nama} memuat pemilik LP`, teks);
  harap(!teks.includes(POSM.slice(0, 8)), `baris ${nama} TIDAK memuat position manager`, teks);
}

// ===========================================================================================================
console.log("\n== 3. riwayat likuiditas mentah → agregat → status ==");
// ===========================================================================================================
const oAgg: OpsiPeluncur = { kini: KINI, rugJendelaMenit: 60, rugTarikPct: 80, bertahanJam: 6, bertahanVolUsd: 1000 };
/** Pool gaya launchpad NALA: setor $7.000, lalu tarik semuanya `detik` detik kemudian. */
const poolRug = (id: string, induk: string | null, lahirMenitLalu: number, detik: number, kodeHash = KODE): PoolPeluncur => ({
  id, induk, kodeHash, volUsd: 500,
  liq: [
    { pada: KINI - lahirMenitLalu * MENIT, usdcDelta: 7000, usdcTarik: 0 },
    { pada: KINI - lahirMenitLalu * MENIT + detik * 1000, usdcDelta: -7000, usdcTarik: 7000 },
  ],
});
const poolBertahan = (id: string, induk: string | null, lahirMenitLalu: number, kodeHash = KODE): PoolPeluncur => ({
  id, induk, kodeHash, volUsd: 50_000,
  liq: [{ pada: KINI - lahirMenitLalu * MENIT, usdcDelta: 7000, usdcTarik: 0 }],
});
const pools: PoolPeluncur[] = [];
for (let i = 0; i < 12; i++) pools.push(poolRug(`rug${i}`, LP_RUG, 120 + i, 70));
for (let i = 0; i < 12; i++) pools.push(poolBertahan(`jujur${i}`, LP_JUJUR, 600 + i));
// pool yang BELUM matang (umur 10 menit) tidak boleh masuk penyebut
pools.push(poolBertahan("muda", LP_JUJUR, 10));

const agg = agregatPeluncur(pools, oAgg);
const gRug = agg.find((b) => b.jenis === "peluncur" && b.induk === LP_RUG)!;
const gJujur = agg.find((b) => b.jenis === "peluncur" && b.induk === LP_JUJUR)!;
harap(gRug.nMatang72 === 12 && gRug.nRug72 === 12, "peluncur rug: 12/12 pool matang rug", JSON.stringify(gRug));
harap(gRug.medDetikRug === 70, "median detik ke rug = 70 dtk", String(gRug.medDetikRug));
harap(statusPeluncur(LP_RUG, KODE, gRug, null, O).status === "hitam", "agregat peluncur rug → HITAM");
harap(
  gJujur.nPool72 === 13 && gJujur.nMatang72 === 12 && gJujur.nRug72 === 0,
  "peluncur jujur: 13 pool, hanya 12 masuk penyebut (pool umur 10 mnt belum matang), 0 rug",
  JSON.stringify(gJujur),
);
harap(statusPeluncur(LP_JUJUR, KODE, gJujur, null, O).status === "putih", "agregat peluncur jujur → putih");

// Satu pool menyumbang ke DUA baris: kunci peluncur dan kunci template.
const gTemplate = agg.find((b) => b.jenis === "template" && b.kodeHash === KODE)!;
harap(gTemplate !== undefined && gTemplate.nPool72 === 25, "baris template menggabungkan pool SEMUA pemilik LP", String(gTemplate?.nPool72));
harap(gTemplate.nRug72 === 12 && gTemplate.nMatang72 === 24, "template: 12 rug dari 24 pool matang (50 %)", JSON.stringify(gTemplate));
// Pool tanpa atribusi tetap masuk statistik template, tetapi tidak membuat kunci peluncur palsu.
const aggTanpaInduk = agregatPeluncur([poolRug("x1", null, 200, 60), poolRug("x2", null, 201, 60)], oAgg);
harap(aggTanpaInduk.length > 0 && aggTanpaInduk.every((b) => b.jenis === "template"), "pool tanpa atribusi hanya menghasilkan baris template");
// Pool yang induknya position manager juga TIDAK boleh membuat kunci peluncur.
const aggInfra = agregatPeluncur([poolRug("y1", POSM, 200, 60)], oAgg);
harap(aggInfra.length > 0 && aggInfra.every((b) => b.jenis === "template"), "pool ber-induk infrastruktur tidak menghasilkan baris peluncur");

// ===========================================================================================================
console.log("\n== 4. template bytecode = LABEL RISIKO dengan penyebut sendiri ==");
// ===========================================================================================================
// Kasus nyata 24 jam: hampir setiap pemilik LP hanya punya 1–3 pool (60 pool acak → 50 pemilik), jadi lapis
// peluncur hampir selalu "belum". Template-lah yang mengumpulkan penyebut besar — tetapi ia BUKAN identitas
// (Astra §5: bytecode identik bisa datang dari factory publik), jadi ambangnya jauh lebih besar.
const tplBusuk = barisTemplate(KODE_BUSUK, { nPool72: 60, nMatang72: 56, nRug72: 52 });
const tplBersih = barisTemplate(KODE, { nPool72: 60, nMatang72: 56, nRug72: 1 });
const lpBaru = baris(LP_KECIL, { nPool72: 1, nMatang72: 1, nRug72: 0 });
harap(
  statusPeluncur(LP_KECIL, KODE_BUSUK, lpBaru, tplBusuk, O).status === "hitam",
  "pemilik LP baru + template rug 93 % atas 56 pool = HITAM (kasus sel audit 0xb37bb4c9…)",
);
harap(
  statusPeluncur(LP_KECIL, KODE, lpBaru, tplBersih, O).status === "putih",
  "pemilik LP baru + template rug 2 % atas 56 pool = putih (kasus template dominan 24 j 0x3684b7d8…)",
);
harap(
  statusPeluncur(LP_KECIL, KODE_BUSUK, lpBaru, barisTemplate(KODE_BUSUK, { nPool72: 20, nMatang72: 20, nRug72: 19 }), O).status !== "hitam",
  "template rug 95 % tetapi baru 20 pool matang (< templateMinPool 30) belum boleh memvonis hitam",
);
harap(
  statusPeluncur(LP_JUJUR, KODE_BUSUK, baris(LP_JUJUR, { nPool72: 30, nMatang72: 25, nRug72: 0, kodeHash: KODE_BUSUK }), tplBusuk, O).status === "hitam",
  "template rug 93 % tetap menolak walau pemilik LP-nya sendiri belum pernah rug (template hanya memperburuk)",
);
harap(
  statusPeluncur(LP_RUG, KODE, baris(LP_RUG, { nPool72: 30, nMatang72: 30, nRug72: 25 }), tplBersih, O).status === "hitam",
  "template bersih TIDAK memutihkan pemilik LP yang rug-nya sendiri 83 %",
);
harap(
  statusPeluncur(null, KODE_BUSUK, null, tplBusuk, O).status === "hitam",
  "pool tanpa atribusi pemilik pun tetap ditolak lewat template busuk",
);
harap(
  statusPeluncur(null, KODE, null, tplBersih, O).status === "putih",
  "pool tanpa atribusi dengan template bersih = putih, bukan ditolak",
);

// ===========================================================================================================
console.log("\n== 5. kelas wallet: pembeli skrip peluncur hitam BUKAN A/B ==");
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
