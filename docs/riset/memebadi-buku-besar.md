# Buku besar call MEMEBADI — apa yang diambil, kapan masuk, apa hasilnya (18 Sep 2026)

Perintah pemilik: *"yang disuruh ambil yang mana? entry disuruh kapan dan exit di mana? hasilnya di ringkasan
harian kamu lihat tidak?"*

**Satuan sinyal = satu CA yang ditempel PEMILIK GRUP di topik `CA grade A`.** Kartu bot (TokenScan & kartu
kedua) yang membalas CA dipakai untuk mengisi ticker & MC saat call, bukan sebagai call tersendiri.
Hasil diambil dari topik `RINGKASAN HARIAN` (26 pesan, 49 baris hasil).
Data mentah: `docs/riset/memebadi-buku-besar.json` (dipakai juga oleh agen varian BP).

> **Arti kelipatan di ringkasan mereka — baca ini dulu.** "🟢 Xp 24X" adalah **KLAIM mereka**, acuannya
> *"First Call by mrbadidoyo @ $X"* (MC saat CA ditempel) sampai puncak, **tanpa** biaya, slippage, bukti
> fill, atau ukuran posisi. Pemilik grup sendiri menulis **"Gas" = dia sudah beli lebih dulu**
> [General/2691, 17 Sep], jadi harga acuan itu bukan harga yang tersedia bagi pengikut. Tidak satu pun angka
> di halaman ini sudah kita verifikasi terhadap harga pool kita — **belum diverifikasi**.

---

## 1. Rekap

| | n |
|---|---|
| call grade A (CA unik ditempel pemilik) | **35** |
| 🟢 di ringkasan harian | **14** |
| 🔴 | **8** |
| 🟡 | **0** (dua baris 🟡 di ringkasan tidak punya call grade A) |
| tidak pernah muncul di ringkasan harian | **13** |
| baris hasil di ringkasan harian | 49 |
| baris ringkasan **tanpa** call grade A yang cocok | **29** |

**Per hari** (call → 🟢/🔴/tanpa hasil): 3 Sep 1→0/1/0 · 4 Sep 6→3/0/3 · 5 Sep 2→0/1/1 · 6 Sep 8→3/2/3 ·
7 Sep 2→0/1/1 · 8 Sep 3→1/0/2 · 9 Sep 2→1/0/1 · 10 Sep 1→0/1/0 · 11 Sep 1→1/0/0 · **12–16 Sep 0 call** ·
17 Sep 7→4/1/2 · 18 Sep 2→1/1/0.

**Lubang 12–16 Sep adalah temuan, bukan kesalahan baca.** Topik `CA grade A` praktis mati 12–16 Sep
(1 pesan pada 12 Sep, 0 pada 13–16), sementara ringkasan harian tetap melaporkan hasil
(MPAIR 8×, GIGALON 3×, BONERO 🔴, INDEX 2×, SATS 4×, PS500 5,4×, BRAIN 2×, NUT 🔴, RYLO 4×, POT 7,7×).
Pada periode itu call mereka pindah ke **TOKEN HOT DI X / BADI ALPHA**. Siapa pun yang mengukur "call grade A"
saja akan kehilangan lima hari penuh.

Sebab lain 29 baris ringkasan tanpa call: hasil ditulis dengan nama yang tidak sama persis dengan ticker kartu
(mis. `Usselescat` vs `USELESSCAT`), dan tiga baris terakhir (DOG, MDOG, LCAT) ada di pesan ringkasan yang
tanggalnya tidak tertulis (`null`).

---

## 2. Buku besar (urut waktu)

Kolom: waktu WIB · ticker · MC saat call (dari kartu bot) · instruksi pemilik dalam ≤ 8 jam sesudahnya ·
hasil di ringkasan · msg_id · jumlah gambar dalam ±45 menit.

| waktu | ticker | MC call | instruksi pemilik (kutipan pendek) | hasil | msg | gbr |
|---|---|---|---|---|---|---|
| 03-09 22:22 | HIERO | $44k | "MC 40k … sy masih aped" | 🔴 | 73 | 0 |
| 04-09 02:03 | BIKETYSON | $448k | "Amati komunitas dan cari dip" | 🟢 6,7× | 102 | 0 |
| 04-09 02:35 | CYBERCABS | $76k | "Gas" | 🟢 2,7× | 107 | 0 |
| 04-09 03:18 | USELESSCAT | $69k | — | (tak ada) | 115 | 0 |
| 04-09 18:04 | BRUCEBEE | $13k | "Kalau cari dip mungkin cari entri di MC550" | (tak ada) | 213 | 2 |
| 04-09 21:12 | MEMES | $520k | "nunggu dip, kalau kolnya udah keluar" | 🟢 3,6× | 242 | 0 |
| 04-09 23:58 | USELESSTROLL | $84k | — | (tak ada) | 263 | 0 |
| 05-09 02:14 | (SELFIE) | — | — | (tak ada) | 277 | 0 |
| 05-09 22:21 | GPT6A | $86k | "Pantau dulu, cari dip" · "kalau ambil dip 50-80% dari ATH" | 🔴 | 325 | 0 |
| 06-09 00:34 | PVP | $72k | "Cari dip" | 🟢 3× | 341 | 0 |
| 06-09 01:21 | TONY | $122k | "Cari dip" · "Terjemput entry di MC 28k" | 🟢 7× | 350 | 0 |
| 06-09 08:15 | PAIRZ | $404k | "Gas" · "Gas lah tipis2, siapa tau meledak" | (tak ada) | 383 | 0 |
| 06-09 10:04 | FATPARROT | $4k | "Gas lah tipis2" | 🟢 3× | 395 | 0 |
| 06-09 22:07 | GEKKO | $54k | "Gassss" | 🔴 | 444 | 0 |
| 06-09 22:17 | SOLANATEAM | $57k | "Gassss" · "yg td telat entri Fatparrot jangan lupa amankan modal" | 🔴 | 450 | 0 |
| 07-09 10:07 | CATGPT | $386k | "Kalau sy pribadi nunggu dip" | (tak ada) | 498 | 1 |
| 07-09 18:03 | SUGAR | $47k | "Sy masuk di 6k. Tipis2" | 🔴 | 655 | 0 |
| 08-09 00:09 | BIDET | $278k | "Pantau. Cari dip" | (tak ada) | 731 | 0 |
| 08-09 01:43 | PUMPCAT | $109k | "Cari dip di 100k" · **"Dipnya lebih dari 80% jangan masuk"** | (tak ada) | 776 | 0 |
| 08-09 14:56 | STOXVAULT | $9k | "Gas,,," | 🟢 2× | 864 | 0 |
| 09-09 02:42 | MEME | $25k | — | 🟢 3,6× | 1101 | 0 |
| 09-09 18:56 | LAPTOP | — | "Skip 🙅‍♂" | (tak ada) | 1195 | 0 |
| 10-09 18:52 | CADENCE | $97k | — | 🔴 | 1397 | 1 |
| 11-09 14:44 | GSTONK | $33k | — | 🟢 3,6× | 1480 | 1 |
| 17-09 00:58 | HUHCAT | $544k | "yg td ketinggalan bisa masuk di area entry 40…" · "Gas" | 🟢 4× | 2598 | 2 |
| 17-09 04:36 | XP | $62k | "Gas" · **"Cari entry area suport garis kuning"** | 🟢 24× | 2634 | 4 |
| 17-09 05:00 | GB | $334k | "Pantau ini" · "Udah kejemput, bismilah running" | 🟢 2,5× | 2677 | 3 |
| 17-09 09:03 | ZEREBLAST | $162k | **"kalau bisa reclaim 260k dan bertahan di atas itu baru layak"** | (tak ada) | 2778 | 1 |
| 17-09 15:03 | DOG | $201k | "Cari dip" | 🟢 2× | 2879 | 2 |
| 17-09 22:37 | S | $77k | "call dari @sehvc bisa aped" · "cari dip 50/80% dari ATH" | (tak ada; ringkasan menulis 🟢 S 5×) | 3103 | 0 |
| 17-09 22:48 | COREY | $10k | "Gas,,, high risk" | 🔴 | 3119 | 0 |
| 18-09 02:46 | LCAT | $34k | **"Entry Area 28k-30k"** · "Ikut rencana B masuk di 38k" | 🔴 | 3253 | 3 |
| 18-09 04:22 | MDOG | $27k | "Tipis2 aja... Gas" · "bisa cari dip dari ath" | 🟢 2× | 3329 | 0 |

(Tiga baris sisanya di JSON adalah CA kedua dalam pesan yang sama — tickernya tidak bisa dipastikan dan
sengaja tidak dinaikkan ke tabel ini.)

---

## 3. Yang baru terlihat setelah GAMBARNYA dibaca

31 gambar kiriman pemilik/bot di `CA grade A` + `TOKEN HOT DI X` (11–18 Sep) diunduh dan dibaca; 12 sudah
dibaca satu per satu. Yang tidak pernah terlihat di teks:

| msg | token | yang tergambar |
|---|---|---|
| 3540 | DOG | dua zona berlabel: **"SKENARIO A – BASE RECLAIM"** ±MC $140–150k dan **"SKENARIO B – DEEP DISCOUNT"** ±$105–120k (harga saat itu $162k) |
| 3508 | XP | satu zona ±MC **$700–800k** (caption: *"Buy the pullback (priority utama)"*), harga $1,14 jt |
| 3256 / 3251 | LCAT | kotak ungu ±MC **$28–32k** — persis "Entry Area 28k–30k" yang ditulis di caption |
| 2785 | ZEREBLAST | **garis kuning tunggal di MC $260k** = level reclaim; harga saat itu $162k |
| 2037 | BRAIN | kotak ungu ±MC **$330–390k**, harga $494k |
| 1942 | SATS | kotak ungu ±MC **$80–95k**, harga $116k |
| 2297 | RYLO | kotak ungu ±MC **$50–62k** di BAWAH harga ($89k) = zona retest sesudah breakout |
| 2683 | GB | garis kuning **$182k** (support), harga $311k — inilah "garis kuning" di kalimat "cari entry area suport garis kuning" |
| 2594 | HUHCAT | garis/zona ungu ±$460k tepat di bawah harga $494k |
| 2885 | DOG | kotak ungu ±MC **$150–180k**, harga $204k |
| 3298 | LCAT | **screenshot eksekusi**: entri di MC ±$39,7k (holder 265, top-10 27,79 %, likuiditas ±$17k) — bukti "ikut rencana B masuk di 38k", jauh di atas zona rencananya sendiri $28–30k |
| 3459 / 3201 / 2613 | XP · S · HUHCAT | **kartu hasil TokenScan ternyata GAMBAR**: `$XP 28.8x Called at $61.75K 1d 10h 8m`, `$S 3.7x Called at $74.4K 3h 6m`, `$HUHCAT 81.5% Called at $401.29K 1h 4m` |

Empat hal yang mengubah cara kita membaca sumber ini:

1. **Rencana entri mereka adalah ZONA MC, digambar, bukan angka di teks.** Sebagian besar hanya bisa dibaca
   dari gambar; teksnya cuma menunjuk ("garis kuning", "kotak ungu").
2. **Level selalu dinyatakan dalam MARKET CAP**, bukan harga token — sama dengan dasar ukur kita.
3. **Zona bisa di atas ATAU di bawah harga saat itu**: di bawah = tunggu dip/retest; garis tunggal = level
   reclaim yang harus ditembus **dan dipertahankan** sebelum entri sah.
4. **Kartu klaim hasil (`28.8x`) berbentuk gambar** → parser teks kita tidak pernah melihatnya. Baris
   `badi_call` dengan `dari_klaim = 1` karena itu **kurang hitung**, dan §3 `sumber-badi.md` harus dibaca
   dengan catatan ini.

---

## 4. Batas yang harus ikut dibaca

* Hasil hanya sebaik ringkasan harian mereka: **ditulis sendiri, sering disunting** (266 pesan bertanda
  `edit_date` di seluruh grup), dan tiga baris terakhir tanpa tanggal.
* Pencocokan call ↔ hasil memakai **ticker**, bukan CA — ringkasan mereka tidak pernah menulis CA. Nama yang
  mereka tulis kadang beda ejaan; 29 baris ringkasan tidak punya pasangan call grade A.
* 13 call tidak pernah muncul di ringkasan. **Tidak boleh dibaca sebagai "impas"** — kita tidak tahu apakah
  dilewatkan, gagal, atau sekadar tidak ditulis.
* Tidak ada satu pun harga di sini yang dihitung ulang dari data kita. Verifikasi harga adalah tugas terpisah
  (agen varian BP).
