# Trader yang benar-benar profit — dari tape kita sendiri (25 September 2026)

Pertanyaan pemilik: dompet/handle mana yang **benar-benar** untung, bagaimana cara mereka untung, dan apakah bot bisa
menirunya dengan jeda 1–3 menit. Semua angka di bawah dihitung dari data kita sendiri (dt_tape, rh_tape, wb_tape),
tanpa angka karangan. Data mentah ringkas: `trader-profit-25sep.json` (53 trader kokoh + hasil simulasi ikut).

**Jawaban singkat.**

1. Ada trader yang untung secara konsisten, dan keuntungannya **berlanjut ke periode berikutnya** (uji maju: 23 dari 26
   trader Solana yang dipilih sebelum 23 September 12:00 UTC tetap untung sesudahnya).
2. Tetapi hampir semuanya **sniper/bot peluncuran**: masuk pada menit 0–4 umur token di kapitalisasi pasar (MC) $3,6 rb–$10 rb,
   keluar dalam 0,1–3 menit. Keuntungan mereka **adalah kecepatan**. Bila diikuti di harga mereka sendiri (jeda 0),
   pengikut dengan biaya kita untung **+$5,87 per posisi $40**. Dengan jeda nyata ±20 detik sampai 3 menit, harga
   sudah naik median +16 % s.d. +22 % dan pengikut **rugi −$2,4 s.d. −$4,8 per posisi**.
3. Trader "manusia" (pegang ≥10 menit) yang kokoh jumlahnya sedikit (14 dari 53), dan jumlah trader yang lolos saringan
   kokoh hanya sekitar dua kali lipat dari yang lolos karena kebetulan. Kandidat untuk dipantau lewat paper ada, tetapi
   buktinya tipis (7–46 posisi terisi).
4. **Tidak ada aturan "copy dompet" yang siap live.** Yang bisa dipakai: saringan kelas dompet, anti-kejar 1,05×,
   syarat latensi, dan skor dompet sebagai bobot konfluensi (lihat §6).

---

## 1. Data dan batasnya (baca dulu)

Ekspor **satu kali** dari server (25 September 18:28 WIB, `nice -n 15`, baca saja, ±1 menit CPU), berkas sementara di
server sudah dihapus. Semua analisis di laptop. Skrip: folder scratchpad sesi `riset-trader/` (`bangun.cjs`,
`analisis.cjs`, `sim.cjs`, `sim2.cjs`, `sim3.cjs`).

| sumber | baris | rentang | isi |
|---|---:|---|---|
| `dt_tape` (degentape) | 228.074 | **21 Sep 16:31 – 25 Sep 11:27 UTC (3,8 hari)** | harga + MC + USD per transaksi → jumlah token eksak; Solana + Robinhood |
| `rh_tape` (rhtrenches) | 30.286 | 10 – 25 Sep (15,3 hari) | jumlah token + harga; 126 dompet |
| `wb_tape` (whobought) | 291.943 | 10 – 22 Sep 20:25 UTC (berhenti) | **hanya USD**, tanpa jumlah token dan tanpa harga |

Pembersihan (semua dihitung, bukan ditebak):

- **Bukan memecoin dibuang**: 44.186 transaksi token berumur >60 hari, 26.330 stabil/mayor (USDC, USDT, WETH, WBTC,
  ZEC, HYPE, PUMP, dll.), 6.047 token saham (TSLAx, NVDAx, dll.). Tanpa ini, "trader terbaik" di whobought adalah dompet
  yang "untung" $28 rb dari USDT — artefak.
- **Harga rh_tape dikoreksi pada 2.861 baris.** Untuk transaksi yang sama, harga rh_tape (jual `cash_leg`) bisa 2–15×
  lebih rendah daripada dt_tape; jumlah tokennya benar, harga salah. Dikoreksi memakai MC ÷ suplai token.
- Posisi dibuang: 30.171 posisi yang transaksi pertamanya jual (dibuka sebelum tape mulai), 1.401 jual > beli (token masuk
  dari luar), 777 debu (beli < $10), 138 ada transfer.
- **Kelengkapan feed buruk.** Untuk dompet yang sama pada jam yang sama, whobought hanya memuat **39 % beli / 32 % jual**
  (62 % / 59 % nilai USD) dari yang dicatat degentape; degentape memuat 62 % beli / 80 % jual dari whobought. Artinya
  setiap feed kehilangan transaksi.
- Karena itu dipakai dua mode:
  - **eksak** (utama): posisi yang semua transaksinya punya jumlah token. Tutup = terjual ≥90 %. Solana eksak praktis
    hanya **21–25 Sep**; Robinhood 10–25 Sep.
  - **perkiraan** (sekunder): posisi Solana dari whobought, PnL = USD jual − USD beli, "tutup" = ada jual, tidak ada beli
    sesudah jual terakhir, sepi ≥6 jam. Kalibrasi aturan ini pada posisi eksak: presisi 94 %, recall 95 %. Tetapi pada 60
    posisi yang tercatat di kedua feed, tanda PnL whobought sama dengan degentape hanya **80 %**, dan galat median **19 %
    modal**. Angka mode perkiraan = indikasi saja.

| mode | posisi | tertutup | dompet |
|---|---:|---:|---:|
| Solana eksak | 23.383 | 18.447 | 710 |
| Solana perkiraan | 55.994 | 23.117 | 6.026 |
| Robinhood eksak | 8.044 | 3.717 | 1.155 |

## 2. PnL terealisasi per trader

Definisi: per (chain, dompet, token), USD jual − USD beli, hanya token yang sudah tutup. Token belum dijual dicatat
terpisah (`posisiBelumDijual` di JSON) dan diberi angka "konservatif" (sisa bernilai nol bila tidak bergerak >24 jam).

**Populasi (mode eksak, trader dengan ≥10 posisi tutup): 318 trader, hanya 106 (33 %) untung.**
Jumlah PnL terealisasi mereka: Solana **−$138,9 rb**, Robinhood **−$690,2 rb**. Kebanyakan trader yang kita pantau rugi.

**Saringan kokoh**: ≥10 token tutup, total > 0, total tanpa token terbaik > 0, paruh waktu pertama dan kedua
masing-masing > 0.

| mode | trader ≥10 posisi | lolos kokoh | lolos bila PnL dikocok acak (30 kali) |
|---|---:|---:|---|
| eksak | 318 | **53** (Solana 45, Robinhood 8) | median **25** (17–44) |
| semua (termasuk perkiraan) | 939 | 179 | median 131 (113–151) |

Jadi sekitar separuh trader "kokoh" bisa lolos hanya karena kebetulan. Saringan ini sendiri belum bukti keahlian.
Bukti yang lebih kuat adalah uji maju (§3).

Kelas dari 53 trader kokoh eksak (kelas diberi dari perilaku, bukan dari nama):

| kelas | aturan | Solana | Robinhood |
|---|---|---:|---:|
| bot | >60 transaksi dalam satu jam | 25 | 0 |
| sniper | median pegang <2 menit dan umur token <10 menit | 6 | 0 |
| kilat | median pegang <10 menit | 6 | 2 |
| manusia | selebihnya | 8 | 6 |

## 3. Uji maju — apakah untungnya berlanjut?

Trader dipilih **hanya** dengan posisi yang dibuka dan ditutup sebelum titik potong (Robinhood 19 Sep 00:00 UTC;
Solana eksak 23 Sep 12:00 UTC), lalu diukur pada posisi yang dibuka sesudahnya.

| kelompok | dipilih | aktif sesudahnya | posisi | PnL sesudah (trader sendiri) | trader positif |
|---|---:|---:|---:|---|---|
| Solana eksak | 28 | 26 | 2.458 | **+$167,6 rb dari modal $895 rb (+18,7 %)** | 23/26 (22/26 tanpa token terbaik) |
| Robinhood eksak | 4 | 3 | 26 | −$10,4 rb | 1/3 |
| Pembanding: semua trader ≥10 posisi sebelum potong, tanpa yang terpilih | — | — | ±6.070 | ≈ −$68 rb dari $3,10 jt (≈ −2,2 %) | — |
| Solana perkiraan, kelas manusia | 43 | 43 | 447 | +$15,2 rb dari $399 rb (+3,8 %) | 21/43 (seperti lempar koin) |

Kesimpulan: **keunggulan trader Solana yang kokoh itu nyata dan berulang**, tetapi yang berulang adalah kelas bot/sniper
(NATE9169 +$29,6 rb sesudah potong, Gladey +$17,4 rb, buddhaaaaa +$13,8 rb, alphaprophet +$13,2 rb, Dolo +$12,1 rb,
notdecu +$11,2 rb, rikz_ +$10,6 rb, trunoest +$10,3 rb). Di Robinhood, dan untuk trader "manusia" Solana dari data
perkiraan, tidak ada bukti keunggulan yang berlanjut.

## 4. Cara mereka untung — kokoh vs rugi (mode eksak, median per trader)

| ciri | Solana kokoh (45) | Solana rugi (164) | Robinhood kokoh (8) | Robinhood rugi (48) |
|---|---:|---:|---:|---:|
| persen posisi menang | **59 %** | 26 % | **60 %** | 29 % |
| MC saat beli pertama | **$8,2 rb** | $20,5 rb | $105 rb | $187 rb |
| umur token saat beli | **1,3 menit** | 7,6 menit | 103 menit | 259 menit |
| lama pegang | **1,8 menit** | 7,5 menit | **16 menit** | 49 menit |
| beli pertama | $301 | $221 | $997 | $999 |
| menambah per posisi | 0,69 kali | 1,07 kali | 1,39 | 1,23 |
| dari tambahan: saat harga turun / naik | **15 % / 75 %** | 34 % / 53 % | 27 % / 61 % | 28 % / 59 % |
| harga jual pertama ÷ rata-rata beli | **1,05×** | 0,80× | 1,00× | 0,81× |
| kelipatan median posisi **kalah** | **0,85×** | 0,63× | **0,71×** | 0,63× |
| kelipatan median posisi menang | 1,26× | 1,21× | 1,28× | 1,23× |
| posisi dijual dalam ≥2 gelombang | 4 % | 7 % | 20 % | 23 % |
| maksimum transaksi per jam | 64 | 30 | 18 | 14 |

Yang **membedakan** pemenang bukan besar kemenangan (1,26× vs 1,21×), melainkan:

1. **Rugi kecil.** Posisi kalah ditutup di 0,85× (Solana) / 0,71× (Robinhood), yang rugi membiarkan sampai 0,63×.
2. **Tidak menambah saat turun.** 75 % tambahan pemenang Solana dilakukan saat harga sudah di atas harga beli pertama
   (menambah ke kekuatan); yang rugi menambah saat turun dua kali lebih sering (34 % vs 15 %).
3. **Masuk jauh lebih awal dan keluar jauh lebih cepat** (Solana: menit ke-1, MC $8 rb, pegang <2 menit). Ini
   pola sniper, dan inilah bagian yang tidak bisa ditiru dengan jeda.
4. Ukuran beli tidak membedakan (±$300 Solana, ±$1.000 Robinhood).

Tingkat posisi (semua trader, eksak), ROI agregat:

- **MC saat masuk, Solana**: <$10 rb **+18,6 %** (menang 48 %); $10–30 rb +1,8 %; $30–100 rb −8,2 %; $100–300 rb −20 %;
  $300 rb–1 jt −23 %; $1–3 jt −14 %. **Robinhood**: <$10 rb +81 % (sedikit, 207 posisi, dipengaruhi ekor), $10–30 rb
  +13 %, $30–100 rb +5 %, di atas $100 rb negatif.
- **Lama pegang, Solana**: ≤30 menit ≈ impas; 30–120 menit −8 %; 2–12 jam −13 %; >12 jam −12 %.
- **Beli pertama, Solana**: $200–500 +6,6 % (terbaik); >$1.000 −15 % s.d. −19 %.
- **Jam WIB**: Solana 16:00–20:00 +4,8 % (lainnya negatif); Robinhood 12:00–16:00 +13,5 %. Efek lemah, jangan dipakai
  sendirian.
- Jual dalam ≥3 gelombang terlihat jauh lebih untung (+30 % Solana) — **ini look-ahead**: orang hanya bisa jual bertahap
  bila harga naik. Jangan dijadikan aturan masuk.

## 5. Bisakah ditiru dengan jeda bot?

Simulasi: pengikut membeli $40 pada harga transaksi tape pertama (token yang sama, dompet mana pun) sesudah jeda, batas
tunggu 5 menit (lewat = tidak terisi, tidak dihitung untung/rugi). Keluar mengikuti setiap jual trader dengan jeda yang
sama dan porsi yang sama. Biaya seperti `lib-bt.ts` FEE_DEFAULT: Solana 2,25 % + selip 1,5 % per sisi + $0,207 per
transaksi; Robinhood 2 % + 1,5 % + $0,27. Untung per posisi dipotong maksimum 9× modal (menjinakkan harga cacat).

| kelompok (posisi tutup eksak) | jeda 0 (harga trader) | jeda 60 dtk | jeda 120 dtk | jeda 180 dtk |
|---|---|---|---|---|
| Populasi semua trader non-bot | −$2,85/posisi (menang 27 %) | — | −$6,35 (21 %) | — |
| 53 trader kokoh, di dalam sampel | **+$7,34** (48 %) | −$2,63 (22 %) | −$3,37 (22 %) | −$4,22 (22 %) |
| — kelas manusia saja | +$12,19 | −$0,28 | −$0,27 | −$0,01 |
| **Uji maju** (dipilih sebelum potong, posisi sesudah potong) | **+$5,87** (2.484 posisi) | −$3,55 | **−$3,75** (1.362 terisi) | −$4,83 |

Sebabnya terlihat langsung: median harga masuk pengikut **+17 % s.d. +22 %** di atas harga isi trader kokoh (populasi
hanya +3 %), karena trader kokoh membeli tepat sebelum lonjakan. Tingkat menang jatuh dari 48 % ke 22 %.

**Anti-kejar** (batal bila harga saat eksekusi > X × harga isi trader), uji maju, jeda 120 dtk:
tanpa batas −$3,75/posisi → ≤1,3× −$1,66 → ≤1,1× −$1,33 → **≤1,05× −$0,95**. Mengurangi rugi ±75 %, tetapi tidak
membalik menjadi untung. Di dalam sampel, kokoh non-bot jeda 120 dtk dengan ≤1,1×: +$1,63/posisi (283 posisi, tanpa
posisi terbaik hanya +$101) — terlalu tipis untuk dipercaya.

**Latensi feed** (2 hari terakhir, detik dari transaksi on-chain sampai diterima server, kuartil 25/50/75/90):
rh_tape **0,9 / 1,2 / 1,5 / 21,7**; dt_tape Robinhood 9 / 15 / 23 / 87; dt_tape Solana 16 / **32** / 104 / 170;
whobought 8 / 14 / 20 / 29.

**Jeda pendek** (<20 dtk) **tidak bisa diuji**: deret harga dari tape terlalu jarang; jeda "5 detik" menghasilkan tunda
nyata median 21 dtk (Solana) dan 50 dtk (Robinhood).

- Solana kokoh, tunda nyata ±21 dtk: −$2,41/posisi, harga sudah +17 %. Sniper Solana tidak bisa diikuti lewat feed mana
  pun yang kita punya.
- Robinhood kokoh (8 trader, di dalam sampel): tunda nyata ±50 dtk **+$3,83/posisi** (185 terisi), ±90 dtk +$0,99,
  ±120 dtk −$0,19, ±175 dtk −$1,90. Hanya Robinhood yang punya jendela, dan hanya bila eksekusi <1 menit dari feed
  rh_tape yang cepat (1,2 dtk). Uji maju Robinhood tidak mendukung (hanya 4 trader, 26 posisi, rugi).

## 6. Aturan konkret untuk bot (usulan, belum ada yang boleh live)

1. **Jangan copy dompet kelas sniper/bot/kilat.** Syarat: median pegang ≥10 menit, median umur token saat beli ≥5 menit,
   ≤60 transaksi per jam. 39 dari 53 trader kokoh (kelas bot, sniper, kilat) gugur di sini. Bukti: uji maju di harga mereka +$5,87/posisi, tetapi
   dengan jeda 60–180 dtk −$3,55 s.d. −$4,83/posisi.
2. **Anti-kejar 1,05×**: batalkan beli ikut bila harga eksekusi > 1,05 × harga isi trader (lebih ketat dari 1,3× yang
   sekarang untuk Robinhood). Bukti: uji maju −$3,75 → −$0,95/posisi. Ini pelindung modal, bukan sumber untung.
3. **Latensi**: copy hanya dipertimbangkan di **Robinhood**, sinyal dari **rh_tape** (median 1,2 dtk), eksekusi total
   ≤60 dtk sejak transaksi trader. Di Solana jangan copy dari dt_tape/whobought (median 14–32 dtk; sudah +17 % pada ±21 dtk).
4. **Skor dompet sebagai bobot, bukan pemicu.** Hitung ulang harian dari data sebelum hari itu: ≥10 posisi tutup eksak,
   total > 0, total tanpa token terbaik > 0, dua paruh waktu > 0. Skor ini terbukti berlanjut (23/26 Solana tetap positif
   sesudahnya, +18,7 % vs populasi ≈ −2,2 %). Pakai untuk menaikkan keyakinan konfluensi ("siapa yang membeli"), sejalan
   dengan temuan 24 September bahwa yang positif hanya "conviction".
5. **Zona MC Solana**: jangan ikut beli dompet di MC $30 rb – $3 jt hanya karena dompet itu membeli — posisi di zona itu
   rugi agregat −8 % s.d. −23 % bahkan untuk trader aslinya. Zona positif (<$10 rb) adalah wilayah sniper detik-an.
   Pengamatan keluar (belum diuji sebagai aturan bot): pemenang menutup posisi kalah di sekitar 0,71–0,85× dan tidak
   menambah saat harga turun.

## 7. Dompet untuk dipantau (paper, bukan live)

**A. Kandidat bisa ditiru** — bukan bot/sniper, dan simulasi ikut positif pada jeda 60, 120, **dan** 180 dtk. Semuanya
berjumlah kecil; 8 dari 53 trader lolos uji tiga jeda, dan beberapa bisa kebetulan.

| handle | chain | dompet | posisi tutup | menang | PnL | tanpa terbaik | ikut 60/120/180 dtk (terisi) | catatan |
|---|---|---|---:|---:|---:|---:|---|---|
| hiddensendo | Solana | 4A2GsbyNfQdqvf1Upz8GTXf6f3j5tcx8qko5yMbiFD8D | 29 | 48 % | $7.436 | $2.888 | +$222 / +$119 / +$175 (18/15/16) | MC $46 rb, token ±4 hari, pegang 15 mnt |
| s0rry | Solana | HWaKJXeHTBRn9r1tQFcGSf1Z7o4iExYyrvyMTwYgseXF | 59 | 36 % | $14.787 | $5.852 | +$158 / +$109 / +$24 (46/42/41) | tanpa 3 terbaik −$4.294 (bergantung ekor); pegang 5 mnt |
| xbrazilzz | Robinhood | 0xe4419cc511a5c462f06639a58b452b6c153af8b3 | 18 | 50 % | $7.738 | $4.663 | +$88 / +$84 / +$75 (17/15/14) | MC $78 rb, umur token 5 mnt, pegang 16 mnt |
| PrimeElias | Robinhood | 0xbff92b7f848c6bd619f014da29af5b6ac66e152c | 10 | 80 % | $1.483 | $647 | +$148 / +$146 / +$196 (7/8/8) | sedikit data |
| richtardio | Solana | 22ZeReo2tiCFnSX4oMb7aReRQtuGhfPbJ95sKBuf2L9c | 10 | 60 % | $7.312 | $846 | +$229 / +$256 / +$249 (7/7/7) | sedikit data |
| rudy_xyz_ | Solana | BJv6rCw7siVkbCnWaSSow5nD8QFkpt9is5USkF13XGu4 | 21 | 33 % | $205 | $10 | +$119 / +$186 / +$197 (11) | PnL sendiri nyaris nol |
| fence | Solana | 533rEGRfRCBEdYLMufRUs1aDXRkFppeDmdrEc77Dhfqs | 13 | 23 % | $4.805 | $201 | +$70 / +$58 / +$30 (10/9/7) | bergantung ekor |
| DisgustingKOLs | Robinhood | 0x9f80a13b9564cc5692d765cf587936d80fd8957e | 12 | 75 % | $128 | $41 | +$71 / +$108 / +$56 (10) | untung sangat kecil |

Tambahan: **remusofmars** (Solana, BCrTEXmWutwPz8qv6w1S5gDbaLnSLpXKM5kSGVWyyfxu) — kokoh di mode eksak (37 posisi, menang
73 %, $9.197, tetap positif tanpa 3 terbaik), dan di mode perkiraan uji maju +$21,8 rb pada 52 posisi. Simulasi ikut
campur aduk (60 dtk −$84, 120 dtk +$211, 180 dtk +$45). Ciri: MC $31 rb, token ±13 menit, pegang 13 menit, tidak pernah
menambah saat turun, tetapi posisi kalahnya dalam (0,32–0,45×).

**B. Untung berulang tetapi TIDAK bisa ditiru** (sniper/bot peluncuran; cocok sebagai studi atau sinyal "token baru
diserbu sniper kuat", bukan copy): NATE9169 (8ZN71XTdVo8yRovnGLmNgW3Tgniw6A4J3JGLvPD686FP), Gladey
(GeUnv1jmtviRbR7Gu1JnXSGkUMUgFVBHuEVQVpTaUX1W), alphaprophet (FFdBLYqL9rs5fUT38ArE8GV2L3BziEgG5LJUu6sshfkF), buddhaaaaa
(3VUNtVtjjx5ckUojT7UocJ5fbuAJRsNUXNfTBnPte9vC), Dolo, notdecu, rikz_, trunoest, EustazZ. Cara mereka: beli $120–470 pada
menit 0–4 umur token di MC $3,6–10 rb, satu kali jual dalam 0,1–3 menit, pemenang 1,2–1,8×, pecundang dipotong
0,85–0,95×, menang 60–97 %. Contoh diikuti 120 dtk: notdecu −$869 (181 terisi), trunoest −$1.156 (154), lastunknown −$1.350
(373).

**C. Trader besar Robinhood — untung besar di dalam sampel, tidak tahan uji**: smol_intern (0x194db29f5bebacf3201abc9dbdda452116a3ff23,
$251,8 rb, tanpa terbaik $150,5 rb; sesudah 19 Sep −$4,2 rb pada 10 posisi; ikut 120 dtk −$37), frankdegods
(0x696d1265c8fc4f14797abebfae3c43ebfa9d8e28, $222,3 rb, ikut 120 dtk −$238, 170 posisi belum dijual), game_for_one
(0xd4ba7169e9f89ffa94cbbb41b0df668eee25737d, $43,5 rb, sesudah 19 Sep +$12,7 rb pada 7 posisi, ikut 120 dtk ≈ $0).

**D. Hanya dari data perkiraan whobought** (perlu diverifikasi on-chain sebelum dipakai): looc, aim_z_sol (uji maju
+$14,6 rb / 48 posisi), 1UNCandAdream, ProudSmallCoral, kavo, tontheneko, duoneomi.

## 8. Bias dan keterbatasan (jujur)

- **Survivorship/seleksi sumber**: hanya dompet yang dipantau feed (daftar fomo/pump/KOL). Bukan populasi pasar.
- **Look-ahead**: tabel kokoh dan simulasi "di dalam sampel" memilih trader memakai hasil yang sama. Yang bebas look-ahead
  hanya baris uji maju.
- **Uji berganda**: dari ribuan dompet, ±25 akan lolos saringan kokoh karena kebetulan (kocokan acak); 53 yang lolos.
  Kandidat §7A diambil dari 53 × tiga jeda — sebagian bisa kebetulan.
- **Feed tidak lengkap**: whobought hanya 39 % transaksi beli; degentape kehilangan 20–38 %. Transaksi hilang membuat
  posisi terlihat terbuka (tidak dihitung) atau dibuang. PnL mode perkiraan salah tanda pada ±20 % posisi.
- **Hanya terealisasi**: token yang belum dijual tidak dihitung; banyak trader punya puluhan posisi terbuka (angka
  konservatif di JSON, misalnya frankdegods −$541 rb bila semua sisa dianggap nol).
- **Jendela pendek**: Solana eksak hanya 3,8 hari (21–25 Sep), satu rezim pasar. Robinhood 15 hari tetapi sedikit
  trader (8 kokoh).
- **Deret harga jarang**: simulasi memakai transaksi tape sebagai harga; hanya ±53 % sinyal terisi pada jeda 120 dtk,
  dan sebagian jual pengikut memakai harga terakhir sebelum waktunya (bila tidak ada transaksi sesudahnya dalam 30 menit).
  Jeda <20 dtk tidak bisa diukur.
- **Harga cacat**: harga rh_tape dikoreksi (2.861 baris); beberapa posisi dt_tape punya lonjakan harga mustahil
  (misalnya 2.865× dalam 5 detik) — dibuang lewat saringan debu dan pemotongan 9× modal.
- Tidak ada yang ditulis ke server, tidak ada restart, tidak ada transaksi.
