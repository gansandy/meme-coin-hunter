-- PIPA (19 Sep 2026): retry T0/T1 + label SIAP legacy.
-- percobaan / coba_lagi_pada : UNKNOWN karena data gagal diambil BUKAN vonis final - antre ulang 5/15/45 menit (maks 3x),
--                              kandidat basi disimpan berstatus EXPIRED (bukan dihapus).
-- SIAP_LEGACY                : baris SIAP yang lahir SEBELUM Runner Detection (PIPA-1 T3 lolos = SIAP). Tidak pernah dievaluasi
--                              RD, tidak boleh dicampur ke hasil RD dan TIDAK di-backfill menjadi antre/posisi paper.
ALTER TABLE pipa_token ADD COLUMN percobaan INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pipa_token ADD COLUMN coba_lagi_pada INTEGER;
UPDATE pipa_token SET status = 'SIAP_LEGACY', alasan = COALESCE(alasan, '') || ' [legacy PIPA-1: SIAP sebelum Runner Detection - bukan hasil RD, tanpa antre paper]'
 WHERE status = 'SIAP' AND id NOT IN (SELECT pipa_token_id FROM pipa_rd) AND id NOT IN (SELECT pipa_token_id FROM pipa_antre);
CREATE INDEX IF NOT EXISTS idx_pipa_token_status_coba ON pipa_token(status, coba_lagi_pada);
