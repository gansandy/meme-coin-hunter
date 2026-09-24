-- 25 Sep 2026: katalis sesudah deploy 23:01 mencatat chain "sol" (field chain bawaan baris rank GMGN) — dinormalisasi ke "solana"
-- supaya klaster tidak terbelah dan np_katalis (hanya "solana") tetap terpicu. Hanya UPDATE nilai, tanpa perubahan skema.
UPDATE katalis_klaster SET chain = 'solana' WHERE chain = 'sol';
UPDATE katalis_token SET chain = 'solana' WHERE chain = 'sol';
