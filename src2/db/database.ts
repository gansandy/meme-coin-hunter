import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DATA_DIR, ensureDataDirs } from "../config.js";
import { logger } from "../util/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** `journal_size_limit` koneksi bot: ukuran berkas -wal yang ditinggalkan sesudah reset log. */
export const WAL_BATAS_BERKAS_BYTES = 64 * 1024 * 1024;

let db: Database.Database | null = null;
let dbUjiPaksa: Database.Database | null = null;

export function getDb(): Database.Database {
  if (dbUjiPaksa) return dbUjiPaksa;
  if (db) return db;
  ensureDataDirs();
  const dbPath = path.join(DATA_DIR, "hunter.db");
  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  // Batas berkas WAL sesudah reset (28 Sep 2026): tanpa ini (bawaan -1) berkas -wal tidak pernah menyusut dari
  // ukuran tertingginya — di server tertahan 1,48 GB padahal checkpoint PASSIVE lengkap (busy 0, log = dipangkas,
  // isi aktif ±3 MB). SQLite memotong berkas ke batas ini sendiri saat penulis berikutnya memulai ulang log;
  // tidak memblokir, tidak memaksa checkpoint. Bukan batas WAL AKTIF bila reader menahan — itu tetap diukur pantau-db.
  db.pragma(`journal_size_limit = ${WAL_BATAS_BERKAS_BYTES}`);
  db.pragma("foreign_keys = ON");
  jalankanMigrasiKe(db);
  pasangPengukurKueri(db);
  return db;
}

/**
 * UJI SAJA (PM-01b/PM-02, 19 Sep 2026): arahkan SELURUH pemanggil `getDb()` (termasuk modul lain yang tidak
 * punya injeksi DB sendiri, mis. `dagang/posisi.ts`) ke SQLite in-memory terisolasi, tanpa pernah menyentuh
 * `data/hunter.db` produksi. `null` mengembalikan ke DB produksi (singleton `db` yang sudah terbuka, bila
 * ada, tetap dipakai — pemanggilan ini TIDAK menutupnya). Jangan dipanggil dari bot.
 */
export function _pakaiDbUntukUji(d: Database.Database | null): void {
  dbUjiPaksa = d;
}

// ============================================================================
// PENGUKUR KUERI LAMBAT (18 Sep 2026)
//
// better-sqlite3 bersifat SINKRON: selama satu kueri berjalan, event loop MATI. Di server 1 core itu berarti
// satu kueri tanpa indeks bisa menghentikan SELURUH bot — termasuk `setInterval` scheduler dan
// `AbortSignal.timeout()` milik kolektor. Kasus nyatanya: `SELECT MAX(pada), MAX(diterima) FROM rh_swap`
// (2 juta baris, `diterima` tanpa indeks) memakan 7,9 DETIK tiap tick `kawanan` — dan itulah sebabnya tick
// rh-swap berdurasi 45 dtk lalu job-nya beku (lihat migrasi 090 + src2/scheduler.ts).
//
// Karena tidak ada log kueri di SQLite, pengukur ini yang menyediakannya: setiap eksekusi statement diukur,
// dan yang melewati ambang dicatat sekali per menit per bentuk kueri. Bebannya dua Date.now() per eksekusi.
// Ambang bisa diatur lewat HUNTER_SQL_LAMBAT_MS (0 = matikan).
// ============================================================================
const AMBANG_SQL_LAMBAT_MS = Number(process.env.HUNTER_SQL_LAMBAT_MS ?? 400);
interface CatatanKueri { sql: string; n: number; msMaks: number; msTotal: number; terakhirDilog: number }
const kueriLambatPeta = new Map<string, CatatanKueri>();

/** Ringkasan kueri paling lambat (dibaca /jobs & alat diagnosa). Urut menurun menurut durasi terburuk. */
export function kueriLambat(maks = 10): Array<{ sql: string; n: number; msMaks: number; msRata: number }> {
  return [...kueriLambatPeta.values()]
    .sort((a, b) => b.msMaks - a.msMaks)
    .slice(0, maks)
    .map((c) => ({ sql: c.sql, n: c.n, msMaks: c.msMaks, msRata: Math.round(c.msTotal / c.n) }));
}

function catatKueriLambat(sql: string, ms: number): void {
  const kunci = sql.replace(/\s+/g, " ").trim().slice(0, 160);
  const c = kueriLambatPeta.get(kunci) ?? { sql: kunci, n: 0, msMaks: 0, msTotal: 0, terakhirDilog: 0 };
  c.n++; c.msTotal += ms; c.msMaks = Math.max(c.msMaks, ms);
  kueriLambatPeta.set(kunci, c);
  // Satu baris log per menit per bentuk kueri — cukup untuk menemukan tersangka tanpa membanjiri log.
  if (Date.now() - c.terakhirDilog > 60_000) {
    c.terakhirDilog = Date.now();
    logger.warn({ ms, n: c.n, msMaks: c.msMaks }, `SQL LAMBAT ${ms} ms (event loop berhenti selama itu): ${kunci}`);
  }
}

function pasangPengukurKueri(d: Database.Database): void {
  if (!(AMBANG_SQL_LAMBAT_MS > 0)) return;
  const prepareAsli = d.prepare.bind(d);
  (d as unknown as { prepare: (sql: string) => Database.Statement }).prepare = (sql: string): Database.Statement => {
    const st = prepareAsli(sql) as unknown as Record<string, unknown>;
    for (const metode of ["all", "get", "run"]) {
      const asli = st[metode];
      if (typeof asli !== "function") continue;
      st[metode] = function (...args: unknown[]): unknown {
        const t0 = Date.now();
        try {
          return (asli as (...a: unknown[]) => unknown).apply(st, args);
        } finally {
          const ms = Date.now() - t0;
          if (ms >= AMBANG_SQL_LAMBAT_MS) catatKueriLambat(sql, ms);
        }
      };
    }
    return st as unknown as Database.Statement;
  };
}

// Jalankan tiap statement SQL satu per satu (migrasi hanya berisi DDL sederhana,
// jadi aman dipisah dengan ";" di akhir baris).
//
// 17 Sep 2026: satu titik-koma di AKHIR BARIS KOMENTAR (mis. "…dipindai tiap tick;" di 063_indeks_semesta.sql)
// memotong skrip di tempat yang salah dan menyisakan potongan yang isinya hanya komentar. better-sqlite3
// melempar "The supplied SQL string contains no statements" dan BOT GAGAL START — seluruh migrasi berhenti.
// Karena itu potongan tanpa satu pun baris SQL nyata (di luar komentar "--") dilewati, bukan dieksekusi.
const adaSqlNyata = (s: string): boolean =>
  s.split(/\r?\n/).some((baris) => { const t = baris.trim(); return t.length > 0 && !t.startsWith("--"); });

// 18 Sep 2026: `ALTER TABLE … ADD COLUMN` itu IDEMPOTEN MENURUT MAKSUDNYA, tetapi SQLite tidak punya
// "ADD COLUMN IF NOT EXISTS" — dan satu kolom yang kebetulan sudah ada mematikan SELURUH rantai migrasi
// (getDb() melempar → bot gagal start). Kasus nyatanya: `076_kol_roster.sql` sempat ditulis ulang setelah
// dipakai, jadi DB lama punya kol_roster TANPA kolom horizon/hit7h sementara DB baru punya. Migrasi perbaikan
// harus bisa menambal keduanya. Hanya galat "duplicate column name" pada ALTER TABLE yang dilewati; galat lain
// tetap menjatuhkan migrasi seperti sebelumnya.
// potongan bisa diawali blok komentar "--" (komentar migrasi ditulis di atas statement pertamanya), jadi
// jenis statement dibaca dari baris NYATA pertamanya, bukan dari karakter pertama potongan
const sqlPertama = (stmt: string): string =>
  stmt.split(/\r?\n/).map((b) => b.trim()).find((b) => b.length > 0 && !b.startsWith("--")) ?? "";

const kolomSudahAda = (stmt: string, err: unknown): boolean =>
  /^alter\s+table\b/i.test(sqlPertama(stmt)) && /duplicate column name/i.test(String(err));

// 18 Sep 2026: pemisah semula hanya mengenali ";" yang berada SENDIRIAN di akhir baris (opsional
// spasi sebelum baris baru). Itu meleset kalau baris statement diberi komentar SETELAH ";" di baris
// yang sama (mis. "ALTER TABLE x ADD COLUMN y TEXT; -- sudah ada di skema lama") — tidak ada belahan
// di situ, jadi statement berikutnya IKUT TERGABUNG ke potongan yang sama. Kalau ALTER-nya lalu
// dilewati karena "duplicate column name" (lihat kolomSudahAda), seluruh potongan gabungan itu ikut
// dibuang — termasuk statement asli setelahnya yang seharusnya tetap jalan. Belahan sekarang mengizinkan
// komentar "--...' di antara ";" dan baris baru supaya kasus ini tidak lagi menelan statement berikutnya.
const PEMISAH_STATEMEN = /;[ \t]*(?:--[^\r\n]*)?(?:\r?\n|$)/;

function runSqlScript(d: Database.Database, sql: string): void {
  const statements = sql
    .split(PEMISAH_STATEMEN)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && adaSqlNyata(s));
  for (const stmt of statements) {
    try {
      d.prepare(stmt).run();
    } catch (err) {
      if (kolomSudahAda(stmt, err)) { logger.debug(`Migrasi: kolom sudah ada, dilewati — ${stmt.slice(0, 80)}`); continue; }
      throw err;
    }
  }
}

// Dipakai getDb() untuk hunter.db PRODUKSI, dan dipanggil LANGSUNG oleh berkas src2/alat/uji-*.ts yang butuh
// DB in-memory/sementara dengan skema asli (SQLite in-memory + migrasi asli). SATU-SATUNYA pemutar migrasi
// di repo ini — jangan salin ulang runSqlScript/kolomSudahAda/PEMISAH_STATEMEN di berkas uji, panggil ini saja
// (lihat commit "Satukan pemutar migrasi uji ke jalankanMigrasiKe()", 18 Sep 2026, tema duplicate column).
export function jalankanMigrasiKe(d: Database.Database): void {
  d.prepare("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at INTEGER)").run();
  const dir = path.join(__dirname, "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const applied = new Set(
    (d.prepare("SELECT name FROM _migrations").all() as Array<{ name: string }>).map((r) => r.name),
  );
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    const tx = d.transaction(() => {
      runSqlScript(d, sql);
      d.prepare("INSERT INTO _migrations (name, applied_at) VALUES (?, ?)").run(file, Date.now());
    });
    tx();
    logger.info(`Migrasi DB diterapkan: ${file}`);
  }
}

export function kvGet(key: string): string | null {
  const row = getDb().prepare("SELECT value FROM kv WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

export function kvSet(key: string, value: string): void {
  getDb()
    .prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, value);
}

export function kvDel(key: string): void {
  getDb().prepare("DELETE FROM kv WHERE key = ?").run(key);
}

export function kvGetJson<T>(key: string, fallback: T): T {
  const v = kvGet(key);
  if (v === null) return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
}

export function kvSetJson(key: string, value: unknown): void {
  kvSet(key, JSON.stringify(value));
}

/**
 * Rentang kunci kv berawalan `awalan`: `[awalan, batasAtas)` untuk `WHERE key >= ? AND key < ?` (4 Okt 2026, lag event loop).
 * `key LIKE 'awalan%'` TIDAK bisa memakai primary key kv (LIKE tidak peka huruf besar/kecil, kolom ber-collation BINARY)
 * → pindai seluruh kv (±350 rb baris, 2,1–2,6 dtk event loop berhenti tiap menit di refresh-panas sesudah cache halaman
 * terusir). Rentang memakai sqlite_autoindex_kv_1 (6 ms). Catatan: `_` di LIKE adalah wildcard; rentang mencocokkan
 * awalan HARFIAH — di produksi jumlah barisnya identik (dicek 4 Okt: runner_ 2.465 = 2.465, call_smart_ 5.248 = 5.248).
 */
export function rentangAwalan(awalan: string): [string, string] {
  if (!awalan) throw new Error("rentangAwalan: awalan kosong");
  return [awalan, awalan.slice(0, -1) + String.fromCharCode(awalan.charCodeAt(awalan.length - 1) + 1)];
}
