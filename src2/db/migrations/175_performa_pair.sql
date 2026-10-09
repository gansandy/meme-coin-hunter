-- PERFORMA SINYAL (10 Okt 2026): kunci pair DexScreener saat sinyal. Pair terbesar bisa berganti ke pool berharga rusak
-- (JUPCAT 5.711x, CHONK miliaran x) sehingga kelipatan meledak. Kolom baru saja, tanpa DROP.
ALTER TABLE sinyal_performa ADD COLUMN pair_call TEXT;
