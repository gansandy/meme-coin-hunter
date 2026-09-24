-- RISET NEW PAIR v3 (24 Sep 2026 ±15:00, pemilik: "fundamentalmu kok ga jalan? … mereka ga cuma mengukur2 angka"; "30k angka dari mana?").
-- Batas MC $30K dkk. ditetapkan Claude sendiri tanpa sumber (bukan PDF/X) dan membuat riset fundamental kelaparan (0 kandidat berjam-jam).
-- Mulai v3: SEMESTA RISET hanya disaring keamanan keras (honeypot, mint/freeze aktif, wash trading, tanpa X & website); angka ekonomi
-- (MC, bundler, rug, jarak dari puncak, vol/MC) menjadi FITUR untuk dinilai riset, bukan penolakan. Arm np_mek tetap memakai gerbang
-- lama (gerbang_lolos) sebagai pembanding tanpa riset. Token juga bisa masuk dari X (`riset-np.ts tambah <ca>`), sumber_temuan = 'x'.
ALTER TABLE riset_np ADD COLUMN riset_lolos INTEGER;          -- 1 = boleh diriset & diberi ENTRY/LIMIT (gerbang keamanan keras v3)
ALTER TABLE riset_np ADD COLUMN riset_alasan TEXT;
ALTER TABLE riset_np ADD COLUMN sumber_temuan TEXT;           -- radar | x | manual
UPDATE riset_np SET riset_lolos = gerbang_lolos, sumber_temuan = 'radar' WHERE riset_lolos IS NULL;
INSERT OR REPLACE INTO kv (key, value) VALUES ('riset_np_v3_mulai', CAST(CAST(strftime('%s', 'now') AS INTEGER) * 1000 AS TEXT));
