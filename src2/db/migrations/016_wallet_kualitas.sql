-- MESIN WALLET FOMO (kerangka user 4 Sep 2026 04:40): 999 wallet Fomo → saringan historis
-- (PnL, jumlah trade, volume) → efisiensi (PnL/trade, PnL/volume) → sampel minimum → mutu:
-- CORE (10–15) / EXPERIMENTAL (10–30). Statistik dari GMGN wallet_stats per chain.
CREATE TABLE IF NOT EXISTS wallet_kualitas (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  handle TEXT,
  tier TEXT NOT NULL,              -- core | experimental | tolak
  skor REAL,                       -- skor efisiensi gabungan
  alasan TEXT,
  stats_json TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (chain, wallet)
);
-- Checklist perilaku per pembelian (early? ukuran? likuiditas? menambah/distribusi? konfirmasi? struktur?)
ALTER TABLE kol_alert ADD COLUMN perilaku_json TEXT;
