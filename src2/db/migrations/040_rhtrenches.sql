-- KOLEKTOR PASIF rhtrenches.com (10 Sep 2026): "live fomo.family trader tape" chain Robinhood (id 4663).
-- Diisi collectors/rhtrenches.ts dari WebSocket /ws (pesan {type:"fills", data:[...]}) atau cadangan GET /api/tape.
-- Tidak dipakai keputusan beli/jual; bahan banding latensi vs alert copyfomo & verifikasi alamat wallet trader.
-- Nomor 040 disengaja (agen lain memakai 022+ bersamaan).
CREATE TABLE IF NOT EXISTS rh_tape (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  id_sumber TEXT NOT NULL UNIQUE,       -- field "id" rhtrenches (dedup utama)
  ts_ms INTEGER NOT NULL,               -- field "ts" (detik) × 1000
  tx TEXT,
  side TEXT,                            -- buy | sell
  usd REAL,
  amount REAL,
  price REAL,
  handle TEXT,
  wallet TEXT,
  token TEXT,
  symbol TEXT,
  chain TEXT NOT NULL DEFAULT 'robinhood',
  mcap REAL,
  liquidity REAL,
  pair_created_at INTEGER,              -- ms
  new_position INTEGER,
  is_stock INTEGER,
  json_mentah TEXT,
  diterima_pada INTEGER NOT NULL        -- ms, saat pesan sampai ke bot (diterima_pada - ts_ms = jeda deteksi)
);
CREATE INDEX IF NOT EXISTS idx_rh_tape_ts ON rh_tape(ts_ms DESC);
CREATE INDEX IF NOT EXISTS idx_rh_tape_handle_token ON rh_tape(handle, token);
CREATE INDEX IF NOT EXISTS idx_rh_tape_tx ON rh_tape(tx);
-- Daftar trader yang diindeks rhtrenches (/api/traders), disegarkan tiap rhtrenches.simpanTraderJam jam.
CREATE TABLE IF NOT EXISTS rh_trader (
  address TEXT PRIMARY KEY,
  handle TEXT,
  followers INTEGER,
  state TEXT,
  active INTEGER,
  net_pnl REAL,
  win_rate REAL,
  fills INTEGER,
  last_ts INTEGER,                      -- ms
  json_mentah TEXT,
  diperbarui_pada INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rh_trader_handle ON rh_trader(handle);
