-- VARIAN LIVE TJ — TANGGA KOL Lord Jewawut dengan uang nyata (25 Sep 2026). SAKLAR BAKU MATI (tanggaLive.aktif).
-- Modul src2/dagang/liveTj.ts; uji src2/alat/uji-tangga-live.ts. HANYA CREATE (tidak ada DROP/ALTER tabel lain).
--
-- tangga_live: satu baris per (tangga_kol.id, level). UNIQUE (tangga_id, level) = kunci idempoten "maks 1 beli per level":
-- INSERT OR IGNORE sebelum efek apa pun; hanya pemenang klaim yang boleh memanggil beli live. Status TUTUP = level tidak
-- boleh dibeli lagi (posisi sudah keluar di 3× / keluar manual).
CREATE TABLE IF NOT EXISTS tangga_live (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tangga_id INTEGER NOT NULL,         -- tangga_kol.id
  level INTEGER NOT NULL,             -- 0..2 (indeks level_mc)
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  simbol TEXT,
  level_mc REAL,                      -- MC level (USD)
  porsi REAL,                         -- bobot level (mis. 0,1 / 0,2 / 0,7)
  usd REAL,                           -- modal yang diminta = modalTjUsd × porsi
  isi_pada INTEGER,                   -- ms level terisi di paper (tangga_kol.terisi[level].pada)
  isi_mc REAL,                        -- MC saat level terisi di paper
  pada INTEGER NOT NULL,              -- ms klaim
  status TEXT NOT NULL,               -- KLAIM | BELI | LEWAT | GAGAL | PERLU_CEK | SIMULASI | TUTUP
  alasan TEXT,
  mc_eksekusi REAL,                   -- MC dibaca tepat sebelum beli (anti-kejar)
  live_position_id INTEGER,           -- live_positions.id (satu posisi per token; level 2–3 menambah ke posisi yang sama)
  UNIQUE (tangga_id, level)
);
CREATE INDEX IF NOT EXISTS idx_tangga_live_token ON tangga_live(chain, ca);
CREATE INDEX IF NOT EXISTS idx_tangga_live_status ON tangga_live(status);
CREATE INDEX IF NOT EXISTS idx_tangga_live_lp ON tangga_live(live_position_id);

-- Kunci per token lintas proses (bot job live-tj ↔ CLI tangga-kol.ts keluar --langsung): beli level dan jual tidak boleh
-- berjalan bersamaan untuk token yang sama. Diambil dengan UPSERT bersyarat (sampai < sekarang = kunci basi boleh direbut).
CREATE TABLE IF NOT EXISTS tangga_live_kunci (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  pemilik TEXT NOT NULL,
  sampai INTEGER NOT NULL,
  PRIMARY KEY (chain, ca)
);
