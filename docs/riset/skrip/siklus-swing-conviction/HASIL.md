# Siklus swing Jewawut (jual di resistance → beli lagi di support) pada kartu conviction Solana (25 Sep 2026)

## PRA-REGISTRASI (ditulis 25 Sep 2026 21:47 WIB, SEBELUM skrip dijalankan; bagian ini tidak diubah sesudah melihat hasil)

**Koreksi pemilik yang diuji.** Keluar "RES" di `support-zona-bt/` menjual 25 % di resistance lalu tidak pernah membeli lagi. Itu bukan cara Lord Jewawut. Caranya: beli di support → jual di resistance → beli lagi di support dengan uang hasil jual → jual lagi di resistance, berulang, dengan bag inti ditahan sampai runner. Simulator yang sudah meniru siklus ini adalah `sr-swing/sim-sr-swing.ts`. Parameter BAKU-nya tidak diubah.

**Data.** Sama persis dengan `support-zona-bt/`: 194 kartu conviction Solana (kartu pertama per token), harga kartu (snapshot ≤ 10 mnt sesudah → snapshot sebelum → open 1H pertama), lilin GMGN 4H dan 1H di `support-zona-bt/data/`. Lilin 1H pra-kartu (`support-zona-1h-bt/`) tidak diperlukan: simulator hanya mengeksekusi mulai waktu kartu dan membaca zona dari lilin 4H. Acuan waktu = 25 Sep 20:55 WIB (`ACUAN_MS=1790344500000`), sama dengan skrip lama. Holdout = kartu ≥ 20 Sep 00:00 WIB. Paruh = in-sample diurutkan menurut waktu kartu, dibelah dua. Matang = kartu + 14 hari ≤ acuan.

**Horizon.** 14 hari: lilin 1H yang tutup ≤ kartu + 14 hari. **30 hari tidak dihitung**: lilin di data hanya sampai kartu + 14 hari dan kartu tertua (4 Sep) baru berumur 21 hari.

**Varian (hasil = bersih per modal 1 unit per kartu; kartu yang tidak pernah membeli = 0):**

| kode | isi |
|---|---|
| **S1** | `simulasi()` dari `sim-sr-swing.ts` **diimpor apa adanya**, param `BAKU` (fee 3 %/fill), mulai = waktu kartu (mode "sebut"). Order beli/jual diperbarui tiap tutup 4H; kartu tanpa zona saat kartu baru bisa membeli sesudah zona terbentuk pada tutup 4H berikutnya. |
| **S2** | Salinan simulator (dicek identik dengan S1 bila tangga dimatikan). Bedanya hanya **tangga awal**: pada set order beli pertama yang tidak kosong (zona saat kartu, atau tutup 4H pertama sesudahnya yang punya zona), level-levelnya **dibekukan** dan diberi porsi 10/20/70 modal awal dari terdekat ke terdalam (2 zona 30/70, 1 zona 100). Selama fase tangga hanya level tangga yang boleh membeli; jual resistance, bag inti 30 %, TP inti 10× berjalan seperti S1. Fase tangga berakhir pada **jual pertama**, bila semua level terisi, atau **7 hari** sesudah tangga dipasang; sisa level tangga dibatalkan dan semua pembelian berikutnya memakai aturan sim (1/3 modal awal per fill, dibatasi kas, level dari zona terbaru). |
| MEK1 / MEK2 | Kembaran mekanis S1 / S2: support = puncak 7 hari × 0,7/0,5/0,35, resistance = puncak 7 hari × 0,95 (`sumber: "mekanis"` di sim), aturan lain sama. |
| E3 | `zona_e3` dari `support-zona-bt/data/hasil.json`: tangga zona 4H saat kartu 10/20/70, jual semua di 3× rata-rata. |
| RES | `zona_res` dari berkas yang sama: tangga zona 4H, jual 25 % sisa tiap resistance, bag inti 44 %, tanpa beli ulang. |
| BH | Beli-tahan: 100 % di harga kartu, dinilai di close 1H terakhir dalam horizon, fee 3 % masuk + 3 % keluar (fee sim). |
| tambahan (informatif, bukan dasar keputusan) | **S2-TBU** = S2 tanpa beli ulang sesudah jual pertama (memisahkan efek "beli lagi"); **S1/S2 fee jual 1 %** (fee beli tetap 3 %; menyamakan model biaya E3/RES yang 3 % modal + 1 % tiap kaki jual); `persen_e3`, `penuh_e3`, `penuh_res` lama sebagai konteks. |

**Pilihan saya (desain yang tidak diatur spesifikasi):**
1. Tangga awal S2 dibekukan pada level zona saat dipasang (manusia memasang tangga DCA sekali), bukan dipindah tiap 4H. Masa berlaku 7 hari disamakan dengan E3/RES dan hook live (`berlakuHari 7`). Alasan: itulah arti "tangga awal di zona support saat kartu"; aturan sim sesudahnya tetap utuh.
2. Token mati (lilin terakhir > 24 jam sebelum akhir horizon/acuan dan harga < 5 % rata-rata harga beli) → sisa bag = 0, sama dengan E3/RES. Selain itu sisa bag dinilai di close 1H terakhir × 0,97 seperti sim.
3. Lilin dengan close ≤ 0 dibuang untuk semua varian, sama dengan skrip lama.
4. "Siklus" = satu deret beli (≥ 1 fill beli) yang diikuti satu deret jual (≥ 1 fill jual dagang/inti). "Beli ulang" = fill beli sesudah jual pertama.
5. Contoh token dipilih secara mekanis dari in-sample: **menang** = kartu S2 untung yang paling dekat median kartu S2 untung; **kalah** = kartu S2 rugi yang paling dekat median kartu S2 rugi; **siklus terbanyak** = siklus S2 terbanyak (seri → |hasil| terbesar). Kartu dengan hasil S2 terbesar juga disebut satu baris.
6. MC fill = harga × supply, supply = mcap_usd/price_usd snapshot kartu.

**Yang dilaporkan per varian:** in-sample (n 144) rata-rata, median, % untung (dari yang masuk), tanpa 2 terbaik, CI90 bootstrap per kartu (5000 iterasi, seed 7, sama dengan skrip lama), paruh 1/2, matang 14 hari, HOLDOUT (belum matang), jumlah masuk dan kapan masuk, siklus dan beli ulang per token (median), ekuitas minimum median, modal terpakai maksimum rata-rata. Selisih BERPASANGAN S2−E3, S2−RES, S2−BH (juga S1−E3, S1−RES, S1−BH, S2−S1, S1−MEK1, S2−MEK2, S2−S2-TBU) dengan CI90.

**Aturan keputusan (ditetapkan sekarang):** S2 dianggap "lebih baik dari E3" hanya bila selisih berpasangan in-sample S2−E3 > 0 dengan CI90 di atas 0, **dan** positif di kedua paruh, **dan** tidak negatif di holdout. Sama untuk RES dan BH. Tanpa itu, kesimpulan = tidak terbukti. Tidak ada live dari riset ini; paling jauh usulan paper.

---

## HASIL (ditulis 25 Sep 2026 21:55 WIB, sesudah skrip dijalankan)

Riset di laptop saja: tanpa ssh, tanpa commit, tanpa perubahan config atau src2. Skrip lama tidak diubah: `sim-sr-swing.ts` diimpor, dan `support-zona-bt/data/hasil.json` hanya dibaca.

**Kontrol mutu:**
- Set kartu sama dengan skrip lama (194 kartu).
- Salinan simulator (`simSiklus`) identik dengan `simulasi()` asli di **582/582** jalan (194 kartu × sr/mekanis/fee 1,5 %). Yang dibandingkan: hasil, semua fill, ekuitas minimum, dan modal maksimum.
- Angka E3/RES in-sample sama dengan laporan lama (+1,6 % / −3,2 %).

### Jawaban singkat

1. **Koreksi pemilik benar.** RES lama memang tidak pernah membeli lagi, jadi itu bukan cara Jewawut. Uji ulang di sini memakai siklus penuh dari `sim-sr-swing.ts` tanpa ubah parameter: jual 40 % bag dagang di resistance, beli lagi di support memakai kas hasil jual, dan bag inti 30 % ditahan sampai 10×. Siklus itu benar-benar terjadi. Di S1, 64 dari 127 kartu yang masuk punya beli ulang (paling banyak 10 siklus per token).
2. **Dengan siklus Jewawut pun, kartu conviction Solana tetap rugi.** Angka in-sample per modal 1:
   - **S1: −6,2 %** (median −21,2 %, CI90 [−18,0; +8,6]);
   - **S2 (tangga 10/20/70): −8,8 %** (median −31,7 %, CI90 [−22,8; +9,9]).
   Hasil paruh 1 sedikit positif (+5,0 % / +1,8 %). Paruh 2 rugi (−17,4 % / −19,4 %).
3. **Aturan keputusan pra-registrasi: S2 GAGAL terhadap ketiga pembanding.**

   | selisih | rata-rata | CI90 | catatan |
   |---|---:|---|---|
   | S2 − E3 | −10,4 % | [−25,0; +9,4] | |
   | S2 − RES lama | −5,6 % | [−19,4; +12,9] | |
   | S2 − beli-tahan | −86,9 % | [−278,5; +34,6] | S2 lebih baik di 121 dari 144 kartu (median selisih +33,7 %), tetapi beli-tahan menang telak di runner seperti KNOTS dan PAID |

4. **Beli ulang sendiri tidak menambah apa-apa.**
   - S2 − S2-TBU (S2 yang sama tanpa beli ulang) = **+0,8 %**, CI90 [−7,6; +11,0].
   - Beli ulang merugikan 39 kartu dan menolong 19. Median S2-TBU −13,2 % lebih baik daripada median S2 −31,7 %.
   - Pada token conviction yang terus turun, uang hasil jual di resistance dibelikan lagi di "support" yang kemudian jebol.
5. **Penyebab utamanya: token terlalu muda.**
   - 157 dari 194 kartu belum punya zona 4H saat kartu.
   - Pada kartu-kartu ini simulator baru membeli sesudah zona terbentuk. S1 masuk di 123 kartu, median **68 jam** sesudah kartu. Harga beli pertama median 0,51× harga kartu, tetapi token tetap lanjut turun: ekuitas minimum median 0,51.
   - Contoh ekstrem **KNOTS**: kartu di MC 208k, dan zona support pertama baru ada 11 Sep di **48M**. S1 membeli 48M/48M/39M lalu berakhir −36 %, padahal beli-tahan +13 617 %.
6. **Kembaran mekanis lebih baik dari S/R, sama seperti di riset sr-swing.**
   - MEK1 in-sample **+24,9 %**, CI90 [+6,3; +55,3]. S1 − MEK1 = −31,1 %, CI90 [−60,4; −14,0]: zona S/R **signifikan lebih buruk** daripada level 0,7/0,5/0,35 × puncak 7 hari.
   - MEK1 tetap bukan kandidat live. 2 kartu teratas (BUTT +1 348 %, PAID +1 085 %) menyumbang 24,3 dari 35,8 unit laba. Paruh 2 −3,8 %. Holdout +1,9 % belum matang. MEK1 juga hanya pembanding, bukan varian calon di pra-registrasi.
7. **Holdout (50 kartu, umur median 2,3 hari, belum matang):** S1 −2,5 %, S2 −2,2 %, E3 +1,0 %, RES −2,4 %, beli-tahan −36,5 %. Holdout belum bisa menguatkan atau menolak apa pun.
8. **Kesimpulan:** siklus jual-atas-beli-bawah gaya Jewawut **tidak memberi edge pada kartu conviction Solana**, jadi tidak ada usulan live. Ringkasan kedua riset:

   | riset | token | hasil |
   |---|---|---|
   | `sr-swing` | token Jewawut sendiri, sudah tua (PONS 13M saat disebut, riwayat berminggu-minggu) | untung, didominasi PONS |
   | riset ini | token conviction yang rata-rata baru berumur beberapa jam | tidak memberi edge |

   Metode S/R butuh grafik yang sudah terbentuk. Pada kartu conviction, grafik baru terbentuk sesudah pump selesai.

### Tabel utama: hasil bersih per modal 1 per kartu (kartu tanpa beli = 0)

| varian | n masuk (in-s. 144) | **in-sample rata-rata** | CI90 | median | % untung (dari masuk) | tanpa 2 terbaik | paruh 1 4–11 Sep (72) | paruh 2 11–19 Sep (72) | matang 14 h (80) | HOLDOUT ≥20 Sep (50) *belum matang* |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|
| **S1** sim persis (1/3 modal) | 127 | **−6,2 %** | [−18,0; +8,6] | −21,2 % | 25 % | −14,3 % | +5,0 % | −17,4 % | +2,3 % | −2,5 % (28 masuk) |
| **S2** tangga 10/20/70 + siklus | 130 | **−8,8 %** | [−22,8; +9,9] | −31,7 % | 23 % | −19,9 % | +1,8 % | −19,4 % | +0,1 % | −2,2 % (25) |
| MEK1 kembaran mekanis S1 | 110 | **+24,9 %** | [+6,3; +55,3] | −2,9 % | 30 % | +8,1 % | +53,6 % | −3,8 % | +48,0 % | +1,9 % (27) |
| MEK2 kembaran mekanis S2 | 105 | +11,8 % | [−3,0; +36,2] | 0,0 % | 36 % | −1,5 % | +29,7 % | −6,0 % | +26,7 % | −12,2 % (25) |
| E3 lama (tangga zona 4H, jual semua 3×) | 22 | +1,6 % | [−4,9; +7,0] | 0,0 % | 36 % | −1,1 % | +3,0 % | +0,2 % | +5,6 % | +1,0 % (6) |
| RES lama (jual 25 %, tanpa beli ulang) | 22 | −3,2 % | [−5,0; −1,7] | 0,0 % | 23 % | −3,6 % | −2,7 % | −3,7 % | −2,4 % | −2,4 % (6) |
| BH beli-tahan di harga kartu | 144 | +78,1 % | [−40,6; +267,8] | −86,0 % | 15 % | −37,8 % | +166,9 % | −10,8 % | +142,6 % | −36,5 % (50) |
| *tambahan:* S2-TBU (tanpa beli ulang) | 130 | −9,6 % | [−18,5; +3,2] | −13,2 % | 32 % | −16,1 % | −2,7 % | −16,5 % | −1,6 % | −2,6 % |
| *tambahan:* S1 fee jual 1 % | 127 | −3,5 % | [−15,7; +11,8] | −19,7 % | 25 % | −11,9 % | +8,4 % | −15,5 % | +5,5 % | −1,9 % |
| *tambahan:* S2 fee jual 1 % | 130 | −6,1 % | [−20,8; +13,2] | −30,2 % | 25 % | −17,6 % | +4,8 % | −17,1 % | +3,1 % | −1,3 % |
| *konteks:* persen 1/0,7/0,5 + E3 lama | 144 | +12,0 % | [−4,7; +27,4] | −10,8 % | 45 % | +9,4 % | +16,6 % | +7,4 % | +11,8 % | −2,9 % |
| *konteks:* penuh + RES lama | 144 | +142,1 % | [−22,4; +389,2] | −68,9 % | 19 % | −21,4 % | +238,0 % | +46,1 % | +212,1 % | −35,5 % |

**Fee.** S1/S2 membayar 3 % di tiap fill jual, sedangkan E3/RES hanya 1 %. Dengan fee jual 1 %, S2 menjadi −6,1 %, dan kesimpulannya tetap sama (S2f1 − E3 = −7,7 % [−22,9; +12,6]).

### Siklus, modal, ekuitas (in-sample, kartu yang masuk)

| varian | siklus beli→jual: median / rata / maks | sebaran siklus 0 / 1 / 2 / ≥3 | beli ulang: median / rata | kartu dengan beli ulang | ekuitas min median | modal maks terpakai rata (semua kartu / yang masuk) |
|---|---|---|---|---:|---:|---|
| S1 | 1 / 1,57 / 10 | 59 / 26 / 13 / 29 | 1 / 2,57 | 64 dari 127 | 0,51 | 80 % / 91 % |
| S2 | 0 / 1,34 / 9 | 68 / 30 / 9 / 23 | 0 / 2,12 | 58 dari 130 | 0,42 | 88 % / 97 % |
| MEK1 | 1 / 2,57 / 13 | 40 / 19 / 11 / 40 | 2 / 3,48 | 62 dari 110 | 0,58 | 62 % / 81 % |
| MEK2 | 1 / – / – | – | 1 / – | 64 dari 105 | 0,56 | 67 % / 92 % |
| S2-TBU | 0 | – | 0 | 0 | 0,53 | 84 % / 93 % |

- **Siklus di S2 sedikit** (median 0) karena 68 dari 130 kartu tidak pernah menyentuh resistance ≥ 1,25× rata-rata modal. Posisinya hanya dibeli lalu turun.
- **Modal hampir selalu terpakai penuh.** Tangga S2 mayoritas satu level: 135 dari 168 tangga, karena token muda biasanya hanya punya 1 zona berkekuatan ≥ 2. Jadi porsi 10/20/70 praktis berubah menjadi "100 % di satu support".

### Selisih berpasangan (kartu sama, CI90 bootstrap per kartu)

| selisih | in-sample | paruh 1 | paruh 2 | matang 14 h | holdout (belum matang) |
|---|---|---|---|---|---|
| **S2 − E3** | **−10,4 %** [−25,0; +9,4] | −1,2 % [−22,6; +24,3] | −19,5 % [−39,3; +6,5] | −5,5 % [−28,5; +20,8] | −3,3 % [−16,3; +6,7] |
| **S2 − RES lama** | **−5,6 %** [−19,4; +12,9] | +4,4 % [−16,2; +31,0] | −15,6 % [−33,2; +9,5] | +2,5 % [−17,6; +27,6] | +0,2 % [−8,5; +8,3] |
| **S2 − beli-tahan** | **−86,9 %** [−278,5; +34,6] | −165,2 % [−515,2; +47,7] | −8,6 % [−80,0; +51,5] | −142,5 % [−487,4; +48,9] | +34,3 % [+14,3; +53,2] |
| S1 − E3 | −7,8 % [−20,6; +9,2] | +2,0 % [−17,3; +24,3] | −17,6 % [−35,0; +3,1] | −3,3 % [−23,0; +19,6] | −3,5 % [−11,9; +3,0] |
| S1 − RES lama | −3,0 % [−14,7; +11,5] | +7,7 % [−11,1; +30,5] | −13,7 % [−27,7; +5,8] | +4,7 % [−12,6; +27,0] | −0,1 % [−3,5; +4,3] |
| S1 − beli-tahan | −84,3 % [−275,7; +35,7] | −161,9 % [−516,3; +48,9] | −6,6 % [−75,2; +54,3] | −140,2 % [−486,4; +50,8] | +34,0 % [+11,7; +54,4] |
| S2 − S1 | −2,6 % [−8,6; +3,9] | −3,3 % [−12,6; +5,4] | −1,9 % [−9,8; +6,5] | −2,2 % [−12,0; +5,7] | +0,3 % [−6,9; +6,9] |
| S1 − MEK1 | **−31,1 % [−60,4; −14,0]** | −48,6 % [−90,5; −11,8] | −13,6 % [−40,1; +15,0] | −45,7 % [−81,2; −11,0] | −4,4 % [−16,7; +6,2] |
| S2 − MEK2 | −20,6 % [−43,8; −2,1] | −28,0 % [−70,3; +1,5] | −13,3 % [−31,5; +9,5] | −26,6 % [−59,4; +1,0] | +10,0 % [−1,0; +22,5] |
| S2 − S2-TBU (efek beli ulang) | +0,8 % [−7,6; +11,0] | +4,4 % [−9,3; +21,1] | −2,8 % [−9,9; +7,3] | +1,8 % [−12,3; +18,4] | +0,4 % [−0,9; +2,1] |
| S2 − persen+E3 | −20,8 % [−38,9; +0,7] | −14,8 % [−41,7; +10,8] | −26,7 % [−53,1; +1,4] | −11,7 % [−39,1; +12,3] | +0,7 % [−21,8; +22,3] |

**Subset kartu yang sudah punya zona 4H saat kartu** (28 in-sample, pembanding paling sepadan untuk E3/RES):

| varian / selisih | hasil |
|---|---|
| S1 | −23,4 % |
| S2 | −18,1 % |
| E3 | +8,2 % |
| RES | −16,4 % |
| beli-tahan | −43,6 % |
| S2 − E3 | −26,3 % [−61,7; +2,7] |
| S2 − RES | −1,7 % [−17,7; +12,8] |
| **S2 − S2-TBU** | **−11,0 %** [−28,8; +2,0] |

Di subset ini, beli ulang malah merugikan.

### Kapan masuk (kartu tanpa zona saat kartu)

| kelompok | kartu | S1 masuk | jeda median ke beli pertama | S2 masuk | S2 jeda |
|---|---:|---:|---:|---:|---:|
| tanpa zona 4H saat kartu (definisi lama), semua | 157 | **123** | 68 j (1–3 hari: 59, 3–7 hari: 51) | 123 | 70 j (≥ 7 hari: 17) |
| … in-sample | 116 | 101 | 70 j | 103 | 77 j |
| … holdout | 41 | 22 | 58 j | 20 | 42 j |
| punya zona saat kartu, semua | 37 | 32 | 7 j | 32 | 25 j |

- **Order beli S1 sudah ada di lilin eksekusi pertama** pada 6 dari 157 kartu tanpa zona. Menurut definisi sim, harga acuannya adalah close 4H dengan kedalaman ≤ 60 %, bukan harga kartu dengan 0,4×.
- **Order beli pernah terbentuk** pada 131 dari 157 kartu, dengan median 55 jam sesudah kartu.
- **Tangga S2** terpasang di 168 kartu:
  - jumlah level: 1 level 135, 2 level 11, 3 level 22;
  - level yang terisi: 162 dari 223;
  - fase tangga berakhir karena: semua level terisi 130, lewat 7 hari 20, jual pertama 7, dan 11 belum berakhir sampai akhir horizon.
- **Harga beli pertama S1 ÷ harga kartu:** p25 0,13, median 0,51, p75 0,93, dan 29 dari 127 di atas harga kartu. Rata-rata harga tangga S2 ÷ harga kartu: median 0,30.

### Contoh untuk dicek di grafik (dipilih mekanis sesuai pra-registrasi, fill S2, waktu WIB, MC = harga × supply snapshot)

**Menang, paling dekat dengan median pemenang S2: BRAINLET** (`3HC5wu2PmpSEgXKgS2r7TDCDCg7xsotx32Ym7ubzN1NX`)
- Kartu: 07 Sep 14:34, MC 160k.
- Hasil: S2 +38,4 %, S1 +59,8 %, MEK2 −81,9 %, E3/RES 0 (tidak masuk), beli-tahan −86,4 %.
- Tangga: dipasang 10 Sep 19:00 dengan 1 level di 20k (100 %).

| # | waktu | sisi | MC | USD | alasan |
|---:|---|---|---:|---:|---|
| 1 | 10 Sep 21:00 | BELI | 20k | 1,000 | tangga 100 % |
| 2 | 20 Sep 03:00 | JUAL | 36k | 0,481 | resistance |
| 3 | 21 Sep 00:00 | JUAL | 36k | 0,288 | resistance |

Sisa bag dinilai 0,615 di akhir horizon, dengan kas 0,769.

**Kalah, paling dekat dengan median pecundang S2: PERPCAT** (`5qSo7XuuMJ16iqHqVMEwgvG3BTREuHXXBGkpipw8uVD7`)
- Kartu: 08 Sep 07:06, MC 250k.
- Hasil: S2 −46,3 %, S1 −60,1 %, MEK2 −36,7 %, beli-tahan −97,6 %.
- Tangga: dipasang 09 Sep 15:00 dengan 1 level di 13k (100 %).

| # | waktu | sisi | MC | USD | alasan |
|---:|---|---|---:|---:|---|
| 1 | 10 Sep 06:00 | BELI | 13k | 1,000 | tangga 100 % |
| 2 | 11 Sep 19:00 | JUAL | 27k | 0,570 | resistance |
| 3 | 12 Sep 05:00 | BELI | 29k | 0,333 | support |
| 4 | 13 Sep 01:00 | BELI | 20k | 0,237 | support |
| 5 | 18 Sep 14:00 | JUAL | 27k | 0,511 | resistance |
| 6 | 18 Sep 15:00 | BELI | 20k | 0,333 | support |
| 7 | 18 Sep 19:00 | BELI | 13k | 0,178 | support |

Siklusnya terjadi persis seperti cara Jewawut: jual 27k → beli lagi 29k/20k → jual 27k → beli lagi 20k/13k. Token lalu tidak pernah naik lagi, dan bag akhir hanya bernilai 0,537.

**Siklus terbanyak: INCOGINU** (`Cp6AVzuSJ8pDCkYGBxAX3p9Dk77pHSsd35yHh19GJC3i`)
- Kartu: 10 Sep 21:30, MC 240k.
- Hasil: S2 +29,5 %, S1 +18,4 %, MEK2 +36,1 %, beli-tahan −42,7 %.
- Aktivitas: 9 siklus, 19 beli ulang, 41 fill. Daftar lengkap ada di `data/ringkasan.md`. Potongan penting:

| # | waktu | sisi | MC | USD | alasan |
|---:|---|---|---:|---:|---|
| 1 | 10 Sep 22:00 | BELI | 267k | 1,000 | tangga 100 % (level 424k dari close 4H 19:00; harga sudah di bawahnya → terisi di open) |
| 2–4 | 11–13 Sep | JUAL ×3 | 408k | 0,40 / 0,24 / 0,14 | resistance |
| 5–6 | 15 & 17 Sep | BELI ×2 | 85k, 128k | 0,333 ×2 | support |
| 7–13 | 17–18 Sep | JUAL ×7 | 408k–776k | 0,79 … 0,07 | resistance |
| 14–16 | 18 Sep 23:00 – 19 Sep 03:00 | BELI ×3 | 808k, 477k, 424k | 0,333 ×3 | support |
| 17 | 19 Sep 03:00 | JUAL | 459k | 0,254 | resistance |
| 18–40 | 19–23 Sep | 13 beli / 10 jual | 337k–959k | | |
| 41 | 24 Sep 01:00 | BELI | 256k | 0,258 | support |

Dua sifat simulator BAKU yang perlu diketahui saat mencocokkan dengan grafik:
- **(a) Beli bisa langsung terisi.** Level order dihitung dari close 4H terakhir. Bila harga sudah jatuh di bawah level itu, beli terisi langsung di open (fill #1).
- **(b) Jual bisa di bawah harga beli terakhir.** Level jual = resistance ≥ 1,25× rata-rata modal **seluruh bag**, bukan harga lot terakhir. Karena itu simulator bisa membeli di 808k lalu menjual di 459k (#14 → #17).

Keduanya sifat asli `sim-sr-swing.ts`. Tidak diubah sesuai perintah.

**Hasil S2 terbesar in-sample:**
- INU +1 001 % (S1 +762 %, beli-tahan +29 %).
- 5 teratas: INU, ALLINU +562 %, ETAC +339 %, ALICE +319 %, MUCHWOW +194 %.
- 5 terbawah: Doggo, HUHCAT, 🕯️, MAXI, POLLY, masing-masing −90 … −99 %.
- 2 teratas menyumbang +15,6 unit, sedangkan total bersih S2 in-sample −12,7 unit.

### PASCA-HASIL (tidak dipra-registrasi; hanya informasi, tidak untuk memilih)

- **MEK1 − E3:**

  | irisan | selisih | CI90 |
  |---|---:|---|
  | in-sample | +23,3 % | [+3,7; +53,5] |
  | paruh 1 | +50,6 % | [+8,6; +92,2] |
  | paruh 2 | −4,0 % | [−28,7; +19,5] |
  | holdout | +0,8 % | [−14,7; +17,2] |

  MEK1 − persen+E3 = +12,9 % [−5,2; +43,7] (paruh 2 −11,2 %). Artinya "kembaran mekanis" hanya menang di paruh 1, lewat runner BUTT, PAID, KNOTS, dan INU.
- **Pada runner, MEK1 masuk jauh lebih awal daripada S1.** Levelnya dari puncak 7 hari tersedia sejak lilin 4H pertama, sedangkan zona S/R baru muncul sesudah pump.

  | token | MEK1 | S1 |
  |---|---:|---:|
  | PAID | +1 085 % | −62 % |
  | KNOTS | +690 % | −36 % |

  Inilah inti perbedaan S/R dan mekanis pada token muda.

### Keterbatasan

1. **Horizon 30 hari tidak bisa dihitung.** Lilin hanya sampai kartu + 14 hari, dan kartu tertua baru berumur 21 hari. 64 dari 144 kartu in-sample belum matang 14 hari.
2. **Urutan dalam satu jam tidak diketahui.** Eksekusi memakai lilin 1H dengan urutan "low dulu", sama dengan sim. Slippage mikro-kap bisa melebihi fee 3 %.
3. **Banyak irisan dilaporkan.** Satu CI yang kebetulan tidak mencakup 0 tidak boleh dipakai memilih varian. MEK1 hanyalah pembanding.
4. **Desain tangga S2 adalah pilihan saya** (level beku, 7 hari, berakhir di jual pertama). Karena 135 dari 168 tangga hanya 1 level, porsi 10/20/70 jarang benar-benar teruji. Hanya 22 kartu yang punya 3 level.
5. **Saringan produksi tidak direplikasi.** Saringan GMGN, `/mute`, dan cache tolak produksi tidak ada di sini, sama dengan riset lama. Level yang ditulis manusia juga tidak diuji.
6. **Holdout belum matang** (umur median 2,3 hari).

### Rekomendasi (status: MODE HANYA DATA & "jangan tambah aturan dulu" tetap berlaku; hanya pemilik yang menyalakan)

1. **Jangan live apa pun dari riset ini.** S1/S2 gagal aturan keputusan terhadap E3, RES, dan beli-tahan.
2. **Jangan pasang siklus S/R pada kartu conviction Solana.** Tokennya terlalu muda, dan zona baru muncul sesudah pump. Siklus jual-atas-beli-bawah pada token yang terus turun hanya mendaur uang ke support yang jebol.
3. **Bila pemilik tetap ingin cara Jewawut, pakai pada token yang sudah punya grafik.** Contohnya token ≥ 7 hari seperti PONS/INDEX. Jalannya paper dengan kembaran mekanis dan lengan kontrol, seperti usulan `sr-swing/HASIL-SR-SWING.md` §6. Riset itu juga menunjukkan bahwa nilainya ada pada **pemilihan token**, bukan pada mesin swing.

### Berkas

| berkas | isi |
|---|---|
| `bt-siklus-swing.ts` | `npx tsx docs/riset/skrip/siklus-swing-conviction/bt-siklus-swing.ts`. Isinya: mengimpor `simulasi()` asli (S1); salinan `simSiklus` dengan opsi tangga / tanpa beli ulang / fee jual (S2, MEK2, S2-TBU, f1) beserta cek identik; membaca E3/RES dari `support-zona-bt/data/hasil.json` |
| `data/hasil.json` | `kontrol`, `ringkasan` (per kelompok × varian: rata-rata, median, CI90, siklus, modal, ekuitas, selisih berpasangan), `masuk` (kapan masuk, tangga), `contoh` (3 token dengan fill + MC), dan `perKartu` (semua varian, fill S1/S2) |
| `data/ringkasan.md` | Semua tabel lengkap per kelompok, termasuk subset punya/tanpa zona, dan daftar fill contoh |
