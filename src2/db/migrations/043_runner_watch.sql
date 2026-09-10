-- 10 Sep 2026 — Runner State Machine PRE-ENTRY (rencana cari-runner §1 & §3)
CREATE TABLE IF NOT EXISTS mikro_watch (
  token_id INTEGER PRIMARY KEY,
  chain TEXT NOT NULL,
  tier INTEGER NOT NULL DEFAULT 4,
  sumber_json TEXT,
  prioritas REAL NOT NULL DEFAULT 0,
  masuk_pada INTEGER NOT NULL,
  diperbarui_pada INTEGER NOT NULL,
  keluar_pada INTEGER,
  alasan_keluar TEXT,
  state_pra TEXT NOT NULL DEFAULT 'WATCH',
  skor_terakhir REAL
);
CREATE INDEX IF NOT EXISTS idx_mikro_watch_chain ON mikro_watch(chain, keluar_pada, prioritas DESC);

CREATE TABLE IF NOT EXISTS runner_state_token (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL,
  chain TEXT NOT NULL,
  ts INTEGER NOT NULL,
  harga REAL,
  skor_masuk REAL,
  skor_runner REAL,
  state_pra TEXT,
  akselerasi_d5 REAL,
  akselerasi_d15 REAL,
  komponen_json TEXT,
  net5_usd REAL,
  net15_usd REAL,
  d15_pct REAL,
  liq_tren_pct REAL,
  swing_low REAL,
  higher_low REAL,
  reclaim INTEGER,
  breakdown INTEGER,
  menit_data INTEGER
);
CREATE INDEX IF NOT EXISTS idx_rst_token_ts ON runner_state_token(token_id, ts);
CREATE INDEX IF NOT EXISTS idx_rst_ts ON runner_state_token(ts);

CREATE TABLE IF NOT EXISTS runner_kandidat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL,
  chain TEXT NOT NULL,
  symbol TEXT,
  dinilai_pada INTEGER NOT NULL,
  state_dari TEXT,
  state_ke TEXT,
  skor REAL,
  skor_15m_lalu REAL,
  akselerasi REAL,
  harga REAL,
  mcap REAL,
  liq REAL,
  holder INTEGER,
  komponen_json TEXT,
  alasan_json TEXT,
  tier INTEGER,
  sumber_json TEXT,
  status TEXT NOT NULL DEFAULT 'kandidat',
  position_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_rk_token ON runner_kandidat(token_id, dinilai_pada);
CREATE INDEX IF NOT EXISTS idx_rk_pada ON runner_kandidat(dinilai_pada);

CREATE TABLE IF NOT EXISTS runner_baseline (
  chain TEXT NOT NULL,
  bucket TEXT NOT NULL,
  metrik TEXT NOT NULL,
  p10 REAL, p25 REAL, p50 REAL, p75 REAL, p90 REAL,
  n INTEGER NOT NULL DEFAULT 0,
  dihitung_pada INTEGER NOT NULL,
  PRIMARY KEY (chain, bucket, metrik)
);
