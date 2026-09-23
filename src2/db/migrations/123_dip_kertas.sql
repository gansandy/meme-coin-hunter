-- Paper conv_d70 (24 Sep 2026): konfluensi KOL ke-2 ≤ 24 j → tunggu koreksi 70 % dari puncak → jual 1,5× (docs/riset/D70-paper-beku.md)
CREATE TABLE IF NOT EXISTS dip_kertas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ca TEXT NOT NULL,
  chain TEXT NOT NULL,
  pada INTEGER NOT NULL,          -- ms: alert KOL ke-2 (sinyal)
  handle TEXT,                    -- KOL ke-2
  mc_sinyal REAL,
  status TEXT NOT NULL,           -- pantau | aktif | tutup | kedaluwarsa | tidak_terisi
  puncak REAL,                    -- high tertinggi lilin 15 mnt sesudah sinyal (sebelum masuk)
  dinilai_sampai INTEGER,         -- detik: ts lilin terakhir yang sudah diproses
  masuk_ts INTEGER, harga_masuk REAL,
  keluar_ts INTEGER, harga_keluar REAL, alasan_keluar TEXT,   -- tp | hari7
  harga_terakhir REAL,
  q_roundtrip_pct REAL,           -- quote Jupiter $5 saat masuk (bukti eksekusi)
  UNIQUE (chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_dip_kertas_status ON dip_kertas (status, dinilai_sampai);
