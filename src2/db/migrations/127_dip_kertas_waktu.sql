-- dip_kertas v4 (24 Sep 2026 04:57, arahan Astra jawaban/20260924-0430-balasan-d70-v2): cap waktu lengkap + tag Jupiter saat sinyal.
ALTER TABLE dip_kertas ADD COLUMN lilin_masuk_ts INTEGER;    -- ts BUKA lilin pemicu masuk (tutup = ts + resolusi)
ALTER TABLE dip_kertas ADD COLUMN lilin_keluar_ts INTEGER;   -- ts BUKA lilin pemicu keluar
ALTER TABLE dip_kertas ADD COLUMN q_masuk_pada INTEGER;      -- ms saat quote beli diterima (= waktu isi simulasi)
ALTER TABLE dip_kertas ADD COLUMN q_keluar_pada INTEGER;     -- ms saat quote jual diterima
ALTER TABLE dip_kertas ADD COLUMN tag_jupiter TEXT;          -- JSON tag Jupiter saat sinyal dicatat
ALTER TABLE dip_kertas ADD COLUMN tag_pada INTEGER;          -- ms saat tag dibaca
ALTER TABLE dip_kertas ADD COLUMN dicatat_pada INTEGER;      -- ms saat baris sinyal dibuat (jeda alert → catat)
