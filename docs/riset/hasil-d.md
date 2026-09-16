# Hasil keluarga D — tape wallet lebih awal (wb_tape Solana, rh_tape Robinhood)

_Dibuat 2026-09-16T18:44:05.959Z · modal $40 · jeda masuk 45 dtk · KINI = MAX(kol_alert.pada) = 2026-09-16T17:42:36.571Z_
_Perintah: `BT_DB=<bt-data.db> npx tsx src2/alat/bt-d.ts --modal 40`_

## Ringkasan

Keluarga D menguji apakah tape wallet (whobought Solana, Robinhood trenches) memberi sinyal **lebih awal** daripada alert copyfomo, dan apakah masuk pada beli tape (bukan pada alert) punya edge. Jawabannya dua kali tidak.
Temuan utama: **tape dan alert copyfomo praktis adalah peristiwa yang sama** — untuk wallet/handle yang sama, jeda tape → alert median 0 dtk di Solana dan 2 dtk di Robinhood; hanya 22 dari 335 kecocokan Solana dan 48 dari 1073 kecocokan Robinhood yang mendahului alert ≥ 60 dtk, sementara 171 resp. 491 kecocokan justru datang SESUDAH alert. Premis keluarga D (“tape mendahului alert ≥ 60 dtk”) karena itu **tidak terbukti**: tidak ada latensi yang bisa dipanen.
Masuk pada setiap beli tape juga rugi besar: D1-sol -34028.2 atas n 12899 dan D1-rh -2134.8 atas n 1037 pada exit TERBAIK dari grid — dan pada kedua kohor itu **0 dari 36 kombinasi exit** yang positif.
**Tidak ada satu pun dari 38 kandidat yang LOLOS uji ketat** (tanpa-terbaik > 0, kedua paruh > 0 dengan n ≥ 8, ≥ 3/4 tetangga > 0, satu hari ≤ 60 %, n ≥ 30). Yang paling dekat (hanya 1–2 kriteria gagal): D2-sol-token-belum-dialert (+1354.7, gagal: paruh 1 ≤ 0; exit tetangga 0/4 positif); D2-rh-token-belum-dialert (+328.8, gagal: paruh 2 ≤ 0; satu hari 72 % dari untung); D6-sol-konfluensi-2wallet-10m (+89.2, gagal: paruh 1 ≤ 0; satu hari 61 % dari untung); DW-rh-dopaminefeenfr1-0xbdce (+58.1, gagal: paruh 2 ≤ 0); DW-rh-fibs-0x80f3 (+43.9, gagal: paruh 2 ≤ 0; satu hari 72 % dari untung).

## Jendela data (WAJIB dibaca sebelum memakai angka mana pun)

Tape tersedia 2026-09-10T04:53 → 2026-09-16T17:42, tapi **wb_tape Solana baru padat sejak 14 Sep**:

| tanggal | robinhood | solana |
| --- | --- | --- |
| 2026-09-10 | 1150 | 1356 |
| 2026-09-11 | 1313 | 373 |
| 2026-09-12 | 1080 | 118 |
| 2026-09-13 | 889 | 624 |
| 2026-09-14 | 1070 | 18011 |
| 2026-09-15 | 917 | 30242 |
| 2026-09-16 | 757 | 20095 |

Karena itu pecah-waktu memakai **jendela padat per chain** (mulai = persentil 5 waktu beli chain itu): Solana mulai 2026-09-14T03:27 (2.59 hari, tengah 2026-09-15T10:35), Robinhood mulai 2026-09-10T16:00 (6.07 hari, tengah 2026-09-13T16:51). Tanpa koreksi ini seluruh sampel Solana jatuh di paruh 2 dan kriteria pecah-waktu jadi palsu. Konsekuensinya: **sampel Solana hanya ~2.6 hari** — bahkan kalau ada kandidat yang lolos, bukti waktunya terlalu pendek untuk dipakai live.

## Diagnostik jeda tape → alert copyfomo (wallet/handle yang sama)

| chain | beli tape | cocok alert handle sama | p10 | p25 | median | p75 | p90 | mendahului ≥ 60 dtk | alert duluan (lag < 0) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| solana | 70819 | 335 | -2479 | -938 | 0 | 3 | 16 | 22 | 171 |
| robinhood | 7176 | 1073 | -1849 | -322 | 2 | 3 | 8 | 48 | 491 |

Handle dengan ≥ 5 kecocokan, diurutkan dari yang paling sering mendahului:

| chain | handle | kecocokan | mendahului ≥ 60 dtk | median lag (dtk) |
| --- | --- | --- | --- | --- |
| solana | sadcrissy | 51 | 5 | -7 |
| solana | pianches | 20 | 5 | -84 |
| solana | rugdalio | 11 | 4 | 3 |
| solana | bluntz_capital | 45 | 3 | -176 |
| solana | spicyperuvian_ | 10 | 3 | 13 |
| solana | cryptochi3f_ | 38 | 1 | -46 |
| solana | picadura | 8 | 1 | 5 |
| solana | binkieee | 5 | 0 | 3 |
| solana | rodotfun | 18 | 0 | 3 |
| solana | notarandomuser | 26 | 0 | -2 |
| solana | nachsol | 45 | 0 | 2 |
| solana | loganlim_x | 5 | 0 | 4 |
| robinhood | fartmansacks | 141 | 23 | -121 |
| robinhood | binkieee | 49 | 5 | 2 |
| robinhood | econoar | 21 | 5 | 4 |
| robinhood | loganlim_x | 155 | 4 | -344 |
| robinhood | picadura | 80 | 4 | 2 |
| robinhood | theveeman | 7 | 1 | 5 |
| robinhood | rugdalio | 58 | 1 | -1 |
| robinhood | cosby | 11 | 1 | 3 |
| robinhood | unipcs | 8 | 1 | 3 |
| robinhood | 0xavast | 14 | 1 | 3 |
| robinhood | bluntz_capital | 34 | 0 | 2 |
| robinhood | brrrgrrrz | 20 | 0 | 3 |

## Kandidat (semua diuji, lolos maupun gagal)

| nama | aturan masuk PERSIS | exit | n | menang | total $ | tanpa terbaik $ | paruh 1/2 $ (n) | tetangga | hari terbesar | DD $ | tanpa fee $ | exit grid positif | status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D2-sol-token-belum-dialert | beli tape pada token yang BELUM pernah kena alert copyfomo (pada < ts) | SL50 TP150/50 tr30 ts240 | 1197 | 22 % | +1696.5 | +1354.7 | -1775.0/+2928.2 (n 593/604) | 0/4 | 53 % | -4207.4 | +5954.4 | 5/36 | GAGAL — paruh 1 ≤ 0; exit tetangga 0/4 positif |
| D2-rh-token-belum-dialert | beli tape pada token yang BELUM pernah kena alert copyfomo (pada < ts) | SL35 TP100/50 tr30 ts60 | 282 | 34 % | +591.6 | +328.8 | +465.6/-204.8 (n 160/122) | 4/4 | 72 % | -359.1 | +1643.3 | 19/36 | GAGAL — paruh 2 ≤ 0; satu hari 72 % dari untung |
| D6-sol-konfluensi-2wallet-10m | ≥2 wallet tape berbeda pada token sama dalam 10 mnt → masuk pada wallet ke-2 | SL25 TP150/50 tr30 ts240 | 149 | 20 % | +430.9 | +89.2 | -156.8/+82.0 (n 99/50) | 4/4 | 61 % | -451.6 | +978.2 | 4/36 | GAGAL — paruh 1 ≤ 0; satu hari 61 % dari untung |
| DW-rh-dopaminefeenfr1-0xbdce | semua beli tape wallet 0xbdce13a1cadea23a61013fbfb470c7eef4ba9520 (handle dopaminefeenfr1) | SL35 TP100/50 tr45 ts60 | 38 | 37 % | +182.8 | +58.1 | +61.1/-37.3 (n 18/20) | 4/4 | 55 % | -53.2 | +316.9 | 9/36 | GAGAL — paruh 2 ≤ 0 _(edge per wallet)_ |
| DW-rh-fibs-0x80f3 | semua beli tape wallet 0x80f3b0b712a82172a67e454e313ba6e2b0e7ae64 (handle fibs) | SL35 TP150/50 tr30 ts60 | 41 | 37 % | +111.0 | +43.9 | +136.0/-132.8 (n 25/16) | 4/4 | 72 % | -126.9 | +240.0 | 5/36 | GAGAL — paruh 2 ≤ 0; satu hari 72 % dari untung _(edge per wallet)_ |
| DW-rh-fartmansacks-0x7f6e | semua beli tape wallet 0x7f6e4e1e59be05dc717c8e5429154a7408609ee2 (handle fartmansacks) | SL50 TP150/50 tr45 ts240 | 32 | 22 % | +282.4 | -13.3 | +13.7/-33.3 (n 21/11) | 4/4 | 67 % | -60.3 | +408.6 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 2 ≤ 0; satu hari 67 % dari untung _(edge per wallet)_ |
| DW-sol-dondadda-3AeDtW | semua beli tape wallet 3AeDtWNPwPnuUvxtPMtK2HJzHPpUyCxaU1wfv3sNiL8J (handle dondadda) | SL50 TP60/50 tr30 ts60 | 41 | 34 % | +88.0 | -15.4 | -39.5/-46.6 (n 17/24) | 3/4 | 57 % | -69.6 | +238.3 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0 _(edge per wallet)_ |
| DW-sol-trancey-6WNtB9 | semua beli tape wallet 6WNtB96YFBjBaDYtUH1Xs2fiUwH7kXmUfAXFBwaTuxp3 (handle trancey) | SL35 TP150/50 tr30 ts60 | 30 | 27 % | -24.9 | -89.0 | -45.3/-43.7 (n 22/8) | 0/4 | 0 % | -88.5 | +73.4 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| D5-rh-beli-kecil-300 | beli tape < $300 | SL25 TP150/50 tr30 ts60 | 115 | 16 % | +29.4 | -113.9 | -256.1/+82.1 (n 48/67) | 0/4 | 92 % | -333.5 | +415.2 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 0/4 positif; satu hari 92 % dari untung |
| DW-rh-loganlim_x-0x8224 | semua beli tape wallet 0x8224c04a8f66557df682fd0581eb3724bd2bee07 (handle loganlim_x) | SL25 TP60/50 tr30 ts240 | 39 | 23 % | -115.8 | -141.0 | -0.3/-159.4 (n 8/31) | 0/4 | 0 % | -149.7 | -1.0 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| DW-sol-curlyamberstoat-DQ2Hwy | semua beli tape wallet DQ2HwyKtDQdSi6xw87ByUEjv6UBD9RHWxjQ9uyo78szz (handle curlyamberstoat) | SL25 TP100/50 tr30 ts60 | 34 | 24 % | -11.6 | -147.3 | -41.3/-95.6 (n 4/30) | 0/4 | 0 % | -125.5 | +94.6 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| DW-sol-tarpotbets372-8TNLYr | semua beli tape wallet 8TNLYruvnvcjkrFzAqyC32gThZRmZMoktf7gwbTvRfeE (handle tarpotbets372) | SL25 TP60/50 tr30 ts240 | 31 | 26 % | -153.0 | -171.8 | -64.9/-102.0 (n 7/24) | 0/4 | 0 % | -154.1 | -61.4 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| D6-rh-konfluensi-2wallet-10m | ≥2 wallet tape berbeda pada token sama dalam 10 mnt → masuk pada wallet ke-2 | SL35 TP100/50 tr30 ts60 | 107 | 27 % | +88.9 | -173.9 | -125.8/-116.1 (n 61/46) | 1/4 | 69 % | -333.3 | +416.9 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 1/4 positif; satu hari 69 % dari untung |
| DW-sol-pointfarmcap-Beqv6d | semua beli tape wallet Beqv6dzTcjV2eodo8RRXCiCcnSYrS1vkQKhfqwHXqeit (handle pointfarmcap) | SL50 TP60/50 tr30 ts60 | 54 | 13 % | -174.3 | -181.1 | -33.5/-149.1 (n 15/39) | 0/4 | 0 % | -175.0 | +12.8 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| DW-sol-imwinter-Hodquh | semua beli tape wallet HodquhZbaK145Fz79htkKH7nyg1x4MPx8F3YSRVbdtWz (handle imwinter) | SL25 TP60/50 tr30 ts60 | 30 | 20 % | -175.6 | -192.6 | -69.8/-137.2 (n 9/21) | 0/4 | 0 % | -190.0 | -87.3 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| D7-rh-pemimpin-insample | beli tape dari wallet yang ≥2× mendahului alert PERTAMA token ≥60 dtk (seluruh periode) | SL35 TP100/50 tr45 ts60 | 405 | 29 % | +65.9 | -220.4 | +55.5/-455.9 (n 213/192) | 1/4 | 55 % | -508.7 | +1461.1 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 1/4 positif _(PEMILIHAN WALLET IN-SAMPLE (memakai seluruh periode) — bukan bukti prospektif)_ |
| DW-sol-rebuilder-GZPbSo | semua beli tape wallet GZPbSoWLb4vZfz71CWao3quZBfZq7S4qRghTQSH55f48 (handle rebuilder) | SL35 TP150/50 tr30 ts240 | 30 | 13 % | -134.3 | -234.1 | -143.0/-136.3 (n 15/15) | 0/4 | 0 % | -136.4 | -46.7 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| DW-sol-xbrazilzz-HTYho9 | semua beli tape wallet HTYho9ioTJcS4Dymi57HB65RBFu549gjyQ7kncfkknti (handle xbrazilzz) | SL25 TP100/50 tr30 ts60 | 41 | 10 % | -193.7 | -259.5 | -138.1/-121.4 (n 18/23) | 0/4 | 0 % | -226.9 | -73.8 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| DW-sol-tylayyy-BQ72nS | semua beli tape wallet BQ72nSv9f3PRyRKCBnHLVrerrv37CYTHm5h3s9VSGQDV (handle tylayyy) | SL50 TP100/50 tr30 ts240 | 87 | 22 % | -221.6 | -263.5 | -263.5/+0.0 (n 87/0) | 0/4 | 0 % | -230.7 | +78.7 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| DW-rh-picadura-0xa37c | semua beli tape wallet 0xa37cd19f9a6fdcc323ba42fa498807b4212222f3 (handle picadura) | SL35 TP60/50 tr30 ts240 | 49 | 31 % | -21.2 | -276.5 | -55.7/-231.4 (n 29/20) | 0/4 | 0 % | -244.5 | +133.4 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| D9-sol-mendahului-alert-sendiri | beli tape dari wallet yang pernah mendahului alert copyfomo-nya SENDIRI ≥60 dtk | SL50 TP60/50 tr30 ts60 | 83 | 21 % | -212.1 | -345.4 | -283.8/-118.2 (n 49/34) | 0/4 | 0 % | -259.7 | +56.5 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(PEMILIHAN WALLET IN-SAMPLE)_ |
| DW-rh-frankdegods-0x696d | semua beli tape wallet 0x696d1265c8fc4f14797abebfae3c43ebfa9d8e28 (handle frankdegods) | SL35 TP100/50 tr30 ts60 | 55 | 24 % | -358.7 | -463.2 | -352.4/-140.5 (n 41/14) | 0/4 | 0 % | -494.1 | -208.3 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| D8-rh-pemimpin-walkforward | wallet pemimpin ditetapkan dari paruh 1 saja; hanya beli paruh 2 yang diambil | SL25 TP100/50 tr30 ts60 | 104 | 16 % | -418.0 | -473.3 | -284.1/-209.8 (n 74/30) | 0/4 | 0 % | -418.0 | -82.9 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(pecah-waktu memakai tengah PARUH 2 (sampel hanya paruh 2))_ |
| D9-rh-mendahului-alert-sendiri | beli tape dari wallet yang pernah mendahului alert copyfomo-nya SENDIRI ≥60 dtk | SL25 TP60/50 tr30 ts60 | 204 | 23 % | -733.9 | -823.1 | -230.9/-613.3 (n 94/110) | 0/4 | 0 % | -733.9 | -62.5 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(PEMILIHAN WALLET IN-SAMPLE)_ |
| DW-sol-mishku27-2MFoS3 | semua beli tape wallet 2MFoS3MPtvyQ4Wh4M9pdfPjz6UhVoNbFbGJAskCPCj3h (handle mishku27) | SL50 TP150/50 tr30 ts60 | 547 | 11 % | -1879.9 | -2042.2 | -1095.0/-1002.6 (n 244/303) | 0/4 | 0 % | -1879.9 | -77.5 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| DW-sol-leaf1q0-4xDsme | semua beli tape wallet 4xDsmeTWPNjgSVSS1VTfzFq3iHZhp77ffPkAmkZkdu71 (handle leaf1q0) | SL50 TP60/50 tr30 ts60 | 585 | 12 % | -1903.5 | -2048.9 | -992.9/-1085.9 (n 269/316) | 0/4 | 0 % | -1903.5 | +39.2 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| DW-sol-fym_88-CapuXN | semua beli tape wallet CapuXNQoDviLvU1PxFiizLgPNQCxrsag1uMeyk6zLVps (handle fym_88) | SL50 TP100/50 tr30 ts60 | 588 | 11 % | -1976.3 | -2064.8 | -1052.5/-1080.2 (n 271/317) | 0/4 | 0 % | -1976.3 | -74.2 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| DW-sol-lion-GGztQq | semua beli tape wallet GGztQqQ6pCPaJQnNpXBgELr5cs3WwDakRbh1iEMzjgSJ (handle lion) | SL50 TP60/50 tr30 ts60 | 556 | 10 % | -2120.7 | -2182.5 | -875.7/-1334.8 (n 242/314) | 0/4 | 0 % | -2154.6 | -305.4 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| DW-sol-xktnotebook-6LXutJ | semua beli tape wallet 6LXutJvKUw8Q5ue2gCgKHQdAN4suWW8awzFVC6XCguFx (handle xktnotebook) | SL50 TP100/50 tr30 ts60 | 577 | 12 % | -2113.0 | -2183.5 | -1161.4/-1054.2 (n 261/316) | 0/4 | 0 % | -2113.0 | -223.1 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(edge per wallet)_ |
| D1-rh-semua-beli-tape | setiap beli di tape (dedup 1 posisi/wallet/token/60 mnt) | SL35 TP100/50 tr30 ts60 | 1037 | 24 % | -2134.8 | -2397.6 | -506.5/-2025.0 (n 536/501) | 0/4 | 0 % | -2600.9 | +1265.5 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| D4-rh-beli-besar-1k | beli tape ≥ $1.000 | SL25 TP60/50 tr45 ts60 | 683 | 25 % | -2296.9 | -2575.7 | -1237.8/-1510.4 (n 374/309) | 0/4 | 0 % | -2296.9 | -60.5 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| D3-rh-token-sudah-dialert | beli tape pada token yang SUDAH kena alert copyfomo sebelumnya | SL35 TP60/50 tr30 ts60 | 755 | 24 % | -2731.6 | -2986.9 | -1260.6/-1852.7 (n 376/379) | 0/4 | 0 % | -2885.0 | -245.8 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| D8-sol-pemimpin-walkforward | wallet pemimpin ditetapkan dari paruh 1 saja; hanya beli paruh 2 yang diambil | SL50 TP150/50 tr30 ts240 | 1595 | 18 % | -3084.9 | -3247.1 | -1817.3/-1550.1 (n 933/662) | 0/4 | 0 % | -3150.1 | +2298.9 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(pecah-waktu memakai tengah PARUH 2 (sampel hanya paruh 2))_ |
| D4-sol-beli-besar-1k | beli tape ≥ $1.000 | SL50 TP150/50 tr30 ts60 | 1760 | 14 % | -5609.4 | -5784.0 | -3153.9/-2688.3 (n 656/1104) | 0/4 | 0 % | -5609.4 | +300.8 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| D7-sol-pemimpin-insample | beli tape dari wallet yang ≥2× mendahului alert PERTAMA token ≥60 dtk (seluruh periode) | SL25 TP150/50 tr30 ts60 | 4260 | 12 % | -13052.1 | -13393.8 | -6809.0/-6786.4 (n 1884/2376) | 0/4 | 0 % | -13052.1 | +1261.0 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif _(PEMILIHAN WALLET IN-SAMPLE (memakai seluruh periode) — bukan bukti prospektif)_ |
| D5-sol-beli-kecil-300 | beli tape < $300 | SL50 TP150/50 tr30 ts60 | 6194 | 15 % | -14741.3 | -14988.4 | -9487.4/-5702.6 (n 2540/3654) | 0/4 | 0 % | -14741.3 | +6517.0 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| D3-sol-token-sudah-dialert | beli tape pada token yang SUDAH kena alert copyfomo sebelumnya | SL50 TP150/50 tr30 ts60 | 11702 | 15 % | -33097.6 | -33359.9 | -20899.2/-12636.0 (n 4581/7121) | 0/4 | 0 % | -33097.6 | +5873.7 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| D1-sol-semua-beli-tape | setiap beli di tape (dedup 1 posisi/wallet/token/60 mnt) | SL50 TP150/50 tr30 ts60 | 12899 | 15 % | -34028.2 | -34369.9 | -22198.8/-12372.6 (n 5174/7725) | 0/4 | 0 % | -34028.2 | +9695.5 | 0/36 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |

## Pelajaran

1. **Tape bukan sinyal lebih awal.** Median jeda ~0 dtk berarti tape whobought/Robinhood dan copyfomo memakai peristiwa on-chain yang sama dan sampai ke kita dalam hitungan detik yang sama; tidak ada 60 dtk yang bisa dicuri. Peristiwa “beli tape mendahului alert-nya sendiri ≥ 60 dtk” hanya 22 kali di Solana dan 48 kali di Robinhood selama seluruh jendela — terlalu sedikit untuk jadi aturan dagang sendiri (dan sebagian besar berasal dari satu-dua handle). Yang bisa diuji, D9 (semua beli dari wallet yang PERNAH mendahului), rugi di kedua chain: -212.1 / -733.9.
2. **Nilai tape yang tersisa bukan kecepatan, tapi cakupan wallet**: 2964 wallet Solana dan 91 wallet Robinhood berjalur harga, sebagian besar tidak pernah muncul sebagai handle alert copyfomo. Itulah yang diuji di D1–D9/DW — dan hasilnya rugi di hampir semua kohor.
3. **Satu-satunya arah yang tidak langsung mati: token yang BELUM pernah dialert** (D2). Di Solana +1354.7 tanpa terbaik atas n 1197 pada exit terbaik, tapi hanya 0/4 exit tetangga positif dan 5/36 kombinasi exit yang positif → kemungkinan besar kebetulan pemilihan exit, bukan edge. Kebalikannya (D3, token yang sudah dialert) rugi besar di kedua chain (-33097.6 Solana, -2731.6 Robinhood): mengikuti tape pada token yang sudah panas = membeli dari tangan yang sedang keluar.
4. **Bias semesta token (WAJIB dibaca).** Titik masuk hanya bisa disimulasikan bila token punya token_snapshots — dan snapshot sebagian besar hanya ada untuk token yang dipantau bot (umumnya karena kena alert). Dari beli tape Solana hanya 30613/70819 punya jalur harga, Robinhood 2174/7176. Jadi semua angka di sini berlaku untuk “beli tape pada token yang sudah dipantau bot”, bukan untuk seluruh tape. Untuk menguji tape pada token yang sama sekali baru, perlu ekspor harga per menit untuk token tape (belum ada).
5. Kohor bertanda IN-SAMPLE (D7, D9) memilih wallet dengan melihat seluruh periode; angkanya tidak boleh dipakai sebagai bukti prospektif — dan tetap rugi, jadi tidak ada yang disembunyikan. D8 adalah versi walk-forward-nya: sampelnya hanya paruh 2, dievaluasi dengan tengah paruh 2 sendiri, dan juga rugi.
6. **Fee memakan hampir semua**: hampir setiap kohor punya `tanpa fee` positif tetapi `total` negatif (D1-sol: tanpa fee +9695.5 → dengan fee -34028.2 atas n 12899; D1-rh: +1265.5 → -2134.8). Pada modal $40, biaya tetap + slippage 1,5 % dua arah menelan seluruh rata-rata edge tape. Konsisten dengan temuan copyfomo umum di brief.

## Bug / catatan pustaka

- `evaluasi()` memakai `tengah` dari `kini − hari/2`. Untuk keluarga yang datanya lebih pendek dari `hari` (tape 6,5 hari vs alert 14 hari), memakai `hari = 14` membuat SELURUH sampel jatuh di paruh 2 dan kriteria pecah-waktu jadi palsu. Di sini `hari` disetel = rentang tape. Saran: lib menghitung `tengah` dari median waktu trade, bukan dari `kini − hari/2`.
- `simulasi()` mengisi TP1 pada harga TP1 persis (`hargaMasuk * (1 + tp1/100)`) walau snapshot melompat jauh di atasnya; ini konservatif untuk TP, tapi tidak simetris dengan SL yang memakai `min(p, slH)`. Tidak diubah (lib beku), hanya dicatat.
- `tetanggaDari()` untuk `sl` mengembalikan 35 bila sl ≥ 50 dan sl+15 bila < 50; untuk sl = 35 tetangganya 50 — sehingga grid tetangga tidak pernah menguji SL lebih ketat dari 25. Dicatat saja.
