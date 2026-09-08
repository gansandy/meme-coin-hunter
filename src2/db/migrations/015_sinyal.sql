-- BUKU SINYAL (kerangka user 4 Sep 2026: "save all the signals that have ever appeared …
-- Market Memory + Decision System"). Semua sinyal dari semua sumber dicatat SEKALI di sini
-- dengan kondisi token saat itu, lalu diberi label hasil sesudahnya (1/6/24 jam) dari snapshot.
-- Dari sini: papan mutu per sumber, "pola ini pernah muncul sebelum X terbang", dan uji
-- "apakah sudah terlambat".
CREATE TABLE IF NOT EXISTS sinyal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,
  token_id INTEGER NOT NULL,
  sumber TEXT NOT NULL,          -- runner | hood:<kind> | fomo-alert | gmgn-signal | proposal | uji:<kode> | telegram | …
  kekuatan REAL,                 -- skor / ukuran / nilai sinyal
  detail TEXT,
  harga REAL,
  mcap_usd REAL,
  liq_usd REAL,
  umur_menit REAL,
  fase TEXT,                     -- fase token saat sinyal: tidak_biasa | akselerasi | terkonfirmasi | dieksekusi
  terlambat INTEGER,             -- 1 bila cek "sudah terlambat" menyala saat sinyal
  hasil_1j REAL,                 -- harga +1 jam / harga saat sinyal
  hasil_6j REAL,
  hasil_24j REAL,
  maks_6j REAL,                  -- puncak dalam 6 jam / harga saat sinyal
  min_6j REAL,
  dilabel_pada INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sinyal_token ON sinyal(token_id, pada);
CREATE INDEX IF NOT EXISTS idx_sinyal_pada ON sinyal(pada DESC);
CREATE INDEX IF NOT EXISTS idx_sinyal_sumber ON sinyal(sumber);
