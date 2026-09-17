# Riset P — scalping "SC" di PROKSI semesta sempit (17 Sep 2026)

Pertanyaan: riset I membuktikan di semesta LUAS bahwa **TP kecil jual 100 % adalah exit terburuk** (TP +20 % jual 100 %:
0/9 kombinasi dengan tanpa-terbaik > 0, rata-rata −$588). User membantah bahwa semestanya ngawur — "proyek bagus itu
cuma ada beberapa, paling 30 sehari" — dan bahwa "$40 bisa jadi $100 sehari karena berkali-kali putaran buy-sell".
Riset P menguji apakah **semesta sempit membalik kesimpulan itu**.

Perintah ulang: `BT_DB=<path bt-data.db> npx tsx src2/alat/bt-sc.ts` (± `--modal 40 --hari 15 --jeda 45 --minN 30`). Skrip: `src2/alat/bt-sc.ts`.

## Semesta proksi (batasan, wajib dibaca)

`dex_trending` baru mulai direkam ±1 hari lalu → **tidak ada semesta trending historis**. Proksi yang dipakai: token X ada
"di dalam semesta" pada waktu t bila (a) ≥ 3 handle KOL berbeda membeli X dalam 6 jam sebelum t, (b) likuiditas snapshot
terakhir ≤ t ≥ $15k, (c) umur pool (t − `pair_created_at`) ≤ 48 jam. Dihitung ulang di **setiap titik waktu**, hanya dari data ≤ t.

| besaran | nilai |
|---|---|
| token kandidat (pernah memenuhi a+c) | 109 |
| token yang benar-benar masuk semesta (a+b+c pada ≥ 1 snapshot) | **90** |
| hari data | 14 |
| token semesta per hari | **6.4** |
| titik snapshot di dalam semesta | 14947 |
| lolos tarikan 10–20 % dari puncak 60 mnt | 2407 |
| + lolos "pantulan, 3 bacaan tak membuat low baru" | 737 (= sinyal SC-tanpaVol) |
| + lolos syarat volume | **220** (= sinyal SC) |
| sinyal SC per hari | **15.7** (tanpa syarat volume 52.6) |

Semesta ini memang **puluhan token per hari**, persis seperti yang user maksud — kritik user soal "semesta ngawur" **benar**
sebagai deskripsi semesta; pertanyaannya tinggal apakah itu mengubah hasil uang.

**Sumber syarat volume** (token_snapshots ekspor ini tidak punya `vol1h_usd`/`buys1h`/`sells1h`): dari 737 titik yang sampai ke
uji volume, **17.8 %** dinilai dari `mikro_token` (beli_usd+jual_usd per ember — lebih jujur) dan **81.5 %** dari proksi
Δvol24h (`vol24h(t) − vol24h(t−5m)` vs `(vol24h(t) − vol24h(t−30m))/6`); 5 titik tidak punya data volume sama sekali dan otomatis gugur.

## Hasil grid (TP 15/20/30 × SL 8/10/15 × time stop 30/45/90 = 27 kombinasi)

### Model biaya: FEE NYATA per chain (pct + slippage 1,5 % + biaya tetap tiap beli & jual)

**Modal $8/posisi** — dari 27 kombinasi: total > 0 pada **0**, tanpa-terbaik > 0 pada **0**, LOLOS uji ketat pada **0**.
Rata-rata total semua kombinasi -95.34; rata-rata per posisi -1.21.

| exit | n | token | menang % | total $ | per posisi $ | tanpa terbaik | paruh 1/2 | tetangga lib | tetangga grid | hari terbesar | DD $ | tanpa fee | mnt median | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TP+30 SL−8 ts30m | 80 | 35 | 18.8 | -85.55 | -1.07 | -87.31 | -60.02 / -28.61 (n 50/30) | [-91.1 -105.1 -90.3 -85.5] | [-95.2 -89.9 -87.6] | 0 % | -86.77 | -11.81 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−8 ts90m | 80 | 35 | 20 | -87.50 | -1.09 | -89.26 | -59.89 / -30.69 (n 50/30) | [-87.3 -110.3 -94.9 -87.5] | [-96.4 -88.3 -87.6] | 0 % | -88.73 | -15.77 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−8 ts45m | 80 | 35 | 18.8 | -87.56 | -1.09 | -89.33 | -60.70 / -29.95 (n 50/30) | [-91.1 -101.8 -95.2 -87.6] | [-96.4 -87.9 -85.5] | 0 % | -88.79 | -13.80 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts45m | 78 | 35 | 20.5 | -87.92 | -1.13 | -89.68 | -63.48 / -27.52 (n 50/28) | [-93.8 -102.0 -93.8 -87.9] | [-96.5 -87.6 -89.9] | 0 % | -89.15 | -17.63 | 12 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts90m | 78 | 35 | 23.1 | -88.27 | -1.13 | -90.03 | -64.41 / -26.94 (n 50/28) | [-88.7 -109.9 -95.1 -88.3] | [-97.6 -87.5 -87.9] | 0 % | -89.50 | -18.13 | 12 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts30m | 79 | 35 | 20.3 | -89.92 | -1.14 | -91.69 | -65.79 / -27.22 (n 50/29) | [-93.8 -107.9 -94.2 -89.9] | [-99.4 -85.5 -87.9] | 0 % | -91.15 | -17.88 | 12 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts30m | 78 | 35 | 21.8 | -92.61 | -1.19 | -94.38 | -68.90 / -26.80 (n 49/29) | [-101.2 -112.0 -97.2 -92.6] | [-96.3 -89.9 -92.9] | 0 % | -93.84 | -19.41 | 18.8 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts45m | 76 | 35 | 23.7 | -92.91 | -1.22 | -94.67 | -66.91 / -29.08 (n 49/27) | [-101.2 -104.6 -97.4 -92.9] | [-96.2 -87.9 -92.6] | 0 % | -94.14 | -23.58 | 17.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts30m | 81 | 35 | 21 | -95.21 | -1.18 | -96.22 | -65.27 / -31.54 (n 51/30) | [-99.7 -113.5 -85.5 -95.2] | [-98.4 -99.4 -96.4] | 0 % | -95.71 | -21.28 | 10 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts90m | 75 | 35 | 25.3 | -94.57 | -1.26 | -96.34 | -69.24 / -28.42 (n 49/26) | [-95.9 -116.7 -101.3 -94.6] | [-99.3 -88.3 -92.9] | 0 % | -95.80 | -26.84 | 17.7 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts45m | 77 | 35 | 28.6 | -96.18 | -1.25 | -97.19 | -66.67 / -31.11 (n 50/27) | [-104.1 -100.9 -92.9 -96.2] | [-98.5 -96.5 -96.3] | 0 % | -96.68 | -26.10 | 16.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts30m | 79 | 35 | 26.6 | -96.30 | -1.22 | -97.31 | -68.28 / -29.62 (n 50/29) | [-104.1 -109.4 -92.6 -96.3] | [-99.5 -99.4 -96.2] | 0 % | -96.80 | -23.03 | 16.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts90m | 81 | 35 | 22.2 | -96.37 | -1.19 | -97.38 | -64.35 / -33.62 (n 51/30) | [-96.2 -119.2 -87.5 -96.4] | [-98.0 -97.6 -96.4] | 0 % | -96.86 | -24.31 | 10 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts45m | 81 | 35 | 21 | -96.43 | -1.19 | -97.44 | -65.15 / -32.88 (n 51/30) | [-99.7 -110.3 -87.6 -96.4] | [-98.9 -96.5 -95.2] | 0 % | -96.93 | -21.51 | 10 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts45m | 79 | 35 | 24.1 | -96.50 | -1.22 | -97.51 | -68.55 / -29.55 (n 51/28) | [-101.4 -104.9 -87.9 -96.5] | [-100.7 -96.4 -99.4] | 0 % | -97.00 | -25.98 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts90m | 76 | 35 | 35.5 | -97.31 | -1.28 | -97.95 | -67.15 / -31.02 (n 50/26) | [-98.5 -109.4 -98.5 -97.3] | [-99.3 -99.6 -98.5] | 0 % | -97.45 | -26.51 | 15 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts90m | 79 | 35 | 25.3 | -97.60 | -1.24 | -98.61 | -69.48 / -29.72 (n 51/28) | [-97.8 -113.9 -88.3 -97.6] | [-99.6 -96.4 -96.5] | 0 % | -98.10 | -27.32 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts90m | 81 | 35 | 25.9 | -98.00 | -1.21 | -98.64 | -65.60 / -33.26 (n 51/30) | [-98.3 -114.2 -93.2 -98.0] | [-96.4 -99.6 -98.9] | 0 % | -98.14 | -19.76 | 9.3 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts30m | 81 | 35 | 24.7 | -98.42 | -1.22 | -99.05 | -66.52 / -32.76 (n 51/30) | [-101.4 -112.1 -92.1 -98.4] | [-95.2 -103.2 -98.9] | 0 % | -98.55 | -18.54 | 9.3 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts45m | 77 | 35 | 32.5 | -98.45 | -1.28 | -99.09 | -68.61 / -30.70 (n 50/27) | [-102.3 -104.9 -95.5 -98.5] | [-96.2 -100.7 -99.5] | 0 % | -98.59 | -24.69 | 15 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts45m | 81 | 35 | 24.7 | -98.90 | -1.22 | -99.53 | -66.40 / -33.36 (n 51/30) | [-101.4 -110.4 -93.3 -98.9] | [-96.4 -100.7 -98.4] | 0 % | -99.03 | -18.77 | 9.3 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts30m | 79 | 35 | 30.4 | -99.46 | -1.26 | -100.09 | -70.20 / -30.11 (n 50/29) | [-102.3 -110.8 -95.8 -99.5] | [-96.3 -103.2 -98.5] | 0 % | -99.59 | -19.72 | 15 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts90m | 76 | 35 | 28.9 | -99.25 | -1.31 | -100.26 | -69.65 / -31.20 (n 50/26) | [-100.3 -111.6 -94.6 -99.3] | [-97.3 -97.6 -96.2] | 0 % | -99.75 | -28.55 | 16.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts90m | 79 | 35 | 29.1 | -99.63 | -1.26 | -100.27 | -68.70 / -31.79 (n 51/28) | [-99.6 -109.6 -94.1 -99.6] | [-97.6 -98.0 -100.7] | 0 % | -99.77 | -27.15 | 10.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts30m | 80 | 35 | 22.5 | -99.36 | -1.24 | -100.37 | -70.92 / -30.05 (n 51/29) | [-101.4 -111.1 -89.9 -99.4] | [-103.2 -95.2 -96.5] | 0 % | -99.86 | -27.20 | 11.3 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts45m | 79 | 35 | 26.6 | -100.69 | -1.27 | -101.33 | -70.17 / -31.38 (n 51/28) | [-103.6 -105.3 -93.0 -100.7] | [-96.5 -98.9 -103.2] | 0 % | -100.83 | -26.45 | 10.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts30m | 80 | 35 | 25 | -103.18 | -1.29 | -103.82 | -72.16 / -31.88 (n 51/29) | [-103.6 -110.7 -96.1 -103.2] | [-99.4 -98.4 -100.7] | 0 % | -103.32 | -24.74 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |

**Modal $40/posisi** — dari 27 kombinasi: total > 0 pada **0**, tanpa-terbaik > 0 pada **0**, LOLOS uji ketat pada **0**.
Rata-rata total semua kombinasi -337.04; rata-rata per posisi -4.28.

| exit | n | token | menang % | total $ | per posisi $ | tanpa terbaik | paruh 1/2 | tetangga lib | tetangga grid | hari terbesar | DD $ | tanpa fee | mnt median | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TP+30 SL−8 ts30m | 80 | 35 | 21.3 | -284.67 | -3.56 | -293.78 | -212.41 / -89.96 (n 50/30) | [-313.0 -388.6 -309.0 -284.7] | [-331.8 -308.9 -295.0] | 0 % | -293.25 | -59.04 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−8 ts90m | 80 | 35 | 21.3 | -294.65 | -3.68 | -303.77 | -211.75 / -100.60 (n 50/30) | [-293.6 -425.6 -333.6 -294.7] | [-337.7 -302.7 -295.0] | 0 % | -303.23 | -78.83 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−8 ts45m | 80 | 35 | 20 | -295.01 | -3.69 | -304.13 | -215.88 / -96.83 (n 50/30) | [-313.0 -377.9 -334.0 -295.0] | [-338.0 -301.0 -284.7] | 0 % | -303.60 | -69.00 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts45m | 78 | 35 | 23.1 | -300.97 | -3.86 | -310.09 | -230.28 / -88.39 (n 50/28) | [-331.1 -379.3 -331.2 -301.0] | [-342.5 -295.0 -308.9] | 0 % | -309.55 | -88.16 | 12 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts90m | 78 | 35 | 24.4 | -302.74 | -3.88 | -311.85 | -235.05 / -85.38 (n 50/28) | [-304.9 -423.8 -338.5 -302.7] | [-348.1 -294.7 -301.0] | 0 % | -311.32 | -90.67 | 12 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts30m | 79 | 35 | 21.5 | -308.93 | -3.91 | -318.04 | -242.03 / -84.59 (n 50/29) | [-331.1 -403.1 -330.5 -308.9] | [-354.9 -284.7 -301.0] | 0 % | -317.51 | -89.42 | 12 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts30m | 78 | 35 | 24.4 | -325.07 | -4.17 | -334.19 | -260.31 / -82.46 (n 49/29) | [-375.4 -426.2 -348.5 -325.1] | [-341.7 -308.9 -331.0] | 0 % | -333.65 | -97.04 | 18.8 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts30m | 81 | 35 | 23.5 | -331.76 | -4.10 | -337.09 | -236.97 / -104.95 (n 51/30) | [-354.7 -429.3 -284.7 -331.8] | [-348.4 -354.9 -338.0] | 0 % | -336.58 | -106.40 | 10 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts45m | 76 | 35 | 26.3 | -331.00 | -4.36 | -340.12 | -250.13 / -98.57 (n 49/27) | [-375.4 -394.7 -354.3 -331.0] | [-345.4 -301.0 -325.1] | 0 % | -339.58 | -117.91 | 17.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts90m | 81 | 35 | 23.5 | -337.66 | -4.17 | -342.99 | -232.23 / -115.59 (n 51/30) | [-336.6 -468.7 -294.7 -337.7] | [-346.3 -348.1 -338.0] | 0 % | -342.48 | -121.55 | 10 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts45m | 81 | 35 | 22.2 | -338.02 | -4.17 | -343.36 | -236.35 / -111.83 (n 51/30) | [-354.7 -419.1 -295.0 -338.0] | [-350.9 -342.5 -331.8] | 0 % | -342.84 | -107.55 | 10 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts30m | 79 | 35 | 27.8 | -341.66 | -4.33 | -347.00 | -254.92 / -96.90 (n 50/29) | [-388.3 -410.8 -325.1 -341.7] | [-358.1 -354.9 -345.4] | 0 % | -346.49 | -115.17 | 16.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts45m | 79 | 35 | 25.3 | -342.52 | -4.34 | -347.86 | -253.90 / -98.79 (n 51/28) | [-367.6 -392.1 -301.0 -342.5] | [-364.2 -338.0 -354.9] | 0 % | -347.35 | -129.92 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts90m | 81 | 35 | 25.9 | -346.29 | -4.28 | -349.74 | -238.89 / -113.80 (n 51/30) | [-347.7 -443.4 -321.7 -346.3] | [-337.7 -358.7 -350.9] | 0 % | -349.24 | -98.80 | 9.3 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts90m | 75 | 35 | 26.7 | -341.47 | -4.55 | -350.58 | -261.83 / -97.33 (n 49/26) | [-345.9 -460.8 -376.8 -341.5] | [-363.1 -302.7 -331.0] | 0 % | -350.05 | -134.20 | 17.7 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts45m | 77 | 35 | 29.9 | -345.45 | -4.49 | -350.78 | -246.64 / -108.97 (n 50/27) | [-388.3 -374.0 -331.0 -345.4] | [-357.4 -342.5 -341.7] | 0 % | -350.27 | -130.51 | 16.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts30m | 81 | 35 | 24.7 | -348.44 | -4.30 | -351.88 | -243.63 / -111.20 (n 51/30) | [-364.0 -422.7 -315.8 -348.4] | [-331.8 -374.7 -350.9] | 0 % | -351.38 | -92.68 | 9.3 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts90m | 79 | 35 | 26.6 | -348.13 | -4.41 | -353.46 | -258.67 / -99.62 (n 51/28) | [-349.2 -442.2 -302.7 -348.1] | [-358.7 -337.7 -342.5] | 0 % | -352.95 | -136.58 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts45m | 81 | 35 | 24.7 | -350.90 | -4.33 | -354.34 | -243.01 / -114.28 (n 51/30) | [-364.0 -419.6 -322.0 -350.9] | [-338.0 -364.2 -348.4] | 0 % | -353.84 | -93.87 | 9.3 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts90m | 76 | 35 | 35.5 | -353.68 | -4.65 | -357.12 | -249.39 / -110.68 (n 50/26) | [-357.6 -421.3 -359.5 -353.7] | [-363.1 -358.7 -357.4] | 0 % | -356.62 | -132.53 | 15 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts30m | 80 | 35 | 23.8 | -354.87 | -4.44 | -360.21 | -265.99 / -99.04 (n 51/29) | [-367.6 -417.0 -308.9 -354.9] | [-374.7 -331.8 -342.5] | 0 % | -359.69 | -135.98 | 11.3 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts45m | 77 | 35 | 32.5 | -357.40 | -4.64 | -360.85 | -256.92 / -106.88 (n 50/27) | [-379.5 -394.6 -341.8 -357.4] | [-345.4 -364.2 -358.1] | 0 % | -360.35 | -123.45 | 15 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts30m | 79 | 35 | 30.4 | -358.10 | -4.53 | -361.54 | -265.04 / -99.45 (n 50/29) | [-379.5 -418.0 -339.0 -358.1] | [-341.7 -374.7 -357.4] | 0 % | -361.04 | -98.61 | 15 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts90m | 79 | 35 | 29.1 | -358.70 | -4.54 | -362.14 | -254.90 / -110.19 (n 51/28) | [-358.6 -420.0 -330.3 -358.7] | [-348.1 -346.3 -364.2] | 0 % | -361.64 | -135.77 | 10.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts45m | 79 | 35 | 26.6 | -364.19 | -4.61 | -367.64 | -262.43 / -108.15 (n 51/28) | [-378.9 -394.4 -324.7 -364.2] | [-342.5 -350.9 -374.7] | 0 % | -367.14 | -132.27 | 10.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts90m | 76 | 35 | 30.3 | -363.14 | -4.78 | -368.48 | -261.74 / -111.57 (n 50/26) | [-366.5 -432.9 -341.5 -363.1] | [-353.7 -348.1 -345.4] | 0 % | -367.97 | -142.75 | 16.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts30m | 80 | 35 | 25 | -374.67 | -4.68 | -378.11 | -272.65 / -108.41 (n 51/29) | [-378.9 -415.1 -338.0 -374.7] | [-354.9 -348.4 -364.2] | 0 % | -377.61 | -123.72 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |

### Model biaya: FEE PUTARAN 3 % (pct 1,5 % di beli + 1,5 % di jual, slippage 0, biaya tetap 0)

**Modal $8/posisi** — dari 27 kombinasi: total > 0 pada **0**, tanpa-terbaik > 0 pada **0**, LOLOS uji ketat pada **0**.
Rata-rata total semua kombinasi -40.81; rata-rata per posisi -0.52.

| exit | n | token | menang % | total $ | per posisi $ | tanpa terbaik | paruh 1/2 | tetangga lib | tetangga grid | hari terbesar | DD $ | tanpa fee | mnt median | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TP+30 SL−8 ts30m | 79 | 35 | 25.3 | -31.31 | -0.40 | -33.40 | -29.53 / -5.96 (n 50/29) | [-39.3 -50.7 -34.9 -31.3] | [-40.7 -36.7 -33.0] | 0 % | -33.87 | -12.88 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−8 ts45m | 78 | 35 | 28.2 | -33.03 | -0.42 | -35.12 | -30.01 / -7.20 (n 50/28) | [-39.3 -47.9 -39.7 -33.0] | [-40.7 -34.8 -31.3] | 0 % | -35.12 | -14.89 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−8 ts90m | 78 | 35 | 28.2 | -33.40 | -0.43 | -35.49 | -31.01 / -6.58 (n 50/28) | [-33.8 -61.7 -40.8 -33.4] | [-41.9 -35.3 -33.0] | 0 % | -36.34 | -15.28 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts45m | 77 | 35 | 29.9 | -34.79 | -0.45 | -36.88 | -31.43 / -7.54 (n 50/27) | [-41.4 -42.8 -39.7 -34.8] | [-43.1 -33.0 -36.7] | 0 % | -36.88 | -16.96 | 13 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts90m | 77 | 35 | 29.9 | -35.28 | -0.46 | -37.37 | -32.43 / -7.03 (n 50/27) | [-35.6 -52.9 -42.8 -35.3] | [-44.4 -33.4 -34.8] | 0 % | -37.77 | -17.46 | 13 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts30m | 79 | 35 | 25.3 | -36.71 | -0.47 | -38.80 | -34.41 / -6.49 (n 50/29) | [-41.4 -45.3 -40.4 -36.7] | [-46.0 -31.3 -34.8] | 0 % | -38.80 | -18.45 | 13 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts30m | 80 | 35 | 33.8 | -38.20 | -0.48 | -39.13 | -29.02 / -11.04 (n 51/29) | [-41.2 -51.9 -37.2 -38.2] | [-40.7 -43.6 -38.6] | 0 % | -39.13 | -19.74 | 10.1 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts45m | 79 | 35 | 35.4 | -38.59 | -0.49 | -39.52 | -29.02 / -11.42 (n 51/28) | [-41.2 -53.0 -37.3 -38.6] | [-40.7 -43.8 -38.2] | 0 % | -39.52 | -20.38 | 10 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts30m | 79 | 35 | 41.8 | -38.82 | -0.49 | -39.74 | -31.25 / -9.41 (n 50/29) | [-49.2 -50.3 -38.2 -38.8] | [-42.1 -43.6 -44.9] | 0 % | -39.92 | -20.61 | 14 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts90m | 79 | 35 | 35.4 | -39.16 | -0.50 | -40.08 | -29.02 / -11.99 (n 51/28) | [-38.7 -60.2 -38.4 -39.2] | [-41.9 -44.5 -38.6] | 0 % | -40.08 | -20.96 | 10 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts30m | 78 | 35 | 30.8 | -38.37 | -0.49 | -40.46 | -36.90 / -5.65 (n 49/29) | [-51.2 -51.8 -42.4 -38.4] | [-42.1 -36.7 -43.1] | 0 % | -43.80 | -20.40 | 18.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts30m | 80 | 35 | 27.5 | -40.74 | -0.51 | -42.05 | -34.27 / -9.09 (n 51/29) | [-46.1 -56.4 -31.3 -40.7] | [-38.2 -46.0 -40.7] | 0 % | -42.05 | -22.35 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts45m | 79 | 35 | 30.4 | -40.75 | -0.52 | -42.06 | -33.90 / -9.48 (n 51/28) | [-46.1 -56.4 -33.0 -40.7] | [-38.6 -43.1 -40.7] | 0 % | -42.06 | -22.60 | 10.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts90m | 79 | 35 | 30.4 | -41.93 | -0.53 | -43.24 | -34.90 / -9.66 (n 51/28) | [-42.1 -70.5 -33.4 -41.9] | [-39.2 -44.4 -40.7] | 0 % | -43.24 | -23.82 | 10.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts30m | 79 | 35 | 34.2 | -42.12 | -0.53 | -43.44 | -35.98 / -8.78 (n 50/29) | [-54.1 -52.6 -38.4 -42.1] | [-38.8 -46.0 -46.4] | 0 % | -43.61 | -24.02 | 16.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts45m | 78 | 35 | 32.1 | -43.13 | -0.55 | -44.45 | -35.94 / -9.82 (n 51/27) | [-48.8 -52.8 -34.8 -43.1] | [-43.8 -40.7 -46.0] | 0 % | -44.45 | -25.31 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts30m | 80 | 35 | 33.8 | -43.61 | -0.55 | -44.53 | -33.90 / -11.56 (n 51/29) | [-46.5 -48.6 -42.5 -43.6] | [-46.0 -38.2 -43.8] | 0 % | -44.53 | -25.30 | 10.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts45m | 78 | 35 | 35.9 | -43.81 | -0.56 | -44.73 | -33.90 / -11.76 (n 51/27) | [-46.5 -49.7 -39.4 -43.8] | [-43.1 -38.6 -43.6] | 0 % | -44.73 | -26.00 | 10.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts45m | 76 | 35 | 31.6 | -43.13 | -0.57 | -45.22 | -36.98 / -10.33 (n 49/27) | [-51.2 -47.8 -45.2 -43.1] | [-46.4 -34.8 -38.4] | 0 % | -45.79 | -25.80 | 18.8 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts90m | 78 | 35 | 35.9 | -44.48 | -0.57 | -45.41 | -33.90 / -12.44 (n 51/27) | [-43.9 -54.4 -40.7 -44.5] | [-44.4 -39.2 -43.8] | 0 % | -45.41 | -26.70 | 10.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts90m | 78 | 35 | 32.1 | -44.42 | -0.57 | -45.74 | -36.94 / -10.11 (n 51/27) | [-44.5 -64.7 -35.3 -44.4] | [-44.5 -41.9 -43.1] | 0 % | -45.74 | -26.64 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts45m | 77 | 35 | 40.3 | -44.89 | -0.58 | -45.81 | -34.78 / -11.96 (n 50/27) | [-49.2 -52.1 -42.4 -44.9] | [-46.4 -43.8 -38.8] | 0 % | -45.81 | -27.36 | 14 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts90m | 75 | 35 | 32 | -43.90 | -0.58 | -45.99 | -37.43 / -10.66 (n 49/26) | [-44.7 -64.2 -51.3 -43.9] | [-48.6 -35.3 -43.1] | 0 % | -46.68 | -26.84 | 17.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts30m | 80 | 35 | 27.5 | -45.99 | -0.57 | -47.30 | -39.00 / -9.62 (n 51/29) | [-48.8 -52.8 -36.7 -46.0] | [-43.6 -40.7 -43.1] | 0 % | -47.30 | -27.76 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts90m | 76 | 35 | 40.8 | -46.41 | -0.61 | -47.34 | -34.78 / -13.48 (n 50/26) | [-46.3 -60.1 -44.5 -46.4] | [-48.6 -44.5 -44.9] | 0 % | -47.34 | -29.18 | 14 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts45m | 77 | 35 | 35.1 | -46.43 | -0.60 | -47.74 | -36.45 / -12.61 (n 50/27) | [-54.1 -50.4 -43.1 -46.4] | [-44.9 -43.1 -42.1] | 0 % | -47.74 | -28.95 | 16.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts90m | 76 | 35 | 35.5 | -48.56 | -0.64 | -49.88 | -37.45 / -13.74 (n 50/26) | [-49.2 -65.0 -43.9 -48.6] | [-46.4 -44.4 -46.4] | 0 % | -49.88 | -31.40 | 16.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |

**Modal $40/posisi** — dari 27 kombinasi: total > 0 pada **0**, tanpa-terbaik > 0 pada **0**, LOLOS uji ketat pada **0**.
Rata-rata total semua kombinasi -204.07; rata-rata per posisi -2.61.

| exit | n | token | menang % | total $ | per posisi $ | tanpa terbaik | paruh 1/2 | tetangga lib | tetangga grid | hari terbesar | DD $ | tanpa fee | mnt median | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TP+30 SL−8 ts30m | 79 | 35 | 25.3 | -156.55 | -1.98 | -167.00 | -147.63 / -29.82 (n 50/29) | [-196.6 -253.3 -174.7 -156.6] | [-203.7 -183.6 -165.1] | 0 % | -169.35 | -64.38 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−8 ts45m | 78 | 35 | 28.2 | -165.15 | -2.12 | -175.60 | -150.03 / -36.02 (n 50/28) | [-196.6 -239.3 -198.3 -165.1] | [-203.7 -174.0 -156.6] | 0 % | -175.60 | -74.47 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−8 ts90m | 78 | 35 | 28.2 | -167.01 | -2.14 | -177.46 | -155.04 / -32.88 (n 50/28) | [-169.2 -308.3 -204.0 -167.0] | [-209.6 -176.4 -165.1] | 0 % | -181.72 | -76.39 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts45m | 77 | 35 | 29.9 | -173.96 | -2.26 | -184.41 | -157.16 / -37.70 (n 50/27) | [-206.8 -214.1 -198.5 -174.0] | [-215.7 -165.1 -183.6] | 0 % | -184.41 | -84.78 | 13 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts90m | 77 | 35 | 29.9 | -176.39 | -2.29 | -186.84 | -162.16 / -35.13 (n 50/27) | [-178.0 -264.6 -213.8 -176.4] | [-222.1 -167.0 -174.0] | 0 % | -188.85 | -87.28 | 13 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−10 ts30m | 79 | 35 | 25.3 | -183.57 | -2.32 | -194.02 | -172.03 / -32.44 (n 50/29) | [-206.8 -226.6 -202.2 -183.6] | [-229.9 -156.6 -174.0] | 0 % | -194.02 | -92.23 | 13 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts30m | 80 | 35 | 33.8 | -191.02 | -2.39 | -195.65 | -145.10 / -55.18 (n 51/29) | [-205.8 -259.4 -186.2 -191.0] | [-203.7 -218.0 -192.9] | 0 % | -195.65 | -98.68 | 10.1 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts45m | 79 | 35 | 35.4 | -192.95 | -2.44 | -197.58 | -145.10 / -57.11 (n 51/28) | [-205.8 -264.8 -186.3 -192.9] | [-203.7 -219.0 -191.0] | 0 % | -197.58 | -101.89 | 10 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts30m | 79 | 35 | 41.8 | -194.08 | -2.46 | -198.71 | -156.27 / -47.07 (n 50/29) | [-246.0 -251.5 -191.2 -194.1] | [-210.6 -218.0 -224.4] | 0 % | -199.59 | -103.06 | 14 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−8 ts90m | 79 | 35 | 35.4 | -195.78 | -2.48 | -200.41 | -145.10 / -59.94 (n 51/28) | [-193.4 -301.2 -192.2 -195.8] | [-209.6 -222.4 -192.9] | 0 % | -200.41 | -104.81 | 10 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts30m | 78 | 35 | 30.8 | -191.84 | -2.46 | -202.30 | -184.52 / -28.23 (n 49/29) | [-255.8 -259.1 -212.0 -191.8] | [-210.6 -183.6 -215.7] | 0 % | -219.00 | -101.98 | 18.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts30m | 80 | 35 | 27.5 | -203.69 | -2.55 | -210.26 | -171.36 / -45.47 (n 51/29) | [-230.7 -282.2 -156.6 -203.7] | [-191.0 -229.9 -203.7] | 0 % | -210.26 | -111.74 | 11 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts45m | 79 | 35 | 30.4 | -203.75 | -2.58 | -210.32 | -169.48 / -47.41 (n 51/28) | [-230.7 -282.1 -165.1 -203.7] | [-192.9 -215.7 -203.7] | 0 % | -210.32 | -113.02 | 10.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−8 ts90m | 79 | 35 | 30.4 | -209.65 | -2.65 | -216.22 | -174.48 / -48.30 (n 51/28) | [-210.7 -352.4 -167.0 -209.6] | [-195.8 -222.1 -203.7] | 0 % | -216.22 | -119.10 | 10.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts30m | 79 | 35 | 34.2 | -210.62 | -2.67 | -217.19 | -179.89 / -43.88 (n 50/29) | [-270.5 -263.0 -191.8 -210.6] | [-194.1 -229.9 -232.1] | 0 % | -218.07 | -120.11 | 16.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts45m | 78 | 35 | 32.1 | -215.66 | -2.77 | -222.23 | -179.71 / -49.09 (n 51/27) | [-243.9 -263.8 -174.0 -215.7] | [-219.0 -203.7 -229.9] | 0 % | -222.23 | -126.53 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts30m | 80 | 35 | 33.8 | -218.03 | -2.73 | -222.66 | -169.50 / -57.79 (n 51/29) | [-232.5 -243.2 -212.5 -218.0] | [-229.9 -191.0 -219.0] | 0 % | -222.66 | -126.52 | 10.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts45m | 78 | 35 | 35.9 | -219.03 | -2.81 | -223.66 | -169.50 / -58.79 (n 51/27) | [-232.5 -248.6 -197.2 -219.0] | [-215.7 -192.9 -218.0] | 0 % | -223.66 | -130.00 | 10.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts45m | 76 | 35 | 31.6 | -215.67 | -2.84 | -226.12 | -184.92 / -51.65 (n 49/27) | [-255.8 -239.0 -226.2 -215.7] | [-232.1 -174.0 -191.8] | 0 % | -228.93 | -128.99 | 18.8 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−10 ts90m | 78 | 35 | 35.9 | -222.42 | -2.85 | -227.05 | -169.50 / -62.19 (n 51/27) | [-219.5 -272.1 -203.7 -222.4] | [-222.1 -195.8 -219.0] | 0 % | -227.05 | -133.50 | 10.6 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts90m | 78 | 35 | 32.1 | -222.12 | -2.85 | -228.69 | -184.71 / -50.55 (n 51/27) | [-222.6 -323.3 -176.4 -222.1] | [-222.4 -209.6 -215.7] | 0 % | -228.69 | -133.19 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts45m | 77 | 35 | 40.3 | -224.44 | -2.92 | -229.07 | -173.90 / -59.80 (n 50/27) | [-246.0 -260.6 -211.8 -224.4] | [-232.1 -219.0 -194.1] | 0 % | -229.07 | -136.80 | 14 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+30 SL−15 ts90m | 75 | 35 | 32 | -219.52 | -2.93 | -229.97 | -187.13 / -53.30 (n 49/26) | [-223.7 -320.9 -256.4 -219.5] | [-242.8 -176.4 -215.7] | 0 % | -233.41 | -134.19 | 17.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−10 ts30m | 80 | 35 | 27.5 | -229.93 | -2.87 | -236.50 | -194.98 / -48.09 (n 51/29) | [-243.9 -264.1 -183.6 -229.9] | [-218.0 -203.7 -215.7] | 0 % | -236.50 | -138.78 | 11.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+15 SL−15 ts90m | 76 | 35 | 40.8 | -232.06 | -3.05 | -236.69 | -173.90 / -67.42 (n 50/26) | [-231.7 -300.5 -222.4 -232.1] | [-242.8 -222.4 -224.4] | 0 % | -236.69 | -145.88 | 14 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts45m | 77 | 35 | 35.1 | -232.13 | -3.02 | -238.70 | -182.24 / -63.04 (n 50/27) | [-270.5 -252.1 -215.7 -232.1] | [-224.4 -215.7 -210.6] | 0 % | -238.70 | -144.74 | 16.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| TP+20 SL−15 ts90m | 76 | 35 | 35.5 | -242.82 | -3.19 | -249.39 | -187.24 / -68.72 (n 50/26) | [-245.9 -325.0 -219.5 -242.8] | [-232.1 -222.1 -232.1] | 0 % | -249.39 | -156.98 | 16.5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |

## Kontrol acak (5 ulangan) — "beli kapan saja di semesta ini"

Untuk tiap token diambil sebanyak-k titik masuk ACAK dari snapshot token itu yang berada **di dalam semesta** (k = jumlah
sinyal SC token tsb), exit & batas posisi identik. Kalau aturan masuk SC tidak lebih baik dari acak, aturan itu tidak berguna.

| fee | modal | exit | SC: n / menang % / total $ / per posisi | ACAK rata: n / menang % / total $ / per posisi | sebaran total ACAK | selisih per posisi |
|---|---|---|---|---|---|---|
| nyata | $8 | TP+30 SL−8 ts30m | 80 / 18.8 / -85.55 / -1.07 | 95.2 / 18.7 / -111.54 / -1.17 | -130.45 … -91.12 | +0.10 |
| nyata | $8 | TP+20 SL−10 ts45m | 79 / 24.1 / -96.50 / -1.22 | 95.4 / 26.7 / -114.35 / -1.20 | -125.76 … -100.08 | -0.02 |
| nyata | $40 | TP+30 SL−8 ts30m | 80 / 21.3 / -284.67 / -3.56 | 95.2 / 20 / -386.95 / -4.06 | -486.26 … -287.94 | +0.50 |
| nyata | $40 | TP+20 SL−10 ts45m | 79 / 25.3 / -342.52 / -4.34 | 95.4 / 27.9 / -400.75 / -4.20 | -460.13 … -331.52 | -0.14 |
| putaran3 | $8 | TP+30 SL−8 ts30m | 79 / 25.3 / -31.31 / -0.40 | 94.6 / 24.4 / -43.31 / -0.46 | -65.86 … -25.91 | +0.06 |
| putaran3 | $8 | TP+20 SL−10 ts45m | 78 / 32.1 / -43.13 / -0.55 | 94.8 / 32.3 / -46.99 / -0.49 | -56.30 … -29.40 | -0.06 |
| putaran3 | $40 | TP+30 SL−8 ts30m | 79 / 25.3 / -156.55 / -1.98 | 94.6 / 24.4 / -216.56 / -2.28 | -329.29 … -129.55 | +0.30 |
| putaran3 | $40 | TP+20 SL−10 ts45m | 78 / 32.1 / -215.66 / -2.77 | 94.8 / 32.3 / -234.94 / -2.47 | -281.51 … -147.01 | -0.29 |

Diuji pada **SELURUH 27 exit**, bukan hanya yang terbaik (supaya tidak ada exit yang dipilih diam-diam):

| fee | modal | exit dengan SC > ACAK (per posisi) | selisih per posisi rata-rata | selisih terbaik | selisih terburuk | ACAK: kombinasi total > 0 |
|---|---|---|---|---|---|---|
| nyata | $8 | 14/27 | +0.01 | +0.13 | -0.05 | 0/135 |
| nyata | $40 | 13/27 | +0.06 | +0.64 | -0.28 | 0/135 |
| putaran3 | $8 | 12/27 | -0.01 | +0.08 | -0.08 | 0/135 |
| putaran3 | $40 | 12/27 | -0.04 | +0.42 | -0.38 | 0/135 |

## Varian "tanpa syarat volume" (uji sensitivitas)

| fee | modal | set | n (terbaik) | menang % | total $ | per posisi $ | tanpa terbaik | kombinasi total > 0 | LOLOS |
|---|---|---|---|---|---|---|---|---|---|
| nyata | $8 | SC | 80 | 18.8 | -85.55 | -1.07 | -87.31 | 0/27 | 0 |
| nyata | $8 | SC-tanpaVol | 134 | 20.1 | -159.94 | -1.19 | -161.77 | 0/27 | 0 |
| nyata | $40 | SC | 80 | 21.3 | -284.67 | -3.56 | -293.78 | 0/27 | 0 |
| nyata | $40 | SC-tanpaVol | 135 | 20.7 | -565.84 | -4.19 | -575.03 | 0/27 | 0 |
| putaran3 | $8 | SC | 79 | 25.3 | -31.31 | -0.40 | -33.40 | 0/27 | 0 |
| putaran3 | $8 | SC-tanpaVol | 135 | 23.7 | -69.27 | -0.51 | -71.36 | 0/27 | 0 |
| putaran3 | $40 | SC | 79 | 25.3 | -156.55 | -1.98 | -167.00 | 0/27 | 0 |
| putaran3 | $40 | SC-tanpaVol | 135 | 23.7 | -346.34 | -2.56 | -356.79 | 0/27 | 0 |

## "$40 → $100 dalam sehari": aritmetika yang bisa dicek

Target ×2,5. Satu putaran MENANG menghasilkan +g % bersih dari modal, jadi butuh n putaran menang **beruntun** dengan
(1+g)^n ≥ 2,5, dan peluangnya = (win rate)^n. Angka g diambil dari **rata-rata net posisi yang MENANG** di data nyata.

| fee | modal | exit terbaik | n posisi | win rate | net rata menang $ | net rata kalah $ | g per menang % | putaran menang beruntun untuk ×2,5 | peluang beruntun | posisi/hari tersedia | cukup sinyal? | $40 setelah 1 hari (harapan) | $40 setelah 1 hari (SEMUA menang) | menit median |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nyata | $8 | TP+30 SL−8 ts30m | 80 | 18.8 % | +1.32 | -1.62 | 16.49 % | 7 | 0.0008 % | 5.7 | **TIDAK** | $17.66 | $95.47 | 11 |
| nyata | $40 | TP+30 SL−8 ts30m | 80 | 21.3 % | +7.73 | -6.60 | 19.32 % | 6 | 0.0093 % | 5.7 | **TIDAK** | $23.52 | $109.46 | 11 |
| putaran3 | $8 | TP+30 SL−8 ts30m | 79 | 25.3 % | +1.69 | -1.10 | 21.11 % | 5 | 0.1037 % | 5.6 | ya | $30.1 | $116.93 | 11.9 |
| putaran3 | $40 | TP+30 SL−8 ts30m | 79 | 25.3 % | +8.45 | -5.52 | 21.12 % | 5 | 0.1037 % | 5.6 | ya | $30.09 | $116.94 | 11.9 |

Cara membaca tabel ini (semua bisa dicek dengan kalkulator):

1. **Berapa banyak kemenangan beruntun yang dibutuhkan.** Satu posisi MENANG di fee nyata menambah rata-rata 19.32 % dari modal,
   jadi (1+g)^n ≥ 2,5 → butuh **6 kemenangan beruntun** (di fee putaran 3 %: 5). Tanpa satu pun kekalahan di antaranya.
2. **Peluangnya.** Dengan win rate terukur 21.3 %, peluang 6 menang beruntun = 0.0093 %
   (≈ 1 dari 10.708 hari). Di fee putaran 3 %: 0.1037 %.
3. **Berapa putaran yang BENAR-BENAR tersedia.** Semesta proksi ini menghasilkan **15.7 sinyal SC/hari** di SELURUH chain (tanpa syarat
   volume 52.6/hari); sesudah batas 3 posisi terbuka/chain + 3 masuk/token/hari, yang benar-benar dibuka hanya **5.7 posisi/hari**.
   Jadi untuk ×2,5 dalam sehari, **hampir setiap sinyal hari itu harus menang** — bukan "berkali-kali putaran" seperti yang dibayangkan.
4. **Yang sebenarnya terjadi.** Harapan per posisi NEGATIF (-3.56 di fee nyata, -1.98 di fee putaran 3 %),
   jadi menggulirkan $40 lewat 5.7 putaran sehari menghasilkan **$23.52** (fee nyata) / **$30.09** (fee 3 %), bukan $100.
   Yang naik karena "banyak putaran" bukan saldonya — melainkan kecepatan saldo itu habis.

**Jawaban jujur: TIDAK.** Secara aritmetika target itu butuh 6 kemenangan beruntun (fee nyata) atau 5 (fee 3 %). Sinyal mentahnya
memang ada (15.7/hari), tetapi portofolio yang disimulasikan hanya membuka 5.7 posisi/hari — yaitu **pas-pasan atau kurang** dari jumlah kemenangan
beruntun yang dibutuhkan, dan itu pun harus SEMUA menang. Dengan win rate & besar menang/kalah yang TERUKUR di data ini peluangnya
0.0093 % per hari (fee nyata) dan nilai harapannya negatif. Menurunkan fee ke 3 % per putaran memperkecil kerugian **tetapi tidak membalik tandanya**.

**Ke mana uangnya pergi** (exit terbaik `TP+30 SL−8 ts30m`, fee nyata, modal $40, n 80):

| alasan keluar | jumlah | % posisi | net $ |
|---|---|---|---|
| SL | 52 | 65.0 % | -383.07 |
| TP | 15 | 18.8 % | +129.45 |
| time stop | 12 | 15.0 % | -31.33 |
| data putus | 1 | 1.3 % | +0.26 |

Catatan penting: **kolom "tanpa fee" pun negatif** di seluruh 27 kombinasi (terbaik -59.04). Artinya yang rugi bukan
sekadar biayanya — **aturan masuknya sendiri** (beli tarikan 10–20 % di token yang baru saja dipompa KOL) sudah bernilai negatif
sebelum biaya apa pun. Itu sebabnya skenario fee 3 % tidak menolong.

## Vonis

- Dari **108 baris SC** (27 exit × 2 model biaya × 2 modal): total > 0 pada 0, tanpa-terbaik > 0 pada 0, **LOLOS uji ketat pada 0**.
- fee **nyata**, modal **$8**: terbaik `TP+30 SL−8 ts30m` → n 80, menang 18.8 %, total -85.55, per posisi -1.07, tanpa-terbaik -87.31 → **GAGAL** (tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif). Sisa grid: 0/27 kombinasi total > 0.
- fee **nyata**, modal **$40**: terbaik `TP+30 SL−8 ts30m` → n 80, menang 21.3 %, total -284.67, per posisi -3.56, tanpa-terbaik -293.78 → **GAGAL** (tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif). Sisa grid: 0/27 kombinasi total > 0.
- fee **putaran3**, modal **$8**: terbaik `TP+30 SL−8 ts30m` → n 79, menang 25.3 %, total -31.31, per posisi -0.40, tanpa-terbaik -33.40 → **GAGAL** (tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif). Sisa grid: 0/27 kombinasi total > 0.
- fee **putaran3**, modal **$40**: terbaik `TP+30 SL−8 ts30m` → n 79, menang 25.3 %, total -156.55, per posisi -1.98, tanpa-terbaik -167.00 → **GAGAL** (tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif). Sisa grid: 0/27 kombinasi total > 0.
- **Sebaran, bukan cherry-pick**: win rate SC berkisar 18.8–41.8 %, dan SEMUA kombinasi rugi — tidak ada satu pun yang disembunyikan.
  fee nyata $8: win rate tertinggi `TP+15 SL−15 ts90m` (35.5 %) berada di **peringkat uang 16/27** (-97.31), sedangkan exit dengan uang terbaik `TP+30 SL−8 ts30m` hanya menang 18.8 %.
  fee nyata $40: win rate tertinggi `TP+15 SL−15 ts90m` (35.5 %) berada di **peringkat uang 20/27** (-353.68), sedangkan exit dengan uang terbaik `TP+30 SL−8 ts30m` hanya menang 21.3 %.
  fee putaran3 $8: win rate tertinggi `TP+15 SL−15 ts30m` (41.8 %) berada di **peringkat uang 10/27** (-38.82), sedangkan exit dengan uang terbaik `TP+30 SL−8 ts30m` hanya menang 25.3 %.
  fee putaran3 $40: win rate tertinggi `TP+15 SL−15 ts30m` (41.8 %) berada di **peringkat uang 10/27** (-194.08), sedangkan exit dengan uang terbaik `TP+30 SL−8 ts30m` hanya menang 25.3 %.
  Persis pola riset I: "lebih sering hijau" tetap ≠ "lebih banyak uang", juga di semesta sempit.
- **Kontrol acak**: masuk ACAK di semesta & token yang sama, exit sama, rugi juga (nyata/$8: +0.01/posisi, nyata/$40: +0.06/posisi, putaran3/$8: -0.01/posisi, putaran3/$40: -0.04/posisi selisih SC − ACAK).
  SC unggul tipis di sebagian exit dan kalah di sebagian lain → **aturan masuk SC tidak bisa dibedakan dari beli acak di semesta yang sama**.
  Yang rugi adalah semestanya, bukan cara memilih detiknya.
- **Jawaban atas pertanyaan riset P**: semesta sempit **TIDAK membalik kesimpulan riset I**. Kritik user soal ukuran semesta (±6.4 token/hari,
  bukan ribuan) **benar sebagai deskripsi** — tetapi menyempitkan semesta tidak mengubah tanda hasil "TP kecil jual 100 %".

## Bias data (wajib dibaca)

1. **Semesta ini PROKSI, bukan dex_trending.** Tidak ada rekaman trending historis; "≥ 3 handle KOL beli dalam 6 jam +
   likuiditas ≥ $15k + umur ≤ 48 jam" hanya MENIRU bentuk semesta sempit. Kalau semesta user nanti berbeda isinya, hasil di sini tidak otomatis berlaku.
2. **Syarat volume dipakai dengan proksi.** `token_snapshots` ekspor hanya punya `vol24h_usd` (kumulatif bergulir 24 jam), jadi
   "volume 5 menit" = selisih vol24h antar snapshot — kasar, dan menjadi nol/negatif saat bar 24 jam menggulir keluar. 17.8 % titik
   memakai `mikro_token` yang benar. Varian "tanpa syarat volume" ada di tabel sensitivitas di atas.
3. **Jendela data pendek (15 hari, 14 hari dengan token semesta).** Pecah-waktu memakai **median waktu masuk**, bukan `kini − hari/2`
   (riset I melakukan hal yang sama dan mencatatnya sebagai bias): dua paruh jadi seimbang dalam n, tetapi bukan dalam kondisi pasar.
4. **Snapshot ±1 menit**, jadi SL/TP di dalam satu menit tidak terlihat; urutan cek dibuat merugikan (data putus → SL → TP → time stop)
   tetapi gerakan intra-menit yang menyentuh SL lalu balik tetap tidak terhitung. Ini **melebihkan** hasil, bukan meremehkan.
5. **Dampak harga tidak dimodelkan** di luar slippage rata 1,5 % (fee nyata) / 0 % (fee 3 %). Di pool $15–50k, order $40 masih kecil,
   tetapi eksekusi nyata di memecoin sering lebih buruk dari 1,5 %.
6. **`base` tidak ada di `FEE_DEFAULT`** → dipakai profil `bsc`. Jumlah token base di semesta ini kecil, jadi pengaruhnya minor.
7. **Kontrol acak memakai token & jendela yang sama**, jadi ia mengukur nilai ATURAN MASUK, bukan nilai semestanya. Kalau SC ≈ ACAK,
   artinya yang bekerja (atau tidak bekerja) adalah semestanya, bukan pola tarikan-pantulan.

## Bug lib-bt (tidak diubah, sesuai aturan riset)

1. `simulasi()` tidak mendukung **jual 100 % di TP** (riset I §bug 1): sesudah `jual(tp,1)` loop terus berjalan → satu biaya tetap ekstra
   dan alasan keluar salah. SC jual 100 % di TP, jadi skrip ini memakai `simSc()` sendiri; `evaluasi()` tetap dipakai apa adanya.
2. `tetanggaDari()` menggeser `ts` ke 240 menit dan `tp1` ke ×1,5 — untuk grid SC (ts 30–90 mnt, tp 15–30 %) itu **strategi lain**, bukan
   tetangga; salah satu tetangganya (geser `trail`) bahkan identik dengan aturan aslinya karena SC tidak memakai trailing, sehingga
   sub-uji "≥ 3/4 tetangga positif" jadi lebih longgar dari yang terlihat. Kolom "tetangga grid" berisi tetangga satu langkah di dalam grid SC.
3. `hariTerbesarPct` = 0 saat total ≤ 0, jadi aturan yang rugi selalu "lolos" sub-uji itu.
