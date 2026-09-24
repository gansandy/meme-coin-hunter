-- VARIAN LIVE CV (24 Sep 2026): satu baris per token (chain, ca) yang kartunya CONVICTION sampai ke jalur beli live CV.
-- UNIQUE (chain, ca) = kunci idempoten "maks 1 beli per token": INSERT OR IGNORE sebelum efek apa pun, hanya pemenang klaim
-- yang boleh memanggil beli live. Juga tautan ke kembar paper (uji_kertas grup conv_kartu3x) untuk laporan live vs paper.
CREATE TABLE IF NOT EXISTS live_cv (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  symbol TEXT,
  kartu_pada INTEGER NOT NULL,        -- ms kartu conviction (= uji_kertas.pada kembar paper)
  pada INTEGER NOT NULL,              -- ms klaim
  status TEXT NOT NULL,               -- KLAIM | BELI | LEWAT | GAGAL | PERLU_CEK
  alasan TEXT,
  usd REAL,                           -- modal yang diminta
  live_position_id INTEGER,           -- live_positions.id bila terbeli
  uji_grup TEXT,                      -- grup kembar paper (conv_kartu3x)
  uji_kertas_id INTEGER,              -- uji_kertas.id kembar (diisi begitu baris paper ada)
  UNIQUE (chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_live_cv_status ON live_cv(status);
CREATE INDEX IF NOT EXISTS idx_live_cv_lp ON live_cv(live_position_id);
