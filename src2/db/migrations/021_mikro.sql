-- Mikrostruktur per token per menit (bahan Runner Engine / F4R, docs/RENCANA-RUNNER-ENGINE.md).
-- Diisi loop pasif mikroPosisi.ts dari event Transfer token di RPC publik; tidak dipakai keputusan beli/jual (belum).
CREATE TABLE IF NOT EXISTS mikro_token (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  blok_dari INTEGER,
  blok_sampai INTEGER,
  harga REAL,
  sumber_harga TEXT,
  liq_usd REAL,
  holders INTEGER,
  beli_usd REAL,
  jual_usd REAL,
  n_beli INTEGER,
  n_jual INTEGER,
  pembeli_unik INTEGER,
  pembeli_baru INTEGER,
  pembeli_ulang INTEGER,
  penjual_unik INTEGER,
  beli_maks_usd REAL,
  jual_maks_usd REAL,
  n_transfer INTEGER,
  vault TEXT
);
CREATE INDEX IF NOT EXISTS idx_mikro_token_ts ON mikro_token (token_id, ts);
CREATE TABLE IF NOT EXISTS mikro_wallet (
  token_id INTEGER NOT NULL,
  wallet TEXT NOT NULL,
  n_beli INTEGER NOT NULL DEFAULT 0,
  usd_beli REAL NOT NULL DEFAULT 0,
  n_jual INTEGER NOT NULL DEFAULT 0,
  usd_jual REAL NOT NULL DEFAULT 0,
  first_ts INTEGER,
  last_ts INTEGER,
  PRIMARY KEY (token_id, wallet)
);
