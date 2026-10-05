-- 📈 PERFORMA SINYAL (5 Okt 2026, boss: tampilkan performa scan bot seperti "AWS GMGN Signals" — Called / Peak / Now, tonggak 2×/3×/5×,
-- TOP 10 harian, juga lewat API untuk webapp lain). Satu baris = satu SINYAL: kartu sinyal pertama untuk (chain, CA) dalam 24 jam
-- (belajar/performaSinyal.ts). Harga dipantau DexScreener tiap 30 dtk–5 mnt selama 24 jam; puncak = DUA bacaan berturut (anti lonjakan
-- umpan palsu). Tanpa FK (pelajaran migrasi 138).
CREATE TABLE IF NOT EXISTS sinyal_performa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,                 -- normCa (EVM huruf kecil)
  simbol TEXT,
  jenis TEXT NOT NULL,              -- jenis kartu pertama (early, top_tier, narasi, konfluensi_top, ...)
  jenis_semua TEXT,                 -- JSON array jenis kartu untuk CA ini dalam 24 jam
  kartu_id INTEGER,
  pada INTEGER NOT NULL,            -- waktu sinyal (kartu pertama)
  harga_call REAL,
  mc_call REAL,
  call_dari TEXT,                   -- live (kutipan ≤ 3 mnt sesudah kartu) | lilin5m (isi balik dari lilin GMGN)
  harga_puncak REAL,
  mc_puncak REAL,
  puncak_pada INTEGER,
  harga_kini REAL,
  mc_kini REAL,
  kini_pada INTEGER,
  bacaan_terakhir REAL,             -- harga bacaan sebelumnya (konfirmasi dua bacaan)
  x_puncak REAL,
  x_kini REAL,
  tonggak INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'baru', -- baru | isi_balik | aktif | selesai | tanpa_data
  selesai_pada INTEGER,
  UNIQUE(chain, ca, pada)
);
CREATE INDEX IF NOT EXISTS idx_sinyal_performa_pada ON sinyal_performa(pada DESC);
CREATE INDEX IF NOT EXISTS idx_sinyal_performa_status ON sinyal_performa(status, pada);
CREATE INDEX IF NOT EXISTS idx_sinyal_performa_ca ON sinyal_performa(chain, ca, pada);
CREATE TABLE IF NOT EXISTS sinyal_tonggak (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  performa_id INTEGER NOT NULL,
  pada INTEGER NOT NULL,            -- waktu tonggak tercapai
  kelipatan INTEGER NOT NULL,       -- 2, 3, 5, 10, 20, 50, 100
  x_puncak REAL,
  UNIQUE(performa_id, kelipatan)
);
CREATE INDEX IF NOT EXISTS idx_sinyal_tonggak_pada ON sinyal_tonggak(pada DESC);
