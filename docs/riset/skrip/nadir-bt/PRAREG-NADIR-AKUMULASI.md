# PRAREGISTRASI — NADIR + AKUMULASI DOMPET (25 Sep 2026 19:20 WIB, dibekukan sebelum data maju)

Asal: alur @magersih (x.com/magersih/status/2103004003294658674, WolfBrain): bekas runner → dump ke dasar → harga datar →
dompet bagus mulai mengumpulkan → pack/beli berulang → harga belum jauh → riset → keputusan. Riset dompet 25 Sep: pack yang
datang SESUDAH harga naik lebih buruk → kunci = "harga belum jauh naik".

## Populasi
Semua posisi paper nadir (grup nadir_e3; pemicu = sentuh 10–30 % dari puncak ≥3× harga alert KOL pertama), sejak nadir benar-benar
hidup 25 Sep 16:04 WIB (perbaikan 1888d44). Masuk = harga pemicu; exit E3 (jual semua 3×), 7 hari.

## Tanda (dihitung HANYA dari token_snapshots dengan ts ≤ waktu pemicu)
- DATAR: harga maks / harga min dalam 6 jam sebelum pemicu ≤ 1,5.
- AKUMULASI: holder_count snapshot pemicu ≥ 1,05 × holder_count ±6 jam sebelumnya DAN buys1h > sells1h pada snapshot pemicu.
- Kelompok A = DATAR & AKUMULASI; kelompok B = sisanya. Token tanpa data holder/buys → "tak ternilai" (tidak masuk A maupun B).

## Kriteria (dinilai saat ≥ 40 posisi nadir_e3 tutup/lewat 7 hari ATAU 9 Okt 2026)
Hipotesis: rata-rata hasil A > B setelah biaya 3 %, dan A > 0. Lulus bila selisih A−B > 0 dengan bootstrap per hari CI90 di atas nol
dan A positif di kedua paruh waktu. Gagal = tanda ini tidak dipakai; tidak diutak-atik ambangnya.
