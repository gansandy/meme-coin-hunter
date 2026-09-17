# Hasil riset DIPLIQ — dip sesudah alert KOL × tier likuiditas × exit bertahap (17 Sep 2026)

Pra-registrasi: [`docs/riset/RANCANGAN-DIPLIQ.md`](RANCANGAN-DIPLIQ.md) (ditulis & di-commit SEBELUM hasil dijalankan).
Dataset `bt-data.db`; alert 2026-09-03 → 2026-09-16 17:42 UTC (13.0 hari).
Mesin `lib-bt.ts` versi riset S (TTL masuk 120 dtk, gap > 180 dtk → `unresolved`, ledger no-fill penuh); `evaluasi` TIDAK diubah.
Biaya **per tier likuiditas** dari `kurva-quote.md` (bukan `FEE_DEFAULT` rata) + $0,207/tx tetap; jeda masuk 45 dtk.

## 1. Cakupan sinyal — berapa alert bertahan tiap saringan

| tahap | DIP-40 | DIP-50 | DIP-60 |
|---|---:|---:|---:|
| alert KOL beli (solana+robinhood) | 6398 | 6398 | 6398 |
| − token tidak ada di `tokens` | 6397 | 6397 | 6397 |
| − umur token < 30 mnt saat alert | 5439 | 5439 | 5439 |
| punya snapshot di jendela 6 j | 4180 | 4180 | 4180 |
| **dip ≥ X % tersentuh** | 1459 | 1123 | 796 |
| **+ konfirmasi 2 bacaan tanpa low baru** | 1264 | 967 | 682 |

- **DIP-40**: 1264 pemicu, 331 token unik, 96.95 sinyal/hari — tier: <50k 208 · 50-150k 595 · 150-500k 308 · >=500k 153 · ? 0
- **DIP-50**: 967 pemicu, 272 token unik, 74.17 sinyal/hari — tier: <50k 227 · 50-150k 427 · 150-500k 207 · >=500k 106 · ? 0
- **DIP-60**: 682 pemicu, 215 token unik, 52.31 sinyal/hari — tier: <50k 198 · 50-150k 325 · 150-500k 81 · >=500k 78 · ? 0
- **alert polos** (kontrol iii): 4180 pemicu, 626 token unik — tier: <50k 454 · 50-150k 1165 · 150-500k 1273 · >=500k 1288 · ? 0

## 2. SOLANA, modal $38 — angka utama (biaya per tier dari kurva quote)

| sel | pemicu / masuk | token | sinyal/hari | exit terbaik | total | tanpaTerbaik | stres | tanpaFee | unres | kontrol acak (seed≥sel) | vonis |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---|---|
| DIP-40 semua tier | 494 / 430 | 116 | 38.07 | E3 TP30/50+volKering SL35 ts360 | +679.4 | +640.2 | -2270.3 | +1341.3 | 80 | -986.9 (0/200) | ✅ LOLOS |
| DIP-40 <50k | 105 / 99 | 56 | 9.39 | E3 TP30/50+volKering SL25 ts60 | -89.8 | -111.1 | -316.6 | +163.7 | 7 | -346.2 (18/200) | ✗ tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-40 50-150k | 220 / 195 | 52 | 16.96 | E2 TP50/50+tr30 SL35 ts360 | +1152.6 | +906.9 | -582.6 | +1442.3 | 43 | -142.3 (0/200) | ✗ satu hari 78 % dari untung |
| DIP-40 150-500k | 150 / 117 | 18 | 12.13 | E3 TP30/50+volKering SL35 ts60 | +610.2 | +583.8 | +517.4 | +731.4 | 3 | -109.5 (0/200) | ✅ LOLOS |
| DIP-40 >=500k | 19 / 19 | 3 | 2.05 | E1 TP30/50+tr25 SL25 ts360 | +12.9 | -5.9 | -239.3 | +25.7 | 6 | -156.5 (0/200) | ✗ n 19 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤ 0; exit tetangga 1/4 positif |
| DIP-50 semua tier | 367 / 306 | 95 | 28.28 | E2 TP50/50+tr30 SL35 ts360 | +1271.9 | +1026.1 | -555.7 | +1802.8 | 47 | -1314.2 (0/200) | ✗ satu hari 78 % dari untung |
| DIP-50 <50k | 111 / 93 | 54 | 8.8 | E2 TP50/50+tr30 SL35 ts360 | +22.0 | -10.2 | -334.2 | +269.0 | 9 | -445.7 (0/200) | ✗ tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 2/4 positif |
| DIP-50 50-150k | 145 / 134 | 37 | 13.72 | E2 TP50/50+tr30 SL35 ts360 | +1393.7 | +1147.9 | +904.1 | +1613.7 | 11 | -320.0 (0/200) | ✗ satu hari 86 % dari untung |
| DIP-50 150-500k | 93 / 61 | 10 | 7.99 | E3 TP30/50+volKering SL25 ts60 | +174.9 | +144.1 | +174.9 | +231.4 | 0 | -118.0 (0/200) | ✗ satu hari 81 % dari untung |
| DIP-50 >=500k | 18 / 18 | 3 | 5.4 | E1 TP30/50+tr25 SL25 ts360 | -10.8 | -20.4 | -230.5 | +0.9 | 5 | -147.9 (1/200) | ✗ n 18 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤ 0; exit tetangga 0/4 positif |
| DIP-60 semua tier | 220 / 212 | 72 | 17.74 | E2 TP50/50+tr30 SL35 ts360 | +1044.8 | +902.2 | +286.4 | +1443.8 | 17 | -895.5 (0/200) | ✗ satu hari 65 % dari untung |
| DIP-60 <50k | 82 / 79 | 45 | 6.61 | E3 TP30/50+volKering SL25 ts360 | +57.3 | +36.0 | -116.1 | +270.2 | 4 | -342.5 (0/200) | ✗ paruh 2 ≤ 0 |
| DIP-60 50-150k | 97 / 95 | 23 | 10.01 | E2 TP50/50+tr30 SL35 ts360 | +1186.2 | +1043.6 | +820.9 | +1352.0 | 8 | -202.5 (0/200) | ✗ satu hari 78 % dari untung |
| DIP-60 150-500k | 26 / 23 | 6 | 2.27 | E3 TP30/50+volKering SL25 ts360 | +10.7 | -0.4 | +10.7 | +31.9 | 0 | -88.4 (10/200) | ✗ n 23 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 2 ≤ 0; exit tetangga 2/4 positif |
| DIP-60 >=500k | 15 / 15 | 3 | 4.53 | E3 TP30/50+volKering SL25 ts360 | +111.9 | +98.0 | -107.7 | +123.7 | 5 | -126.3 (0/200) | ✗ n 15 < 30; paruh terlalu kecil; satu hari 71 % dari untung |
| ALERT <50k (tanpa DIP) | 270 / 135 | 123 | 20.81 | E2 TP50/50+tr30 SL25 ts60 | +736.0 | +296.3 | -518.2 | +1131.7 | 10 | -335.0 (6/200) | ✗ paruh 1 ≤ 0; satu hari 87 % dari untung |
| ALERT 50-150k (tanpa DIP) | 466 / 295 | 107 | 36.65 | E2 TP50/50+tr30 SL25 ts60 | -225.8 | -307.6 | -1043.0 | +152.6 | 22 | -323.8 (51/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| ALERT 150-500k (tanpa DIP) | 453 / 253 | 56 | 34.86 | E3 TP30/50+volKering SL35 ts360 | +369.7 | +346.3 | -1798.1 | +609.1 | 60 | +90.7 (2/200) | ✅ LOLOS |
| ALERT >=500k (tanpa DIP) | 533 / 315 | 26 | 42.73 | E3 TP30/50+volKering SL25 ts60 | -326.9 | -338.6 | -3039.5 | -133.3 | 72 | -180.5 (193/200) | ✗ tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| ALERT semua tier (tanpa DIP) | 1722 / 998 | 251 | 132.23 | E3 TP30/50+volKering SL25 ts360 | +213.7 | -225.9 | -9162.7 | +1427.1 | 229 | +1151.1 (191/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0 |

## 3. SOLANA, modal $8 — pembanding ukuran

| sel | pemicu / masuk | token | sinyal/hari | exit terbaik | total | tanpaTerbaik | stres | tanpaFee | unres | kontrol acak (seed≥sel) | vonis |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---|---|
| DIP-40 semua tier | 494 / 430 | 116 | 38.07 | E2 TP50/50+tr30 SL35 ts360 | +19.2 | -31.1 | -594.6 | +318.9 | 83 | — | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 2/4 positif; satu hari 91 % dari untung |
| DIP-40 <50k | 105 / 99 | 56 | 9.39 | E3 TP30/50+volKering SL25 ts60 | -52.6 | -56.6 | -98.5 | +34.5 | 7 | — | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-40 50-150k | 220 / 195 | 52 | 16.96 | E2 TP50/50+tr30 SL35 ts360 | +166.0 | +115.7 | -185.1 | +303.6 | 43 | — | ✗ paruh 1 ≤ 0; satu hari 85 % dari untung |
| DIP-40 150-500k | 150 / 117 | 18 | 12.13 | E3 TP30/50+volKering SL35 ts60 | +76.6 | +71.7 | +58.0 | +154.0 | 3 | — | ✅ LOLOS |
| DIP-40 >=500k | 19 / 19 | 3 | 2.05 | E1 TP30/50+tr25 SL25 ts360 | -4.4 | -7.7 | -55.3 | +5.4 | 6 | — | ✗ n 19 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤ 0; exit tetangga 0/4 positif |
| DIP-50 semua tier | 367 / 306 | 95 | 28.28 | E2 TP50/50+tr30 SL35 ts360 | +146.7 | +96.5 | -222.8 | +379.5 | 47 | — | ✗ paruh 1 ≤ 0; satu hari 83 % dari untung |
| DIP-50 <50k | 111 / 93 | 54 | 8.8 | E2 TP50/50+tr30 SL35 ts360 | -29.2 | -35.4 | -101.5 | +56.6 | 9 | — | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-50 50-150k | 145 / 134 | 37 | 13.72 | E2 TP50/50+tr30 SL35 ts360 | +234.9 | +184.7 | +135.7 | +339.7 | 11 | — | ✗ satu hari 91 % dari untung |
| DIP-50 150-500k | 93 / 61 | 10 | 7.99 | E3 TP30/50+volKering SL25 ts60 | +13.8 | +7.9 | +13.8 | +48.7 | 0 | — | ✗ satu hari 83 % dari untung |
| DIP-50 >=500k | 18 / 18 | 3 | 5.4 | E3 TP30/50+volKering SL25 ts360 | -7.9 | -10.2 | -52.3 | +1.1 | 5 | — | ✗ n 18 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤ 0; exit tetangga 0/4 positif |
| DIP-60 semua tier | 220 / 212 | 72 | 17.74 | E2 TP50/50+tr30 SL35 ts360 | +132.0 | +103.0 | -21.8 | +304.0 | 17 | — | ✗ paruh 1 ≤ 0; satu hari 72 % dari untung |
| DIP-60 <50k | 82 / 79 | 45 | 6.61 | E3 TP30/50+volKering SL25 ts360 | -17.3 | -21.3 | -52.6 | +56.9 | 4 | — | ✗ tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 1/4 positif |
| DIP-60 50-150k | 97 / 95 | 23 | 10.01 | E2 TP50/50+tr30 SL35 ts360 | +204.0 | +175.0 | +129.9 | +284.6 | 8 | — | ✗ satu hari 82 % dari untung |
| DIP-60 150-500k | 26 / 23 | 6 | 2.27 | E3 TP30/50+volKering SL25 ts360 | -6.8 | -8.6 | -6.8 | +6.7 | 0 | — | ✗ n 23 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 2 ≤ 0; exit tetangga 1/4 positif |
| DIP-60 >=500k | 15 / 15 | 3 | 4.53 | E3 TP30/50+volKering SL25 ts360 | +17.1 | +14.7 | -27.4 | +26.0 | 5 | — | ✗ n 15 < 30; paruh terlalu kecil; satu hari 76 % dari untung |
| ALERT <50k (tanpa DIP) | 270 / 135 | 123 | 20.81 | E2 TP50/50+tr30 SL25 ts60 | +108.0 | +17.1 | -150.3 | +238.2 | 10 | — | ✗ paruh 1 ≤ 0; satu hari 88 % dari untung |
| ALERT 50-150k (tanpa DIP) | 466 / 295 | 107 | 36.65 | E2 TP50/50+tr30 SL25 ts60 | -151.2 | -167.6 | -316.2 | +32.1 | 22 | — | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| ALERT 150-500k (tanpa DIP) | 453 / 253 | 56 | 34.86 | E3 TP30/50+volKering SL35 ts360 | -24.6 | -29.1 | -461.8 | +128.2 | 60 | — | ✗ tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 2/4 positif |
| ALERT >=500k (tanpa DIP) | 533 / 315 | 26 | 42.73 | E3 TP30/50+volKering SL25 ts60 | -173.9 | -175.8 | -721.0 | -28.1 | 72 | — | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| ALERT semua tier (tanpa DIP) | 1722 / 998 | 251 | 132.23 | E2 TP50/50+tr30 SL25 ts60 | -312.8 | -403.6 | -1685.2 | +277.2 | 156 | — | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |

## 3b. ROBINHOOD, modal $38 — TIDAK punya kurva quote, memakai `FEE_DEFAULT.robinhood` (dilaporkan terpisah)

| sel | pemicu / masuk | token | sinyal/hari | exit terbaik | total | tanpaTerbaik | stres | tanpaFee | unres | kontrol acak (seed≥sel) | vonis |
|---|---|---:|---:|---|---:|---:|---:|---:|---:|---|---|
| DIP-40 semua tier | 770 / 754 | 215 | 59.6 | E2 TP50/50+tr30 SL35 ts60 | -3775.4 | -3894.2 | -5187.6 | -1433.0 | 44 | -2187.8 (200/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-40 <50k | 103 / 98 | 69 | 8.08 | E3 TP30/50+volKering SL35 ts360 | -389.2 | -445.5 | -611.6 | -83.4 | 7 | -308.0 (161/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-40 50-150k | 375 / 369 | 117 | 30.23 | E3 TP30/50+volKering SL25 ts60 | -2500.2 | -2539.8 | -3416.0 | -1461.8 | 25 | -1112.6 (200/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-40 150-500k | 158 / 153 | 40 | 13.21 | E3 TP30/50+volKering SL25 ts360 | -772.9 | -788.0 | -897.8 | -386.1 | 4 | -668.7 (167/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-40 >=500k | 134 / 134 | 11 | 21.75 | E2 TP50/50+tr30 SL35 ts60 | +170.9 | +139.9 | +131.4 | +644.2 | 1 | -370.8 (0/200) | ✗ paruh 2 ≤ 0; satu hari 91 % dari untung |
| DIP-50 semua tier | 600 / 590 | 177 | 46.44 | E3 TP30/50+volKering SL25 ts60 | -3738.7 | -3795.0 | -4895.8 | -1960.8 | 37 | -1996.7 (200/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-50 <50k | 116 / 111 | 73 | 9.01 | E3 TP30/50+volKering SL35 ts360 | -766.8 | -823.1 | -903.5 | -458.1 | 5 | -420.2 (200/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-50 50-150k | 282 / 277 | 85 | 22.69 | E3 TP30/50+volKering SL25 ts60 | -2303.6 | -2343.1 | -3087.9 | -1597.7 | 25 | -1024.1 (200/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-50 150-500k | 114 / 114 | 30 | 9.68 | E3 TP30/50+volKering SL25 ts360 | -634.6 | -646.4 | -906.5 | -278.6 | 9 | -436.4 (197/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-50 >=500k | 88 / 88 | 8 | 14.54 | E2 TP50/50+tr30 SL25 ts60 | +179.5 | +158.5 | +140.0 | +539.3 | 1 | -240.0 (0/200) | ✗ paruh 2 ≤ 0; satu hari 75 % dari untung |
| DIP-60 semua tier | 462 / 458 | 143 | 35.76 | E3 TP30/50+volKering SL35 ts60 | -2184.8 | -3314.0 | -4424.1 | -447.4 | 34 | -1626.6 (199/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-60 <50k | 116 / 114 | 68 | 9.31 | E3 TP30/50+volKering SL35 ts360 | -562.2 | -599.7 | -623.5 | -269.8 | 2 | -472.9 (158/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-60 50-150k | 228 / 226 | 67 | 18.34 | E3 TP30/50+volKering SL35 ts60 | -572.9 | -1702.1 | -2237.4 | +437.3 | 19 | -953.1 (25/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-60 150-500k | 55 / 55 | 15 | 4.98 | E3 TP30/50+volKering SL25 ts60 | -512.9 | -524.5 | -512.9 | -367.1 | 0 | -152.4 (200/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-60 >=500k | 63 / 63 | 5 | 13.43 | E2 TP50/50+tr30 SL35 ts60 | -249.3 | -270.2 | -762.7 | -64.2 | 13 | -135.3 (184/200) | ✗ tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| ALERT <50k (tanpa DIP) | 184 / 128 | 109 | 14.42 | E2 TP50/50+tr30 SL35 ts60 | -35.5 | -154.4 | -555.4 | +377.2 | 16 | -266.4 (3/200) | ✗ tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| ALERT 50-150k (tanpa DIP) | 699 / 488 | 206 | 53.67 | E3 TP30/50+volKering SL25 ts60 | -1569.3 | -1670.4 | -3396.3 | -103.8 | 52 | -1180.2 (199/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| ALERT 150-500k (tanpa DIP) | 820 / 376 | 120 | 63.73 | E3 TP30/50+volKering SL25 ts60 | -947.1 | -981.1 | -2402.1 | +280.4 | 44 | -1008.2 (49/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| ALERT >=500k (tanpa DIP) | 755 / 471 | 44 | 59.92 | E3 TP30/50+volKering SL35 ts60 | -1779.2 | -1798.5 | -2706.3 | -320.8 | 27 | -1243.6 (200/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| ALERT semua tier (tanpa DIP) | 2458 / 1463 | 375 | 188.72 | E3 TP30/50+volKering SL25 ts60 | -4456.7 | -4557.8 | -9050.8 | +62.7 | 136 | -3789.6 (200/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |

## 4. Exit pada titik masuk yang IDENTIK — SOLANA, modal $38

Menguji bagian PW yang bertahan (jual bertahap) + exit volume MP, pada titik masuk yang sama persis.

| titik masuk | exit | n | menang | total | tanpaTerbaik | stres |
|---|---|---:|---:|---:|---:|---:|
| DIP-40 (semua tier) | E1 TP30/50+tr25 SL25 ts60 | 430 | 44 % | -517.7 | -556.9 | -1721.0 |
| DIP-40 (semua tier) | E2 TP50/50+tr30 SL25 ts60 | 430 | 38 % | -179.3 | -266.6 | -1382.6 |
| DIP-40 (semua tier) | E3 TP30/50+volKering SL25 ts60 | 430 | 45 % | +40.3 | +1.0 | -1163.0 |
| DIP-40 (semua tier) | E1 TP30/50+tr25 SL25 ts360 | 430 | 46 % | -697.7 | -736.9 | -2627.7 |
| DIP-40 (semua tier) | E2 TP50/50+tr30 SL25 ts360 | 430 | 38 % | +156.3 | -89.5 | -1831.0 |
| DIP-40 (semua tier) | E3 TP30/50+volKering SL25 ts360 | 430 | 47 % | -103.1 | -142.4 | -2000.4 |
| DIP-40 (semua tier) | E1 TP30/50+tr25 SL35 ts60 | 430 | 50 % | -67.8 | -107.0 | -1950.1 |
| DIP-40 (semua tier) | E2 TP50/50+tr30 SL35 ts60 | 430 | 44 % | +372.2 | +285.0 | -1510.2 |
| DIP-40 (semua tier) | E3 TP30/50+volKering SL35 ts60 | 430 | 51 % | +578.7 | +539.4 | -1303.7 |
| DIP-40 (semua tier) | E1 TP30/50+tr25 SL35 ts360 | 430 | 57 % | -2.7 | -41.9 | -2985.0 |
| DIP-40 (semua tier) | E2 TP50/50+tr30 SL35 ts360 | 430 | 48 % | +861.8 | +616.1 | -2177.8 |
| DIP-40 (semua tier) | E3 TP30/50+volKering SL35 ts360 | 430 | 58 % | +679.4 | +640.2 | -2270.3 |
| DIP-50 (semua tier) | E1 TP30/50+tr25 SL25 ts60 | 306 | 42 % | -453.9 | -493.1 | -1169.6 |
| DIP-50 (semua tier) | E2 TP50/50+tr30 SL25 ts60 | 306 | 42 % | +37.6 | -49.6 | -700.7 |
| DIP-50 (semua tier) | E3 TP30/50+volKering SL25 ts60 | 306 | 44 % | -110.3 | -149.5 | -777.0 |
| DIP-50 (semua tier) | E1 TP30/50+tr25 SL25 ts360 | 306 | 44 % | -699.4 | -738.6 | -2435.3 |
| DIP-50 (semua tier) | E2 TP50/50+tr30 SL25 ts360 | 306 | 36 % | +436.8 | +191.0 | -1361.7 |
| DIP-50 (semua tier) | E3 TP30/50+volKering SL25 ts360 | 306 | 45 % | -193.2 | -232.4 | -1880.1 |
| DIP-50 (semua tier) | E1 TP30/50+tr25 SL35 ts60 | 306 | 48 % | -233.6 | -272.8 | -978.4 |
| DIP-50 (semua tier) | E2 TP50/50+tr30 SL35 ts60 | 306 | 48 % | +330.8 | +243.6 | -436.5 |
| DIP-50 (semua tier) | E3 TP30/50+volKering SL35 ts60 | 306 | 50 % | +470.3 | +431.1 | -225.5 |
| DIP-50 (semua tier) | E1 TP30/50+tr25 SL35 ts360 | 306 | 54 % | -272.0 | -311.3 | -2037.0 |
| DIP-50 (semua tier) | E2 TP50/50+tr30 SL35 ts360 | 306 | 48 % | +1271.9 | +1026.1 | -555.7 |
| DIP-50 (semua tier) | E3 TP30/50+volKering SL35 ts360 | 306 | 56 % | +551.2 | +511.9 | -1164.8 |
| DIP-60 (semua tier) | E1 TP30/50+tr25 SL25 ts60 | 212 | 48 % | +208.1 | +156.5 | -330.6 |
| DIP-60 (semua tier) | E2 TP50/50+tr30 SL25 ts60 | 212 | 45 % | +260.5 | +205.1 | -278.2 |
| DIP-60 (semua tier) | E3 TP30/50+volKering SL25 ts60 | 212 | 50 % | +289.5 | +250.2 | -249.3 |
| DIP-60 (semua tier) | E1 TP30/50+tr25 SL25 ts360 | 212 | 56 % | +890.3 | +741.3 | +132.0 |
| DIP-60 (semua tier) | E2 TP50/50+tr30 SL25 ts360 | 212 | 53 % | +928.4 | +785.8 | +170.0 |
| DIP-60 (semua tier) | E3 TP30/50+volKering SL25 ts360 | 212 | 58 % | +418.3 | +379.1 | -340.1 |
| DIP-60 (semua tier) | E1 TP30/50+tr25 SL35 ts60 | 212 | 56 % | +344.1 | +292.5 | -194.6 |
| DIP-60 (semua tier) | E2 TP50/50+tr30 SL35 ts60 | 212 | 53 % | +446.4 | +391.1 | -92.3 |
| DIP-60 (semua tier) | E3 TP30/50+volKering SL35 ts60 | 212 | 58 % | +779.6 | +740.3 | +240.8 |
| DIP-60 (semua tier) | E1 TP30/50+tr25 SL35 ts360 | 212 | 63 % | +987.8 | +838.8 | +229.4 |
| DIP-60 (semua tier) | E2 TP50/50+tr30 SL35 ts360 | 212 | 60 % | +1044.8 | +902.2 | +286.4 |
| DIP-60 (semua tier) | E3 TP30/50+volKering SL35 ts360 | 212 | 65 % | +883.4 | +844.1 | +125.0 |

## 4b. Diagnostik POST-HOC — exit PW (TP+100 jual 50 % + trailing 51, time stop bersyarat 240 mnt), SOLANA $38

**BUKAN pra-registrasi — jangan dibaca sebagai hasil uji.** Semua exit pra-registrasi §2 memotong di TP +30/+50
dengan time-stop KERAS. Blok ini memisahkan dua hal yang tercampur di §2: (a) berapa besar lever biaya per tier,
(b) apakah exit kecil itu yang membunuh. Kolom `biaya/posisi` = rata-rata $ biaya sesungguhnya yang ditagih.
Gerbang `evaluasi` & kontrol acak tetap dijalankan supaya angka besar di sini tidak dibaca sebagai temuan.

| sel | n | total (biaya tier) | biaya/pos | total (FEE_DEFAULT) | biaya/pos | lever biaya | tanpaTerbaik | stres | kontrol (seed≥sel) | vonis |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| DIP-40 semua | 430 | +2151.1 | $1.44 | +1233.4 | $3.44 | +917.7 | +1654.3 | -818.6 | -866.2 (0/200) | ✗ paruh 1 ≤ 0; satu hari 91 % dari untung |
| DIP-40 <50k | 99 | -675.1 | $2.31 | -804.9 | $3.00 | +129.8 | -728.9 | -938.1 | -547.4 (162/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-40 50-150k | 195 | +2437.6 | $1.41 | +2007.3 | $3.72 | +430.3 | +1940.8 | +516.9 | -76.8 (0/200) | ✗ satu hari 85 % dari untung |
| DIP-40 150-500k | 117 | +428.2 | $0.90 | +116.7 | $3.38 | +311.5 | +384.6 | -72.5 | -199.1 (0/200) | ✗ paruh 1 ≤ 0; satu hari 83 % dari untung |
| DIP-40 >=500k | 19 | -39.7 | $0.62 | -85.8 | $3.13 | +46.1 | -67.2 | -324.8 | -155.6 (10/200) | ✗ n 19 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤ 0; exit tetangga 0/4 positif |
| DIP-50 semua | 306 | +2422.7 | $1.62 | +1823.6 | $3.57 | +599.1 | +1925.9 | +564.3 | -1263.8 (0/200) | ✗ paruh 1 ≤ 0; satu hari 89 % dari untung |
| DIP-50 <50k | 93 | -146.7 | $2.48 | -204.7 | $3.27 | +58.0 | -200.6 | -464.4 | -509.0 (0/200) | ✗ tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 1/4 positif |
| DIP-50 50-150k | 134 | +2757.0 | $1.52 | +2373.9 | $4.03 | +383.1 | +2260.2 | +2198.0 | -305.1 (0/200) | ✗ satu hari 94 % dari untung |
| DIP-50 150-500k | 61 | -83.1 | $0.84 | -206.6 | $3.19 | +123.5 | -115.3 | -845.2 | -267.3 (13/200) | ✗ tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 1/4 positif |
| DIP-50 >=500k | 18 | -104.5 | $0.60 | -139.0 | $2.99 | +34.5 | -110.4 | -324.1 | -157.1 (46/200) | ✗ n 18 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤ 0; exit tetangga 0/4 positif |
| DIP-60 semua | 212 | +1653.0 | $1.77 | +1311.3 | $3.59 | +341.7 | +1340.4 | +829.8 | -980.3 (0/200) | ✗ paruh 1 ≤ 0; satu hari 85 % dari untung |
| DIP-60 <50k | 79 | +26.7 | $2.54 | -17.7 | $3.35 | +44.4 | -27.2 | -211.6 | -455.5 (0/200) | ✗ tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 1/4 positif |
| DIP-60 50-150k | 95 | +2018.4 | $1.55 | +1746.4 | $4.08 | +272.0 | +1705.8 | +1653.1 | -208.0 (0/200) | ✗ paruh 1 ≤ 0; satu hari 94 % dari untung |
| DIP-60 150-500k | 23 | -268.6 | $0.76 | -294.2 | $2.80 | +25.6 | -268.9 | -268.6 | -195.5 (173/200) | ✗ n 23 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| DIP-60 >=500k | 15 | -123.5 | $0.59 | -123.2 | $2.97 | -0.2 | -129.4 | -343.1 | -138.0 (82/200) | ✗ n 15 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤ 0; exit tetangga 0/4 positif |

## 5. Replay SATU rekening $40 (`lib-portofolio.ts`, 1 posisi/chain, cadangan gas $2)

- **solana DIP-40 semua tier** (E3 TP30/50+volKering SL35 ts360)
  - PUSAT: [pusat] saldo $40.00 → $30.81 (realized -9.19) | MDD -28.90 (-52.0 %) terendah $26.63 | fee $60.54 | masuk 75/430, lewat modal 0 ($0.00), lewat slot 355, unresolved 13 (eksposur $122.61)
  - STRES: [stres] saldo $40.00 → $7.57 (realized -32.43) | MDD -34.12 (-81.9 %) terendah $7.57 | fee $15.78 | masuk 23/430, lewat modal 360 ($2160.00), lewat slot 47, unresolved 5 (eksposur $28.81)
- **solana DIP-40 150-500k** (E3 TP30/50+volKering SL35 ts60)
  - PUSAT: [pusat] saldo $40.00 → $59.22 (realized +19.22) | MDD -12.14 (-18.6 %) terendah $37.96 | fee $14.59 | masuk 23/117, lewat modal 0 ($0.00), lewat slot 94, unresolved 1 (eksposur $8.56)
  - STRES: [stres] saldo $40.00 → $45.95 (realized +5.95) | MDD -15.73 (-31.0 %) terendah $30.92 | fee $14.03 | masuk 23/117, lewat modal 0 ($0.00), lewat slot 94, unresolved 1 (eksposur $8.56)
- **solana ALERT 150-500k (tanpa DIP)** (E3 TP30/50+volKering SL35 ts360)
  - PUSAT: [pusat] saldo $40.00 → $12.95 (realized -27.05) | MDD -30.61 (-76.1 %) terendah $9.63 | fee $30.65 | masuk 56/253, lewat modal 0 ($0.00), lewat slot 197, unresolved 20 (eksposur $128.50)
  - STRES: [stres] saldo $40.00 → $6.94 (realized -33.06) | MDD -33.30 (-82.7 %) terendah $6.94 | fee $5.93 | masuk 11/253, lewat modal 210 ($1260.00), lewat slot 32, unresolved 4 (eksposur $24.33)
- **solana DIP-50 50-150k** (E2 TP50/50+tr30 SL35 ts360)
  - PUSAT: [pusat] saldo $40.00 → $54.80 (realized +14.80) | MDD -27.63 (-39.2 %) terendah $30.39 | fee $20.73 | masuk 27/134, lewat modal 0 ($0.00), lewat slot 107, unresolved 5 (eksposur $44.20)
  - STRES: [stres] saldo $40.00 → $7.44 (realized -32.56) | MDD -38.20 (-83.7 %) terendah $7.44 | fee $17.04 | masuk 26/134, lewat modal 1 ($6.00), lewat slot 107, unresolved 5 (eksposur $27.04)
- **solana DIP-60 50-150k** (E2 TP50/50+tr30 SL35 ts360)
  - PUSAT: [pusat] saldo $40.00 → $88.87 (realized +48.87) | MDD -27.38 (-26.6 %) terendah $32.44 | fee $14.75 | masuk 19/95, lewat modal 0 ($0.00), lewat slot 76, unresolved 3 (eksposur $28.57)
  - STRES: [stres] saldo $40.00 → $42.93 (realized +2.93) | MDD -24.89 (-48.5 %) terendah $17.63 | fee $13.32 | masuk 19/95, lewat modal 0 ($0.00), lewat slot 76, unresolved 3 (eksposur $22.17)
- **solana DIP-50 semua tier** (E2 TP50/50+tr30 SL35 ts360)
  - PUSAT: [pusat] saldo $40.00 → $29.73 (realized -10.27) | MDD -42.72 (-62.0 %) terendah $26.21 | fee $43.23 | masuk 52/306, lewat modal 0 ($0.00), lewat slot 254, unresolved 8 (eksposur $68.61)
  - STRES: [stres] saldo $40.00 → $6.37 (realized -33.63) | MDD -35.40 (-84.7 %) terendah $6.37 | fee $8.70 | masuk 13/306, lewat modal 263 ($1578.00), lewat slot 30, unresolved 4 (eksposur $26.53)

## 5b. Konsentrasi per token — sel yang lolos `evaluasi` skenario pusat

| sel | n posisi | token | token terbaik (net) | share token terbaik | total tanpa token terbaik | token untung / rugi |
|---|---:|---:|---|---:|---:|---|
| solana DIP-40 semua tier $38 | 430 | 104 | PAID (+368.8) | 54 % | +310.6 | 47 / 57 |
| solana DIP-40 150-500k $38 | 117 | 14 | PAID (+379.4) | 62 % | +230.8 | 10 / 4 |
| solana ALERT 150-500k (tanpa DIP) $38 | 253 | 37 | ALLINU (+154.4) | 42 % | +215.3 | 14 / 23 |
| solana DIP-40 150-500k $8 | 117 | 14 | PAID (+64.0) | 83 % | +12.7 | 8 / 6 |

## 6. Ringkasan (vonis)

Saringan pra-registrasi §5, berurutan:

| saringan | sel tersisa |
|---|---:|
| sel diuji (3 DIP × 5 kelompok tier × {2 modal Solana + 1 Robinhood} + kontrol tier-tanpa-DIP) | 60 |
| lolos `evaluasi` skenario PUSAT | 4 |
| + lolos skenario STRES (unresolved −100 %) | 1 |
| + mengalahkan kontrol acak-sesudah (≤ 5 % seed ≥ sel) | 1 |
| + n ≥ 30 **dan token unik ≥ 20** | **0** |

- **solana DIP-40 semua tier $38** — E3 TP30/50+volKering SL35 ts360: n 430/494, 116 token, 38.07 sinyal/hari, total +679.4, tanpaTerbaik +640.2, stres -2270.3 (tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0), kontrol 0/200 seed ≥ sel
- **solana DIP-40 150-500k $38** — E3 TP30/50+volKering SL35 ts60: n 117/150, 18 token, 12.13 sinyal/hari, total +610.2, tanpaTerbaik +583.8, stres +517.4 (LOLOS), kontrol 0/200 seed ≥ sel
- **solana ALERT 150-500k (tanpa DIP) $38** — E3 TP30/50+volKering SL35 ts360: n 253/453, 56 token, 34.86 sinyal/hari, total +369.7, tanpaTerbaik +346.3, stres -1798.1 (tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0), kontrol 2/200 seed ≥ sel
- **solana DIP-40 150-500k $8** — E3 TP30/50+volKering SL35 ts60: n 117/150, 18 token, 12.13 sinyal/hari, total +76.6, tanpaTerbaik +71.7, stres +58.0 (satu hari 62 % dari untung), kontrol —

## 7. Keterbatasan yang wajib dibaca bersama angka di atas

1. **Biaya per tier bersandar pada 8 token, satu snapshot waktu.** Tier $50–150k, $150–500k dan ≥$500k masing-masing
   hanya **satu** token di `kurva-quote.md` (lockinu / ELON / PAID). Tier <$50k punya 5. Kalau angka itu meleset,
   seluruh tabel bergeser — besarnya lever biaya terukur di §4b ($0,6–0,8 per posisi).
2. **Robinhood tidak punya kurva quote** → `FEE_DEFAULT.robinhood` (rugi putaran 7 % + $0,54). Angka §3b karena itu
   tidak bisa dipakai menilai hipotesis biaya; ia dilaporkan supaya tidak ada sel yang disembunyikan.
3. **Likuiditas dari `token_snapshots.liquidity_usd` (DexScreener)** — `kurva-quote.md` §5.4 menunjukkan angka ini bisa
   basi dan bahkan bertentangan dengan quote (ILY dilaporkan $967 tetapi quote $38 hanya rugi 2,3 % lewat 3 hop).
   Jadi tier di sini adalah **proksi**, bukan kedalaman sesungguhnya.
4. **Volume 5 mnt = selisih `vol24h`**, eksak hanya untuk token < 24 jam (warisan MP); di atas itu proksi berisik.
   Exit E3 yang paling sering menang bergantung pada deret ini.
5. **Konfirmasi 2 bacaan menambah ± 2 menit latensi** di atas jeda 45 dtk — itu sebabnya angka DIP di sini tidak
   sebanding satu-satu dengan riset PW (yang masuk pada snapshot dip pertama).
6. **60 sel diuji.** Pada α = 5 % diharapkan ± 3 sel "menang" karena kebetulan; 4 sel lolos skenario pusat.

## 8. Ringkasan (12 baris)

1. **Tidak ada sel yang lolos semua saringan pra-registrasi.** 60 sel → 4 lolos `evaluasi` pusat → 1 bertahan di
   skenario stres & mengalahkan kontrol acak → **0** yang juga memenuhi guard "n ≥ 30 **dan** token unik ≥ 20".
2. Sel yang nyaris: **solana DIP-40 150-500k $38**, exit **E3 TP30/50+volKering SL35 ts60** — n 117/150 posisi, 18 token pemicu,
   total +610.2, tanpa-terbaik +583.8, **stres +517.4** (hanya 3 unresolved), kedua paruh positif, 4/4 exit tetangga positif.
3. Ia mengalahkan **ketiga** kontrol: acak-sesudah 0/200 seed (median -109.5); DIP tanpa tier (+679.4 tapi stres negatif);
   tier tanpa DIP (+369.7, stres -1798.1).
4. **Yang membunuhnya: konsentrasi.** 62.2 % untungnya dari SATU token (PAID); tanpa token itu +230.8 atas 117 posisi, dan hanya 14 token yang benar-benar terisi (10 untung / 4 rugi).
5. Kelayakan: **12.13 sinyal/hari**, tetapi dengan 1 posisi/chain replay satu rekening hanya mengambil
   undefined/undefined (undefined lewat slot): $40 → $undefined (stres $[object Object]), MDD undefined %.
6. **Lever biaya per tier NYATA dan besar di Solana** (§4b): biaya sesungguhnya **$1,44/posisi** (biaya per tier)
   vs **$3,44/posisi** (`FEE_DEFAULT`) pada DIP-40 — **$2,00/posisi ≈ 5,3 % dari modal $38**, +$917,7 atas 430 posisi.
   Di tier $150–500k biayanya turun sampai **$0,90/posisi**. Jadi premis biaya `kurva-quote` **terkonfirmasi**.
7. **Tetapi tier paling likuid bukan yang menghasilkan.** ≥$500k Solana hanya 15–19 pemicu dari 3 token (n < 30,
   tidak bisa dinilai); yang positif justru tier menengah $50–500k — sejalan `kurva-quote` §7.2: token termurah
   diputar adalah token yang paling kecil peluang geraknya.
8. **Exit pra-registrasi "TP kecil + time-stop keras" memang merusak** (§4 vs §4b): pada titik masuk yang IDENTIK,
   exit PW (TP+100 jual 50 % + trailing 51, time stop bersyarat 240 mnt) memberi +$1.653…+$2.757 di sel yang sama.
   Pelajaran "jual 2 irisan" dari riset PW **bukan** "pasang TP +30/+50".
9. **Namun cabang post-hoc itu pun mati di gerbang kejujuran: 0 dari 15 sel lolos `evaluasi`**, hampir semua karena
   **satu hari menyumbang 83–94 % untung** (DIP-50 50-150k: +$2.757 total, 94 % dari satu hari). Angka besar, satu hari.
10. **Robinhood rugi di setiap sel** (§3b): −$249 … −$4.558 tanpa-terbaik; dua sel ≥$500k positif tapi gagal pecah-waktu.
11. **Vonis jujur: H1 TIDAK terbukti.** Biaya memang turun 2,3× dengan memilih tier likuid, tetapi hasilnya tetap
    ditentukan satu token (PAID) atau satu hari. **Jangan pasang varian DIPLIQ.** Yang layak: rekam quote roundtrip
    NYATA per token saat sinyal (bukan tabel 8 token), lalu uji ulang tier $50–500k saat token unik ≥ 30 (kini 14–37).
12. Aturan `evaluasi` tidak diubah; `lib-bt.ts`, `config.ts`, `index.ts`, `src2/belajar/*` tidak disentuh; tidak ada deploy.

