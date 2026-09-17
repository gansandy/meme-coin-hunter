# Kualitas volume — tiga tipe (VOLUME-1)

_Dibuat 2026-09-17T20:02Z oleh `src2/alat/bt-volume.ts`. Ambang dibekukan di_
_`src2/keputusan/aturanVersi.ts` (VOLUME-1) SEBELUM berkas ini pertama kali dijalankan._

## 1. Lengan produksi — tape swap `rh_swap` + `arc_swap`

Jendela klasifikasi 120 mnt pertama tape tiap token; horizon ke depan 360 mnt dari tape yang sama.
Token dinilai: **1500** (900 Robinhood, 600 Arc).

### 1.1 Cakupan — berapa token PUNYA data yang dituntut definisi baru

| chain | n token | ada fee terukur | ada wallet | ada kedalaman (harga↔vol) | ada umur pool | cakupan median |
|---|---|---|---|---|---|---|
| robinhood | 900 | 325 | 900 | 288 | 549 | 75 % |
| arc | 600 | 67 | 0 | 171 | 593 | 38 % |

Kenapa `feeRasio` sering null (alasan apa adanya, bukan diisi nol):

- 426× — tarif pool konstan N ppm — rasio fee/volume tautologis, bukan pengukuran
- 382× — volume USD tidak terukur
- 300× — tarif nominal pool tidak diketahui

### 1.2 Distribusi kelas

| chain | organik | wash | bot pump | unknown |
|---|---|---|---|---|
| robinhood | 28 | 71 | 15 | 786 |
| arc | 0 | 59 | 8 | 533 |

### 1.3 Hasil ke depan per kelas (horizon 360 mnt — BUKAN 24 j/7 hari)

> Kolektor swap baru hidup 17 Sep, jadi horizon 24 j / 7 hari **BELUM CUKUP DATA** dan tidak dilaporkan.

| kelas | n | median kelipatan akhir | ≥ 2× | ≥ 1,5× | ≤ 0,5× | median drawdown |
|---|---|---|---|---|---|---|
| organik | 3 | BELUM CUKUP DATA | | | | |
| wash | 64 | 0.95 | 34 % | 47 % | 11 % | 0.70 |
| bot_pump | 1 | BELUM CUKUP DATA | | | | |
| unknown | 554 | 0.88 | 48 % | 55 % | 20 % | 0.46 |
| **acuan (semua)** | 622 | 0.89 | 47 % | 54 % | 19 % | 0.49 |

### 1.4 Ablasi sebagai saringan — definisi BARU vs saringan LAMA (turnover ≥ 40 ×)

| semesta | n | median kelipatan akhir | ≥ 2× | selisih ≥ 2× vs acuan |
|---|---|---|---|---|
| acuan (tanpa saringan) | 622 | 0.89 | 47.1 % | +0.00 pp |
| buang wash (VOLUME-1) | 558 | 0.88 | 48.6 % | +1.46 pp |
| buang bot pump (VOLUME-1) | 621 | 0.89 | 47.0 % | -0.09 pp |
| buang wash + bot pump | 557 | 0.88 | 48.5 % | +1.37 pp |
| hanya organik | 3 | BELUM CUKUP DATA | | |
| buang turnover ≥ 40× (saringan LAMA) | 618 | 0.89 | 47.2 % | +0.14 pp |

### 1.5 `clawrena_fee` — fee nyata per proyek Solana

313 baris, 177 punya fee & volume > 0. Rasio fee/volume: median **0.01000**, 1 nilai berbeda (0.010000).

> **Tidak bisa dipakai membedakan wash.** Rasio fee/volume di feed ini konstan — fee di sana adalah volume × tarif tetap, jadi hasilnya tautologis persis seperti `fee_ppm` pool yang konstan. Buyback (`buyback_sol`) adalah angka independen dan itulah kandidat sumber fee sejati, bukan `gross_fees_sol`.

### 1.6 Contoh (untuk diperiksa manual)

- **wash** FLTX (robinhood) skor 100 · fee 0.00× nominal (≤ 0.5) — volume tinggi, fee sangat kecil · 9 % swap dari wallet berbeda (≤ 35 %) · sirkularitas 98 %
- **wash** META (robinhood) skor 95 · fee 0.33× nominal (≤ 0.5) — volume tinggi, fee sangat kecil · 9 % swap dari wallet berbeda (≤ 35 %) · harga hampir tidak bergerak: 0.00 poin-% per 1 % kedalaman diperdagangkan
- **wash** GLD (robinhood) skor 95 · fee 0.00× nominal (≤ 0.5) — volume tinggi, fee sangat kecil · 13 % swap dari wallet berbeda (≤ 35 %) · harga hampir tidak bergerak: 0.02 poin-% per 1 % kedalaman diperdagangkan
- **bot_pump** Nautilo (robinhood) skor 100 · 100 % volume di 60 dtk pertama umur pool · burst 60 swap/dtk · median jeda 0.00 dtk
- **bot_pump** P(DOOM) (robinhood) skor 100 · 100 % volume di 60 dtk pertama umur pool · burst 149 swap/dtk · median jeda 0.00 dtk
- **bot_pump** MEMEBID (robinhood) skor 100 · 100 % volume di 60 dtk pertama umur pool · burst 68 swap/dtk · median jeda 1.00 dtk
- **organik** LIGMA (robinhood) skor 90 · 78 % swap dari wallet berbeda (28 wallet) · fee 1.14× nominal — sebanding volume · harga bergerak +11.1 % sementara volume = 0.0 % kedalaman
- **organik** MUSE (robinhood) skor 75 · 73 % swap dari wallet berbeda (52 wallet) · fee 1.20× nominal — sebanding volume · sirkularitas rendah 0 %
- **organik** musework (robinhood) skor 65 · 63 % swap dari wallet berbeda (26 wallet) · harga bergerak -97.2 % sementara volume = 1.9 % kedalaman · fee ❔ tarif nominal pool tidak diketahui

## 2. Lengan 15 hari (`bt-data.db`) — apa yang BISA dan TIDAK BISA diuji di sini

Tabel swap per-transaksi di dataset ini: **TIDAK ADA**.
Akibatnya, pada 15 hari ini: `feeRasio` = UNKNOWN untuk **100 %** token, dan `walletPerSwap` (union wallet)
tidak bisa dihitung sama sekali. Yang tersedia hanyalah `mikro_token` (bin ±60 dtk).

`mikro_token`: 124.881 bin pada **424** token dari 34.831 token dataset (**1.2 %** cakupan).

### 2.1 Proksi bin (BERLABEL — bukan VOLUME-1) + hasil 24 j / 7 hari

> `walletProksi` = Σ pembeli_unik per bin ÷ Σ swap. Ini **batas atas**: pembeli yang sama di dua bin terhitung dua kali.
> Karena itu kelasnya diberi awalan `proksi_` dan **tidak boleh** disamakan dengan kelas VOLUME-1.

| kelas proksi | n | ≥ 2× dalam 24 j | ≥ 2× dalam 7 hari | ≤ −90 % (7 hari) | median drawdown |
|---|---|---|---|---|---|
| proksi_mirip_organik | 20 | 17.6 % (n=17) | 22.2 % (n=18) | 16.7 % | 0.53 |
| proksi_mirip_wash | 38 | 20.0 % (n=35) | 25.0 % (n=36) | 11.1 % | 0.64 |
| proksi_unknown | 310 | 26.3 % (n=232) | 34.7 % (n=248) | 9.3 % | 0.45 |
| **acuan (semua)** | 368 | 25.0 % (n=284) | | | |

### 2.2 Saringan LAMA (turnover ≥ 40 × likuiditas) pada semesta yang sama

| semesta | n | ≥ 2× dalam 24 j |
|---|---|---|
| ditandai wash lama | 39 | 10.3 % |
| sisanya | 245 | 27.3 % |

### 2.3 Ablasi pada keluarga alert KOL

Alert beli KOL yang bisa dinilai 24 j: **5799** dari 7841. Punya kelas proksi: **2842** (sisanya di luar cakupan `mikro_token`).

| semesta | n | ≥ 2× dalam 24 j | selisih vs acuan |
|---|---|---|---|
| acuan (semua alert) | 5799 | 34.2 % | +0.00 pp |
| buang proksi_mirip_wash | 5226 | 36.2 % | +1.97 pp |
| hanya proksi_mirip_organik | 105 | 37.1 % | +2.91 pp |
| buang turnover ≥ 40× (LAMA) | 5533 | 34.3 % | +0.09 pp |

## 3. Vonis

1. **Definisi lama vs baru.** Saringan wash lama (turnover ≥ 40 × likuiditas) nyaris tidak memindahkan apa pun
   di kedua lengan (§1.4, §2.3) — konsisten dengan riset J yang mengukurnya −0,65 pp. Definisi baru
   memindahkan lebih banyak, tapi ARAHNYA kecil: membuang `wash` sedikit menaikkan peluang ≥ 2×,
   membuang `bot_pump` justru tidak. Jadi: lebih baik dari yang lama, **belum cukup untuk menjadi gerbang**.
2. **Cakupan adalah kendala utama, bukan definisinya.** Mayoritas token jatuh ke `unknown` karena
   `feeRasio` memang tidak terukur: tarif pool yang konstan membuat fee/volume tautologis, dan volume USD
   hanya ada saat quote-nya stabil. Untuk Arc, `pengirim` adalah router sehingga metrik wallet selalu UNKNOWN.
3. **Karena itu VOLUME-1 dipasang sebagai LABEL**: dicetak di kartu dan disimpan di `observasi_ledger`
   (kolom `vol_*`, migrasi 083) sebagai fitur yang DIUKUR. Tidak ada gerbang yang menolak token karenanya.
4. **Yang akan menjawabnya:** `rh_swap`/`arc_swap` berjalan terus; sesudah ≥ 7 hari tape, ulangi berkas ini
   dengan horizon 24 j/7 hari. Ambang TIDAK boleh disetel ulang memakai hasil di atas — kalau meleset,
   itu VOLUME-2 dengan baris beku baru, bukan edit di tempat.

---

**Batas yang tidak ditutupi.** (a) Horizon 24 j/7 hari hanya ada di lengan 15 hari, dan di sana definisi
baru TIDAK bisa dihitung — jadi "kelas VOLUME-1 → hasil 24 j" masih **BELUM CUKUP DATA**; ia baru bisa
dijawab sesudah `rh_swap`/`arc_swap` mengumpulkan ≥ 7 hari ke depan. (b) Harga di lengan produksi
Robinhood adalah rasio kaki quote/token dari tape, bukan harga USD — sah untuk KELIPATAN, tidak untuk level.
(c) Kedalaman adalah TVL pool (proksi), bukan executable depth pada ukuran order kita.
