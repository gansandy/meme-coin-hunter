-- KAWANAN DOMPET BAGUS + UJI GAYA MASUK (24 Sep 2026, keputusan PM). Paper saja; lihat src2/belajar/kawananDompet.ts.
CREATE TABLE IF NOT EXISTS kawanan_sinyal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  chain TEXT NOT NULL,
  ts INTEGER NOT NULL,          -- ms: beli wallet bagus ke-N (sinyal terbentuk)
  harga REAL,                   -- harga saat sinyal (harga deteksi wallet ke-N)
  anggota TEXT,                 -- label wallet, dipisah koma
  dibuat INTEGER NOT NULL,
  selesai INTEGER NOT NULL DEFAULT 0,
  UNIQUE (chain, token)
);
CREATE INDEX IF NOT EXISTS idx_kawanan_sinyal_ts ON kawanan_sinyal(selesai, ts);
CREATE TABLE IF NOT EXISTS kawanan_hasil (
  sinyal_id INTEGER NOT NULL,
  gaya TEXT NOT NULL,           -- kejar | pb15 | pb25
  masuk INTEGER NOT NULL,
  harga_masuk REAL,
  ts_masuk INTEGER,
  hasil_x REAL,                 -- nilai per 1 modal SETELAH biaya
  alasan TEXT,
  selesai INTEGER NOT NULL DEFAULT 0,
  dinilai INTEGER,
  PRIMARY KEY (sinyal_id, gaya)
);
