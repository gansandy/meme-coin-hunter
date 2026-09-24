-- KECEPATAN job "uji-kertas-nilai" (25 Sep 2026, baris D): dua kueri tanpa indeks yang menahan tick —
-- 1) ujiKertasNilaiTick: "WHERE selesai = 0 ... ORDER BY dinilai_sampai" — full scan + sort tanpa indeks
--    begitu uji_kertas tumbuh (grup conv_kartu* mencatat tiap kartu conviction ke beberapa varian sekaligus).
-- 2) ujiKertasIsiHargaMenunggu (baris A, baru): "WHERE status = 'menunggu_harga'" — full scan juga.
-- Semantik/data tidak berubah, hanya rencana kueri.
CREATE INDEX IF NOT EXISTS idx_uji_kertas_nilai ON uji_kertas(selesai, dinilai_sampai);
CREATE INDEX IF NOT EXISTS idx_uji_kertas_status ON uji_kertas(status);
