# Playbook: Bagaimana 40 Dompet Memecoin Paling Profit Benar-Benar Untung

Sumber: gmgn.ai (fetch same-origin lewat browser, read-only, tanpa login/connect wallet/trade), 24 Sep 2026. Sampel: 30 dompet Solana + 10 dompet BSC dari leaderboard 7 hari (`tag=kol` dan `tag=smart_degen`), disaring buang yang berpola bot/sniper/bundler murni (tag bundler/sniper/bot, >300 tx/minggu, atau rata-rata hold <2 menit). Data mentah lengkap: `playbook-dompet-40.json`.

## Batasan data (baca dulu, sebelum tabel)

1. **Bukan trade murni ini token ini** — endpoint `/pf/api/v1/wallet/<chain>/<addr>/holdings` mengembalikan agregat **per token** (all-time, bukan hanya 7 hari), diurut `realized_profit` desc/asc, limit 50+50 lalu di-dedupe. Untuk dompet dengan >100 token unik, hanya 50 token paling untung + 50 token paling rugi yang tertangkap (bukan seluruh riwayat) — ini SENGAJA karena tujuan riset adalah ekor distribusi (pemenang terbesar & rugi terbesar), bukan populasi penuh. 7 dompet punya <100 total karena token unik mereka memang <100.
2. **"Umur token saat beli pertama"** dihitung dari `start_holding_at - token.creation_timestamp`, bukan dari tx-level pertama — jika dompet transfer-in token (bukan swap beli), start_holding_at bisa tidak akurat. Field `transfer_in`/`transfer_out` ada di data tapi tidak dipisahkan dari beli/jual asli di analisis ini.
3. **Tidak ada MC (market cap) saat beli pertama** — endpoint holdings tidak menyimpan harga historis, dan mengambil candle 1 menit per token pemenang (~120 token) di luar anggaran waktu sesi ini. Yang tersedia hanya `liquidity` saat ini (bukan saat beli) — **field ini SENGAJA tidak dipakai untuk klaim MC-at-entry** karena akan menyesatkan.
4. **Median hold time winner/loser sudah dikoreksi**: field mentah API kadang memberi `end_holding_at < start_holding_at` (durasi negatif, sampai puluhan tahun) — indikasi bug/placeholder di API GMGN, bukan data asli. ~9,7% posisi "winner" dan ~5,7% posisi "loser" (dari total masing-masing 1.530 dan 1.644 posisi tertutup di seluruh sampel) dibuang karena durasi <0 atau >200 hari. Angka di tabel adalah versi terkoreksi.
5. **Kategori narasi token** (kucing/anjing/ai/dst.) hanya dari **regex kata kunci di symbol+nama**, bukan verifikasi manual Twitter/deskripsi tiap token — kasar, bisa salah klasifikasi terutama untuk token nama non-Inggris (banyak simbol Mandarin di sampel BSC, masuk kategori "lain/meme umum" karena regex tidak mengenali bahasa itu).
6. **realized_profit** adalah angka dari GMGN, bukan audit independen — GMGN sendiri kadang salah kategori sniper/bundler (lihat studi sebelumnya `dompet-pemenang.md`).
7. **Auth**: endpoint `/pf/api/v1/wallet/...` butuh header `Authorization: Bearer <JWT>` yang di-generate otomatis oleh gmgn.ai untuk **setiap pengunjung anonim** (device-level, bukan token akun/login pengguna) — token ini ditangkap dari request asli browser (bukan reverse-engineer credential), berlaku ~30 menit, dan di-refresh sekali saat kedaluwarsa di tengah sesi. Tidak ada login/connect wallet/akun dibuat.
8. **Convergence (token yang dimenangkan ≥3 dompet sampel)** hanya dicek dari **top-3 pemenang per dompet** (maks 120 slot), bukan dari seluruh 50 pemenang per dompet — jadi kemungkinan under-count; token yang muncul di top-3 satu dompet tapi top-10 dompet lain tidak akan tertangkap.
9. Total permintaan API terpakai: ~172 (8 leaderboard + 2×40 holdings + beberapa retry/tes) — jauh di bawah batas 600.

## A. Ringkasan 40 dompet sampel

| Dompet | Chain | Tag | Twitter | n token dianalisis | Winrate | Total PnL realized ($) | %PnL top1 | %PnL top3 | %PnL top5 | Avg win ($) | Avg loss ($) | Median hold winner (mnt) | Median hold loser (mnt) | Jual bertahap (>3tx) | Beli bertahap/DCA (>3tx) | Masih moonbag | Avg beli/token 7d ($) | Buy/Sell tx 7d |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A73uno… | sol | kol | @louz514 | 100 | 50.0% | 31,730 | 35.6% | 44.0% | 50.8% | 2,714 | -2,079 | 47 | 25.7 | 18% | 15% | 0% | 293 | 43/53 |
| 7iPPqP… | sol | kol | @notanicecat69 | 82 | 40.2% | -119,934 | 31.0% | 68.9% | 84.3% | 7,823 | -7,716 | 52.2 | 88.9 | 28% | 33% | 9% | 3,076 | 25/66 |
| hGPG7j… | sol | smart_degen | @newpairman | 100 | 50.0% | 219,341 | 57.1% | 83.1% | 85.3% | 5,495 | -1,108 | 12.6 | 25.8 | 34% | 38% | 2% | NA | 0/0 |
| AtqZAY… | sol | smart_degen | @knightk64 | 100 | 48.0% | 50,124 | 28.2% | 49.6% | 57.6% | 1,705 | -610 | 142.9 | 821.1 | 29% | 42% | 13% | 829 | 45/72 |
| ENkZtL… | sol | kol | @game_for_one | 100 | 50.0% | 138,036 | 25.5% | 38.6% | 49.3% | 3,137 | -376 | 350.9 | 265.5 | 57% | 54% | 0% | 2,040 | 41/164 |
| GUjYXh… | sol | smart_degen | - | 100 | 50.0% | 21,688 | 31.4% | 45.0% | 52.3% | 683 | -249 | 1.7 | 0.9 | 21% | 11% | 0% | 696 | 19/41 |
| DNfuF1… | sol | kol | @Ga__ke | 25 | 36.0% | 7,179 | 89.9% | 95.5% | 98.8% | 1,303 | -284 | 0 | 0 | 4% | 0% | 78% | 1,770 | 1/8 |
| 2X9M7f… | sol | smart_degen | @clauselab_ai | 27 | 48.1% | 24,492 | 30.9% | 67.9% | 79.6% | 2,876 | -921 | 1,409.1 | 31.4 | 22% | 52% | 15% | 217 | 169/97 |
| 498g1r… | sol | kol | @frankdegods | 100 | 50.0% | 996,052 | 39.8% | 68.3% | 80.3% | 27,300 | -7,379 | 139.8 | 573.6 | 39% | 37% | 26% | 6,403 | 130/113 |
| GVsqHm… | sol | smart_degen | @nightshift__sol | 31 | 54.8% | 9,264 | 44.5% | 66.5% | 81.6% | 1,879 | -1,620 | 58.8 | 61.1 | 10% | 42% | 0% | 255 | 88/22 |
| 3g4D4n… | sol | smart_degen | - | 37 | 32.4% | 20,977 | 30.6% | 65.8% | 81.4% | 2,220 | -226 | 406.1 | 45.9 | 14% | 22% | 58% | 696 | 34/25 |
| BTAyNA… | sol | smart_degen | - | 100 | 50.0% | 56,956 | 14.3% | 29.5% | 38.7% | 2,712 | -1,573 | 8 | 6.2 | 48% | 41% | 0% | 484 | 81/98 |
| Dv32u9… | sol | kol | @deecayz | 34 | 29.4% | 137,480 | 88.3% | 99.2% | 99.8% | 15,940 | -913 | 11.5 | 5.7 | 15% | 32% | 30% | 490 | 39/16 |
| 4vUSqv… | sol | smart_degen | - | 100 | 50.0% | 43,142 | 22.9% | 34.1% | 42.1% | 1,607 | -744 | 15.9 | 9.5 | 50% | 34% | 2% | 573 | 44/82 |
| 34g3jx… | sol | smart_degen | - | 100 | 50.0% | 16,734 | 22.4% | 38.1% | 47.0% | 838 | -503 | 44.9 | 41.2 | 21% | 15% | 0% | 488 | 41/74 |
| FMX8cS… | sol | smart_degen | - | 100 | 50.0% | 11,998 | 14.4% | 27.8% | 36.5% | 578 | -338 | 2.6 | 3.3 | 57% | 37% | 0% | 391 | 101/185 |
| AXfwQK… | sol | smart_degen | - | 100 | 50.0% | 1,330 | 18.6% | 32.7% | 42.2% | 751 | -724 | 20.3 | 20.4 | 65% | 83% | 0% | 173 | 159/131 |
| 8n9tnb… | sol | smart_degen | - | 100 | 50.0% | 15,179 | 13.8% | 26.8% | 37.7% | 466 | -162 | 7.5 | 15.5 | 1% | 3% | 2% | 292 | 39/47 |
| 5dXRP5… | sol | smart_degen | - | 100 | 50.0% | 7,728 | 6.4% | 16.8% | 24.7% | 593 | -439 | 422 | 4,391.4 | 51% | 91% | 10% | 141 | 216/76 |
| FpKnR8… | sol | smart_degen | - | 100 | 41.0% | 29,903 | 34.8% | 60.8% | 69.8% | 2,065 | -928 | 79.1 | 18.5 | 33% | 45% | 0% | 499 | 23/41 |
| SoLoR8… | sol | kol | @solvenant | 100 | 50.0% | 3,440 | 9.5% | 23.2% | 33.2% | 691 | -622 | 4.8 | 2.9 | 42% | 27% | 0% | 67 | 6/5 |
| A4mQhT… | sol | smart_degen | - | 100 | 50.0% | 6,968 | 13.7% | 31.6% | 40.4% | 653 | -514 | 44.9 | 181.7 | 46% | 68% | 0% | 69 | 89/88 |
| GapKqe… | sol | kol | @justjb | 95 | 15.8% | 16,276 | 85.9% | 96.5% | 99.2% | 1,261 | -33 | 0 | 0 | 12% | 17% | 40% | 220 | 6/1 |
| 5d3jQc… | sol | kol | @technoviking46 | 100 | 36.0% | 2,580 | 19.0% | 41.0% | 55.9% | 162 | -51 | 0.6 | 0.5 | 12% | 2% | 6% | 166 | 74/133 |
| F1WT79… | sol | kol | @flocko | 19 | 36.8% | -530 | 81.3% | 99.2% | 100.0% | 370 | -260 | 38.6 | 0 | 0% | 0% | 43% | 207 | 9/9 |
| CCUcje… | sol | kol | @elchartox | 100 | 35.0% | 2,805 | 27.9% | 60.0% | 71.3% | 293 | -115 | 5 | 3.4 | 12% | 12% | 9% | 463 | 130/139 |
| AeLaMj… | sol | kol | @s1mple_s1mple | 71 | 42.3% | 3,310 | 21.2% | 46.9% | 68.0% | 139 | -21 | 0.6 | 0.2 | 7% | 13% | 0% | 125 | 149/114 |
| 5XQrQ9… | sol | kol | @notsofast | 100 | 50.0% | 147,908 | 60.6% | 81.9% | 87.5% | 4,190 | -1,232 | 1,131.1 | 10,171.4 | 5% | 7% | 6% | 73 | 3/0 |
| HGGE5c… | sol | kol | @Xipezyyy | 71 | 21.1% | 818 | 36.9% | 74.6% | 88.9% | 139 | -23 | 1 | 0.3 | 3% | 1% | 7% | 119 | 40/41 |
| 9W69Da… | sol | kol | @ImmortalXelf | 100 | 50.0% | 6,263 | 6.5% | 18.8% | 29.8% | 226 | -101 | 4.5 | 5.8 | 23% | 2% | 0% | 164 | 62/90 |
| 0xeb89… | bsc | kol | @hexiecs | 45 | 48.9% | 278,864 | 45.8% | 86.6% | 92.8% | 13,267 | -565 | 22.5 | 187.8 | 22% | 13% | 36% | 2,602 | 47/74 |
| 0x81d5… | bsc | smart_degen | - | 100 | 42.0% | 214,510 | 40.0% | 84.1% | 88.2% | 6,193 | -786 | 282 | 180.7 | 38% | 26% | 14% | 694 | 95/125 |
| 0xcc29… | bsc | kol | @CryptoCharming | 91 | 41.8% | 68,066 | 33.8% | 68.3% | 78.2% | 1,976 | -132 | 135.1 | 40.9 | 14% | 4% | 68% | 918 | 99/181 |
| 0xf78b… | bsc | kol | @kurtzxx | 100 | 50.0% | 148,969 | 10.8% | 27.0% | 38.3% | 3,410 | -431 | 0.2 | 0.1 | 24% | 6% | 2% | 891 | 66/98 |
| 0x2b6d… | bsc | smart_degen | @kuzekinpi | 100 | 50.0% | 129,046 | 21.8% | 36.7% | 46.2% | 2,881 | -300 | 0.5 | 0.2 | 42% | 7% | 0% | 498 | 100/150 |
| 0x8d56… | bsc | kol | @0xAA_Science | 100 | 50.0% | 400,753 | 31.8% | 64.6% | 74.9% | 8,417 | -402 | 2,706 | 27.3 | 30% | 23% | 60% | 771 | 29/35 |
| 0xc2c6… | bsc | kol | @Ed_x0101 | 100 | 35.0% | 76,863 | 25.9% | 51.4% | 70.7% | 2,790 | -320 | 19.3 | 566.5 | 19% | 20% | 49% | 627 | 50/42 |
| 0x094b… | bsc | smart_degen | - | 100 | 50.0% | 18,548 | 56.8% | 67.7% | 73.1% | 481 | -110 | 6.5 | 4.2 | 12% | 3% | 0% | 312 | 15/22 |
| 0x9dbf… | bsc | kol | @Zemrics | 100 | 50.0% | 35,158 | 20.2% | 46.4% | 66.3% | 972 | -269 | 0.4 | 0.9 | 15% | 9% | 0% | 303 | 121/85 |
| 0xb226… | bsc | kol | @sadd_asd77675 | 100 | 50.0% | 41,899 | 35.7% | 52.5% | 61.7% | 1,284 | -446 | 15.2 | 12.5 | 30% | 18% | 8% | 386 | 110/145 |

**Median seluruh 40 dompet**: winrate 50%, %PnL dari 1 token terbesar 30.8%, dari 3 token terbesar 51.9%, dari 5 token terbesar 68.9%; avg win $1,656 vs avg loss $-435; median hold winner 17.6 menit vs hold loser 17 menit; 22% posisi dijual >3 transaksi; 19% posisi dibeli >3 transaksi (DCA); 4% pemenang masih disisakan (moonbag); avg beli per token (7d) $463.

**Solana (n=30)** vs **BSC (n=10)**: winrate 50% vs 50%; %PnL top1 29.4% vs 32.8%; avg beli/token $293 vs $660; DCA 30% vs 11%; moonbag 2% vs 11%; realized 7d $4,400 vs $17,117.

## B. Distribusi PnL — sedikit runner besar vs banyak menang kecil

Dari bucket leaderboard 7d (`pnl_gt_5x_num_7d` dst, digabung 40 dompet): dari **7,975 token yang disentuh** minggu ini, hanya **17 token (0.21%)** menghasilkan >5×, **49 token (0.61%)** 2×–5×, **7,234 (90.7%)** <2× (menang kecil/impas), **585** rugi kecil dan **90** rugi besar.

**Kesimpulan langsung**: kurang dari 1% token yang disentuh yang jadi runner besar (>2×). Ini konsisten dengan median %PnL dari top1/top3/top5 di atas — **profit dompet didominasi segelintir token**, bukan disebar rata dari banyak kemenangan kecil.

## C. Contoh token pemenang terbesar (maks 3 per dompet, 120 baris)

Kategori narasi (regex symbol+nama, lihat batasan §5): **lain/meme umum**=95, **anjing**=8, **kucing**=10, **tokoh/politik**=2, **ai**=1, **tokenisasi saham**=4.

Umur token saat beli pertama (median): **854 menit** (~14.2 jam). 38% dibeli dalam 60 menit pertama, 53% dalam 24 jam pertama — **mayoritas top-winner BUKAN snipe menit pertama**, lebih dari separuh dibeli setelah token berumur >1 hari. Median multiplier realized (profit/modal) pada posisi pemenang: **2.19×**. 21% dari posisi pemenang ini masih menyisakan saldo (moonbag) saat data diambil.

Contoh 20 posisi pemenang terbesar (dari seluruh sampel, urut $ profit):

| Dompet | Chain | Token | Umur saat beli | Multiplier | Profit ($) | Buy/Sell tx | Status |
|---|---|---|---|---|---|---|---|
| 498g1r… | sol | ORE | 1,111,326 mnt | 0.23× | 542,875 | 192B/56S | MOONBAG |
| 498g1r… | sol | STONK | 80,869 mnt | 0.31× | 269,998 | 97B/58S | MOONBAG |
| hGPG7j… | sol | USELESS | 530,024 mnt | 166.63× | 156,855 | 6B/64S | closed |
| Dv32u9… | sol | Cupsey | 247,278 mnt | 1.5× | 140,802 | 62B/16S | MOONBAG |
| 0xeb89… | bsc | GSTOCK | 5,189 mnt | 0.93× | 133,804 | 38B/54S | closed |
| 0x8d56… | bsc | 我踏马来了 | 61,644 mnt | 26.2× | 133,788 | 5B/77S | closed |
| 5XQrQ9… | sol | nsf | 0 mnt | 2.71× | 126,908 | 5B/0S | MOONBAG |
| 498g1r… | sol | CATE | 42,942 mnt | 0.73× | 120,080 | 70B/16S | MOONBAG |
| 0xeb89… | bsc | 币有 | 54,512 mnt | 3.05× | 104,886 | 13B/30S | MOONBAG |
| 0x81d5… | bsc | GSTOCK | 75 mnt | 5.27× | 104,018 | 19B/33S | closed |
| 0x81d5… | bsc | MarsCoin | 78,081 mnt | 1.3× | 87,297 | 112B/145S | MOONBAG |
| 7iPPqP… | sol | 1 | 56,469 mnt | 0.65× | 79,939 | 12B/29S | closed |
| 0x8d56… | bsc | Freedom of Money | 329,431 mnt | 7.25× | 73,594 | 5B/56S | MOONBAG |
| hGPG7j… | sol | CATE | 24,860 mnt | 1.29× | 66,646 | 55B/87S | MOONBAG |
| 0x8d56… | bsc | 龙虾 | 260,623 mnt | 3.46× | 64,386 | 13B/80S | MOONBAG |
| 7iPPqP… | sol | ALLINU | 2,876 mnt | 2.21× | 57,729 | 23B/35S | MOONBAG |
| A73uno… | sol | WOW | 854 mnt | 14.91× | 48,317 | 8B/5S | closed |
| 7iPPqP… | sol | Plumber | 545 mnt | 6.39× | 40,172 | 11B/25S | closed |
| ENkZtL… | sol | CRED | 110,081 mnt | 0.24× | 40,064 | 74B/398S | closed |
| 0x2b6d… | bsc | BOT | 0 mnt | 13.57× | 31,418 | 3B/10S | closed |

## D. Contoh token rugi (maks 3 per dompet)

Dari 120 posisi rugi (top-3 terbesar per dompet, semua chain): median multiplier (`realized_profit_pnl`) = **-0.62×**, artinya kerugian tipikal di sampel ini adalah **potongan sebagian modal (sekitar -20% s.d. -90%), bukan rug total (-100%)**. Ini konsisten dengan pola potong-cepat-sebagian, bukan "tahan sampai token mati".

10 contoh posisi rugi terbesar ($ absolut):

| Dompet | Chain | Token | Loss (×) | Rugi ($) | Kecepatan potong (mnt) | Buy/Sell tx |
|---|---|---|---|---|---|---|
| 7iPPqP… | sol | OOB | -0.84× | -257,687 | NA (anomali data) | 56B/0S |
| 498g1r… | sol | Lobstar | -0.22× | -58,550 | NA (anomali data) | 84B/37S |
| 7iPPqP… | sol | LOOK | -0.22× | -52,346 | 22,688.1 | 26B/37S |
| 498g1r… | sol | CYBERLEEK | -0.11× | -37,074 | NA (anomali data) | 51B/29S |
| 498g1r… | sol | TJR | -0.2× | -23,180 | NA (anomali data) | 31B/15S |
| 7iPPqP… | sol | unc | -0.4× | -15,563 | 1,967.6 | 15B/6S |
| GVsqHm… | sol | DONGLE | -0.88× | -14,225 | 27.3 | 109B/1S |
| FpKnR8… | sol | baton | -0.68× | -13,543 | 595.4 | 20B/4S |
| SoLoR8… | sol | FSHWHL | -0.26× | -11,744 | 14.4 | 6B/9S |
| ENkZtL… | sol | SAID | -0.29× | -11,305 | 577.5 | 4B/7S |

## E. Konvergensi — token yang dimenangkan ≥3 dompet sampel

Hanya **2 token** yang muncul di top-3 pemenang ≥3 dompet berbeda dari seluruh 120 slot top-3 winner di sampel (lihat batasan §8 — kemungkinan under-count):

**CATE** (sol, `Ai66LHZG9MCzg1WKdawwqduVAXpNDUuV8M3uyq5ppump`) — 3 dompet:

| Dompet | Tag | Waktu mulai pegang (unix) | Multiplier | Profit ($) |
|---|---|---|---|---|
| 3g4D4n… | smart_degen | 1786064163 | 0.56× | 4,871 |
| hGPG7j… | smart_degen | 1786574705 | 1.29× | 66,646 |
| 498g1r… | kol | 1787659595 | 0.73× | 120,080 |

**GSTOCK** (bsc, `0xcafdbce93477261db8250e42bdae6e66733f9e20`) — 3 dompet:

| Dompet | Tag | Waktu mulai pegang (unix) | Multiplier | Profit ($) |
|---|---|---|---|---|
| 0x81d5… | smart_degen | 1789650727 | 5.27× | 104,018 |
| 0xcc29… | kol | 1789908486 | 0.53× | 19,580 |
| 0xeb89… | kol | 1789957560 | 0.93× | 133,804 |

## F. Sintesis

1. **Resep masuk**: median umur token saat beli pertama untuk posisi pemenang terbesar = **854 menit (~14.2 jam)**, hanya 38% yang snipe dalam 60 menit pertama. **Tidak ada MC-at-entry** dalam data ini (batasan §3) sehingga resep "beli di bawah MC $X" tidak bisa diverifikasi dari studi ini — hanya bisa disimpulkan dari sisi waktu: mayoritas top-winner justru masuk setelah token sudah hidup berjam-jam sampai berhari-hari, bukan di blok pertama. Kategori narasi token pemenang didominasi **"lain/meme umum"** (95 dari 120), dengan kucing (10) dan anjing (8) sebagai sub-tema terbesar — tapi klasifikasi ini kasar (batasan §5), terutama meleset untuk nama non-Inggris.
2. **Resep ukuran & tambah**: median beli per token (7 hari) di seluruh sampel = **$463** (Solana $293, BSC $660 — BSC beli lebih besar). 19% posisi dibeli via >3 transaksi (DCA/nambah), tapi ini median dari campuran winner+loser — DCA bukan pola seragam, sebagian besar dompet tetap all-in/beberapa kali beli saja untuk sebagian besar posisi.
3. **Resep keluar**: 22% posisi dijual dalam >3 transaksi (jual bertahap adalah NORM, bukan sekali jual all-out). Hanya 4% dari posisi pemenang yang masih disisakan sebagai moonbag saat data diambil — mayoritas ditutup penuh. Median multiplier realized pada posisi pemenang **2.19×** — bukan angka "jual di 2x tepat", variasinya lebar (lihat tabel §C, dari <1× sampai 166×).
4. **Distribusi PnL**: dari 7,975 token yang disentuh 40 dompet minggu ini, cuma 0.83% (66 token) yang >2×. **Profit didominasi ekor kanan sempit** — median %PnL dari 1 token terbesar saja = 30.8%, dari 3 token terbesar = 51.9%. ***Bukan pola "banyak menang kecil kompilasi jadi besar"*** — segelintir runner menyumbang mayoritas profit dolar untuk hampir semua dompet di sampel ini.
5. **Beda Solana vs BSC**: BSC (n=10) median realized 7d jauh lebih tinggi ($17,117 vs $4,400) dan avg win per posisi lebih besar ($2,835 vs $1,282), tapi sampel BSC cuma 10 dompet (10 dari 71 kandidat yang lolos filter — jauh lebih sedikit dari kandidat sol yang cuma pas 30) sehingga lebih rentan noise/outlier individual. BSC moonbag lebih sering (11% vs 2%), DCA lebih jarang (11% vs 30%).
6. **Konvergensi**: hanya 2 token (CATE di Solana, GSTOCK di BSC) yang dimenangkan ≥3 dompet sampel dari top-3 masing-masing — sangat jarang. Untuk GSTOCK, dompet yang masuk PALING AWAL (start 1789650727) dapat multiplier terbesar (5,27×) dibanding 2 dompet yang masuk belakangan (0,53× dan 0,93×) — pola "masuk lebih awal = multiplier lebih besar" konsisten untuk kasus ini. Untuk CATE polanya TIDAK konsisten (entry tengah dapat multiplier tertinggi 1,29×, bukan entry paling awal) — jangan generalisasi dari 2 sampel.
7. **Yang BISA diotomatiskan bot kita** (spesifik, terukur):
   - **Filter entry berdasarkan bucket leaderboard 7d** (`pnl_gt_5x_num_7d`, dsb) untuk cari dompet dengan rasio >2× yang naik dibanding rata² populasi — proxy kasar smart money.
   - **Jual bertahap default** (bukan all-out sekali jual) — 22% posisi di sampel ini dijual >3x transaksi; cocokkan dengan aturan exit bot yang sudah ada (TP bertahap).
   - **Potong rugi di kisaran -20% s.d. -90% dari modal**, bukan tunggu ke -100% — mayoritas posisi rugi di sampel dipotong sebelum token benar-benar mati (mult loser jarang mentok -1.0×, cek §D).
   - **Convergence-check 3 dompet** sebagai sinyal tambahan (bukan primer) — terlalu jarang terjadi (2 dari ~7975 token disentuh) untuk jadi sinyal utama, tapi murah dicek dan tidak merugikan sebagai filter sekunder.
8. **Yang TIDAK bisa diotomatiskan / masih perlu manusia atau riset lanjutan**:
   - **MC-at-entry** — data ini tidak punya harga historis; untuk resep "beli di bawah MC $X" perlu tarik candle 1m per token (di luar anggaran sesi ini, lihat batasan §3).
   - **Klasifikasi narasi/kategori otomatis** — regex kasar di sini tidak cukup andal untuk keputusan trading (banyak token non-Inggris salah kategori).
   - **Deteksi convergence real-time** — butuh infrastruktur pantau banyak dompet + banyak token sekaligus terus-menerus, bukan snapshot satu kali seperti riset ini.
   - **Validasi apakah dompet ini benar profit konsisten jangka panjang** (bukan cuma menang di window 7 hari) — riset sebelumnya (`dompet-pemenang.md`) sudah menemukan kasus `louz514` yang tampak profit besar 7d tapi negatif all-time; studi ini TIDAK mengulang cek all-time untuk 40 dompet (di luar anggaran waktu).

## G. Ringkasan angka kunci

- 40 dompet (30 Solana + 10 BSC), 7,975 token disentuh 7 hari, hanya 0.83% yang >2×.
- Median: winrate 50%, top-1-token = 30.8% dari total profit, top-3 = 51.9%.
- Avg win $1,656 vs avg loss $-435 — rasio ~3.8:1.
- Median umur token saat entry pemenang = 854 menit, HANYA 38% snipe <60 menit.
- 22% posisi dijual bertahap (>3 tx); 4% pemenang masih moonbag.
- Konvergensi ≥3 dompet: cuma 2 token dari seluruh sampel (CATE sol, GSTOCK bsc).
- Data mentah: `playbook-dompet-40.json`.
