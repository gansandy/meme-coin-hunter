-- UJI KERTAS varian D (23 Sep 2026, pemilik): 50 % @2×, 25 % @10×, sisa 25 % tanpa batas atas dengan SL di 10× begitu 10×
-- tercapai. Dinilai berdampingan dengan varian A (tp_modal_x/moonbag_x) pada posisi & lilin yang sama.
ALTER TABLE uji_kertas ADD COLUMN d_kena10 INTEGER DEFAULT 0;   -- 10× sudah tersentuh (25 % terjual, SL sisa aktif di 10×)
ALTER TABLE uji_kertas ADD COLUMN d_stop INTEGER DEFAULT 0;     -- sisa 25 % keluar di SL 10×
ALTER TABLE uji_kertas ADD COLUMN d_hasil_x REAL;               -- nilai akhir varian D per 1 modal
