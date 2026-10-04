-- KATALIS: snapshot BEKU saat deteksi (4 Okt 2026, perbaikan P1 tinjauan Astra jawaban/20260924-1711-metode-trader-katalis).
-- pemimpin_ca / pemimpin_mc / token_json terus diperbarui tiap tick (dipakai kartu & keputusan — TIDAK diubah). Label hasil 6 jam
-- dan atribusi posisi np_katalis kini memakai kolom beku di bawah, bukan data terkini. ADD COLUMN saja (baris lama = NULL → label
-- ditandai beku:false, atribusi jatuh ke pemimpin_ca seperti dulu).
ALTER TABLE katalis_klaster ADD COLUMN pemimpin_awal_ca TEXT;   -- pemimpin saat klaster pertama dicatat
ALTER TABLE katalis_klaster ADD COLUMN pemimpin_awal_mc REAL;   -- MC pemimpin saat itu
ALTER TABLE katalis_klaster ADD COLUMN token_awal_json TEXT;    -- TokenRingkas[] saat deteksi + athAwal (MC puncak sepanjang umur saat itu)
ALTER TABLE katalis_klaster ADD COLUMN np_katalis_ca TEXT;      -- CA yang benar-benar dibuka np_katalis (immutable, bukan pemimpin terkini)
