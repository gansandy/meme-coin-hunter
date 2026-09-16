# Keluarga I — "banyak posisi TP kecil" (17 Sep 2026)

Pertanyaan user: kalau target diturunkan ke **+20/30/40 %** (jual 100 %, atau jual 50 % + trailing 20) dengan SL 15/25/35 dan
time stop 30/60/120 menit, apakah **win rate naik** dan hasilnya **tetap positif setelah fee** — pada tanpa-terbaik dan di
kedua paruh waktu? Diuji pada dua titik masuk yang sudah terbukti (AP = post pertama grup alpha Solana, RD = alert beli
rugdalio Solana), jadi yang diukur murni exit-nya.

Perintah ulang: `BT_DB=<path bt-data.db> npx tsx src2/alat/bt-i.ts` (± `--modal 40 --hari 14 --jeda 45`). Skrip: `src2/alat/bt-i.ts`.
Modal $40/posisi, jeda masuk 45 dtk, jendela jalur 6 jam, fee nyata + slippage 1,5 % + biaya tetap tiap beli & tiap jual.

## AP — solana: masuk pada post caller_post PERTAMA (dm_id unik) untuk token itu; token harus sudah ada di tabel tokens sebelum post; harga masuk = snapshot pertama ≥ post + 45 dtk

n 117 posisi (117 token). Dari **54 kombinasi TP kecil**, 27 punya tanpa-terbaik > 0 dan **9 LOLOS** uji ketat.

| exit | n | menang % | total $ | tanpa terbaik | paruh 1/2 (tanpa terbaik) | tetangga lib | tetangga grid I | hari terbesar | DD $ | tanpa fee | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|
| SL25 TP150/50 tr30 ts60 **(baku live)** | 117 | 32.5 | +1042.3 | +862.8 | +655.2 / +78.8 (n 58/59) | [+1026.1 +1132.2 +842.2 +1293.4] | [+454.5 +887.2 +1069.4 +706.4] | 29 % | -178.6 | +1597.2 | **LOLOS** |
| SL35 TP40/50 tr20 ts120 | 117 | 47.9 | +618.8 | +444.3 | +379.2 / -10.5 (n 58/59) | [+618.7 +850.4 +697.3 +749.2] | [+549.0 +605.2 +618.7 -359.8] | 28 % | -202.5 | +1122.7 | GAGAL — paruh 2 ≤ 0 |
| SL35 TP40/50 tr20 ts60 | 117 | 47.9 | +618.7 | +444.2 | +379.1 / -10.5 (n 58/59) | [+609.6 +834.4 +697.2 +749.1] | [+549.0 +605.2 +615.9 -359.9] | 28 % | -202.5 | +1122.9 | GAGAL — paruh 2 ≤ 0 |
| SL35 TP40/50 tr20 ts30 | 117 | 46.2 | +615.9 | +441.4 | +370.6 / -4.9 (n 58/59) | [+609.6 +827.6 +674.2 +752.1] | [+545.0 +601.8 +618.7 -364.8] | 27 % | -202.5 | +1120.3 | GAGAL — paruh 2 ≤ 0 |
| SL25 TP40/50 tr20 ts60 | 117 | 42.7 | +605.2 | +430.6 | +319.1 / +35.9 (n 58/59) | [+605.2 +766.5 +691.0 +750.4] | [+538.2 +505.6 +601.8 -388.7] | 27 % | -155.3 | +1137.7 | **LOLOS** |
| SL25 TP40/50 tr20 ts120 | 117 | 42.7 | +605.2 | +430.6 | +319.1 / +35.9 (n 58/59) | [+605.2 +766.6 +691.0 +750.4] | [+538.2 +505.6 +605.2 -388.7] | 27 % | -155.3 | +1137.5 | **LOLOS** |
| SL25 TP40/50 tr20 ts30 | 117 | 41.9 | +601.8 | +427.3 | +323.4 / +28.2 (n 58/59) | [+605.2 +768.2 +667.4 +752.9] | [+536.8 +493.9 +605.2 -394.2] | 27 % | -155.3 | +1120.6 | **LOLOS** |
| SL35 TP30/50 tr20 ts60 | 117 | 47 | +549.0 | +376.3 | +350.5 / -47.9 (n 58/59) | [+549.0 +729.5 +661.5 +684.4] | [+539.8 +538.2 +545.0 -499.2] | 27 % | -229.6 | +1066.6 | GAGAL — paruh 2 ≤ 0 |
| SL35 TP30/50 tr20 ts120 | 117 | 47 | +549.0 | +376.3 | +350.5 / -47.9 (n 58/59) | [+549.0 +735.0 +661.6 +684.4] | [+539.8 +538.2 +549.0 -499.2] | 27 % | -229.6 | +1066.6 | GAGAL — paruh 2 ≤ 0 |
| SL35 TP30/50 tr20 ts30 | 117 | 45.3 | +545.0 | +372.4 | +339.0 / -40.4 (n 58/59) | [+549.0 +718.3 +657.8 +690.8] | [+537.7 +536.8 +549.0 -508.3] | 27 % | -229.6 | +1062.7 | GAGAL — paruh 2 ≤ 0 |
| SL35 TP20/50 tr20 ts60 | 117 | 48.7 | +539.8 | +369.1 | +287.6 / +9.5 (n 58/59) | [+539.8 +674.6 +549.0 +681.1] | [+549.0 +502.2 +537.7 -565.7] | 34 % | -226.4 | +1019.7 | **LOLOS** |
| SL35 TP20/50 tr20 ts120 | 117 | 48.7 | +539.8 | +369.1 | +287.6 / +9.5 (n 58/59) | [+539.8 +673.8 +549.0 +681.1] | [+549.0 +502.2 +539.8 -565.7] | 34 % | -226.4 | +1019.7 | **LOLOS** |
| SL35 TP20/50 tr20 ts30 | 117 | 47.9 | +537.7 | +366.9 | +278.0 / +16.9 (n 58/59) | [+539.8 +669.5 +545.0 +683.5] | [+545.0 +506.5 +539.8 -570.9] | 34 % | -226.4 | +1019.7 | **LOLOS** |

Win rate per target (semua SL & time stop digabung, rata-rata):

| TP | jual | menang % (rata) | total $ (rata) | tanpa terbaik (rata) | kombinasi tanpa-terbaik > 0 |
|---|---|---|---|---|---|
| +20 % | 100 % | 50.6 | -583.6 | -588.3 | 0/9 |
| +20 % | 50 % + trailing 20 | 44.0 | +480.8 | +310.0 | 9/9 |
| +30 % | 100 % | 44.9 | -510.4 | -518.9 | 0/9 |
| +30 % | 50 % + trailing 20 | 42.1 | +504.3 | +331.7 | 9/9 |
| +40 % | 100 % | 43.2 | -376.8 | -389.1 | 0/9 |
| +40 % | 50 % + trailing 20 | 42.4 | +574.5 | +400.0 | 9/9 |
| +150 % | 50 % + trailing 20 | 32.5 | +1042.3 | +862.8 | 1/1 |

Terbaik grid TP kecil: `SL35 TP40/50 tr20 ts120` — menang 47.9 % vs baku 32.5 % (+15.4 poin), total +618.8 vs +1042.3, tanpa terbaik +444.3 vs +862.8, paruh +379.2/-10.5 vs +655.2/+78.8.

## RD — solana: masuk pada SETIAP alert beli copyfomo handle rugdalio; harga masuk = snapshot pertama ≥ alert + 45 dtk

n 48 posisi (10 token). Dari **54 kombinasi TP kecil**, 21 punya tanpa-terbaik > 0 dan **5 LOLOS** uji ketat.

| exit | n | menang % | total $ | tanpa terbaik | paruh 1/2 (tanpa terbaik) | tetangga lib | tetangga grid I | hari terbesar | DD $ | tanpa fee | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|
| SL35 TP150/50 tr45 ts240 **(baku live)** | 48 | 45.8 | +585.0 | +466.0 | +50.7 / +377.2 (n 24/24) | [+333.0 +651.0 +452.6 +580.4] | [+266.8 +487.0 +333.0 +478.4] | 40 % | -61.7 | +799.9 | **LOLOS** |
| SL35 TP40/50 tr20 ts120 | 48 | 50 | +123.1 | +93.7 | +31.0 / +39.7 (n 24/24) | [+75.5 +120.9 +205.4 +284.7] | [+85.6 +74.3 +75.5 +96.3] | 39 % | -43.5 | +299.3 | **LOLOS** |
| SL35 TP40/100 tr20 ts120 | 48 | 50 | +96.3 | +84.1 | +17.9 / +54.0 (n 24/24) | [+42.4 +94.2 +166.9 +96.3] | [+21.4 +47.6 +42.4 +123.1] | 32 % | -44.6 | +257.4 | **LOLOS** |
| SL35 TP30/50 tr20 ts120 | 48 | 50 | +85.6 | +58.1 | +19.8 / +17.3 (n 24/24) | [+39.9 +83.5 +146.8 +247.3] | [+40.4 +36.9 +39.9 +21.4] | 41 % | -53.7 | +282.0 | **LOLOS** |
| SL35 TP40/50 tr20 ts60 | 48 | 43.8 | +75.5 | +46.1 | -15.3 / +38.4 (n 24/24) | [+158.0 +86.4 +152.2 +210.9] | [+39.9 +75.4 +73.4 +42.4] | 40 % | -82.6 | +247.9 | GAGAL — paruh 1 ≤ 0 |
| SL25 TP40/50 tr20 ts60 | 48 | 43.8 | +75.4 | +46.0 | -21.3 / +44.3 (n 24/24) | [+90.3 +74.7 +152.1 +210.8] | [+39.8 -93.6 +52.9 +42.3] | 42 % | -85.4 | +249.5 | GAGAL — paruh 1 ≤ 0 |
| SL35 TP40/50 tr20 ts30 | 48 | 39.6 | +73.5 | +45.1 | +19.6 / +2.6 (n 24/24) | [+158.0 +70.1 +101.9 +163.3] | [+52.9 +52.9 +75.5 +49.6] | 54 % | -43.3 | +244.5 | **LOLOS** |
| SL25 TP40/50 tr20 ts120 | 48 | 45.8 | +74.3 | +44.9 | -29.7 / +51.7 (n 24/24) | [+75.4 +123.7 +156.7 +236.0] | [+36.9 -100.3 +75.4 +47.6] | 42 % | -96.2 | +247.4 | GAGAL — paruh 1 ≤ 0 |
| SL35 TP40/100 tr20 ts30 | 48 | 39.6 | +49.6 | +37.4 | +6.5 / +18.7 (n 24/24) | [+138.3 +46.3 +87.4 +49.6] | [+2.1 +29.1 +42.4 +73.4] | 57 % | -32.5 | +209.0 | **LOLOS** |
| SL25 TP40/100 tr20 ts120 | 48 | 45.8 | +47.6 | +35.4 | -42.8 / +66.0 (n 24/24) | [+42.3 +96.9 +118.1 +47.6] | [-27.3 -84.0 +42.3 +74.3] | 39 % | -81.8 | +205.5 | GAGAL — paruh 1 ≤ 0 |
| SL35 TP40/100 tr20 ts60 | 48 | 43.8 | +42.4 | +30.2 | -28.4 / +46.4 (n 24/24) | [+138.3 +53.3 +108.7 +42.4] | [-28.7 +42.3 +49.6 +75.5] | 44 % | -67.3 | +199.8 | GAGAL — paruh 1 ≤ 0 |
| SL25 TP40/100 tr20 ts60 | 48 | 43.8 | +42.3 | +30.1 | -34.4 / +52.3 (n 24/24) | [+62.4 +41.6 +108.6 +42.3] | [-28.8 -77.4 +29.1 +75.4] | 43 % | -73.3 | +201.4 | GAGAL — paruh 1 ≤ 0 |
| SL35 TP30/50 tr20 ts30 | 48 | 41.7 | +52.9 | +26.4 | +8.4 / -3.0 (n 24/24) | [+109.0 +49.6 +87.5 +173.8] | [+37.7 +32.4 +39.9 +2.1] | 53 % | -47.0 | +245.1 | GAGAL — paruh 2 ≤ 0 |

Win rate per target (semua SL & time stop digabung, rata-rata):

| TP | jual | menang % (rata) | total $ (rata) | tanpa terbaik (rata) | kombinasi tanpa-terbaik > 0 |
|---|---|---|---|---|---|
| +20 % | 100 % | 44.7 | -80.7 | -85.4 | 0/9 |
| +20 % | 50 % + trailing 20 | 42.6 | -32.9 | -54.6 | 2/9 |
| +30 % | 100 % | 40.1 | -51.7 | -60.1 | 1/9 |
| +30 % | 50 % + trailing 20 | 40.1 | -8.0 | -32.1 | 6/9 |
| +40 % | 100 % | 39.4 | +5.4 | -6.9 | 6/9 |
| +40 % | 50 % + trailing 20 | 39.4 | +19.4 | -6.5 | 6/9 |
| +150 % | 50 % + trailing 20 | 45.8 | +585.0 | +466.0 | 1/1 |

Terbaik grid TP kecil: `SL35 TP40/50 tr20 ts120` — menang 50 % vs baku 45.8 % (+4.2 poin), total +123.1 vs +585.0, tanpa terbaik +93.7 vs +466.0, paruh +31.0/+39.7 vs +50.7/+377.2.

## Jawaban singkat

- **AP**: win rate NAIK di 54/54 kombinasi TP kecil (baku 32.5 % → terbaik 56.4 %), tetapi hanya **9/54** yang sekaligus tanpa-terbaik > 0 DAN kedua paruh > 0; yang LOLOS penuh: **9**. Uang: baku +1042.3 (tanpa terbaik +862.8) vs TP kecil terbaik +618.8 (+444.3).
- **RD**: win rate NAIK di 10/54 kombinasi TP kecil (baku 45.8 % → terbaik 54.2 %), tetapi hanya **5/54** yang sekaligus tanpa-terbaik > 0 DAN kedua paruh > 0; yang LOLOS penuh: **5**. Uang: baku +585.0 (tanpa terbaik +466.0) vs TP kecil terbaik +123.1 (+93.7).

## Pelajaran

1. **Win rate memang naik — uangnya turun.** AP: 32.5 % → 56.4 %,
   tetapi total terbaik TP kecil +618.8 vs baku +1042.3 (**-41 %**).
   RD: 45.8 % → 54.2 %, total +123.1 vs +585.0 (**-79 %**).
   PnL memecoin berekor gemuk: memotong ekor menaikkan frekuensi menang dan menurunkan jumlah uang. "Lebih sering benar" ≠ "lebih banyak uang".
2. **Jual 100 % di TP kecil = racun di AP.** 0/27 kombinasi jual-100 % punya tanpa-terbaik > 0
   (rata-rata total -490.3), padahal win rate-nya TERTINGGI (sampai 56 %).
   Tanpa moonbag yang ikut naik, 50–60 % posisi yang kalah tidak terbayar. Di RD jual-100 % hanya impas (7/27 tanpa-terbaik > 0).
3. **Yang selamat: TP +40 % jual 50 % + trailing 20.** Itu satu-satunya keluarga TP kecil yang positif di kedua titik masuk
   (AP +574.5 rata-rata, RD +19.4). Makin kecil TP makin buruk: AP +20 % +480.8 < +30 % +504.3 < +40 % +574.5.
   Artinya "cepat ambil untung" tetap butuh sisa yang dibiarkan lari — yang dipangkas sebaiknya targetnya, bukan moonbag-nya.
4. **Time stop 30 / 60 / 120 menit hampir tidak berpengaruh** (selisih beberapa dolar): pada titik masuk ini mayoritas posisi sudah
   kena TP atau SL sebelum time stop menyala. Yang berpengaruh besar justru **SL**: SL15 kalah di semua kombinasi (terlalu ketat,
   posisi yang akhirnya menang ikut terpotong), SL35 > SL25 > SL15 secara konsisten.
5. **Kesimpulan untuk live: JANGAN ganti exit baku.** Kalau user ingin "lebih sering hijau" untuk alasan psikologis/arus kas, satu-satunya
   pilihan yang lolos uji di AP adalah `SL25 TP40 jual 50 % trailing 20` (+605.2, DD -155.3 vs baku DD -178.6)
   — menang 42.7 % dan drawdown lebih kecil, dengan harga ±42 % dari untungnya.

## Bias data (wajib dibaca)

1. **Jendela pendek**: ekspor 15 hari; `caller_post` (sumber AP) hanya ada 10–16 Sep, jadi paruh dibelah pada **median waktu masuk**,
   bukan `kini − hari/2` (rumus lib akan mengosongkan satu paruh dan membuat uji pecah-waktu palsu).
2. **Jendela jalur 6 jam**: posisi yang masih terbuka pada +6 jam ditutup sebagai "akhir data". Itu memotong ekor exit baku TP150 —
   jadi keunggulan baku di tabel ini kalau apa pun **diremehkan**, bukan dilebihkan.
3. **RD hanya 10 token unik** untuk 48 posisi; satu hari menyumbang 40 % untung baku. Angka RD rapuh.
4. Semua baris memakai **himpunan titik masuk yang sama**, jadi perbandingan antar-exit adil; yang tidak bisa disimpulkan dari sini
   adalah apakah titik masuknya sendiri akan bertahan di masa depan.

## Bug lib-bt yang ditemukan (tidak diubah, sesuai aturan riset)

1. `simulasi()` tidak mendukung **jual 100 % di TP**: sesudah `jual(tp, 1)` variabel `sisa` = 0 tetapi loop terus berjalan, sehingga
   panggilan jual berikutnya (trailing/SL/akhir data) menarik **satu biaya tetap ekstra** (`- tetap`, $0,21 di Solana ≈ 0,5 % dari modal $40)
   dan alasan keluar salah dicatat sebagai "trailing". Skrip ini memakai `simI()` sendiri yang menutup posisi begitu `sisa` habis;
   evaluasi tetap lewat `evaluasi()` supaya sebanding dengan keluarga lain.
2. `tetanggaDari()` menggeser `ts` ke 240 menit dan `tp1` ke ×1,5 — untuk grid TP kecil (ts 30–120) itu strategi lain, bukan tetangga.
   Kolom "tetangga grid I" pada tabel di atas adalah tetangga satu langkah DI DALAM grid ini (tp, sl, ts, porsi).
3. `hariTerbesarPct` = 0 saat total ≤ 0, jadi aturan yang rugi selalu "lolos" sub-uji itu (menyesatkan saat membaca tabel cepat).
