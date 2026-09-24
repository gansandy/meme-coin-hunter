-- KONTRAK PAPER v2 (24 Sep 2026, tinjauan Astra 08:40 — astra/usulan/20260924-0840-review-selama-limit.md):
-- (1) quote jual gagal / horizon habis / KELUAR = keputusan keluar TERCATAT, inventori tetap BELUM TERSELESAIKAN sampai quote jual jumlah
--     tepat tersedia (bukan tutup nol); (2) jual parsial di-quote untuk jumlah raw yang benar-benar dijual; (3) jenis kegagalan quote dibedakan;
-- (4) cakupan data gerbang dicatat (UNKNOWN ≠ lolos keamanan); (5) noid mencatat quote jual sukses terakhir (umur mark); (6) modal per baris.
ALTER TABLE riset_np_kertas ADD COLUMN raw_awal TEXT;
ALTER TABLE riset_np_kertas ADD COLUMN raw_sisa TEXT;
ALTER TABLE riset_np_kertas ADD COLUMN hasil_usd REAL NOT NULL DEFAULT 0;     -- Σ USD dari quote jual jumlah tepat (realisasi, sebelum biaya kontrak)
ALTER TABLE riset_np_kertas ADD COLUMN keluar_diputuskan INTEGER;             -- ms: keputusan jual SEMUA sisa, menunggu quote jual
ALTER TABLE riset_np_kertas ADD COLUMN alasan_keluar TEXT;
ALTER TABLE riset_np_kertas ADD COLUMN jenis_gagal TEXT;                      -- rute_mati | sementara | permintaan | harga | lain
ALTER TABLE riset_np_kertas ADD COLUMN modal_usd REAL;                        -- modal posisi saat masuk (tidak ikut berubah bila config berubah)
ALTER TABLE riset_np ADD COLUMN gerbang_cakupan REAL;                         -- porsi kolom keamanan kritis yang tersedia (1 = lengkap)
ALTER TABLE riset_np ADD COLUMN gerbang_hilang TEXT;                          -- kolom kritis yang kosong (UNKNOWN)
ALTER TABLE noid_kertas ADD COLUMN sukses_pada INTEGER;                       -- ms: quote jual sukses terakhir

-- Baris lama (server 24 Sep 09:01: 11 baris = 7 aktif tahap 0 + 4 tutup "stop −40 %" dengan quote nyata; semua dibuka $5).
-- (a) penutupan PAKSA di nol oleh kode lama (quote gagal) DIBUKA LAGI sebagai keputusan keluar yang menunggu quote (bukan penjualan):
UPDATE riset_np_kertas SET status = 'aktif', keluar_diputuskan = keluar_pada, alasan_keluar = alasan, keluar_pada = NULL, n_jual = n_jual - 1,
  sisa = CASE tahap WHEN 0 THEN 1.0 WHEN 1 THEN 0.5 ELSE 0.25 END, harga_terakhir = NULL
  WHERE status = 'tutup' AND (alasan LIKE '%(rug)%' OR alasan LIKE '%(tanpa quote)%');
-- (b) raw dari jumlah beli; sisa lama hanya 1 / 0,5 / 0,25 (tahap tangga) → aritmetika bulat, tanpa pembulatan float
UPDATE riset_np_kertas SET raw_awal = q_token_raw, modal_usd = 5,
  raw_sisa = CASE WHEN status = 'tutup' THEN '0' WHEN sisa >= 1 THEN q_token_raw
    WHEN sisa >= 0.5 THEN CAST(CAST(q_token_raw AS INTEGER) / 2 AS TEXT) ELSE CAST(CAST(q_token_raw AS INTEGER) / 4 AS TEXT) END,
  hasil_usd = realisasi * 5
  WHERE q_token_raw IS NOT NULL AND raw_awal IS NULL;
-- (c) radar lama tidak merekam kolom keamanan secara lengkap → cakupan TIDAK diketahui (tidak dihitung ulang dari data yang tak direkam)
UPDATE riset_np SET gerbang_hilang = 'sebelum_v2 (tidak direkam)' WHERE gerbang_cakupan IS NULL AND gerbang_hilang IS NULL;
UPDATE noid_kertas SET sukses_pada = terakhir_pada WHERE status = 'aktif' AND harga_terakhir IS NOT NULL AND q_gagal IS NULL;
-- Batas versi (Astra: data lama berlabel versi, jangan digabung seolah satu uji): baris dengan pada < nilai ini dibuat sebelum kontrak v2.
INSERT OR REPLACE INTO kv (key, value) VALUES ('kontrak_paper_v2_mulai', CAST(CAST(strftime('%s', 'now') AS INTEGER) * 1000 AS TEXT));
