-- PAPER NOID (24 Sep 2026, pemilik: uji 2 hari call CA admin noid grup WA Moonchad; "kalau ga guna ya sampah di buang aja semua").
-- Tiga aturan dikunci sebelum data: n_langsung (beli saat pesan, jual 3×), n_pk20 (≤ 80 % puncak quote dalam 60 dtk, jual 2×),
-- n_p50 (≤ 50 % quote pertama dalam 1 jam, jual 3×). Harga = quote Jupiter nyata; $5/posisi; tanpa SL. Lihat belajar/noidKertas.ts.
CREATE TABLE IF NOT EXISTS noid_kertas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  arm TEXT NOT NULL,
  ca TEXT NOT NULL,
  pada INTEGER NOT NULL,          -- ms, pesan noid diterima bot
  p0 REAL,                        -- USD/token quote beli pertama (patokan n_p50)
  puncak_masuk REAL,              -- puncak quote beli selama jendela masuk (patokan n_pk20)
  status TEXT NOT NULL,           -- pantau | aktif | tutup | tidak_terisi | terputus
  alasan TEXT,
  harga_masuk REAL,               -- USD/token quote beli saat masuk
  q_token_raw TEXT,
  masuk_pada INTEGER,             -- ms
  harga_terakhir REAL,            -- USD/token quote JUAL terakhir
  terakhir_pada INTEGER,          -- ms
  puncak_x REAL,                  -- kelipatan quote jual tertinggi / harga masuk
  harga_keluar REAL,
  keluar_pada INTEGER,
  q_gagal TEXT,
  n_quote INTEGER NOT NULL DEFAULT 0,
  UNIQUE (arm, ca)
);
CREATE INDEX IF NOT EXISTS idx_noid_kertas_status ON noid_kertas (status, terakhir_pada);
