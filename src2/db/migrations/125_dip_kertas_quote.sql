-- dip_kertas v2 (24 Sep 2026 ±04:45, arahan Astra 20260924-0420): fill berbasis QUOTE Jupiter pertama sesudah keputusan,
-- arm kontrol k15 (masuk langsung pada sinyal konfluensi yang sama), penyaring identitas aset dari metadata (tag Jupiter).
ALTER TABLE dip_kertas ADD COLUMN q_harga_masuk REAL;    -- USD/token dari quote beli $modal saat diproses (sesudah close pemicu)
ALTER TABLE dip_kertas ADD COLUMN q_token_raw TEXT;      -- jumlah token mentah hasil quote beli (dipakai quote jual)
ALTER TABLE dip_kertas ADD COLUMN q_harga_keluar REAL;   -- USD/token dari quote jual saat keluar
ALTER TABLE dip_kertas ADD COLUMN q_gagal TEXT;          -- 'beli: …' / 'jual: …' — posisi tidak terbukti bisa dieksekusi
ALTER TABLE dip_kertas ADD COLUMN alasan_status TEXT;    -- mis. dikecualikan: tag xstocks
