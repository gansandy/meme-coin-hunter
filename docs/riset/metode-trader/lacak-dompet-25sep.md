# Riset lacak dompet: apakah mengikuti dompet pra-pump / insider bisa untung? (25 Sep 2026, 18:40 WIB)

Pertanyaan: apakah memantau dompet tertentu (insider, pembeli berulang sebelum pump besar, klaster dana, dompet alpha)
memberi sinyal masuk yang bisa diikuti bot dengan untung setelah biaya. PnL per handle KOL dari tape TIDAK dibahas di sini
(dikerjakan agen lain).

Sumber: DB server (baca saja, `nice`, ekspor sekali ke /tmp lalu analisis di laptop). Skrip dan data ekspor:
`C:\Users\Sandy\AppData\Local\Temp\claude\C--Users-Sandy-Meme-Coin-Hunter\72395f4d-7953-4914-b55e-b765b288bfcf\scratchpad\riset-dompet\`
(`a1.cjs` status buku, `kl*.cjs` klaster, `wf*.cjs` uji maju, `sim*.cjs` simulasi jalur harga). Tanpa Bitquery, tanpa GMGN/Helius.

## Kesimpulan singkat

1. **Buku dompet baru berumur ±16 jam** (runner pertama ditemukan 25 Sep 02:52 WIB). Isinya 33 runner (13 Robinhood,
   20 Solana, 0 BSC), 2.958 baris pembeli, 5 dompet ALPHA, 0 INSIDER, **0 sinyal dompet**, dan hanya 2 beli ALPHA
   terdeteksi. Terlalu dini untuk menilai sinyal buku itu sendiri.
2. **Kelas ALPHA saat ini sebagian besar salah.** Dari 5 dompet ALPHA: 1 hampir pasti akun launchpad/vault (bukan
   trader), 2 adalah satu operator bundler, 1 bagian dari trio operator yang sama, dan hanya 1 yang tampak seperti trader
   sungguhan (KOL @Magi di Robinhood). Dua beli ALPHA yang terdeteksi berasal dari akun vault tersebut.
3. **Uji maju pengganti tanpa look-ahead** (data mikro on-chain Robinhood dan BSC, 11–21 Sep, 955 ribu beli): dompet yang
   sebelumnya sering membeli sebelum token naik 5× **tidak memberi ekspektasi positif setelah biaya 3 %**, baik diikuti
   satu per satu maupun sebagai konfluensi ≥ 2 atau ≥ 3 dompet. Keunggulan terhadap populasi kecil dan hilang begitu
   kita masuk 1–3 menit sesudah mereka.
4. **Klaster dana**: pendana bersama terbesar (96, 50, 19 dompet) adalah hub bursa/platform, bukan klaster. Klaster kecil
   yang asli (2 dompet, beli ukuran sama pada menit yang sama, semuanya di Robinhood) memang muncul lagi di token lain
   (14 dari 91 klaster), tetapi sampelnya kecil dan hasil ikut beli bercampur (+8 % sampai −10 % per posisi, tergantung
   exit). Belum ada aturan yang bisa dipakai.
5. **Rekomendasi**: JANGAN nyalakan sinyal dompet untuk live. Perbaiki 5 cacat pipeline (bagian 6) dulu, lalu biarkan buku
   mengumpulkan data dengan penyebut yang tidak bias. Satu hipotesis sempit layak dipra-registrasi untuk paper (bagian 7).

## 1. Status buku dompet (25 Sep 18:30 WIB)

| Item | Robinhood | Solana | BSC |
|---|---|---|---|
| Runner (≥ 5× dalam 24 jam) | 13 (12 presisi `tepat`) | 20 (1 belum dicek pembelinya) | **0** |
| Baris pump_pembeli | 1.257 | 1.701 | 0 |
| AWAL / PRA_PUMP / DINI / SAAT_PUMP / TELAT | 146 / 70 / 542 / 346 / 153 | 209 / 94 / 464 / 514 / 420 | – |
| Funder kosong | **574 (46 %)** | 220 (13 %) | – |
| buy_usd kosong atau 0 | **608 (48 %)** | 84 (5 %) | – |
| Dompet ALPHA / INSIDER / BAHAYA | 1 / 0 / 0 | 4 / 0 / 0 | – |
| dompet_beli_alpha | 0 | 2 (keduanya dari satu akun) | – |
| dompet_sinyal | 0 | 0 | – |

Kelas lain: KOL 51, PENAHAN 84, PAUS 23, SCALPER 3, BIASA 43. Riwayat kelas: 6 kejadian ALPHA (4 baru, 2 naik).
dompet_percobaan: 5.004 baris, sebagian besar dari `wallet_play` (RH 3.761, Sol 810), yang TUNGGU masih 2.749.
kol_kejujuran: 522 posting, 129 merah (25 %) — di luar cakupan riset ini.

**Kenapa BSC 0 runner:** hanya 33 token BSC yang diperbarui dalam 24 jam terakhir (Robinhood 150, Solana 216), jadi
detektor runner hampir tidak punya bahan dari BSC.

### Anomali pipeline yang ditemukan

1. **Akun vault/launchpad lolos sebagai trader.** `GpMZbSM2…vxFbL` (Solana) tercatat AWAL di 7 dari 20 runner, selalu
   `top_holder, top1`, dengan buy_usd $0, dan muncul di 384 token wallet_play. Pola ini cocok dengan akun program atau
   vault, bukan manusia. Akun ini diberi kelas **ALPHA** (hit 124/384) dan didengar jalur cepat. Kedua beli ALPHA yang
   tercatat berasal darinya: dua token pada milidetik yang sama. Padanannya di Robinhood, `0x267444…4952`, tercatat AWAL
   di 9 dari 13 runner RH sebagai top1/top2 holder dengan buy $0 (kelas PENAHAN). Saringan `addr_type ≠ 0` tidak
   menangkap keduanya.
2. **Peran AWAL tidak punya batas bawah.** Aturannya `tMasuk − tLahir ≤ 10 mnt` dan dicek sebelum PRA_PUMP. Akibatnya
   semua pembeli sebelum `pair_created_at` (pool migrasi) ikut masuk AWAL, walaupun pump baru terjadi berhari-hari
   kemudian. Dari 355 baris AWAL: **293 masuk > 60 mnt sebelum pump, 75 masuk > 24 jam sebelumnya, dan 192 masuk
   sebelum tanggal lahir pool.** Contohnya `0x92d4…` (tag sandwich_bot) tercatat AWAL di token A dengan selisih
   −33.867 mnt. Syarat "AWAL/PRA_PUMP di ≥ 2 runner" jadi mengukur "pernah pegang sejak peluncuran", bukan "masuk tepat
   sebelum pump".
3. **Klaster dana memakai funder hub.** Funder `5tzFki…` mendanai 96 dompet di 18 runner, `F7p3dF…` 50 dompet, `BmFdpr…`
   19, `Biw4ee…` 18, dan `AxiomRX…` adalah relayer Axiom. Semuanya bursa atau platform. `hitungTakTerkait` menggabungkan
   dompet ber-funder sama menjadi satu klaster, sehingga dua trader tak terkait yang sama-sama menarik dana dari Binance
   dihitung satu. Sebaliknya, operator yang sama tapi memakai dua hub berbeda dihitung dua dompet tak terkait.
4. **Operator yang sama lolos sebagai "tak terkait".** `3grS…` dan `NNf9…` membeli VERITY dan Museify pada menit yang sama
   dengan ukuran hampir sama ($431/$429 dan $237/$224). Keduanya bertag bundler dan menjual 70–74 % di VERITY, tetapi
   funder mereka berbeda hub (5tzFki dan F7p3dF). Keduanya ALPHA, jadi **satu operator saja sudah memenuhi sinyal "≥ 2
   dompet ALPHA tak terkait"**. Hal serupa berlaku untuk trio `ApD5/5rFk/7Ytp` (Rufo & VERITY, menit sama) dan pasangan
   RH `0x60e2/0x0a93` (PEARCAT & PEAR, $527/$259 identik).
5. **Acuan populasi dan penyebut bias ke pemenang.** pPop tercatat 0,20 dan dihitung dari percobaan dompet kandidat,
   terutama `wallet_play`. Baris wallet_play berasal dari daftar top trader/holder GMGN, yang condong ke token yang
   sudah naik. Laju ≥ 5× yang tidak bias dari data mikro on-chain adalah **RH 8,1 %** dan **BSC 18,6 %**. Untuk Solana
   tidak ada sumber yang merekam semua beli dompet anonim; hanya tape KOL wb_tape (8,5 %). Laju hit dompet dari
   wallet_play (Sol 31 %, RH 15 %) terlalu tinggi.

## 2. Dompet AWAL/PRA_PUMP di ≥ 2 runner berbeda

Ada 13 dompet; 144 dari 2.771 dompet muncul di ≥ 2 runner dengan peran apa pun. "Token lain" = hasil dompet_percobaan
non-runner (HIT = ≥ 5× dalam 24 jam) ditambah wallet_token non-runner.

| Dompet | Runner (peran @ menit relatif pump, beli, profit) | Kelas buku | Token lain HIT/MISS | Catatan |
|---|---|---|---|---|
| Sol `GpMZ…xFbL` | 7 runner AWAL, buy $0, top1 holder | ALPHA | 117/260 (wallet_play) | vault/launchpad, **buang** |
| RH `0x2674…4952` | 9 runner AWAL, buy $0, top1–2 | PENAHAN | 107/312 | vault/launchpad, **buang** |
| RH `0x92d4…`, `0x6f02…` | A & JOLLY, AWAL −33.867/−12.265 mnt | PENAHAN | 21/266 dan 15/270 | sandwich bot, pasangan tetap |
| RH `0x61fa…5b30` (@Magi) | JOLLY −1.097 mnt +$51.931; PEARCAT −96 mnt +$953 | ALPHA | 4/6 | satu-satunya yang tampak trader asli |
| Sol `3grS…` + `NNf9…` | VERITY −569 (bundler, jual 70–74 %), Museify −13 | ALPHA, ALPHA | 3/4 dan 5/3 (gmgn) | satu operator |
| Sol `ApD5…`, `5rFk…`, `7Ytp…` | Rufo −17 (rugi $16–139), VERITY −569 (+$373–2.483) | PENAHAN/ALPHA/PENAHAN | 2/6, 4/7, 0/3 | satu operator (trio) |
| Sol `ATqU…MTRx` | AI PRA −7 mnt $1.551 → +$1.809; Trader AWAL −4 mnt → +$530 | KOL | 9/30 (23 %) | paling mirip "masuk tepat sebelum pump", tetapi laju hitnya tidak istimewa |
| RH `0x60e2…` + `0x0a93…` | PEARCAT −105, PEAR −227 (+$1.1–2.9K) | PENAHAN | 1/7 dan 3/12 | satu operator |

Setelah vault, bot sandwich, dan operator ganda dibuang, **13 dompet menyusut menjadi ±5 pelaku**. Laju hit di token lain
berada di kisaran 0–40 % dengan n 3–20, dan sebagian besar datanya berasal dari sumber GMGN yang bias. Dibandingkan acuan
RH 8 % dan Solana ±9–17 % (tergantung sumber), tidak ada pelaku yang terbukti unggul secara bermakna. Mengikuti mereka juga
tidak mungkin dilakukan secara real-time hari ini: tidak satu pun dompet ini ada di tape (kecuali `0x03ba95` @Rowdy yang
diblokir), dan jalur cepat Solana hanya mendengar dompet berkelas ALPHA, termasuk akun vault tadi.

## 3. Klaster dana (funder sama)

- 132 funder mendanai ≥ 2 dompet di buku, dan 112 di antaranya muncul di ≥ 2 runner. Namun **semua funder besar adalah
  hub**, sehingga "muncul berulang" di sini tidak berarti apa-apa.
- Klaster kecil yang asli, yaitu funder dengan 2–4 dompet: ada 91. Yang paling khas adalah **pola pecah-beli di Robinhood**:
  dua dompet dari satu funder membeli ukuran identik pada menit yang sama sebelum pump. Contohnya JOLLY $133+$133 dan
  $268+$268, FOOMS $652+$652, PEARCAT $132+$132, QUANTA $61+$58, HYDX $915/$853. Semuanya untung di runner tersebut.
- **Apakah muncul lagi di token lain?** 14 dari 91 klaster kecil membeli bersama (≤ 10 mnt) di token lain pada 3–22 Sep,
  dengan total 111 kejadian. Pasangan `0xe6a8e8` sendiri menyumbang 41 kejadian. Puncak 24 jam dari harga mereka: ≥ 2×
  pada 46 %, ≥ 5× pada 18 %. Acuan mikro RH adalah 33 % dan 8 %, tetapi sebagian angka ini berasal dari baris GMGN yang
  bias.
- **Hasil ikut beli** (masuk 2 menit sesudah dompet kedua, jalur harga token_snapshots, biaya 3 %):

| Kejadian klaster | n | TP 2× / SL 50 % | TP 1,5× / SL 30 % | Pegang 24 jam (median) |
|---|---|---|---|---|
| RH, kedua baris dari sumber mikro (tak bias) | 41 (8 klaster) | **+8,2 %**, menang 41 % | −10,5 % | median −59 % |
| RH, sumber campuran | 50 | −6,5 % | −3,6 % | median −37 % |
| Solana | 11 | −3,4 % | −9,5 % | median −21 % |

  Hasilnya bercampur dan berubah tanda antar-exit, dan n terlalu kecil. Satu klaster (0xe6a8e8) mendominasi, jadi ini
  belum bisa dijadikan aturan. Pola pecah-beli layak **direkam** sebagai fitur, belum layak dijadikan sinyal.

## 4. Uji maju tanpa look-ahead

### 4a. Dari buku itu sendiri

Dompet menjadi ALPHA pada 25 Sep sekitar 03:00–18:00 WIB. Beli ALPHA yang terdeteksi sesudahnya hanya 2 (dari akun vault)
dan sinyal 0. **Uji maju dari buku belum mungkin dilakukan.** Dengan laju sekarang, target praregistrasi (≥ 30 posisi
dompet_alpha) tidak akan tercapai sebelum 18 Okt, apalagi bila akun vault dibuang.

### 4b. Uji pengganti: data mikro on-chain RH dan BSC (8–22 Sep)

Data: `wallet_token` dengan sumber mikro, yaitu semua pembeli di pool yang dipantau. Totalnya 955.578 beli dari 346 ribu
dompet di 2.173 token. Karena merekam semua beli, sumber ini tidak bias ke pemenang.

Aturan: setiap hari D (11–21 Sep), dompet dinilai hanya dari beli sebelum D − 24 jam, supaya hasilnya sudah diketahui.
Kriteria "ALPHA" meniru buku: ≥ 2 beli yang disusul ≥ 5×, skor Beta ≥ 1,5 × populasi, dan batas bawah > populasi.
Kriteria "INSIDER": ≥ 3 hit, skor ≥ max(0,35; 3p), n ≥ 5. Beli mereka pada hari D kemudian diuji. Jumlah dompet lolos
per hari: 230–3.500 (ALPHA) dan 0–47 (INSIDER).

**Laju hit dari harga beli dompet itu sendiri (puncak 24 jam ≥ 5×):**

| | RH lolos | RH populasi | BSC lolos | BSC populasi |
|---|---|---|---|---|
| Semua beli | 10,5 % (n 5.169) | 8,6 % | 21,0 % (n 1.498) | 13,8 % |
| Umur token ≤ 10 mnt | 22,0 % | 18,1 % | 34,9 % | 20,0 % |
| Umur 10–60 mnt | 8,1 % | 7,2 % | 30,6 % | 20,3 % |
| Umur 1–6 jam | 7,7 % | 11,1 % | 9,3 % | 15,3 % |
| Per token (beli pertama saja) | 11,4 % | – | 14,7 % | – |
| INSIDER | 6,9 % (n 29) | | 25 % (n 12) | |

Ada sedikit keunggulan, terutama pada token muda di BSC. Namun keunggulan per token BSC hilang (14,7 %), karena
angka per-beli dikembungkan oleh banyak dompet "lolos" yang menumpuk di beberapa pemenang yang sama.

**Hasil mengikuti** (masuk 2 menit sesudah beli, jalur harga token_snapshots ±60 detik, biaya 3 %, rata per posisi, CI90
bootstrap):

| Sinyal | RH n | RH TP2/SL50 | BSC n | BSC TP2/SL50 |
|---|---|---|---|---|
| ≥ 1 dompet lolos beli | 619 | **−2,0 %** (−6,4 … +2,9) | 170 | −16,0 % |
| ≥ 2 dompet lolos ≤ 60 mnt | 406 | −7,1 % (−12,7 … −0,9) | 111 | −22,3 % |
| ≥ 3 dompet lolos ≤ 60 mnt | 321 | −13,1 % | 92 | −15,3 % |
| Pembanding acak (umur & hari sama dengan sinyal ≥ 2) | 1.221 | −10,1 % | 334 | −22,4 % |

- Exit lain tidak mengubah kesimpulan. TP 3×/SL 50: RH ≥ 1 −2,3 %. TP 1,5×/SL 30: semua −6 sampai −13 %. Pegang
  24 jam: median −45 sampai −67 %.
- Jeda 1 menit vs 3 menit: RH ≥ 1 −2,1 % vs −4,1 %, dan ≥ 2 −4,8 % vs −8,6 %. Setiap menit keterlambatan memakan
  keunggulan.
- **Konfluensi tidak menolong, malah lebih buruk.** Dompet kedua dan ketiga datang sesudah harga naik.
- Satu irisan eksploratif (1 dari 8 irisan umur): **RH, dompet lolos membeli token berumur ≤ 10 mnt → +9,7 %** (n 145,
  150 token, CI90 −1,1 … +20,4, menang 46 %). Pembanding acak RH pada umur yang sama −0,8 % (n 498). Irisan ini belum
  bermakna setelah dikoreksi untuk banyaknya irisan, dan BSC pada umur yang sama justru −18,9 %.

## 5. Keterbatasan

- Buku baru berumur 16 jam dengan 33 runner. Hampir semua pertanyaan "berulang" masih kekurangan sampel.
- Data mikro berhenti 22 Sep 05:55 WIB (mikro_wallet tidak bertambah sejak itu), jadi uji maju hanya mencakup 11 hari.
  Harga masuk mikro berasal dari snapshot di sekitar waktu beli, bukan harga eksekusi. Jalur harga beresolusi ±60 detik,
  sehingga SL 50 % rata-rata tereksekusi di −53 %.
- Solana tidak punya sumber tak bias untuk dompet anonim. Semua angka Solana untuk dompet non-KOL berasal dari
  wallet_play/GMGN yang bias ke pemenang.
- Kriteria kelas pada uji 4b meniru buku, tetapi hit dihitung dari "puncak ≥ 5× sesudah beli", bukan dari "masuk
  sebelum menit pump". Uji dengan menit pump yang tepat butuh deteksi runner historis untuk 8–22 Sep.
- Klaster memakai funder GMGN, yang kosong 46 % di RH.

## 6. Perbaikan pipeline (urut prioritas; tidak dikerjakan di riset ini)

1. **Buang akun non-trader.** Dompet yang menjadi top1/top2 holder dengan buy $0 di ≥ 3 runner, atau muncul di > 100
   token wallet_play dengan buy $0, harus dimasukkan ke daftar blokir sistem, dikeluarkan dari dompet_skor/jalur cepat,
   dan diberi kelas BAHAYA/abaikan. `GpMZ…xFbL` perlu segera dikeluarkan dari daftar ALPHA dan jalur cepat.
2. **Batasi AWAL.** AWAL hanya berlaku bila tMasuk ≥ tLahir − 5 mnt DAN tMasuk ≥ P − 60 mnt. Selain itu masuk DINI.
   Hitung "AWAL/PRA_PUMP" untuk ALPHA hanya dari jendela P − 60 … P − 2 mnt.
3. **Hub funder bukan klaster.** Funder yang mendanai ≥ 5 dompet atau muncul di ≥ 3 runner diperlakukan sebagai hub (tidak
   menggabungkan). Tambahkan **klaster perilaku**: dua dompet yang membeli token yang sama dalam ≤ 60 detik dengan ukuran
   selisih ≤ 20 % di ≥ 2 token dihitung satu operator.
4. **pPop dari sumber tak bias.** Gunakan mikro/tape per chain (RH ±8 %, BSC ±19 %), bukan wallet_play. Beri label
   percobaan wallet_play sebagai "bias" dan kecualikan dari penyebut, atau beri bobot rendah.
5. **Isi yang kosong.** buy_usd 48 % dan funder 46 % kosong di RH. Isi buy_usd dari rh_tape/mikro bila GMGN kosong.
   Nyalakan kembali mikro_wallet (berhenti 22 Sep) karena hanya sumber inilah yang memberi penyebut jujur untuk RH/BSC.

## 7. Rekomendasi aturan sinyal

- **Jangan live.** Tidak ada aturan dompet yang positif dengan CI90 > 0 setelah biaya 3 %. Konfluensi ≥ 2 dompet
  (desain dompet_sinyal v1) justru lebih buruk daripada satu dompet dan tidak lebih baik daripada pembanding acak.
- Pertahankan buku sebagai **perekam**. Sinyal v1 boleh tetap berjalan di paper, tetapi setelah perbaikan 1–3 di atas.
  Tanpa perbaikan itu, "sinyal" hanya akan mengukur akun vault dan bundler.
- **Satu hipotesis untuk praregistrasi v2 (paper, bukan live)**: *Robinhood, token berumur ≤ 10 mnt sejak pair, dibeli
  oleh dompet yang pada D − 24 jam punya ≥ 2 beli yang disusul ≥ 5× dan skor ≥ 1,5 × pPop mikro; masuk ≤ 60 detik
  sesudah beli terlihat; TP 2×, SL 50 %, horizon 24 jam; biaya 3 %.* Target: ≥ 150 posisi baru, rata bersih > 0 dengan
  CI90 > 0, dan lebih baik daripada beli acak token berumur ≤ 10 mnt pada periode yang sama. Syaratnya adalah pendengar
  on-chain RH (mikro) hidup lagi, karena sinyal ini butuh jeda ≤ 60 detik.
- **Rekam, jangan perdagangkan**: pola pecah-beli RH (2 dompet, satu funder, ukuran identik, menit sama). Kumpulkan
  ≥ 100 kejadian dari mikro sebelum diuji.
- **Data yang perlu dikumpulkan**:
  1. mikro_wallet RH/BSC berjalan lagi (penyebut jujur plus jeda real-time);
  2. deteksi runner historis 8–22 Sep dari token_snapshots, supaya peran PRA_PUMP bisa diuji mundur tanpa GMGN;
  3. untuk Solana: riwayat beli per dompet kandidat lewat Helius, ≤ 20 dompet/hari sesuai anggaran PRAREG. Tanpa itu,
     penilaian insider Solana tetap bias ke pemenang;
  4. lebih banyak runner: minimal 150–200 runner (±2–3 minggu dengan laju sekarang) sebelum kelas INSIDER punya arti.
