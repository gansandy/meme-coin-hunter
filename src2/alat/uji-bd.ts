// Uji varian BD — alur MEMEBADI apa adanya (18 Sep 2026; pra-registrasi docs/riset/RANCANGAN-BD.md, ambang BD-2).
//   npx tsx src2/alat/uji-bd.ts
// TANPA jaringan, TANPA Telegram, TANPA menyentuh DB produksi: semua aturan diuji pada deret sintetis & DB memori.
// Yang diuji: (1) delapan gerbang fast termasuk ATURAN UNKNOWN (wajib vs warn), (2) dip 50–80 % dari ATH TERAMATI
// as-of dan batal > 80 %, (3) mesin dua tahap valid/batal/kadaluarsa + konfirmasi volume ❔, (4) exit mereka
// TP 2× jual 75 % + moonbag 25 %, CL −50 % dua bacaan, churn exit, likuiditas ditarik, (5) tiruan limit order,
// (6) volume interval hanya EKSAK pada rezim kumulatif (< 24 j), (7) UNKNOWN → status `observasi` di ledger,
// (8) BD-2 terdaftar aktif di aturanVersi & config konsisten.
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import {
  bacaJalurBd, emberBd, evaluasiDuaTahap, gerbangBd, hitungDip, isiTerpenuhi, kandidatAktifBd, paramBd,
  putusanKeluarBd, rugAsOf, semestaBd, simpanKandidatBd, transisiBd, volIntervalDari, volMasihHidup, VERSI_ATURAN_BD,
  type BacaanBd, type BacaanExitBd, type MasukanGerbang, type ParamBd, type SnapBd, type SumberKandidat,
} from "../belajar/bd.js";
import { jalankanMigrasiKe } from "../db/database.js";
import { ATURAN_BEKU, aturanAktif, hashAturan } from "../keputusan/aturanVersi.js";
import { HORIZON_BEKU } from "../belajar/observasiLedger.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };

const KINI = 1_789_000_000_000;
const MENIT = 60e3;
const JAM = 3_600_000;
const P: ParamBd = paramBd();

// ═══════════════════════════ 1. gerbang fast ═══════════════════════════
console.log("\n1. Delapan gerbang fast (ambang MEREKA) + aturan UNKNOWN");
const rugBersih = { skor: 5, keras: false, komponen: [] as Array<{ ciri: string; poin: number }> };
const dasar: MasukanGerbang = {
  mcapUsd: 120_000, liqUsd: 25_000, vol24Usd: 300_000, holder: 800,
  swapPerJam: 1_000, top10Pct: 20, rug: rugBersih,
  mintAuthority: false, freezeAuthority: false, pajakMaksPct: 0,
};
{
  const g = gerbangBd(dasar, P);
  harap(g.vonis === "LOLOS" && g.nGagal === 0 && g.nUnknown === 0, `token bersih → LOLOS 8/8 (skor kepatuhan ${g.skorKepatuhanPct} %)`);
  harap(g.baris.length === 8, `delapan gerbang persis (${g.baris.length})`);
  harap(g.baris.filter((b) => b.wajib).length === 7 && g.baris.find((b) => b.nama === "top10")?.wajib === false, "top10 = WARN (tidak wajib); tujuh sisanya WAJIB");
}
harap(gerbangBd({ ...dasar, liqUsd: 9_000 }, P).vonis === "REJECT", `likuiditas $9k < hard $${P.liqHardUsd / 1000}k → REJECT`);
harap(gerbangBd({ ...dasar, liqUsd: 15_000 }, P).baris.find((b) => b.nama === "likuiditas")?.vonis === "warn", "likuiditas $15k (di bawah soft $20k) → WARN, bukan REJECT");
harap(gerbangBd({ ...dasar, liqUsd: 2_000, mcapUsd: 120_000 }, P).vonis === "REJECT", "liq/MC 1,7 % < 3 % → REJECT");
harap(gerbangBd({ ...dasar, mcapUsd: 30_000 }, P).vonis === "REJECT", "mcap $30k di bawah $40k → REJECT");
harap(gerbangBd({ ...dasar, mcapUsd: 900_000, liqUsd: 200_000 }, P).vonis === "REJECT", "mcap $900k di atas $500k → REJECT");
harap(gerbangBd({ ...dasar, vol24Usd: 2_000_000 }, P).vonis === "REJECT", "vol24/MC 16,7× > 10× → churn_bot REJECT");
harap(gerbangBd({ ...dasar, swapPerJam: 8_000, holder: 800, vol24Usd: 300_000 }, P).vonis === "REJECT", "10 swap/holder/jam > 5 → churn_bot REJECT");
harap(gerbangBd({ ...dasar, mintAuthority: true }, P).vonis === "REJECT", "mint authority masih aktif → renounced REJECT");
harap(gerbangBd({ ...dasar, pajakMaksPct: 5 }, P).vonis === "REJECT", "pajak transfer 5 % → extensions REJECT");
harap(gerbangBd({ ...dasar, rug: { skor: 75, keras: false, komponen: [] } }, P).vonis === "REJECT", `skorRug 75 ≥ ${P.rugSkorMaks} → rugcheck REJECT`);
harap(gerbangBd({ ...dasar, rug: { skor: 10, keras: true, komponen: [{ ciri: "honeypot", poin: 100 }] } }, P).vonis === "REJECT", "vektor rug KERAS → rugcheck REJECT walau skor rendah");
// ATURAN UNKNOWN — inti kejujuran BD
{
  const g = gerbangBd({ ...dasar, rug: null, mintAuthority: null, freezeAuthority: null, pajakMaksPct: null }, P);
  harap(g.vonis === "UNKNOWN" && g.nGagal === 0, "rugcheck/renounced/extensions tidak terukur → UNKNOWN (BUKAN lolos, BUKAN reject)");
  harap(g.nUnknown === 3, `tiga gerbang wajib UNKNOWN (${g.nUnknown})`);
}
harap(gerbangBd({ ...dasar, top10Pct: null }, P).vonis === "LOLOS", "top10 ❔ TIDAK memblokir (gerbang WARN tidak boleh menolak lewat pintu belakang)");
harap(gerbangBd({ ...dasar, top10Pct: 45 }, P).vonis === "LOLOS", "top10 45 % > 30 % → warn saja, tetap LOLOS (ambang mereka: warn)");
{
  // gerbang OR dengan cakupan parsial: satu limb terukur & tidak melanggar → lolos, bukan UNKNOWN
  const g = gerbangBd({ ...dasar, swapPerJam: null }, P);
  harap(g.baris.find((b) => b.nama === "churn_bot")?.vonis === "lolos", "churn_bot: limb swap/holder ❔ tetapi vol24/MC terukur → lolos dengan cakupan parsial");
  const g2 = gerbangBd({ ...dasar, swapPerJam: null, vol24Usd: null, mcapUsd: null, liqUsd: 25_000 }, P);
  harap(g2.baris.find((b) => b.nama === "churn_bot")?.vonis === "unknown", "churn_bot: tidak satu pun limb terukur → UNKNOWN");
}

// ═══════════════════════════ 2. Pola 1 — dip dari ATH TERAMATI as-of ═══════════════════════════
console.log("\n2. Dip 50–80 % dari ATH teramati as-of (> 80 % = BATAL)");
const jalurNaikTurun = (puncak: number, akhir: number): Array<{ ts: number; p: number }> => ([
  { ts: KINI - 60 * MENIT, p: 100 }, { ts: KINI - 50 * MENIT, p: puncak },
  { ts: KINI - 20 * MENIT, p: (puncak + akhir) / 2 }, { ts: KINI, p: akhir },
]);
{
  const d = hitungDip(jalurNaikTurun(1000, 400), KINI, P);   // dip 60 %
  harap(d.lolos && Math.round(d.dipPct ?? 0) === 60, `dip 60 % → lolos (${d.dipPct?.toFixed(0)} %)`);
  harap(d.ath === 1000 && d.lowSejakAth === 400, "ATH & low sejak ATH terbaca dari jalur as-of");
}
harap(hitungDip(jalurNaikTurun(1000, 900), KINI, P).lolos === false, "dip 10 % → belum cukup jatuh, bukan sinyal");
{
  const d = hitungDip(jalurNaikTurun(1000, 150), KINI, P);   // dip 85 %
  harap(d.batal && !d.lolos, `dip 85 % > ${P.dipMaksPct} % → BATAL (momentum habis, aturan mereka)`);
}
{
  // ATH yang terjadi SESUDAH `kini` tidak boleh ikut (tanpa look-ahead)
  const jalur = [{ ts: KINI - 30 * MENIT, p: 100 }, { ts: KINI, p: 60 }, { ts: KINI + 30 * MENIT, p: 5000 }];
  const d = hitungDip(jalur, KINI, P);
  harap(d.ath === 100 && Math.round(d.dipPct ?? 0) === 40, "puncak SESUDAH `kini` diabaikan — tanpa look-ahead");
}
{
  const vol = [100, 400, 300, 80];
  harap(volMasihHidup(vol, 2, P).hidup === true, "vol 1 j 300 = 75 % puncak 400 → hidup");
  harap(volMasihHidup(vol, 3, P).hidup === false, `vol 1 j 80 = 20 % puncak < ${P.vol1jHidupPct} % → mati`);
  harap(volMasihHidup([null, null], 1, P).hidup === null, "vol 1 j tidak terukur → null (❔), bukan 0");
}

// ═══════════════════════════ 3. volume interval: rezim kumulatif saja ═══════════════════════════
console.log("\n3. Volume interval — hanya EKSAK pada rezim kumulatif (< 24 jam)");
{
  const lahir = KINI - 6 * JAM;
  const s: SnapBd[] = [];
  for (let i = 0; i <= 12; i++) s.push({ ts: lahir + i * 30 * MENIT, p: 1, liq: 20_000, mcap: 100_000, hold: 100, vol24: i * 1000, vol1h: null });
  const v = volIntervalDari(s, lahir, JAM);
  harap(v.sumber === "kumulatif", `sumber volume = kumulatif (${v.sumber})`);
  harap(v.nilai[6] === 2000, `selisih vol24h 1 jam = 2000 (dua bin 30 mnt) — dapat ${v.nilai[6]}`);
  const tua: SnapBd[] = s.map((r) => ({ ...r, ts: r.ts + 48 * JAM }));
  const vt = volIntervalDari(tua, lahir, JAM);
  harap(vt.sumber === "unknown" && vt.nilai.every((x) => x === null), "token > 24 j → selisih vol24h BUKAN volume interval → unknown/null");
  const pakaiSnapshot = volIntervalDari(s.map((r) => ({ ...r, vol1h: 777 })), lahir, JAM);
  harap(pakaiSnapshot.sumber === "snapshot" && pakaiSnapshot.nilai[3] === 777, "kolom vol1h_usd (produksi) mengalahkan turunan kumulatif");
}

// ═══════════════════════════ 4. Pola 2 — dua tahap ═══════════════════════════
console.log("\n4. Support dua tahap: sentuh → JANGAN beli → +3 % valid / −3 % batal");
const deretDari = (hargaPerMenit: number[], vol5m: number | null, tsSentuh: number): BacaanBd[] => {
  const out: BacaanBd[] = [];
  for (let i = 0; i < 12; i++) out.push({ ts: tsSentuh - (12 - i) * 5 * MENIT, harga: 100, vol5m: vol5m === null ? null : 1000 });
  hargaPerMenit.forEach((h, i) => out.push({ ts: tsSentuh + (i + 1) * 5 * MENIT, harga: h, vol5m }));
  return out;
};
{
  const d = evaluasiDuaTahap(100, KINI, deretDari([101, 102, 104], 2000, KINI), P);
  harap(d.status === "VALID" && d.konfirmasiVol === true, `pantul +4 % dengan 2 bar volume ≥ median → VALID (${d.status})`);
}
{
  const d = evaluasiDuaTahap(100, KINI, deretDari([99, 96], 2000, KINI), P);
  harap(d.status === "BATAL", `jebol −4 % → BATAL (${d.status})`);
}
{
  const d = evaluasiDuaTahap(100, KINI, deretDari([104, 105], null, KINI), P);
  harap(d.status === "SENTUH" && d.konfirmasiVol === null, "pantul +4 % TETAPI volume 5 mnt ❔ → tetap SENTUH, BUKAN valid (aturan UNKNOWN)");
}
{
  // volume rendah (di bawah median baseline) → konfirmasi gagal, tetap SENTUH
  const d = evaluasiDuaTahap(100, KINI, deretDari([104, 105, 106], 10, KINI), P);
  harap(d.status === "SENTUH" && d.konfirmasiVol === false, "pantul +4 % dengan volume di bawah median baseline → belum valid");
}
{
  const jauh: BacaanBd[] = [...deretDari([100.5], 2000, KINI), { ts: KINI + 7 * JAM, harga: 100.5, vol5m: 2000 }];
  const d = evaluasiDuaTahap(100, KINI, jauh, P);
  harap(d.status === "KADALUARSA", `${P.sentuhKadaluarsaJam} jam tanpa pantulan/jebolan → KADALUARSA (${d.status})`);
}
{
  // −3 % diperiksa LEBIH DULU pada bacaan yang sama (konservatif)
  const d = evaluasiDuaTahap(100, KINI, deretDari([96, 110], 2000, KINI), P);
  harap(d.status === "BATAL", "jebol lebih dulu mengalahkan pantulan sesudahnya (konservatif)");
}
console.log("\n5. Tiruan limit order (\"kejemput\")");
harap(isiTerpenuhi(100, 100.5, P) === true, "harga tersedia 100,5 ≤ pemicu 100 + 1 % → kejemput");
harap(isiTerpenuhi(100, 102, P) === false, "harga tersedia 102 > pemicu + 1 % → TIDAK kejemput (no_fill, dicatat)");

// ═══════════════════════════ 6. exit mereka ═══════════════════════════
console.log("\n6. Exit MEREKA: TP 2× jual 75 % + moonbag 25 %, CL −50 % dua bacaan, churn, likuiditas");
const bacaan = (harga: number[], o: { mcap?: number; vol24?: number; liq?: number } = {}): BacaanExitBd[] =>
  harga.map((h, i) => ({ ts: KINI + i * MENIT, harga: h, mcap: o.mcap ?? 100_000, vol24: o.vol24 ?? 200_000, liq: o.liq ?? 20_000 }));
const masuk = { harga: 100, ts: KINI, tp1Selesai: false, horizonHabis: KINI + P.horizonHari * 86400e3 };
{
  const k = putusanKeluarBd(masuk, bacaan([100, 150, 205]), KINI + 3 * MENIT, P);
  harap(k.aksi === "tp1" && k.porsi === P.tpPorsi, `harga 2× → TP jual ${Math.round(P.tpPorsi * 100)} % (aksi ${k.aksi}, porsi ${k.porsi})`);
  harap(Math.abs(k.level - 200) < 1e-9, `level TP = 2 × harga masuk (${k.level})`);
}
{
  const k = putusanKeluarBd({ ...masuk, tp1Selesai: true }, bacaan([100, 300, 170]), KINI + 3 * MENIT, P);
  harap(k.aksi === "keluar" && k.alasan === "moonbag trailing", `moonbag: 170 ≤ puncak 300 − ${P.moonbagTrailPct} % → keluar (${k.alasan})`);
}
{
  const k = putusanKeluarBd({ ...masuk, tp1Selesai: true }, bacaan([100, 300, 200]), KINI + 3 * MENIT, P);
  harap(k.aksi === null && k.trailLevel > 0, "moonbag masih di atas trailing → tidak dijual, level trailing dilaporkan");
}
{
  const k = putusanKeluarBd(masuk, bacaan([100, 60, 45]), KINI + 3 * MENIT, P);
  harap(k.aksi === null, "satu bacaan di bawah CL −50 % BELUM cukup (butuh 2 bacaan)");
  const k2 = putusanKeluarBd(masuk, bacaan([100, 60, 45, 40]), KINI + 4 * MENIT, P);
  harap(k2.aksi === "keluar" && k2.alasan === "CL −50 %", `dua bacaan ≤ 50 → CL (${k2.alasan})`);
  harap(k2.level <= 45, `CL diisi pada harga TERBURUK (${k2.level}), bukan level bersih 50`);
}
{
  const k = putusanKeluarBd(masuk, bacaan([100, 110], { vol24: 2_500_000, mcap: 100_000 }), KINI + 2 * MENIT, P);
  harap(k.aksi === "keluar" && k.alasan === "churn exit", `vol24/MC 25× > ${P.churnExitVolMcKali}× → churn exit (${k.alasan})`);
}
{
  const d = bacaan([100, 110, 112]);
  d[0]!.liq = 50_000; d[1]!.liq = 50_000; d[2]!.liq = 10_000;
  const k = putusanKeluarBd(masuk, d, KINI + 3 * MENIT, P);
  harap(k.aksi === "keluar" && k.alasan === "likuiditas ditarik", `likuiditas 10k < ${P.liqDitarikPct} % puncak 50k → keluar (${k.alasan})`);
}
{
  const k = putusanKeluarBd({ ...masuk, horizonHabis: KINI + MENIT }, bacaan([100, 105]), KINI + 5 * MENIT, P);
  harap(k.aksi === "keluar" && k.alasan === "horizon habis", `horizon ${P.horizonHari} hari → keluar (${k.alasan})`);
}
{
  // urutan beku: CL diperiksa SEBELUM TP walau kedua syarat bisa terpenuhi pada deret yang sama
  const k = putusanKeluarBd(masuk, bacaan([100, 250, 40, 39]), KINI + 4 * MENIT, P);
  harap(k.alasan === "CL −50 %", "urutan beku: CL diperiksa lebih dulu daripada TP (konservatif)");
}

// ═══════════════════════════ 7. semesta (DB memori) ═══════════════════════════
console.log("\n7. Semesta kandidat: sumber dicatat, umur ≤ 72 j, X-SHILL ≥ 3 akun unik");
{
  const db = new Database(":memory:");
  for (const d of [
    "CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT, symbol TEXT, pair_created_at INTEGER, first_seen_at INTEGER)",
    "CREATE TABLE kol_alert (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, handle TEXT, arah TEXT, chain TEXT, ca TEXT)",
    "CREATE TABLE dex_trending (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, chain TEXT, ca TEXT)",
    "CREATE TABLE x_sebut (id INTEGER PRIMARY KEY AUTOINCREMENT, handle TEXT, waktu INTEGER, ca_json TEXT)",
    "CREATE TABLE badi_pesan (id INTEGER PRIMARY KEY AUTOINCREMENT, pada_pesan INTEGER, ca_json TEXT, backfill INTEGER)",
  ]) db.prepare(d).run();
  const CA_BARU = "So1anaBaru1111111111111111111111111111111";
  const CA_TUA = "So1anaTua22222222222222222222222222222222";
  const CA_X = "So1anaXshill333333333333333333333333333333";
  const CA_BADI = "So1anaBadi4444444444444444444444444444444";
  const ins = db.prepare("INSERT INTO tokens (chain, address, symbol, pair_created_at, first_seen_at) VALUES ('solana', ?, ?, ?, ?)");
  ins.run(CA_BARU, "BARU", KINI - 6 * JAM, KINI - 6 * JAM);
  ins.run(CA_TUA, "TUA", KINI - 200 * JAM, KINI - 200 * JAM);
  ins.run(CA_X, "XS", KINI - 10 * JAM, KINI - 10 * JAM);
  ins.run(CA_BADI, "BD", KINI - 3 * JAM, KINI - 3 * JAM);
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca) VALUES (?, 'h1', 'beli', 'solana', ?)").run(KINI - 2 * JAM, CA_BARU);
  db.prepare("INSERT INTO dex_trending (ts, chain, ca) VALUES (?, 'solana', ?)").run(KINI - 2 * JAM, CA_TUA);
  for (const h of ["a", "b", "c"]) db.prepare("INSERT INTO x_sebut (handle, waktu, ca_json) VALUES (?, ?, ?)").run(h, KINI - JAM, JSON.stringify([CA_X]));
  db.prepare("INSERT INTO badi_pesan (pada_pesan, ca_json, backfill) VALUES (?, ?, 0)").run(KINI - JAM, JSON.stringify([CA_BADI]));
  db.prepare("INSERT INTO badi_pesan (pada_pesan, ca_json, backfill) VALUES (?, ?, 1)").run(KINI - JAM, JSON.stringify([CA_TUA]));

  const out = semestaBd(db, "solana", KINI, P);
  const peta = new Map(out.map((o) => [o.ca, o.sumber.sort().join("+")]));
  harap(peta.get(CA_BARU) === "baru+kol", `CA baru dicatat dua sumber (${peta.get(CA_BARU)})`);
  harap(!peta.has(CA_TUA), "token umur 200 j > 72 j dibuang dari semesta");
  harap(peta.get(CA_X) === "baru+xsebut", `X-SHILL 3 akun unik → sumber xsebut (${peta.get(CA_X)})`);
  harap(peta.get(CA_BADI)?.includes("badi") === true, "pesan MEMEBADI backfill = 0 menjadi sumber `badi`");
  // < 3 akun X unik tidak boleh masuk lewat jalur xsebut
  const db2 = new Database(":memory:");
  for (const d of [
    "CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT, symbol TEXT, pair_created_at INTEGER, first_seen_at INTEGER)",
    "CREATE TABLE x_sebut (id INTEGER PRIMARY KEY AUTOINCREMENT, handle TEXT, waktu INTEGER, ca_json TEXT)",
  ]) db2.prepare(d).run();
  // `first_seen_at` di luar 72 j supaya jalur `baru` tidak ikut menjaring — yang diuji HANYA ambang X-SHILL.
  db2.prepare("INSERT INTO tokens (chain, address, symbol, pair_created_at, first_seen_at) VALUES ('solana', ?, 'X2', ?, ?)").run(CA_X, KINI - 10 * JAM, KINI - 200 * JAM);
  for (const h of ["a", "b"]) db2.prepare("INSERT INTO x_sebut (handle, waktu, ca_json) VALUES (?, ?, ?)").run(h, KINI - JAM, JSON.stringify([CA_X]));
  harap(semestaBd(db2, "solana", KINI, P).length === 0, `hanya 2 akun X unik (< ${P.xSebutMinAkun}) → bukan kandidat`);
  for (const h of ["c"]) db2.prepare("INSERT INTO x_sebut (handle, waktu, ca_json) VALUES (?, ?, ?)").run(h, KINI - JAM, JSON.stringify([CA_X]));
  harap(semestaBd(db2, "solana", KINI, P).map((o) => o.sumber.join()).join() === "xsebut", `akun X unik ke-${P.xSebutMinAkun} → baru menjadi kandidat lewat jalur xsebut`);
}

// ═══════════════════════════ 7b. tulisan DB memakai SKEMA ASLI (migrasi 095) ═══════════════════════════
// Seluruh tulisan BD dibungkus `aman()` sehingga query yang salah akan gagal DIAM-DIAM di produksi —
// karena itu SQL-nya harus benar-benar dijalankan di sini, bukan sekadar dibaca.
console.log("\n7b. bd_kandidat / bd_transisi pada skema asli (migrasi 095)");
{
  const db = new Database(":memory:");
  jalankanMigrasiKe(db);
  const kand = { tokenId: 1, chain: "solana", ca: "So1anaTulis11111111111111111111111111111", symbol: "TL", pca: KINI - 5 * JAM, sumber: ["baru", "kol"] as SumberKandidat[] };
  const id = simpanKandidatBd(db, kand, KINI, P);
  harap(id !== null && id > 0, `kandidat tersimpan ke bd_kandidat (id ${id})`);
  harap(simpanKandidatBd(db, kand, KINI, P) === null, "penyimpanan kedua dalam ember yang sama ditolak (idempoten)");
  const aktif = kandidatAktifBd(db, 10);
  harap(aktif.length === 1 && aktif[0]!.state === "PANTAU" && aktif[0]!.sumber === "baru+kol", `kandidat aktif terbaca dengan sumber tercatat (${aktif[0]?.sumber})`);
  transisiBd(db, aktif[0]!, "SENTUH", "zona tersentuh — jangan beli", KINI + MENIT, { harga: 1 }, "kumulatif", P);
  const t = db.prepare("SELECT dari, ke, alasan FROM bd_transisi").all() as Array<{ dari: string; ke: string; alasan: string }>;
  harap(t.length === 1 && t[0]!.dari === "PANTAU" && t[0]!.ke === "SENTUH", `transisi append-only tercatat (${t[0]?.dari} → ${t[0]?.ke})`);
  const sesudah = kandidatAktifBd(db, 10)[0]!;
  harap(sesudah.state === "SENTUH", "state kandidat ikut berpindah");
  transisiBd(db, sesudah, "SENTUH", "masih menunggu", KINI + 2 * MENIT, null, "kumulatif", P);
  harap((db.prepare("SELECT COUNT(*) n FROM bd_transisi").get() as { n: number }).n === 1, "state yang tidak berubah TIDAK menambah baris transisi");
  transisiBd(db, sesudah, "BATAL", "jebol −3 %", KINI + 3 * MENIT, null, "kumulatif", P);
  harap(kandidatAktifBd(db, 10).length === 0, "state terminal (BATAL) keluar dari antrean aktif");
  harap(bacaJalurBd(db, 1, 0, KINI).length === 0, "bacaJalurBd berjalan pada skema asli (kolom vol1h_usd terdeteksi)");
  harap(rugAsOf(db, 1, KINI) === null, "rugAsOf berjalan pada skema asli (tidak ada baris → null, bukan lempar)");
}

// ═══════════════════════════ 8. pembekuan & config ═══════════════════════════
console.log("\n8. Pembekuan BD-2, horizon ledger, dan config konsisten");
{
  const a = aturanAktif("BD_DIP2TAHAP");
  harap(!!a && a.versi === VERSI_ATURAN_BD, `BD-2 terdaftar AKTIF (${a?.versi})`);
  harap(a?.rancangan !== true, "BD-2 bukan `rancangan` (ia benar-benar dipakai varian paper)");
  harap((a?.kasusDesainDilihat ?? []).includes("XP") && (a?.kasusDesainDilihat ?? []).includes("WIFBIKE"),
    `kasus desain 12+ token kronologi diakui (${a?.kasusDesainDilihat.length} entri)`);
  const bd1 = ATURAN_BEKU.find((x) => x.versi === "BD-1");
  harap(bd1?.nama === "BD_SUMBER" && bd1.aktif === false, "BD-1 (ambang naik-status sumber) dibiarkan apa adanya, tetap rancangan");
  harap(hashAturan(a?.nilai ?? {}) !== "", "hash ambang BD-2 terhitung (drift akan terlihat)");
}
{
  const c = getConfig().bd;
  const a = aturanAktif("BD_DIP2TAHAP")!;
  const cocok: Array<[string, number, number]> = [
    ["dipMinPct", c.dipMinPct, a.nilai.dipMinPct as number],
    ["dipMaksPct", c.dipMaksPct, a.nilai.dipMaksPct as number],
    ["pantulPct", c.pantulPct, a.nilai.pantulPct as number],
    ["jebolPct", c.jebolPct, a.nilai.jebolPct as number],
    ["liqHardUsd", c.liqHardUsd, a.nilai.liqHardUsd as number],
    ["mcapMinUsd", c.mcapMinUsd, a.nilai.mcapMinUsd as number],
    ["mcapMaksUsd", c.mcapMaksUsd, a.nilai.mcapMaksUsd as number],
    ["tpKali", c.exit.tpKali, a.nilai.tpKali as number],
    ["tpPorsi", c.exit.tpPorsi, a.nilai.tpPorsi as number],
    ["clPct", c.exit.clPct, a.nilai.clPct as number],
    ["horizonHari", c.exit.horizonHari, a.nilai.horizonHari as number],
    ["modalUsd", c.modalUsd, a.nilai.modalUsd as number],
  ];
  for (const [nama, kini, beku] of cocok) harap(kini === beku, `config.bd.${nama} = ${kini} sama dengan ambang beku BD-2 (${beku})`);
  harap(c.maksKartuPerJam <= 6, `maksimum ${c.maksKartuPerJam} kartu/jam (batas 6)`);
  harap(c.chains.length === 1 && c.chains[0] === "solana", "BD hanya Solana (semesta mereka)");
  harap(!getConfig().pt.varianGerbang.includes("BD"), "BD TIDAK ada di pt.varianGerbang → tidak pernah naik live otomatis");
}
harap(HORIZON_BEKU.BD === P.horizonHari * 24, `horizon shadow ledger BD = ${HORIZON_BEKU.BD} jam = ${P.horizonHari} hari`);
harap(emberBd(KINI, 6) % (6 * JAM) === 0, "ember dedup 6 jam sejajar UTC");

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
