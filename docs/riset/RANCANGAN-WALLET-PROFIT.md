# RANCANGAN WALLET PROFIT (varian **WP**) — pra-registrasi

**Ditulis 17 September 2026, SEBELUM satu pun angka papan dilihat.** Commit berkas ini mendahului commit
kode dan mendahului papan pertama. Apa pun yang diubah sesudah papan pertama terbit membuat hitungan
30 token unik **mulai dari nol lagi**.

Perintah pemilik (17 Sep 2026), apa adanya:

> "Elit Global kalau pusing dibuang saja; cari yang memang profit trade-nya, tidak harus mereka."

Jadi: yang dicari bukan klan, bukan papan peringkat fomo.family, bukan handle terkenal — melainkan
**wallet mana pun, di chain mana pun, yang trade-nya benar-benar menghasilkan** menurut beli+jual yang
kita lihat sendiri di tape, lalu **diikuti ke depan** dan diukur dengan biaya serta latensi kita.

---

## 0. Kenapa ini eksperimen PROSPEKTIF, bukan ranking

Tiga pelajaran yang membentuk seluruh rancangan ini, dan yang membuat versi "ranking retrospektif" dari ide
ini **sudah divonis gagal**:

| pelajaran | isi | akibatnya di sini |
|---|---|---|
| `docs/riset/hasil-u.md` §U-1 | Ranking wallet menurut follower-PnL **akhir periode** memilih wallet yang ke depan LEBIH BURUK dari rata-rata populasi (Solana top-20 −$298/131 kesempatan vs semua-wallet −0,033/$; RH top-20 −$917/641). Lift vs populasi **negatif**. | Papan **tidak pernah** dipakai pada hari yang sama dengan data pembentuknya. Kohort hari D dibekukan dari papan **D−1** dan tidak boleh berubah selama 24 jam. |
| `docs/riset/hasil-q.md` §3 | Stabilitas skor wallet antar paruh: Spearman **0,23** (Dumb) / **0,11** (Smart). Skor yang tidak stabil berarti sifatnya kebetulan, bukan sifat wallet. | Stabilitas rank D→D+1 **diukur dan dilaporkan setiap hari** dari riwayat tabel `wallet_profit`. Bila Spearman median < 0,2 sepanjang jendela, papan dinyatakan noise walaupun shadow kebetulan positif. |
| `docs/riset/hasil-pw.md` | Pemenang besar = **satu trade beruntung** (kolom `1trade%` 38–111 %). Yang memisahkan pemenang bukan momen masuk melainkan dip saat masuk + exit dua irisan. | Peringkat memakai **PnL tanpa token terbaik** (`tanpaTerbaik`), bukan PnL total. Wallet yang seluruh untungnya dari satu token tidak naik papan. |

Jawaban partner Astra `astra/jawaban/20260917-1745-banting-setir.md` §C (PW) mengunci prosedurnya:

> "pilih cohort wallet hanya dari periode sebelum evaluasi, rekonstruksi seluruh trade yang tercakup
> **termasuk kerugian**, lalu ikuti ke depan pada delay realistis… Outlier bisa menjadi sumber profit nyata,
> tetapi **harus berulang di data baru**. Transfer/airdrop bukan laba trading."

**Hipotesis H1.** Wallet yang pada 7 hari sebelumnya menghasilkan PnL terealisasi positif **yang tidak
bergantung pada satu token**, dan yang bukan bot/infrastruktur/sniper, akan — bila belinya diikuti pada
hari berikutnya dengan latensi dan biaya kita — menghasilkan net > 0 dan **melebihi dua kontrol**.

**Hipotesis nol yang ingin dibunuh.** Tidak ada papan harian yang menghasilkan kohort yang (a) net pusat
> 0, (b) net stres > 0, (c) mengungguli kontrol wallet acak sepadan, dan (d) mengungguli kontrol
"token yang sama tanpa label wallet". Vonis `hasil-u.md` adalah prior saya: **saya berharap nol ini menang.**

---

## 1. Batas data — ditulis di muka supaya papan pertama tidak dibaca berlebihan

Diukur langsung di DB produksi (sesi ssh baca-saja, 17 Sep 2026 ±21:55 WIB), bukan diperkirakan:

| sumber | isi 7 hari | batas keras |
|---|---|---|
| `rh_swap` (Robinhood, SELURUH chain) | 89.071 swap, 17.098 wallet, 1.462 token, rentang **hanya ±4,7 jam** (kolektor baru menyala 17 Sep) | Rentang < 1 hari → syarat "≥3 hari aktif" **mustahil dipenuhi** sampai ±20 Sep. Papan RH hari-hari pertama akan **kosong**, dan itu hasil yang benar, bukan bug. 3,5 % baris tanpa `wallet`/`token` (swap yang kaki Transfer-nya tidak terbaca) dibuang, bukan ditebak. `usd` hanya terisi pada **35 %** baris (quote USDG); separuh baris bahkan tidak punya `quote` terbaca — lihat §1.1. |
| `wb_tape` (Solana, whobought) | 160.503 baris, rentang **7,4 hari**, 5.345 wallet, 4.128 token; 3.417 wallet punya ≥1 pasangan beli+jual pada token yang sama | **TIDAK memuat jumlah token** — hanya `usd` + `amountNative`. FIFO unit **tidak bisa** dijalankan. Solana memakai mode **`perkiraan`** (§2.2) dan setiap barisnya ditandai `perkiraan=1` di tabel, di kartu, dan di `/walletprofit`. |
| `arc_tape` / `bsc_tape` | **63 / 61 baris** (kolektor menyala malam ini) | Praktis kosong. Papan Arc/BSC baru punya arti sesudah beberapa hari. Tidak ada tindakan yang boleh diambil dari papan dengan < 200 baris sumber — modul menolak menerbitkan papan chain itu dan menulis alasannya. |
| `arc_swap` | ada, tetapi **tanpa kolom wallet** | Dipakai hanya untuk menentukan **blok lahir pool** (saringan sniper), tidak untuk PnL. |
| `fomo_wallet` | 981 baris, 173 handle | Pemetaan wallet→handle bersifat **hiasan** (ditampilkan di kartu). Tidak pernah menjadi syarat lolos: pemilik minta "tidak harus mereka". |

### 1.1 Harga Robinhood — dari tape itu sendiri, bukan kurs yang ditebak

Percobaan pertama (17 Sep, sebelum papan diterbitkan) memakai hanya baris yang punya kolom `usd`, plus kurs
untuk aset quote yang dikenal. Hasilnya: **44.270 dari 44.421 trade logis dibuang** — 99,7 %. Papan dari sisa
0,3 % itu tidak akan mewakili apa pun.

Aturan yang dipakai, dikunci sekarang: untuk tiap token dibentuk deret **"USD per unit token"** dari baris
`rh_swap` yang MEMANG punya `usd` (quote stabil). Baris tanpa `usd` dan tanpa kurs quote dihargai pada titik
**terdekat waktunya** di deret token itu sendiri. Token yang **tidak pernah** punya satu pun baris ber-`usd`
tetap **dibuang seluruhnya** — tidak pernah ditebak dari kurs yang tidak diukur.

Konsekuensi yang wajib ikut dilaporkan: harga sebuah trade bisa berasal dari swap orang lain beberapa detik
sebelum/sesudahnya, jadi PnL Robinhood adalah **perkiraan pada token yang bergerak cepat**, dan pada token
yang jarang diperdagangkan titik terdekat bisa jauh. Ini galat atribusi harga yang sama jenisnya dengan yang
sudah dicatat untuk Solana di `hasil-pw.md` §0 — dicatat, bukan disembunyikan.

Tiga batas tambahan yang tidak boleh hilang dari laporan mana pun:

1. **PnL terealisasi hanya atas beli yang teramati.** Jual tanpa beli teramati (posisi dibuka sebelum tape
   mulai) **tidak** dihitung untung. Posisi terbuka (unrealized) **tidak** dihitung sama sekali.
2. **Transfer/airdrop bukan laba trading.** Tape hanya memuat swap, jadi masuknya token lewat transfer
   tidak terlihat sebagai beli — wallet yang menjual token yang tidak pernah ia beli akan terlihat seperti
   "jual tanpa beli" dan token itu **dibuang dari perhitungan**, bukan dihitung untung 100 %.
3. **Tape bukan seluruh chain** kecuali `rh_swap`. `wb_tape`/`arc_tape`/`bsc_tape` adalah tape KOL/trader
   terpilih, jadi seluruh angka Solana/Arc/BSC **bersyarat pada wallet yang kebetulan ada di tape**.

---

## 2. Papan harian — definisi dikunci sekarang

Satu papan **per chain**, dihitung dari jendela **7 hari** yang berakhir pada saat job berjalan
(**06:00 WIB**, dan bila dipanggil manual lewat `/walletprofit`, papan yang ditampilkan tetap papan
tersimpan terakhir — perintah itu **tidak** menghitung ulang dengan data yang lebih baru).

### 2.1 Satu trade

| chain | sumber | sisi | jumlah token | nilai |
|---|---|---|---|---|
| robinhood | `rh_swap` | `arah` 1 = beli, 0 = jual | `jumlah_token` (satuan mentah) | `jumlah_quote` mentah, per aset `quote` |
| arc | `arc_tape` | `side` | `amount` | `usd` |
| bsc | `bsc_tape` | `side` | `amount` | `usd` |
| solana | `wb_tape` | `side` | **tidak ada** | `usd` |

Dedup: `rh_swap` per `(blok, log_index)` (sudah PK); tape per `id_sumber` (sudah UNIQUE). Beberapa log
dalam satu `tx` yang menyentuh token yang sama **digabung menjadi satu trade logis** per `(tx, token, sisi)`
— satu rute multi-hop tidak boleh dihitung sebagai beberapa pembelian (Astra §A, hari 1).

### 2.2 PnL terealisasi — FIFO per token

Mode **`unit`** (robinhood, arc, bsc — jumlah token ada):

- antrean FIFO per `(wallet, token)`; tiap beli mendorong `{qty, hargaPerUnit}`;
- tiap jual mengambil dari kepala antrean sebanyak `min(qtyJual, qtySisa)`;
- `pnl += qtyDiambil × (hargaJual − hargaBeli)`; `modal += qtyDiambil × hargaBeli`;
- jual yang melebihi antrean (posisi dari sebelum tape / transfer masuk) **dibuang**, dan token itu
  ditandai `jualTanpaBeli` serta **tidak** ikut menghitung menang/kalah;
- token dihitung "tutup" bila ada ≥1 jual yang benar-benar termatch dengan beli.

Mode **`perkiraan`** (solana — jumlah token tidak ada): untuk `(wallet, token)` yang punya ≥1 beli lalu ≥1
jual **sesudahnya**, PnL = Σ USD jual − Σ USD beli **yang mendahului jual terakhir**, dan token hanya
dihitung bila `jumlah jual ≥ jumlah beli` (proksi "sudah rata"). Modal = Σ USD beli tersebut. Setiap wallet
Solana di papan membawa bendera `perkiraan=1`. Mode ini **tidak** boleh dibandingkan lurus dengan mode
`unit`; peringkat disusun **per chain**, tidak pernah lintas chain.

**Guard perkiraan (dikunci).** Bila jumlah jual **melebihi** jumlah beli DAN Σjual/Σbeli **> 10×**, token itu
**dibuang sebagai tidak terverifikasi**. Alasannya bukan ketidaksukaan pada outlier: tanpa jumlah token,
"10× dari kantong yang kita lihat dibeli" dan "menjual kantong yang tidak pernah kita lihat dibeli" (posisi
lebih tua dari tape, transfer, airdrop) **menghasilkan angka yang persis sama**. Ini membuang sebagian
kemenangan asli — dan itu harga yang dipilih sadar, karena salah ke arah sebaliknya berarti memasukkan
airdrop ke papan "trader profit".

### 2.2.1 Aset quote dibuang dari semesta token

Percobaan pertama menempatkan sebuah wallet di peringkat 1 sebagian karena **USDC** (`EPjFWdd5Aufq…`)
dihitung sebagai token yang ia perdagangkan: menukar USDC↔SOL terlihat persis seperti trade untung. Stablecoin
dan wrapped native (USDC/USDT/wSOL/USDG/WETH/WBNB) karena itu **dibuang dari semesta token** di semua chain,
sama seperti alamat router dibuang dari semesta wallet.

### 2.3 Syarat lolos (semua wajib)

| syarat | angka | alasan |
|---|---|---|
| trade tutup | **≥ 5** | di bawah itu satu keberuntungan mendominasi |
| token untung | **≥ 3** | membunuh "pemenang satu trade" (`hasil-pw`) |
| hari aktif | **≥ 3** | satu hari beruntung bukan keterampilan |
| menang | **≥ 50 %** token tutup | — |
| **tanpa-terbaik** | **> 0** | buang token paling untung; sisanya harus tetap positif |
| bukan bot | ≤ **25 tx / jendela 5 menit**, dan tidak pernah beli lalu jual token yang sama **< 10 detik** | `hasil-pw`: saringan bot membuang wallet ber-PnL besar — itu disengaja, kita tidak bisa mengikuti bot |
| bukan infrastruktur | wallet bukan router/PoolManager/`pengirim` yang muncul pada > 2 % seluruh swap chain; bukan alamat pool | router terlihat seperti trader tersukses di dunia |
| ukuran median | **$50 – $5.000** | < $50 = debu/airdrop (`riset-beli-kecil`: beli kecil penanda **negatif**); > $5.000 = kapasitas di luar jangkauan rekening $40 |
| **bukan sniper** | **tidak pernah** membeli pada **blok lahir pool** | orang dalam / sniper peluncuran tidak bisa ditiru dan bukan edge yang tersedia bagi kita (memori `afeng-wallet-bsc`) |

Wallet yang gagal **dicatat beserta alasannya** (kolom `alasan_tolak`), tidak dibuang diam-diam — penyebut
tidak boleh hilang.

### 2.4 Peringkat

```
skor = (pnlTanpaTerbaik / modalUsd) × √(min(nTokenUntung, 10))
```

Bagian kiri = **tanpa-terbaik per dolar** (bukan PnL absolut, supaya wallet besar tidak menang otomatis).
Bagian kanan = **faktor konsistensi**, dibatasi di 10 token supaya bukan sekadar hitungan aktivitas.
Angka ini dikunci sekarang; kalau nanti diubah, papan lama tidak sebanding dan hitungan token dimulai ulang.

### 2.5 Yang disimpan

Tabel `wallet_profit`, satu baris per `(chain, wallet, tanggal)` — **riwayat harian**, bukan tumpuk-timpa,
supaya stabilitas rank D→D+1 (**Spearman**) bisa dihitung belakangan tanpa menjalankan ulang apa pun.
Alamat disimpan **penuh**; handle dari `fomo_wallet` bila ada.

---

## 3. Shadow ikut — varian paper `WP`

**Kohort beku.** Hari D mengikuti **20 wallet teratas papan D−1**. Kohort tidak berubah selama 24 jam,
apa pun yang terjadi di pasar. Kohort disimpan sebagai daftar alamat + tanggal papan asalnya.

**Pemicu.** Wallet kohort membeli token dengan **umur ≤ 48 jam** dan **likuiditas ≥ $10k**
(Solana ≥ $15k).

**Entry.** Snapshot/harga pool **berikutnya sesudah** pemicu, **TTL 120 detik**. Lewat TTL = **no-fill**,
dan no-fill **tetap tercatat di ledger** (`wp_sinyal`, status `tanpa_isi`) supaya penyebut = seluruh
kesempatan, bukan hanya yang terisi (cacat nomor 1 riset S).

**Ukuran.** $8 per posisi. Paper.

**Exit X1 — DIBEKUKAN, satu pun angka tidak boleh diubah:**

- TP **+40 %** jual **50 %**, sisanya trailing **25 %** dengan **lantai impas** sesudah TP1;
- SL **−25 %**;
- **time-stop KERAS 60 menit** (tanpa perpanjangan "kalau sedang naik").

**Lengan kedua `WPJ` — "ikut jual saat dia jual ≥ 50 %".** Posisi paper kembar pada entry yang **sama
persis**, exit sama, **plus** keluar penuh begitu wallet pemicu terlihat menjual ≥ 50 % dari jumlah yang
ia beli. Dua lengan pada entry identik = perbandingan exit yang sah (kritik Astra §1: jangan bandingkan
hanya trade yang berhasil menyentuh TP).

### 3.1 Dua kontrol (wajib, jalan berdampingan)

1. **Wallet acak sepadan (`WPK`)** — 20 wallet diambil acak dari populasi yang **lolos saringan bot/infra/
   sniper tetapi tidak masuk 20 besar**, dipadankan pada (jumlah trade tutup, ukuran median, umur token yang
   biasa ia beli). Seed acak diturunkan dari tanggal papan → **dapat diulang**. Posisi paper, **tanpa kartu**.
2. **"Token yang sama tanpa label wallet" — 200 seed offline.** Untuk setiap entry WP, jalankan ulang exit
   X1 yang sama pada token yang sama di **momen acak** dalam jendela yang sama (200 seed berpasangan).
   Dijalankan di `src2/alat/uji-wallet-profit.ts`/laporan, bukan sebagai posisi.

### 3.2 Kartu

`💰 WALLET PROFIT beli` ke `notifySinyal`: **CA penuh**, **wallet penuh**, rekam 7 hari wallet itu
(n trade tutup, menang %, tanpa-terbaik, 2–3 contoh token), dan label tetap:

> ⚠️ eksperimen, belum terbukti — `hasil-u.md` memvonis ranking wallet retrospektif RUGI.

Maksimum **8 kartu/jam**. Lengan kontrol `WPK` **tidak** mengirim kartu (kalau dikirim, kontrolnya bocor
menjadi sinyal).

### 3.3 Yang TIDAK dilakukan

- `WP`/`WPJ`/`WPK` **tidak** dimasukkan ke `pt.varianGerbang` → tidak bisa naik live otomatis.
- Tidak ada trade nyata. Tidak ada uang bergerak. Tidak ada saran beli kepada pemilik.
- `klanElit.aktif` tetap **false**; kartu 👑 ELIT GLOBAL tetap ada tetapi tidak diprioritaskan.

---

## 4. Stop-budget — tanggal dan angka dikunci

**Tanggal evaluasi: 24 September 2026.** Dinilai dari ledger `wp_sinyal` + posisi `WP`:

| keadaan | vonis |
|---|---|
| **≥ 30 token unik terisi** DAN net pusat > 0 DAN net stres > 0 DAN mengalahkan **kedua** kontrol | **lanjut** (dan baru sesudah itu boleh dibicarakan lengan berikutnya) |
| net pusat ≤ 0 **atau** net stres ≤ 0 **atau** kalah dari salah satu kontrol | **tutup** — varian dimatikan, ditulis di `hasil-wp.md`, tidak diperpanjang |
| < 30 token unik terisi | **belum terukur** — tidak boleh diklaim untung, tidak boleh otomatis diperpanjang; anggaran diputuskan ulang bersama pemilik |

Syarat tambahan yang berdiri sendiri: bila **Spearman rank D→D+1 median < 0,2** sepanjang jendela, papan
dinyatakan **noise** dan varian ditutup walaupun net kebetulan positif — persis pelajaran `hasil-q.md`.
n = 30 adalah batas **operasional minimum**, bukan jaminan signifikansi; ketidakpastian dilaporkan dengan
pengelompokan token/hari dan konsentrasi (berapa persen net dari satu token).

---

## 5. Cara mengulang

```
npx tsx src2/alat/uji-wallet-profit.ts          # uji sintetis, tanpa DB & tanpa jaringan
/walletprofit                                    # papan tersimpan terakhir + kohort hari ini + ledger
```

Job: `wallet-profit-papan` (06:00 WIB, sekali sehari) dan `wallet-profit` (tick shadow).
Saklar: `walletProfit.aktif` (papan + kartu) dan `walletProfit.shadow` (posisi paper).
