-- WALLET EMAS (Profit v1 A6, PM 15 Sep 2026): wallet dengan PnL terealisasi terbaik dari tape sendiri (rh_tape Robinhood, wb_tape Solana).
-- Diisi ulang per chain oleh job wallet-emas; dipakai varian paper WE (ikut beli pertama wallet emas).
CREATE TABLE IF NOT EXISTS wallet_emas (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  handle TEXT,
  pada INTEGER NOT NULL,
  peringkat INTEGER NOT NULL,
  n_token INTEGER,
  n_jual INTEGER,
  menang INTEGER,
  realized REAL,
  tanpa_terbaik REAL,
  hold_med_menit REAL,
  beli_med_usd REAL,
  PRIMARY KEY (chain, wallet)
);
