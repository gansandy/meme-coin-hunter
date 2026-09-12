-- WALLET HEBAT (user 12 Sep 2026): penilaian ON-CHAIN per handle wallet KOL (fomo_wallet_tx beli terverifikasi) dengan ukuran EARLY —
-- pengganti PnL paper yang mencampur kualitas trader dan exit kita. Diisi ulang tiap hari oleh job wallet-hebat.
CREATE TABLE IF NOT EXISTS wallet_hebat (
  handle TEXT NOT NULL,
  chain TEXT NOT NULL,
  pada INTEGER NOT NULL,
  hari INTEGER NOT NULL,
  n INTEGER NOT NULL,
  hit18 REAL,
  hit2 REAL,
  hit3 REAL,
  early_med REAL,
  mcap_med REAL,
  usd_med REAL,
  inti INTEGER NOT NULL DEFAULT 0,
  terpilih INTEGER NOT NULL DEFAULT 0,
  n_alert INTEGER NOT NULL DEFAULT 0,
  wallet TEXT,
  PRIMARY KEY (handle, chain)
);
