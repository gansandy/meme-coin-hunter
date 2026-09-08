-- DAGANG LIVE via GMGN OpenAPI (4 Sep 2026): catatan terpisah dari posisi paper.
-- live_positions = satu baris per posisi live (cermin posisi paper atau uji manual)
-- live_trades    = setiap order swap yang dikirim (beli/jual) beserta status & hash
-- (catatan: pemisah skrip migrasi memecah pada titik koma — jangan taruh ';' di komentar)

CREATE TABLE IF NOT EXISTS live_positions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  position_id INTEGER,
  chain TEXT NOT NULL,
  token_address TEXT NOT NULL,
  symbol TEXT,
  varian TEXT,
  opened_at INTEGER NOT NULL,
  closed_at INTEGER,
  status TEXT NOT NULL DEFAULT 'OPEN',
  usd_in REAL NOT NULL DEFAULT 0,
  usd_out REAL NOT NULL DEFAULT 0,
  native_in REAL NOT NULL DEFAULT 0,
  native_out REAL NOT NULL DEFAULT 0,
  sisa_bps INTEGER NOT NULL DEFAULT 10000,
  pnl_usd REAL,
  catatan TEXT
);
CREATE INDEX IF NOT EXISTS idx_live_positions_status ON live_positions(status);
CREATE INDEX IF NOT EXISTS idx_live_positions_pos ON live_positions(position_id);

CREATE TABLE IF NOT EXISTS live_trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  live_position_id INTEGER,
  position_id INTEGER,
  ts INTEGER NOT NULL,
  chain TEXT NOT NULL,
  token_address TEXT NOT NULL,
  symbol TEXT,
  side TEXT NOT NULL,
  bps INTEGER,
  usd REAL,
  native_amount REAL,
  token_amount TEXT,
  order_id TEXT,
  tx_hash TEXT,
  status TEXT NOT NULL DEFAULT 'DIKIRIM',
  reason TEXT,
  raw_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_live_trades_ts ON live_trades(ts);
CREATE INDEX IF NOT EXISTS idx_live_trades_lp ON live_trades(live_position_id);
