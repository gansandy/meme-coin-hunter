-- PIPA-BANDING-2 (19 Sep 2026 malam; kritik PM Astra): hasil 24 j menjadi DESKRIPTIF + CAKUPAN.
--   cakupan_24j_json : { nTitik, celahMaksMenit, terliputJam, porsiTerliput, maks, min, batas{optimis,konservatif}|null, alasan }
--   versi_hasil      : versi aturan yang MENGHITUNG hasil_24j. Baris lama (NULL) dihitung aturan PIPA-BANDING-1 (satu quote bisa
--                      menjadi DATAR; lilin TP+SL = TURUN_50) -> di /banding berlabel "aturan lama", tidak dicampur ke rekap baru.
-- benar_24j dibiarkan (kolom lama); PIPA-BANDING-2 tidak lagi mengisinya ("siapa benar" dihapus).
-- Idempoten: ALTER yang kolomnya sudah ada dilewati pemutar migrasi ("duplicate column name").
ALTER TABLE badi_banding ADD COLUMN cakupan_24j_json TEXT;
ALTER TABLE badi_banding ADD COLUMN versi_hasil TEXT;
