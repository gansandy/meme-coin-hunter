-- 10 Sep 2026 — Wallet Memory (rencana cari-runner §6): deret per wallet×token, profil edge, validasi trader inti
CREATE TABLE IF NOT EXISTS wallet_token (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  ca TEXT NOT NULL,
  token_id INTEGER,
  handle TEXT,
  sumber TEXT,
  sumber_json TEXT,
  masuk_ts INTEGER,
  harga_masuk REAL,
  mcap_masuk REAL,
  usd_masuk REAL,
  menit_setelah_pair REAL,
  n_beli INTEGER NOT NULL DEFAULT 0,
  n_jual INTEGER NOT NULL DEFAULT 0,
  usd_keluar REAL,
  keluar_ts INTEGER,
  harga_keluar REAL,
  puncak24 REAL,
  lari24 REAL,
  roi REAL,
  runner INTEGER,
  menang INTEGER,
  masih_pegang INTEGER,
  status TEXT NOT NULL DEFAULT 'menunggu',
  dinilai_pada INTEGER,
  diperbarui INTEGER NOT NULL,
  PRIMARY KEY (chain, wallet, ca)
);
CREATE INDEX IF NOT EXISTS idx_wt_wallet ON wallet_token(chain, wallet, masuk_ts DESC);
CREATE INDEX IF NOT EXISTS idx_wt_ca ON wallet_token(ca);
CREATE INDEX IF NOT EXISTS idx_wt_status ON wallet_token(status, masuk_ts);
CREATE INDEX IF NOT EXISTS idx_wt_handle ON wallet_token(handle);

CREATE TABLE IF NOT EXISTS wallet_profil (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  handle TEXT,
  n_token INTEGER NOT NULL DEFAULT 0,
  n_dinilai INTEGER NOT NULL DEFAULT 0,
  n_runner INTEGER NOT NULL DEFAULT 0,
  n_menang INTEGER NOT NULL DEFAULT 0,
  hit_rate REAL,
  hit_runner REAL,
  roi_median REAL,
  roi_p25 REAL,
  konsentrasi_untung REAL,
  entry_mcap_median REAL,
  entry_menit_median REAL,
  hold_median_menit REAL,
  exit_style TEXT,
  spray_index REAL,
  skor_edge REAL,
  tier TEXT,
  sumber_json TEXT,
  catatan TEXT,
  diperbarui INTEGER NOT NULL,
  PRIMARY KEY (chain, wallet)
);
CREATE INDEX IF NOT EXISTS idx_wp_tier ON wallet_profil(chain, tier, skor_edge DESC);
CREATE INDEX IF NOT EXISTS idx_wp_handle ON wallet_profil(handle);

CREATE TABLE IF NOT EXISTS trader_validasi (
  handle TEXT PRIMARY KEY,
  jendela_hari INTEGER NOT NULL DEFAULT 7,
  n_beli INTEGER NOT NULL DEFAULT 0,
  n_dinilai INTEGER NOT NULL DEFAULT 0,
  n_tp1 INTEGER NOT NULL DEFAULT 0,
  n_runner INTEGER NOT NULL DEFAULT 0,
  hit_tp1 REAL,
  hit_runner REAL,
  lari_median REAL,
  baseline30_hit_tp1 REAL,
  peringatan INTEGER NOT NULL DEFAULT 0,
  diperbarui INTEGER NOT NULL
);
