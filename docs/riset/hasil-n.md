# Riset N — kelahiran pool Arc: apakah "pembeli pertama" untung setelah fee?

Dijalankan 2026-09-17T07:47:04.839Z · data 2026-09-16T23:52:37.998Z → 2026-09-17T06:35:15.534Z (6.7 jam, **kurang dari satu hari**) · 0.5068 dtk/blok.

## 0. Berapa data yang ada

| angka | nilai |
|---|---|
| pool V4 lahir (Initialize) di jendela | 21583 |
| di antaranya berpasangan USDC | 18970 |
| pool USDC yang pernah kena ≥ 1 swap dalam 60 mnt pertama | **3465** (18.3 %) |
| pool USDC yang lahir mati (0 swap) | 15505 (81.7 %) |
| swap mentah terpakai | 107321 |
| swap pertama SATU BLOK dengan Initialize (borongan peluncur) | 1763 (50.9 %) |
| pool lahir terlalu dekat ujung data (belum genap 60 mnt) → dibuang | 2340 |
| pool dengan blok ModifyLiquidity diketahui | 3396 (98.0 %) |
| di antaranya likuiditas masuk SEBELUM blok swap pertama (sniper jujur mungkin) | 1670 (49.2 %) |
| pool dengan rentang LP diketahui | 3396 (98.0 %) |
| di antaranya likuiditas SATU SISI (pool tidak memegang USDC saat lahir) | **2565** (75.5 %) |

## 1. Sebaran nasib pool (n = 3465)

Umur dagang pool: median **4 swap** dalam 60 menit pertama — 19.0 % hanya 1 swap seumur hidup, 47.6 % ≤ 3 swap, 8.4 % ≥ 50 swap. **Karena itu median gerak harga di bawah = 1,000×: pool tengah tidak pernah diperdagangkan lagi setelah swap pertamanya.**

Harga dibandingkan terhadap harga SETELAH swap pertama (median):

| kelompok | n | +1 mnt | +5 mnt | +15 mnt | +30 mnt | +60 mnt | puncak 60 mnt |
|---|---|---|---|---|---|---|---|
| semua pool ber-swap | 3465 | 1.000× | 1.000× | 1.000× | 1.000× | 1.000× | 1.000× |
| pool yang benar-benar diperdagangkan (≥ 10 swap) | 916 | 1.061× | 1.000× | 1.000× | 1.000× | 1.000× | 1.232× |

| capaian (puncak sejak swap pertama) | ≥1,5× | ≥2× | ≥3× | ≥5× |
|---|---|---|---|---|
| dalam 30 mnt — semua | 11.3 % | 8.0 % | 4.5 % | 3.2 % |
| dalam 60 mnt — semua | 11.4 % | 8.3 % | 4.7 % | 3.3 % |
| dalam 60 mnt — ≥ 10 swap | 39.6 % | 29.5 % | 16.8 % | 12.0 % |

Drawdown maksimum median **-0.2 %** (pool ≥ 10 swap: **-17.9 %**) · pool tanpa swap pada 15 menit terakhir jendela **93.5 %** · likuiditas ditarik (L turun > 90 %) **0.2 %** · harga pernah −90 % **0.3 %**.

> Asumsi yang dipakai dan batasnya: (1) waktu masuknya likuiditas DIPERIKSA dari event ModifyLiquidity — titik masuk sebelum LP masuk dibuang, jadi tidak ada skenario "membeli ke pool kosong"; (2) dampak harga memakai rumus rentang penuh, pool dengan rentang sempit akan lebih mahal dari hitungan ini; (3) kita dianggap tidak menggeser perilaku pembeli lain sesudahnya; (4) waktu dihitung dari nomor blok (0.5068 dtk/blok), bukan timestamp tiap blok.

## 2. Sebaran bersyarat

| faktor | sel | n | ≥2× / 30 mnt | ≥2× / 60 mnt | median +30 mnt | mati | likuiditas ditarik |
|---|---|---|---|---|---|---|---|
| fee pool | ≤ 1 % | 2959 | 7.7 % | 7.9 % | 1.000× | 94 % | 0 % |
| fee pool | > 1 % | 497 | 9.9 % | 10.7 % | 1.000× | 88 % | 1 % |
| fee pool | dinamis/tak diketahui | 9 | 0.0 % | 0.0 % | 1.000× | 89 % | 0 % |
| likuiditas awal (kedalaman USDC) | < $1k | 694 | 8.2 % | 9.2 % | 1.000× | 90 % | 1 % |
| likuiditas awal (kedalaman USDC) | $1–5k | 2275 | 4.7 % | 4.8 % | 0.999× | 94 % | 0 % |
| likuiditas awal (kedalaman USDC) | $5–20k | 481 | 23.7 % | 23.9 % | 1.000× | 98 % | 0 % |
| likuiditas awal (kedalaman USDC) | > $20k | 15 | 0.0 % | 0.0 % | 1.000× | 67 % | 0 % |
| asal | tanpa hook (pool bebas) | 885 | 19.2 % | 19.9 % | 1.000× | 92 % | 0 % |
| asal | ada hook (launchpad) | 2580 | 4.2 % | 4.3 % | 0.999× | 94 % | 0 % |
| bentuk likuiditas | satu sisi (pool tanpa USDC saat lahir) | 2565 | 4.4 % | 4.5 % | 0.999× | 94 % | 0 % |
| bentuk likuiditas | dua sisi (ada USDC saat lahir) | 831 | 19.3 % | 20.1 % | 1.000× | 91 % | 1 % |
| ukuran beli pertama | < $50 | 2607 | 2.6 % | 2.9 % | 1.000× | 95 % | 0 % |
| ukuran beli pertama | $50–250 | 507 | 22.3 % | 22.7 % | 0.946× | 90 % | 0 % |
| ukuran beli pertama | $250–1k | 337 | 27.0 % | 27.0 % | 0.803× | 91 % | 0 % |
| ukuran beli pertama | ≥ $1k | 14 | 42.9 % | 42.9 % | 0.326× | 64 % | 0 % |
| pembeli unik di ≤7 swap pertama (sampel acak) | 1–2 | 53 | 0.0 % | 0.0 % | 1.000× | 98 % | 0 % |
| pembeli unik di ≤7 swap pertama (sampel acak) | 3–4 | 62 | 3.2 % | 3.2 % | 0.959× | 95 % | 0 % |
| pembeli unik di ≤7 swap pertama (sampel acak) | 5+ | 95 | 41.1 % | 41.1 % | 1.000× | 83 % | 0 % |
| ada wallet papan arc_trader (menang) di pembeli awal | ada | 23 | 34.8 % | 34.8 % | 0.996× | 74 % | 0 % |
| ada wallet papan arc_trader (menang) di pembeli awal | tidak | 187 | 17.6 % | 17.6 % | 1.000× | 93 % | 0 % |

## 3. Simulasi "sniper jujur" (modal $8, fee pool nyata + pelaksana 1.0 %/sisi + gas $0.004/tx + dampak harga AMM, reaksi 1 swap)

Titik masuk yang bisa dipakai (pool yang skenarionya mungkin):

| aturan masuk | pool bisa dimasuki | dari 3465 pool ber-swap |
|---|---|---|
| swap ke-1 | 1700 | 49.1 % |
| swap ke-2 | 2802 | 80.9 % |
| swap ke-3 | 2043 | 59.0 % |
| swap ke-5 | 1589 | 45.9 % |
| +10 dtk | 3453 | 99.7 % |
| +30 dtk | 3455 | 99.7 % |

10 kombinasi terbaik dari 240 (urut PnL tanpa posisi terbaik — anti "menang sekali"):

| masuk | exit | n | menang | total $ | tanpaTerbaik $ | paruh1/paruh2 | tetangga | jam terbesar | tanpa fee $ | lolos |
|---|---|---|---|---|---|---|---|---|---|---|
| swap ke-5 | SL40 TP50/50 tr40 ts5 | 1589 | 20 % | -4773.44 | -4923.72 | -4689.64/-325.15 | 0/4 | 66 % | -4373.39 | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| swap ke-5 | SL50 TP50/50 tr40 ts5 | 1589 | 20 % | -4781.48 | -4931.75 | -4691.54/-331.28 | 0/4 | 65 % | -4376.48 | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| swap ke-5 | SL40 TP50/50 tr40 ts15 | 1589 | 19 % | -4874.60 | -5024.87 | -4734.01/-381.93 | 0/4 | 60 % | -4480.20 | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| swap ke-5 | SL50 TP50/50 tr40 ts15 | 1589 | 19 % | -4883.96 | -5034.23 | -4737.16/-388.15 | 0/4 | 60 % | -4484.70 | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| swap ke-5 | SL40 TP50/50 tr40 ts30 | 1589 | 19 % | -4917.85 | -5068.12 | -4760.18/-399.01 | 0/4 | 59 % | -4525.58 | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| swap ke-5 | SL50 TP50/50 tr40 ts30 | 1589 | 19 % | -4922.65 | -5072.92 | -4763.12/-400.88 | 0/4 | 59 % | -4524.63 | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| swap ke-5 | SL40 TP200/100 ts5 | 1589 | 15 % | -5073.37 | -5088.82 | -4710.75/-393.40 | 0/4 | 62 % | -4684.73 | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| swap ke-5 | SL40 TP50/50 tr40 ts60 | 1589 | 20 % | -4945.43 | -5095.70 | -4777.23/-409.55 | 0/4 | 58 % | -4554.58 | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| swap ke-5 | SL50 TP200/100 ts5 | 1589 | 15 % | -5083.07 | -5098.52 | -4713.53/-400.31 | 0/4 | 61 % | -4690.53 | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| swap ke-5 | SL50 TP50/50 tr40 ts60 | 1589 | 20 % | -4952.07 | -5102.34 | -4778.36/-415.06 | 0/4 | 57 % | -4555.76 | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |

**Kombinasi yang LOLOS aturan lib-bt: 0 dari 240.**

Terbaik per aturan masuk (modal $8 vs $40):

| masuk | exit terbaik | n | total $8 | tanpaTerbaik $8 | total $40 | tanpaTerbaik $40 | tanpa fee $8 |
|---|---|---|---|---|---|---|---|
| swap ke-1 | SL50 TP50/50 tr40 ts5 | 1700 | -6302.06 | -6880.44 | -39551.95 | -40552.47 | -5908.66 |
| swap ke-2 | SL40 TP50/50 tr40 ts5 | 2802 | -11458.99 | -11664.10 | -69884.67 | -70785.34 | -10924.06 |
| swap ke-3 | SL40 TP50/50 tr40 ts5 | 2043 | -6716.15 | -6910.54 | -43340.01 | -44198.30 | -6220.01 |
| swap ke-5 | SL40 TP50/50 tr40 ts5 | 1589 | -4773.44 | -4923.72 | -30533.95 | -31213.19 | -4373.39 |
| +10 dtk | SL50 TP50/50 tr40 ts5 | 3453 | -16389.53 | -16967.91 | -98344.54 | -98950.96 | -15848.15 |
| +30 dtk | SL40 TP200/100 ts5 | 3455 | -17902.16 | -17917.60 | -103595.67 | -103671.58 | -17398.42 |

Tambahan aturan "keluar saat jual pertama ≥ 20 % likuiditas" (pada exit terbaik masing-masing):

| masuk | n | total $ | tanpaTerbaik $ | beda vs tanpa aturan |
|---|---|---|---|---|
| swap ke-1 | 1700 | -6524.12 | -7101.58 | -221.14 |
| swap ke-2 | 2802 | -11593.43 | -11798.54 | -134.44 |
| swap ke-3 | 2043 | -6793.26 | -6987.64 | -77.10 |
| swap ke-5 | 1589 | -4815.16 | -4965.44 | -41.72 |
| +10 dtk | 3453 | -16518.88 | -17096.34 | -128.43 |
| +30 dtk | 3455 | -17913.18 | -17928.62 | -11.02 |

Sensitivitas model biaya pada kombinasi terbaik (swap ke-5 | SL40 TP50/50 tr40 ts5, modal $8):

| model biaya | total $ | tanpaTerbaik $ |
|---|---|---|
| hanya fee pool + gas + dampak AMM | -4619.26 | -4772.74 |
| + pelaksana 1.0 %/sisi (dipakai di tabel atas) | -4773.44 | -4923.72 |
| + pelaksana 1 % + slip 1,5 %/sisi (model lib-bt arc penuh) | -4976.71 | -5122.47 |

### 3b. PnL per sel penyaring (grid exit penuh diuji ulang di dalam tiap sel)

| sel | tahu sebelum masuk? | masuk | n | exit terbaik | menang | total $ | /posisi $ | tanpaTerbaik $ | paruh1/paruh2 | jam terbesar | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|
| semua pool | ✅ ya | swap ke-1 | 1700 | SL50 TP50/50 tr40 ts5 | 14 % | -6302.06 | -3.71 | -6880.44 | -6249.33/-887.23 | 91 % | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif; satu jam 91 % dari untung |
| semua pool | ✅ ya | +10 dtk | 3453 | SL50 TP50/50 tr40 ts5 | 9 % | -16389.53 | -4.75 | -16967.91 | -11560.50/-5549.07 | 100 % | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif; satu jam 100 % dari untung |
| tanpa hook (pool bebas) | ✅ ya | swap ke-1 | 876 | SL50 TP50/50 tr40 ts5 | 19 % | -2807.78 | -3.21 | -3063.90 | -3778.56/+647.26 | 39 % | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 0/4 positif |
| tanpa hook (pool bebas) | ✅ ya | +10 dtk | 879 | SL50 TP50/50 tr40 ts5 | 18 % | -3310.21 | -3.77 | -3451.87 | -3943.89/+448.54 | 42 % | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 0/4 positif |
| likuiditas awal $5–20k | ✅ ya | swap ke-1 | 181 | SL40 TP50/50 tr40 ts5 | 88 % | +1743.52 | +9.63 | +1662.05 | +760.39/+827.26 | 19 % | ✅ LOLOS (aturan jam) |
| likuiditas awal $5–20k | ✅ ya | +10 dtk | 476 | SL40 TP200/100 ts5 | 32 % | -834.31 | -1.75 | -849.67 | +98.19/-963.19 | 64 % | — tanpa terbaik ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif; satu jam 64 % dari untung |
| fee pool > 1 % | ✅ ya | swap ke-1 | 493 | SL50 TP50/50 tr40 ts5 | 1 % | -3553.45 | -7.21 | -3556.51 | -3127.31/-429.44 | 0 % | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| fee pool > 1 % | ✅ ya | +10 dtk | 494 | SL50 TP200/100 ts5 | 1 % | -3527.77 | -7.14 | -3528.40 | -3124.62/-404.01 | 0 % | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif |
| tanpa hook + likuiditas $5–20k | ✅ ya | swap ke-1 | 166 | SL40 TP50/50 tr40 ts5 | 92 % | +1666.66 | +10.04 | +1592.26 | +741.07/+823.68 | 20 % | ✅ LOLOS (aturan jam) |
| tanpa hook + likuiditas $5–20k | ✅ ya | +10 dtk | 168 | SL40 TP200/100 ts5 | 89 % | +1475.56 | +8.78 | +1460.23 | +680.88/+764.36 | 18 % | ✅ LOLOS (aturan jam) |
| likuiditas dua sisi (pool berisi USDC saat lahir) | ✅ ya | swap ke-1 | 826 | SL50 TP50/50 tr40 ts5 | 19 % | -3031.52 | -3.67 | -3256.55 | -3702.18/+420.06 | 33 % | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 0/4 positif |
| likuiditas dua sisi (pool berisi USDC saat lahir) | ✅ ya | +10 dtk | 827 | SL50 TP200/100 ts5 | 19 % | -3371.72 | -4.08 | -3387.16 | -3787.76/+385.61 | 35 % | — tanpa terbaik ≤ 0; paruh 1 ≤ 0; exit tetangga 0/4 positif |
| beli pertama ≥ $250 | ❌ BOCOR | swap ke-1 | 147 | SL40 TP50/50 tr40 ts5 | 48 % | +754.66 | +5.13 | +727.16 | +252.78/+449.89 | 19 % | tidak sah (look-ahead) |
| beli pertama ≥ $250 | ❌ BOCOR | +10 dtk | 351 | SL50 TP50/50 tr40 ts5 | 34 % | +241.76 | +0.69 | +186.89 | -87.94/+242.26 | 32 % | tidak sah (look-ahead) |
| tanpa hook + beli pertama ≥ $250 | ❌ BOCOR | swap ke-1 | 69 | SL40 TP50/50 tr40 ts5 | 94 % | +1001.77 | +14.52 | +974.27 | +437.77/+512.00 | 15 % | tidak sah (look-ahead) |
| tanpa hook + beli pertama ≥ $250 | ❌ BOCOR | +10 dtk | 69 | SL40 TP50/50 tr40 ts5 | 94 % | +851.51 | +12.34 | +829.14 | +375.04/+433.74 | 15 % | tidak sah (look-ahead) |
| ≥ 5 pembeli unik di ≤7 swap (sampel acak) | ❌ BOCOR | swap ke-1 | 47 | SL40 TP50/50 tr40 ts5 | 64 % | +763.83 | +16.25 | +538.80 | +253.50/+134.13 | 46 % | tidak sah (look-ahead) |
| ≥ 5 pembeli unik di ≤7 swap (sampel acak) | ❌ BOCOR | +10 dtk | 95 | SL40 TP50/50 tr40 ts5 | 45 % | +298.50 | +3.14 | +217.03 | +53.61/+97.55 | 39 % | tidak sah (look-ahead) |
| ada wallet papan arc_trader di pembeli awal | ❌ BOCOR | swap ke-1 | 22 | SL50 TP50/50 tr40 ts5 | 36 % | +187.52 | +8.52 | +36.35 | -15.04/+29.47 | 88 % | BELUM CUKUP DATA |
| ada wallet papan arc_trader di pembeli awal | ❌ BOCOR | +10 dtk | 23 | SL50 TP50/50 tr40 ts5 | 30 % | +84.53 | +3.68 | +18.66 | -23.58/+21.65 | 81 % | BELUM CUKUP DATA |

Sel SAH (tanpa look-ahead) dengan PnL positif tanpa posisi terbaik dan n ≥ 30: **3** dari 12 sel sah yang diuji.

> Kenapa sebagian sel ditandai ❌ BOCOR: "ukuran beli pertama", "pembeli unik di 7 swap pertama" dan "ada wallet papan di pembeli awal" baru diketahui SESUDAH swap-swap itu terjadi, padahal skenario masuk di sini terjadi SEBELUMNYA. Memakai sel itu sebagai saringan = melihat masa depan, persis jebakan "subset konfluensi" pada riset beli-kecil. Yang benar-benar bisa dibaca di rantai sebelum membeli hanya: fee pool, alamat hook, dan likuiditas pool.
>
> Soal "likuiditas awal": event ModifyLiquidity SUDAH diambil, jadi setiap titik masuk di atas dipastikan terjadi pada blok SESUDAH likuiditas benar-benar masuk (70 calon titik masuk dibuang karena melanggar syarat ini). L sendiri dibaca dari event Swap pertama; karena L hanya berubah saat mint/burn, angka itu sama dengan L sebelum swap tersebut.

Uji tekan sel sah terbaik (**likuiditas awal $5–20k | swap ke-1 | SL40 TP50/50 tr40 ts5**, n 181):

| tekanan | total $ | tanpaTerbaik $ | /posisi $ |
|---|---|---|---|
| seperti di tabel (pelaksana 1 %, modal $8) | +1743.52 | +1662.05 | +9.63 |
| model lib-bt arc penuh (pelaksana 1 % + slip 1,5 %/sisi) | +1660.66 | +1581.72 | +9.17 |
| pelaksana 2 % + slip 3 %/sisi (pesimis) | +1519.65 | +1444.85 | +8.40 |
| modal $40 (dampak harga lebih besar) | +8470.88 | +8070.58 | +46.80 |
| reaksi keluar 0 swap (bot lebih lambat/cepat) | +1760.68 | +1678.03 | +9.73 |
| reaksi keluar 2 swap (bot lebih lambat/cepat) | +1735.83 | +1655.74 | +9.59 |
| reaksi keluar 3 swap (bot lebih lambat/cepat) | +1738.22 | +1658.19 | +9.60 |

Lebar jendela nyata untuk menyerobot pada sel ini (jarak blok antara likuiditas masuk dan swap pertama, 0.51 dtk/blok, n 178):

| jarak | 0 blok (balapan intra-blok) | 1 blok (~0,5 dtk) | 2–4 blok (~1–2 dtk) | 5–20 blok (~2,5–10 dtk) | > 20 blok |
|---|---|---|---|---|---|
| pool | 0 | 2 | 2 | 149 | 25 |

> Angka ini menentukan apakah hasil di atas bisa diraih sungguhan: bot harus menempatkan transaksi di celah tersebut. Pool dengan jarak 0–1 blok hanya bisa direbut lewat balapan gas di dalam blok, bukan oleh bot biasa yang baru bereaksi setelah melihat event.

## 4. Kontrol acak (masuk di swap acak pada pool acak berumur ≤ 60 mnt, exit sama, 5 ulangan)

| ulangan | n | menang | total $ | tanpaTerbaik $ |
|---|---|---|---|---|
| 1 | 2805 | 7 % | -14858.40 | -14876.50 |
| 2 | 2805 | 7 % | -14695.87 | -14880.33 |
| 3 | 2805 | 7 % | -14847.11 | -14874.35 |
| 4 | 2805 | 7 % | -14712.42 | -14795.48 |
| 5 | 2805 | 7 % | -14773.94 | -14804.99 |

## 5. Berapa hari data lagi untuk n ≥ 30 per sel

| faktor | sel | n sekarang | pool/jam | jam untuk n = 30 |
|---|---|---|---|---|
| fee pool | ≤ 1 % | 2959 | 441.0 | sudah cukup |
| fee pool | > 1 % | 497 | 74.1 | sudah cukup |
| fee pool | dinamis/tak diketahui | 9 | 1.3 | 22.4 |
| likuiditas awal (kedalaman USDC) | < $1k | 694 | 103.4 | sudah cukup |
| likuiditas awal (kedalaman USDC) | $1–5k | 2275 | 339.0 | sudah cukup |
| likuiditas awal (kedalaman USDC) | $5–20k | 481 | 71.7 | sudah cukup |
| likuiditas awal (kedalaman USDC) | > $20k | 15 | 2.2 | 13.4 |
| asal | tanpa hook (pool bebas) | 885 | 131.9 | sudah cukup |
| asal | ada hook (launchpad) | 2580 | 384.5 | sudah cukup |
| bentuk likuiditas | satu sisi (pool tanpa USDC saat lahir) | 2565 | 382.2 | sudah cukup |
| bentuk likuiditas | dua sisi (ada USDC saat lahir) | 831 | 123.8 | sudah cukup |
| ukuran beli pertama | < $50 | 2607 | 388.5 | sudah cukup |
| ukuran beli pertama | $50–250 | 507 | 75.6 | sudah cukup |
| ukuran beli pertama | $250–1k | 337 | 50.2 | sudah cukup |
| ukuran beli pertama | ≥ $1k | 14 | 2.1 | 14.4 |
| pembeli unik di ≤7 swap pertama (sampel acak) | 1–2 | 53 | 7.9 | sudah cukup |
| pembeli unik di ≤7 swap pertama (sampel acak) | 3–4 | 62 | 9.2 | sudah cukup |
| pembeli unik di ≤7 swap pertama (sampel acak) | 5+ | 95 | 14.2 | sudah cukup |
| ada wallet papan arc_trader (menang) di pembeli awal | ada | 23 | 3.4 | 8.8 |
| ada wallet papan arc_trader (menang) di pembeli awal | tidak | 187 | 27.9 | sudah cukup |

## 6. Ringkasan untuk direktur

1. n pool = **3465** ber-swap dari 18970 pool USDC lahir dalam 6.7 jam (16–17 Sep 2026). Data **< 1 hari**, jadi uji "satu hari ≤ 60 %" lemah; kolom "jam terbesar" dipakai sebagai gantinya.
2. 81.7 % pool USDC Arc lahir MATI (tidak pernah ada satu swap pun). Dari yang hidup, 93 % berhenti diperdagangkan sebelum 60 menit.
3. Median pool bergerak 1.000× dalam 30 menit sejak swap pertama; hanya 8.3 % pernah menyentuh 2× dalam 60 menit.
4. 50.9 % pool sudah dibeli di BLOK LAHIRNYA SENDIRI (transaksi peluncur/bundle) — "blok 0" memang bukan wilayah kita, itulah kenapa skenario swap ke-1 hanya bisa dipakai di 49.1 % pool.
5. Kombinasi masuk×exit yang diuji: 240; yang PnL-nya positif tanpa posisi terbaik: **0**; yang LOLOS seluruh aturan lib-bt: **0**.
6. Tanpa penyaring apa pun (beli SETIAP pool baru), jawabannya jelas TIDAK: terbaik dari 240 kombinasi hanya swap ke-5 | SL40 TP50/50 tr40 ts5 → -4773.44 $ atas 1589 posisi (-4373.39 $ bila fee dinolkan). Semua 240 kombinasi rugi.
7. Pada kombinasi terbaik, fee+gas memakan +400.05 $ dari kerugian -4773.44 $. Sisanya (-4373.39 $) tetap rugi walau fee DINOLKAN — jadi bukan hanya soal ongkos: arah harga sesudah swap pertama memang negatif untuk pembeli awal.
7b. Sel penyaring (§3b): 3 sel SAH (tanpa look-ahead) positif — **likuiditas awal $5–20k / swap ke-1**: +1743.52 $ atas 181 posisi (+9.63 $/posisi), paruh +760.39/+827.26, jam terbesar 19 % · **tanpa hook + likuiditas $5–20k / swap ke-1**: +1666.66 $ atas 166 posisi (+10.04 $/posisi), paruh +741.07/+823.68, jam terbesar 20 % · **tanpa hook + likuiditas $5–20k / +10 dtk**: +1475.56 $ atas 168 posisi (+8.78 $/posisi), paruh +680.88/+764.36, jam terbesar 18 %. Sel yang tampak paling manis (beli pertama besar, banyak pembeli unik, ada wallet papan) semuanya BOCOR: keterangannya baru ada setelah kita seharusnya sudah membeli.
8. Faktor pemisah terkuat yang SAH (bisa dibaca sebelum membeli; kolom "≥2× / 60 mnt" di §2): **likuiditas awal (kedalaman USDC)** (19.1 poin), **bentuk likuiditas** (15.6 poin), **asal** (15.5 poin). Faktor "ukuran beli pertama" dan "pembeli unik" memisah lebih tajam lagi tetapi TIDAK bisa dipakai: keterangannya baru ada setelah kita seharusnya sudah membeli.
9. Kontrol acak (masuk sembarang waktu pada pool yang sama): total -14777.55 $ rata-rata 5 ulangan — pembanding untuk menilai apakah "lebih awal" benar-benar bernilai.
10. Kebutuhan data: hampir semua sel sudah n ≥ 30 dalam 6 jam (516 pool ber-swap per jam); yang belum hanya sel langka — fee dinamis (~23 jam lagi), likuiditas > $20k (~13 jam), beli pertama ≥ $1k (~13 jam), ada wallet papan (~8 jam). Jadi kendalanya BUKAN n, melainkan tanda PnL.
11. Ulangi riset ini setelah **3 hari penuh data** (≥ 72 jam) supaya uji dua paruh waktu dan "satu hari ≤ 60 %" sah; saat ini hasil apa pun berstatus sementara.
12. Rancangan varian paper **AS (Arc Sniper)** — RANCANGAN saja, jangan diimplementasikan sekarang: dengarkan event **ModifyLiquidity** PoolManager V4 (bukan Initialize — likuiditas yang menentukan, dan di 0.9 % pool likuiditas masuk belakangan); syarat masuk hanya dari keterangan yang ADA saat itu — pasangan USDC, rentang LP dua sisi, USDC nyata di pool likuiditas awal $5–20k, fee pool ≤ 1 %, belum ada satu swap pun; masuk swap ke-1 dengan modal $8; exit SL40 TP50/50 tr40 ts5. **Syarat sebelum satu baris pun ditulis:** (a) ≥ 72 jam data supaya uji "satu hari ≤ 60 %" sah — sekarang jam terbesar menyumbang 19 % untung dan seluruh data hanya 6.7 jam; (b) exit dipilih sebagai yang terbaik dari 40 pilihan DI DALAM sel — harus diuji ulang pada data baru, bukan dipercaya apa adanya; (c) uji latensi nyata (jendelanya lapang: mayoritas pool memberi 2,5–10 dtk antara likuiditas masuk dan swap pertama, tetapi bot kita belum pernah membuktikan bisa mengirim transaksi Arc secepat itu); (d) periksa apakah pool $5–20k ini satu template launchpad yang sama — kalau ya, edge-nya bisa hilang begitu template itu berubah.

