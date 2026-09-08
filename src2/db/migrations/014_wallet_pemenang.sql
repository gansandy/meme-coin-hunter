-- WALLET PEMENANG (strategi X, arahan user 4 Sep 2026 dini hari): wallet yang masuk awal
-- di pair TERBARU yang naik kencang (≥ 2000%), untung, dan masih memegang / menjual untung —
-- "bandarmology dari pemenang coin naik kencang yang waktunya terdekat".
CREATE TABLE IF NOT EXISTS wallet_pemenang (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  hits INTEGER NOT NULL,           -- berapa pemenang ≥ kaliMin yang dia masuki awal
  kali_maks REAL,                  -- kenaikan terbesar di antara pemenangnya
  tokens_json TEXT,                -- [{id, symbol, x, masukMenit, mcapMasuk, untung}]
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (chain, wallet)
);
