-- Agen fundamental: log SETIAP analisis (universe beku, termasuk yang gagal) + label harga prospektif 24/72 jam (4 Okt 2026, saran Astra
-- 20261004-2023: horizon ditetapkan sebelum melihat hasil; tidak ada quote = status, BUKAN return 0; token mati tetap di sampel).
CREATE TABLE IF NOT EXISTS fundamental_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  versi INTEGER NOT NULL,
  pada INTEGER NOT NULL,              -- ms analisis selesai (waktu kartu tersedia)
  pemicu TEXT NOT NULL,               -- manual | toptier
  jenis TEXT,                         -- jenis pertama dari AI, 'tanpa_ai', atau 'ambigu'
  jenis_semua TEXT,
  harga_awal REAL,
  mc_awal REAL,
  liq_awal REAL,
  n_event INTEGER,
  n_utilitas_jalan INTEGER,
  n_dibuang INTEGER,
  status_sumber TEXT,                 -- JSON {sumber: status}
  harga_24j REAL, status_24 TEXT, dilabel_24 INTEGER,
  harga_72j REAL, status_72 TEXT, dilabel_72 INTEGER
);
CREATE INDEX IF NOT EXISTS idx_fundamental_log_pada ON fundamental_log(pada);
CREATE INDEX IF NOT EXISTS idx_fundamental_log_label24 ON fundamental_log(dilabel_24, pada);
CREATE INDEX IF NOT EXISTS idx_fundamental_log_label72 ON fundamental_log(dilabel_72, pada);
CREATE INDEX IF NOT EXISTS idx_fundamental_log_ca ON fundamental_log(chain, ca);
