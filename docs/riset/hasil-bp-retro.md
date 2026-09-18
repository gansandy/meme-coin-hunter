# Retro BP — apa yang sebenarnya terjadi pada rencana & call MEMEBADI (18 Sep 2026)

**n KECIL. Katakan kecil.** Lima rencana yang bisa diukur bukan bukti apa pun; ini dasar untuk memutuskan
apakah uji $20 layak dijalankan, bukan pembenaran hasil.

Sumber: tarikan sekali dari DB server (`badi_pesan`, 2.812 pesan) + OHLCV 5 menit Bitquery untuk tokennya.
Semua angka di sini **retrospektif dan look-ahead** (kita melihat rencana setelah hasilnya ada); rekam jejak
yang sah hanya dari baris `badi_plan` sesudah pembekuan `BP-1`.

## 1. Berapa banyak sinyal yang sebenarnya ada

| Hal | Jumlah |
|---|---|
| Pesan MEMEBADI terbaca | 2.812 |
| Pesan topik "CA grade A" | 197 (121 dari pemilik grup) |
| **Call grade A** (pemilik + ada CA + bukan `/pnl`) | **39** (35 CA unik) — inilah penyebut BP |
| Alert "BADI ALPHA" | 399 — **bukan** sinyal BP |
| Kartu bot berjudul "TRADING PLAN" | 8 pesan → **7 rencana** (satu pesan memuat 2 token) |
| Baris RINGKASAN HARIAN (3–18 Sep) | 49 → 🟢 33 · 🔴 13 · 🟡 3 |

Kelipatan yang **mereka klaim** di ringkasan harian: n 33, median **3×**, maksimum 25×.

⚠️ 🔴 di kartu mereka **bukan berarti rugi**. Pemilik grup menjelaskan sendiri
[RINGKASAN HARIAN/3411, 18 Sep]: *"Sy kalau belum 2x kuanggap los karena belum ku tp jd kutandain merah"* —
dan pada hari yang sama seorang anggota melaporkan **+70 %** pada `$LCAT` yang ditandai 🔴 [/3404].
Jadi 13 🔴 itu adalah "belum 2×", bukan 13 kerugian.

## 2. Kelengkapan TP/SL di teks

Dari 7 rencana kartu: **6 memuat TP1–TP3 dan SL lengkap** di teks, 1 (`$XP` [/3505], berbasis harga mentah,
bukan MC) tidak memuat TP sehingga jatuh ke exit bawaan grup. Enam dari tujuh memakai **MARKET CAP** sebagai
satuan level, tersurat: *"Semua level = MARKET CAP, bukan harga"* [/2755]. Circulating supply disebut di
tiap rencana, jadi konversi MC → harga tidak perlu menebak.

**Rencana yang hanya ada di gambar:** ya, sebagian. Pesan "Area entri untuk DOG" [General/2873] dan "Cari
entry area suport garis kuning" [CA grade A/2686] hanya teks pendek yang merujuk chart — gambarnya tidak
tersimpan. Gambar "DOG TRADING PLAN" yang dikirim pemilik (A Base Reclaim $140–150k / B Deep Discount
$105–115k) **tidak ada padanan teksnya** di DB; rencana DOG yang ada di teks [/2853] adalah versi lebih awal
(reclaim + retest $172–176K). Untuk kasus begitu, jalur cadangan dipakai: zona dari kalimat pemilik grup,
TP/SL bawaan grup, ditandai `sumber_tp_sl = "bawaan_grup"` di kartu.

## 3. Hasil zona (n = 5 dari 7; 2 `data_hilang`)

Zona **DALAM** = skenario jenis support dengan zona terendah (yang dipakai BP). Isi dianggap terjadi di batas
atas zona, biaya belum dihitung. "SL/TP1 lebih dulu" dihitung dari bar 5 menit sesudah pesan rencana terbit.

| Token | Zona DALAM (MC) | Tersentuh? | Hasil | Zona DANGKAL tersentuh? |
|---|---|---|---|---|
| ZEREBLAST | $198–205K | ya, +9 mnt | **SL lebih dulu** | tidak |
| DOG | $172–176K | ya, +14 mnt | **SL lebih dulu** | — (satu skenario) |
| UNIPCS | $75–78K | ya, +10 j | **SL lebih dulu** | ya |
| LCAT | $28–30K | ya, +2 j | **SL lebih dulu** | ya |
| ROOM | $195–215K | ya, +3 mnt | **TP1 lebih dulu** | — (satu skenario) |
| XP | $700–800K | `data_hilang` — hanya 15 bar (±70 mnt) tersedia saat ditarik | | |
| pill | — | `data_hilang` — CA tidak ada di teks pesan | | |

**5 dari 5 zona dalam tersentuh** (jadi limit tiruan memang terisi — ini bukan strategi yang sinyalnya tidak
pernah kena), tetapi **4 dari 5 kena SL sebelum TP1**.

Diuji dua kali dengan definisi stop berbeda — **sentuhan** harga (cara SL paper kita) dan **close** bar
(cara rencana mereka) — hasilnya **identik**. Jadi kesimpulan ini tidak disebabkan oleh penyimpangan
sentuh-vs-close yang diakui di `RANCANGAN-BP.md`.

## 4. Biaya

Pada $20 di Solana, biaya pulang-pergi **≈ 6–7 poin persen** pada likuiditas $17–37k
([`kurva-quote.md`](kurva-quote.md)) — LCAT sendiri menulis likuiditas poolnya hanya **$14,7K**. Biaya
sebesar itu tidak mengubah kesimpulan di atas (SL −13 % s/d −18 % jauh lebih besar), tetapi berarti satu
kemenangan TP1 (+~40 %) hanya menutup ±2 kekalahan penuh, bukan 3.

## 5. Lubang penyebut yang HARUS dinyatakan, bukan ditambal diam-diam

Dari buku besar call agen media (`memebadi-buku-besar.json`, commit b836cb7):

1. **Topik "CA grade A" praktis kosong 12–16 September** (1 pesan pada 12 Sep, 0 pada 13–16) padahal
   ringkasan harian tetap melaporkan hasil pada hari-hari itu (MPAIR 8×, GIGALON 3×, INDEX 2×, SATS 4×,
   PS500 5,4×, BRAIN 2×, NUT, RYLO 4×, POT 7,7×). Call periode itu berada di TOKEN HOT DI X / BADI ALPHA.
   Karena satuan sinyal BP = call grade A, **lima hari itu hilang dari penyebut BP** — dan itu justru
   periode dengan beberapa klaim terbesar mereka. Angka 39 call **bukan** seluruh aktivitas mereka.
2. **29 dari 49 baris ringkasan harian tidak punya pasangan call grade A.** Pencocokan hanya lewat ticker
   (ringkasan mereka tidak pernah menulis CA), ejaannya kadang beda (Usselescat vs USELESSCAT), dan tiga
   baris terakhir (DOG/MDOG/LCAT) berada di pesan ringkasan tanpa tanggal.
3. **Zona entry banyak yang hanya ada di GAMBAR**, dalam satuan market cap: LCAT $28–32k, BRAIN $330–390k,
   SATS $80–95k, RYLO retest $50–62k, DOG $150–180k, garis reclaim ZEREBLAST $260k, support GB $182k, dan
   DOG 18 Sep dua skenario "A BASE RECLAIM ±$140–150k / B DEEP DISCOUNT ±$105–120k". Untuk kasus begitu BP
   memakai jalur cadangan (zona dari kalimat pemilik + TP/SL bawaan grup, ditandai di kartu).
4. **Mereka sendiri melanggar rencananya.** Screenshot eksekusi LCAT [/3298] menunjukkan entri nyata di
   MC ±$39,7k padahal rencananya $28–30k, dan pemilik grup menulis "Ikut rencana B masuk di 38k" [/3296].
   Artinya "mengikuti rencana mereka" dan "mengikuti apa yang mereka lakukan" adalah dua hal berbeda;
   BP mengikuti yang **tertulis**, dan pembaruan seperti "masuk di 38k" ditangkap sebagai rencana pengganti.

## 6. Yang BELUM dijawab

- 39 call grade A belum dipetakan satu per satu ke baris ringkasan harian (nama di ringkasan adalah nama
  token, bukan CA; sebagian call tidak pernah muncul di ringkasan sama sekali). Pemetaan penuh itu pekerjaan
  berikutnya, dan penyebut yang jujur adalah **39**, bukan 49 baris ringkasan.
- Klaim kelipatan mereka memakai acuan "First Call by mrbadidoyo @ $X" (saat CA ditempel), bukan harga yang
  tersedia bagi penerima sinyal. Dua angka itu belum dipisahkan untuk semua call.
- `$XP` dan `pill` belum terukur.
