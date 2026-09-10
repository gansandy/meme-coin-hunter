-- Runner Engine (10 Sep 2026, docs/RENCANA-RUNNER-ENGINE.md bagian A, PDF Mage "Runner Detection"):
-- skor & state per menit untuk tiap posisi F4R terbuka (dan varian lain bila uji.f4r.catatVarian diisi).
-- Diisi job runner-state (60 dtk) dari mikro_token / token_snapshots / holder_snapshots — DB saja, tanpa RPC.
CREATE TABLE IF NOT EXISTS runner_state (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  position_id INTEGER NOT NULL,
  token_id INTEGER NOT NULL,
  varian TEXT,
  ts INTEGER NOT NULL,
  harga REAL,
  skor REAL,
  state TEXT,
  absorpsi REAL,
  struktur REAL,
  likuiditas REAL,
  smart REAL,
  pembeli REAL,
  volume REAL,
  net5_usd REAL,
  net15_usd REAL,
  d5_pct REAL,
  d15_pct REAL,
  liq_tren_pct REAL,
  swing_low REAL,
  higher_low INTEGER,
  sl_struktural REAL,
  detail_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_runner_state_pos_ts ON runner_state (position_id, ts);
