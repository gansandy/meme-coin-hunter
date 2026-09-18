// UJI INTEGRASI — SCHEDULER → EVALUATOR → LEDGER → MATURITY (18 Sep 2026, permintaan Astra
// `astra/jawaban/STATUS-20260918-2.md`: "satu integration test scheduler→evaluator→ledger→maturity").
//
// Tanpa jaringan, tanpa DB produksi (SQLite :memory: + migrasi dibaca dari berkas). Yang dibuktikan:
//   1. SCHEDULER benar-benar memanggil tick `dayphase-discovery` (job terdaftar, dedup nama, concurrency 1).
//   2. EVALUATOR menilai kandidat HANYA dari data ≤ ts keputusan dan menulis `dayphase_kandidat` lengkap
//      dengan decision_at, recorded_at, status, alasan, kesegaran sumber dan versi aturan.
//   3. Holder yang salah umur → `missing`, BUKAN eligible (kontrak PY-DAYPHASE-2 H1–H6 ditegakkan end-to-end).
//   4. LEDGER → MATURITY: baris shadow yang horizonnya lewat menjadi `selesai`; yang belum lewat tetap
//      `pending` (censoring), dan antrean tindak lanjut memberi giliran kepada token yang belum dipotret.
//
//   npx tsx src2/alat/uji-dayphase-discovery.ts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { jalankanDiscovery, bacaLastJobRun, KV_LAST_JOB_RUN, type KonfigDayphase } from "../belajar/dayphaseDiscovery.js";
import { daftarTokenTindakLanjut, matangkanObservasi } from "../belajar/observasiLedger.js";
import { detakSekaliUntukUji, registerJob, resetSchedulerUntukUji, ringkasJob } from "../scheduler.js";
import { VERSI_DAYPHASE } from "../keputusan/dayPhase.js";

let ok = 0, gagal = 0;
const harap = (syarat: boolean, nama: string, ekstra = ""): void => {
  if (syarat) { ok++; console.log(`  ✅ ${nama}`); } else { gagal++; console.log(`  ❌ ${nama} ${ekstra}`); }
};

const J = 3_600_000, M = 60_000;
/** T0 = batas jam UTC bulat; ts keputusan job dibulatkan ke cadence, jadi ini harus rapi. */
const T0 = Date.UTC(2026, 8, 18, 0, 0, 0);
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");

function migrasi(db: Database.Database, file: string): void {
  const sql = fs.readFileSync(path.join(dir, file), "utf8");
  for (const s of sql.split(/;\s*(?:--[^\r\n]*)?(?:\r?\n|$)/).map((x) => x.trim())
    .filter((x) => x.length > 0 && x.split("\n").some((b) => b.trim() && !b.trim().startsWith("--")))) {
    try { db.prepare(s).run(); } catch (e) { if (!/duplicate column name|no such table/i.test(String(e))) throw e; }
  }
}

const cfg: KonfigDayphase = {
  aktif: true, intervalMenit: 15, maksPerTick: 50, batch: 5, jedaJam: 6,
  chains: ["solana"], entryAktif: false,
};

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 1. Scheduler memanggil tick dayphase-discovery ──");
{
  resetSchedulerUntukUji();
  let dipanggil = 0;
  let paralelMaks = 0, jalan = 0;
  registerJob("dayphase-discovery", () => 15 * 60_000, async () => {
    jalan++; paralelMaks = Math.max(paralelMaks, jalan);
    dipanggil++;
    await new Promise((r) => { setImmediate(r); });
    jalan--;
  }, { runImmediately: true, berat: true });
  registerJob("dayphase-discovery", () => 15 * 60_000, async () => { dipanggil += 100; }, { berat: true });
  harap(ringkasJob().filter((j) => j.nama === "dayphase-discovery").length === 1,
    "job terdaftar SATU KALI (pendaftaran duplikat diabaikan, bukan beban ganda)");
  detakSekaliUntukUji(Date.now());
  detakSekaliUntukUji(Date.now());
  harap(dipanggil === 1, "tick dipanggil oleh scheduler, dan tick kedua TIDAK menumpuk (concurrency 1)", `→ ${dipanggil}`);
  harap(paralelMaks === 1, "tidak pernah ada dua tick berjalan bersamaan", `→ ${paralelMaks}`);
  resetSchedulerUntukUji();
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 2. Evaluator → dayphase_kandidat (as-of, provenance, versi aturan) ──");
const db = new Database(":memory:");
migrasi(db, "001_init.sql");
migrasi(db, "074_ts.sql");
migrasi(db, "080_observasi_ledger.sql");
db.prepare(`CREATE TABLE IF NOT EXISTS tesis_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER NOT NULL, chain TEXT NOT NULL, ca TEXT NOT NULL,
  token_id INTEGER, symbol TEXT, backfill INTEGER NOT NULL DEFAULT 0)`).run();
db.prepare("CREATE TABLE IF NOT EXISTS x_sebut (id INTEGER PRIMARY KEY AUTOINCREMENT, pada INTEGER, ca TEXT)").run();
migrasi(db, "087_dayphase_provenance.sql");
migrasi(db, "092_guard_papan_antrean.sql");

/** Token "buku teks" Day Phase: puncak 20 hari lalu, dip 60 %, 80 jam terakhir datar. */
function tanamToken(id: number, ca: string, holderBenar: boolean): void {
  db.prepare("INSERT INTO tokens (id, chain, address, symbol, first_seen_at, last_updated_at, pair_created_at, mcap_usd, liquidity_usd, status) VALUES (?, 'solana', ?, ?, ?, ?, ?, 4000000, 120000, 'OK')")
    .run(id, ca, `T${id}`, T0 - 25 * 86400e3, T0, T0 - 25 * 86400e3);
  const snap = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd, liquidity_usd) VALUES (?, ?, ?, 4000000, 120000)");
  snap.run(id, T0 - 25 * 86400e3, 0.2);
  snap.run(id, T0 - 22 * 86400e3, 0.6);
  snap.run(id, T0 - 20 * 86400e3, 1.0);                       // observed_peak
  for (let t = T0 - 80 * J; t <= T0; t += 10 * M) snap.run(id, t, 0.4 * (1 + 0.02 * Math.sin((t - T0) / (6 * J))));

  // Holder: dua pembacaan endpoint. Token "salah umur" memakai baris BERLABEL histori72j yang datanya 1 jam
  // lalu — persis kasus `false72hLabel` probe Astra.
  const ho = db.prepare("INSERT INTO holder_observasi (chain, ca, titik, n_holder, metode, sumber, fetched_at, source_as_of, feed_sehat, supply_total) VALUES ('solana', ?, ?, ?, 'gmgn_holders', 'gmgn', ?, ?, 1, 1000000)");
  ho.run(ca, "kini", 1100, T0 - M, T0 - M);
  ho.run(ca, "histori72j", 1000, T0 - M, holderBenar ? T0 - 72 * J : T0 - J);

  // Narasi: baris tesis + invalidasi tertulis (ts_watch) supaya statusnya `tesis`, bukan atensi.
  db.prepare("INSERT INTO tesis_ledger (pada, chain, ca, token_id, symbol, backfill) VALUES (?, 'solana', ?, ?, ?, 0)")
    .run(T0 - 2 * J, ca, id, `T${id}`);
  db.prepare("INSERT INTO x_sebut (pada, ca) VALUES (?, ?)").run(T0 - 3 * J, ca);
  db.prepare("INSERT INTO ts_kandidat (pada, keputusan_pada, chain, ca, symbol, token_id, state, state_pada, alasan, horizon_jam, horizon_habis, versi_aturan, jenis, kepercayaan, n_sumber, tesis_status) VALUES (?, ?, 'solana', ?, ?, ?, 'SUPPORT_WATCH', ?, 'uji', 12, ?, 'TS-1', 'meta-tema', 'sedang', 2, 'ada')")
    .run(T0 - 4 * J, T0 - 4 * J, ca, `T${id}`, id, T0 - 4 * J, T0 + 8 * J);
  const kid = (db.prepare("SELECT id FROM ts_kandidat ORDER BY id DESC LIMIT 1").get() as { id: number }).id;
  db.prepare("INSERT INTO ts_watch (pada, kandidat_id, chain, ca, state, zona_lo, zona_hi, invalidasi_harga, invalidasi_aturan, horizon_jam, horizon_habis, ukuran_usd, versi_aturan) VALUES (?, ?, 'solana', ?, 'SUPPORT_WATCH', 0.38, 0.42, 0.3, 'uji', 12, ?, 8, 'TS-1')")
    .run(T0 - 3 * J, kid, ca, T0 + 8 * J);
}

tanamToken(1, "CaBenar", true);
tanamToken(2, "CaSalahUmur", false);

{
  const ring = await jalankanDiscovery(db, cfg, T0 + 30_000);
  harap(ring !== null && ring.nKandidat === 2, "kedua kandidat dievaluasi", `→ ${ring?.nKandidat}`);
  harap(ring?.versiAturan === VERSI_DAYPHASE, "versi aturan yang dipakai DICATAT", `→ ${ring?.versiAturan}`);

  const baris = db.prepare("SELECT * FROM dayphase_kandidat ORDER BY ca").all() as Array<Record<string, unknown>>;
  harap(baris.length === 2, "dua baris ditulis ke dayphase_kandidat", `→ ${baris.length}`);
  const benar = baris.find((b) => b.ca === "CaBenar")!;
  const salah = baris.find((b) => b.ca === "CaSalahUmur")!;

  harap(Number(benar.pada) === T0 && Number(benar.recorded_at) >= T0,
    "decision_at (pada) DIBULATKAN ke cadence dan recorded_at = waktu tulis NYATA, keduanya terpisah",
    `→ pada ${benar.pada}, recorded ${benar.recorded_at}`);
  harap(String(benar.versi_aturan) === VERSI_DAYPHASE, "versi aturan ditulis pada barisnya", String(benar.versi_aturan));
  harap(String(benar.holder_status) === "stabil", "holder yang umurnya benar → stabil", String(benar.holder_status));
  harap(Number(benar.holder_histori_umur_jam) === 72 && Number(benar.holder_kini_umur_jam) < 1,
    "kesegaran sumber DICATAT dari source_as_of, bukan dari label titik",
    `→ ${benar.holder_histori_umur_jam}/${benar.holder_kini_umur_jam}`);
  harap(String(benar.status) === "eligible", "kandidat lengkap → eligible", `${benar.status} · ${benar.alasan}`);
  harap(Number(benar.sampling_diikuti) === 1 && Number(benar.sampling_p) === 1,
    "sampling prospektif dicatat SEJAK keputusan");

  harap(String(salah.status) === "missing", "holder yang SALAH UMUR → missing, BUKAN eligible", `${salah.status} · ${salah.alasan}`);
  harap(String(salah.holder_status) === "missing_history", "status holder = missing_history", String(salah.holder_status));
  harap(/H3/.test(String(salah.holder_pelanggaran)), "klausa kontrak yang dilanggar ditulis apa adanya", String(salah.holder_pelanggaran));
  harap(String(salah.alasan).length > 20 && /MISSING_HISTORY/.test(String(salah.alasan)), "alasan `missing` tertulis, bukan kosong");

  // Tidak ada jalur ke entry: tabel ini tidak menyentuh posisi/kas mana pun.
  harap(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='positions'").get()
    || (db.prepare("SELECT COUNT(*) n FROM positions").get() as { n: number }).n === 0,
    "discovery TIDAK membuka satu pun posisi (entry MATI)");

  // Idempoten dalam satu jendela cadence + jeda per token.
  const ring2 = await jalankanDiscovery(db, cfg, T0 + 60_000);
  harap(ring2?.nKandidat === 0 && (db.prepare("SELECT COUNT(*) n FROM dayphase_kandidat").get() as { n: number }).n === 2,
    "tick kedua dalam jeda yang sama tidak menggandakan baris", `→ ${ring2?.nKandidat}`);

  const lastRun = bacaLastJobRun(db);
  harap(lastRun !== null && lastRun.nKandidat === 0 && lastRun.selesai > 0,
    "last_job_run ditulis ke kv — bukti job BERJALAN, bukan 'siap dijalankan'");
  harap((db.prepare("SELECT COUNT(*) n FROM kv WHERE key = ?").get(KV_LAST_JOB_RUN) as { n: number }).n === 1,
    "penanda last_job_run memakai satu kunci tetap");
}

// ══════════════════════════════════════════════════════════════════════════════════════════════════
console.log("── 3. Ledger → maturity → antrean tindak lanjut ──");
{
  const isi = db.prepare(
    `INSERT INTO observasi_ledger (kunci, pada, varian, chain, ca, token_id, versi_aturan, status, alasan,
       ukuran_usd, exit_aturan, horizon_jam, horizon_habis, fee_pct, fee_tetap, no_fill_aturan, fill, entry_harga, maturity)
     VALUES (?, ?, 'BG', 'solana', ?, ?, 'UJI-1', 'ditolak', 'uji', 8, 'x', ?, ?, 0.01, 0.1, 'x', 'fill', 0.4, 'pending')`,
  );
  isi.run("m1", T0 - 60 * J, "CaBenar", 1, 48, T0 - 12 * J);      // horizon SUDAH lewat
  isi.run("m2", T0, "CaSalahUmur", 2, 48, T0 + 48 * J);           // horizon BELUM lewat

  const m = matangkanObservasi(db, T0 + 60_000);
  harap(m.dinilai === 2, "kedua baris pending dinilai", `→ ${m.dinilai}`);
  const s1 = db.prepare("SELECT maturity FROM observasi_ledger WHERE kunci = 'm1'").get() as { maturity: string };
  const s2 = db.prepare("SELECT maturity FROM observasi_ledger WHERE kunci = 'm2'").get() as { maturity: string };
  harap(s1.maturity !== "pending", "horizon yang sudah lewat → matang", s1.maturity);
  harap(s2.maturity === "pending", "horizon yang BELUM lewat tetap pending (censoring, bukan kalah)", s2.maturity);

  const antre = daftarTokenTindakLanjut(db, T0 + 60_000, 10);
  harap(antre.length === 1 && antre[0] === 2,
    "hanya token yang masih pending yang diantre; yang sudah matang keluar dari antrean", `→ ${JSON.stringify(antre)}`);
  const ulang = daftarTokenTindakLanjut(db, T0 + 120_000, 10);
  harap(ulang.length === 0, "token yang baru dilayani TIDAK langsung dilayani lagi (cadence dihormati)", `→ ${ulang.length}`);
}

console.log(`\n${gagal === 0 ? "✅ SEMUA LULUS" : "❌ ADA YANG GAGAL"} — ${ok} lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
