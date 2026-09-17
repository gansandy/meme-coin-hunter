# Riset R — "KOL buy hanya pemicu; entry kita di retest harga entry KOL/support, maks 120 dtk" (17 Sep 2026)

Spesifikasi user (dipakai apa adanya): *"Saat KOL/smart wallet entry, jangan langsung ikut beli jika harga sudah
naik karena FOMO. Pola: KOL buy → FOMO naik → retrace ke sekitar harga entry KOL/support → baru lanjut naik.
Retrace terjadi dalam hitungan detik sampai maks ±2 menit. Aturan: catat harga & waktu entry KOL; tunggu maks
120 dtk; jika harga kembali ke area entry KOL atau support valid di sekitarnya, baru entry; jika terus naik dan
tidak kembali dalam 2 menit, skip."*

Skrip: `src2/alat/bt-r.ts` (baru). Angka mentah: `hasil-r.json`.
Perintah ulang: `BT_DB=<bt-data.db> npx tsx src2/alat/bt-r.ts` (opsi `--modal 40,8 --jeda 45 --hari 15 --keluarga …`).
KINI 2026-09-16 17:42 UTC, dataset ekspor 15 hari, fee nyata per chain + slippage 1,5 %/sisi + biaya tetap tiap beli
DAN tiap jual, modal **$40 dan $8**, aturan lolos `evaluasi()` lib-bt **tanpa diubah**, posisi ber-alasan
pengukuran (`data putus`/`akhir data`) **dibuang dari semua angka utama** (jebakan riset O).
Mesin exit `simR` diadu dengan `simulasiLengkap()` lib-bt: **n 274, 0 selisih, beda maksimum 0,00000000**.
**560 baris** = 6 keluarga × 5 strategi masuk × 5 exit × 2 modal.

## Putusan singkat

> **TIDAK — "tunggu retest" tidak lolos, dan sebagian besar polanya tidak ada di data.**
>
> 1. **Polanya jarang.** "FOMO naik dulu, baru retrace" (retrace KETAT) hanya terjadi pada **3,7–8,8 %** sinyal
>    yang terukur di 120 dtk. Yang jauh lebih sering (67–76 %) adalah **harga tidak pernah meninggalkan area
>    entry KOL sama sekali** — jadi "menunggu retrace" pada mayoritas sinyal sebenarnya = "beli saja sekarang".
>    Ukuran FOMO-nya juga kecil: puncak/P0 dalam 120 dtk **median 1,01–1,08×** untuk seluruh keluarga KOL.
> 2. **Untungnya artefak satu titik.** Aturan retest membalik tanda beberapa keluarga (KOL-SOL −4.460 → **+985
>    LOLOS**; INTI-SOL −1.011 → **+1.116 LOLOS**), tetapi bila masuk digeser **satu pengamatan** saja (jeda
>    eksekusi ≈ 60 dtk) seluruhnya kembali **rugi** (−1.322 / −360). Harga masuk retest dibanding entry langsung
>    **median 0,99–1,00×** — tidak lebih murah sama sekali; seluruh keuntungan datang dari ekor **p10 0,58–0,80×**,
>    dan tepat di titik-titik itu pengamatan berikutnya melompat balik (**p90 1,27–1,71×, p99 2,5–6,0×**).
>    Itu tanda cetakan harga basi/sumbu sesaat, bukan retrace yang bisa dibeli.
> 3. **Biaya melewatkan pelari nyata dan besar** justru di satu-satunya keluarga yang FOMO-nya sungguhan (**AP**,
>    puncak/P0 median **2,30×**, p90 **6,02×**): hanya 16 % kembali ke area dalam 120 dtk, 61 % "lari" tanpa
>    pernah kembali, dan aturan skip memangkas AP dari **n 93 LOLOS +1.359** menjadi **n 17 (gagal n < 30)**.
> 4. **"Retest menyentuh support valid" bukan kasus tipikal**: 31 % (KOL-SOL), 29 % (INTI-SOL), 13–18 % (RH),
>    **5,6 %** (EDGE-SOL). Untuk AP tidak bisa dinilai sama sekali (bar pra-sinyal median 10 < 16 yang dibutuhkan).
> 5. **Resolusi data tidak sanggup menjawab bucket 10/30 dtk.** Hanya **8–11 %** sinyal punya pengamatan harga di
>    10 dtk pertama. Solana **tidak punya** harga per-trade sama sekali di dataset ini.

## 0. Batas resolusi — bucket mana yang benar-benar terukur

`token_snapshots` berjarak **median 60,0–62,6 dtk** sesudah sinyal (sama dengan hasil-m §2). **Tidak ada subset
20 dtk di ekspor ini**: dari 6.397 alert beli Solana+RH, hanya **30** yang jarak antar-snapshotnya ≤ 30 dtk.
Sumber harga kedua yang dipakai riset ini: **`rh_tape.price`** (harga per trade, resolusi detik) — digabung ke
jalur harga untuk token Robinhood. **`wb_tape` tidak bisa dipakai untuk harga**: ia menyimpan `amountNative`
(jumlah SOL) dan `usd`, tanpa jumlah token, jadi harga token Solana tidak bisa dihitung darinya.

% sinyal yang punya **≥ 1 pengamatan harga** di jendela tunggu (= "terukur"; sisanya jawabannya *tidak diketahui*,
bukan "tidak retrace"):

| keluarga | n sinyal ber-P0 | 10 dtk | 30 dtk | 60 dtk | 120 dtk | 300 dtk | punya titik resolusi-detik (rh_tape) di 120 dtk |
|---|---|---|---|---|---|---|---|
| KOL-SOL | 2.351 | 10,0 % | 26,3 % | 47,7 % | **54,5 %** | 62,1 % | **0** |
| KOL-RH | 3.832 | 10,7 % | 29,3 % | 48,4 % | **53,3 %** | 57,6 % | 448 |
| INTI-SOL | 945 | 10,6 % | 26,3 % | 43,6 % | **51,4 %** | 59,9 % | **0** |
| INTI-RH | 2.255 | 9,5 % | 27,1 % | 46,3 % | **51,4 %** | 56,2 % | 301 |
| AP | 108 | 8,3 % | 20,4 % | 36,1 % | **57,4 %** | 79,6 % | **0** |
| EDGE-SOL | 58 | 10,3 % | 32,8 % | 55,2 % | **58,6 %** | 60,3 % | **0** |

**Bucket 10 dtk dan 30 dtk tidak boleh dibaca sebagai bukti** — n-nya kecil dan, di Solana, tidak ada satu pun
titik harga beresolusi detik. Bucket 60/120/300 dtk terukur pada ±50–60 % sinyal, dan subset itu sendiri **bias**:
token yang dipantau rapat adalah token yang sedang berposisi paper (lihat §3).

## 1. Statistik retrace (bagian a)

P0 = harga alert copyfomo (`kol_alert.harga`) bila ada — tersedia untuk 2.351/2.500 KOL-SOL, 3.832/3.897 KOL-RH,
58/58 EDGE-SOL; untuk **AP** `caller_post` tidak menyimpan harga sehingga P0 = snapshot terakhir ≤ post.
Dua ukuran dipisah dengan tegas:

* **area entry** — ada titik harga ≤ P0 × (1+tol) di jendela (inilah yang bisa dipakai aturan dagang);
* **retrace KETAT** — harga lebih dulu **naik di atas** P0 × (1+tol) lalu **kembali** ke bawahnya (inilah pola
  yang digambarkan user).

Toleransi **3 %**, dihitung hanya atas sinyal yang terukur:

| keluarga | kembali ke area ≤ 60 dtk | ≤ 120 dtk | ≤ 300 dtk | **retrace KETAT ≤ 120 dtk** | KETAT ≤ 300 dtk | median dtk ke area |
|---|---|---|---|---|---|---|
| KOL-SOL | 73,9 % | **74,9 %** | 78,3 % | **3,7 %** | 14,1 % | 28 |
| KOL-RH | 73,7 % | **76,2 %** | 79,8 % | **8,8 %** | 23,5 % | 26 |
| INTI-SOL | 64,3 % | **66,5 %** | 70,1 % | **4,9 %** | 15,7 % | 24 |
| INTI-RH | 68,5 % | **71,0 %** | 75,1 % | **8,7 %** | 23,6 % | 26 |
| AP | 17,9 % | **16,1 %** | 22,1 % | **1,6 %** | 7,0 % | 50 |
| EDGE-SOL | 68,8 % | **64,7 %** | 68,6 % | **0 %** | 14,3 % | 18 |

Ukuran FOMO — **puncak harga / P0 dalam 120 dtk**:

| keluarga | p25 | median | p75 | p90 | "lari" (tak kembali ke +5 % dalam 300 dtk) |
|---|---|---|---|---|---|
| KOL-SOL | 0,97 | **1,01** | 1,19 | 1,65 | 293 / 2.351 |
| KOL-RH | 0,99 | **1,04** | 1,21 | 1,63 | 385 / 3.832 |
| INTI-SOL | 0,99 | **1,08** | 1,39 | 1,89 | 153 / 945 |
| INTI-RH | 1,00 | **1,07** | 1,31 | 1,83 | 275 / 2.255 |
| **AP** | 1,38 | **2,30** | 3,33 | **6,02** | **66 / 108** |
| EDGE-SOL | 1,02 | **1,07** | 1,22 | 1,41 | 9 / 58 |

Bacaan yang penting: **alert KOL tidak diikuti lonjakan FOMO yang berarti** (median +1 % sampai +8 %). Premis
"harga sudah naik karena FOMO, jangan kejar" hanya benar untuk **AP** (post grup alpha), dan di sanalah aturan
skip paling mahal.

**Biaya membuang yang "lari".** Untuk AP, 66 dari 108 sinyal ber-P0 tidak pernah kembali ke P0×1,05 dalam 300 dtk.
Aturan retest membuang mereka, dan hasilnya: AP `SL50 TP+300 ts6j` **entry langsung n 93, +1.359, LOLOS** →
**retest 105/300 n 17, +680, gagal (n < 30, paruh terlalu kecil)**. Per posisi memang naik (+14,6 → +40,0), tetapi
jumlah posisinya tinggal seperlima dan sampelnya tidak lagi bisa diuji.

## 2. Apakah retest menyentuh support? (bagian b)

Dipakai modul `src2/keputusan/support.ts` (`deteksiSupport` + `zonaAktif`, agen lain yang membangunnya) dengan bar
1 mnt dari snapshot 120 menit sebelum sinyal + tape beli/jual (`wb_tape`/`rh_tape`), **hanya bar ts ≤ sinyal**.
Pembanding sederhana: **low 15 mnt**, **VWAP/rata 15 mnt**, **zona konsolidasi pra-impuls**. Titik yang diuji =
harga retest yang akan diambil strategi (iii) (≤ P0×1,05 dalam 300 dtk).

| keluarga | n retest dinilai | bar pra-sinyal median | punya zona valid | **retest menyentuh zona** | low15m | vwap15m | konsolidasi | salah satu |
|---|---|---|---|---|---|---|---|---|
| KOL-SOL | 743 | 113 | 67,4 % | **31,0 %** | 32,6 % | 36,9 % | 9,4 % | 51,1 % |
| KOL-RH | 1.030 | 40 | 55,8 % | **12,7 %** | 21,1 % | 19,1 % | 11,3 % | 35,1 % |
| INTI-SOL | 252 | 113 | 65,5 % | **29,4 %** | 31,0 % | 33,7 % | 5,2 % | 44,0 % |
| INTI-RH | 662 | 54 | 55,7 % | **17,5 %** | 26,3 % | 26,4 % | 9,8 % | 39,9 % |
| **AP** | 8 | **10** | 0 % | — | 12,5 % | 0 % | 0 % | 12,5 % |
| EDGE-SOL | 18 | 110 | 77,8 % | **5,6 %** | 11,1 % | 16,7 % | 11,1 % | 27,8 % |

Jadi premis "retrace mendarat di support valid" **tidak terkonfirmasi**: di Solana kira-kira lemparan koin
(29–31 %), di Robinhood jelas salah (13–18 %), dan di EDGE-SOL hampir tidak pernah (5,6 %). **AP tidak bisa
dinilai sama sekali** — snapshot pra-post hanya median 10 bar, di bawah 16 bar minimum modul; itu batas data,
bukan vonis tentang AP.

## 3. Sesudah retest, lanjut naik? (bagian c)

% titik masuk yang mencapai kelipatan berikut dalam **60 menit** dihitung **dari harga masuknya sendiri**.
`langsungSub` = entry langsung **pada subset sinyal yang sama** dengan retest (wajib: tanpa ini kita
membandingkan populasi berbeda). `+jeda` = aturan retest, masuk di pengamatan **berikutnya**.

| keluarga | strategi | n | +15 % | +30 % | +50 % | 2× |
|---|---|---|---|---|---|---|
| KOL-SOL | langsung | 2.022 | 32,9 | 22,1 | 14,8 | 5,9 |
| | langsungSub | 1.254 | 43,0 | 29,7 | 19,8 | 8,8 |
| | **retest 103/120** | 938 | **48,0** | **34,3** | **23,5** | **10,8** |
| | **+jeda** | 934 | **41,0** | **27,7** | **16,8** | **6,4** |
| INTI-SOL | langsung | 791 | 35,1 | 23,9 | 18,8 | 6,6 |
| | langsungSub | 474 | 46,0 | 34,4 | 27,0 | 10,5 |
| | **retest 103/120** | 315 | **55,6** | **41,9** | **31,7** | **15,9** |
| | **+jeda** | 312 | **41,7** | **27,6** | **20,5** | **7,1** |
| INTI-RH | langsung | 1.897 | 39,1 | 27,6 | 19,0 | 10,1 |
| | langsungSub | 1.136 | 51,2 | 37,5 | 26,1 | 14,0 |
| | **retest 103/120** | 811 | **60,0** | **46,4** | **35,0** | **22,3** |
| | **+jeda** | 810 | **49,0** | **37,0** | **24,9** | **14,6** |

Pola yang sama di semua keluarga, dan ia mematikan hipotesisnya: dari `langsung` ke `langsungSub` sudah naik
**10 poin** — itu murni **pemilihan sampel** (token yang dipantau rapat = token yang sedang berposisi paper);
dari `langsungSub` ke `retest` naik **5–9 poin** lagi, tetapi **jeda satu pengamatan mengembalikannya ke tingkat
`langsungSub`**. Yang tersisa sesudah dua koreksi itu: **nol**.

## 4. Simulasi 3 strategi (bagian d) — angka utama, modal $40, posisi pengukuran dibuang

Exit: `AP-o` = SL35 TP+500 jual 100 % ts6j, `AP-o50` = SL50 TP+300 jual 100 % ts6j (kandidat hasil-o),
`RHv2` = exit v2 Robinhood (`config.uji.f4sExit`: SL30 TP+80/50 %, TP+150/50 % sisa, trailing 40, ts 240 mnt),
`scalp` = SL15 TP+30 jual 100 % ts1j, `baku` = exit baku AP live (SL25 TP+150/50 trailing 30 time stop 60 mnt).

| keluarga | exit | langsung | langsungSub | **retest 103/120** | **+jeda 1 pengamatan** | retest 105/300 |
|---|---|---|---|---|---|---|
| KOL-SOL | AP-o50 | n 1123 −4.460 | n 941 −2.963 | n 721 **+985 ✅** | n 725 **−1.322** | n 807 +597 |
| KOL-SOL | baku | n 1336 −4.048 | n 1094 −2.397 | n 811 **+1.855** | n 820 **−392** | n 917 +1.385 |
| KOL-RH | scalp | n 2212 −10.911 | n 1847 −9.148 | n 1411 −3.001 | n 1412 −6.849 | n 1617 −4.004 |
| KOL-RH | baku | n 2015 −15.663 | n 1712 −13.536 | n 1267 −2.897 | n 1305 −9.820 | n 1456 −3.602 |
| INTI-SOL | AP-o50 | n 396 −1.011 | n 347 −573 | n 231 **+1.116 ✅** | n 235 **−360** | n 264 +1.011 ✅ |
| INTI-SOL | baku | n 458 +162 | n 390 +727 | n 253 **+2.792** | n 259 **+1.418** | n 293 +2.654 |
| INTI-RH | baku | n 1141 −8.619 | n 962 −7.482 | n 669 **+859** | n 685 **−4.986** | n 782 +596 |
| AP | AP-o50 | n 93 **+1.359 ✅** | n 48 +673 ✅ | *n 10 — terlalu kecil* | *—* | n 17 +680 |
| EDGE-SOL | AP-o50 | n 20 +814 | n 19 +836 | n 14 +750 | n 12 +497 | n 16 +851 |

**18 dari 560 baris LOLOS.** Yang bergaya "retest" seluruhnya milik KOL-SOL & INTI-SOL dan seluruhnya **berubah
tanda di kolom +jeda**. Yang tersisa adalah baris AP `langsung`/`langsungSub` — yaitu temuan riset O, bukan
temuan riset R. Rincian: 6 baris retest LOLOS pada $40 (1 × KOL-SOL, 5 × INTI-SOL) dan **2** pada $8 (keduanya
INTI-SOL), sisanya 10 baris adalah AP `langsung`/`langsungSub`. **% sinyal yang di-skip oleh aturan** pada
baris-baris itu: 12,9 % (KOL-SOL), 14,7–15,7 % (INTI-SOL) — kecil, karena §1 sudah menunjukkan mayoritas harga
memang tidak pernah meninggalkan area entry. Untuk **AP**, yang FOMO-nya nyata, skip-nya **48 %**.

### Kontrol acak

| keluarga | strategi | nyata | kontrol |
|---|---|---|---|
| KOL-SOL | langsung | −4.460 | acak 60 mnt sesudah **−4.969** (0/5) |
| KOL-SOL | retest 103/120 | +985 | acak DALAM jendela 120 dtk **−1.921** (0/5) |
| INTI-SOL | retest 103/120 (baku) | +2.792 | acak DALAM jendela **+1.134** (0/5); +jeda **+1.418** ≈ acak |
| INTI-RH | retest 103/120 (baku) | +859 | acak DALAM jendela **−5.080** (0/5) |
| **AP** | retest 105/300 | +680 | acak DALAM jendela **+1.179 (5/5 LOLOS)** → aturan retest **kalah oleh acak** |
| EDGE-SOL | retest 103/120 | +750 | acak DALAM jendela **+1.032** (0/5) → kalah oleh acak |
| AP | langsung | +1.359 | acak 60 mnt sesudah **−444** (0/5) → **tetap bertahan** |

Kontrol "acak di dalam jendela 120 dtk" (masuk di pengamatan acak, tanpa syarat harga, pada subset yang sama)
memang kalah dari aturan retest di KOL-SOL dan INTI-RH — jadi syarat harganya *bukan* nol. Tetapi di AP dan
EDGE-SOL ia **mengalahkan** aturan retest, dan di INTI-SOL ia praktis menyamai versi ber-jeda.

## 5. Bukti langsung bahwa untungnya artefak: cekungan satu titik

Untuk tiap sinyal diambil titik pemicu retest (harga pertama ≤ P0×1,03 dalam 120 dtk) lalu dilihat pengamatan
**berikutnya**, dibandingkan dengan titik **acak** di jendela yang sama:

| keluarga | p[i+1]/p[i] di titik pemicu (median / p90 / p99) | % naik | titik acak (median) | % naik | **harga masuk retest ÷ harga masuk langsung** (p10 / med / p90) |
|---|---|---|---|---|---|
| KOL-SOL | 1,007 / **1,269** / **2,466** | 62,6 % | 1,002 | 53,2 % | **0,803 / 1,000 / 1,013** |
| KOL-RH | 1,018 / **1,441** / **4,207** | 64,0 % | 1,002 | 52,7 % | **0,701 / 0,993 / 1,032** |
| INTI-SOL | 1,017 / **1,643** / **3,168** | 66,9 % | 1,004 | 52,9 % | **0,641 / 0,993 / 1,004** |
| INTI-RH | 1,023 / **1,708** / **5,967** | 68,6 % | 1,003 | 54,8 % | **0,585 / 0,990 / 1,020** |
| EDGE-SOL | 1,086 / 1,343 / 1,705 | 81,8 % | 1,008 | 52,9 % | 0,744 / 0,928 / 1,001 |

Dua kolom terakhir adalah intinya: **pada separuh kasus harga masuk retest sama persis dengan harga masuk entry
langsung** (median 0,99–1,00×) — jadi "menunggu" tidak membeli lebih murah. Seluruh selisih PnL lahir dari ekor
p10 (0,58–0,80×), dan justru di titik-titik itu pengamatan berikutnya melonjak balik sampai **2,5–6,0×** (p99).
Dengan data 60 dtk **tidak mungkin dibedakan** apakah itu sumbu nyata yang bisa dibeli atau cetakan harga
basi/rusak dari umpan (catatan memori "penjaga harga: umpan DexScreener rusak"). Uji `+jeda` menjawab secara
praktis: geser satu pengamatan → **untungnya hilang seluruhnya**.

## 6. Keputusan yang disarankan

1. **Jangan pasang varian RT sekarang.** Syarat direktur ("bila ada keluarga lolos") **tidak terpenuhi**: tiap
   baris retest yang LOLOS berubah tanda begitu masuk digeser satu pengamatan, kalah oleh acak-dalam-jendela
   (AP, EDGE-SOL), atau lahir dari subset sinyal yang bias. Ini juga sejalan dengan aturan user 12 Sep
   ("jangan tambah saringan/kartu baru dulu").
2. **Jangan longgarkan anti-kejar 1,3× menjadi 1,03–1,05× atas dasar riset ini.** Versi murni-skip dari aturan
   itu adalah kolom `langsungSub`, dan ia **tetap rugi** di lima dari enam keluarga (KOL-SOL −2.963,
   KOL-RH −20.238, INTI-SOL −573, INTI-RH −11.782); hanya AP yang positif, dan AP sudah positif tanpa aturan itu.
3. **Yang dibutuhkan sebelum pertanyaan ini bisa dijawab: data 5 dtk.** Pola yang ditanyakan user hidup di
   rentang 5–120 dtk; dataset kita hanya punya 60 dtk dan **nol** harga per-trade Solana. Usul: perekam harga
   pool per 5 dtk selama 120 dtk sesudah tiap alert KOL (pengukur saja, tanpa posisi), ≥ 7 hari, baru riset R
   diulang. Tanpa itu setiap angka retest akan terus tercampur artefak satu titik.
4. **Satu hal yang aman dipakai sekarang:** AP `SL50 TP+300 jual 100 % ts6j` entry **langsung** tetap kandidat
   terkuat (+1.359, n 93, 128 token, acak-sesudah −444) — persis kesimpulan riset O, tidak diubah riset R.

### Rancangan varian paper RT (DIBLOKIR — hanya untuk dibaca bila §6.3 sudah terpenuhi)

1. Pemicu: alert beli KOL (chain Solana/RH) yang lolos gerbang F4 biasa; catat P0 = harga alert, T0 = waktu alert.
2. Jangan buka posisi. Masukkan token ke antrean tunggu berumur 120 dtk.
3. Pantau harga pool/DexScreener **tiap 5 dtk** (bukan snapshot 60 dtk) selama antrean hidup.
4. Syarat masuk: harga ≤ P0 × 1,03 **dan** harga bertahan ≤ P0 × 1,03 pada **dua** pembacaan berturut-turut
   (≥ 5 dtk) — syarat kedua inilah yang membuang cekungan satu titik yang mematikan riset ini.
5. Tolak bila harga di bawah P0 × 0,80 (itu bukan retest, itu rug/dump).
6. Skip permanen bila 120 dtk lewat tanpa syarat (4) terpenuhi.
7. Exit: ikut exit keluarga induknya, tanpa perubahan.
8. Modal paper $40, maks 1 posisi per token, jangan jalan bersama F4 di token yang sama.
9. Wajib dicatat per posisi: P0, harga pemicu, harga pembacaan kedua, dan selisih keduanya.
10. Sukses = ≥ 30 posisi, tanpa-terbaik > 0 di kedua paruh, dan **unggul terhadap varian kembar tanpa tunggu**
    pada subset sinyal yang sama (bukan terhadap semua sinyal).
11. Gagal cepat: bila selisih butir (9) menunjukkan pemicu tidak bertahan 5 dtk pada > 50 % kasus, hentikan.
12. Jangan sentuh F/W/K, gerbang live, atau exit varian lain.

## Keterbatasan

- **Resolusi 60 dtk**: bucket 10/30 dtk hanya terukur pada 8–11 % sinyal; Solana tanpa harga per-trade sama sekali.
- Subset "terukur di 120 dtk" **bias ke token yang sedang dipantau rapat** (berposisi paper) — karena itu kolom
  `langsungSub` wajib dibaca, bukan `langsung`, saat menilai aturan retest.
- Harga alert copyfomo dan harga snapshot berasal dari **umpan berbeda** (rasio median 0,97); P0 memakai harga
  alert bila ada, snapshot bila tidak (AP).
- Masuk di titik retest mengandaikan pantauan 5 dtk di live; dari data 60 dtk kita hanya melihat titik yang
  kebetulan tercatat. Uji `+jeda` adalah batas pesimistis (60 dtk), aturan retest polos batas optimistis (0 dtk);
  kebenarannya di antara keduanya dan **tidak bisa dipersempit dengan data ini**.
- Dampak harga (price impact) diabaikan; pada $40 di pool tipis angka $40 optimistis, $8 lebih dekat kenyataan.
- `caller_post` (sumber AP) hanya 6,28 hari; EDGE-SOL 58 posisi dari 10 token unik (lihat hasil-o §4).
- `simR` tidak mensimulasikan kegagalan eksekusi, honeypot saat jual, atau antrean RPC.
