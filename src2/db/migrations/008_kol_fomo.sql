-- KOL / wallet bagus dari Fomo (lewat tape fomoscope) — arahan user 3 Sep 2026:
-- kumpulkan wallet yang banyak diikuti orang, simpan rekam jejaknya, dan beri alert
-- saat mereka mengambil posisi, supaya jadi acuan (dan bahan copy-trade).

CREATE TABLE IF NOT EXISTS kol_fomo (
  trader_id TEXT PRIMARY KEY,
  handle TEXT,
  display_name TEXT,
  chain TEXT NOT NULL DEFAULT 'solana',
  wallet TEXT,
  followers INTEGER NOT NULL DEFAULT 0,
  pnl_7d_usd REAL,
  pnl_30d_usd REAL,
  rank_7d INTEGER,
  rank_30d INTEGER,
  win_rate REAL,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  aktif INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_kol_fomo_followers ON kol_fomo(followers DESC);
CREATE INDEX IF NOT EXISTS idx_kol_fomo_wallet ON kol_fomo(chain, wallet);

-- Tape: beli/jual/thesis semua trader yang terekam (bukan hanya KOL) — bahan mengukur
-- KOL mana yang call-nya benar-benar profit.
CREATE TABLE IF NOT EXISTS kol_fomo_events (
  id TEXT PRIMARY KEY,
  trader_id TEXT NOT NULL,
  handle TEXT,
  type TEXT NOT NULL,
  chain TEXT NOT NULL,
  token_address TEXT NOT NULL,
  ticker TEXT,
  usd_value REAL,
  mcap_usd REAL,
  price_usd REAL,
  is_first_buy INTEGER,
  occurred_at INTEGER NOT NULL,
  captured_at INTEGER,
  payload_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_kfe_occurred ON kol_fomo_events(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_kfe_trader ON kol_fomo_events(trader_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_kfe_token ON kol_fomo_events(chain, token_address, occurred_at DESC);
