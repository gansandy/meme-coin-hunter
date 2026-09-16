# Keluarga H — "data wallet itu penting": wallet pemenang pada token runner (17 Sep 2026)

**Ringkasan.** Premis H (ada trader yang membesarkan modal dari data wallet; KOL menulis thesis & conviction sebelum token
lari) memang **terlihat** di data: pada 14 hari terakhir ada **317 token runner** (≥ 3× dari harga atensi pertama dalam
24 jam, likuiditas awal ≥ $3k) dan **814 aktor** (wallet tape / handle KOL) yang menyentuh ≥ 2 di antaranya, sebagian
dengan PnL terealisasi taksiran yang besar dan pola akumulasi yang jelas (@ResellCalendar +$127k/ROI 109 %,
@NachSOL +$108k dengan 4 kali menambah di koreksi, @frankdegods +$470k). Tetapi **tidak satu pun dari 48 uji
walk-forward lolos** (0/48): kohor "akumulator pemenang" yang dipilih dari paruh 1 **rugi di paruh 2 pada ketiga sumber**,
dan **kohor pecundang paruh 1 tidak lebih buruk** dari kohor pemenang di paruh 2 — tanda klasik bahwa pemilihan wallet
tidak membawa informasi. Sebab strukturalnya terukur: mengikuti wallet punya edge **kotor** hanya **+3,4 % … +5,7 % per
posisi**, sedangkan **lantai ongkos** (fee + slippage + biaya tetap pada modal $40) adalah **8,54 % (Solana) / 8,35 %
(Robinhood)**. Jadi sinyalnya nyata tapi **lebih kecil daripada ongkosnya** — dan itu berlaku berapa pun ukuran posisi,
karena 7,5 % dari lantai itu adalah persentase murni (2 × (pct + slippage)), bukan biaya tetap.

Skrip: `src2/alat/bt-h.ts` (typecheck lolos). Jalankan:
```
BT_DB="<...>/bt-data.db" npx tsx src2/alat/bt-h.ts --json docs/riset/hasil-h.json
```

---

## 0. Definisi & jendela data (baca dulu, ini yang membatasi semua angka)

| | isi |
|---|---|
| KINI | `MAX(kol_alert.pada)` = 2026-09-16 17:42 UTC |
| Runner | token dengan **atensi pertama** (alert beli / beli tape / `caller_post`, mana yang lebih dulu) di 14 hari terakhir, harga puncak dalam **24 jam** ≥ **3×** harga snapshot pada atensi, dan **likuiditas awal ≥ $3.000** |
| Jumlah runner | **317** — robinhood 149, solana 119, bsc 40, base 8, arc 1 (median 5,9× , maks 471× CATGPT) |
| Aktor | `wb:<handle>` (wb_tape Solana), `rh:<handle>` (rh_tape Robinhood, `is_stock=0`), `kol:<handle>` (kol_alert) |
| PnL terealisasi | akuntansi biaya rata-rata: qty = usd / harga snapshot saat kejadian; jual mengurangi posisi; **sisa yang belum dijual TIDAK dihitung untung** |

**Filter likuiditas itu perlu.** Tanpa `liq0 ≥ $3k`, GRAMS terbaca 491.095× — itu harga-debu saat peluncuran, bukan runner.
Dengan filter, GRAMS jadi 62×.

**Jendela sumber tidak sama** (dan ini membunuh sebagian uji):

| sumber | rentang padat | hari | belah paruh |
|---|---|---|---|
| `kol_alert` | 3 Sep 16:48 → 16 Sep 17:42 | 13,0 | 10 Sep 05:15 |
| `rh_tape` | 10 Sep 04:53 → 16 Sep 17:42 | 6,5 | 13 Sep 11:18 |
| `wb_tape` | padat hanya sejak **14 Sep** (10–13 Sep ≤ 1.181 baris/hari vs 33–57 rb) | **2,7** | 15 Sep 08:51 |

---

## 1. Tabel wallet — siapa yang untungnya terukur pada token runner

**Deskriptif, bukan bukti.** Hanya menghitung apa yang terjadi pada token yang *sudah* jadi runner (survivorship penuh).
Kolom `hit%` = berapa % dari token yang dia beli (yang punya jalur harga) ternyata runner; `acuan` = angka populasi.
`masuk` = menit setelah atensi pertama; `relH` = harga saat dia beli ÷ harga atensi (1,00 = ikut dari awal, 2,00 = masuk
setelah harga 2×). Data penuh 814 baris di `hasil-h.json`.

### 1a. PnL terealisasi terbesar

| aktor | nRunner | menang | real $ | beli $ | ROI | masuk | relH | tambah | dip | bertahap | hit% / acuan |
|---|---|---|---|---|---|---|---|---|---|---|---|
| kol:frankdegods | 97 | 33 | **+469.923** | 2.140.718 | 22 % | 3,4 m | 2,01 | 20 | 1 | 8 | 38 / 35 |
| kol:ResellCalendar | 29 | 14 | **+127.064** | 117.100 | **109 %** | 0,8 m | 1,89 | 10 | 2 | 9 | 29 / 35 |
| kol:NachSOL | 15 | 4 | **+107.952** | 292.893 | 37 % | 39 m | 2,98 | 11 | **4** | 3 | 38 / 35 |
| kol:FullPinkYak | 11 | 6 | +48.714 | 137.953 | 35 % | 14 m | 2,51 | 8 | 0 | 5 | 30 / 35 |
| kol:Rowdy | 23 | 9 | +48.051 | 643.398 | 7 % | 4,9 m | 2,38 | 11 | 1 | 6 | — |
| rh:ResellCalendar | 11 | 6 | +35.624 | 49.004 | 73 % | 0,8 m | 1,76 | 4 | 1 | 5 | 46 / 42 |
| kol:sadcrissy | 10 | 6 | +25.131 | 42.856 | 59 % | 65 m | 2,14 | 5 | 2 | 6 | 38 / 35 |
| kol:corleonefnf | 16 | 8 | +24.267 | 100.000 | 24 % | 1,4 m | **1,02** | 5 | 0 | 5 | — |
| rh:picadura | 20 | 9 | +22.260 | 57.133 | 39 % | **0,0 m** | **1,06** | 6 | 1 | 7 | 42 / 42 |
| wb:xbrazilzz | 12 | **10** | +17.067 | 21.150 | 81 % | 8,2 m | 1,65 | 5 | 2 | 5 | 53 / 53 |
| kol:cryptochi3f_ | 27 | 13 | +18.093 | 51.900 | 35 % | 16 m | 2,05 | 12 | 4 | 9 | 32 / 35 |

Yang **rugi** pada token runner (bukti bahwa "menyentuh runner" ≠ untung): kol:SpicyPeruvian_ −22.882 (22 token),
kol:0xAvast −22.429, kol:picadura −18.235 (49 token, berlawanan arah dengan rh:picadura), rh:loganlim_x −18.496,
rh:stigstigstig_ −16.828, kol:Eagle_0X −10.143.

### 1b. Akumulator (menambah saat koreksi ≥ 15 % di bawah beli pertama) — pola PONS/Index

| aktor | nRunner | dip | real $ | ROI | masuk | relH |
|---|---|---|---|---|---|---|
| kol:ResellCalendar | 29 | 2 | +127.064 | 109 % | 1 m | 1,89 |
| kol:NachSOL | 15 | 4 | +107.952 | 37 % | 39 m | 2,98 |
| kol:sadcrissy | 10 | 2 | +25.131 | 59 % | 65 m | 2,14 |
| wb:dreamloaderxo | 7 | 3 | +23.971 | 32 % | 76 m | 10,45 |
| kol:cryptochi3f_ | 27 | 4 | +18.093 | 35 % | 16 m | 2,05 |
| wb:OttoPK | 6 | 4 | +12.185 | 42 % | 52 m | 3,91 |
| **wb:Lion** | 17 | **8** | +22.113 | **12 %** | 105 m | 4,40 |
| **wb:Leaf1Q0** | 16 | **9** | +14.080 | **9 %** | 92 m | 4,93 |
| **wb:xktnotebook** | 19 | **11** | +11.105 | **5 %** | 70 m | 6,10 |
| **wb:fym_88** | 20 | **8** | +13.829 | **8 %** | 108 m | 3,48 |

**Pelajaran 1a:** akumulator yang paling *sering* menambah di koreksi (Lion 8×, Leaf1Q0 9×, xktnotebook 11×,
fym_88 8×) justru ROI-nya **paling rendah (5–12 %)**. "Menambah saat turun" sebagai kebiasaan ≈ rata-rata ke bawah,
bukan conviction. Yang ROI-nya tinggi (ResellCalendar 109 %, sadcrissy 59 %) hanya menambah 2× dari 10–29 token —
akumulasi mereka **selektif**, dan kita tidak punya data untuk tahu apa yang memilihnya (itulah lubang "thesis", §3).

### 1c. Temuan yang membatalkan "hit-rate runner" sebagai penyaring

**Acuan populasi: kol 34,5 % (773/2.238), rh 42,2 % (377/893), wb 52,9 % (5.806/10.985).**
Artinya: dari token yang kita lacak dan punya jalur harga, **sepertiga sampai separuh naik ≥ 3×**. Semesta token kita
sendiri sudah tersaring-atensi. Nyaris tidak ada aktor yang mengalahkan acuan secara berarti; yang di puncak daftar
hit-rate justru aktor ber-n kecil (wb:SlamDiegoZoo 89 % dari 9 token, PnL **−209**). Jadi "dia sering memilih runner"
**bukan** sinyal — hampir semua orang sering memilih runner di semesta ini.

### 1d. Waktu masuk relatif

Yang masuk paling awal bukan yang paling untung per dolar. `rh:picadura` masuk 0,0 menit pada relH 1,06 (benar-benar
di tik pertama) tetapi ROI 39 %; `kol:frankdegods` masuk 3,4 menit pada relH **2,01** — artinya pada saat alert
copyfomo-nya sampai ke kita, harga median sudah **2× harga atensi pertama**. Ini mengulang temuan keluarga B:
**relay alert sampai setelah gerakan pertama**.

---

## 2. Walk-forward — pilih di paruh 1, ikuti di paruh 2

Aturan: kohor **hanya** dibentuk dari data paruh 1; titik masuk = **setiap beli anggota kohor** di paruh 2; masuk
**45 dtk** setelah belinya; fee nyata per chain + slippage 1,5 %; modal $40; exit = `GRID_EXIT` (diambil yang
`tanpaTerbaik` terbaik); `tengah` = titik tengah paruh 2 sehingga syarat pecah-waktu tetap berlaku di dalam periode
out-of-sample. Mode `pertama` = 1 posisi per token; `semua` = setiap beli anggota.

**Hasil: 0 dari 48 kombinasi LOLOS.**

| kohor (dipilih di paruh 1) | sumber | mode | n | total $ | tanpaTerbaik $ | KOTOR %/pos | ongkos %/pos | lolos |
|---|---|---|---|---|---|---|---|---|
| H-akum (pemenang + menambah di koreksi) | kol | pertama | 270 | −1.258 | −1.513 | −4,39 | 7,25 | ❌ |
| H-akum | kol | semua | 1.025 | −4.856 | −5.111 | −4,45 | 7,40 | ❌ |
| H-menang (PnL > 0, ≥ 2 runner) | kol | pertama | 461 | −1.760 | −1.945 | −1,86 | 7,69 | ❌ |
| **H-rugi (KONTROL NEGATIF)** | kol | pertama | 93 | −240 | −410 | **+2,61** | 9,07 | ❌ |
| H-semua (kontrol) | kol | pertama | 564 | −1.939 | −2.124 | −0,65 | 7,94 | ❌ |
| H-ketat (≥3 runner, ROI>50 %, relH≤1,3) | kol | pertama | 57 | +32 | −160 | +9,45 | 8,04 | ❌ (1 hari 75 %) |
| H-akum | rh | pertama | 58 | −174 | −263 | +0,90 | 8,40 | ❌ |
| H-menang | rh | pertama | 78 | +174 | **−15** | +14,68 | 9,10 | ❌ (1 hari 100 %) |
| **H-rugi (KONTROL NEGATIF)** | rh | pertama | 44 | −119 | −215 | +1,08 | 7,85 | ❌ |
| H-semua | rh | semua | 691 | −3.274 | −3.400 | −3,82 | 8,02 | ❌ |
| H-akum | wb | pertama | 59 | **+269** | +22 | +21,02 | 9,65 | ❌ (paruh 1 −96, 1 hari 65 %) |
| H-akum | wb | semua | 6.244 | −12.804 | −13.051 | +3,42 | 8,55 | ❌ |
| H-menang | wb | semua | 6.587 | −11.931 | −12.178 | +4,08 | 8,61 | ❌ |
| **H-rugi (KONTROL NEGATIF)** | wb | pertama | 49 | **+109** | −39 | **+14,53** | 8,96 | ❌ |
| H-semua (kontrol) | wb | pertama | 87 | +149 | +29 | +14,24 | 9,97 | ❌ (paruh 1 −97, 1 hari 100 %) |
| H-koreksi (masuk saat DIA menambah di koreksi) | wb | koreksi | 12 | +142 | −20 | +40,69 | 11,04 | ❌ |

(48 baris penuh ada di `hasil-h.json → walkForward`.)

**Tiga kesimpulan yang tidak bisa dihindari:**

1. **Pemilihan wallet tidak bertahan.** Di `wb`, kohor **pecundang** paruh 1 menghasilkan **+109 / edge kotor +14,53 %**
   di paruh 2, sementara kohor **pemenang** menghasilkan **+35 / +10,04 %**. Di `kol`, kohor pecundang (+2,61 % kotor)
   mengalahkan kohor pemenang (−1,86 % kotor). Kalau label "pemenang" dan "pecundang" bertukar tempat, labelnya kosong.
2. **Yang positif selalu n kecil + satu hari dominan.** Setiap kohor yang totalnya > 0 punya `n` 49–87 dan
   `hariTerbesar` 65–100 %, dan `tanpaTerbaik` hampir selalu ≤ 0. Ketika `n` besar (mode `semua`, n 6.244–10.923),
   semuanya rugi besar.
3. **Fee-lah yang membunuh, bukan arah.** Di `wb` mode `semua` (n 6.587), edge **kotor +4,08 %/posisi** — nyata dan
   positif — tetapi ongkos **8,61 %/posisi**, jadi bersih **−4,53 %** dan total **−$11.931**.

### Lantai ongkos (modal $40) — mengapa ini tidak bisa diperbaiki dengan sizing

| chain | pct (×2) | slippage (×2) | tetap (×2) | **posisi harus untung KOTOR >** |
|---|---|---|---|---|
| solana | 4,50 % | 3,00 % | $0,414 | **8,54 %** |
| robinhood | 4,00 % | 3,00 % | $0,540 | **8,35 %** |
| bsc | 4,00 % | 3,00 % | $0,066 | **7,17 %** |
| arc | 4,00 % | 3,00 % | $0,008 | **7,02 %** |

Hanya 1,0–1,4 pp dari lantai itu yang berasal dari biaya tetap. **Bahkan dengan modal tak terhingga, lantainya tetap
7,0–7,5 %** — di atas edge kotor mengikuti wallet (+3,4 … +5,7 %). Menaikkan modal **tidak** menyelamatkan keluarga H.

---

## 3. Conviction — menguji aturan yang SUDAH ada di bot tapi belum pernah diuji

`src2/belajar/thesisKol.ts → nilaiConviction()` sudah memutuskan "beli ke-N tanpa jual, harga belum lari
(≤ `maksKelipatanDariPertama` × harga beli pertama), thesis segar" dan mengirim kartu sinyal — tetapi **tidak pernah
diuji sebagai aturan masuk**. Saya mereplikasinya dari `kol_alert` (4.111 titik "beli ke-N ≥ 2 tanpa jual").
Syarat "thesis segar" **dilewati** karena tabel `thesis_kol` **tidak ada di ekspor `bt-data.db`** (§4).

| varian | chain | n | total $ | tanpaTerbaik | KOTOR %/pos | ongkos %/pos | lolos |
|---|---|---|---|---|---|---|---|
| C1 keN≥2, rasio ≤ 1,3 (**aturan bot**) | solana | 563 | −802 | −2.041 | **+4,94** | 8,50 | ❌ |
| C1 | robinhood | 849 | −2.924 | −3.051 | −0,35 | 8,26 | ❌ |
| C2 keN≥3, rasio ≤ 1,3 | solana | 406 | −1.352 | −1.425 | +0,05 | 8,38 | ❌ |
| **C3 keN≥2, rasio ≤ 0,85 (MENAMBAH DI KOREKSI)** | **robinhood** | 189 | −206 | −524 | **+5,68** | 8,41 | ❌ |
| C3 | solana | 103 | −350 | −420 | −0,29 | 8,21 | ❌ |
| C4 keN≥3, rasio ≤ 0,85 | semua | 268 | −703 | −763 | +1,42 | 7,97 | ❌ |
| C5 keN≥2 tanpa syarat harga (**kontrol**) | robinhood | 1.223 | −4.045 | −4.189 | **−0,54** | 7,73 | ❌ |
| C6 keN≥2, rasio > 2 (**KEJAR, kontrol negatif**) | robinhood | 131 | −408 | −462 | **+0,04** | 7,83 | ❌ |

**Ini hasil paling berguna dari keluarga H.** Urutannya benar dan konsisten dengan hipotesis user:
di Robinhood, **menambah di koreksi (C3) +5,68 % kotor > beli ke-N apa saja (C5) −0,54 % > mengejar setelah 2× (C6)
+0,04 %**. Selisih **≈ 6 poin persen** antara "menambah saat turun" dan "beli lanjutan biasa" adalah **edge nyata dan
terukur**. Tetapi 5,68 % masih **di bawah lantai ongkos 8,35 %** → tetap rugi bersih. Di Solana urutan ini tidak
muncul (C3 −0,29 % vs C5 +3,69 %), jadi efeknya belum stabil lintas chain.

---

## 4. Sumber thesis & conviction: yang sudah ada vs yang belum

### Yang SUDAH kita punya (dan sudah dipasang di bot)

| sumber | tabel | isi | status di riset |
|---|---|---|---|
| Thesis copyfomo | **`thesis_kol`** (migrasi 047) | teks thesis KOL, `jenis` baru/diperbarui, `ke_n` ("#3 on this trade"), mcap, bag | **TIDAK ADA di `bt-data.db`** → belum bisa diukur |
| Thesis 985monitor | `thesis_kol` `sumber='985'` | relay China | idem |
| Grup alpha | `caller_post` | 3.433 post, 4 chat: fomomulti 2.014 / whale_ai_net 973 / fomomultievm 378 / ggxyztrading 68 | ada, hanya **6,3 hari** |
| Perilaku per alert | `kol_alert.perilaku_json` | `menambah`, `early`, `ukuran`, `likuiditas`, `distribusi`, `konfluensi`, `struktur`, `tier`, `scam` | ada, belum pernah diuji sebagai penyaring masuk |
| Beli ke-N / belum jual | `kol_alert` | dasar `nilaiConviction` | **diuji di §3, gagal** |
| Tape wallet | `wb_tape` / `rh_tape` | 133.683 / 14.825 baris | diuji, gagal |

### Yang BELUM kita punya: X/Twitter

KOL yang menulis thesis untuk **PONS / Index / microduck sebelum lari** adalah **@unipcs ("Bonk Guy")** —
Lookonchain mencatat ia menghasilkan ~$3 juta keuntungan belum terealisasi di Robinhood Chain dalam 30 hari dari
antara lain **PONS, MARSCOIN, dan MICRODUCK**, dengan total aset akun FOMO-nya melewati $6 juta. Dia **ada** di data
kita (`fomo_wallet`: 6 baris, solana `2heJbC32Tpfcb3…`, evm `0x0a6ebed0155e…`; `kol_alert` 23 beli / 171 jual;
`rh_tape` 820 baris) — tapi yang kita tangkap hanya **eksekusinya**, bukan **tulisannya**. Token PONS (id 70506),
microduck (301378), Index (500099) semuanya `first_seen_at` **sebelum** jendela 14 hari, jadi larinya tidak masuk
sampel ini sama sekali.

**Biaya API X (per September 2026):**

| jalur | harga | catatan |
|---|---|---|
| X API pay-per-use (resmi, default baru) | **$0,005 / post dibaca**, plafon 2 juta baca/bulan | Basic $200/bln dipaksa migrasi setelah 1 Jun 2026; tidak mencetak ulang biaya untuk post yang sama di hari yang sama |
| X API **Pro** | **$5.000 / bulan** | satu-satunya jalur resmi dengan **filtered stream** + full-archive search |
| twitterapi.io | **$0,15 / 1.000 tweet** | pihak ketiga, per tweet yang dikembalikan |
| GetXAPI | **$0,05 / 1.000 tweet** | |
| TwitterAPIs | **$0,04 / 1.000 tweet** | termurah yang ketemu |

**Perkiraan untuk kebutuhan kita** (≈ 40 handle KOL, ≈ 20 post/handle/hari ⇒ ≈ 24.000 post/bulan):
**$1 – $4 per bulan** lewat pihak ketiga, **≈ $120 per bulan** lewat pay-per-use resmi, **$5.000** kalau mau filtered
stream. Jadi menangkap thesis X **bukan** hambatan biaya — hambatannya tinggal memasang pembacanya.

### Pipeline yang diusulkan: "thesis → conviction → masuk di koreksi"

Bahan yang dibutuhkan **sudah ada 80 %**; yang kurang hanya pengukuran. Empat langkah:

1. **Ekspor `thesis_kol` ke dataset riset** (satu baris di skrip ekspor). Tanpa ini §3 selamanya buta terhadap variabel
   yang paling menarik: apakah thesis **diperbarui** mengubah hasil.
2. **Skor conviction per (handle, CA)** dari yang sudah ada — semua tanpa look-ahead:
   `keN` (beli ke berapa) · `belum jual` · `rasio harga terhadap beli pertama` (**syarat ≤ 0,85 = menambah di koreksi**,
   bukan ≤ 1,3 seperti sekarang) · `thesis_kol.jenis = 'diperbarui'` dan `ke_n` · `perilaku_json.menambah` ·
   `caller_post.ke_n` di grup alpha · jarak dari puncak 24 jam.
3. **Masuk hanya pada irisan**: thesis diperbarui **dalam ≤ 6 jam** *dan* beli ke-N ≥ 2 *dan* harga ≤ 0,85 × beli
   pertamanya *dan* belum ada jual. Dugaan: ini memotong C3 (n 189 di RH) menjadi puluhan titik/bulan — **cukup jarang**
   sehingga biaya tetap tidak mendominasi, dan cukup selektif sehingga edge kotornya bisa di atas 8,35 %.
4. **Cara mengukurnya sebelum live** — sama persis seperti riset ini, tidak ada jalan pintas:
   `ujiKeluarga` dengan jeda 45 **dan** 120 dtk, kedua paruh > 0, ≥ 3/4 exit tetangga > 0, `tanpaTerbaik` > 0,
   **plus tiga syarat tambahan dari keluarga H**: (a) **kontrol negatif wajib** — jalankan kohor/aturan kebalikannya
   (mengejar setelah 2×) dan buktikan ia lebih buruk; (b) **laporkan edge kotor %/posisi** dan tolak apa pun yang
   kotornya < 10 % di Solana/RH (lantai 8,4–8,5 % + margin); (c) **≥ 15 token unik**, bukan sekadar n ≥ 30.

**Syarat data:** `thesis_kol` + `caller_post` baru punya 6,3 hari; conviction butuh **≥ 21 hari** supaya ada 3 blok
waktu untuk pecah-waktu. Artinya: **kumpulkan dulu, uji akhir Oktober** — jangan pasang varian baru sekarang.

---

## 5. Pelajaran

1. **"Data wallet penting" benar sebagai deskripsi, salah sebagai aturan masuk.** PnL besar itu nyata (ResellCalendar
   +$127k), tapi tidak bisa disalin: kohor pemenang tidak bertahan ke paruh berikutnya, dan kohor pecundang sama baiknya.
2. **Lantai ongkos adalah batas keras.** Edge kotor mengikuti wallet 3,4–5,7 %/posisi; lantai 8,35–8,54 %. Selisih ini
   **tidak bisa ditutup dengan memperbesar modal** (7,0–7,5 % dari lantai adalah persentase murni).
3. **Akumulasi di koreksi adalah satu-satunya arah yang benar yang ditemukan** — +5,68 % kotor vs −0,54 % (beli lanjutan
   biasa) dan +0,04 % (mengejar) di Robinhood. Layak dikejar lebih jauh **dengan thesis sebagai penyaring tambahan**,
   bukan sebagai aturan berdiri sendiri.
4. **Kebiasaan menambah ≠ conviction.** Aktor yang paling sering menambah di koreksi (8–11×) punya ROI terendah (5–12 %).
5. **Hit-rate runner tidak berguna di semesta kita** (acuan 34–53 %) karena token hanya masuk `token_snapshots` kalau
   sudah menarik perhatian. Setiap klaim "wallet ini sering menemukan runner" harus dibandingkan dengan acuan ini.
6. **`wb_tape` belum layak untuk walk-forward**: padat hanya 2,7 hari, jadi tiap paruh ≈ 1,3 hari dan `paruh terlalu
   kecil` muncul terus. Ulangi keluarga H ketika `wb_tape` sudah ≥ 14 hari padat.
7. **Ganjalan yang belum terjawab (bukan bagian tugas H, tapi harus dicatat):** tabel `positions` kita sendiri di
   jendela yang sama berisi **3.586 posisi paper dengan total +$3.558** (CLOSED 3.409 → +$4.453; RUG 168 → −$871;
   SL 1.892 → −$5.078 vs TP selesai 619 → +$6.807), median modal **$21,4**. Angka itu **berlawanan arah** dengan
   seluruh riset ini dan dengan SINTESIS. Penyebabnya bisa modal/sizing yang berbeda, model biaya paper (catatan
   proyek: model biaya paper pernah 15× terlalu mahal untuk BSC), campuran varian dengan saringan tambahan, atau
   latensi pantau. **Saya tidak menguji penyebabnya** — tetapi selisih ini perlu direkonsiliasi sebelum gerbang
   paper → live dipercaya, karena gerbang itu membaca `positions`.

## 6. Catatan tentang `lib-bt.ts` (tidak diubah)

- Menguatkan usulan agen lain: **`nToken`** wajib. Di sini `n` 6.587 posisi hanya dari beberapa ratus token unik.
- **Titik tanpa snapshot dibuang diam-diam** oleh `indeksMasuk`, dan jumlahnya besar: mis. kohor `H-menang wb semua`
  punya **10.020 titik** tetapi hanya **6.587** posisi (34 % hilang). Di live posisi itu tetap dibuka. `ujiKeluarga`
  sebaiknya mengembalikan `nTitikDibuang`.
- **Usul baru dari keluarga H:** tambahkan **`kotorPct` / `biayaPct` per posisi** ke `Evaluasi`. Satu angka ini
  langsung menjawab "apakah idenya salah arah atau hanya kalah ongkos" — dan di seluruh riset ini jawabannya ternyata
  hampir selalu yang kedua.
- `hariTerbesarPct` dipaksa 0 saat total ≤ 0 membuat kolomnya menyesatkan di tabel (banyak baris "0 %" yang sebenarnya
  tidak dihitung).

## 7. Sumber

- [Lookonchain — Unipcs $3 jt keuntungan belum terealisasi di Robinhood Chain (PONS, MARSCOIN, MICRODUCK)](https://www.lookonchain.com/feeds/70539)
- [BTCC — apa itu token MICRODUCK](https://www.btcc.com/en-US/academy/crypto-wiki/memecoin/what-is-the-microduck-token)
- [X (Twitter) API pricing 2026 — semua tier](https://postproxy.dev/blog/x-api-pricing-2026/)
- [X API pay-per-use 2026: tarif, kredit, biaya bulanan](https://opentweet.io/how-to/x-api-pay-per-use-explained)
- [twitterapi.io — biaya X API 2026](https://twitterapi.io/blog/x-api-cost-breakdown-2026)
- [TwitterAPIs — 9 alternatif X API 2026](https://www.twitterapis.com/twitter-api-alternatives)
