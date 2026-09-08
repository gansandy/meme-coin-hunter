CREATE TABLE IF NOT EXISTS holder_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL REFERENCES tokens(id),
  ts INTEGER NOT NULL,
  address TEXT NOT NULL,
  usd_value REAL
);
CREATE INDEX IF NOT EXISTS idx_hs_token_ts ON holder_snapshots(token_id, ts);
CREATE INDEX IF NOT EXISTS idx_hs_addr ON holder_snapshots(address);

CREATE TABLE IF NOT EXISTS wallet_stats (
  chain TEXT NOT NULL,
  address TEXT NOT NULL,
  tokens_seen INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  rugs INTEGER NOT NULL DEFAULT 0,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  tag TEXT,
  PRIMARY KEY (chain, address)
);
