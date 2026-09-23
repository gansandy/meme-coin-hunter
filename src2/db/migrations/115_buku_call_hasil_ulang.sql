-- PENILAIAN ULANG BUKU CALL (23 Sep 2026): GMGN token_kline hanya mengembalikan 100 lilin TERAKHIR per panggilan.
-- Semua penilaian dengan jendela > 100 lilin (1m sesudah ±1,6 j, 5m sesudah ±8 j) memakai harga_call/harga_masuk dari
-- lilin yang salah (jauh sesudah call). fetchKlineOpenRentang kini berhalaman; hasil lama dihapus supaya dinilai ulang
-- (job buku-call-hasil, call terbaru dulu). Sumber mentah buku_call tidak disentuh.
DELETE FROM buku_call_hasil;
-- Wallet pra-pump bergantung pada ts_mulai_pump yang salah → dihapus dan dicari ulang. Pra-call (waktu call) tetap sah.
DELETE FROM buku_call_wallet WHERE peran = 'pra_pump';
DELETE FROM buku_call_wallet_cek WHERE peran = 'pra_pump';
DELETE FROM buku_call_ssw;
