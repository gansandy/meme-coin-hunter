-- LOG KARTU TELEGRAM (3 Okt 2026, peninjau Astra: "satu tempat utama per kejadian"; boss: conviction "tidak ngawur semua masuk").
-- Setiap kartu topik yang dikirim lewat events.notifyPipa (Conviction, Top Tier, Early, Forensik, Pasca Entry, …) dan
-- events.notifySinyal dicatat SATU baris di sini oleh src2/belajar/kartuLog.ts — supaya dashboard (GET /api/v2/kartu) bisa menjawab
-- "kartu apa saja yang keluar untuk CA ini / jenis ini / 24 jam terakhir" tanpa membaca Telegram. Perilaku kirim tidak berubah;
-- gagal tulis log tidak menggagalkan kirim. Dipangkas otomatis > 14 hari (kartuLog.pangkasKartuLog, ringan, berindeks pada).
-- ca: EVM huruf kecil, Solana apa adanya. aksi: beli | tambah | jual_sebagian | keluar | ambigu | info. teks ≤ 2000 huruf (HTML dibuang).
-- HANYA CREATE TABLE/INDEX IF NOT EXISTS (tanpa DROP).
CREATE TABLE IF NOT EXISTS kartu_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,
  jenis TEXT NOT NULL,
  topik TEXT,
  chain TEXT,
  ca TEXT,
  simbol TEXT,
  judul TEXT,
  ringkas TEXT,
  aksi TEXT NOT NULL DEFAULT 'info',
  pemicu TEXT,
  mc REAL,
  sumber_url TEXT,
  teks TEXT
);
CREATE INDEX IF NOT EXISTS idx_kartu_log_pada ON kartu_log(pada);
CREATE INDEX IF NOT EXISTS idx_kartu_log_ca_pada ON kartu_log(ca, pada);
CREATE INDEX IF NOT EXISTS idx_kartu_log_jenis_pada ON kartu_log(jenis, pada);
