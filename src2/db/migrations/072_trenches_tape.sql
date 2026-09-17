-- KOLEKTOR PASIF trenches (17 Sep 2026, docs/riset/trenches-arc-bsc.md): circletrenches.com (Arc, chain_id 5042)
-- dan bsctrenches.com (BSC, 56) adalah kembar persis rhtrenches.com — satu basis kode, 147 wallet KOL fomo.family
-- yang SAMA di kedua chain. Diisi collectors/trenchesTape.ts dari WebSocket wss://<host>/ws ({type:"fills"}) dengan
-- cadangan GET /api/tape?limit=60 bila WS putus.
--
-- Skema = rh_tape (migrasi 040) + empat kolom yang hanya ada di situs kembar ini:
--   priced     "cash_leg" (kaki stabil nyata) vs perkiraan dari price feed — kualitas angka usd
--   two_sided  fill punya kedua kaki di satu tx
--   followers  pengikut handle di fomo.family (INFO, bukan gerbang)
--   flags      label situs: planted / gifted / airdropped / transferred / honeypot / drained / spam / spoofed
--              — "not a real buy" menurut MEREKA. Disimpan sebagai INFO saja; ini data pihak ketiga yang belum
--              kita audit silang dengan arc_swap, jadi TIDAK boleh dipakai sebagai gerbang beli/jual.
-- funding/payer (siapa mendanai wallet) juga INFO.
CREATE TABLE IF NOT EXISTS arc_tape (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  id_sumber TEXT NOT NULL UNIQUE,       -- field "id" situs (dedup utama)
  ts_ms INTEGER NOT NULL,               -- field "ts" (detik) × 1000
  tx TEXT,
  side TEXT,                            -- buy | sell
  usd REAL,
  amount REAL,
  price REAL,
  handle TEXT,
  followers INTEGER,
  wallet TEXT,
  token TEXT,
  symbol TEXT,
  chain TEXT NOT NULL DEFAULT 'arc',
  mcap REAL,
  liquidity REAL,
  pair_created_at INTEGER,              -- ms
  new_position INTEGER,
  is_stock INTEGER,
  block INTEGER,
  priced TEXT,
  two_sided INTEGER,
  funding TEXT,
  payer TEXT,
  flags TEXT,                           -- JSON array label situs (INFO)
  json_mentah TEXT,
  diterima_pada INTEGER NOT NULL        -- ms saat pesan sampai ke bot (diterima_pada - ts_ms = jeda deteksi)
);
CREATE INDEX IF NOT EXISTS idx_arc_tape_ts ON arc_tape(ts_ms DESC);
CREATE INDEX IF NOT EXISTS idx_arc_tape_handle_token ON arc_tape(handle, token);
CREATE INDEX IF NOT EXISTS idx_arc_tape_tx ON arc_tape(tx);
CREATE INDEX IF NOT EXISTS idx_arc_tape_wallet ON arc_tape(wallet, ts_ms DESC);

CREATE TABLE IF NOT EXISTS bsc_tape (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  id_sumber TEXT NOT NULL UNIQUE,
  ts_ms INTEGER NOT NULL,
  tx TEXT,
  side TEXT,
  usd REAL,
  amount REAL,
  price REAL,
  handle TEXT,
  followers INTEGER,
  wallet TEXT,
  token TEXT,
  symbol TEXT,
  chain TEXT NOT NULL DEFAULT 'bsc',
  mcap REAL,
  liquidity REAL,
  pair_created_at INTEGER,
  new_position INTEGER,
  is_stock INTEGER,
  block INTEGER,
  priced TEXT,
  two_sided INTEGER,
  funding TEXT,
  payer TEXT,
  flags TEXT,
  json_mentah TEXT,
  diterima_pada INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bsc_tape_ts ON bsc_tape(ts_ms DESC);
CREATE INDEX IF NOT EXISTS idx_bsc_tape_handle_token ON bsc_tape(handle, token);
CREATE INDEX IF NOT EXISTS idx_bsc_tape_tx ON bsc_tape(tx);
CREATE INDEX IF NOT EXISTS idx_bsc_tape_wallet ON bsc_tape(wallet, ts_ms DESC);
