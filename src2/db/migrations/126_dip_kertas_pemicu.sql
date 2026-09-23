-- dip_kertas v3 (24 Sep 2026 04:52): masuk/keluar NYATA = quote saat diproses; harga lilin pemicu disimpan terpisah (pembanding backtest).
ALTER TABLE dip_kertas ADD COLUMN harga_pemicu_masuk REAL;   -- close lilin pemicu × 1,02 (angka setara backtest)
ALTER TABLE dip_kertas ADD COLUMN harga_pemicu_keluar REAL;  -- close lilin pemicu keluar × 0,98
-- Baris pertama (rodotfun 27XVtv…) diproses v2 yang memakai lilin tertunda 17 mnt dalam satu batch (masuk & keluar sebelum quote) → batal.
UPDATE dip_kertas SET status = 'batal_bug', alasan_status = 'v2: masuk & keluar dinilai dari lilin yang sudah lewat dalam satu batch (sebelum quote); lihat D70-paper-beku.md v3'
  WHERE ca = '27XVtvjVVwBgZKDfBQfQ3L8TvWvBWCDYL7vBnFtjbdLc';
