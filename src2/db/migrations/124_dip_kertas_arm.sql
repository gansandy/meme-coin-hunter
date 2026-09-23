-- dip_kertas mendukung beberapa arm beku (24 Sep 2026 ±04:22): d70 (patokan puncak) & s50 (patokan harga sinyal).
-- Tabel baru dipasang 04:16 dan masih kosong → aman dibuat ulang dengan UNIQUE (arm, chain, ca).
DROP TABLE IF EXISTS dip_kertas;
CREATE TABLE dip_kertas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  arm TEXT NOT NULL,              -- d70 | s50
  ca TEXT NOT NULL,
  chain TEXT NOT NULL,
  pada INTEGER NOT NULL,
  handle TEXT,
  mc_sinyal REAL,
  status TEXT NOT NULL,           -- pantau | aktif | tutup | kedaluwarsa | tidak_terisi
  puncak REAL,                    -- d70: high tertinggi sebelum masuk; s50: harga patokan (close lilin pertama ≥ sinyal+120 dtk)
  dinilai_sampai INTEGER,
  masuk_ts INTEGER, harga_masuk REAL,
  keluar_ts INTEGER, harga_keluar REAL, alasan_keluar TEXT,
  harga_terakhir REAL,
  q_roundtrip_pct REAL,
  UNIQUE (arm, chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_dip_kertas_status ON dip_kertas (status, dinilai_sampai);
