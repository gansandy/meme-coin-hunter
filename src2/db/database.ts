import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DATA_DIR, ensureDataDirs } from "../config.js";
import { logger } from "../util/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  ensureDataDirs();
  const dbPath = path.join(DATA_DIR, "hunter.db");
  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  jalankanMigrasiKe(db);
  return db;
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
