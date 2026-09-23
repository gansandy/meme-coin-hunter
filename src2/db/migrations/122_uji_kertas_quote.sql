-- Quote Jupiter NYATA saat sinyal (24 Sep, Astra: entry harus bisa dieksekusi; pemilik: jalur Jupiter termurah).
-- Hanya kolom bukti tambahan — aturan grup beku tidak berubah (harga_masuk tetap harga GMGN).
ALTER TABLE uji_kertas ADD COLUMN q_harga_masuk REAL;     -- USD per token dari quote beli $modal (outAmount ÷ 10^desimal)
ALTER TABLE uji_kertas ADD COLUMN q_roundtrip_pct REAL;   -- rugi putaran beli→jual segera (sudah termasuk fee AMM)
ALTER TABLE uji_kertas ADD COLUMN q_ms INTEGER;           -- lama quote beli (ms)
ALTER TABLE uji_kertas ADD COLUMN q_gagal TEXT;           -- alasan quote gagal (no route, timeout, …)
