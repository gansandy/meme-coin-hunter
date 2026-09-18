-- INDEKS rh_swap YANG HILANG — penyebab KELAPARAN EVENT LOOP (18 Sep 2026).
--
-- Diukur langsung di DB produksi (2.092.815 baris rh_swap), EXPLAIN QUERY PLAN + waktu nyata:
--
--   SELECT MAX(pada) p, MAX(diterima) d FROM rh_swap      → SCAN rh_swap                        7.951 ms
--   SELECT MAX(pada) p FROM rh_swap                       → COVERING INDEX idx_rh_swap_pada         4 ms
--   SELECT MAX(diterima) d FROM rh_swap                   → SEARCH rh_swap (tanpa indeks)       3.909 ms
--   SELECT wallet … WHERE pada > ? GROUP BY wallet        → COVERING INDEX idx_rh_swap_wallet_pada
--                                                           (wallet>?) — memindai SELURUH indeks  1.642 ms
--
-- `kawanan` (tick 30 dtk) menjalankan kedua kueri itu di SETIAP tick: ±9,6 detik kerja SINKRON yang tidak
-- bisa dipotong, di server 1 core. Selama 9,6 detik itu event loop MATI — jadi `setInterval` scheduler tidak
-- berdetak, dan `AbortSignal.timeout(15_000)` milik rh-swap baru menyala pada detik ke-45 (tick rh-swap
-- terakhir sebelum beku: 45.452 ms berakhir TimeoutError). Job berinterval 2 dtk tidak mungkin hidup di
-- sebelah blok sinkron 10 detik; ini akar penyebab sesungguhnya dari "rh-swap beku 9 menit", bukan RPC.
--
-- Dua indeks di bawah mengubah kedua kueri menjadi pencarian indeks. Tidak ada kolom/arti data yang berubah.
-- Pembuatan indeks pada 2 juta baris memakan beberapa detik SEKALI saat migrasi dijalankan.

-- 1. MAX(diterima): tanpa indeks ini SQLite membaca seluruh tabel hanya untuk satu nilai.
CREATE INDEX IF NOT EXISTS idx_rh_swap_diterima ON rh_swap(diterima);

-- 2. "wallet sibuk 1 jam": urutan (pada, wallet) membuat filter waktu jadi RENTANG — yang dibaca hanya
--    baris satu jam terakhir, bukan seluruh indeks wallet. idx_rh_swap_wallet_pada tetap dipakai untuk
--    kueri "riwayat satu wallet", jadi keduanya perlu ada.
CREATE INDEX IF NOT EXISTS idx_rh_swap_pada_wallet ON rh_swap(pada, wallet);
