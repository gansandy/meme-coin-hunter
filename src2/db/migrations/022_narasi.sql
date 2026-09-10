-- Pembaca grup alpha & narasi Telegram (10 Sep 2026, docs/RENCANA-RUNNER-ENGINE.md bagian C butir 1).
-- Pesan dm_pantau dari chat alpha dibaca model NVIDIA (nemotron ringan) → satu baris per pesan.
CREATE TABLE IF NOT EXISTS narasi_pesan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dm_id INTEGER NOT NULL UNIQUE,          -- dm_pantau.id
  pada INTEGER NOT NULL,                  -- waktu pesan asli (epoch ms)
  chat TEXT,                              -- nama chat (bagian sebelum '/' di dm_pantau.dari)
  ca_json TEXT,                           -- alamat LENGKAP hasil gabungan regex + model + resolusi alamat terpotong
  simbol TEXT,
  chain TEXT,
  narasi TEXT,                            -- 1 kalimat
  tema TEXT,                              -- label meta/narasi 2-4 kata, huruf kecil (untuk pengelompokan /narasi)
  jenis TEXT,                             -- call | thesis | news | chatter
  caller TEXT,                            -- caller utama (handle/nama) bila ada
  callers_json TEXT,                      -- semua caller/wallet yang disebut
  sentimen TEXT,                          -- positif | negatif | netral
  model TEXT,
  status TEXT NOT NULL DEFAULT 'ok',      -- ok | gagal (model tidak membalas JSON sahih setelah 1× ulang)
  diproses_pada INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_narasi_pesan_pada ON narasi_pesan(pada DESC);
CREATE INDEX IF NOT EXISTS idx_narasi_pesan_tema ON narasi_pesan(tema);

-- Satu baris per (caller, CA): post pertama caller itu untuk CA tersebut, lalu dinilai "lari" =
-- harga puncak 60 mnt sesudah post / harga saat post (token_snapshots).
CREATE TABLE IF NOT EXISTS caller_ca (
  caller TEXT NOT NULL,
  ca TEXT NOT NULL,
  chain TEXT,
  simbol TEXT,
  chat TEXT,
  dm_id INTEGER,
  pertama_pada INTEGER NOT NULL,
  token_id INTEGER,                       -- NULL = token belum ada di tabel tokens
  harga_post REAL,
  harga_puncak60 REAL,
  lari REAL,                              -- puncak / post; >= 2 dihitung "lari"
  status TEXT NOT NULL DEFAULT 'belum ada', -- belum ada | menunggu | selesai | tanpa data | tidak dikenal
  dinilai_pada INTEGER,
  PRIMARY KEY (caller, ca)
);
CREATE INDEX IF NOT EXISTS idx_caller_ca_status ON caller_ca(status, pertama_pada);

-- Ringkasan per caller, disegarkan tiap tick penilaian.
CREATE TABLE IF NOT EXISTS caller_stat (
  caller TEXT PRIMARY KEY,
  n_ca INTEGER NOT NULL DEFAULT 0,
  n_dinilai INTEGER NOT NULL DEFAULT 0,   -- status selesai (punya harga post & puncak)
  n_lari INTEGER NOT NULL DEFAULT 0,      -- lari >= 2
  n_belum_ada INTEGER NOT NULL DEFAULT 0, -- token tidak/belum ada di tokens
  hit_rate REAL,                          -- n_lari / n_dinilai
  lari_median REAL,
  lari_maks REAL,
  pertama_pada INTEGER,
  terakhir_pada INTEGER,
  diperbarui_pada INTEGER NOT NULL
);
