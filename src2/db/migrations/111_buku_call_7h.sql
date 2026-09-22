-- JENDELA UKUR 7 HARI (23 Sep 2026) -- pemilik: trader yang profit memegang token berhari-hari (contoh nyata:
-- 24,5x dalam 1 hari 14 jam, 7,7x dalam 6 hari, 154x dalam 32 hari). Jendela 24 jam SENDIRIAN memotong
-- runner yang baru meledak belakangan. Kolom 7 hari (168 jam) ditambahkan DI SAMPING kolom 24j/72j yang
-- sudah ada (tidak menggantikan) -- lihat hitungHasilDariLilin() di src2/belajar/bukuCall.ts.
ALTER TABLE buku_call_hasil ADD COLUMN puncak_7h REAL;                    -- kelipatan puncak terhadap harga_call, 0..168 j
ALTER TABLE buku_call_hasil ADD COLUMN ret_7h REAL;                       -- puncak_7h - 1
ALTER TABLE buku_call_hasil ADD COLUMN kelipatan_pengikut_7h REAL;        -- puncak (harga) 0..168j / harga_masuk_pengikut
ALTER TABLE buku_call_hasil ADD COLUMN sentuh_2x_7h INTEGER;              -- 0/1
ALTER TABLE buku_call_hasil ADD COLUMN sentuh_min50_dulu_7h INTEGER;      -- 0/1/NULL (ambigu, sama aturan versi 24j)
ALTER TABLE buku_call_hasil ADD COLUMN waktu_ke_puncak_7h_jam REAL;       -- jam sejak call sampai puncak_7h tercapai
