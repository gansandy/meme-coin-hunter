CREATE TABLE IF NOT EXISTS tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  address TEXT NOT NULL,
  pair_address TEXT,
  symbol TEXT,
  name TEXT,
  first_seen_at INTEGER NOT NULL,
  last_updated_at INTEGER NOT NULL,
  pair_created_at INTEGER,
  price_usd REAL,
  mcap_usd REAL,
  liquidity_usd REAL,
  vol24h_usd REAL,
  vol1h_usd REAL,
  buys1h INTEGER,
  sells1h INTEGER,
  buys24h INTEGER,
  sells24h INTEGER,
  holder_count INTEGER,
  source TEXT,
  status TEXT NOT NULL DEFAULT 'NEW',
  reject_reason TEXT,
  security_json TEXT,
  holders_json TEXT,
  narrative_tags TEXT,
  UNIQUE(chain, address)
);

CREATE TABLE IF NOT EXISTS token_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL REFERENCES tokens(id),
  ts INTEGER NOT NULL,
  price_usd REAL,
  mcap_usd REAL,
  liquidity_usd REAL,
  vol24h_usd REAL,
  holder_count INTEGER
);
CREATE INDEX IF NOT EXISTS idx_snapshots_token_ts ON token_snapshots(token_id, ts);

CREATE TABLE IF NOT EXISTS signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  source TEXT NOT NULL,
  kind TEXT NOT NULL,
  keyword TEXT,
  weight REAL DEFAULT 1,
  payload_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_signals_ts ON signals(ts);

CREATE TABLE IF NOT EXISTS narratives (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  keyword TEXT NOT NULL UNIQUE,
  heat REAL NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  last_boost_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  source TEXT,
  manual INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL REFERENCES tokens(id),
  created_at INTEGER NOT NULL,
  score INTEGER NOT NULL,
  checklist_json TEXT NOT NULL,
  risk_flags TEXT,
  thesis TEXT,
  plan_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  decided_at INTEGER,
  telegram_msg_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_proposals_status ON proposals(status);

CREATE TABLE IF NOT EXISTS positions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL REFERENCES tokens(id),
  proposal_id INTEGER REFERENCES proposals(id),
  opened_at INTEGER NOT NULL,
  closed_at INTEGER,
  status TEXT NOT NULL DEFAULT 'OPEN',
  capital_usd REAL NOT NULL,
  invested_usd REAL NOT NULL DEFAULT 0,
  tokens_qty REAL NOT NULL DEFAULT 0,
  avg_entry_price REAL,
  realized_pnl_usd REAL NOT NULL DEFAULT 0,
  sl_price REAL,
  sl_pct REAL,
  tp_json TEXT,
  trailing_pct REAL,
  highest_price REAL,
  close_reason TEXT,
  progression_step INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_positions_status ON positions(status);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  position_id INTEGER NOT NULL REFERENCES positions(id),
  kind TEXT NOT NULL,
  rung_label TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  side TEXT NOT NULL,
  target_price REAL,
  usd_amount REAL,
  sell_fraction REAL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  filled_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  position_id INTEGER NOT NULL REFERENCES positions(id),
  order_id INTEGER REFERENCES orders(id),
  ts INTEGER NOT NULL,
  side TEXT NOT NULL,
  price REAL NOT NULL,
  qty REAL NOT NULL,
  usd REAL NOT NULL,
  fee_usd REAL NOT NULL DEFAULT 0,
  slippage_pct REAL,
  reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_trades_position ON trades(position_id);

CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
