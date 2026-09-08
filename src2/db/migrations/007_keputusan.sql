-- JEJAK KEPUTUSAN. Inti dari penulisan ulang v2: setiap kali bot menilai sebuah
-- token, SELURUH nalarnya disimpan — tiap gerbang, hasilnya, alasannya, dan bukti
-- angkanya. Ini yang ditampilkan dashboard/Telegram apa adanya, dan yang dipakai
-- untuk membandingkan v2 (bayangan) dengan sistem lama sebelum ditukar.
--
-- Empat hasil yang mungkin, dan aturan kerasnya:
--   LOLOS       semua gerbang lewat → jadi sinyal
--   TAHAN       ada yang belum cukup (skor, umur, volume) → dinilai lagi nanti
--   TOLAK       terbukti buruk (honeypot, rug, wallet debu) → dibuang
--   TIDAK_TAHU  DATA TIDAK TERSEDIA → BUKAN tolak, BUKAN tahan: dicoba ulang
--               terjadwal. "Tidak tahu" tidak pernah boleh diperlakukan sebagai
--               "buruk" — kelas bug yang empat kali muncul di sistem lama.
CREATE TABLE IF NOT EXISTS keputusan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER NOT NULL REFERENCES tokens(id),
  pada INTEGER NOT NULL,
  mode TEXT NOT NULL,              -- BAYANGAN | AKTIF
  hasil TEXT NOT NULL,             -- LOLOS | TAHAN | TOLAK | TIDAK_TAHU
  gerbang_penahan TEXT,            -- gerbang yang menghentikan (NULL bila LOLOS)
  skor INTEGER,
  persona TEXT,
  jejak_json TEXT NOT NULL,        -- semua gerbang: {nama, hasil, alasan, bukti}
  fakta_json TEXT,                 -- ringkasan fakta yang dipakai, dengan asal & waktu
  coba_lagi_pada INTEGER           -- TIDAK_TAHU/TAHAN: kapan dinilai ulang
);
CREATE INDEX IF NOT EXISTS idx_keputusan_token ON keputusan(token_id, pada);
CREATE INDEX IF NOT EXISTS idx_keputusan_pada ON keputusan(pada);
CREATE INDEX IF NOT EXISTS idx_keputusan_hasil ON keputusan(hasil, pada);

-- UKURAN KESEHATAN. Sistem lama mati 1,5 hari tanpa ada yang tahu. Tiap siklus
-- mencatat corongnya: berapa kandidat masuk, berhenti di gerbang mana, berapa
-- lolos, berapa "tidak tahu" karena API — sehingga corong yang kering ketahuan
-- dalam hitungan menit, bukan hari.
CREATE TABLE IF NOT EXISTS kesehatan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,
  jenis TEXT NOT NULL,             -- siklus | corong | api
  data_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kesehatan_pada ON kesehatan(jenis, pada);
