-- MODE EXIT TANGGA "M3" (25 Sep 2026, docs/riset/skrip/moonbag-bt/HASIL-MOONBAG.md): state inkremental untuk grup
-- ujiKertas dengan field grup.tangga (jual bertahap 1/3@3x, 1/3@10x, sisa trailing 50% dari puncak SESUDAH 10x).
-- Dinilai berdampingan dengan varian A/D lama (kolom lama tidak berubah); hanya baris grup ber-tangga yang mengisi ini.
-- tangga_json = { tahapIdx, porsiTerjual, grossX, keluarSemua } — puncak dipakai ULANG dari kolom puncak_x yang sudah ada.
ALTER TABLE uji_kertas ADD COLUMN tangga_json TEXT;
