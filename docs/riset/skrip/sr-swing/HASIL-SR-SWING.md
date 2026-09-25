# SR-swing gaya Lord Jewawut: zona S/R 4H, swing berulang, bag inti (25 Sep 2026)

Ditulis 25 Sep 2026 20:25 WIB. Riset saja: tidak ada commit, deploy, atau perubahan config/DB. Server hanya dipakai untuk membaca DB (readonly) dan mengambil lilin GMGN. Skrip server sudah dihapus.

## Berkas

| Berkas | Isi |
|---|---|
| `src2/belajar/zonaSr.ts` | Pendeteksi zona S/R. Fungsi murni tanpa look-ahead: fractal ±2, kelompok ≤8 %, sentuh, pantul, flip resistance→support. |
| `src2/alat/uji-zona-sr.ts` | Uji dengan lilin sintetis (`npx tsx src2/alat/uji-zona-sr.ts`), 19/19 lulus. Mencakup look-ahead: masa depan diacak, zona di k tetap identik. |
| `docs/riset/skrip/sr-swing/sim-sr-swing.ts` | Simulator swing, kembaran mekanis, dan acuan beli-tahan. |
| `docs/riset/skrip/sr-swing/analisa-sr-swing.ts` | Semua tabel di laporan ini. Keluaran lengkapnya di `data/analisa.txt`. |
| `data/lilin.json`, `data/daftar.json`, `data/hasil.json` | Lilin GMGN 4H+1H sejak lahir untuk 52 token, supply, waktu sebut, dan fill per token. |

## Ringkasan

1. **Pada token Jewawut, metode ini untung, tetapi hampir seluruhnya berkat PONS.** Diukur dari saat ia pertama menyebut token (mode `sebut`, 12 token, fee 3 %/fill): rata-rata **+99 %**, median **+21 %**, 6/12 untung. Tanpa PONS dan INDEX hasilnya +18 % rata-rata dan −13 % median.
2. **Kontrol luar sampel dengan simulator yang sama tanpa ubah parameter** (36 token Robinhood non-Jewawut dengan MC ≥ $2M, mulai saat MC pertama ≥ $2M): rata-rata **+36 %**, median **−27 %**, 16/36 untung. Kontrol utama (15 token pertama menurut urutan alamat): +32 % / −28 % / 5 dari 14.
   Di 108/108 kombinasi parameter, kelompok Jewawut mengalahkan kontrol. **Nilainya ada pada pilihan token**, bukan pada metodenya. Metode S/R sendiri kira-kira impas di median dan hanya untung di rata-rata karena beberapa runner.
3. **Zona S/R tidak lebih baik dari kembaran mekanis.** Aturan tangga beli di 70/50/35 % dari puncak 7 hari dan jual dekat puncak 7 hari, dengan bag inti dan fee yang sama, menang di rata-rata pada semua kelompok (Jewawut sebut +119 % vs +99 %; kontrol +65 % vs +36 %). Ini sejalan dengan temuan `level-manusia-25sep.md`: angka level tidak mengalahkan diskon mekanis.
4. **Kemiripan dengan Jewawut: sedang.**
   - Level beli/jual simulasi PONS jatuh di pita tanda B/S-nya (beli 10/14, jual 15/21). Ini **tidak informatif**, karena harga acak pun jatuh di pita itu 78 %/65 %: pitanya menutupi hampir seluruh range.
   - **Waktu** lebih meyakinkan. 11 dari 14 aksi bertanggal dari tweet-nya punya fill simulasi sisi sama dalam ±24 jam (mode sebut), sedangkan kebetulan hanya ≈7,0/14.
   - Pendeteksi juga "melihat" 15 dari 25 level rencana tertulisnya sebagai salah satu dari 6 support terkuat saat tweet.
5. **Rekomendasi: paper saja, dan wajib dengan kembaran mekanis serta lengan kontrol.** Jangan live dulu. Bila nanti live, jalur TJ yang sudah ada (token Jewawut + tangga + modalDulu) lebih didukung data daripada S/R. Rincian di §6.

## 1. Pendeteksi zona (`zonaSr.ts`)

- **Swing:** high[j] ≥ semua high dalam 2 lilin di kiri dan > semua high dalam 2 lilin di kanan (swing low: kebalikannya). Swing baru sah pada lilin j+2. Lilin awal peluncuran boleh memakai sayap kiri yang tidak penuh.
- **Zona:** titik swing H dan L diurutkan menurut harga, lalu dikelompokkan secara rakus. Satu kelompok mencakup titik-titik yang harganya ≤ harga terendah kelompok × 1,08. Pita zona = [min × 0,98, maks × 1,02].
- **Kekuatan = sentuh + pantul + 2 bila flip.**
  - Sentuh: jumlah titik swing di zona.
  - Pantul: lilin dari luar pita yang ekornya masuk lalu tutup kembali di sisi asal.
  - Flip: zona pernah menjadi resistance, lalu ada tutup di atas pita. Harga harus menjauh ≥ 5 % dulu, baru ekornya menguji pita dan harga tutup kembali di atas. Bila saat diuji ada tutup di bawah pita, harga dianggap hanya lewat dan tidak dihitung.
- **Uji sintetis** mencakup:
  - fractal belum sah sebelum 2 lilin sesudahnya tutup;
  - range 100–150 menghasilkan support ≈100 dan resistance ≈150, masing-masing dengan ≥3 sentuhan;
  - resistance 200 yang ditembus lalu diuji ulang menjadi flip, sedangkan retest gagal tidak dihitung flip;
  - bebas look-ahead diuji di semua k.
- **Catatan:** pada chop panjang, banyak zona di data nyata ber-flip dengan kekuatan 10–28 (INDEX, VEX). Pengelompokan rakus juga bisa menghasilkan zona bertetangga yang tumpang tindih. Ini diterima demi kesederhanaan.

## 2. Simulator swing (parameter baku, tidak dioptimasi)

- **Modal dan eksekusi:** modal 1 unit per token. Eksekusi pada lilin 1H secara kronologis dengan "low dulu": limit beli diperiksa sebelum limit jual, dan token yang dibeli di satu lilin tidak dijual di lilin yang sama.
- **Order diperbarui tiap tutup 4H**, memakai zona dari lilin 4H ≤ lilin itu.
  - **Beli:** limit di batas atas dari ≤3 support terkuat di bawah harga. Syaratnya kekuatan ≥ 2 dan jarak ≤ 60 % di bawah harga. Tiap fill = **1/3 modal awal**, dibatasi kas; laba boleh dipakai ulang. Level yang sudah dibeli baru bisa dibeli lagi sesudah tutup ≥ 1,25× level.
  - **Jual:** **40 % "bag dagang"** di batas bawah resistance terdekat yang ≥ **1,25× rata-rata modal**. Level yang sudah dijual baru bisa dipakai lagi sesudah tutup ≤ 0,8× level.
  - **Bag inti:** **30 %** dari tiap pembelian. Hanya dijual dengan **limit TP 10×** rata-rata modal inti.
- **Tanpa stop loss. Fee 3 % per fill**, lebih berat daripada 3 %/bundel; hasil dengan 1,5 % juga ditampilkan. Sisa bag dinilai di close terakhir (25 Sep ±20:00 WIB) × 0,97.
- **Mode mulai:**
  - `sebut`: tweet/tangga pertama Jewawut.
  - `mc2m`: sesudah lilin 4H pertama yang tutup dengan MC ≥ $2M. Pemicu ini hanya memakai data masa lalu, jadi dipakai untuk kontrol.
  - `u3d`: sama dengan mc2m, ditambah umur ≥ 3 hari.
- **Kembaran mekanis:** support = puncak 7 hari × {0,7; 0,5; 0,35}, resistance = puncak 7 hari × 0,95. Aturan lain sama.
- **Data:** GMGN `token_kline` 4H dan 1H sejak lahir untuk 12 token Jewawut dan 40 kontrol. ARGUS ada di chain **arc**, bukan robinhood. Supply = `tokens.mcap_usd / price_usd`, cocok dengan grafik GMGN (puncak PONS 677M).

## 3. Hasil per token Jewawut

Kolom S/R dihitung dengan fee 3 %/fill. "Ekuitas min" adalah nilai terendah modal 1 unit selama berjalan.

| token | mulai (sebut) | MC mulai → akhir | **S/R sebut** | fee 1,5 % | ekuitas min | beli/jual | mekanis | beli-tahan | S/R mc2m |
|---|---|---|---|---|---|---|---|---|---|
| PONS | 05 Aug | 13,0M → 440M | **+889 %** | +942 % | 0,85 | 15/21 | +999 % | +3078 % | +1261 % |
| INDEX | 09 Aug | 10,8M → 30,9M | **+119 %** | +134 % | 0,50 | 11/28 | +182 % | +169 % | +1752 % |
| VEX | 10 Aug | 2,9M → 3,6M | **+72 %** | +109 % | 0,52 | 16/25 | +121 % | +17 % | +14 % |
| OPTIMUS | 10 Sep | 4,3M → 4,8M | **+45 %** | +55 % | 0,47 | 8/7 | +58 % | +4 % | −39 % |
| PAIR | 06 Sep | 27,2M → 4,7M | **−67 %** | −66 % | 0,19 | 3/0 | −65 % | −84 % | −21 % |
| MUSEBOOK | 24 Sep | 19,3M → 14,4M | **−24 %** | −22 % | 0,76 | 3/0 | 0 % | −30 % | +357 % |
| ORBIO | 24 Sep | 57,0M → 53,0M | **−1 %** | 0 % | 0,95 | 1/0 | 0 % | −12 % | −1 % |
| QUBIT | 03 Sep | 308k → 1,4M | **+304 %** | +350 % | 0,63 | 16/23 | +231 % | +337 % | +8 % |
| MICRODUCK | 03 Sep | 36,0M → 4,7M | **−80 %** | −79 % | 0,17 | 5/1 | −36 % | −88 % | +202 % |
| TENDIES | 29 Aug | 16,6M → 10,1M | **−34 %** | −31 % | 0,57 | 7/5 | −31 % | −43 % | +203 % |
| UNIPEG | 09 Aug | 203k → 57k | **−78 %** | −76 % | 0,18 | 7/4 | −79 % | −74 % | (MC tak pernah 2M) |
| ARGUS (arc) | 16 Sep | 25,5M → 23,8M | **+43 %** | +45 % | 0,90 | 3/2 | +50 % | −12 % | +43 % |
| **gabungan** | | | **rata +99 % / med +21 % / 6 dari 12** | +113 % | | | +119 % / +25 % | +272 % / −12 % | +343 % / +43 % (n=11) |

- Tanpa PONS dan INDEX: sebut +18 % rata-rata / −13 % median. mc2m +85 % / +14 %, yang ditopang MUSEBOOK dan MICRODUCK sebelum ia menyebutnya.
- **Mode `mc2m` pada token Jewawut (+343 %) bukan angka yang bisa ditiru.** Mode ini "tahu" token mana yang akan ia sebut. PAIR, MUSEBOOK, MICRODUCK, dan TENDIES naik sebelum ia menyebutnya, lalu turun sesudahnya.
- **Hasil nyata Jewawut sendiri (5/5 untung, KOREKSI DIREKTUR) lebih baik daripada simulasi `sebut`.** Ia tidak menyebut/menulis rugi (PAIR, MICRODUCK, UNIPEG, TENDIES ada di daftar ini dan semuanya turun sesudah disebut). Kemungkinan ia juga menambah/memotong berdasarkan informasi di luar grafik.

## 4. Kontrol luar sampel

**Cara memilih kontrol:**
- Sumber: `rh_tape` (Robinhood, sejak 10 Sep) dengan `max(mcap)` ≥ $2M dan umur ≥ 7 hari (pair ≤ 18 Sep).
- Dibuang: token saham (NVDA, SPY, …), aset bungkus (cbBTC, TAO, PENGU), dan semua token yang disebut Jewawut (termasuk CASHCAT).
- Tersisa 88 token. Diurutkan menurut **alamat kontrak** (tidak ada hubungannya dengan hasil), lalu diambil 40 pertama. Semua lolos cek lilin (≥42 lilin 4H, MC maks ≥ 2M).
- Kontrol utama = **15 pertama**. Parameter tidak diubah.

| kelompok (mode) | n dipicu | S/R rata | S/R median | untung | mekanis rata / med | beli-tahan rata / med |
|---|---|---|---|---|---|---|
| Jewawut (sebut) | 12 | **+99 %** | **+21 %** | 6 | +119 % / +25 % | +272 % / −12 % |
| Jewawut (u3d) | 11 | +320 % | +36 % | 8 | +418 % / +29 % | +1082 % / +36 % |
| **Kontrol-15 (mc2m)** | 14 | **+32 %** | **−28 %** | 5 | +38 % / −8 % | +99 % / −48 % |
| Kontrol-15 (u3d) | 12 | +32 % | +5 % | 6 | +38 % / −28 % | +132 % / −40 % |
| **Kontrol semua (mc2m)** | 36 | **+36 %** | **−27 %** | 16 | +65 % / +3 % | +57 % / −38 % |
| Kontrol semua (u3d) | 31 | +42 % | +6 % | 16 | +68 % / +2 % | +78 % / −39 % |

- **Pemenang kontrol:** BOW +388 %, HOTDOG +368 %, CHUMP +300 %, SCHIFFY +300 %, PRISM +262 %, HOOKR +199 %, INU +122 %, WORM +117 %.
- **Pecundang kontrol:** FATCOIN −94 %, FLX −89 %, SHIT −89 %, FLYBRAIN −85 %, XL −84 %, GASOLINU −72 %, MARIO −67 %. Tanpa SL, token yang mati habis sampai ekuitas 0,04–0,15.
- **Bacaan:**
  - Pada token acak, metode ini meredam kerugian dibanding beli-tahan (median −27 % vs −38 %) tetapi memotong runner.
  - Rata-rata positif berasal dari ekor kanan pasar Robinhood Agustus–September yang sedang ramai. Kontrol sendiri juga bias survivor (MC pernah ≥ 2M), jadi hasil nyata di token acak kemungkinan lebih buruk.
  - **Selisih Jewawut vs kontrol (sebut +99 %/+21 % vs u3d +42 %/+6 %) hampir seluruhnya PONS.** Satu token dengan n=12 bukan bukti yang kuat.

### Sensitivitas (108 kombinasi, tidak memilih yang terbaik)

Grid: minKekuatan 1/2/3 × lebar zona 5/8/12 % × jual 30/50 % × inti 20/30/50 % × TP inti 5×/10×.

| kelompok | rata ROI (min – median – maks) | median per token (median grid) | % untung |
|---|---|---|---|
| Jewawut sebut | +71 % – +105 % – +127 % | +17 % | 50 % |
| Jewawut mc2m | +274 % – +353 % – +478 % | +45 % | 64 % |
| Kontrol-15 mc2m | −21 % – +29 % – +52 % | −30 % | 36 % |
| Kontrol semua mc2m | +14 % – +38 % – +76 % | −12 % | 44 % |
| Kontrol semua u3d | +21 % – +45 % – +90 % | 0 % | 52 % |

- Jewawut > kontrol di **108/108** kombinasi, baik untuk mc2m maupun u3d.
- Hasil tidak peka terhadap parameter: rentang grid sempit dibanding selisih antarkelompok. Kesimpulan tidak bergantung pada tuning.

## 5. Validasi kemiripan dengan Jewawut

### (a) PONS: fill simulasi vs tanda B/S di grafik 4H (mc2m = sebut untuk periode ini)

- **Beli simulasi:**
  - 10,2M (19–20 Jul, dasar sesudah lari pertama);
  - 13,0M dan 17,0M (dasar koreksi);
  - 25,0M (24 Jul) dan 25,1M (28 Jul), bekas breakout;
  - 18,0M (1 Aug) dan 20,7M (8 Aug);
  - **26,8M pada 13 Aug 17:00 UTC.** Jewawut: "terjemput semua" 19:17 UTC;
  - 24,8M (14 Aug);
  - **22,3M pada 21 Aug 01:00.** Tanda B Jewawut: ±25M, 20–21 Aug.
- **Jual simulasi:**
  - 14,7–16,3M dan 21,0–24,1M (Jul);
  - 30,8–37,8M (24–27 Jul; 10–13 Aug; 23 Aug), sesuai atap range 36–40M;
  - 27,7M ×2 dan 28,9M, di range 25–32M;
  - 90,5M (27 Aug), **100,2M (28 Aug 14:00)**. Jewawut: "terjemput TP" 28 Aug 23:52;
  - **bag inti 10× pada 190,8M (30 Aug)**.
  - Tanda jual 45M tidak kena: simulasi sudah menjual di 37,8M, lalu harga menembus ke atas tanpa resistance.

| ukuran | hasil | acuan kebetulan |
|---|---|---|
| Fill beli di pita tanda B Jewawut (±10 %, s.d. 31 Aug) | 10/14 | harga acak jatuh di pita B **78 %** |
| Fill jual di pita tanda S | 15/21 | harga acak di pita S **65 %** |
| Aksi bertanggal Jewawut (14 tweet: beli/TP/exit) dengan fill sisi sama ±24 jam, **mode sebut** | **11/14** | waktu acak (±15 hari): **7,0/14** |
| sama, mode mc2m | 7/14 | 6,1/14 |
| Level rencana tertulis (kol_call/tangga) dalam ±10 % dari 6 support terkuat saat tweet | 15/25 | – |

**Kesimpulan kemiripan:**
- Menurut MC, pitanya terlalu lebar untuk membuktikan apa pun.
- Menurut waktu, ada keselarasan yang lumayan: 11 vs 7 kebetulan, p ≈ 0,03. Namun sebagian ikut terbantu karena mode sebut mulai tepat di tweet pertamanya (QUBIT).
- **Yang tidak cocok:**
  - TP PONS 25 Aug (simulasi baru menjual 35 jam kemudian);
  - exit ARGUS 20M (simulasi menahan sampai 23 Sep);
  - serokan OPTIMUS 3,1M (simulasi sudah membeli 5,0M, 42 jam lebih awal);
  - serokan pertama MICRODUCK (mode sebut membeli jauh lebih awal di 23,8M).
- **Basis MC-nya kadang berbeda dari supply kita.** QUBIT "800an" = 405k kita, ARGUS "25M" = 18,5M kita, PONS "38–40M" = 31M kita. Angka level dari tweet tidak bisa dipakai mentah tanpa kalibrasi supply.

## 6. Rekomendasi

**Status saat ini:** MODE HANYA DATA (23 Sep) dan aturan "jangan tambah aturan dulu" masih berlaku. Semua di bawah adalah **usulan**, dan hanya pemilik yang menyalakan.

1. **Paper "SRJ" (S/R-swing Jewawut)**, bukan live.
   - **Token:** semua `tangga_kol` sumber lord_jewawut, ditambah otomatis dari `kol_call` handle `lordjewawut` dengan jenis `rencana` atau `sudah-beli` yang ber-CA (chain robinhood/arc, bukan hanya robinhood: ARGUS ada di arc). Posisi mulai saat tweet pertama (= mode `sebut`), dengan masa pantau 30 hari.
   - **Mesin:** `zonaSr()` pada `fetchKlineOpen(…, "4h", 150)` tiap tutup 4H. Order diperiksa tiap menit memakai snapshot harga dan penjaga harga (pool/GMGN). Parameter baku §2, modal paper $10/token. State per token disimpan di tabel baru (hanya CREATE/ADD COLUMN, pra-uji `ujimig.cjs`). Job baru harus ditambahkan ke `hanyaData.jobIzin` di config **server**.
   - **Wajib sejak hari pertama, pada token yang sama:**
     - (a) **kembaran mekanis**: puncak 7 hari × 0,7/0,5/0,35, jual di 0,95 puncak;
     - (b) **lengan kontrol**: 1 token Robinhood acak per hari yang baru tutup ≥ $2M dan berumur ≥ 3 hari, dijalankan dengan mesin yang sama.
     Tanpa (a) dan (b), paper ini akan "untung" hanya karena memilih pemenang, seperti mode mc2m di atas.
   - **Kriteria naik ke live**, setelah ≥ 30 hari dan ≥ 10 token baru sesudah hari ini:
     - median SRJ > 0 dan > kontrol;
     - SRJ ≥ kembaran mekanis (saat ini kalah);
     - tidak ada satu token yang menyumbang > 50 % laba.
2. **Bila pemilik tetap ingin live**, dasar datanya lebih kuat untuk **jalur TJ yang sudah ada** (`src2/dagang/liveTj.ts`: token Jewawut + tangga + modalDulu, tanpa SL) daripada S/R. Kontribusi riset ini ke TJ yang aman ditambahkan adalah **bag inti dengan limit tinggi**. Di simulasi, TP inti 10× pada PONS (190M) menyumbang ±10,9 dari 12,6 unit laba (hasil 12,15 dari modal inti 1,25). modalDulu (jual 50 % di 2×, sisa di 10×) sudah mendekati ini.
3. **Yang dibutuhkan agar S/R-swing bisa live** (bila paper lolos kriteria). `liveTj.ts` belum mendukung hal-hal ini:
   - **Beli ulang di level yang sama.** TJ mengklaim satu keputusan per level selamanya (`tangga_live` UNIQUE). S/R butuh level dinamis dari `zonaSr` dengan reset (tutup ≥ 1,25× level). Klaimnya perlu berbasis (token, siklus, level-dibulatkan).
   - **Jual sebagian berulang di resistance.** `jualTj(lp, alasan, porsi)` sudah ada, tetapi jual live = persen saldo wallet. Perlu buku besar dagang/inti per token (qty dan modal) supaya porsi jual = 40 % × bag dagang ÷ saldo, dan bag inti tidak ikut terjual.
   - **Limit TP inti** bila harga ≥ 10× rata-rata inti (dua tick berturut, seperti TP TJ).
   - **Anggaran:** tanpa SL, satu token bisa −80 … −94 % (MICRODUCK, UNIPEG, FATCOIN). Modal per token harus uang yang siap hilang. Batas token aktif dan total eksposur memakai `alasanBatasLive`.
   - **Kalibrasi basis MC** bila level diambil dari tweet (lihat §5). Lebih aman memakai zona dari lilin, bukan angka tweet.
4. **Jangan dijalankan pada token acak.** Pada kontrol, median −27 % dan setengah token berakhir rugi. Metode ini bukan sumber edge; ia hanya cara mengelola posisi pada token yang sudah dipilih dengan baik.

## 7. Keterbatasan

- **n kecil:** 12 token Jewawut, dan hasilnya didominasi PONS. Kontrol 36 token hanya dari jendela Aug–Sep, saat pasar Robinhood sedang naik. Kontrol juga bersyarat "MC pernah ≥ 2M" (survivor).
- **Lilin 1H:** urutan di dalam lilin diasumsikan "low dulu". Fill di limit = min(open, level) untuk beli, max(open, level) untuk jual. Slippage mikro-kap bisa melebihi 3 %.
- **Daftar "koin Jewawut" disusun sesudah kejadian** (pemilik tahu PONS menang). Mode `sebut` mengurangi bias ini, tetapi tidak menghilangkannya: token yang ia sebut lalu gagal mungkin tidak tercatat di kol_call.
- **Laba didaur ulang ke pembelian berikutnya** (porsi 1/3 modal awal per fill), sehingga INDEX mc2m menumpuk bag 12 unit. Risiko modal awal tetap ≤ 1 unit.
- **Data sampai 25 Sep ±20:00 WIB.** MUSEBOOK dan ORBIO (sebut 24 Sep) baru berjalan ±1 hari dan hasilnya belum bermakna.
