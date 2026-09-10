-- VARIAN M — "McLaren entry" (10 Sep 2026, dikonfirmasi user dari tweet Ariesman/SMI soal $ASTEROID):
-- second-wave entry pada token yang PERNAH lari besar lalu turun 80–90% berhari-hari (candle 4 jam) dan
-- kembali ke ZONA DASAR pra-lari yang sudah diuji beberapa kali sebagai support. Pemindai belajar/mclaren.ts
-- (DB saja: tokens + token_snapshots, tanpa RPC) mencatat tiap kandidat yang lolos saringan di sini
-- (status 'kandidat' = lolos tapi belum masuk, 'masuk' = posisi paper M dibuka) supaya bisa diaudit/backtest.
CREATE TABLE IF NOT EXISTS mclaren_kandidat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL,
  chain TEXT,
  symbol TEXT,
  dinilai_pada INTEGER NOT NULL,   -- epoch ms UTC saat penilaian
  ath_mcap REAL,
  ath_pada INTEGER,
  mcap_kini REAL,
  harga_kini REAL,
  drawdown_pct REAL,               -- (1 − mcap_kini/ath_mcap) × 100
  zona_bawah REAL,                 -- harga: low jendela pra-lari
  zona_atas REAL,                  -- harga: high jendela pra-lari
  sentuhan INTEGER,                -- berapa kali harga (4h) kembali ke band sejak ATH
  umur_hari REAL,
  liq_usd REAL,
  holder_kini INTEGER,
  holder_puncak INTEGER,
  vol1h REAL,
  skor REAL,
  alasan_json TEXT,                -- rincian komponen skor & saringan
  status TEXT NOT NULL DEFAULT 'kandidat',  -- kandidat | masuk
  position_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_mclaren_kandidat_token_ts ON mclaren_kandidat (token_id, dinilai_pada);
CREATE INDEX IF NOT EXISTS idx_mclaren_kandidat_ts ON mclaren_kandidat (dinilai_pada);
