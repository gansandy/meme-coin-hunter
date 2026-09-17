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
  migrate(db);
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

function runSqlScript(d: Database.Database, sql: string): void {
  const statements = sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && adaSqlNyata(s));
  for (const stmt of statements) {
    d.prepare(stmt).run();
  }
}

function migrate(d: Database.Database): void {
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
