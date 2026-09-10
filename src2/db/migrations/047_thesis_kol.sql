-- 10 Sep 2026 — Thesis KOL (rencana cari-runner §7): thesis copyfomo terstruktur + post caller berulang
CREATE TABLE IF NOT EXISTS thesis_kol (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dm_id INTEGER UNIQUE,
  pada INTEGER NOT NULL,
  sumber TEXT NOT NULL DEFAULT 'copyfomo',
  handle TEXT NOT NULL,
  ca TEXT,
  symbol TEXT,
  chain TEXT,
  mcap_usd REAL,
  bag_usd REAL,
  teks TEXT,
  jenis TEXT NOT NULL DEFAULT 'baru',
  ke_n INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_thesis_ca ON thesis_kol(ca, pada DESC);
CREATE INDEX IF NOT EXISTS idx_thesis_handle ON thesis_kol(handle, ca);

CREATE TABLE IF NOT EXISTS caller_post (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  caller TEXT NOT NULL,
  ca TEXT NOT NULL,
  chain TEXT,
  chat TEXT,
  dm_id INTEGER,
  pada INTEGER NOT NULL,
  ke_n INTEGER NOT NULL DEFAULT 1,
  UNIQUE (caller, ca, dm_id)
);
CREATE INDEX IF NOT EXISTS idx_cp_ca ON caller_post(ca);
CREATE INDEX IF NOT EXISTS idx_cp_caller ON caller_post(caller, pada DESC);
