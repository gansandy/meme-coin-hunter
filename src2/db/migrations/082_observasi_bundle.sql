-- SHADOW BUNDLE (BUNDLE-SKOR-1, 18 Sep 2026) — kolom tambahan `observasi_ledger`.
--
-- Gerbang `distribusi` berhenti menolak hanya karena angka bundle (docs/riset/RANCANGAN-BUNDLE-SKOR.md).
-- Supaya perubahan itu bisa DIHITUNG, bukan dipercaya, setiap keputusan yang menyentuh bundle dicatat sebagai
-- baris varian `BG` dengan:
--   • `bundle_pct`        — angka bundle apa adanya saat keputusan (bukan yang sudah meluruh belakangan);
--   • `alasan_tolak`      — alasan penahan sebenarnya, atau NULL bila kandidat lolos;
--   • `vonis_lama`        — apa yang gerbang LAMA (`bundle > 40 % → TOLAK`) akan putuskan pada baris yang sama;
--   • `bundle_struktural` — 1 bila token lahir di launchpad yang memang mem-bundle (stonkfun/pump-style).
-- Dengan empat kolom ini pertanyaan "berapa kartu yang dulu ditolak kini lolos, dan bagaimana hasilnya
-- dibanding yang tetap ditolak" dijawab oleh SATU query atas kolom hasil yang sudah ada (net_usd, mfe_pct,
-- maturity) — tanpa menyambung angka sebelum/sesudah perubahan sebagai satu eksperimen homogen
-- (baris membawa `versi_aturan` sendiri).
ALTER TABLE observasi_ledger ADD COLUMN bundle_pct REAL;
ALTER TABLE observasi_ledger ADD COLUMN alasan_tolak TEXT;
ALTER TABLE observasi_ledger ADD COLUMN vonis_lama TEXT;
ALTER TABLE observasi_ledger ADD COLUMN bundle_struktural INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_obs_bundle ON observasi_ledger(varian, vonis_lama, status, pada);
