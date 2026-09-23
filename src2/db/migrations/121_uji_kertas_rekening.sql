-- Rekening paper per grup uji (24 Sep 2026, arahan Astra): status posisi lengkap, bukan hanya hasil.
--   aktif        = posisi paper terbuka (masuk rekening)
--   tutup        = keluar penuh (TP) atau 7 hari lewat
--   tidak_terisi = sinyal tercatat tetapi slot penuh / rekening kena batas rugi (tidak masuk rekening)
--   unknown      = harga masuk tidak tersedia (tidak ada quote) — tidak dihitung profit 0
ALTER TABLE uji_kertas ADD COLUMN status TEXT;
ALTER TABLE uji_kertas ADD COLUMN alasan_status TEXT;
