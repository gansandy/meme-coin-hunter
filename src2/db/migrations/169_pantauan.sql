-- DAFTAR PANTAUAN MILIK BOSS (4 Okt 2026, celah FE peninjau Astra 0725/0240: halaman Pantauan & tombol Pantau di Cek CA belum punya backend).
-- Tabel sendiri, BUKAN mikro_watch: mikro_watch adalah watchlist runner OTOMATIS (diisi & dikeluarkan job runner-watchlist, tier, skor,
-- alasan_keluar) dan tombol "Mikro 15 menit" memakainya untuk pengumpul data per menit. Daftar ini hanya token yang boss pilih sendiri;
-- isinya tidak pernah diubah/dikeluarkan job. Tidak membuka posisi, tidak memicu kartu, tidak mengubah saringan.
-- ca = kunciCa (EVM huruf kecil, Solana apa adanya). *_awal = data pasar TERSIMPAN saat ditambah (tokens / snapshot / cache Cek CA);
-- NULL = belum diketahui saat itu, BUKAN nol. Batas 100 baris dijaga di kode (src2/dashboard/pantauan.ts).
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): jangan menaruh titik-koma di akhir baris komentar; hanya CREATE ... IF NOT EXISTS
CREATE TABLE IF NOT EXISTS pantauan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  simbol TEXT,
  catatan TEXT,
  sumber TEXT NOT NULL DEFAULT 'dashboard',
  ditambah_pada INTEGER NOT NULL,
  harga_awal REAL,
  mc_awal REAL,
  liq_awal REAL,
  awal_pada INTEGER,
  awal_sumber TEXT,
  UNIQUE(chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_pantauan_ditambah ON pantauan(ditambah_pada DESC);
