# RANCANGAN TESIS → SUPPORT → ABSORPSI (varian **TS**) — pra-registrasi

**Ditulis 17 September 2026, SEBELUM satu pun kandidat TS dicatat.** Commit berkas ini mendahului commit kode.
Apa pun ambang yang diubah sesudah kandidat pertama membuat hitungan **30 token unik mulai dari nol lagi**.
Versi aturan yang dibekukan: **`TS-2`** (tiap baris `ts_watch` / `ts_transisi` / `ts_entry` menyimpannya).

Sumber perintah:

* Pemilik (lewat Astra, `astra/usulan/20260917-2128-tujuan-profit-tesis-support.md`): *"dapatkan narasi dan
  conviction terhadap proyek; jika proyek bagus, tunggu harga jatuh ke support untuk diambil"*; tujuan akhir
  **PROFIT BERSIH rekening $40**, bukan jumlah fitur atau jumlah token yang kebetulan naik.
* Astra `astra/usulan/20260917-pdf-fidelity-profit.md` §4–5 (bentuk implementasi yang setia pada dua PDF asli
  Runner Detection & Second Wave, dan cara membuktikan kontribusinya ke profit).
* Astra `astra/jawaban/20260917-2230-arus-bin-argus.md` §1/§3/§4 (tiga lengan beku, definisi bin, label
  diagnostik runner, pemisahan waktu, PnL executable).
* Astra `astra/usulan/20260917-2241-review-argus-absorpsi.md` (enam cacat pembacaan bin yang wajib dihindari).

---

## 0. Yang diuji, dan yang TIDAK

**H1.** Menunggu harga turun ke **zona support yang ditetapkan SEBELUM tersentuh**, pada token yang punya
**tesis terdokumentasi**, dan menyaringnya dengan **perubahan flow yang terukur**, menghasilkan net > 0 pada
rekening $40 dan lebih baik daripada (a) entry saat tesis ditemukan dan (b) support yang sama tanpa tesis.

**Hipotesis nol yang ingin dibunuh.** Tidak ada lengan yang net-nya > 0 sekaligus mengungguli kontrol. Prior
saya condong ke nol ini: `docs/riset/hasil-mp.md` (narasi → holder → support) TIDAK lolos backtest
(n 59, −$299,6, kalah dari masuk acak). TS berbeda dari MP pada tiga hal yang belum pernah diuji prospektif:
rencana lengkap disimpan sebelum harga sampai, tesis diperiksa ULANG saat harga sampai, dan flow diukur dari
**bin swap tertutup**, bukan `vol24h` yang berjalan.

**Yang TIDAK diuji:** apakah model bahasa bisa menilai proyek. Ledger tesis menilai **mutu bukti**, bukan
peluang untung. Label runner (≥2× dalam 6 jam) adalah **diagnostik**, bukan profit terealisasi dan bukan target exit.

---

## 1. Mesin keadaan (dibekukan)

```
THESIS_WATCH → SUPPORT_WATCH → ABSORPTION_CANDIDATE → BASE_DIP_ENTRY | RECLAIM_ENTRY
  → ABSORPTION / REACCUMULATION / EXPANSION / DISTRIBUTION → STRUCTURAL_EXIT
UNKNOWN_DATA dapat muncul di TIAP tahap dan TIDAK PERNAH dibaca sebagai ABSORPTION.
```

Setiap transisi menulis satu baris `ts_transisi`: **waktu keputusan**, **input yang tersedia saat itu**
(JSON), **alasan**, **sumber data**, **ledger cakupan**, dan **versi aturan**. Baris tidak pernah diubah.

### 1.1 Gerbang kandidat (`tesis_ledger`, baris `backfill = 0` saja)

| syarat | nilai |
|---|---|
| kepercayaan bukti | ≥ **sedang** |
| sumber independen | ≥ **2** (`kelompokSumber`: dua feed yang menyalin satu sumber = satu) |
| umur token | ≤ **7 hari** |
| likuiditas | ≥ **$15.000** (proxy TVL, **bukan** executable depth — dilabeli begitu di kartu) |
| backfill | **ditolak** — isi-mundur tidak pernah menjadi sinyal |

### 1.2 Zona support — DISIMPAN SEBELUM ENTRY, append-only

Zona dari `src2/keputusan/support.ts`. Modul itu **sudah** menegakkan fidelity yang diminta Astra (dikerjakan
paralel 17 Sep 2026 atas review yang sama), dan TS **memakainya, tidak membangun ulang**:

| jaminan `support.ts` | artinya di TS |
|---|---|
| `KELUARGA` per komponen (`struktur` / `volume` / `turunanHarga` / `aliranDana`) | dua indikator turunan harga yang sama **bukan** dua bukti |
| `Bukti.proksi` (mis. "VWAP" tanpa volume = rata-rata harga) | proksi **tidak pernah** dihitung sebagai bukti independen |
| `valid` = ≥ 2 komponen independen dari ≥ 2 keluarga | ambang minimum TS: **`minKeluarga = 2`** |
| `ujiSelesai` + `respons[]` (`pantul`/`jebol`/`berjalan`) | hanya uji yang **TUNTAS sebelum keputusan** yang dihitung |
| `Bukti.tsKonfirmasi` | pivot fraktal baru dipakai **sesudah bar kanannya tiba** (bukan ditarik mundur) |
| `zonaBawah[]` urut **jarak** | zona yang ditunggu = **TERDEKAT**, skor hanya ambang minimum (skor tertinggi ≠ zona terdekat) |
| `invalidasi` = `lo × (1 − invalidasiPct)` | TS meneruskan **2,5 %** pra-registrasinya sendiri → satu sumber angka, tidak ada dua versi |
| `kualitasData` | dilaporkan di kartu: jumlah bar, ada/tidaknya volume & tape, komponen yang tak tersedia |

Zona **utama** = zona sah terdekat di/di bawah harga dengan skor ≥ 40; zona **berikutnya** di bawahnya ikut
disimpan dan ditampilkan (pemilik minta dua zona). TP1 = zona **resistance/supply terdekat** di atas harga
(`deteksiResistance` = support.ts pada harga cermin), TP2 = **prior high** jendela — keduanya hanya dari bar
≤ waktu keputusan.

**Setiap perubahan zona = BARIS BARU `ts_watch`. Baris lama tidak pernah ditimpa.**

### 1.3 Invalidasi (disimpan bersama zona)

1. **Support pecah:** harga < `zona.lo × (1 − 2,5 %)` pada **2 bacaan**.
2. **Tesis rusak:** baris `tesis_ledger` terbaru turun di bawah `sedang` (bukti lawan baru / kepercayaan turun).

Invalidasi **membatalkan rencana**. **TIDAK ADA AVERAGING di varian ini, titik.** Stop tidak pernah dilebarkan
sesudah breakdown.

### 1.4 Horizon per jenis narasi — ditetapkan SEBELUM hasil

| jenis (`tesis_ledger.jenis`) | rentang diminta | **nilai beku** |
|---|---|---|
| `launchpad-backed` · `komunitas-internal` · `pendapatan-fee/buyback` | 24–72 j | **48 jam** |
| `meta-tema` | 6–24 j | **12 jam** |
| `KOL-hype` · `tanpa-tesis` | 1–6 j | **3 jam** |

Dihitung sejak **kandidat masuk mesin**, bukan sejak entry: menunggu memakan horizon. Horizon habis → posisi
ditutup apa adanya.

---

## 2. Tiga lengan entry BEKU + dua kontrol (dievaluasi TERPISAH)

| lengan | pemicu | catatan |
|---|---|---|
| **A** support + tesis dasar | harga masuk `[lo, hi]` + **2 bacaan tanpa low baru** | tidak bergantung flow |
| **B** BASE_DIP + flow | `ABSORPTION_CANDIDATE` **dan** ada pembelian swap teratribusi → masuk pada **quote BERIKUTNYA** sesudah keputusan (bukan harga low candle) | entry dini |
| **C** RECLAIM + flow | **tutup bin 15 mnt di atas atap zona** + **retest teramati yang bertahan** + **buyUSD bin reclaim > median 8 bin sebelumnya** | entry konfirmasi; **tidak** diasumsikan lebih untung |
| **U** tesis UNKNOWN | aturan lengan A pada token **sebanding tanpa tesis** | **dipisah**, tidak pernah dicampur ke A/B/C |
| **TS0** | entry saat tesis **ditemukan** | pembanding berpasangan |

**ABSORPTION_CANDIDATE** (definisi beku) = tesis masih berlaku **dan** zona sudah disimpan sebelum diuji
**dan** invalidasi belum tembus **dan** salah satu dari:

* **SELL_DECAY = YA** — dua bin 15 menit TERAKHIR masing-masing `sellUSD ≤ 50 %` dari **median 8 bin
  sebelumnya**, dengan **≥ 30 swap** sepanjang baseline; atau
* **respons turun MENGECIL** — `|% harga per $1k jual|` pada bin terbaru lebih kecil daripada baseline, pada
  tekanan yang cukup besar untuk punya penyebut (depth sebanding).

**Net panjang boleh NEGATIF pada fase absorpsi.** Bila sell pressure ≈ nol, hanya SELL_DECAY yang berlaku —
pembagian nol dilarang menghasilkan skor besar. Data tidak lengkap → **UNKNOWN**, tidak pernah "YA".

Satu entry per lengan per kandidat. Ukuran **$8** (lengan utama) dengan **kembar $38** pada harga fill yang sama.
TTL masuk **120 detik** sejak pemicu; lewat → `no_fill` (dicatat, bukan dibuang). Lengan U dan TS0 **virtual**
(tidak membuka posisi paper) — fidelitas harganya lebih optimistis daripada A/B/C, jadi keunggulan A/B/C
**tidak** bisa datang dari fidelitas. Ini batas yang dinyatakan di muka, bukan ditemukan belakangan.

---

## 3. Kontrak data flow (`src2/keputusan/arusBin.ts`)

Modul ini **antarmuka bersama**: TS memakai sumber `rh_swap` / `arc_swap` / `wb_tape` yang sudah ada di DB;
pengawal manual ARGUS memiliki implementasi Swap v3 Arc lewat RPC dan memasangnya ke kontrak yang sama.

| larangan | penerapan |
|---|---|
| **swap ≠ transfer** | flow hanya dari event Swap dengan kaki quote nyata. Deposit/withdraw LP, collect fee, flash+repay, donasi, router — semuanya Transfer tanpa swap dan **tidak pernah** menjadi beli/jual. |
| **missing ≠ nol** | bin tanpa data = `null` (UNKNOWN). Nol hanya bila kolektor **terbukti** meliput rentang itu. Gap satu arah saja → UNKNOWN. |
| **wallet unknown ≠ non-bot** | alamat tak teratribusi masuk `nTanpaWallet`, bukan "peserta baru". |
| **hitungan ≠ nominal** | nominal = kaki quote **saat swap**. Jumlah token × harga **sekarang** dilarang. |
| **rolling ≠ interval** | bin **UTC tertutup** sejajar kalender: **15 mnt = keputusan**, **5 mnt = rincian**, **1 jam = konteks**. `vol24h_usd` tidak pernah menjadi sumber flow. |
| **unik ≠ jumlah** | wallet unik lintas bin digabung dengan **UNION**. Satu pembeli di 3 bin tetap satu pembeli. |

**Ledger gap/coverage WAJIB lulus** sebelum label apa pun (`ledgerCakupan`: tidak ada bin UNKNOWN, cakupan
nominal ≥ 60 %). "Jual besar" ditentukan dari **distribusi baseline** (P90 total jual per wallet per bin),
bukan ambang post-hoc satu token. Bucket berjalan dilaporkan **terpisah** dari bin tertutup.

**Batas per chain yang dinyatakan di muka, tidak pernah diisi dari chain lain:**

| chain | sumber | batas keras |
|---|---|---|
| robinhood | `rh_swap` | wallet = ujung kaki Transfer (**penerima output, bukan otomatis pemilik ekonomi**); `usd` hanya terisi bila quote stabil |
| arc | `arc_swap` via `arc_pool.token` | **tidak ada kolom wallet** → pembeli/penjual unik & cohort **UNKNOWN** (`pengirim` = router) |
| solana | `wb_tape` | tape **pihak ketiga**, cakupan **parsial menurut konstruksi**, tanpa unit/harga per trade |
| bsc / base | — | **tidak ada umpan arus** → lengan B & C tidak pernah memicu di sana; hanya A/U |

---

## 4. Dua kebijakan exit, ditetapkan sebelum data, diuji pada ENTRY YANG SAMA

| kebijakan | aturan |
|---|---|
| **dasar** | TP **+30 %** jual **50 %**; sisa **trailing 25 % dari puncak**; invalidasi; horizon habis. |
| **struktural** | **TP1 = resistance/supply terdekat yang sudah ada SEBELUM entry** (jual 50 %), **TP2 = prior high** (jual 50 % sisa); sisa mengikuti **higher-low terkonfirmasi** dengan **ratchet stop** (tidak pernah turun/melebar); keluar saat struktur gagal, **DISTRIBUTION teramati**, invalidasi, atau horizon. |

Posisi paper **nyata** menjalankan kebijakan `dasar`; `struktural` **direplay pada entry yang sama**. Tiap
(lengan × kebijakan) adalah **rekening $40 TERPISAH** (`replayDuaCabang`, cabang pusat & stres) — **jangan
pernah dijumlahkan**. Biaya: fee + slippage per chain + biaya tetap per tx, **ditagih juga pada tiap partial
sell**; tanpa top-up; posisi terbuka = `unresolved` (cabang stres menilainya −100 %). Tiap lengan dilaporkan
juga **tanpa trade terbaiknya** (sensitivitas outlier).

---

## 5. Label diagnostik runner (bukan profit)

Episode = satu token per **ember 6 jam UTC**. Label **runner** bila harga **terverifikasi dari snapshot kita
sendiri** mencapai **≥ 2× harga acuan keputusan** dalam jendela 6 jam. Jendela belum lengkap = **pending
(censored)**, **bukan negatif**. Token mati / gagal keluar **tidak dihapus**.

* **Presisi** = bagian episode bersinyal yang berlabel runner.
* **Recall** = bagian episode runner yang punya sinyal sebelum crossing, dipecah **lead 0–1 j / 1–3 j / 3–6 j**.
* Satu runner tidak dihitung berkali-kali karena banyak bin. Universe recall = kandidat TS **dan** kontrol U
  yang dibekukan — **bukan seluruh chain**; itu dinyatakan sebagai batas pembacaan, bukan disamarkan.

---

## 6. Pemisahan waktu

`bukti_publikasi` (terbit menurut sumber) · `bukti_diterima` (saat baris masuk DB kita) · `keputusan_pada`
(saat kita memutuskan) disimpan **terpisah**. Clock blok/tape **tidak pernah** dicampur dengan `received_at`.
Data awal hanya untuk definisi/baseline; sesudah itu **freeze** dan koleksi ke depan. Jam-jam pertama kolektor
RH **bukan** riwayat tujuh hari.

### 6b. Bukti wallet **bukan** masukan keputusan (18 Sep 2026)

Ditulis eksplisit atas permintaan Astra (`astra/jawaban/STATUS-20260918-2.md`): **entry TS tidak memakai bukti
wallet.** Tidak satu pun cabang di `cobaMasuk()`/`evaluasiKandidat()` (`src2/belajar/ts.ts`) membaca reputasi,
retensi, atau identitas wallet — lengan A/B/C/U memutuskan dari tesis (`tesis_status`), zona support yang sudah
**tersimpan sebelum diuji**, konfirmasi sentuh, arus bin/`SELL_DECAY`, TTL masuk, slot paper dan gerbang
rekening $40.

Karena itu `snapshotBuktiSaatKeputusan()` dipanggil di `catatEntry()` sebagai **studi observasi terpisah**,
bukan sebagai masukan: ia memotret `buktiWalletAsOf()` pada **saat keputusan** sehingga barisnya benar-benar
prospektif (`reconstruction = 0`, `recorded_at ≈ event_at`). Sebelumnya satu-satunya sumber baris itu adalah
job susulan `simpanBuktiWallet()` yang berjalan sampai tiga hari kemudian dan jujur berlabel
`reconstruction = 1` — baris seperti itu **tidak** membuktikan buktinya tersedia sebelum keputusan, jadi
`studiKohortTs()` tidak boleh bersandar padanya.

Konsekuensi yang harus dipatuhi: kalau kelak wallet **benar-benar** ikut menentukan entry, itu **versi aturan
baru**, panggilannya pindah ke **sebelum** cabang keputusan, dan kohort lama tidak disambung ke kohort baru.

---

## 7. Anggaran berhenti — **25 September 2026**

* **≥ 30 token unik terisi** **DAN** **≥ 20 episode selesai** (runner + bukan; pending tidak dihitung)
  **DAN** net lengan bertesis terbaik > 0 **DAN** > lengan **U** **DAN** > **TS0** → **lanjut**.
* Syarat net tidak terpenuhi → **tutup varian ini**.
* Token/episode kurang → **belum cukup**; review anggaran, **JANGAN turunkan ambang**.

Entry berulang pada token yang sama tidak menambah unit independen (penghitung memakai alamat unik). Data lama
tidak boleh digabung untuk memenuhi target.

*(Perubahan dari draf pertama hari ini: target dinaikkan 20 → 30 token unik dan ditambah syarat 20 episode,
mengikuti `jawaban/20260917-2230` §3. Perubahan ini dilakukan **sebelum** satu pun kandidat TS tercatat.)*

---

## 8. Batas yang sudah diketahui (ditulis di muka)

1. **Ledger tesis baru berumur satu hari** (tabel dibuat 17 Sep). Jumlah kandidat bisa sangat kecil; 30 token
   unik mungkin tidak tercapai dalam 8 hari — itu hasil sah ("belum cukup"), bukan alasan melonggarkan.
2. **Solana tidak punya umpan swap milik kita** — `wb_tape` parsial, jadi lengan B & C praktis tidak teruji di
   sana. **Arc tidak punya wallet** → cohort UNKNOWN. Hasil dilaporkan **per chain & per cakupan**.
3. **U & TS0 disimulasi dari snapshot**, bukan posisi paper nyata (lihat §2).
4. `deteksiSupport` butuh ≥ 16 titik snapshot 4 jam; token yang jarang disnapshot berakhir `THESIS_WATCH` →
   `TAK_TERSENTUH`. Dilaporkan, tidak disembunyikan.
5. Snapshot harga kita **60 detik**; mikrostruktur 5 menit tidak bisa diuji setara di semua chain. TP1/TP2 dan
   respons harga memakai resolusi itu apa adanya.
6. `putusanKeluarTs` memakai snapshot harga, bukan quote executable pada tiap tik. Yang **executable** adalah
   harga masuk (lewat `bukaPosisiUji`: penyegaran harga, penjaga lonjakan, pajak, TTL) dan biaya model.
