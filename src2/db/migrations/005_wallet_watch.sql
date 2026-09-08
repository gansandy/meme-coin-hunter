CREATE TABLE IF NOT EXISTS wallet_watch (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  address TEXT NOT NULL,
  label TEXT,
  gaya TEXT NOT NULL DEFAULT 'AUTO',
  aktif INTEGER NOT NULL DEFAULT 1,
  added_at INTEGER NOT NULL,
  stats_json TEXT,
  last_checked INTEGER,
  UNIQUE(chain, address)
);
