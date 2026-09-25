# Verifikasi maju CONVICTION (paper vs backtest) — 25 Sep 2026

Data ditarik 25 Sep 2026 18:28 WIB dari server (DB `hunter.db` dibuka readonly, `nice -n19`, dua kali ekspor ke `/tmp` lalu dihapus; tidak ada tulis DB, restart, atau ubah config). Analisis di laptop; skrip di scratchpad sesi (`scratchpad/riset-conv/*.cjs`), tidak ditaruh di repo.

## Ringkasan (baca ini dulu)

1. **Hasil maju sejauh ini BUKAN bukti gagal, juga bukan bukti berhasil.** Semua grup conv_* berada di dalam rentang 90 % backtest pada umur posisi yang sama (persentil 7–67). Posisi baru berumur 0–22 jam, sementara separuh kemenangan E3 di backtest baru datang sesudah 33 jam dan 36 % sesudah 48 jam.
2. **conv_tangga_t1 bukan kembaran K3.** Grup ini tanpa saringan chain (`chains: null`), jadi 5 dari 9 posisinya Robinhood (K3 = Solana saja). Hasilnya sekarang **+0,2 %** (kotor), bukan negatif.
3. **Temuan terbesar: populasi paper ≠ populasi backtest karena kartu ulang.** Backtest K3 menghitung SETIAP kartu (termasuk kartu ke-2, ke-3 … untuk token yang sama) sebagai posisi baru. Paper hanya mencatat **kartu pertama per token per grup** (`UNIQUE(grup, chain, ca)` di `catatCaUji`), dan live CV juga "maks satu beli per token selamanya". Di backtest Solana: kartu pertama per token T1 **+8,4 %** (n 188, CI90 klaster-token [−1,2; +18,1], tidak signifikan), sedangkan kartu ke-3+ **+49,8 %** (n 144 tetapi hanya 32 token). **Angka +22 % tidak berlaku untuk cara paper/live mencatat.** Harapan yang benar untuk paper/live sekarang ≈ +8 % kotor, dan ≈ +0 s/d +6 % dengan isi realistis.
4. **Slot rekening 10 membuat paper mandek.** Grup conv_kartu* penuh sejak 25 Sep 05:02 (6 kartu sesudahnya `tidak_terisi`), conv_tangga_t1 penuh 10/10 sejak 25 Sep 18:21. Posisi T1/E3 tanpa SL bisa terbuka 7 hari, jadi n akan beku di ±10 selama berhari-hari, dan sampelnya = 10 kartu pertama (7 dari 10 Robinhood di conv_kartu*).
5. **Isi tangga di backtest optimis.** Level turun diisi di harga snapshot yang sudah menembus level (bonus gap-down, tanpa latensi). Dengan isi tertunda satu snapshot, K3 turun dari +22,0 % ke **+14,7 %**; bila membayar harga level, ke +16,2 %. Robinhood T1 jadi −6,9 %.
6. **Mesin paper sendiri benar.** Simulasi ulang dengan logika `ujiKertas.ts` di atas snapshot yang sama menghasilkan `hasil_x` yang identik untuk conv_kartu*, conv_tangga_t1, dan conv_kartu_m3 (selisih 0). Generator kartu backtest juga identik dengan produksi: 40/40 kartu produksi punya padanan backtest pada menit yang sama (jeda 1–10 detik).

## 1. Daftar kartu conviction sejak paper hidup

40 kartu produksi (`buku_call` sumber `conviction`) sejak 23 Sep 20:04 WIB; paper conv_kartu* mulai 24 Sep 20:44, conv_tangga_t1 mulai 25 Sep 03:57. Kolom "puncak" dan "akhir" = kelipatan harga dari snapshot `token_snapshots` terhadap harga masuk paper (atau snapshot pertama ≥ +2 mnt bila kartu tidak masuk paper), dibatasi 7 hari. Status grup: k15 = conv_kartu, k2 = conv_kartu2x, k3 = conv_kartu3x, sm = conv_kartu3x_semua, tk = conv_kartu3x_tk, ml = conv_kartu3x_malam, 18 = conv_kartu3x_1804, m3 = conv_kartu_m3, t1 = conv_tangga_t1; angka = `hasil_x − 1` (kotor, nilai per modal penuh); TT = `tidak_terisi` (slot penuh).

| Waktu WIB | Chain | CA | Simbol | MC kartu | Pemicu | Harga masuk paper | Puncak | Akhir | Status paper |
|---|---|---|---|---|---|---|---|---|---|
| 09-23 20:04 | SOL | `4MMQY9bwkxxTtsK3W227Q5ABT6yFY8Pmn9Ze7wmAXKY8` | ALLINU | 7.99M | averaging | – | 1.25× | 0.87× | (sebelum paper) |
| 09-23 21:23 | SOL | `DvdmEnztCmXwBnAbedD48XVGZJSxq31zNvnyftXdpump` | pill | 1.35M | kolBagus | – | 2.00× | 1.57× | (sebelum paper) |
| 09-23 21:25 | SOL | `CgxXsJnDszZ4E2mhrXU4tQBKrwSk138o7PVgtCkJDDPC` | ⠁⠏⠑ | 297k | averaging | – | 1.09× | 0.12× | (sebelum paper) |
| 09-23 22:59 | SOL | `c4AtfqMRbC9FuHtVEHDhCm453tytU9E34MXXrp6bLuf` | BLUF | 413k | konfluensi | – | 1.35× | 0.17× | (sebelum paper) |
| 09-23 23:32 | RH | `0x83a49b808f8d5e02cb2931cd2352988f498e5ba3` | Agrippa | 4.34M | kolBagus | – | 3.26× | 2.55× | (sebelum paper) |
| 09-24 00:37 | RH | `0x83a49b808f8d5e02cb2931cd2352988f498e5ba3` | Agrippa | 5.61M | konfluensi | – | 2.75× | 2.15× | (sebelum paper) |
| 09-24 00:46 | SOL | `FvhorDts9M8uJekzs3pBcYUPUjWtCTrGLhdv3ADHyeRY` | LinkedInu | 781k | averaging | – | 2.25× | 0.90× | (sebelum paper) |
| 09-24 00:48 | RH | `0x83a49b808f8d5e02cb2931cd2352988f498e5ba3` | Agrippa | 5.64M | konfluensi | – | 2.45× | 1.92× | (sebelum paper) |
| 09-24 01:45 | SOL | `DEW9dSN6QpWyNthphCpMmAbZP1Q4cEKR9xQXAri98WDP` | SI | 3.91M | konfluensi | – | 3.20× | 1.62× | (sebelum paper) |
| 09-24 04:47 | SOL | `AotFYJVM4hFQS97MWq6c2KoDgDYWFDCxLF9i8ZCfABPt` | SALLY | 101k | averaging | – | 1.00× | 0.55× | (sebelum paper) |
| 09-24 06:16 | RH | `0xcd0b3b43d8632ce600a13e4519754c138998a93c` | JOLLY | 713k | konfluensi | – | 7.63× | 3.29× | (sebelum paper) |
| 09-24 06:21 | SOL | `DEW9dSN6QpWyNthphCpMmAbZP1Q4cEKR9xQXAri98WDP` | SI | 8.08M | konfluensi | – | 1.43× | 0.72× | (sebelum paper) |
| 09-24 07:13 | RH | `0x1da81ca017949efbe07972776580d04592ba9b63` | QUANTA | 814k | konfluensi | – | 1.27× | 0.70× | (sebelum paper) |
| 09-24 07:25 | SOL | `BHS8LHW11NKxzxyCtqz9NJbTkh3h94WqeMVYgTY5pump` | YOYO | 394k | averaging | – | 1.04× | 0.90× | (sebelum paper) |
| 09-24 07:28 | SOL | `CB1YQfUzgsnaCd93cZLdiX1uASW7utWBaYMUsvcwNUBV` | LOOM | 863k | averaging | – | 1.52× | 1.39× | (sebelum paper) |
| 09-24 08:17 | SOL | `AyYNfPtftg2zDP4ZbgcoQMggQtwLh4zpfVVmUJs2thto` | Tilcayo | 871k | averaging | – | 1.29× | 0.79× | (sebelum paper) |
| 09-24 08:33 | RH | `0x14234588ebf2e8cdd8e95baa518bca3ba29a1e18` | LILY | 109k | konfluensi | – | 1.53× | 0.23× | (sebelum paper) |
| 09-24 11:02 | RH | `0x21bed5462749227f1b83f654daeb6e44d5ea1cd6` | MuseNews | 120k | konfluensi | – | 1.21× | 0.73× | (sebelum paper) |
| 09-24 13:38 | SOL | `BHS8LHW11NKxzxyCtqz9NJbTkh3h94WqeMVYgTY5pump` | YOYO | 318k | averaging | – | 1.30× | 1.15× | (sebelum paper) |
| 09-24 13:44 | SOL | `CTMV7yXV1mpucM7svPEtmVFBB8g6hqHGVPczmbYrj9Jb` | URANUS | 407k | averaging | – | 1.05× | 0.63× | (sebelum paper) |
| 09-24 20:44 | SOL | `5TPNaSi63HSfEHwVSBL2STi7yTPwgtedeXCowjnYHVG5` | LEEROY | 470k | kolBagus | 0.0003715 | 1.65× | 0.53× | k15:+2% sm:-47% k3:-47% k2:-47% |
| 09-24 21:09 | SOL | `Hdky1Lz84WL7cPWVk7StFWrXVXvdXwPrAcfjJoUrpump` | ROBUX | 347k | kolBagus | 0.0003284 | 1.46× | 0.28× | k15:-72% sm:-72% k3:-72% k2:-72% tk:-72% |
| 09-25 00:11 | RH | `0x0271cc806b4bd0282abf8beb1dcb0e797fec2293` | LITE | 179k | konfluensi | 0.0001856 | 1.54× | 1.01× | k2:+9% sm:+8% k15:+30% k3:+7% |
| 09-25 00:12 | RH | `0x116620828fa088597d13239079175507d426110d` | 0m0 | 152k | konfluensi | 0.0001542 | 1.24× | 0.12× | sm:-88% k15:-88% k2:-88% k3:-87% |
| 09-25 01:21 | SOL | `AouqdqhCsKb1x5Ngw5PktSonaWnxb9UiBF3QzBdvtMH` | JOLLY | 466k | konfluensi | 0.0004729 | 1.43× | 0.10× | k15:-90% k2:-91% k3:-91% ml:-91% sm:-91% 18:-91% m3:-91% |
| 09-25 01:35 | RH | `0xcd0b3b43d8632ce600a13e4519754c138998a93c` | JOLLY | 1.25M | konfluensi | 0.001300 | 2.93× | 1.26× | k15:+42% k2:+67% k3:+34% sm:tutup |
| 09-25 01:40 | RH | `0x50d812299221bc2bdc72ae9f27c5129c1c6c1e18` | JOLLY | 338k | konfluensi | 0.0003385 | 1.78× | 0.32× | k15:-9% k3:-69% sm:-70% k2:-69% |
| 09-25 03:06 | RH | `0xcd0b3b43d8632ce600a13e4519754c138998a93c` | JOLLY | 1.76M | konfluensi | 0.001720 | 2.21× | 0.95× | tk:+1% |
| 09-25 03:57 | RH | `0x2e8c31162b855a2ffa90f6f8634643ad6f111e18` | AI | 221.97M | konfluensi | 0.2239 | – | – | k15:+9% k2:+9% k3:+9% sm:+9% t1:+1% |
| 09-25 04:02 | RH | `0x83a49b808f8d5e02cb2931cd2352988f498e5ba3` | Agrippa | 10.00M | konfluensi | 0.0001000 | 1.44× | 1.13× | k2:+37% t1:+4% k15:+37% k3:+37% sm:+37% tk:+37% |
| 09-25 04:10 | RH | `0xcd0b3b43d8632ce600a13e4519754c138998a93c` | JOLLY | 3.04M | konfluensi | 0.003127 | 1.22× | 0.53× | t1:+2% |
| 09-25 04:13 | RH | `0xcd0b3b43d8632ce600a13e4519754c138998a93c` | JOLLY | 3.35M | konfluensi | 0.003127 | 1.22× | 0.53× | CA sudah tercatat di semua grup → tidak dicatat |
| 09-25 05:02 | RH | `0xc60ba256b44334a0cd2c7242e98b88f031abb006` | V4 | 1.67M | konfluensi | 0.001603 | 1.22× | 0.58× | k15:-42% k2:-41% k3:-41% sm:-42% t1:-5% |
| 09-25 09:57 | SOL | `AyYNfPtftg2zDP4ZbgcoQMggQtwLh4zpfVVmUJs2thto` | Tilcayo | 743k | averaging | 0.0007616 | 1.00× | 0.94× | k15:TT k2:TT sm:-7% m3:-7% k3:TT t1:-1% |
| 09-25 11:20 | SOL | `39HqgQ18g9R33sUfKq1TjX4sbKrgTb4YntnBCFhURJvy` | MONEROCHAN | 446k | averaging | 0.0004492 | 1.07× | 0.78× | m3:-13% k15:TT sm:TT k2:TT t1:-1% k3:TT |
| 09-25 11:53 | RH | `0xcd0b3b43d8632ce600a13e4519754c138998a93c` | JOLLY | 2.13M | konfluensi | – | 1.12× | 0.87× | CA sudah tercatat → tidak dicatat |
| 09-25 11:57 | RH | `0x91a2dae9699f0b82540b5886b0d8759c22820ba3` | musebook | 18.55M | konfluensi | 0.0001909 | 0.98× | 0.80× | k15:TT k2:TT sm:TT t1:-1% tk:-16% k3:TT |
| 09-25 13:57 | SOL | `8k4sBtEeK4pf26noKqApv8NBTnuSJcbdwpKYknk5PbAA` | CALI | 2.34M | kolBagus | 0.002360 | 1.21× | 1.12× | k2:TT k3:TT tk:+13% sm:TT m3:+13% t1:+1% k15:TT |
| 09-25 16:27 | SOL | `fvHLJUwsynVHJrssbZ8MLNyku9jt2izUspbBD4Spump` | FLEX | 933k | kolBagus | 0.0009673 | 1.36× | 1.25× | k15:TT m3:+22% t1:+2% sm:TT k2:TT k3:TT tk:+43% |
| 09-25 18:21 | SOL | `HtTYHz1Kf3rrQo6AqDLmss7gq5WrkWAaXn3tupUZbonk` | KORI | 3.60M | kolBagus | 0.003601 | 1.01× | 1.01× | k15:TT m3:baru t1:baru k2:TT k3:TT sm:TT 18:baru |

Catatan tabel:
- Pemicu dan waktu kartu produksi **identik** dengan generator backtest (`bt-gabungan.cjs`, disalin persis): 40/40 kartu produksi punya padanan backtest (jeda 1–10 detik, satu 77 detik). Tidak ada bug pemicu.
- Sejak 23 Sep 19:04 backtest menghasilkan **71 kejadian kartu (47 Solana, 24 Robinhood)**, produksi mengirim **40 (21 Solana, 19 Robinhood)**. Selisih 31 berasal dari: saringan GMGN (penolakan tercatat di kv: 23 Sep 1, 24 Sep 12, 25 Sep 7 — terutama bot/degen dan "global fee" new pair Solana, lalu top-10 dan honeypot), cache tolak 6 jam per token, dan `/mute` pemilik (ALLINU 25 Sep 06:17, Agrippa 25 Sep 11:18). Backtest tidak pernah menilai populasi yang sudah disaring ini.
- Paper hanya mencatat **kartu pertama per token per grup**. JOLLY RH (`0xcd0b3b…`) mendapat 6 kartu; conv_kartu* mencatat kartu 01:35, conv_kartu3x_tk kartu 03:06, conv_tangga_t1 kartu 04:10; kartu 04:13 dan 11:53 tidak dicatat grup mana pun.
- AI (`0x2e8c31…`, MC $222 juta) tidak punya snapshot sesudah kartu; paper menilainya dari lilin GMGN cadangan.

Ringkasan per grup (paper, `hasil_x` kotor per modal penuh, status 25 Sep 18:28 WIB):

| Grup | Aturan | Tercatat | Dinilai (Sol/RH) | tidak_terisi | Selesai | Rata-rata | Median | Menang |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| conv_kartu | 50 % @1,5× + 50 % moonbag 14× | 16 | 10 (3/7) | 6 | 0 | −18 % | +2 % | 5 |
| conv_kartu2x | 50 % @2× + moonbag 14× | 16 | 10 (3/7) | 6 | 0 | −29 % | −41 % | 4 |
| conv_kartu3x | 50 % @3× + moonbag 14× | 16 | 10 (3/7) | 6 | 0 | −32 % | −41 % | 4 |
| conv_kartu3x_semua | jual semua @3× (= FULL/E3, 7 hari) | 16 | 11 (4/7) | 5 | 1 | −15 % | −42 % | 4 |
| conv_kartu3x_tk | 50 % @3× + moonbag, naik 1 jam ≤ 50 % | 6 | 6 (3/3) | 0 | 0 | +1 % | +13 % | 4 |
| conv_kartu3x_malam | jual semua @3×, Sol, 21–07 WIB | 1 | 1 (1/0) | 0 | 0 | −91 % | −91 % | 0 |
| conv_kartu3x_1804 | jual semua @3×, Sol, 18–04 WIB | 2 | 1 (1/0) | 0 | 0 | −91 % | −91 % | 0 |
| conv_kartu_m3 | 1/3 @3×, 1/3 @10×, trailing 50 %, Sol, 21 hari | 6 | 5 (5/0) | 0 | 0 | −15 % | −7 % | 2 |
| conv_tangga_t1 | T1 10/20/70 + E3, **semua chain**, 7 hari | 10 | 9 (4/5) | 0 | 0 | **+0 %** | +1 % | 5 |
| conv_a | beli pertama KOL Sol (sampel 1/3), jual semua 2× | 29 | 11 (11/0) | 18 | 2 | −47 % | −81 % | 2 |
| conv_f | averaging Sol beli ke-4+, jual semua 2× | 6 | 6 (6/0) | 0 | 0 | −12 % | −4 % | 1 |

conv_a berhenti menerima posisi sejak 25 Sep 06:17 karena batas rugi rekening (ekuitas $19,34 < $25).

## 2. Kesesuaian paper vs backtest

### 2a. Reproduksi backtest

Generator kartu + simulasi `simulasiTanggaE3` disalin persis dari `bt-gabungan.cjs`, data dipotong di waktu jalan aslinya (24 Sep 20:35 UTC): **K3 = +22,0 %, n 404, median −0,3 %, menang 47,8 %** — identik dengan HASIL-GABUNGAN.md. K1 +14,7 %, K5 +9,7 %, K6 +1,0 %, K0 +0,7 % juga identik. Jadi semua angka di bawah memakai mesin yang sama.

### 2b. Perbedaan populasi dan mekanika

| # | Aspek | Backtest K3 | Paper / live CV | Dampak terukur |
|---|---|---|---|---|
| 1 | **Kartu ulang** | setiap kartu = posisi baru (404 posisi dari 188 token) | satu baris per token per grup (`UNIQUE(grup,chain,ca)`); live CV "maks satu beli per token selamanya" | **Besar.** Solana kartu ke-1 +8,4 % vs semua +22,0 % (lihat 2c) |
| 2 | **Chain** | Solana saja | conv_tangga_t1 `chains: null` → Robinhood ikut (5/9) | K5 campur = +9,7 %; K6 Robinhood +1,0 % (tidak signifikan) |
| 3 | **Slot rekening** | tanpa batas | `maksSlot 10`, `batasRugiUsd 25`; T1 memakai satu slot penuh walau baru 10 % modal terpakai | **Besar untuk validitas**: sampel = 10 kartu pertama lalu `tidak_terisi`; conv_kartu* 7/10 Robinhood |
| 4 | Saringan GMGN, mute, cache tolak | tidak ada | ada | produksi 40 dari 71 kejadian (Solana 21/47). Maju: Solana yang tidak lolos jadi kartu −6,1 % vs produksi −10,4 % (n 25 vs 21) — belum ada bukti saringan membantu |
| 5 | Horizon | 21 hari | 7 hari (`masukTangga` memakai `TUJUH_HARI`) | kecil: Solana +20,6 % → +19,4 % (data s/d sekarang); 16 dari 144 E3 terjadi sesudah hari ke-7 |
| 6 | Harga masuk | snapshot pertama ≥ +2 mnt | harga GMGN saat kartu (atau snapshot ≤ 10 mnt sebelum) | tanpa bias: median rasio paper/backtest 1,000 (n 115), sebaran ±20 % per token |
| 7 | Jalur harga | `saringPath` (buang lonjakan 1-snapshot, konfirmasi 2 snapshot, likuiditas) | snapshot mentah / lilin GMGN | kecil; tidak ada kasus beda di data maju |
| 8 | Token mati | nilai 0 (diam > 24 j & < 5 % rata-rata) | mark-to-last | kecil |
| 9 | Biaya | bersih (0,9875² + $0,002/tx) | `hasil_x` kotor (rekening memakai nilai bersih) | ≈ −2,5 pp |
| 10 | **Harga isi level turun** | harga snapshot yang sudah menembus level (bonus gap-down, tanpa latensi) | sama persis | bias model yang juga akan mengenai live: K3 +22,0 % → +14,7 % bila isi di snapshot berikutnya, +16,2 % bila membayar harga level; Robinhood T1 → −6,9 % |
| 11 | Exit conv_kartu/2x/3x | HASIL.md menguji "jual semua 1,5×", "separuh 2× + trailing −40 %", "jual semua 3×" | 50 % di TP + 50 % moonbag 14× | tiga grup ini **tidak punya dasar backtest**; hanya conv_kartu3x_semua yang setara FULL/E3 |
| 12 | Jam malam | K2/K4 = 18–07 WIB | malam 21–07, 1804 18–04 | tidak identik; lagi pula K4 vs K3 tidak beda nyata (+0,4 pp, CI90 [−17,6; +19,7]) |
| 13 | Pelaporan | – | `puncak_x` tidak diisi untuk grup masukTangga (selalu null) | kosmetik |
| 14 | Beban GMGN | – | tiap grup tanpa `tanpaSaringan` memanggil 4 endpoint GMGN per kartu; 9 grup = hingga 36 panggilan untuk kartu yang sudah lolos saringan conviction | efisiensi, bukan hasil |

Mesin paper sendiri sudah benar: simulasi ulang `jalankanExit`/`jalankanMasukTangga`/`jalankanTangga` di atas snapshot yang sama menghasilkan `hasil_x` identik untuk semua baris conv_kartu*, conv_tangga_t1, conv_kartu_m3 (selisih 0). Beda hanya di baris conv_a/conv_f lama (dulu dinilai dari lilin GMGN) dan AI (lilin GMGN cadangan). Penilaian basi sudah hilang (dinilai terakhir ≤ 35 mnt).

### 2c. Kartu ulang — dari mana +22 % berasal (Solana, backtest, T1/E3 bersih)

| Urutan kartu per token | n posisi | n token | T1/E3 | FULL/E3 | CI90 klaster-token (T1) | Paruh 3–12 / 13–24 Sep | T1 isi tertunda | T1 bayar harga level |
|---|---:|---:|---:|---:|---|---|---:|---:|
| ke-1 (yang dicatat paper/live) | 188 | 188 | **+8,4 %** | +2,5 % | [−1,2; +18,1] | +8,8 / +8,1 | +5,9 % | +0,4 % |
| ke-2 | 72 | 72 | +2,2 % | +9,5 % | [−13,7; +18,5] | +5,7 / −0,8 | +3,9 % | −3,8 % |
| ke-3+ | 144 | **32** | **+49,8 %** | +33,1 % | [+9,0; +79,7] | +60,3 / +42,9 | +31,5 % | +46,7 % |
| semua (K3) | 404 | 188 | +22,0 % | +14,7 % | [+4,1; +38,5] | +24,9 / +19,9 | +14,7 % | +16,2 % |

Robinhood: kartu ke-1 −4,9 % (n 232), ulang +5,1 %.

Arti: K3 +22 % adalah rata-rata per KARTU. Sepertiga posisi K3 berasal dari 32 token yang terus dibeli KOL sampai mendapat 3 kartu atau lebih; di situ edge-nya. Tidak ada look-ahead (urutan kartu hanya memakai alert ≤ waktu kartu), tetapi 144 posisi di 32 token berarti buktinya jauh lebih tipis dari kesan "n 404". Bootstrap asli (per hari) menganggap posisi dalam token yang sama independen; dengan klaster per token CI90 K3 melebar ke [+4,1; +38,5].

Per pemicu, K3 cukup rata (averaging +23,9 % n 63, konfluensi +25,1 % n 273, kolBagus +15,4 % n 74). Untuk kartu pertama saja, kolBagus +20,4 % (n 53) tetapi tidak stabil (paruh awal +37,9 %, akhir −0,8 %), konfluensi +5,1 % (n 127).

## 3. Hasil maju dinilai jujur

### 3a. Paper vs backtest pada umur posisi yang sama

Referensi = kartu historis (≤ 24 Sep 20:35 UTC) dengan aturan exit grup itu dan mekanika paper, dinilai mark-to-last pada umur yang sama dengan tiap baris paper. Bootstrap 20.000× blok-hari (tiap hari paper diganti satu hari historis acak; chain dicocokkan).

| Grup | n | Umur median | Paper | Harapan backtest | Rentang 90 % backtest | Persentil paper |
|---|---:|---:|---:|---:|---|---:|
| conv_kartu | 10 | 17 j | −18,2 % | +0,4 % | [−37,8; +61,5] | 31 |
| conv_kartu2x | 10 | 17 j | −28,6 % | +0,2 % | [−42,3; +65,4] | 19 |
| conv_kartu3x | 10 | 17 j | −31,9 % | +1,4 % | [−44,9; +72,1] | 18 |
| conv_kartu3x_semua | 11 | 17 j | −14,8 % | −4,1 % | [−43,1; +39,4] | 40 |
| conv_kartu3x_tk | 6 | 14 j | +1,1 % | −0,7 % | [−45,7; +70,5] | 67 |
| conv_kartu3x_malam | 1 | 17 j | −90,9 % | +4,2 % | [−92,8; +200] | 7 |
| conv_kartu3x_1804 | 1 | 17 j | −90,7 % | −0,6 % | [−91,9; +200] | 7 |
| conv_kartu_m3 | 5 | 7 j | −15,1 % | +0,8 % | [−55,2; +90,7] | 42 |
| conv_tangga_t1 | 9 | 8 j | +0,2 % | −1,6 % | [−28,2; +25,8] | 60 |

Tidak ada grup yang jatuh di luar rentang 90 %. Pada umur < 1 hari, backtest pun hanya memberi ±0 %: nilai kotor rata-rata T1 Solana historis per umur = +2 % (6 j), +4 % (12 j), +3 % (1 hari), +4 % (1,5 hari), +13 % (2 hari), +19 % (3 hari), +28 % (5 hari), +32 % (7 hari); median 0 % sampai hari ke-7. Waktu ke exit E3 (Solana): p25 5 j, **median 33 j**, p75 74 j, p90 169 j; 52 dari 143 exit terjadi sesudah 48 j. Jadi hampir semua keuntungan K3 memang belum sempat muncul di data maju.

### 3b. Semua kartu maju, dinilai bayangan (tanpa batas slot)

Setiap kejadian kartu backtest sejak 23 Sep 19:04 dinilai dengan T1/E3 mekanika paper sampai sekarang (entry snapshot ≥ +2 mnt):

| Populasi | n | Umur median | T1 sekarang | FULL 3× sekarang | Bootstrap vs backtest umur sama |
|---|---:|---:|---:|---:|---|
| semua kejadian backtest | 69 | 32 j | −3,3 % | −6,1 % | – |
| · Solana | 46 | 34 j | −8,0 % | −8,9 % | median +3,3 %, rentang 90 % [−18,2; +31,3], persentil 19 |
| · Robinhood | 23 | 17 j | +6,2 % | −0,5 % | – |
| kartu produksi | 35 | 29 j | −0,4 % | −4,5 % | median +1,7 %, [−15,7; +22,7], persentil 42 |
| · produksi Solana (kembaran K3 sebenarnya) | 21 | 34 j | −10,4 % | −11,0 % | median +3,2 %, [−20,7; +35,2], persentil 16 |
| · produksi Robinhood | 14 | 18 j | +14,5 % | +5,3 % | – |
| kejadian tanpa kartu produksi (Solana) | 25 | 34 j | −6,1 % | −7,2 % | – |

Solana maju berada di persentil 16–19: di bawah median, masih wajar. Periode 21–24 Sep di backtest pun sudah lemah untuk Solana (per hari −13 %, +18 %, −22 %, +11 %, belum matang).

Proyeksi bersyarat (untuk dicek nanti, bukan klaim): posisi historis yang pada umur yang sama berada di keadaan serupa (belum turun / terisi 30 % / terisi penuh dan < −50 % / terisi penuh ≥ −50 % / sudah jual 3×) rata-rata berakhir pada hari ke-7 di: **produksi Solana +20,8 %**, semua Solana maju +29,2 %, produksi Robinhood +3,7 %. Proyeksi ini memakai rata-rata historis yang didominasi kartu ulang, jadi optimis. Bila pada 2 Okt 21 kartu produksi Solana 23–25 Sep masih ≤ −10 %, itu tanda backtest terlalu optimis untuk populasi produksi.

## 4. Rekomendasi

### 4a. Per grup (perubahan config = keputusan pemilik; saya tidak mengubah apa pun)

| Grup | Keputusan | Alasan |
|---|---|---|
| conv_tangga_t1 | **UBAH** (atau ganti dengan grup baru): `chains: ["solana"]`, `rekening: null` (atau `maksSlot` ≥ 500), `tanpaSaringan: true` | sekarang mencampur Robinhood dan akan beku di n 10 karena slot penuh sejak 25 Sep 18:21 |
| conv_kartu3x_semua | **UBAH**: `chains: ["solana"]`, `rekening: null` | pembanding FULL/E3 yang dibutuhkan untuk mengukur tambahan T1 |
| conv_kartu, conv_kartu2x, conv_kartu3x | **HENTIKAN** | aturan 50 % + moonbag 14× tidak pernah di-backtest; kartunya sama dengan conv_kartu3x_semua; hanya menambah panggilan GMGN |
| conv_kartu3x_malam, conv_kartu3x_1804 | **HENTIKAN** | n 1 dalam 17 jam; jam tidak sama dengan K2/K4; backtest: filter jam tidak menambah apa pun di atas T1 |
| conv_kartu3x_tk | lanjut, `rekening: null` | praregistrasi TANPA KEJAR; hipotesisnya dari Robinhood; nilai di n ≥ 30 matang |
| conv_kartu_m3 | lanjut, `rekening: null` | Solana, 21 hari, pembanding exit M3 (catatan: M3 tidak stabil di paruh kedua backtest v2) |
| conv_a | **HENTIKAN** | pembanding "beli pertama KOL" sudah menjawab (−47 %, 2/11 menang) dan terkunci batas rugi, tidak menerima data baru |
| conv_f | lanjut apa adanya | 6/10 slot, tidak terkait K3; nilai sesudah 7 hari |

Supaya penilaian tidak bergantung pada slot, nilai **semua** kartu produksi sejak 23 Sep dengan evaluasi bayangan dari `token_snapshots` (seperti bagian 3b). Skrip analisis ini sudah melakukannya dan bisa diulang dengan dua ekspor ringan.

### 4b. Perubahan aturan yang didukung data

1. **Solana saja** untuk T1 (Robinhood K6 +1,0 %, tidak signifikan; dengan isi realistis −6,9 %).
2. **Tanpa SL** tetap (HASIL.md: SL −50 % merusak semua varian).
3. **Jangan tambah filter jam** di atas T1 (K4 vs K3 tidak beda nyata).
4. **Turunkan ekspektasi.** Untuk cara paper dan live CV mencatat (satu posisi per token), harapan backtest adalah **+8,4 % kotor dan +0 s/d +6 % dengan isi realistis**, bukan +22 %. Dengan fee nyata dan slippage, itu belum cukup untuk menyalakan live CV atas dasar K3.
5. **Hipotesis baru, belum aturan (sesuai "jangan tambah aturan dulu")**: edge terkonsentrasi di kartu ke-3+ per token (+49,8 %; isi tertunda +31,5 %; kedua paruh positif) tetapi hanya 32 token. Kunci sebagai praregistrasi, uji maju lewat evaluasi bayangan, dan baru dipertimbangkan sebagai jalur masuk bila bertahan. Untuk mengujinya di paper diperlukan perubahan kode (kunci unik per kartu, bukan per CA). Itu keputusan pemilik.

### 4c. Kapan bisa dinilai final

- Tiap posisi butuh 7 hari (median exit E3 33 jam, p90 7 hari).
- SD per posisi ≈ 0,90 → setengah lebar CI90 ≈ 23 pp di n 40, 19 pp di n 60, 15 pp di n 100.
- Kartu produksi Solana ≈ 11 per hari (≈ 9 token baru per hari). Dengan evaluasi bayangan atas semua kartu sejak 23 Sep, **n 60 kartu pertama Solana tercapai ±29–30 Sep, matang 7 hari → penilaian final ±6–7 Okt 2026**. Tinjauan antara **2 Okt** (kartu 23–25 Sep sudah matang; cek proyeksi +20,8 % di 3b).
- Aturan keputusan (usulan, dikunci sebelum dilihat): pada n ≥ 60 matang (Solana, kartu pertama, T1/E3, bersih biaya, isi apa adanya):
  - rata-rata ≥ +5 % dan batas bawah CI90 per-hari > −5 % → layak live kecil;
  - rata-rata < 0 → hentikan jalur conviction T1 kartu pertama;
  - di antaranya → lanjut sampai n 100.

Paper yang ada sekarang (n 9–11 per grup, umur ≤ 22 jam, 7/10 Robinhood di conv_kartu*) **tidak boleh dipakai untuk menyimpulkan apa pun**, baik "gagal" maupun "jalan".
