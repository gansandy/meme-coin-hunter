# Cara masuk & keluar dompet PEMENANG — transaksi nyata GMGN (25 Sep 2026 malam)

Sumber: GMGN web `/vas/api/v1/token_traders/robinhood/<ca>` (urut realized profit, buang pool/bot/sandwich, ≥2 beli, <1500 tx) →
12 dompet teratas per token; riwayat lengkap `/vas/api/v1/wallet_activity/robinhood?wallet&token` (harga & USD per transaksi);
candle 1h `/api/v1/token_kline`. "Posisi" = letak harga transaksi dalam rentang high–low 7 hari sebelumnya (0 = dasar/support,
1 = puncak/resistance). Token: PONS, INDEX, OPTIMUS, PAIR (Robinhood; koin Jewawut). Bias: hanya token yang sudah jadi pemenang.

## Gabungan (48 dompet)
- Acuan (setiap jam): median 0,41 · kuintil 26/22/21/17/13 %
- BELI n=1945: median 0,65 · 15/14/16/18/36 %
- JUAL n=2916: median 0,68 · 17/14/14/18/37 %
→ rata-rata pemenang TIDAK membeli di dasar rentang; dua tipe bercampur:

## Tipe A — masuk sangat awal, jual bertahap sepanjang kenaikan (untung $ terbesar)
PONS: 0x7e3b… beli 35× mulai MC 7,1M, jual 249× median 57× rata (untung $4,6 jt); 0xf033… 10 beli di MC ±0,8M, jual 109×
median 598× ($2,1 jt); 0x194d… mulai 2,2M, jual 35× ($1,5 jt); 0x74fa… mulai 2,9M, 83× ($1,4 jt); 0x6786… mulai 4,1M, 90×.
INDEX: 0x491f… mulai 632K jual 15×; 0x5638… 437K 37×; 0x2f25… 119K 152×. OPTIMUS/PAIR: beli di MC 1–6K, jual 14–1.114×.
Pola: sedikit beli, puluhan–ratusan jual sepanjang naik.

## Tipe B — swing SUPPORT–RESISTANCE (gaya Jewawut)
| dompet | token | posisi beli | posisi jual | siklus | untung |
|---|---|---|---|---|---|
| 0x22b58176fd87a0d98bac34b5cc75ffecb64add71 | PONS | 0,18 | 0,68 | 6 | $1,92 jt |
| 0x846113… | INDEX | 0,37 | 0,87 | 0 | $300K |
| 0x72a7d7… | INDEX | 0,22 | 0,94 | 0 | $174K |
| 0x629556… | INDEX | 0,25 | 0,57 | 12 | $165K |
| 0xddbcdf… | INDEX | 0,21 | 0,48 | 2 | $212K |
| 0xc099d8… | PAIR | 0,06 | 0,75 | 1 | $155K |
| 0x455c9b… | PAIR | 0,01 | 0,45 | 4 | $120K |
| 0x774915… | OPTIMUS | 0,39 | 0,76 | 0 | $16K |
±1 dari 4 pemenang = tipe B.

## Langkah berikut (direktur)
1. Kumpulkan dompet tipe B dari lebih banyak token Robinhood mapan; pantau BELI mereka live lewat rh_swap (perekam hidup lagi 25 Sep).
2. Turunkan aturan entry/exit dari zona tempat mereka beli/jual (bukan angka karangan) — gabung dengan zona S/R 4H (agen sr-swing).
