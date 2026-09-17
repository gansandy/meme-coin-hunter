// Uji varian MP — "manual pemilik" (17 Sep 2026; riset docs/riset/hasil-mp.md, rancangan docs/riset/RANCANGAN-MP.md).
//   npx tsx src2/alat/uji-mp.ts
// TANPA jaringan, TANPA Telegram, TANPA menyentuh DB produksi: semua aturan diuji pada DB in-memory dan deret sintetis.
// Yang diuji: (1) narasi ≥ 2 sumber INDEPENDEN, (2) gerbang holder termasuk kasus "holder tidak diketahui",
// (3) zona support wajib valid + konfirmasi "tidak membuat low baru", (4) keempat aturan keluar pemilik, (5) sanity config.
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import {
  kandidatNarasi, periksaMp, putusanKeluarMp, vol5mDari, kartuMpMasuk,
  type BacaanExit, type OpsiExitMp, type OpsiMp, type TokAtensi,
} from "../belajar/mp.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }

const KINI = 1_789_000_000_000;
const CA = "so1anatestca11111111111111111111111111111";
const MENIT = 60e3;

const DDL = [
  "CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT)",
  "CREATE TABLE tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, chain TEXT, address TEXT, symbol TEXT, pair_created_at INTEGER, first_seen_at INTEGER)",
  "CREATE TABLE token_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, token_id INTEGER, ts INTEGER, price_usd REAL, mcap_usd REAL, liquidity_usd REAL, vol24h_usd REAL, holder_count INTEGER)",
  "CREATE TABLE kol_alert (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, handle TEXT, arah TEXT, chain TEXT, ca TEXT)",
  "CREATE TABLE caller_post (id INTEGER PRIMARY KEY AUTOINCREMENT, caller TEXT, ca TEXT, chain TEXT, pada INTEGER)",
  "CREATE TABLE wb_tape (id INTEGER PRIMARY KEY AUTOINCREMENT, ts_ms INTEGER, chain TEXT, handle TEXT, wallet TEXT, side TEXT, usd REAL, token_address TEXT)",
  "CREATE TABLE rh_tape (id INTEGER PRIMARY KEY AUTOINCREMENT, ts_ms INTEGER, chain TEXT, handle TEXT, wallet TEXT, side TEXT, usd REAL, token TEXT)",
  "CREATE TABLE x_sebut (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, handle TEXT, waktu INTEGER, ca_json TEXT)",
];
function dbMemori(): Database.Database {
  const db = new Database(":memory:");
  for (const d of DDL) db.prepare(d).run();
  db.prepare("INSERT INTO tokens (chain, address, symbol, pair_created_at, first_seen_at) VALUES ('solana', ?, 'TES', ?, ?)")
    .run(CA, KINI - 6 * 3600e3, KINI - 6 * 3600e3);
  return db;
}
const alert = (db: Database.Database, handle: string, pada: number): void => {
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca) VALUES (?, ?, 'beli', 'solana', ?)").run(pada, handle, CA);
};
const post = (db: Database.Database, caller: string, pada: number): void => {
  db.prepare("INSERT INTO caller_post (caller, ca, chain, pada) VALUES (?, ?, 'solana', ?)").run(caller, CA, pada);
};
const tape = (db: Database.Database, handle: string, pada: number): void => {
  db.prepare("INSERT INTO wb_tape (ts_ms, chain, handle, wallet, side, usd, token_address) VALUES (?, 'solana', ?, 'w1', 'BUY', 100, ?)").run(pada, handle, CA);
};
const xsebut = (db: Database.Database, handle: string, waktu: number): void => {
  db.prepare("INSERT INTO x_sebut (pada, handle, waktu, ca_json) VALUES (?, ?, ?, ?)").run(waktu, handle, waktu, JSON.stringify([CA]));
};

// ---------------------------------------------------------------------------
console.log("[1] NARASI — ≥ 2 sumber atensi INDEPENDEN dalam 6 jam");
{
  const db = dbMemori();
  const cari = (): TokAtensi[] => kandidatNarasi(db, "solana", KINI, 6 * 3600e3, 2);
  harap(cari().length === 0, "tanpa atensi → bukan kandidat");
  alert(db, "kolA", KINI - 30 * MENIT);
  harap(cari().length === 0, "satu handle KOL saja → belum cukup (butuh ≥ 2 sumber)");
  alert(db, "kolA", KINI - 10 * MENIT);
  harap(cari().length === 0, "handle SAMA dua kali TIDAK dihitung dua sumber");
  alert(db, "kolB", KINI - 5 * MENIT);
  const dua = cari();
  harap(dua.length === 1 && dua[0]!.sumber.length === 2, `dua handle berbeda → kandidat (${dua[0]?.sumber.join(",") ?? "-"})`);
  const db2 = dbMemori();
  alert(db2, "kolA", KINI - 20 * MENIT); post(db2, "callerX", KINI - 15 * MENIT);
  harap(kandidatNarasi(db2, "solana", KINI, 6 * 3600e3, 2).length === 1, "KOL + caller grup alpha = 2 kelas sumber berbeda");
  const db3 = dbMemori();
  tape(db3, "traderT", KINI - 20 * MENIT); xsebut(db3, "xHandle", KINI - 10 * MENIT);
  const k3 = kandidatNarasi(db3, "solana", KINI, 6 * 3600e3, 2);
  harap(k3.length === 1 && k3[0]!.sumber.some((s) => s.startsWith("x:")), "tape + x_sebut juga dihitung sebagai sumber");
  const db4 = dbMemori();
  alert(db4, "kolA", KINI - 9 * 3600e3); alert(db4, "kolB", KINI - 8 * 3600e3);
  harap(kandidatNarasi(db4, "solana", KINI, 6 * 3600e3, 2).length === 0, "atensi di luar jendela 6 jam diabaikan");
}

// ---------------------------------------------------------------------------
console.log("\n[2] HOLDER + SUPPORT");
const OPSI: OpsiMp = { umurMaksJam: 48, liqMinUsd: 15_000, holderNaikPct: 10, holderJendelaMenit: 30, supportMinSkor: 40, supportTolPct: 2 };
const TOK: TokAtensi = { id: 1, chain: "solana", symbol: "TES", address: CA, pca: KINI - 6 * 3600e3, sumber: ["kol:a", "kol:b"] };

/** Jalur W: turun → pantul → uji ulang dasar → pantul → kembali ke dasar (harga sekarang DI zona support). */
function jalurW(): number[] {
  const p: number[] = [];
  const seg = (dari: number, ke: number, n: number): void => { for (let i = 1; i <= n; i++) p.push(dari + ((ke - dari) * i) / n); };
  p.push(120);
  seg(120, 100, 6);   // turun ke dasar
  seg(100, 125, 6);   // pantul kuat (> 8 %)
  seg(125, 101, 6);   // uji ulang dasar (higher low)
  seg(101, 132, 6);   // pantul kedua, higher high → BOS naik
  seg(132, 102, 6);   // kembali ke dasar (higher low ketiga)
  for (const v of [102.4, 102.5, 102.5, 102.6]) p.push(v);   // berhenti turun (konfirmasi 2 bacaan tanpa low baru)
  return p;
}
function isiSnapshot(db: Database.Database, harga: number[], opsi: { holderDari?: number; holderKe?: number; holderNull?: boolean; liq?: number; volNaik?: boolean } = {}): void {
  const n = harga.length;
  const stmt = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd, liquidity_usd, vol24h_usd, holder_count) VALUES (1, ?, ?, ?, ?, ?, ?)");
  for (let i = 0; i < n; i++) {
    const ts = KINI - (n - 1 - i) * MENIT;
    const hd = opsi.holderNull ? null : Math.round((opsi.holderDari ?? 1000) + (((opsi.holderKe ?? 1000) - (opsi.holderDari ?? 1000)) * i) / Math.max(1, n - 1));
    stmt.run(ts, harga[i]!, harga[i]! * 1e6, opsi.liq ?? 50_000, 100_000 + i * 1000, hd);
  }
}

{
  // 2a. holder naik cukup + zona support → LOLOS
  const db = dbMemori();
  isiSnapshot(db, jalurW(), { holderDari: 900, holderKe: 1100 });
  const r = periksaMp(db, TOK, KINI, OPSI);
  harap(r.ok, `jalur W + holder naik → lolos (${r.alasan ?? "ok"})`);
  if (r.fakta) {
    harap(r.fakta.zonaKomponen.length >= 2, `zona valid punya ≥ 2 komponen (${r.fakta.zonaKomponen.join("+")})`);
    harap(r.fakta.holderDiketahui && (r.fakta.holderPct ?? 0) >= 10, `holder +${r.fakta.holderPct?.toFixed(1)} % ≥ 10 %`);
    const kartu = kartuMpMasuk(r.fakta, "posisi paper", "exit", true);
    harap(kartu.includes(CA) && kartu.includes("🧭 MP MASUK") && kartu.includes("TIDAK LOLOS"), "kartu memuat CA penuh, judul MP, dan vonis backtest");
  }
}
{
  // 2b. holder naik kurang dari ambang → DITOLAK
  const db = dbMemori();
  isiSnapshot(db, jalurW(), { holderDari: 1000, holderKe: 1020 });
  const r = periksaMp(db, TOK, KINI, OPSI);
  harap(!r.ok && (r.alasan ?? "").includes("holder +"), `holder +2 % → ditolak (${r.alasan})`);
}
{
  // 2c. holder TIDAK DIKETAHUI → syarat dilewati, tapi ditandai
  const db = dbMemori();
  isiSnapshot(db, jalurW(), { holderNull: true });
  const r = periksaMp(db, TOK, KINI, OPSI);
  harap(r.ok && r.fakta?.holderDiketahui === false, "holder null → syarat dilewati dan ditandai holderDiketahui=false");
  if (r.fakta) harap(kartuMpMasuk(r.fakta, "p", "e", false).includes("tidak diketahui"), "kartu menulis 'holder: tidak diketahui'");
}
{
  // 2d. harga masih membuat low baru → DITOLAK
  const db = dbMemori();
  const turun: number[] = []; for (let i = 0; i < 31; i++) turun.push(130 - i * 1.2);
  isiSnapshot(db, turun, { holderDari: 900, holderKe: 1100 });
  const r = periksaMp(db, TOK, KINI, OPSI);
  harap(!r.ok, `jalur turun lurus → ditolak (${r.alasan})`);
}
{
  // 2e. likuiditas di bawah batas → DITOLAK
  const db = dbMemori();
  isiSnapshot(db, jalurW(), { holderDari: 900, holderKe: 1100, liq: 9_000 });
  const r = periksaMp(db, TOK, KINI, OPSI);
  harap(!r.ok && (r.alasan ?? "").includes("likuiditas"), `liq $9k → ditolak (${r.alasan})`);
}
{
  // 2f. token terlalu tua → DITOLAK
  const db = dbMemori();
  isiSnapshot(db, jalurW(), { holderDari: 900, holderKe: 1100 });
  const r = periksaMp(db, { ...TOK, pca: KINI - 80 * 3600e3 }, KINI, OPSI);
  harap(!r.ok && (r.alasan ?? "").includes("umur"), `umur 80 j → ditolak (${r.alasan})`);
}
{
  // 2g. snapshot basi → DITOLAK
  const db = dbMemori();
  isiSnapshot(db, jalurW(), { holderDari: 900, holderKe: 1100 });
  const r = periksaMp(db, TOK, KINI + 30 * MENIT, OPSI);
  harap(!r.ok && (r.alasan ?? "").includes("basi"), `snapshot 30 mnt lalu → ditolak (${r.alasan})`);
}

// ---------------------------------------------------------------------------
console.log("\n[3] EXIT — aturan pemilik");
const EX: OpsiExitMp = { naikMinPct: 20, volTurunPct: 60, volBerturut: 2, holderTurunPct: 2, slPct: 25, hardExitMenit: 360 };
const MASUK = { harga: 100, ts: KINI, zonaLo: 96 };
const d = (menit: number, harga: number, holder: number | null, vol: number | null): BacaanExit => ({ ts: KINI + menit * MENIT, harga, holder, vol5m: vol });
{
  // (a) naik + volume kering
  const deret = [d(0, 100, 1000, 5000), d(1, 115, 1010, 9000), d(2, 125, 1020, 4000), d(3, 126, 1030, 3000)];
  const p = putusanKeluarMp(MASUK, deret, EX);
  harap(p.jual && p.alasan === "naik + volume kering", `+26 % & volume turun 2 interval → jual (${p.alasan})`);
  const belum = putusanKeluarMp(MASUK, [d(0, 100, 1000, 5000), d(1, 125, 1010, 9000), d(2, 126, 1020, 4000)], EX);
  harap(!belum.jual, "volume baru turun 1 interval → BELUM jual");
  const naikKurang = putusanKeluarMp(MASUK, [d(0, 100, 1000, 5000), d(1, 108, 1010, 9000), d(2, 109, 1020, 4000), d(3, 110, 1030, 3000)], EX);
  harap(!naikKurang.jual, "volume kering tapi baru +10 % → BELUM jual (syarat 'sudah naik' tidak terpenuhi)");
}
{
  // (b) holder berkurang
  const deret = [d(0, 100, 1000, 5000), d(1, 112, 1200, 9000), d(2, 111, 1170, 8000)];
  const p = putusanKeluarMp(MASUK, deret, EX);
  harap(p.jual && p.alasan === "holder berkurang", `holder 1200 → 1170 (−2,5 %) → jual (${p.alasan})`);
  const kecil = putusanKeluarMp(MASUK, [d(0, 100, 1000, 5000), d(1, 112, 1200, 9000), d(2, 111, 1190, 8000)], EX);
  harap(!kecil.jual, "holder turun 0,8 % (< 2 %) → belum jual");
}
{
  // (c) SL struktur di bawah zona
  const p = putusanKeluarMp(MASUK, [d(0, 100, 1000, 5000), d(1, 93, 1010, 4000)], EX);
  harap(p.jual && p.alasan === "SL struktur", `harga 93 < zona 96×0,98 → jual (${p.alasan})`);
  const dalam = putusanKeluarMp({ harga: 100, ts: KINI, zonaLo: 0 }, [d(0, 100, 1000, 5000), d(1, 70, 1010, 4000)], EX);
  harap(dalam.jual && dalam.alasan === "SL struktur", "tanpa zona → SL datar −25 % tetap berlaku (harga 70)");
  const belum = putusanKeluarMp({ harga: 100, ts: KINI, zonaLo: 0 }, [d(0, 100, 1000, 5000), d(1, 90, 1010, 4000)], EX);
  harap(!belum.jual, "−10 % tanpa zona → belum kena SL −25 %");
}
{
  // (d) hard exit
  const p = putusanKeluarMp(MASUK, [d(0, 100, 1000, 5000), d(361, 105, 1010, 5000)], EX);
  harap(p.jual && p.alasan === "hard exit", `361 mnt → jual (${p.alasan})`);
  harap(!putusanKeluarMp(MASUK, [d(0, 100, 1000, 5000), d(120, 105, 1010, 5000)], EX).jual, "120 mnt → belum hard exit");
}
{
  // urutan: SL diperiksa lebih dulu daripada "naik + volume kering"
  const p = putusanKeluarMp(MASUK, [d(0, 100, 1000, 9000), d(1, 130, 1010, 3000), d(2, 90, 1020, 2000)], EX);
  harap(p.jual && p.alasan === "SL struktur", "harga jatuh ke bawah zona diprioritaskan sebagai SL struktur");
}

// ---------------------------------------------------------------------------
console.log("\n[4] volume 5 menit dari selisih vol24h");
{
  const s = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ ts: KINI + i * MENIT, vol24: 1000 + i * 100 }));
  const v = vol5mDari(s);
  harap(v[0] === null && v[4] === null, "5 bacaan pertama tanpa pembanding 5 mnt → null");
  harap(v[5] === 500, `bacaan ke-6 = 500 (selisih 5 menit) — dapat ${v[5]}`);
  const turun = vol5mDari([{ ts: KINI, vol24: 5000 }, { ts: KINI + 6 * MENIT, vol24: 4000 }]);
  harap(turun[1] === 0, "vol24h turun (token melewati jendela 24 j) → 0, tidak negatif");
}

// ---------------------------------------------------------------------------
console.log("\n[5] sanity config mp");
{
  const m = getConfig().mp;
  harap(m.minSumber >= 2, `minSumber ${m.minSumber} ≥ 2 (narasi butuh sumber independen)`);
  harap(m.exit.slPct <= 25, `SL ${m.exit.slPct} % ≤ 25 % (aturan pemilik: di bawah zona, maks −25 %)`);
  harap(m.exit.naikMinPct > 0 && m.exit.volTurunPct > 0 && m.exit.holderTurunPct > 0, "ambang exit terisi");
  harap(!getConfig().pt.varianGerbang.includes("MP"), "MP TIDAK ada di pt.varianGerbang (tidak boleh naik live otomatis)");
}

console.log(`\n${gagal === 0 ? "SEMUA OK" : `${gagal} GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
