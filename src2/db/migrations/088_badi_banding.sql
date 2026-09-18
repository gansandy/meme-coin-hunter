-- BANDING MEMEBADI (18 Sep 2026) -- untuk tiap sinyal baru grup MEMEBADI: apa kata DATA KITA tentang token
-- yang sama, dan siapa yang melihatnya lebih dulu. Pemilik: "begitu ada signal baru, bandingkan dengan kita punya."
--
-- Tabel ini TIDAK memicu posisi. Ia hanya menyandingkan dua putusan supaya kelak terlihat gerbang mana yang
-- perlu ditinjau: mereka LOLOS & kita TOLAK (alasan kita apa) vs mereka TOLAK & kita LOLOS (alasan mereka apa).
-- Hasil 24 jam/7 hari yang menjadi hakimnya -- sampai matang, kolom hasil tetap NULL dan label "pending".
--
-- Kolom backfill di badi_pesan: 1 = pesan riwayat yang ditarik mundur SESUDAH kita bergabung. Rekam jejak
-- hanya boleh dihitung dari backfill = 0 (pesan yang kita lihat langsung) -- riwayat dipakai untuk MEMAHAMI
-- cara kerja mereka, bukan untuk mengukur hit rate (look-ahead).

ALTER TABLE badi_pesan ADD COLUMN backfill INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS badi_banding (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pesan_id INTEGER NOT NULL,
  pada INTEGER NOT NULL,            -- waktu pesan mereka
  kanal TEXT,
  ticker TEXT,
  ca TEXT NOT NULL,
  chain TEXT,
  token_id INTEGER,
  -- sisi MEREKA
  verdict_mereka TEXT,              -- grade-a | alpha | ca-member | x-shill | tolak | tak-jelas
  gerbang_mereka TEXT,              -- ringkas dari teks pesan (skor/gerbang yang mereka sebut)
  mcap_mereka REAL,
  -- sisi KITA
  pertama_lihat INTEGER,            -- ms, paling awal dari tokens.first_seen_at / alert KOL / x_sebut / semesta
  sumber_pertama TEXT,              -- tokens | kol_alert | x_sebut | semesta30 | kawanan | observasi
  duluan TEXT NOT NULL,             -- kita | mereka | seri | tak-terlihat
  selisih_menit REAL,               -- (pada mereka - pertama_lihat kita)/60000; positif = kita duluan
  verdict_kita TEXT,                -- lolos | tolak | tak-cukup-data
  gerbang_kita TEXT,                -- gerbang yang menolak/meloloskan, dipisah "; "
  mcap_kita REAL,
  likuiditas REAL,
  layak_eksekusi INTEGER,           -- 1 = biaya pulang-pergi $8-$38 masih layak
  beda_utama TEXT,
  -- hasil (diisi belakangan; NULL = belum matang)
  maks_kali_24j REAL,
  maks_kali_7h REAL,
  diukur_pada INTEGER,
  dikirim INTEGER NOT NULL DEFAULT 0,
  dibuat INTEGER NOT NULL,
  UNIQUE (pesan_id, ca)
);

CREATE INDEX IF NOT EXISTS idx_badi_banding_pada ON badi_banding(pada);
CREATE INDEX IF NOT EXISTS idx_badi_banding_kirim ON badi_banding(dikirim, pada)
