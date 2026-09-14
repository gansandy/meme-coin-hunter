-- PROFIT v1 (PM 15 Sep 2026)
-- skor_rug: skor risiko rug per token (konteks 'baru' = saat pertama terlihat, 'live' = saat akan beli live) + label hasil 24 jam untuk kalibrasi.
CREATE TABLE IF NOT EXISTS skor_rug (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL,
  chain TEXT NOT NULL,
  pada INTEGER NOT NULL,
  konteks TEXT NOT NULL,
  skor INTEGER NOT NULL,
  keras INTEGER NOT NULL DEFAULT 0,
  komponen_json TEXT,
  rug24 INTEGER,
  dilabel_pada INTEGER
);
CREATE INDEX IF NOT EXISTS idx_skor_rug_token ON skor_rug(token_id, konteks);
CREATE INDEX IF NOT EXISTS idx_skor_rug_label ON skor_rug(dilabel_pada, pada);
-- gerbang_bayangan: beli live yang DITOLAK gerbang v2 — posisi paper tetap berjalan, hasilnya dibaca laporan PM (apakah gerbang benar).
CREATE TABLE IF NOT EXISTS gerbang_bayangan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,
  position_id INTEGER,
  chain TEXT NOT NULL,
  token_id INTEGER,
  symbol TEXT,
  varian TEXT,
  trader TEXT,
  alasan TEXT NOT NULL,
  skor_rug INTEGER
);
CREATE INDEX IF NOT EXISTS idx_gerbang_bayangan_pada ON gerbang_bayangan(pada);
