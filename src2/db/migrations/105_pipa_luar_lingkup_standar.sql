-- PIPA (19 Sep 2026, perintah pemilik): nama status "di luar lingkup standar".
-- NEW_PAIR_BELUM_ADA (MC < $40k, jalur new pair ditunda) -> OUTSIDE_STANDARD_SCOPE. Idempoten: dijalankan ulang = 0 baris.
-- pipa_nilai TIDAK disentuh (jejak historis; pembaca memakai alias OUTSIDE_BADI_SCOPE / NEW_PAIR_BELUM_ADA).
UPDATE pipa_token SET status = 'OUTSIDE_STANDARD_SCOPE' WHERE status IN ('NEW_PAIR_BELUM_ADA', 'OUTSIDE_BADI_SCOPE');
