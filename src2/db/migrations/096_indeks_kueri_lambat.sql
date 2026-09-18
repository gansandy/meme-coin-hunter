-- PM-01b (19 Sep 2026): tiga kueri lambat terukur produksi lewat pengukur src2/db/database.ts
-- (PENGUKUR KUERI LAMBAT), diverifikasi ulang lewat EXPLAIN QUERY PLAN + salinan data/hunter.db laptop:
--
--   1. src2/dagang/ujiVarian.ts (job "uji-varian", tiap 90 dtk): kandidat token
--      "ORDER BY last_updated_at DESC LIMIT 800" TANPA indeks pada last_updated_at sama sekali → SCAN
--      penuh + TEMP B-TREE FOR ORDER BY (±3,0 dtk produksi). Indeks tunggal pada last_updated_at membuat
--      SQLite berjalan sesuai urutan indeks dan berhenti begitu 800 baris terkumpul — TIDAK ADA lagi sort
--      terpisah. Diukur di salinan laptop (25.123 baris kandidat, jendela 90 hari supaya representatif):
--      304 ms → 35 ms, jumlah & isi baris SAMA (800 baris, urutan sama).
--   2. src2/keputusan/arusBin.ts (jalur wb_tape, dipakai deteksiDistribusi() — dipanggil tiap posisi tiap
--      tick "posisi"/"pantau-cepat"): "WHERE lower(token_address) = lower(?) … ORDER BY ts_ms" SCAN penuh
--      (tidak ada indeks chain di query ini, indeks (chain, token_address, ts_ms) yang ada — idx_wb_tape_token,
--      migrasi 041 — tidak terpakai karena kolomnya dibungkus lower() dan tidak ada filter chain). Indeks
--      ekspresi (lower(token_address), ts_ms) — pola sama dengan migrasi 063 untuk wallet — → SEARCH.
--   3. src2/belajar/arcRadar.ts periksaKartu() kembarQ (job "arc-radar", per token kandidat tiap tick):
--      "COUNT(DISTINCT token) WHERE lower(simbol) = lower(?)" — arc_pool hanya punya indeks token (migrasi
--      055), jadi lower(simbol) dievaluasi per baris. Indeks ekspresi lower(simbol) → SEARCH.
--
-- (Kueri kv `bp_call_%` diperbaiki TANPA migrasi — cukup ganti LIKE literal-prefix jadi rentang literal di
-- src2/belajar/mesinBp.ts, PK kv sudah terindeks.)
--
-- Kueri "tokens JOIN token_snapshots" (walletSmart.ts) SUDAH memakai indeks yang ada (idx_tokens_chain_lower_address,
-- idx_snapshots_token_ts) — sisa biayanya TEMP B-TREE untuk GROUP BY/ORDER BY yang melekat pada agregasi per
-- token, bukan kueri tanpa indeks; tidak diubah di migrasi ini (job "wallet-smart" jarang & berat, bukan
-- kolektor real-time yang kelaparan 1 core).
CREATE INDEX IF NOT EXISTS idx_tokens_last_updated_at ON tokens(last_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_wb_tape_lower_token_address ON wb_tape(lower(token_address), ts_ms);
CREATE INDEX IF NOT EXISTS idx_arc_pool_lower_simbol ON arc_pool(lower(simbol));
