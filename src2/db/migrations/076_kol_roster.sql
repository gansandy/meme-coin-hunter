-- DAFTAR KOL VALID (17 Sep 2026, perintah pemilik: "influencer-influencer kripto yang valid kamu harus punya
-- Twitter-nya"). Roster ini menjawab satu pertanyaan saja: SIAPA yang boleh kita dengarkan di X, dan atas dasar
-- angka apa. Validasi = REKAM JEJAK CALL, bukan jumlah follower (follower sudah ada di kol_fomo dan terbukti
-- tidak memprediksi apa pun — lihat docs/riset/kol-roster.md).
--
-- SUMBER HANDLE X (tanpa login, tanpa X API berbayar):
--   fomoscan  = field "twitter" di halaman publik fomoscan.sh/<handle> → tautan x.com/<h> RESMI milik profil Fomo
--   fomo      = handle Fomo dipakai apa adanya sebagai dugaan handle X (fomo.family memang mendaftar lewat X);
--               statusnya "diduga" sampai RSS X-nya benar-benar terbaca (x_sebut) → lalu naik jadi terkonfirmasi
--   pemilik   = disebut langsung oleh pemilik bot
--   x_sebut   = paling sering di-mention/di-RT di timeline yang sudah kita baca 48 jam
--   leaderboard = papan publik fomo.family / 985monitor (sumber_china), rhtrenches
--
-- TABEL INI PENGUMPUL + PENILAI. Tidak membuka posisi, tidak mengirim kartu (kartu 📣 posting baru adalah tugas
-- modul kolCall). Sejalan dengan catatan "jangan tambah aturan dulu": ini daftar & rapor, bukan saringan baru.
CREATE TABLE IF NOT EXISTS kol_roster (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  handle_x TEXT NOT NULL,             -- handle X huruf kecil tanpa '@' (kunci roster)
  handle_fomo TEXT,                   -- handle copyfomo/fomo.family bila sama orangnya
  wallet_json TEXT NOT NULL DEFAULT '{}',  -- {"bsc":"0x…","solana":"…"} dari fomo_wallet
  chain TEXT,                         -- chain fokus (chain dengan wallet/alert terbanyak)
  sumber TEXT NOT NULL,               -- 'fomoscan' | 'fomo' | 'pemilik' | 'x_sebut' | 'leaderboard' (bisa gabungan, dipisah '+')
  x_terkonfirmasi INTEGER NOT NULL DEFAULT 0,  -- 1 = tautan x.com resmi (fomoscan) ATAU timeline X-nya sudah terbaca
  -- === penilaian CALL di X (jalur x_sebut → harga kita) ===
  n_call INTEGER NOT NULL DEFAULT 0,       -- call terverifikasi: ada CA/ticker yang cocok token kita DAN ada harga saat posting
  hit24 REAL,                              -- bagian call yang mencapai ≥2× harga saat posting dalam 24 jam
  hit72 REAL,                              -- idem, 72 jam
  rug7 REAL,                               -- bagian call yang jatuh ≥90 % dalam 7 hari
  puncak_med REAL,                         -- median (puncak 24 jam ÷ harga saat posting)
  n_zona INTEGER NOT NULL DEFAULT 0,       -- call yang menyebut zona/rencana harga
  n_zona_sentuh INTEGER NOT NULL DEFAULT 0,-- di antaranya yang zonanya benar-benar tersentuh
  -- === JENIS MAIN (perintah pemilik 17 Sep 2026: "tidak selalu berminggu-minggu seperti ARGUS; di proyek
  --     harian pun ada — beda mcap beda proyek"). Dipakai untuk MENILAI DI HORIZONNYA SENDIRI: KOL harian
  --     dinilai pada 24 jam, KOL mingguan pada 7 hari. Menilai KOL harian dengan jendela 7 hari membuat
  --     call-nya terlihat hebat (puncak apa pun akhirnya lewat), dan sebaliknya membuat KOL mingguan
  --     terlihat gagal padahal tesisnya memang belum jatuh tempo. ===
  horizon TEXT,                            -- 'harian' (≤24 j) | 'mingguan' (≤7 h) | 'bulanan' | NULL = sampel kurang
  jam_puncak_med REAL,                     -- median jam dari posting ke puncak — dasar penentuan horizon
  jam_2x_med REAL,                         -- median jam ke sentuhan 2× pertama (NULL bila jarang tercapai)
  hit_horizon REAL,                        -- bagian call ≥2× DI HORIZONNYA SENDIRI (kolom yang dipakai vonis)
  hit7h REAL,                              -- bagian call ≥2× dalam 7 hari (untuk horizon mingguan)
  tier_mcap TEXT,                          -- 'mikro' <$100k | 'kecil' $100k–1 jt | 'menengah' 1–10 jt | 'besar' >10 jt
  mcap_med REAL,                           -- median mcap saat ia memposting
  dd_med REAL,                             -- median penurunan LANJUTAN setelah zonanya tersentuh (0,35 = −35 %)
  n_rencana INTEGER NOT NULL DEFAULT 0,    -- posting bergaya "narasi + zona + tahan" (kolCall jenis 'rencana')
  -- === KOLOM TERPISAH: alert copyfomo (JANGAN dicampur dengan call X di atas) ===
  n_alert INTEGER NOT NULL DEFAULT 0,      -- alert beli copyfomo 14 hari
  alert_hit18 REAL,                        -- bagian alert yang puncak 24 jamnya ≥1,8× harga alert
  -- === vonis ===
  status TEXT NOT NULL DEFAULT 'belum',    -- 'valid' | 'belum' | 'ditolak'
  alasan TEXT,
  pertama INTEGER NOT NULL,
  diperbarui INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_kol_roster ON kol_roster(handle_x);
CREATE INDEX IF NOT EXISTS idx_kol_roster_status ON kol_roster(status, n_call DESC);
