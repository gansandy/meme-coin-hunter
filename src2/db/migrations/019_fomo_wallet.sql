-- VARIAN FW (5 Sep 2026): wallet asli trader copyfomo ditemukan dari pencocokan alert ↔ transaksi,
-- lalu dipantau langsung di chain (tanpa menunggu alert copyfomo)
CREATE TABLE IF NOT EXISTS fomo_wallet (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  handle TEXT NOT NULL,
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  hits INTEGER NOT NULL DEFAULT 1,
  bukti TEXT,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  UNIQUE(handle, chain, wallet)
);
CREATE INDEX IF NOT EXISTS idx_fomo_wallet_chain ON fomo_wallet(chain, wallet);

CREATE TABLE IF NOT EXISTS fomo_wallet_tx (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  handle TEXT,
  token_address TEXT NOT NULL,
  tx_hash TEXT NOT NULL UNIQUE,
  block INTEGER,
  ts INTEGER NOT NULL,
  usd REAL,
  alert_pada INTEGER,
  posisi_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_fomo_wallet_tx_tok ON fomo_wallet_tx(chain, token_address, ts);
