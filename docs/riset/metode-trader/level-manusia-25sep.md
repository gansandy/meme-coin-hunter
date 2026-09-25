# Level beli manusia: siapa lagi selain Lord Jewawut, dan apakah levelnya bertahan? (25 Sep 2026)

Ditulis 25 Sep 2026 19:40 WIB. Hanya membaca data: DB server dibaca readonly, ditambah lilin GMGN 15m untuk 44 token lewat skrip sementara yang sudah dihapus. Tidak ada kode, config, atau trade yang diubah.
Skrip dan data antara ada di scratchpad sesi (`riset-level/`: `urai.cjs`, `kurasi.cjs`, `analisis2.cjs`, `hasil2.json`).

## Ringkasan

1. **Level beli eksplisit yang menatap ke depan dari manusia jarang sekali.** Pemindaian pertama menandai 5.804 pesan (kata kunci ditambah angka k/m). Pengurai menyisakan 486 pesan yang "berlevel". Setelah konteksnya dibaca, hanya **~48 pesan (55 level)** dalam kurun ±3 minggu yang benar-benar menyatakan "saya akan beli / tunggu di X" atau "X adalah support". Sisanya retorika valuasi ("under 10m is free"), entry masa lalu ("masuk di 38k"), ukuran/likuiditas, target, atau angka di dalam CA.
2. **Hanya satu sumber manusia baru yang punya n ≥ 3: mrbadidoyo (pemilik grup MEMEBADI).** Ia punya 7 level teruji, 7/7 tersentuh (median 0,4 jam), 4/7 bertahan, dan hasil "beli di level, jual 1,5×" **+25 %/posisi** setelah biaya 3 %: 6 menang, 1 rug −98 %.
   **Namun level mekanis 0,7× harga saat pesan, pada token yang sama, memberi hasil identik (+25 %, 7/7 tersentuh)**, sedangkan beli langsung saat pesan hanya +6 %. Nilainya ada pada **pilihan token** mrbadidoyo, bukan pada ketepatan angka levelnya.
3. **KOL X (tesis fomo/copyfomo/985) tidak layak.**
   - Level entry: 9 level, 7 tersentuh, 1,5× **−25 %**.
   - Klaim support/floor: 16 level, 15 tersentuh, **+7 %**. Mekanis 0,7× pada token yang sama justru **+32 %** (n=12).
   - @tradbengal (3 level retest): 2 tersentuh, keduanya **−64 %** (PAID).
4. **Robot MEMEBADI (badidogbot/memebadi_bot, AI): −9 %** dengan 1,5× (10 tersentuh, hanya 3 bertahan, 4 rug di bawah −80 %). Hasilnya lebih buruk dari mekanis 0,7× (+5 %).
5. **Lord Jewawut, jika diukur dengan cara yang sama (Agustus–September, 9 level): 1,5× −6 %, 2× +5 %, 3/9 bertahan.** Hasil "3 dari 4 bertahan" di temuan sebelumnya bergantung pada OPTIMUS dan dua token yang belum 7 hari (PAIR, MUSEBOOK). Pada daftar lengkap, INDEX dan VEX (Agustus) gagal. Mekanis 0,5× pada token yang sama: +34 %.
6. **Gabungan semua level manusia (42 tersentuh): 1,5× = 0,0 %/posisi.** Pada pesan yang sama, mekanis 0,7× memberi +6,6 % (35 tersentuh), 0,5× +10,2 % (29 tersentuh), dan beli saat pesan −18,7 % (43).
   **Kesimpulan: menunggu pullback mengalahkan beli langsung, tetapi angka yang ditulis manusia tidak mengalahkan diskon mekanis.** Tidak ada bukti bahwa "level manusia" punya keunggulan sendiri, kecuali sebagai penanda token.

## 1. Sumber dan penguraian

### Sumber yang dipindai

| Tabel | Isi | Pesan berlevel setelah penguraian |
|---|---|---|
| `buku_call` (fomoleaderboardfeed, 16.599 tesis) | tesis KOL X + "Market cap: $X" saat tesis | 260 |
| `thesis_kol` (copyfomo 4.450, 985 5.101) | tesis + mcap_usd | 92 |
| `dm_pantau` (anggota manusia whale_ai_net, ggxyztrading, memebadi, wa:moonchad) | obrolan grup | 39 |
| `badi_pesan` (MEMEBADI: pemilik, anggota, badidogbot, memebadi_bot) | obrolan + TRADING PLAN | 95 |
| `kol_alert` | hanya struk beli/jual (tidak ada teks manusia) | 0 |
| `kol_call` (Jewawut) | sudah diurai (zona_json) | acuan |

### Aturan penguraian (otomatis, `urai.cjs`)

- **Angka level:** `\$?A[-–~to]?B?(k|m|mil|million|b|jt|juta|rb|万|亿)`. Rentang "700–800K" diambil dua-duanya dengan satuan yang sama.
- **Wajib ada kata niat dalam 30 karakter sebelum angka (atau 15 sesudahnya):** entry/entri, buy/bid, beli, serok, nunggu/tunggu/wait, support, zone/zona/area, load/add/accum/dca, under/below/bawah/sub, bottom/floor, retest, reload, limit, dip/pullback, antri, 低于/支撑/入场/抄底/回调.
- **Buang bila:**
  - (a) angka menempel huruf atau digit, yaitu potongan CA seperti `0x…ec⟦8b⟧690…`;
  - (b) "5m" diikuti `:`/`%`/candle/close/chart (timeframe);
  - (c) frasa masa lalu dalam 30 karakter: masuk di, dapet, terjemput, jemput, udah, sudah, tadi, my entry, bought, scooped, got into, since, lows;
  - (d) konteks ukuran: likuiditas/liq, holder, follower, views, volume, supply, fee, buyback, reserve;
  - (e) pola "— MC $483k, umur 2j" (MC saat ini di kartu bot) tanpa kata entry;
  - (f) kata target dalam 14 karakter: target, tp, to, →, send, flip, ath, sampai, menuju, above, break, reclaim, sl, stop.
- **Rasio r = level / MC saat pesan:**
  - MC diambil dari teks sumber ("Market cap: $…" fomo, `mcap_usd` thesis_kol, kartu token di konteks MEMEBADI). Bila tidak ada, dipakai supply (tokens.mcap/price) × harga lilin.
  - **r ≤ 0,97 = level limit (diuji). 0,97–1,05 = "sekarang". > 1,05 = retorika/target, dibuang.** Filter r inilah yang membuang sebagian besar "under 10m is free".
- **Tahap manual (`kurasi.cjs`):** konteks dibaca satu per satu. Pesan tanpa CA dari obrolan MEMEBADI diberi CA dari kartu bot/CA yang diposting ≤15 menit sebelumnya di chat yang sama (BRAIN, SATS, LCAT, CDOG, DIABLO, PUMPCAT, meme, Hoodlana). Pesan retoris, kutipan pihak ketiga yang tidak jelas, dan konfirmasi ulang dibuang.

### Contoh salah urai (dan cara aturannya menangkap)

| Teks | Masalah | Ditangkap oleh |
|---|---|---|
| `📈 1h: 335% \| ⟦5m⟧: 3.27%` (badidogbot) | timeframe dibaca 5 juta | aturan (b) |
| `0x2d8d6f4a93acd7a916a5a654ec⟦8b⟧690ba…` | potongan CA dibaca 8 miliar | aturan (a) |
| "Sy masuk di ⟦38k⟧", "Dapet dip di ⟦36k⟧" | entry masa lalu, bukan rencana | aturan (c) |
| "likuiditas $22k (di bawah ⟦$40k⟧)" | ambang likuiditas | aturan (d) |
| "optimus X account at ⟦13k⟧ followers" | jumlah follower | aturan (d) |
| "absolutely amazed you can still buy this for under ⟦20m⟧" (MC 5,8M) | valuasi retoris | r > 1,05 |
| "⟦$100M⟧ waiting room" | target | r > 1,05 |
| "if you had a second chance to buy zcat at ⟦$1m⟧" | hipotetis | manual |
| "neverbeenearly wants to buy below ⟦4M⟧" (@notcabal123) | level milik orang lain | manual (tetap diuji, ditandai) |
| "Area entri untuk DOG" (mrbadidoyo) | level ada di gambar, tidak di teks | tidak bisa diurai |
| "nunggu di 170k" (mrbadidoyo, konteks EMBER MC 22,9M) | token/level tidak cocok | manual (dibuang) |
| XP "Entry: MC $700–800K" | CA XP tidak ditemukan di DB (simbol XP ambigu) | dibuang |
| robot Keainu "AGGRESSIVE: $40-44K" saat MC(supply) 16K; CUMINU "$230-280K support" saat 249K | basis MC robot berbeda / snapshot basi | r > 1,05 → "sudah di bawah" |
| robot DIABLO "Standard: ⟦20-245K⟧" | teks aslinya $220–245K terpotong | contoh bahwa keluaran robot perlu validasi |

## 2. Metode uji

- **Harga:** lilin GMGN 15m dari (pesan − 2 jam) sampai (pesan + 8 hari), 44 token, jeda 1 detik. Harga saat pesan P0 = close lilin terakhir sebelum pesan. Level harga = P0 × r.
- **Sentuh:** low ≤ level × 1,02 dalam 7 hari sesudah pesan. Isi di level, atau di open bila celah ke bawah.
- **Sesudah sentuh (7 hari):**
  - dasar = low terendah / level;
  - puncak 24 jam / 72 jam / 7 hari = high / entry;
  - **bertahan = naik ≥ +15 % di atas level sebelum pernah low < 0,85 × level**. "ketat" = tidak pernah di bawah 0,85 selama 7 hari.
- **Hasil:** beli di level, jual semua di 1,5× / 2× / 3×, tanpa stop. Bila target tidak tercapai, keluar di close hari ke-7 atau lilin terakhir. Hasil = kelipatan × 0,97 − 1.
- **Acuan mekanis pada pesan yang sama:** limit di 0,7× dan 0,5× P0, serta "beli sekarang" (1,0×), dengan aturan keluar yang sama.
- Zona "A–B" diuji di batas atasnya (sentuhan pertama). Tangga Jewawut "5m - 4.5m - 3.5m" diuji per anak tangga.
- `*` = jendela 7 hari sesudah sentuh belum penuh (data sampai 25 Sep 19:30 WIB).

## 3. Hasil per level

Kolom: sumber | jenis (T = tunggu/entry, S = klaim support) | token | waktu (WIB) | MC saat pesan | level (r) | sentuh | dasar/level | puncak 24j/72j/7h (× entry) | bertahan | 1,5× / 2× / 3× | mek 0,7× (1,5×) | mek 0,5× (1,5×) | beli sekarang (1,5×)

| sumber | jenis | token | waktu | MC0 | level (r) | sentuh | dasar | puncak 24j/72j/7h | bertahan | 1,5×/2×/3× | mek0,7 | mek0,5 | sekarang |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mrbadidoyo | T | PUMPCAT | 09-08 01:43 | 112k | 100k (0.89) | +0.0 j | 0.02 | 1.43 / 1.43 / 1.43 | tidak | -98% / -98% / -98% | -97% | -96% | -98% |
| mrbadidoyo | T | meme | 09-09 02:42 | 25.5k | 20k–25k (0.98) | +0.0 j | 0.09 | 3.63 / 3.63 / 3.63 | ya | +46% / +94% / +191% | +46% | -83% | +46% |
| mrbadidoyo | T | SATS | 09-15 01:30 | 114.3k | 80k–90k (0.79) | +0.5 j | 0.30 | 4.32 / 4.32 / 4.32 | ya | +46% / +94% / +191% | +46% | +46% | +46% |
| mrbadidoyo | T | BRAIN | 09-15 13:17 | 447.4k | 330k–360k (0.80) | +0.2 j | 0.11 | 1.84 / 1.84 / 1.84 | ya | +46% / -86% / -86% | +46% | +46% | -88% |
| mrbadidoyo | T | LCAT | 09-18 02:33 | 34.1k | 28k–30k (0.88) | +1.4 j | 0.12 | 2.17 / 2.17 / 2.17 | tidak | +46% / +94% / -89% | +46% | -80% | +46% |
| mrbadidoyo | T | CDOG | 09-19 04:58 | 646.5k | 230k (0.36) | +3.3 j | 0.31 | 9.11 / 9.11 / 9.11 | ya | +46% / +94% / +191%* | +46% | +46% | +46% |
| mrbadidoyo | T | DIABLO | 09-22 03:48 | 281.6k | 185k–210k (0.75) | +0.4 j | 0.20 | 3.25 / 3.25 / 3.25 | tidak | +46% / +94% / +191%* | +46% | +46% | +46% |
| anggota#66f4fd | T | SATS | 09-15 02:47 | 170.1k | 80k (0.47) | +24.0 j | 0.29 | 2.06 / 3.04 / 3.04 | ya | +46% / +94% / +191% | +46% | +46% | +46% |
| anggota#d2e301 | T | Hoodlana | 09-10 00:27 | 16.9k | 6k (0.35) | +0.5 j | 0.35 | 1.38 / 1.38 / 1.38 | tidak | -66% / -66% / -66% | -83% | -76% | -88% |
| whale osaidbk | T | BTRC | 09-14 16:39 | 64.3k | 40k (0.62) | +33.8 j | 0.20 | 1.41 / 1.57 / 1.66 | ya | +46% / -79% / -79% | -82% | -74% | -80% |
| whale clover | S | RUNNER | 09-17 18:15 | 25.5k | 22k (0.86) | +3.5 j | 0.24 | 1.32 / 1.32 / 1.32 | ya | -77% / -77% / -77% | -72% | +46% | +46% |
| @tradbengal | T | PAID | 09-18 19:24 | 27.26M | 25.5M (0.94) | +0.3 j | 0.20 | 1.42 / 1.42 / 1.42 | ya | -64% / -64% / -64%* | -51% | -32% | -66% |
| @tradbengal | T | PAID | 09-19 04:48 | 32.17M | 26M–28M (0.87) | +1.9 j | 0.19 | 1.25 / 1.25 / 1.25 | ya | -65% / -65% / -65%* | -56% | -39% | -69% |
| @tradbengal | T | JEANPHIL | 09-24 23:50 | 6.23M | 4.5M (0.72) | tidak | – | – | – | – | x | x | +46% |
| @kale_abe | T | ZCAT | 09-18 20:50 | 107.95M | 100M (0.93) | +0.2 j | 0.61 | 1.25 / 1.33 / 1.33 | ya | -32% / -32% / -32%* | -10% | x | -37% |
| @kale_abe | S | ZCAT | 09-22 21:24 | 84.33M | 73M (0.87) | +4.3 j | 0.82 | 1.28 / 1.28 / 1.28 | ya | -8% / -8% / -8%* | +13% | x | -21% |
| @cellar1544720 | T | AI | 09-22 22:22 | 223.13M | 200M (0.90) | +52.9 j | 0.96 | 1.17 / 1.17 / 1.17 | ya (ketat) | +9% / +9% / +9%* | x | x | -2% |
| @boomerxbt | T | AI | 09-25 01:20 | 216.62M | 120M (0.55) | tidak | – | – | – | – | x | x | +5% |
| @sadcrissy | T | memestock | 09-22 17:25 | 2.34M | 2M (0.85) | +5.8 j | 0.84 | 1.35 / 1.35 / 1.35 | ya | +8% / +8% / +8%* | x | x | -8% |
| 985:ether_monk | T | HOOD10 | 09-18 01:01 | 1.3M | 1M (0.77) | +0.7 j | 0.21 | 1.18 / 1.18 / 1.18 | tidak | -76% / -76% / -76% | -74% | +46% | -81% |
| @notcabal123 | T | BTC | 09-12 07:08 | 9.93M | 4M (0.40) | +76.9 j | 0.68 | 1.44 / 2.22 / 2.54 | ya | +46% / +94% / +3% | +46% | +46% | -29% |
| @bobby_1111888 | S | EMBER | 09-16 22:56 | 10.55M | 8.88M (0.84) | +78.6 j | 0.96 | 1.31 / 2.38 / 2.73 | ya (ketat) | +46% / +94% / +102%* | x | x | +46% |
| @fastheadwhale | S | CYPHERCAT | 09-20 04:20 | 3.27M | 3M (0.92) | +0.2 j | 0.22 | 1.14 / 2.33 / 2.33 | tidak | +46% / +94% / -68%* | +46% | +46% | +46% |
| @xxxfomoxxx | S | baton | 09-21 05:45 | 2.4M | 2M (0.83) | +16.0 j | 0.45 | 1.28 / 1.28 / 1.28 | tidak | -14% / -14% / -14%* | +46% | +46% | -29% |
| @catecatmfs | S | PAID | 09-21 12:56 | 14.05M | 10M (0.71) | +41.6 j | 0.52 | 1.37 / 1.37 / 1.37 | ya | -5% / -5% / -5%* | -3% | +46% | -32% |
| @evilsperm | S | UBIK | 09-24 15:08 | 21.96M | 20M (0.91) | +0.6 j | 0.94 | 1.05 / 1.05 / 1.05 | tidak (ketat) | -8% / -8% / -8%* | x | x | -16% |
| @_pastlife_ | S | YOLO | 09-18 13:06 | 5.69M | 3M–5M (0.88) | +44.9 j | 0.61 | 1.46 / 1.46 / 1.46 | ya | -28% / -28% / -28%* | -9% | x | -47% |
| @riskaverse | S | FEELSGOOD | 09-21 03:25 | 7.52M | 5M (0.66) | +3.8 j | 0.39 | 2.06 / 2.06 / 2.06 | ya | +46% / +94% / -58%* | +46% | -44% | -72% |
| @0x66 | S | OTC | 09-23 10:26 | 7.87M | 6M (0.76) | +19.8 j | 0.88 | 1.16 / 1.16 / 1.16 | ya (ketat) | +10% / +10% / +10%* | +20% | x | -16% |
| @cryopalmar | S | ORDO | 09-13 16:21 | 1.31M | 1M (0.76) | +6.9 j | 0.36 | 1.26 / 1.51 / 1.51 | ya | +46% / -47% / -47% | +46% | -21% | -58% |
| @eagle_0x | S | baton | 09-13 15:51 | 10.33M | 10M (0.97) | +0.1 j | 0.14 | 1.45 / 1.45 / 1.45 | ya | -78% / -78% / -78% | +46% | +46% | -79% |
| @tendiesman | S | うさぎ | 09-12 02:34 | 5.72M | 5M (0.87) | +0.2 j | 0.25 | 1.77 / 1.77 / 1.77 | ya | +46% / -58% / -58% | +46% | +46% | +46% |
| @lucascuban | S | STRATEGY | 09-16 17:30 | 6.27M | 6M (0.96) | +1.7 j | 0.42 | 1.34 / 1.34 / 1.34 | tidak | -41% / -41% / -41% | +46% | +46% | -48% |
| @longlivethesns | S | b-money | 09-19 01:27 | 4.96M | 3.5M (0.71) | +3.3 j | 0.96 | 2.25 / 2.25 / 2.25 | ya (ketat) | +46% / +94% / +17%* | +46% | x | +46% |
| @bjiang | S | STANDARD | 09-17 00:57 | 21.39M | 15M (0.70) | tidak | – | – | – | – | x | x | -16% |
| @alaouicapital | S | UBIK | 09-18 03:18 | 22.02M | 20M (0.91) | +0.7 j | 0.79 | 1.33 / 1.33 / 1.43 | ya | -1% / -1% / -1% | x | x | -10% |
| robot badidog | T | LCAT | 09-18 02:30 | 34.1k | 28k–30k (0.88) | +1.5 j | 0.12 | 2.17 / 2.17 / 2.17 | tidak | +46% / +94% / -89% | +46% | -80% | +46% |
| robot badidog | T | ROOM | 09-18 06:07 | 221k | 195k–215k (0.97) | +0.1 j | 0.03 | 1.44 / 1.44 / 1.44 | tidak | -97% / -97% / -97% | +46% | +46% | -97% |
| robot badidog | T | ZEREBLAST | 09-17 08:26 | 326.6k | 198k–205k (0.63) | +0.1 j | 0.05 | 1.63 / 1.63 / 1.63 | tidak | -95% / -95% / -95% | -96% | -94% | -97% |
| robot badidog | T | DOG | 09-17 14:56 | 203.9k | 174k (0.85) | +0.1 j | 0.06 | 1.57 / 1.57 / 1.57 | tidak | +46% / -92% / -92% | +46% | +46% | -94% |
| robot badidog | T | CDOG | 09-19 04:56 | 646.5k | 450k–490k (0.76) | +0.1 j | 0.15 | 4.28 / 4.28 / 4.28 | ya | +46% / +94% / +191%* | +46% | +46% | +46% |
| robot badidog | T | Keainu | 09-19 12:15 | 15.9k | 40k–44k (2.76) | sudah di bawah | – | – | – | – | +46% | +46% | +46% |
| robot badidog | T | POT | 09-16 15:24 | 491.4k | 368.9k (0.75) | +2.1 j | 0.18 | 3.33 / 9.41 / 9.41 | tidak | +46% / +94% / +191% | +46% | +46% | +46% |
| robot badidog | T | RYLO | 09-16 12:04 | 50.8k | 45.6k (0.90) | +0.2 j | 0.25 | 5.49 / 5.49 / 5.49 | ya | +46% / +94% / +191% | +46% | +46% | +46% |
| robot badidog | S | BONKCAT | 09-19 01:14 | 95.9k | 73.4k–77.9k (0.81) | +0.3 j | 0.13 | 1.22 / 1.22 / 1.22 | ya | -81% / -81% / -81%* | -77% | -68% | -84% |
| robot badidog | S | CUMINU | 09-19 12:22 | 248.8k | 230k–280k (1.13) | sudah di bawah | – | – | – | – | +46% | +46% | +46% |
| robot badidog | S | SPORTS | 09-15 15:14 | 74.8k | 47k–49k (0.66) | +3.0 j | 0.07 | 1.15 / 1.15 / 1.15 | tidak | -94% / -94% / -94% | -94% | -92% | -96% |
| robot memebadi_bot | S | DIABLO | 09-22 03:42 | 281.6k | 180k–200k (0.71) | +0.3 j | 0.17 | 2.81 / 2.81 / 2.81 | tidak | +46% / +94% / -77%* | +46% | +46% | +46% |
| @lordjewawut | T | Index | 08-09 23:01 | 11.14M | 10M (0.90) | +5.0 j | 0.55 | 1.17 / 1.17 / 1.17 | ya | -34% / -34% / -34% | -16% | +46% | -45% |
| @lordjewawut | T | VEX | 08-10 20:28 | 3.25M | 2M (0.62) | +141.5 j | 0.63 | 1.18 / 1.18 / 1.18 | tidak | -5% / -5% / -5% | -16% | +18% | -45% |
| @lordjewawut | T | Index | 08-13 19:48 | 9.7M | 8.5M–9M (0.93) | +4.7 j | 0.48 | 1.09 / 1.09 / 1.09 | tidak | -32% / -32% / -32% | +14% | +46% | -35% |
| @lordjewawut | T | VEX | 08-13 19:48 | 3.65M | 3M–3.5M (0.96) | +1.2 j | 0.36 | 1.10 / 1.10 / 1.10 | tidak | -47% / -47% / -47% | -30% | +5% | -51% |
| @lordjewawut | T | PONS | 08-13 19:48 | 31.04M | 38M–40M (1.29) | sudah di bawah | – | – | – | – | +18% | x | -13% |
| @lordjewawut | T | OPTIMUS | 09-10 09:09 | 4.45M | 3.5M (0.79) | +32.9 j | 0.42 | 1.22 / 1.22 / 3.12 | ya | +46% / +94% / +191% | +46% | +46% | -41% |
| @lordjewawut | T | OPTIMUS | 09-10 09:09 | 4.45M | 2M (0.45) | +111.6 j | 0.73 | 2.78 / 5.46 / 5.46 | tidak | +46% / +94% / +191% | +46% | +46% | -41% |
| @lordjewawut | T | ARGUS | 09-16 20:17 | 26.3M | 25M (0.95) | +0.2 j | 0.42 | 1.13 / 1.13 / 1.13 | tidak | -31% / -31% / -31% | -8% | +46% | -34% |
| @lordjewawut | T | ARGUS | 09-16 20:17 | 26.3M | 20M (0.76) | +7.5 j | 0.53 | 1.15 / 1.15 / 1.15 | tidak | -15% / -15% / -15% | -8% | +46% | -34% |
| @lordjewawut | T | ARGUS | 09-16 20:17 | 26.3M | 15M (0.57) | +13.2 j | 0.70 | 1.39 / 1.46 / 1.46 | ya | +22% / +22% / +22% | -8% | +46% | -34% |

## 4. Ringkasan per sumber vs acuan mekanis

"1,5×" = rata-rata hasil posisi yang terisi (sentuh), setelah biaya 3 %, tanpa stop. Kolom mekanis dihitung pada pesan yang sama (hanya yang tersentuh).

| Kelompok | n level | diuji | tersentuh | bertahan (ketat) | dasar median | puncak 7h median | 1,5× | 2× | 3× | mek 0,7× (n) | mek 0,5× (n) | beli sekarang (n) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **MEMEBADI mrbadidoyo** | 7 | 7 | 7 | 4 (0) | 0,12 | 3,25× | **+25 %** | +41 % | +70 % | +25 % (7) | −11 % (7) | +6 % (7) |
| MEMEBADI anggota lain | 2 | 2 | 2 | 1 | 0,35 | 3,0× | −10 % | +14 % | +62 % | −19 % (2) | −15 % (2) | −21 % (2) |
| whale_ai_net anggota | 2 | 2 | 2 | 2 | 0,24 | 1,7× | −16 % | −78 % | −78 % | −77 % (2) | −14 % (2) | −17 % (2) |
| KOL X tesis: level entry | 9 | 9 | 7 | 6 (1) | 0,61 | 1,33× | −25 % | −18 % | −31 % | −29 % (5) | +5 % (4) | −27 % (9) |
| KOL X tesis: klaim support | 16 | 16 | 15 | 11 (4) | 0,52 | 1,45× | +7 % | +7 % | −19 % | **+32 % (12)** | +26 % (8) | −16 % (16) |
| Robot MEMEBADI (AI) | 12 | 10 | 10 | 3 (0) | 0,13 | 2,17× | −9 % | +1 % | −5 % | +5 % (10) | −6 % (10) | −24 % (10) |
| Lord Jewawut (acuan) | 10 | 9 | 9 | 3 (0) | 0,53 | 1,17× | −6 % | +5 % | +27 % | −2 % (6) | +34 % (6) | −42 % (6) |
| **Gabungan manusia (tanpa robot)** | 46 | 45 | 42 | – | – | – | **0,0 %** (21/42 menang) | | | +6,6 % (35) | +10,2 % (29) | −18,7 % (43) |

Per handle dengan n ≥ 2:
- mrbadidoyo 7/7 tersentuh, 4 bertahan, +25 %;
- @tradbengal 3 level, 2 tersentuh, −64 %;
- @kale_abe 2/2, −20 %;
- Jewawut 9/9, −6 %;
- robot badidog 9/9, 3 bertahan, −15 %.

Handle KOL X lain hanya punya 1 level masing-masing.

### Bacaan

- **Level hampir selalu tersentuh (42/45), median 3,5 jam sesudah pesan; 33 dari 42 dalam 24 jam.** Karena itu, "apakah level tersentuh" tidak memberi informasi. Yang menentukan adalah perilaku sesudahnya.
- **Level sering tembus dalam.** Median dasar sesudah sentuh adalah 0,12 (mrbadidoyo) dan 0,52 (support KOL X). Harga Solana mikro-kap memantul ≥1,5× lebih dulu lalu runtuh. Tanpa stop dan dengan TP 1,5× menang cepat, pola ini memberi hasil biner: +46 % atau −65…−98 %.
- **Support yang diklaim KOL X tidak bisa dipegang.** 8 dari 15 posisi berakhir negatif. Di token besar (PAID, ZCAT, UBIK ×2), keempat klaim support berakhir −1…−8 %, sedangkan "beli di 0,7×" pada token yang sama lebih baik. Klaim "floor" lebih merupakan pembelaan bag daripada informasi.
- **Robot MEMEBADI:** plan ROOM, ZEREBLAST, dan SPORTS terisi ≤3 jam sesudah plan lalu rug −94…−97 % (BONKCAT −81 %). Zona robot tidak menyaring token yang sekarat.

## 5. Sumber terbaik (n ≥ 3) dan rekomendasi

| Sumber | n | Temuan | Layak masuk paper tangga_kol? |
|---|---|---|---|
| **mrbadidoyo (MEMEBADI, manusia)** | 7 | +25 %/posisi, 6/7 menang, sama persis dengan mek 0,7× | **Ya, sebagai sumber token (paper), dengan kembaran mekanis** |
| Lord Jewawut | 9 | −6 % (1,5×), 3/9 bertahan; OPTIMUS bagus, INDEX/VEX/ARGUS 25M gagal | Tetap di paper yang sudah berjalan; jangan diperluas sebelum PAIR/MUSEBOOK genap 7 hari |
| @tradbengal | 3 | 2 tersentuh, keduanya −64 % | Tidak |
| Robot MEMEBADI | 10 | −9 %, 4 rug | Tidak (plan robot sudah punya varian BP; data ini tidak mendukung perluasan) |
| KOL X tesis lain | 1 per handle | entry −25 %, support +7 % < mekanis +32 % | Tidak, frekuensi level ke depan terlalu rendah (≈9 dalam 2 minggu) |

**Rekomendasi:**

1. **Tambahkan mrbadidoyo ke paper tangga_kol, bukan ke live.** Aturan penguraian otomatis:
   - Pengirim harus `mrbadidoyo` (badi_pesan: pengirim `anggota#ba34f5`, dm_pantau: `memebadi/mrbadidoyo`).
   - Pola: `(area entri|entry area|entri(:)?|optimal entri di|nunggu di|antri di|cari dip di)\s*(MC\s*)?\$?A(k|m)?\s*[-–]\s*\$?B(k|m)` atau satu angka.
   - Buang bila ada kata masa lalu (udah, dapet, masuk di, avg, posisiku) atau bila r > 0,97.
   - CA diambil dari CA terakhir yang diposting di chat yang sama ≤15 menit sebelumnya (kartu badidogbot/anggota#d404af/#abbf61 atau CA polos). Bila ada lebih dari satu CA berbeda dalam 15 menit, lewati pesannya. Nama ticker di teks ("SATS", "BRAIN") wajib cocok dengan simbol kartu bila disebut.
   - Level = batas atas zona. Jual semua di 1,5×. Masa berlaku 72 jam (sentuhan terjadi dalam jam, bukan hari).
   - Frekuensi: 7 level dalam ±15 hari, jadi ≈0,5 sinyal/hari.
2. **Wajib pasang kembaran mekanis.** Untuk setiap sinyal level manusia di tangga_kol (termasuk Jewawut), catat juga posisi paper "limit 0,7× harga saat pesan" pada token yang sama. Dari data ini, keunggulan level manusia atas diskon mekanis = nol. Bila setelah ±30 sinyal kembarannya tetap setara, jalur ini sebaiknya diubah menjadi "token pilihan manusia + diskon mekanis" dan penguraian angka tidak perlu dipertahankan.
3. **Jangan menambah sumber level dari tesis KOL X (fomo/copyfomo/985) atau dari robot MEMEBADI.** Keduanya sudah diuji di sini dan kalah dari acuan mekanis.
4. Sesuai aturan "jangan tambah aturan dulu", poin 1–2 adalah **usulan paper**. Hanya pemilik yang menyalakan. Saya tidak mengubah kode/config.

## 6. Kejujuran: n kecil dan bias

- **n sangat kecil.** mrbadidoyo n=7 dari 15 hari, dengan 1 kerugian −98 %. Satu rug lagi akan membuat rata-ratanya turun ke ≈+10 %. Selang kepercayaan 95 % untuk win rate 6/7 adalah ≈42–99 %.
- **Tumpang tindih:** LCAT, CDOG, dan DIABLO punya level dari mrbadidoyo dan robot sekaligus (plan robot diminta oleh mrbadidoyo). SATS dihitung dua kali (mrbadidoyo dan anggota#66f4fd). PAID muncul 3× (tradbengal ×2, catecatmfs), UBIK 2×, AI 2×, ZCAT 2×, baton 2×.
- **Bias pilih manual:** kurasi dilakukan sesudah data harga ada (meskipun hasil harga belum dilihat saat membaca konteks). Beberapa pesan ambigu dibuang: "nunggu di 170k" EMBER, "cari entri di MC550", XP tanpa CA. XP naik 5×–24× menurut anggota grup, jadi membuangnya kemungkinan merugikan mrbadidoyo.
- **Basis MC:** bila teks tidak memuat MC, mc0 = supply × harga lilin. Hasilnya bisa berbeda dari MC yang dilihat penulis (contoh: PONS supply 684M → level Jewawut 38–40M dianggap "sudah di bawah"; Keainu/CUMINU di robot).
- **Jendela belum penuh (`*`):** banyak level 18–24 Sep belum genap 7 hari. Hasil tanpa target dihitung pada close terakhir (25 Sep 19:30 WIB).
- **Lilin 15m** tidak menangkap sumbu di dalam lilin untuk urutan sentuh-lalu-target. Target (dan syarat +15 %) dihitung mulai lilin sesudah lilin sentuh. Tembus < 0,85 sudah dihitung sejak lilin sentuh (konservatif).
- **Tanpa stop dan biaya flat 3 %** mengikuti permintaan. Slippage mikro-kap Solana yang nyata bisa lebih besar.
- **Survivorship:** token yang dibicarakan manusia di grup cenderung yang sedang ramai. Hasil mekanis pada token yang sama ikut menikmati seleksi ini, jadi perbandingan manusia vs mekanis tetap adil. Perbandingan terhadap populasi token lain tidak adil.

---
## KOREKSI DIREKTUR 25 Sep 20:30 — kesimpulan Jewawut di atas SALAH (metode uji tidak sesuai cara dia)
Uji di atas memakai "jual semua 1,5× dalam 7 hari" dan "bertahan = dasar ≥ 0,85× level". Jewawut justru mengakumulasi di level,
menahan drawdown 40–60 %, menambah di dip, dan TP dengan limit tinggi berminggu-minggu (tweet: "remuk gaes", "orang sabar dapat
perkalian", "set limit TP di 1B"). Jalur harga nyata (candle GMGN 4h): PONS 39M → dasar 17,1M (0,44×) → puncak 677M (17,4×);
INDEX 8,75M → 4,3M (0,49×) → 76M (8,7×); OPTIMUS 3M → 1,5M (0,49×) → 10,9M (3,6×); VEX 3,25M → 1,3M (0,39×) → 7,4M (2,3×, dia
panen 1 Sep); ARGUS exit 20M untung ±30 %. Hasil nyata 5/5 untung. Simulasi aturan TJ (10/20/70, jual semua 3× rata-rata, tanpa
SL): ±+130 %/token sebelum biaya. Pelajaran: meniru trader = ukur dengan horizon & exit trader itu, bukan aturan exit kita.
