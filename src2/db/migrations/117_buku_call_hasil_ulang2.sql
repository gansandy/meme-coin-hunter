-- PENILAIAN ULANG KEDUA (23 Sep 2026 malam): validasi 24 sampel vs GeckoTerminal menemukan harga call diambil dari lilin
-- MENIT BERIKUTNYA bila call terjadi di tengah menit (hargaPada di bukuCall.ts) → harga call bisa sudah memuat lonjakan
-- sesudah call (+33 % pada contoh Robinhood 0xdb9016…). Diperbaiki; hasil yang dinilai sejak 115 dihapus supaya dinilai ulang.
DELETE FROM buku_call_hasil;
DELETE FROM buku_call_wallet WHERE peran = 'pra_pump';
DELETE FROM buku_call_wallet_cek WHERE peran = 'pra_pump';
DELETE FROM buku_call_ssw;
