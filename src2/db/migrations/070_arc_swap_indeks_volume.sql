-- INDEKS PENUTUP VOLUME arc_swap (17 Sep 2026) — job arc-peluncur memblokir event loop 20 detik tiap 5 menit.
--
-- Diukur di produksi (208.960 baris arc_swap, DB 5,7 GB):
--   SELECT pool_id, SUM(usd) FROM arc_swap WHERE pada >= ? GROUP BY pool_id   →  19.742 ms
-- Rencana kueri: "SCAN arc_swap USING INDEX idx_arc_swap_pool_pada". Indeks (pool_id, pada) memberi URUTAN yang
-- benar untuk GROUP BY, tetapi kolom `usd` tidak ada di dalamnya, jadi setiap baris memaksa satu pencarian acak
-- ke tabel utama — 208 ribu kali, pada berkas 5,7 GB yang jelas tidak muat di cache halaman.
--
-- Ini bug LAMA (kueri tidak berubah sejak migrasi 065); ia baru terlihat saat atribusi peluncur diukur di server.
-- Pelajaran yang sama dengan memori "indeks lower() & event loop": lookup tanpa indeks penutup = bot berhenti.
-- Menambahkan `usd` membuat indeks MENUTUP seluruh kueri, jadi tabel utama tidak perlu disentuh sama sekali.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Potongan
-- yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan pernah
-- menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

CREATE INDEX IF NOT EXISTS idx_arc_swap_vol ON arc_swap(pool_id, pada, usd)
