-- KUALITAS VOLUME (VOLUME-1) SEBAGAI FITUR YANG DIUKUR — 18 Sep 2026.
--
-- Kerangka pemilik: volume ORGANIK (fee sebanding volume, banyak wallet berbeda, chart naik seiring volume),
-- WASH (volume tinggi tapi fee sangat kecil, wallet yang sama saling jual-beli), BOT PUMP (volume meledak
-- dalam detik, fee tidak sebanding, biasanya di detik pertama launch).
--
-- Kolom ini adalah FITUR YANG DIUKUR, BUKAN GERBANG. Uji lintas token (docs/riset/hasil-volume.md) hanya
-- menemukan +1,5 pp (horizon 6 j, tape produksi) dan +2,0 pp (keluarga alert KOL, proksi bin) dari membuang
-- kelas wash, sementara membuang bot_pump justru -0,09 pp; horizon 24 j/7 hari untuk definisi baru masih
-- BELUM CUKUP DATA karena kolektor rh_swap/arc_swap baru hidup 17 Sep. Jadi nilainya DICATAT pada tiap
-- kandidat observasi supaya bisa dievaluasi belakangan tanpa look-ahead -- dan tidak menolak apa pun.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris.
-- Potongan yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START.
-- Jangan pernah menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

ALTER TABLE observasi_ledger ADD COLUMN vol_kelas TEXT;
ALTER TABLE observasi_ledger ADD COLUMN vol_skor REAL;
ALTER TABLE observasi_ledger ADD COLUMN vol_cakupan REAL;
ALTER TABLE observasi_ledger ADD COLUMN vol_versi TEXT;
ALTER TABLE observasi_ledger ADD COLUMN vol_metrik_json TEXT;
ALTER TABLE observasi_ledger ADD COLUMN vol_bukti TEXT;

CREATE INDEX IF NOT EXISTS idx_obs_vol ON observasi_ledger(vol_kelas, pada)
