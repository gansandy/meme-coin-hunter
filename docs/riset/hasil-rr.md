# Riset RR (ride-rug) — hasil

Pra-registrasi: [`RANCANGAN-RR.md`](RANCANGAN-RR.md) (ditulis lebih dulu, tidak diubah setelah melihat angka).
Dijalankan 2026-09-17 oleh Claude (pelaksana). **Hanya analisis + simulasi.** Tidak ada varian paper, tidak ada
live, tidak ada kartu, tidak ada transaksi dikirim, tidak ada file `src2/belajar/*` disentuh.
Skrip: `src2/alat/bt-rr.ts` (lolos `tsc --strict`). Data mentah: `hasil-rr.json`.

Jendela data: **2026-09-16 23:52 – 2026-09-17 06:35 UTC (6,7 jam)**, 3.466 pool Arc ber-swap,
`scratchpad/arc-lahir.db` + 42.318 event ModifyLiquidity (**termasuk 5.965 delta negatif**) dari
`scratchpad/audit30/modliq.db`, ditambah **349 permintaan RPC publik Arc** (pengirim transaksi + bytecode token).
Server produksi **tidak dapat dihubungi** pada 5 dari 6 percobaan (jump host `143.198.87.76` timeout);
karena itu **tidak ada validasi luar-sampel 24 jam** — batasan terpenting laporan ini, lihat §6.

## 0. Putusan singkat

**Jangan bangun.** Ekspektasinya positif di data ini (+$1,62 per posisi $8, menang 94 %, terjebak 6,0 %,
mengalahkan 200/200 seed acak), sehingga 5 dari 6 syarat pra-registrasi lolos — tetapi **syarat kemandirian
gagal total**: 149 dari 149 kandidat berasal dari **satu operator**, dan seluruh keuntungan bergantung pada satu
parameter yang **dikendalikan penuh oleh penipu itu**: kapan likuiditas ditarik. Bila ia menarik pada +30 detik
(bukan +249 detik median sekarang), hasilnya berbalik menjadi **−$2,16 per posisi** dan 44 % posisi terjebak;
pada +15 detik **seluruh modal hilang, 100 % posisi**. Tidak ada tanda peringatan: jual besar sebelum rug punya
**lift 0,80×**, artinya lebih buruk daripada tebak acak.

## 1. Anatomi peluncur

Gerbang yang dipakai hanya memakai informasi yang **ada di blok kelahiran** (tanpa look-ahead):
V4 tanpa hook + rentang LP penuh (−887200..887200) + fee 1 % + tickSpacing 200 + ΔL ≥ 1e23 +
USDC nyata di pool $5–20k. Dari 3.466 pool ber-swap, **149 lolos**, dan ketiga klaster ΔL-nya
**100 % di-rug** — gerbang ini bukan menyaring pool bagus, ia mengenali satu produk penipuan.

| klaster (ΔL) | n | rug | tarik p10/p50/p90 (dtk) | swap ke-1 | ukuran swap ke-1 | USDC lahir | swap sebelum rug (p50) | beli luar sebelum rug (p50) |
|---|---:|---:|---|---:|---:|---:|---:|---:|
| 1,2899e24 | 75 | 100 % | 40 / 359 / 467 | +8,6 dtk | $346 | $7.001 | 238 | $39.058 |
| 1,1904e24 | 54 | 100 % | 27 / 136 / 657 | +8,6 dtk | $196 | $6.421 | 67 | $6.716 |
| 3,8169e23 | 20 | 100 % | 56 / 253 / 694 | +8,6 dtk | $201 | $6.421 | 95 | $9.049 |
| **gabungan** | **149** | **100 %** | **33 / 249 / 614** (p25 76) | +8,6 dtk | — | — | — | — |

**Urutan skripnya** (sama pada ketiga klaster):

1. **Likuiditas**: satu transaksi mengirim ±$6.421 atau $7.001 USDC **nyata** ke position manager
   `0x6049c9a0…`, rentang penuh, **dua sisi** (0 dari 149 pool satu-sisi — jual selalu mungkin secara mekanis).
   Deployer selalu dompet segar (nonce 3 pada audit sebelumnya).
2. **Token** = *minimal proxy* 131 byte yang meneruskan **semua** panggilan ke satu implementasi bersama
   `0xaa413ad7a5d9d3de13d2ae82150c773ac41efa11`, dan alamat tokennya **di-vanity `…7777`** (CREATE2).
3. **Swap skrip pertama**: **8,6 detik** (16–17 blok) setelah likuiditas, **149/149 arah BELI**, $196–$346,
   dan **148 dari 149 lewat satu router `0x43d894e229a008c72e96872739719b9cfda941d5`**.
4. **Bukan satu wallet.** Pengirim swap pertama = **96 alamat berbeda untuk 149 pool** (terbanyak 7×).
   Yang konsisten bukan walletnya melainkan **routernya, ukurannya, dan detiknya**. Pada 25 pool sampel
   (8 swap pertama, pengirim dibaca dari rantai): **19 dari 25 (76 %) pembeli pertama itu MENJUAL lagi** dalam
   8 swap pertama (indeks jual p50 = swap ke-5) — pembeli pertama adalah pembalik, bukan pemegang.
5. **Pembeli luar**: 6 wallet berbeda (p50) dalam 8 swap pertama; sampai penarikan, $6.716–$39.058 uang orang
   lain masuk per pool.
6. **Penarikan**: satu event ModifyLiquidity negatif menghapus ≥ 90 % L. Median +249 dtk, tetapi **p10 = 33 dtk**
   dan **18 dari 149 pool (12 %) di-rug < 40 dtk**. Sesudah itu tidak ada pasar sama sekali.

**Tanda peringatan 5–10 detik sebelum rug: TIDAK ADA.** Diuji langsung: "jual ≥ $100" sebagai prediktor
"rug dalam 10 detik" memberi presisi **2,2 % (111/5.101)** melawan basis **2,7 %** → **lift 0,80×**. Penurunan
likuiditas parsial juga tidak mendahului: penarikan datang sebagai **satu event tunggal tanpa pemanasan**.
Angka "43–60 % rug didahului jual besar dalam 10 dtk" yang muncul di hitungan pertama **menyesatkan** — itu
hanya mencerminkan bahwa jual besar sering terjadi, bukan bahwa ia informatif.

## 2. Simulasi "ikut beli lalu jual semua"

Aturan: masuk **t_kirim detik setelah swap skrip pertama** (deteksi WSS < 1 dtk sudah terbukti di Riset W;
t_kirim = susun + tanda tangan + masuk blok, **belum pernah diukur** — parameter, bukan hasil). Jual **100 %**
pada target pertama yang tercapai. Urutan dalam blok **pesimistis** (tx kita sesudah semua swap lain).
Likuiditas aktif dari **seluruh** posisi LP; L = 0 → tidak fill; rug sebelum jual = **rugi penuh**;
hasil jual dibatasi USDC nyata di rentang aktif. Biaya: fee pool 1 % dua sisi + gas $0,01/tx × 2.

### 2a. Bersyarat t_kirim (TP +30 %, time-stop 20 dtk)

| modal | t_kirim | n isi | tidak fill | **terjebak** | net $ | **/posisi** | menang | p05 | p50 | p95 | rugi terburuk |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| $8 | 1 dtk | 149 | 0 | 5,4 % | +242,82 | **+1,63** | 95 % | −8,00 | +2,26 | +3,14 | −8,00 |
| $8 | **2 dtk** | 149 | 0 | **6,0 %** | +240,64 | **+1,62** | 94 % | −8,00 | +2,25 | +3,55 | −8,00 |
| $8 | 3 dtk | 149 | 0 | 6,0 % | +219,98 | +1,48 | 93 % | −8,00 | +1,86 | +3,70 | −8,00 |
| $8 | 5 dtk | 149 | 0 | 10,7 % | +172,38 | +1,16 | 89 % | −8,00 | +1,87 | +4,09 | −8,00 |
| $20 | 2 dtk | 149 | 0 | 6,0 % | +598,05 | **+4,01** | 94 % | −20,00 | +5,59 | +8,83 | −20,00 |
| $20 | 5 dtk | 149 | 0 | 10,7 % | +425,79 | +2,86 | 89 % | −20,00 | +4,63 | +10,18 | −20,00 |

Masuk p50 **+10,6 dtk** sejak lahir, keluar p50 **+26,4 dtk** (p90 +32,9 dtk). Harga isi p50 **1,12×** harga
lahir, harga jual p50 **1,31× harga isi**. Alasan exit: TP+30 **89**, time-stop 20 dtk **51**, terjebak **9**.

### 2b. Grid target × batas waktu (modal $8, t_kirim 2 dtk, tanpa alarm)

| TP \ ts | 10 dtk | 20 dtk | 30 dtk | 45 dtk |
|---|---|---|---|---|
| **+20 %** | +1,36 (terjebak 2,0 %) | +1,24 (4,7 %) | +1,28 (4,7 %) | +1,28 (4,7 %) |
| **+30 %** | +1,61 (2,0 %) | +1,62 (6,0 %) | +1,78 (6,0 %) | +1,69 (7,4 %) |
| **+50 %** | +1,65 (3,4 %) | +1,98 (8,1 %) | +2,21 (9,4 %) | +1,93 (15,4 %) |
| **+100 %** | +1,77 (3,4 %) | +2,26 (9,4 %) | **+3,09 (12,8 %)** | +3,12 (**20,1 %**) |

Serakah membayar sampai satu titik: TP +100 % / ts 30 dtk memberi +$3,09/posisi tetapi menaikkan posisi terjebak
menjadi 12,8 %. Semua sel positif — karena semua pool ini memang dipompa dulu sebelum di-rug.

Alarm "keluar begitu ada jual" menurunkan risiko tetapi juga hasil: alarm jual apa pun → terjebak turun
**6,0 % → 3,4 %**, PnL turun ke +$1,43/posisi; alarm jual ≥ $100 → 4,0 % dan +$1,37/posisi.

### 2c. Executability jual (ini yang dulu salah di Riset N)

- **0 dari 149 posisi** dibatasi USDC pool. Kedalaman saat masuk p50 **$7.275**, USDC nyata di pool saat exit
  p50 **$8.052**. Pool template dua sisi dan dangkal-tetapi-nyata, jadi keluar $8–$20 tidak bermasalah.
- **Dampak harga beli kita**: $8 = **0,11 %**, $20 = **0,27 %** pada kedalaman p50. Kecil, dan sengaja tidak
  di-feedback ke swap orang lain (bias kecil yang menguntungkan model, disebutkan apa adanya).

### 2d. Uji ketahanan (semua dipra-registrasi)

| uji | hasil (modal $8, t_kirim 2 dtk, TP+30/ts20) |
|---|---|
| tanpa-terbaik | +$236,64 (dari +$240,64) — tanda bertahan ✅ |
| dua paruh (jam genap/ganjil) | +$144,60 / +$96,10 — dua-duanya positif ✅ |
| **acak-sesudah (200 seed, entry acak 0–60 dtk)** | nyata **+1,62** vs acak p05 +0,61 / p50 **+0,93** / p95 +1,27 → **mengalahkan 200/200 seed** ✅ |
| urutan blok optimis | +1,64 (vs +1,62 pesimistis) — urutan tidak mengubah kesimpulan ✅ |
| per klaster | +2,67 (n 75) · +0,17 (n 54) · +1,54 (n 20) — positif di ketiganya, **tetapi ketiganya satu operator** ❌ |

Catatan jujur atas "acak-sesudah": model nol itu pun **+$0,93/posisi**. Artinya sebagian besar edge datang dari
**memilih pool ini**, bukan dari mensinkronkan diri ke swap skrip; menunggu swap skrip menambah ±$0,69/posisi.

## 3. Bahaya

### 3a. Skenario terburuk realistis

| skenario | apa yang terjadi | angka (modal $8) |
|---|---|---|
| **Operator mempercepat rug** | penarikan dipindah ke +30 dtk untuk semua pool | **−$2,16/posisi, 44 % terjebak** |
| idem, +25 dtk | | −$3,07/posisi, 54 % terjebak |
| idem, +20 dtk | | −$3,97/posisi, 62 % terjebak |
| idem, **+15 dtk** | rug sebelum tx jual kita bisa masuk blok | **−$8,00/posisi = 100 % modal, 100 % posisi** |
| seluruh jadwal digeser 30 dtk lebih awal | distribusi nyata − 30 dtk | +$1,34/posisi, 8,6 % terjebak (masih positif) |
| **pajak jual tersembunyi 1 %** | implementasi token diganti | +$1,52/posisi |
| pajak jual **10 %** | | +$0,65/posisi |
| pajak jual **50 %** / honeypot penuh | jual ditolak / disunat | **−$3,20/posisi, 0 % menang** |
| tx kita gagal/telat (t_kirim 5 dtk) | | +$1,16/posisi, terjebak naik ke 10,7 % |
| likuiditas satu sisi | jual mustahil | **0 dari 149 pool** di klaster ini — risiko nol *hari ini* |

**Ambang mati**: sapuan "rug tetap pada +X dtk" menunjukkan tebing tajam antara **+30 dtk (−$2,16)** dan
**+35 dtk (+$1,61)**. Sebabnya aritmetika: masuk p50 +10,6 dtk, keluar p50 +26,4 dtk (p90 +32,9). **Seluruh
strategi hidup di jendela 33 detik yang panjangnya ditentukan oleh penipu, bukan oleh kita.** Saat ini p10
distribusi nyata = 33 dtk — tepat di bibir tebing itu, dan 18 pool (12 %) sudah berada di bawahnya.
Sembilan posisi yang terjebak di simulasi ini di-rug pada detik 11, 20, 20, 24, 25, 27, 28, 28, 33.

### 3b. Honeypot / pajak jual — hasil pemeriksaan bytecode

Token = proxy 131 byte → implementasi bersama `0xaa413ad7…` (2.735 byte). Selector yang **ADA**:
`name symbol decimals totalSupply balanceOf allowance approve transfer transferFrom renounceOwnership`.
Selector yang **TIDAK ADA**: `owner() transferOwnership mint burn pause unpause paused setFee setTax
blacklist setBlacklist isBlacklisted setMaxTx excludeFromFee permit`. Enam selector sisanya tak teridentifikasi.
Kesimpulan: **ERC-20 polos, tanpa pajak, tanpa daftar hitam, tanpa mint, tanpa pemilik aktif** — hari ini.
Tetapi target proxy itu **hardcoded per token**, jadi operator tinggal men-deploy implementasi baru untuk token
berikutnya dan seluruh asumsi ini gugur **tanpa pemberitahuan**. Setiap entry wajib memeriksa `eth_getCode`
token dan menolak bila hash kode ≠ `0xb37bb4c9…` — satu panggilan RPC, ±50 ms dari anggaran 8,3 dtk.

### 3c. Ukuran taruhan

p(menang) 94,0 %, rata menang **+27,9 % modal**, rata kalah **−100 % modal** → **Kelly kasar 72 % bankroll per
posisi**. Angka itu **tidak boleh dipakai**: Kelly mengasumsikan distribusinya benar, padahal ketidakpastian
terbesar di sini bukan varians melainkan **satu pihak yang bisa mengubah aturannya**. Dengan rug tetap +30 dtk,
Kelly-nya negatif. Ukuran yang masuk akal kalau tetap dicoba: ≤ 1 % bankroll per posisi, plafon harian, dan
saklar mati begitu tiga posisi berturut-turut terjebak.

### 3d. Reputasi dan etika — dikatakan terang-terangan

**Keuntungan strategi ini bukan datang dari peluncurnya.** Peluncur mengambil uangnya dari pool saat menarik
likuiditas. Uang yang kita ambil datang dari **pembeli yang masuk SESUDAH kita**: p50 **$1.376** dibeli orang
lain antara detik kita masuk dan detik kita jual, dan hanya 9 dari 149 posisi yang tidak punya pembeli baru.
Harga jual kita p50 = 1,31× harga beli kita **karena orang-orang itu membeli**, dan 100 % dari pool itu
di-rug beberapa menit kemudian — jadi mereka **hampir pasti kehilangan uangnya**. Dalam praktiknya ini
**menjual token penipuan kepada calon korban**, sambil menambah volume dan grafik hijau yang membuat token itu
tampak hidup. Selain soal benar-salahnya, konsekuensi praktisnya: ini **balapan melawan operator penipuan yang
memegang tombol**, dan wallet dengan pola seperti ini mudah ditandai bursa/analitik sebagai peserta skema.

## 4. Syarat lolos pra-registrasi: 5 lolos, 1 gagal

| syarat (§6 RANCANGAN) | hasil |
|---|---|
| E[PnL] > 0 pada t_kirim 2 dtk, dan tetap > 0 tanpa-terbaik | ✅ +$1,62 → +$236,64 tanpa-terbaik |
| % terjebak < 10 % pada t_kirim 2 dtk | ✅ **6,0 %** |
| tanda sama di kedua paruh waktu | ✅ +144,60 / +96,10 |
| mengalahkan ≥ 190/200 seed acak-sesudah | ✅ **200/200** |
| n ≥ 30 **dan edge pada ≥ 2 klaster independen** | ❌ **149/149 pool = satu operator** (satu position manager, satu implementasi token, satu router, tiga template ΔL dari deployer-deployer segar milik pihak yang sama) |
| tetap positif bila rug dipercepat 30 dtk | ⚠️ ya untuk **pergeseran** distribusi (+$1,34) — **tidak** untuk rug **tetap** +30 dtk (−$2,16) |

Sesuai aturan yang ditetapkan sebelum melihat angka: **satu syarat gagal → putusan "jangan bangun"**.

## 5. Kalau pemilik tetap ingin melanjutkan (rancangan, TANPA implementasi)

Prasyarat mutlak, berurutan, dan setiap tahap punya hak veto:

1. **Ukur t_kirim dulu, sebelum satu baris kode strategi ditulis.** Kirim ±20 transaksi $0,50 (transfer USDC ke
   dompet sendiri) dari VPS yang sama dengan listener, catat `terima log → tx masuk blok`. Lanjut hanya bila
   **p90 ≤ 2 dtk**. Seluruh tabel §2a runtuh di t_kirim 5 dtk (+$1,16, terjebak 10,7 %).
2. **WSS listener Arc**: `wss://rpc.mainnet.arc.io` + `wss://rpc.quicknode.mainnet.arc.io`, satu langganan
   `logs` PoolManager (Initialize + ModifyLiquidity), dedup per `transactionHash`, heartbeat `newHeads` dengan
   reconnect > 3 dtk (Riset W §4 — dRPC mati diam-diam setelah 4,6 menit).
3. **Gerbang keras di listener** (semua dari payload log, tanpa RPC tambahan): tanpa hook + rentang penuh +
   fee 1 % + tickSpacing 200 + ΔL ≥ 1e23 + USDC nyata $5–20k. Ditambah **satu** panggilan
   `eth_getCode(token)`: tolak bila hash kode ≠ bytecode proxy yang dikenal.
4. **Jalur eksekusi Arc dengan kunci sendiri**: dompet khusus, saldo ≤ $100, nonce dikelola lokal, transaksi
   pra-susun, tanpa approve berulang, jual lewat router yang sama dengan pembeli lain.
5. **Syarat lolos paper 72 jam** (ditetapkan sekarang): ≥ 60 posisi; PnL/posisi > 0 di **tiap** hari;
   **terjebak < 10 %**; keluar p90 ≤ 35 dtk sejak lahir; **≥ 2 hari dengan peluncur berbeda** (bila 72 jam itu
   pun hanya satu operator, tetap **jangan** naik ke live); kerugian beruntun maksimum ≤ 5 posisi.
6. **Saklar mati otomatis**: berhenti permanen bila median waktu penarikan 20 pool terakhir turun di bawah
   **60 dtk**, atau bila satu pool memakai bytecode token yang belum pernah dilihat.

## 6. Batasan yang harus ikut dibaca

- **Tidak ada luar-sampel.** Jendela hanya **6,7 jam** dan seluruhnya satu operator; server produksi (24 jam,
  median rug 70 dtk, kolom `pengirim`) tidak dapat dihubungi pada 5 dari 6 percobaan. Angka di sini
  **in-sample sepenuhnya**.
- Regime produksi 24 jam melaporkan median rug **70 dtk** vs 249 dtk di jendela ini. Pada rug tetap +70 dtk
  simulasi masih +$1,61/posisi — tetapi itu memakai *median*, bukan ekornya; p10-nya tidak diketahui.
- t_kirim **belum pernah diukur sekali pun**. Semua baris §2 bersyarat padanya.
- Swap orang lain diputar ulang apa adanya; beli kita tidak mengubah perilaku mereka (bias kecil, menguntungkan).
- Identitas wallet hanya dari **25 pool sampel** (349 permintaan RPC publik Arc, tanpa kunci); pertanyaan
  "pembeli luar berapa wallet" dijawab atas sampel itu, bukan populasi.
