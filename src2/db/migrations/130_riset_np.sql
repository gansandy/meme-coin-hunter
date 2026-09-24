-- RISET NEW PAIR (24 Sep 2026, pemilik: "dari new pair bisa dilakukan research … narasi yang sedang jalan"; PM: radar + riset Claude 30 mnt).
-- riset_np: kandidat token Solana hidup (GMGN rank 1 jam) dengan data AS-OF saat pertama terlihat + putusan riset Claude terakhir.
-- riset_np_putusan: riwayat SEMUA putusan (putusan pertama = buta terhadap hasil, dipakai evaluasi).
-- riset_np_kertas: paper $5 tiga arm — np_mek (sampel lolos gerbang, tanpa riset), np_bayang (SEMUA kandidat yang diriset, masuk saat
-- putusan pertama apa pun isinya = pembanding seleksi), np_riset (hanya ENTRY/LIMIT Claude).
CREATE TABLE IF NOT EXISTS riset_np (
  ca TEXT PRIMARY KEY,
  symbol TEXT,
  name TEXT,
  pertama_pada INTEGER NOT NULL,   -- ms, pertama terlihat radar
  dibuat_pada INTEGER,             -- ms, creation_timestamp token
  mc REAL, vol1h REAL, holders INTEGER, top10 REAL, bundler REAL, rug REAL,
  sniper INTEGER, smart INTEGER, renowned INTEGER, dev_hold REAL, tw_token_count INTEGER,
  twitter TEXT, website TEXT, telegram TEXT, launchpad TEXT, creator TEXT,
  gerbang_lolos INTEGER NOT NULL,
  gerbang_alasan TEXT,
  skor REAL,
  status TEXT NOT NULL,            -- antri | diriset | dilewati
  mek TEXT,                        -- nasib arm mekanis: NULL (gagal gerbang) | luar_sampel | batas | masuk | quote_gagal
  didaftar_pada INTEGER,           -- ms, pertama kali ditampilkan ke sesi riset (penyebut riset)
  n_didaftar INTEGER NOT NULL DEFAULT 0,
  putusan TEXT,                    -- putusan TERAKHIR: ENTRY | LIMIT | PANTAU | HINDARI | KELUAR
  putusan_pada INTEGER,
  putusan_skor REAL,
  thesis TEXT,
  invalidasi TEXT,
  sumber_json TEXT,
  mentah_json TEXT,                -- subset kolom GMGN mentah saat pertama terlihat
  supply REAL,                     -- mc ÷ harga saat pertama terlihat (konversi level MC → harga untuk LIMIT)
  limit_mc REAL,                   -- putusan LIMIT: beli bila MC ≤ level ini
  limit_sampai INTEGER,            -- ms, batas berlaku LIMIT
  limit_cek_pada INTEGER           -- ms, cek quote LIMIT terakhir (anggaran quote bergilir)
);
CREATE INDEX IF NOT EXISTS idx_riset_np_status ON riset_np (status, pertama_pada);
CREATE INDEX IF NOT EXISTS idx_riset_np_putusan ON riset_np (putusan, putusan_pada) WHERE putusan IS NOT NULL;

CREATE TABLE IF NOT EXISTS riset_np_putusan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ca TEXT NOT NULL,
  putusan TEXT NOT NULL,
  pada INTEGER NOT NULL,
  skor REAL,
  thesis TEXT,
  invalidasi TEXT,
  sumber_json TEXT,
  limit_mc REAL,
  limit_sampai INTEGER
);
CREATE INDEX IF NOT EXISTS idx_riset_np_putusan_ca ON riset_np_putusan (ca, pada);

CREATE TABLE IF NOT EXISTS riset_np_kertas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  arm TEXT NOT NULL,               -- np_mek | np_bayang | np_riset
  ca TEXT NOT NULL,
  pada INTEGER NOT NULL,           -- ms, sinyal (radar / putusan) = kunci putusan
  putusan_awal TEXT,               -- np_bayang: putusan pertama Claude untuk token ini
  status TEXT NOT NULL,            -- aktif | tutup | tidak_terisi
  alasan TEXT,
  harga_masuk REAL,
  q_token_raw TEXT,
  masuk_pada INTEGER,
  tahap INTEGER NOT NULL DEFAULT 0, -- 0 belum TP · 1 sesudah TP 2× · 2 sesudah TP 4×
  sisa REAL NOT NULL DEFAULT 1,    -- porsi posisi yang masih dipegang
  realisasi REAL NOT NULL DEFAULT 0, -- Σ porsi terjual × kelipatan
  n_jual INTEGER NOT NULL DEFAULT 0,
  puncak_x REAL,
  harga_terakhir REAL,
  terakhir_pada INTEGER,           -- ms, percobaan quote terakhir
  sukses_pada INTEGER,             -- ms, quote jual sukses terakhir
  gagal_sejak INTEGER,             -- ms, awal deret gagal "tanpa rute" (rug) — NULL bila quote terakhir sukses
  keluar_pada INTEGER,
  q_gagal TEXT,
  UNIQUE (arm, ca, pada)
);
CREATE INDEX IF NOT EXISTS idx_riset_np_kertas_status ON riset_np_kertas (status, terakhir_pada);
CREATE INDEX IF NOT EXISTS idx_riset_np_kertas_ca ON riset_np_kertas (ca, arm);
