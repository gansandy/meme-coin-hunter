-- SUMBER BADI (grup MEMEBADI) SEBAGAI SUMBER YANG DIUKUR, BUKAN SUMBER YANG DIPERCAYA -- 18 Sep 2026.
--
-- Pemilik adalah anggota grup Telegram MEMEBADI (96 anggota) berisi bot sinyal buatan orang lain
-- (TokenScan, BADIDOG) dengan topik: CA grade A, CA DARI MEMBER, TOKEN HOT DI X (X-SHILL RADAR),
-- RINGKASAN HARIAN, INFO PENTING, BADI ALPHA, PNL. Pemilik: "kita bisa pelajari ini."
--
-- Yang dipamerkan sebuah grup sinyal selalu kartu MENANG ("$XP 28.8x - Called at $61.75K - 1d 10h 8m").
-- Karena itu dua tabel dipisah dengan sengaja:
--   badi_pesan -- SEMUA pesan mentah yang terbaca, apa pun jenisnya (denominator kejujuran).
--   badi_call  -- satu baris per (pesan, CA). Kolom `dari_klaim` membedakan call yang kita lihat
--                 LANGSUNG saat terjadi (0) dari call yang hanya kita ketahui karena MEREKA
--                 memamerkan hasilnya belakangan (1). Angka rekam jejak yang sah hanya dari
--                 dari_klaim = 0; baris klaim dipakai justru untuk mengukur seberapa selektif
--                 pameran mereka.
-- Status sumber ini `catat-saja`: tidak ada posisi, tidak ada kartu, tidak masuk antrean call,
-- sampai >= 20 call terukur (docs/riset/sumber-badi.md).
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris.
-- Potongan yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START.
-- Jangan pernah menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

CREATE TABLE IF NOT EXISTS badi_pesan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada_pesan INTEGER NOT NULL,      -- waktu ASLI pesan (msg.date) -- dasar semua pengukuran
  pada_terima INTEGER NOT NULL,     -- saat proses kita menerimanya -- selisihnya = jeda eksekusi
  chat TEXT NOT NULL,               -- label alias (memebadi)
  chat_id TEXT,
  top_id INTEGER,                   -- id topik forum (NULL = bukan forum / topik umum)
  kanal TEXT,                       -- nama topik yang sudah dipetakan (badi.topik), mis. "CA grade A"
  msg_id INTEGER NOT NULL,
  pengirim TEXT,                    -- tokenscan / badidog / username anggota
  jenis TEXT NOT NULL,              -- klaim-hasil | sinyal | x-shill | ringkasan | ca-member | lain
  ticker TEXT,
  status TEXT,                      -- mis. "TURUN - SINYAL CAMPUR"
  mcap_saat REAL,
  klaim_kali REAL,                  -- 28.8 dari "28.8x"
  klaim_durasi_menit INTEGER,       -- "1d 10h 8m" -> 2048
  ca_json TEXT NOT NULL,
  teks TEXT NOT NULL,
  UNIQUE (chat_id, msg_id)
);

CREATE INDEX IF NOT EXISTS idx_badi_pesan_pada ON badi_pesan(pada_pesan);
CREATE INDEX IF NOT EXISTS idx_badi_pesan_jenis ON badi_pesan(jenis, pada_pesan);

CREATE TABLE IF NOT EXISTS badi_call (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pesan_id INTEGER NOT NULL,
  pada INTEGER NOT NULL,            -- waktu call (untuk dari_klaim=1: pada_pesan - durasi klaim)
  kanal TEXT,
  jenis TEXT NOT NULL,              -- jenis pesan asalnya
  dari_klaim INTEGER NOT NULL DEFAULT 0,  -- 1 = hanya diketahui dari kartu pamer mereka
  ticker TEXT,
  ca TEXT,
  chain TEXT,
  token_id INTEGER,
  mcap_saat REAL,                   -- mcap yang MEREKA sebut
  mcap_kita REAL,                   -- mcap dari data kita saat resolusi (boleh beda -- dicatat apa adanya)
  likuiditas REAL,
  klaim_kali REAL,
  jeda_detik INTEGER,               -- pesan -> kita menerima
  -- hasil (diisi ukurCallBadi; NULL = belum terukur, TIDAK PERNAH dikarang 0)
  dasar_ukur REAL,
  puncak6j REAL, puncak24j REAL, puncak72j REAL, dasar7h REAL,
  maks_kali REAL,                   -- puncak72j / dasar_ukur
  dd_maks_pct REAL,                 -- (dasar7h - dasar_ukur) / dasar_ukur * 100
  rug INTEGER,                      -- 1 = -90 % atau lebih dalam 7 hari
  dari_backfill INTEGER DEFAULT 0,
  layak_eksekusi INTEGER,           -- 1 = biaya pulang-pergi $8-$38 masih layak
  biaya_pct REAL,
  alasan_tak_layak TEXT,
  diukur_pada INTEGER,
  UNIQUE (pesan_id, ca)
);

CREATE INDEX IF NOT EXISTS idx_badi_call_pada ON badi_call(pada);
CREATE INDEX IF NOT EXISTS idx_badi_call_kanal ON badi_call(kanal, dari_klaim, pada)
