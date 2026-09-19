-- PIPA koreksi P1 (19 Sep 2026, review PM Astra): klaim ber-identitas, status rekonsiliasi kunci CA, catatan galat.
-- TIDAK mengubah data yang ada: kolom baru saja. Pemulihan huruf besar/kecil `ca_kunci` Solana dilakukan oleh
-- skrip `src2/alat/pipa-rekonsiliasi-ca.ts` (default dry-run; --terapkan), BUKAN oleh migrasi ini.

-- (2) klaim: id unik per klaim; penyelesaian tahap hanya diterima bila klaim_id masih sama.
ALTER TABLE pipa_token ADD COLUMN klaim_id TEXT;

-- (1) status kunci CA: NULL = belum diperiksa (baris lama) · 'asli' = ditulis kode baru (kunciCa) ·
--     'dipulihkan' = huruf dipulihkan & terverifikasi di tabel tokens · 'dipulihkan_tanpa_tokens' = dari kolom ca
--     baris itu sendiri, tidak ada di tokens · 'ambigu' = > 1 ejaan cocok / bentrok · 'tak_ditemukan'.
ALTER TABLE pipa_alpha ADD COLUMN ca_kunci_status TEXT;
ALTER TABLE pipa_token ADD COLUMN ca_kunci_status TEXT;
ALTER TABLE pipa_kartu ADD COLUMN ca_kunci_status TEXT;
ALTER TABLE pipa_deep  ADD COLUMN ca_kunci_status TEXT;

-- (2b) galat SQL/adaptor dicatat — "kueri gagal" TIDAK sama dengan "tidak ada token".
CREATE TABLE IF NOT EXISTS pipa_galat (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  pada    INTEGER NOT NULL,
  tempat  TEXT NOT NULL,            -- mis. alpha:kol_alert · corong:antre:T1 · T2:kol_call · selesai:T1
  chain   TEXT,
  ca      TEXT,
  pesan   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pipa_galat_pada ON pipa_galat(pada);
