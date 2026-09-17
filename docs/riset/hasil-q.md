# Riset Q — Dumb Money / Exit Liquidity Score per wallet (2026-09-16 17:42)

Rentang data: 2026-09-01 17:42 → 2026-09-16 17:42 (15 hari). Skrip: `src2/alat/bt-q.ts`.

## 1. Kelayakan data per chain

| chain | tx tape (token dikenal) | beli | wallet | token |
|---|---|---|---|---|
| robinhood | 9606 | 6762 | 116 | 437 |
| solana | 80415 | 43159 | 4669 | 330 |

**Arc**: `arc_trader` berisi 4043 baris tetapi agregat per JENDELA pindaian (2026-09-16 08:46 → 2026-09-16 17:24, ≈ 8.6 jam), bukan per-trade dengan harga → **tidak bisa dipakai** untuk fitur posisi-entry. Butuh kolektor per-swap (lihat rancangan).

Beli dengan harga saat trade **dan** jalur 60 mnt sesudahnya: **30658** (robinhood 2348, solana 28310).

## 2. Fitur mana yang memisahkan?

AUC = peluang sebuah fitur memberi nilai lebih tinggi pada kasus positif daripada negatif (0,50 = tidak berguna).

| fitur | AUC vs turun −30 %/60 mnt | AUC vs naik +30 %/60 mnt | AUC vs label exit-liquidity |
|---|---|---|---|
| posisi1h | 0.591 | 0.573 | 0.836 |
| posisi6h | 0.652 | 0.620 | 0.895 |
| dariPuncak6h | 0.452 | 0.410 | 0.889 |
| naik5m | 0.578 | 0.536 | 0.833 |
| naik15m | 0.578 | 0.589 | 0.745 |
| naik60m | 0.575 | 0.600 | 0.608 |
| beliKeN | 0.388 | 0.409 | 0.299 |
| avgUp | 0.448 | 0.460 | 0.387 |
| jarakVwap1h | 0.623 | 0.636 | 0.892 |
| jarakEma20 | 0.637 | 0.589 | 0.938 |
| setelahImpuls | 0.672 | 0.697 | 0.764 |
| smartJual15m | 0.571 | 0.511 | 0.500 |
| sizeRasio | 0.480 | 0.515 | 0.503 |
| zonaSkor | 0.264 | 0.289 | 0.249 |
| nZonaValid | 0.508 | 0.619 | 0.374 |
| strukturNaik | 0.583 | 0.569 | 0.606 |

Basis: turun −30 %/60 mnt **17.2 %**, naik +30 %/60 mnt **23.6 %**, label exit-liquidity **2.3 %** dari 30658 beli.

**Regresi logistik** (13 fitur → P(turun −30 % dalam 60 mnt)), dilatih pada paruh-1 (15329 beli) dan diuji pada paruh-2 (15329 beli): AUC latih 0.860, **AUC uji 0.796**. Bobot terbesar: zonaSkor -0.74, dariPuncak6h -0.71, posisi6h +0.70, posisi1h -0.56, jarakEma20 +0.52.

## 3. Papan wallet (skor akhir rentang, n ≥ 8 beli)

Wallet dengan ≥ 8 beli berfitur: **498**.

| peringkat Dumb | wallet | chain | n | rPucuk | rAvgUp | rExitLiq | hit +30 % | Dumb | Smart |
|---|---|---|---|---|---|---|---|---|---|
| | g61n4iy7ej… | solana | 20 | 95% | 100% | 45% | 50% | 76 | 25 |
| | ezdut5n9mq… | solana | 8 | 63% | 67% | 50% | 0% | 59 | 6 |
| | 77wyrapwa3… | solana | 8 | 100% | 83% | 0% | 0% | 55 | 0 |
| | axtzonyhax… | solana | 10 | 80% | 50% | 40% | 60% | 55 | 30 |
| | dsgcjxtmgs… | solana | 10 | 100% | 83% | 0% | 0% | 55 | 10 |
| | f7opqawjri… | solana | 19 | 100% | 82% | 0% | 5% | 55 | 3 |
| | 4dovzlqmsr… | solana | 12 | 58% | 78% | 33% | 25% | 54 | 13 |
| | dpvnc2mvfk… | solana | 9 | 56% | 80% | 33% | 11% | 54 | 17 |
| | 8wpsldwsgn… | solana | 8 | 63% | 100% | 13% | 75% | 54 | 38 |
| | 0xfb2f8e28… | robinhood | 23 | 100% | 78% | 0% | 17% | 53 | 17 |
| | gt45btguph… | solana | 10 | 50% | 100% | 20% | 50% | 53 | 30 |
| | 6tieh9rhxh… | solana | 21 | 81% | 94% | 0% | 10% | 52 | 7 |

**Stabilitas skor antar paruh** (wallet dengan ≥ 5 beli di kedua paruh, n = 263): korelasi rank Spearman skor Dumb **0.23**, skor Smart **0.11**. Skor yang tidak stabil (≈ 0) berarti "Dumb" bukan sifat wallet melainkan kebetulan.

## 4. Tiga sinyal + kontrol acak

### (a0) Apakah zona support struktural benar-benar memantul?

| kelompok titik | n | pantul ≥ +15 %/60 mnt | turun ≥ −30 %/60 mnt | median ret60 |
|---|---|---|---|---|
| semua beli (basis) | 30658 | 36.0 % | 17.2 % | 0.0 % |
| **zona support STRUKTURAL valid (skor ≥ 40)** | 15357 | **23.5 %** | 6.5 % | -0.0 % |
| zona struktural + konfirmasi order flow | 5956 | **22.8 %** | 7.5 % | -0.0 % |
| level NAIF "turun ≥ 40 % dari ATH 6 jam" | 5538 | 56.4 % | 30.6 % | 0.0 % |
| acak (5 sampel, n 15357) | 15357 | 35.9 % (rentang 35.7–36.1) | — | — |

### (a) Entry support + Smart beli + Dumb absen — modal $40

- **STRUKTURAL + Smart beli + Dumb absen** (n titik 174) — fee nyata: — SL35 TP150/50 tr30 ts60 | n 173 menang 25% total -6.2 tanpaTerbaik -60.3 paruh -372.7/+284.9 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 0/4 positif
  - fee 3 %/sisi: — SL35 TP150/50 tr30 ts60 | n 173 menang 22% total -119.0 tanpaTerbaik -171.6 paruh -424.9/+226.7 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 0/4 positif
- **STRUKTURAL + order flow + Smart + Dumb absen** (n titik 34) — fee nyata: — SL25 TP60/50 tr30 ts60 | n 34 menang 15% total -114.5 tanpaTerbaik -115.3 paruh -69.8/-46.2 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
  - fee 3 %/sisi: — SL25 TP60/50 tr30 ts60 | n 34 menang 12% total -135.1 tanpaTerbaik -135.2 paruh -78.8/-56.5 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
- **STRUKTURAL saja (tanpa syarat wallet)** (n titik 15357) — fee nyata: — SL50 TP150/50 tr30 ts240 | n 5111 menang 18% total -16404.0 tanpaTerbaik -16582.9 paruh -14454.4/-2205.1 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
  - fee 3 %/sisi: — SL50 TP150/50 tr30 ts240 | n 5111 menang 15% total -19355.0 tanpaTerbaik -19530.5 paruh -15841.9/-3763.4 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
- **NAIF ≥40 % di bawah ATH 6 jam + Smart + Dumb absen** (n titik 130) — fee nyata: — SL50 TP60/50 tr30 ts240 | n 130 menang 46% total +106.5 tanpaTerbaik +58.9 paruh +109.3/-87.6 | paruh 2 ≤ 0; exit tetangga 0/4 positif
  - fee 3 %/sisi: — SL50 TP60/50 tr30 ts240 | n 130 menang 45% total +18.3 tanpaTerbaik -27.9 paruh +62.1/-126.0 | tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
- **ACAK (n disamakan 174)** (n titik 174) — fee nyata: — SL50 TP150/50 tr30 ts240 | n 174 menang 26% total -160.7 tanpaTerbaik -252.1 paruh -392.6/+80.8 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 0/4 positif
  - fee 3 %/sisi: — SL50 TP150/50 tr30 ts240 | n 174 menang 24% total -267.4 tanpaTerbaik -356.8 paruh -440.5/+25.6 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 0/4 positif

Kontrol acak 5× (zona struktural sama, tetapi label wallet diacak: 71 Smart / 81 Dumb): tanpaTerbaik [-1435.8 -667.8 -160.4 -1026.5 +131.8].
**Mengalahkan kontrol:** TIDAK (sinyal -60.3 vs kontrol maks +131.8) — satu dari lima pelabelan ACAK justru lebih untung daripada skor Dumb/Smart yang sebenarnya.

### (a) Entry support + Smart beli + Dumb absen — modal $8

- **STRUKTURAL + Smart beli + Dumb absen** (n titik 174) — fee nyata: — SL35 TP150/50 tr30 ts60 | n 173 menang 17% total -64.5 tanpaTerbaik -74.6 paruh -104.6/+25.1 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 0/4 positif
  - fee 3 %/sisi: — SL35 TP150/50 tr30 ts60 | n 173 menang 14% total -86.8 tanpaTerbaik -96.6 paruh -114.9/+13.6 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 0/4 positif
- **STRUKTURAL + order flow + Smart + Dumb absen** (n titik 34) — fee nyata: — SL25 TP60/50 tr30 ts60 | n 34 menang 0% total -34.6 tanpaTerbaik -34.4 paruh -19.1/-15.1 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
  - fee 3 %/sisi: — SL25 TP60/50 tr30 ts60 | n 34 menang 0% total -38.6 tanpaTerbaik -38.3 paruh -20.9/-17.1 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
- **STRUKTURAL saja (tanpa syarat wallet)** (n titik 15357) — fee nyata: — SL50 TP150/50 tr30 ts240 | n 5111 menang 12% total -4990.2 tanpaTerbaik -5024.7 paruh -3711.4/-1327.8 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
  - fee 3 %/sisi: — SL50 TP150/50 tr30 ts240 | n 5111 menang 11% total -5573.9 tanpaTerbaik -5607.8 paruh -3985.9/-1636.0 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
- **NAIF ≥40 % di bawah ATH 6 jam + Smart + Dumb absen** (n titik 130) — fee nyata: — SL50 TP60/50 tr30 ts240 | n 130 menang 45% total -33.7 tanpaTerbaik -42.5 paruh -7.8/-41.4 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
  - fee 3 %/sisi: — SL50 TP60/50 tr30 ts240 | n 130 menang 44% total -51.1 tanpaTerbaik -59.6 paruh -17.2/-49.0 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
- **ACAK (n disamakan 174)** (n titik 174) — fee nyata: — SL50 TP150/50 tr30 ts240 | n 174 menang 13% total -243.6 tanpaTerbaik -260.5 paruh -160.0/-110.7 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
  - fee 3 %/sisi: — SL50 TP150/50 tr30 ts240 | n 174 menang 12% total -262.2 tanpaTerbaik -278.7 paruh -168.5/-120.2 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif

Kontrol acak 5× (zona struktural sama, tetapi label wallet diacak: 71 Smart / 81 Dumb): tanpaTerbaik [-445.2 -255.0 -293.0 -1284.3 -289.8].
**Mengalahkan kontrol:** YA (sinyal -74.6 vs kontrol maks -255.0) — tetapi "menang" di sini hanya berarti kurang rugi; kedua angka negatif.

### (b) Kerumunan Dumb beli di dekat pucuk → apakah harga turun?

| kelompok | n | turun ≥30 %/60 mnt | naik ≥30 %/60 mnt | median ret60 |
|---|---|---|---|---|
| semua beli | 30658 | 17.2 % | 23.6 % | 0.0 % |
| beli di ≥90 % puncak 6 jam (basis) | 11999 | 16.0 % | 18.7 % | -0.1 % |
| **kerumunan ≥2 wallet Dumb di atas** | 66 | **19.7 %** | 15.2 % | -0.1 % |

Kontrol acak 5× (wallet acak berjumlah sama): turun ≥30 % pada [9.1 35.9 42.6 6.7 33.3] %.
**Mengalahkan kontrol:** TIDAK.

### (c) Saringan "tolak bila kerumunan Dumb aktif" pada alert KOL

**Modal $40** — tanpa saringan (n 6397): — SL25 TP150/50 tr30 ts60 | n 2101 menang 16% total -6005.3 tanpaTerbaik -7260.8 paruh -3655.0/-3785.4 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
**Modal $40** — dengan saringan (n 6288, ditolak 109 = 1.7 %): — SL25 TP150/50 tr30 ts60 | n 2036 menang 17% total -5224.8 tanpaTerbaik -6480.3 paruh -3585.5/-3096.7 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif

**Modal $8** — tanpa saringan (n 6397): — SL25 TP150/50 tr30 ts60 | n 2101 menang 9% total -2029.5 tanpaTerbaik -2274.8 paruh -1146.9/-1162.5 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif
**Modal $8** — dengan saringan (n 6288, ditolak 109 = 1.7 %): — SL25 TP150/50 tr30 ts60 | n 2036 menang 9% total -1848.4 tanpaTerbaik -2093.6 paruh -1118.8/-1013.4 | tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif


### Catatan wajib: satu bug harga membuat sinyal (b) TERLIHAT bekerja

Jalankan pertama riset ini (pukul 14:27) memberi angka yang jauh lebih menggoda untuk sinyal (b): kerumunan Dumb
**45,6 %** lalu **40,0 %** turun ≥ 30 % vs basis 17–18 %. Angka itu **SALAH**. Penyebabnya ditemukan lewat uji sintetis
`src2/alat/uji-wallet-fitur.ts`: fungsi `hargaPada` mengambil snapshot **TERBARU** yang masih masuk toleransi ±90 dtk,
bukan yang **TERDEKAT**. Akibatnya (a) "harga 5 menit lalu" bisa terambil dari 3 menit lalu sehingga `naik5m` mengecil,
dan (b) **harga saat trade bisa terambil dari 90 detik SESUDAH trade** — look-ahead kecil yang justru menguntungkan
sinyal yang mendeteksi pucuk. Sesudah diperbaiki (snapshot terdekat), sinyal (b) turun menjadi **19,7 % vs basis 16,0 %**
dan **kalah dari kontrol acak** (dua dari lima ulangan acak memberi 35,9 % dan 42,6 %).

Seluruh angka dalam dokumen ini berasal dari jalankan SESUDAH perbaikan. Pelajaran untuk riset berikutnya:
pencarian harga "terdekat dalam toleransi" wajib benar-benar terdekat — toleransi dua sisi adalah pintu look-ahead.

### Ringkasan tiga sinyal

| sinyal | hasil | mengalahkan acak? |
|---|---|---|
| (a) entry zona support struktural + Smart beli + Dumb absen | n 174, tanpaTerbaik −60,3 ($40) / −74,6 ($8); **tidak lolos** | **TIDAK** ($40: satu ulangan acak +131,8) |
| (b) kerumunan Dumb di dekat pucuk → jatuh ≥ 30 %/60 mnt | 19,7 % vs basis 16,0 % (n 66) | **TIDAK** |
| (c) saringan Dumb pada alert KOL | menolak 3,3 % alert, kerugian mengecil tetapi tetap negatif; **tidak lolos** | tidak berlaku (bukan sinyal berdiri sendiri) |

### Yang tetap bertahan sebagai temuan

1. **Zona support struktural memang mengurangi risiko jatuh, bukan menambah peluang naik.** Beli di dalam zona valid:
   turun ≥ 30 %/60 mnt **6,5 %** vs basis **17,2 %** (2,6× lebih aman), tetapi pantulan ≥ +15 % hanya **23,5 %** vs
   basis 36,0 % dan acak 35,9 %. Zona struktural menyeleksi token yang sedang TENANG — turunnya kecil, naiknya juga kecil.
2. **Level naif "turun ≥ 40 % dari ATH 6 jam" adalah kebalikannya**: pantulan **56,4 %** (jauh di atas acak 35,9 %)
   tetapi jatuh **30,6 %**. Jadi untuk pertanyaan user "mana yang lebih baik", jawabannya **tergantung tujuan**:
   struktural = bertahan hidup, naif = volatilitas dua arah. Keduanya **tidak** menghasilkan sel yang lolos `evaluasi`.
3. **`zonaSkor` adalah fitur pemisah tunggal terkuat** di seluruh riset ini: AUC 0,264 terhadap "turun ≥ 30 %" —
   karena arahnya terbalik, ini setara daya pisah **0,736**, mengalahkan `setelahImpuls` (0,672) dan `posisi6h` (0,652).
   Regresi logistik memberinya bobot terbesar (−0,74). Artinya support struktural **bekerja sebagai saringan bahaya**.
4. **Skor Dumb/Smart nyaris tidak stabil**: Spearman antar paruh hanya **0,23** (Dumb) dan **0,11** (Smart) atas 263
   wallet. Dengan 15 hari data dan median ±10 beli per wallet, "Dumb" lebih banyak kebetulan daripada sifat — ini
   alasan utama sinyal (a) dan (b) tidak bertahan, dan alasan tabel `wallet_trade_fitur` dibangun hari ini.

## 5. Putusan

Sel yang diuji: 24; LOLOS aturan `evaluasi`: **0**.

**Tidak ada sel yang lolos aturan `evaluasi` dan mengalahkan kontrol acak.** Yang harus direkam mulai sekarang ada di `docs/riset/RANCANGAN-DUMB-MONEY.md` §7 (kolektor `src2/belajar/walletFitur.ts`, tabel `wallet_trade_fitur` + `wallet_skor`).

