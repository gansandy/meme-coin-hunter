# HASIL KLAN (Riset KE) — klan fomo.family, beli bersama, side wallet

Pra-registrasi: `docs/riset/RANCANGAN-KLAN.md` (komit **878dc7b**, ditulis SEBELUM hasil dilihat).
Alat: `src2/alat/bt-klan.ts` (dijalankan di server atas `data/hunter.db` produksi, HANYA BACA).
Data: **3–17 Sep 2026** (14 hari), 66.525 event beli/jual, 15 klan, 279.666 token, 3,57 jt snapshot.
Angka mentah: `docs/riset/hasil-klan.json`.

---

## 0. Temuan pertama: **klan "Elit Global" tidak ada**

Pemilik menyebut "clan elit global di fomo". Pencarian `elit|elite|global` (case-insensitive) atas
`sumber_china` jenis=`alliance` — cermin fomo.family lewat 985monitor, 277 baris, 15 klan — **tidak
menemukan satu pun**. Sesuai rencana kontingensi yang dikunci di muka, riset memakai klan **ber-PnL
tertinggi** sebagai **PROKSI**, dan seluruh tabel di bawah ditandai demikian.

| # | klan | PnL klan (klaim fomo) | anggota |
|---|---|---|---|
| 1 | **Fantom Troupe** ← PROKSI yang dipakai | **$17,10 jt** | 17 |
| 2 | Nobi Ventures | $11,24 jt | 32 |
| 3 | Dabal | $10,58 jt | 29 |
| 4 | chubbicorns | $6,81 jt | 28 |
| 5 | CookHouse | $6,05 jt | 22 |
| 6 | Troupe KZ | $5,10 jt | 7 |
| 7 | Conviction Capital | $4,01 jt | 26 |
| 8 | Grand | $3,02 jt | 22 |
| 9 | BOOGLE | $2,67 jt | 15 |
| 10 | The Light | $2,56 jt | 11 |
| 11 | Reach | $2,08 jt | 8 |
| 12 | Watchers | $1,84 jt | 6 |
| 13 | Sparsity | $1,83 jt | 17 |
| 14 | The Big Blue | $1,40 jt | 27 |
| 15 | Milkers | $1,36 jt | 10 |

Fantom Troupe dipilih bukan hanya karena PnL tertinggi, tetapi juga karena **`unipcs` — handle pertama
yang pemilik sebut — adalah anggotanya**. Jadi proksi ini kemungkinan besar memang "klan elit" yang
dimaksud pemilik, hanya dengan nama lain di data kita. Tetap ditandai PROKSI sampai pemilik
mengonfirmasi namanya.

> ⚠️ **PnL klan adalah angka yang mereka publikasikan sendiri.** Riset A–S berulang kali menunjukkan
> "terlihat untung di papan peringkat" ≠ "mengikutinya untung" (hasil-u: Solana top-20 −$298/131
> kesempatan, RH top-20 −$917/641). Premis pemilik "ini tim orang yang tradingnya profit" diuji, bukan
> diasumsikan — dan di bawah ini premis itu **tidak bertahan** untuk anggota terbesarnya.

---

## 1. Profil anggota — "PnL klan" itu satu orang, dan orang itu yang paling buruk diikuti

`hit ≥1,8×/24 j` diukur **di harga alert** (bukan PnL dia) — acuan `per-address-varian.md`, karena itulah
yang menentukan apakah KITA untung mengikutinya. `beli14h` = event beli 14 hari; `gaya` memakai definisi
`bt-pw.ts`.

| handle | klan | PnL fomo | beli 14h | token | ukuran med | **hit ≥1,8×/24 j** | chain | gaya masuk | gaya keluar | alamat (EVM = robinhood/bsc/base) |
|---|---|---|---|---|---|---|---|---|---|---|
| **unipcs** | FT | **$14,07 jt** | 14 | 6 | $16k | **0/14 (0 %)** | robinhood | pullback-ringan | pegang-lama | `0x0a6ebed0155edb4b21d92ad02897a626cd90119e` · `0x35129c311cc280b30899dbd4dedf659baedf4d0a` · `0x6d163f4ab345165f763469e82d9449b7b59fe41f` · bsc `0x56764d3d360670341558f02e8209a487c7628628` · sol `2heJbC32Tpfcb3nbUb5ER61K11FGZVfVGtVnDm6LDogF` |
| rowdy (pendiri) | FT | $2,02 jt | 42 | 21 | $5k | 4/34 (11,8 %) | robinhood | dip-dalam | pegang-lama | `0x03ba951f72e59899ac8dab30cb5624dbe5d52bb8` · `0xa4e1b003dde48ccaef02b121789a3cf98b963c87` · sol `CzU8MaRcwvwUoNkwJFLbvtFWJugcEXAhDDQqNFE4ybb7` |
| smokey0x | FT | $550k | 4 | 2 | $34k | 3/4 (75 %) ⚠️ n=4 | robinhood | pullback-ringan | pegang-lama | `0x11be90061fe0cf45f075ca51ae0c3bcb69c28b1d` |
| pedrigavifrenki | FT | $465k | 94 | 18 | $5k | **30/90 (33,3 %)** | robinhood | pullback-ringan | pegang-lama | — |
| ineedtowin | FT | $223k | 34 | 24 | $2k | 6/29 (20,7 %) | robinhood | dip-dalam | hari-sama | `0xc079c868cdff8dcd0e4b1623da872933760fbe4d` |
| **xfilesboy** | FT | $112k | 129 | 73 | $1k | **44/114 (38,6 %)** | robinhood | breakout-puncak | kilat | — |
| **thenightowl888** | FT | $69k | **433** | **121** | $954 | **153/410 (37,3 %)** | robinhood | pullback-ringan | hari-sama | — |
| ndf_sonar_trade | FT | $45k | 16 | 16 | $3k | 1/12 (8,3 %) | robinhood | pullback-ringan | pegang-lama | `0x47b0d370a406192d592c65beae9ec2a953366c6b` |
| seekingknowledge | FT | $17k | 0 | 0 | — | 0/0 | — | — | — | — |
| einsof121000 | FT | $10k | 0 | 0 | — | 0/0 | — | — | — | — |
| peakflowstate | FT | $3k | 2 | 2 | $5k | 0/1 | solana | dip-dalam | hari-sama | — |
| lilcutie | FT | $1k | 2 | 1 | $180 | 0/0 | bsc | — | — | — |
| n3ar | FT | −$125 | 9 | 3 | $500 | 7/7 (100 %) ⚠️ n=7 | robinhood | pullback-ringan | hari-sama | — |
| blosomcrypto | FT | −$2,2k | 0 | 0 | — | 0/0 | — | — | — | — |
| traderdeeds | FT | −$18,5k | 0 | 0 | — | 0/0 | — | — | — | — |
| traderpow | FT | −$196k | 21 | 8 | $4k | 5/19 (26,3 %) | robinhood | breakout-puncak | pegang-lama | `0xbe38d196d1378f8388c94c3ed73c3c11632eea7e` |
| mev | FT | −$271k | 0 | 0 | — | 0/0 | — | — | — | — |
| **unipcs** (tambahan pemilik) | FT | — | — | — | — | — | — | — | — | (sama dengan baris 1) |
| 0xcryptosaiyan | — | ? | **0** | 0 | — | 0/0 | — | — | — | **tidak ada di data kita** |
| bjornXBT | — | ? | **0** | 0 | — | 0/0 | — | — | — | **tidak ada di data kita** |
| Hands | — | ? | **0** | 0 | — | 0/0 | — | — | — | **tidak ada di data kita** |
| itszerocap | — | ? | 3 | 3 | $4k | 1/3 (33 %) ⚠️ n=3 | solana | breakout-puncak | pegang-lama | — |
| AFoolOne | — | ? | 1 | 1 | $3k | 0/1 | solana | pullback-ringan | — | — |

**Tiga hal yang langsung terbaca:**

1. **PnL klan $17,10 jt itu 82 % milik satu orang** (unipcs $14,07 jt). "Klan yang profit" sebenarnya
   "satu orang yang profit + 16 orang lain", enam di antaranya rugi.
2. **Korelasi PnL ↔ kelayakan diikuti adalah NEGATIF di sini.** unipcs, pemegang PnL terbesar, punya
   **0/14 hit** — tidak sekali pun tokennya ≥1,8× dalam 24 jam sejak dia membeli. Sebaliknya hit rate
   terbaik dengan n memadai datang dari anggota ber-PnL kecil: xfilesboy 38,6 % (n=114),
   thenightowl888 37,3 % (n=410), pedrigavifrenki 33,3 % (n=90). Ini pengulangan pelajaran
   `per-address-varian.md` pada populasi baru: **nilai trader = hit rate di harga alert, bukan PnL-nya.**
3. **Empat dari enam handle tambahan pemilik hampir tidak terliput data kita.** 0xcryptosaiyan, bjornXBT
   dan Hands punya **nol** event di `kol_fomo_events` maupun `sumber_china`; itszerocap 3 beli, AFoolOne
   1 beli. Mereka tetap dimasukkan `klanElit.handleTambahan` supaya terpantau ke depan, tetapi **tidak
   ada yang bisa disimpulkan tentang mereka sekarang** — bukan karena mereka buruk, melainkan karena
   feed kita tidak meliput mereka. Ini lubang data yang harus diisi sebelum menilai mereka.

### 1.1 Cara kerja masing-masing wallet (perintah pemilik: "analisa cara kerja wallet mereka")

| handle | umur token saat masuk (med) | turun dari puncak 6 j | posisi di rentang 1 j | mcap masuk (med) | lama pegang (med) | irisan jual | ringkas gaya |
|---|---|---|---|---|---|---|---|
| **unipcs** | **34 hari** | −5,9 % | 0,70 | **$7,56 jt** | **3,6 hari** | 4 | Bukan pemburu memecoin muda sama sekali: masuk token **mapan** ber-mcap jutaan, dekat puncak, lalu memegang berhari-hari dan keluar dalam 4 irisan. Ukuran $16k. Ini gaya **investor posisi**, dan itulah sebabnya "hit ≥1,8×/24 j" 0/14 — horizon dia bukan 24 jam. **Menyalinnya dengan exit 60 mnt kita adalah salah alat.** |
| rowdy (pendiri) | 10 jam | **−45,6 %** | 0,43 | $1,71 jt | 18,5 jam | 1 | **dip-dalam** sejati: masuk setelah token jatuh ~46 % dari puncak 6 jam, di paruh bawah rentang, lalu pegang ~18 jam dan keluar sekali. |
| pedrigavifrenki | 2 jam | −9,1 % | 0,70 | $3,10 jt | 6,9 jam | 3 | Pullback ringan pada token beberapa jam, keluar bertahap 3 irisan. Hit 33 % dengan n=90 — salah satu yang paling konsisten. |
| **xfilesboy** | **12,7 menit** | 0 % | **0,99** | **$198k** | **6,9 menit** | 1 | **Scalper puncak**: masuk 13 menit sesudah lahir, tepat di harga tertinggi rentang 1 jam (0,99), keluar 7 menit kemudian. Hit 38,6 % (n=114) — hit rate terbaik di klan. Latensi kita (45–165 dtk) memakan porsi besar dari jendela 7 menit ini. |
| **thenightowl888** | 60 menit | −20,9 % | 0,61 | $366k | **23,7 menit** | 2 | Mesin volume: 433 beli/121 token dalam 14 hari, ukuran kecil ($954), masuk saat pullback sedang, keluar ~24 menit dalam 2 irisan. Hit 37,3 % atas **n=410** — penyebut terbesar dan karenanya angka paling dapat dipercaya di seluruh klan. |

Jam aktif (WIB, puncak jam beli): unipcs 19:00 · rowdy 10:00 & 02:00 · pedrigavifrenki 11:00–12:00 & 22:00 ·
xfilesboy 22:00 · thenightowl888 **03:00–04:00 dan 11:00–13:00** (dua gelombang, konsisten dengan 433 beli).

---

## 2. Beli bersama & KONFLUENSI KLAN — **hipotesis utama DITOLAK**

Pemicu yang dikunci di muka: ≥ k anggota **berbeda** membeli token yang sama (umur ≤ 48 j) dalam jendela
W; masuk +45 dtk, TTL 120 dtk; exit E1 (SL −30 / TP +50 jual 50 % / trailing 30 / time-stop **keras**
60 mnt) dan E2 (sama, time-stop keras 6 j). Kontrol: acak-sesudah paired 200 seed, baseline k=1, dan
konfluensi handle **bukan**-klan.

| k | W | n / sinyal | menang | total $38 | tanpaTerbaik | **konsentrasi** | sinyal/hari | acak | **k=1 (satu anggota)** | bukan-klan | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 | 15 | 8/16 | 25 % | **−43,0** | −114,7 | **84 %** | 1,14 | −6,4 | **+101,6** | −1.054 | gagal |
| 2 | 60 | 12/24 | 33 % | **−71,1** | −142,8 | **73 %** | 1,71 | −33,7 | **+123,1** | −1.389 | gagal |
| 2 | 180 | 14/27 | 29 % | **−100,7** | −172,4 | **73 %** | 1,93 | −37,6 | **+127,0** | −1.416 | gagal |
| 3 | 15 / 60 | **0 sinyal** | — | — | — | — | 0 | — | — | — | tidak ada bahan |
| 3 | 180 | 1/2 | 0 % | −8,7 | 0,0 | — | 0,14 | −2,8 | +33,7 | −422 | tidak ada bahan |
| 4 | semua | **0 sinyal** | — | — | — | — | 0 | — | — | — | tidak ada bahan |

**SEL YANG LOLOS PENUH (evaluasi + stres + 3 kontrol): 0 dari 36.**

Empat kesimpulan, masing-masing berdiri sendiri:

1. **Klan ini nyaris tidak pernah membeli bersama.** Dalam 14 hari, k=3 dalam jendela 60 menit terjadi
   **nol kali**; k=4 nol kali; k=3/180 menit hanya 2 kali. Bahkan k=2 hanya 16–27 kali (≈1,1–1,9 per
   hari). "Klan" di fomo.family tampaknya label sosial, **bukan koordinasi dagang**. Sinyal yang
   pemilik harapkan sebagian besar tidak ada wujudnya di data.
2. **Menunggu anggota kedua adalah kesalahan yang mahal.** Kolom k=1 vs kolom konfluensi adalah
   perbandingan paling telak di seluruh riset ini: masuk pada beli anggota **pertama** menghasilkan
   **+$101 sampai +$127**, menunggu anggota **kedua** menghasilkan **−$43 sampai −$101**. Di setiap
   sel, tanpa kecuali. Anggota kedua datang rata-rata puluhan menit kemudian — yaitu **sesudah** gerakan
   harga yang membuat dia ikut. Konfluensi di sini bukan konfirmasi; ia adalah **kejaran**.
3. **Angka k=1 yang positif itu sendiri belum bisa dipakai** — n-nya kecil dan konsentrasi sel sangat
   tinggi (73–87 % net dari SATU token; pelajaran `hasil-dipliq`). Dilaporkan sebagai arah, bukan bukti.
4. **Kontrol bukan-klan jauh lebih buruk** (−$422 sampai −$1.500), tetapi atas n yang jauh lebih besar,
   jadi ini **tidak** membuktikan klan lebih baik; ia hanya mengulang temuan lama bahwa mengikuti KOL
   sembarangan sesudah biaya nyata adalah kerugian besar.

Tidak ada sel yang mencapai n ≥ 30, sehingga **tidak satu pun** melewati gerbang `evaluasi` `lib-bt`
bahkan sebelum kontrol diterapkan. Dengan 36 sel diperiksa, beban banyak-perbandingan besar; kalau ada
sel yang kebetulan positif pun ia harus dicurigai.

### 2.1 Beli bersama: **45 token**, dan harga "menunggu anggota kedua" diukur tanpa exit & tanpa biaya

Ini bagian yang paling menjawab pertanyaan pemilik *"apa token yang dibeli mereka bersama-sama"*. Dalam
14 hari ada **45 token** yang dibeli ≥ 2 handle terpantau. Jeda anggota #1 → #2: **median 13,3 menit**
(23 dari 45 di bawah 15 menit; 9 di atas 6 jam).

Untuk 44 token yang punya data harga di kedua titik, kelipatan **puncak 24 jam** diukur dari harga saat
anggota #1 membeli, lalu dari harga saat anggota #2 membeli:

| | dari anggota **#1** | dari anggota **#2** |
|---|---|---|
| median puncak 24 j | **1,85×** | **1,33×** |
| rata-rata | 5,34× | 2,94× |
| mencapai ≥ 1,5× | **29/44 (66 %)** | **17/44 (39 %)** |
| mencapai ≥ 2× | **21/44 (48 %)** | **8/44 (18 %)** |

**Menunggu anggota kedua memotong peluang ≥2× dari 48 % menjadi 18 %** — lebih dari separuh keunggulan
hilang dalam median 13 menit. Angka ini **tidak bergantung pada exit kita, tidak bergantung pada biaya,
tidak bergantung pada latensi**; ia murni struktur harga. Itu sebabnya saya menganggapnya temuan paling
kokoh dari seluruh riset KE, dan itu menjelaskan mengapa setiap sel konfluensi di tabel §2 rugi: pada
saat anggota kedua muncul, gerakan yang membuat dia ikut sudah terjadi.

Contoh yang mewakili (urutan, jeda, mcap tiap anggota — tabel penuh 45 baris ada di
`docs/riset/hasil-klan-log.txt`):

| token | chain | anggota | puncak dari #1 | dari #2 | urutan (jeda dari #1, mcap saat masuk) |
|---|---|---|---|---|---|
| musebook | robinhood | 4 | **114,1×** | **55,6×** | thenightowl888 (+0 m, $290k) → pedrigavifrenki (+3 m, $246k) → smokey0x (+144 m, $7,37 jt) → n3ar (+1.292 m, $5,08 jt) |
| BYCOCKET | robinhood | 3 | 10,5× | 1,38× | n3ar (+0 m, $203k) → rowdy (+15 m, $1,42 jt) → traderpow (+18 m, $2,07 jt) |
| INU | robinhood | 2 | 6,01× | 1,33× | traderpow (+0 m, $684k) → **unipcs** (+7.196 m, $4,25 jt) |
| FLAME | solana | 2 | 4,18× | 1,03× | xfilesboy (+0 m, $1,26 jt) → **unipcs** (+1.774 m, $1,80 jt) |
| EMBER | solana | 2 | 3,72× | 1,54× | itszerocap (+0 m, $926k) → **unipcs** (+2.180 m, $17,04 jt) |
| 硬币 | bsc | 4 | 2,31× | 1,00× | thenightowl888 (+0 m, $358k) → traderpow (+221 m, $638k) → rowdy (+277 m, $349k) → lilcutie (+1.021 m, $131k) |
| Unicoin | robinhood | 2 | 3,13× | 3,13× | thenightowl888 (+0 m, $41k) → **xfilesboy (+0,25 m**, $40k) |
| Elon | robinhood | 2 | 2,90× | 2,90× | xfilesboy (+0 m, $29k) → **thenightowl888 (+0,3 m**, $29k) |

Dua pola yang menonjol dari tabel ini:

* **unipcs selalu datang terakhir, dan sangat terlambat.** Di INU dia masuk **5 hari** sesudah traderpow
  pada mcap 6× lebih tinggi; di EMBER 36 jam sesudah itszerocap pada mcap **18×** lebih tinggi. Puncak
  24 jam yang tersisa untuknya 1,03–1,54× sementara pembeli pertama mendapat 3,7–6,0×. Pemegang PnL
  terbesar klan ini secara sistematis adalah **pembeli terakhir** — konsisten dengan hit 0/14 di §1.
* **xfilesboy ↔ thenightowl888 bergerak dalam hitungan detik satu sama lain** ($Unicoin +0,25 mnt,
  $Elon +0,3 mnt, $XCOINS +0,43 mnt, $ZFORGE +1,7 mnt). Hanya pasangan inilah yang benar-benar "serempak";
  dan hanya pada pasangan ini puncak dari #2 sama dengan puncak dari #1 (3,13× vs 3,13×, 2,90× vs 2,90×).
  Ini menyarankan mereka membaca umpan peluncuran yang sama, bukan saling menunggu. Sayangnya §4
  menunjukkan menyalin keduanya tetap rugi pada latensi kita.

### 2.2 Token baru (< 6 jam) yang diambil ≥ 2 anggota — dan tiga yang berbau orang dalam

24 token berumur < 6 jam diambil ≥ 2 anggota. **Tiga** di antaranya dibeli oleh anggota **≤ 60 detik
sesudah pool lahir** — semuanya oleh **thenightowl888**, semuanya di Robinhood:

| token | umur saat pemicu | anggota | orang dalam (beli ≤60 dtk) | CA |
|---|---|---|---|---|
| E/ACC | 0,14 j | 2 | thenightowl888 | `0xc98c0963b5336d378348499322bc3002689454e3` |
| d/acc | 0,22 j | 2 | thenightowl888 | `0x298bcf72f7040d02c6f8d4095bd500690a391c9e` |
| musebook | 0,07 j | 2 | thenightowl888 | `0x91a2dae9699f0b82540b5886b0d8759c22820ba3` |

Beli di detik ke-60 sesudah lahir tidak mungkin hasil membaca pasar; itu **pengetahuan sebelumnya**
(peluncuran sendiri, atau bot yang menunggu deployer tertentu). Ini permainan yang berbeda dari
konfluensi dan **tidak bisa kita ikuti** — pada +45 dtk latensi kita, kita akan selalu terlambat pada
jenis entri ini. Nilainya hanya sebagai **penanda**: thenightowl888 punya akses/otomasi peluncuran.

### 2.3 Posisi yang masih dipegang ≥ 2 anggota (daftar pantau, **bukan sinyal beli**)

Data per 17 Sep 2026. "Masih pegang" berasal dari `currentSizeUsd`/`windPos.closed` pada event terakhir
dan **bisa basi berjam-jam**. Empat dari lima sudah turun jauh di bawah harga masuk mereka.

| token | chain | pegang | sudah keluar | mcap masuk (med) | mcap kini | kini/masuk | umur | modal klan | CA |
|---|---|---|---|---|---|---|---|---|---|
| **baton** | solana | 2 (ineedtowin, itszerocap) | 2 (pedrigavifrenki, peakflowstate) | $2,96 jt | $3,16 jt | **1,07×** | 181 j | $44,1k | `Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump` |
| STONKS | solana | 2 (rowdy, ineedtowin) | 1 | $1,12 jt | $229k | 0,20× | 182 j | $30,5k | `CceEAcMuQBJSGCdVXpGYnS6kqPDpnMLPL66aiKgijrhs` |
| RUSH | solana | 2 (rowdy, ndf_sonar_trade) | 0 | $9,41 jt | $2,32 jt | 0,25× | 161 j | $24,9k | `SATqs9dyPLQSm2z51p4qcoqJrha5wBov4qjjeRJrush` |
| 硬币 | bsc | 2 (rowdy, lilcutie) | 2 | $280k | $37k | 0,13× | 189 j | $15,9k | `0x8b959e36126ab61533788da97ef80e0de0687777` |
| OIL | bsc | 2 (xfilesboy, ndf_sonar_trade) | 0 | $108k | $6,7k | 0,06× | 59 j | $4,0k | `0xf8f8611b8dbe09e539c648cfcfcc361f408a7777` |

Hanya **baton** yang masih dekat harga masuk mereka; sisanya adalah posisi yang sedang **rugi 75–94 %**
dan dipegang, bukan tesis yang sedang berjalan. Ini memperkuat butir 1 di §1: "masih dipegang oleh
anggota klan" bukan pertanda baik dengan sendirinya.

---

## 3. Side wallet — **terdeteksi kuat, tetapi "keluarnya" tidak memprediksi apa pun**

Metode yang dikunci: co-buy **±60 detik** pada **≥ 3 token berbeda** dari `rh_tape`/`wb_tape`, dengan
penyaring **infrastruktur bersama** (wallet yang berpasangan dengan > 3 alamat anggota dibuang sebagai
router/bursa/bot). **31 kandidat** lolos; **2** dibuang sebagai infrastruktur.

| wallet utama (handle) | kandidat side wallet | token bersama |
|---|---|---|
| `0x0a6ebed0…` (**unipcs**) | `0x8f62a08537cede87d511aca6436274ab4ca080a3` | **27** |
| `0x0a6ebed0…` (unipcs) | `0x551ee8420d4a1711e5f63eb47c532738940805c8` | 17 |
| `0x0a6ebed0…` (unipcs) | `0x1b72ee84b5675809d3b061a0046798cd61b31de1` | 16 |
| `0x03ba951f…` (**rowdy**) | `0x9ce0cb4a193acbce0dca3283972341aed6f3f614` | 15 |
| `0x0a6ebed0…` (unipcs) | `0xf1882812aacac1df9a58195dbbd2f97fe48f81f2` | 15 |
| `0x0a6ebed0…` (unipcs) | `0x06de9c48b1e639ed5c13ec8fbd4080a38e39f2d1` | 12 |
| `0x0a6ebed0…` (unipcs) | `0x2408ce75d217e3a70d6ca370c78c1b34d706f5a0` | 11 |
| `0x03ba951f…` (rowdy) | `0x1890e719822bc704c4f117aa4109401c2bab6f79` | 10 |
| `0x03ba951f…` (rowdy) | `0x06de9c48b1e639ed5c13ec8fbd4080a38e39f2d1` | 10 |
| `0x0a6ebed0…` (unipcs) | `0xd1c77a04b87393e98a1220532e72e8f7d0a31c5a` | 10 |

(Daftar penuh 31 kandidat ada di `hasil-klan.json` → `sideWallet.kandidat`.)

Dua wallet — `0x06de9c48b1…` dan `0xd1c77a04b8…` dan `0x8f62a08537…` — muncul berpasangan dengan
**unipcs maupun rowdy**. Itu konsisten dengan dugaan pemilik: ada lingkaran wallet yang bergerak
bersama para anggota.

> **Batas yang harus dibaca bersama tabel ini.** Bukti di atas **hanya co-buy**, bukan pendanaan.
> Jalur pendanaan on-chain (`eth_getLogs` Transfer 30 hari) **TIDAK dijalankan**: Bitquery dan Alchemy
> kuota habis, dan `alchemy-kuota-habis.md` mewajibkan izin pemilik untuk riset on-chain berat. Karena
> itu "side wallet" di sini berarti **"wallet yang berulang kali membeli token yang sama dalam ±60
> detik"** — bisa berarti wallet kedua orang yang sama, bisa juga sekadar pengikut cepat yang menyalin
> dia. Membedakan keduanya **butuh jejak pendanaan**, dan itu menunggu izin pemilik.

### 3.1 "Side wallet keluar" sebagai pendahulu distribusi — **tidak terbukti**

| | n kejadian | harga +30 mnt (median) | harga +60 mnt (median) |
|---|---|---|---|
| sesudah side wallet menjual ≥50 % (utama masih pegang) | **10** | **1,00×** | **1,00×** |
| kontrol momen acak pada token yang sama (50 seed) | — | 1,00× | 1,00× |

Sepuluh kejadian, dan harga sesudahnya **tidak dapat dibedakan dari momen acak**. Sesuai aturan yang
dikunci di muka (n < 10 → "belum bernilai"), ini berada tepat di ambang dan **tidak boleh dibaca sebagai
sinyal**. Hipotesis H2 tidak didukung data yang ada — bukan dibantah secara meyakinkan, sekadar **belum
punya cukup kejadian**. Deteksinya tetap dipasang di produksi supaya kejadian terus terkumpul.

---

## 4. Uji "tiru wallet ini" per handle — **tidak satu pun layak ditiru**

Perintah pemilik: *"analisa cara kerja wallet mereka dan gunakan"*. Jadi setiap handle diuji langsung
sebagai aturan: **masuk +45 dtk sesudah beli PERTAMA-nya pada tiap token**, exit E1 (SL −30 / TP +50
jual 50 % / trailing 30 / time-stop keras 60 mnt), $38/posisi, biaya nyata per chain, kontrol acak-sesudah
50 seed. Penyebut = seluruh pemicu (termasuk yang tidak dapat quote).

| handle | n / sinyal | menang | **total $38** | tanpaTerbaik | konsentrasi | kontrol acak (menang dari 50 seed) | vonis |
|---|---|---|---|---|---|---|---|
| ineedtowin | 13/24 | 54 % | **+102,7** | +44,5 | 33 % | −50,5 (**50/50**) | ❌ satu hari **72 %** dari untung; paruh 1 ≤ 0 |
| n3ar | 2/3 | 100 % | **+120,2** | +5,7 | **95 %** | −2,0 (49/50) | ❌ n=2; satu hari **95 %** dari untung |
| peakflowstate | 1/2 | 0 % | −1,4 | 0,0 | — | −2,4 (29/50) | ❌ n=1 |
| itszerocap | 1/3 | 0 % | −3,2 | 0,0 | — | −0,1 (0/50) | ❌ n=1 |
| smokey0x | 1/2 | 0 % | −8,7 | 0,0 | — | −2,0 (14/50) | ❌ n=1 |
| **unipcs** | 3/6 | 0 % | **−24,8** | −22,9 | 0 % | −12,1 (2/50) | ❌ kalah dari acak |
| pedrigavifrenki | 9/17 | 56 % | −25,7 | −38,2 | 44 % | −38,8 (35/50) | ❌ n=9 |
| traderpow | 4/8 | 0 % | −45,6 | −42,4 | 0 % | −10,3 (1/50) | ❌ kalah dari acak |
| ndf_sonar_trade | 7/16 | 0 % | −83,9 | −80,2 | 0 % | −27,9 (0/50) | ❌ kalah dari acak |
| rowdy (pendiri) | 13/21 | 8 % | **−143,5** | −145,0 | 100 % | −30,9 (**0/50**) | ❌ kalah dari acak di 50/50 seed |
| **thenightowl888** | **59/115** | 36 % | **−177,6** | −272,9 | 22 % | −258,9 (40/50) | ❌ tanpaTerbaik ≤ 0; kedua paruh ≤ 0 |
| **xfilesboy** | **40/70** | 33 % | **−248,1** | −319,8 | 30 % | −114,8 (1/50) | ❌ kalah dari acak |
| lilcutie / AFoolOne | — | — | — | — | — | — | tidak ada titik masuk yang punya quote |

**LOLOS: 0 dari 13.** Dua yang totalnya positif gugur karena satu hari menyumbang 72 % dan 95 % dari
seluruh untung — persis pola yang gerbang `evaluasi` dibuat untuk menangkap.

> **Koreksi terhadap dugaan saya sendiri di §1.** Berdasarkan hit rate saya sempat menandai xfilesboy
> (38,6 %) dan thenightowl888 (37,3 %) sebagai "kandidat terkuat untuk ditiru". **Uji ini membantah
> dugaan itu**: keduanya justru paling rugi dalam angka absolut (−$248 dan −$178), dan xfilesboy kalah
> dari momen acak di 49 dari 50 seed. Artinya **"hit ≥1,8× dalam 24 jam di harga alert" tidak bertahan
> melewati latensi +45 dtk, exit kita, dan biaya nyata.** Metrik hit rate berguna untuk memeringkat
> trader, tetapi **bukan** janji bahwa menyalinnya menguntungkan. Ini penguatan langsung `hasil-s`
> (copy-alert rugi sesudah biaya nyata) pada populasi yang pemilik anggap elit.

### 4.1 Ringkasan: apa yang bisa diambil, dan jeda waktunya

| yang bisa ditiru | jeda kita | layak? |
|---|---|---|
| Menunggu anggota kedua/ketiga (**konfluensi klan**) | puluhan menit | **Tidak.** Merusak hasil di 6/6 sel berpasangan (k=1 +$102…+$127 vs konfluensi −$43…−$101). Temuan terpenting riset ini. |
| Menyalin **satu** anggota mana pun (k=1 per handle) | +45 dtk | **Tidak.** 0 dari 13 handle lolos; 5 kalah dari momen acak. Angka k=1 agregat yang positif di §2 ternyata berasal dari satu-dua token, bukan dari keunggulan yang berulang. |
| Meniru **unipcs** (PnL terbesar, $14,07 jt) | — | **Tidak dengan alat kita.** Horizon dia 3,6 hari pada token ber-mcap $7,5 jt; exit 60 mnt/6 j kita salah alat, hit 24 jam 0/14, uji tiru −$24,8 dan kalah acak. |
| Mengikuti entri **≤60 dtk sesudah lahir** (thenightowl888) | +45 dtk | **Tidak bisa** — akses orang dalam/otomasi peluncuran; pada latensi kita selalu terlambat. |
| "Side wallet keluar" sebagai tanda keluar | ±0 | Belum terbukti (n=10, +30/+60 mnt identik dengan acak). Dikumpulkan, belum dipakai. |
| **Yang benar-benar bisa diambil** | — | Tiga hal **negatif** yang menghemat uang: (a) jangan bangun sinyal konfluensi klan; (b) jangan peringkat trader dengan PnL papan peringkat; (c) jangan anggap hit-rate-di-harga-alert sebagai bukti bisa disalin — ia tidak selamat melewati latensi dan biaya kita. |

---

## 5. Yang dipasang (apa pun hasilnya)

* `src2/belajar/klanElit.ts` — job 5 menit, kartu **👑 KLAN ELIT** (CA penuh, urutan anggota + jeda +
  mcap tiap anggota, % anggota, side wallet terdeteksi) dan **👑 KLAN KELUAR** saat anggota/side wallet
  menjual. Posisi **PAPER** varian **KE** lewat `bukaPosisiUji`; **tidak** dimasukkan `pt.varianGerbang`,
  jadi tidak pernah menyentuh live.
* **`klanElit.aktif` default `false`.** Pra-registrasi §7 mengunci di muka: tidak ada sel yang lolos →
  varian dipasang **mati**. Saya menahan diri menyalakannya sendiri karena itulah yang saya janjikan
  sebelum melihat hasil, dan karena `jangan-tambah-aturan-dulu.md` melarang menambah kartu baru sebelum
  hasil uji terlihat — hasilnya sekarang terlihat, dan negatif.
  **Menyalakannya satu baris:** `klanElit.aktif = true`.
  Perlu diketahui sebelum menyalakan: pada `k = 3`, `W = 60` (default pra-registrasi) data 14 hari
  menghasilkan **NOL** sinyal, jadi menyalakannya praktis tidak melakukan apa-apa. Menurunkannya ke
  `k = 2` memberi ≈1,7 sinyal/hari, tetapi justru konfigurasi itulah yang diuji **−$71 per $38/posisi**.
* `klanElit.lolosUji = false` → setiap kartu membawa peringatan eksplisit *"Sinyal ini BELUM lolos uji
  backtest — pantau, jangan dianggap rekomendasi"*.
* `klanElit.handleTambahan` = unipcs, 0xcryptosaiyan, bjornXBT, Hands, itszerocap, AFoolOne — dipantau
  ke depan meski empat di antaranya belum terliput data.
* `/klan` di Telegram: profil klan, konfluensi 24 jam, token yang masih dipegang ≥2 anggota (CA penuh),
  posisi paper KE, side wallet. `/klan tambah|hapus <handle>` menyunting daftar tambahan.
* `src2/alat/uji-klan-elit.ts` — 17 pernyataan sintetis (jendela, satu handle = satu suara, umur token,
  sell tidak memicu, satu pemicu per token); semua lulus, `tsc --strict` bersih.

## 6. Lubang data yang jujur harus disebut

1. **Keanggotaan klan tanpa stempel waktu** — `sumber_china` alliance ditarik sekali (11 Sep). Seseorang
   bisa masuk klan *sesudah* trade bagusnya; ini look-ahead struktural pada keanggotaan yang tidak bisa
   dihilangkan dengan data sekarang.
2. **Event = apa yang fomo siarkan**, bukan seluruh trade orang itu. Beli yang tidak disiarkan tidak
   terlihat, sehingga konfluensi sesungguhnya bisa lebih sering daripada yang terukur di sini.
3. **Cakupan handle timpang** — 4 dari 6 handle yang pemilik sebut tidak punya event sama sekali.
4. **Jejak pendanaan side wallet tidak dijalankan** (kuota habis + aturan izin). Perlu keputusan pemilik.
5. **Semua PnL bersyarat pada token yang kebetulan kita pantau** (`token_snapshots`), jadi bias seleksi
   melekat pada seluruh angka backtest.

## 7. Pertanyaan untuk pemilik

1. **Nama klan.** "Elit Global" tidak ada di cermin kita. Apakah yang Anda maksud **Fantom Troupe**
   (klan unipcs, PnL tertinggi), atau klan lain dari 15 yang terdaftar? Sebut namanya dan seluruh riset
   ini bisa diulang atasnya dalam satu perintah (`klanElit.namaKlan`).
2. **Izin jejak pendanaan.** Untuk memastikan 31 kandidat itu benar-benar side wallet (bukan pengikut
   cepat), saya perlu `eth_getLogs` Transfer 30 hari atas ±10 alamat. Kuota Alchemy/Bitquery habis —
   perlu izin Anda dan/atau kunci RPC berbayar.
3. **Arah berikutnya.** Riset ini menutup dua jalan sekaligus: konfluensi klan **dan** penyalinan
   per-handle (0 dari 13 lolos, termasuk unipcs). Saya tidak punya kandidat positif untuk diusulkan dari
   data klan. Menurut saya langkah paling berguna berikutnya bukan mencari trader lain untuk disalin,
   melainkan menjawab **mengapa** exit kita menghancurkan hit rate 37–39 %: xfilesboy memegang 6,9 menit
   dan thenightowl888 23,7 menit, sementara exit uji kita memakai time-stop 60 menit dan TP +50 %.
   Boleh saya jalankan satu riset pendek yang **mencocokkan exit dengan lama pegang wallet yang ditiru**
   (mis. time-stop 10/25 mnt, TP +20/+30 %) sebelum kita menyimpulkan wallet-wallet ini tidak berguna?

---

# §TAMBAHAN A — Riset KX: exit dicocokkan dengan lama pegang wallet

Pra-registrasi: `RANCANGAN-KLAN.md` §TAMBAHAN (komit **bf99cf9**, ditulis SEBELUM hasil).
Alat: `src2/alat/bt-klan-exit.ts`. Angka mentah: `hasil-klan-exit.json`.

**Pertanyaan.** KE menguji 13 handle dengan exit **seragam** dan semuanya gagal. Tetapi lama pegang mereka
berbeda 160× (xfilesboy 6,9 mnt vs traderpow 1.426 mnt). H3: bila exit dicocokkan dengan horizon wallet
yang ditiru, sebagian jadi layak ditiru.

**VONIS: H3 DITOLAK — 0 dari 56 sel lolos.** Mencocokkan exit dengan lama pegang **tidak menyelamatkan
satu pun** wallet.

| handle | T (med pegang) | pemicu | X1 $38 | tanpaTerbaik | stres | kalah acak dari |
|---|---|---|---|---|---|---|
| **ineedtowin** | 17,2 mnt | 24 | **+246,7** | +119,8 | +32,7 | **200/200** ✋ |
| thenightowl888 | 23,7 mnt | 115 | +80,4 | **−184,2** | −657,7 | 198/200 |
| traderpow | 1.425,6 mnt | 8 | −42,9 | −37,8 | −75,8 | 0/200 |
| pedrigavifrenki | 413,5 mnt | 17 | −66,0 | −81,7 | −100,4 | 60/200 |
| ndf_sonar_trade | 1.314,1 mnt | 16 | −63,0 | −76,2 | −114,2 | 6/200 |
| rowdy | 1.107,1 mnt | 21 | −169,0 | −167,0 | −271,7 | 0/200 |
| **xfilesboy** | 6,9 mnt | 70 | **−274,7** | −346,4 | −693,0 | **0/200** |

Tiga hal yang dijawab tegas:

1. **Hipotesis "exit kita alat yang salah" tidak bertahan.** xfilesboy diuji pada median lama pegangnya
   **sendiri** (6,88 menit) dan hasilnya −$274,7 — lebih buruk daripada exit seragam KE (−$248), dan kalah
   dari momen acak di **200 dari 200 seed**. Memberi dia 0,5× dan 1,5× horizonnya juga tidak menolong
   (−$174 dan −$210). Jadi yang rugi bukan exit-nya; yang rugi adalah **masuk 45 detik sesudah dia**.
2. **thenightowl888 total +$80,4 tetapi tanpaTerbaik −$184,2** — seluruh angka positif berasal dari satu
   trade; stres −$657,7. Ini persis pola yang gerbang `evaluasi` dibuat untuk menangkap.
3. **ineedtowin satu-satunya yang positif DAN mengalahkan kontrol di 200/200 seed** (+$246,7, stres masih
   +$32,7). Tetapi **n hanya 13**, paruh 1 = 0, dan **satu hari menyumbang 75 % untung** → belum bernilai.
   Ia dicatat sebagai satu-satunya kandidat hidup, bukan sebagai temuan.

## A.1 Uji pecah-waktu — penawar kebocoran yang saya janjikan di muka

`T` di tabel atas berasal dari jendela yang sama dengan yang di-backtest (kebocoran in-sample; diakui di
pra-registrasi §T.6). Penawarnya: hitung `T` **hanya dari paruh 1**, terapkan pada sinyal **paruh 2 saja**.

| handle | T dari paruh 1 | n | total $38 | acak | kalah acak dari |
|---|---|---|---|---|---|
| thenightowl888 | 9,2 mnt | 57/104 | **−69,9** | −129,8 | 174/200 |
| xfilesboy | 9,6 mnt | 37/62 | **−254,1** | −63,5 | **0/200** |
| pedrigavifrenki | 185,8 mnt | 9/16 | −66,8 | −47,8 | 18/200 |
| rowdy | 119,1 mnt | 10/14 | −90,2 | −0,2 | **0/200** |
| ndf_sonar_trade | 22,8 mnt | 7/15 | −61,3 | −16,3 | **0/200** |

**Kelimanya negatif di luar sampel**, dan tiga di antaranya kalah dari momen acak di 200/200 seed.
ineedtowin dan traderpow tidak muncul di tabel ini karena paruh 1 mereka tidak punya cukup pasangan
beli-jual untuk menghitung `T` — yang dengan sendirinya menandakan betapa tipis datanya.

**Catatan jujur tentang kolom "exit tetangga"**: karena `tp1` sengaja dibuat mustahil (1e9), tetangga ke-3
`tetanggaDari()` berubah menjadi `tp1 = 100` dan sesungguhnya menguji strategi **lain**. Ini sudah ditulis
di pra-registrasi §T.3 sebelum hasil dilihat, dan tidak dipakai untuk memperbaiki penilaian sel mana pun.

**Biaya per tier tidak menjadi lever di sini**, persis seperti ditulis di muka: ketujuh handle dominan
Robinhood, dan kurva quote per tier hanya ada untuk Solana → hampir semua sinyal memakai
`FEE_DEFAULT.robinhood`.

---

# §TAMBAHAN B — Klan yang BENAR: "Elit Global"

Pemilik mengoreksi §0: klan yang dia maksud memang bernama **"Elit Global"** — Fomo peringkat **#88**,
**18 anggota**, profit 24 jam **+$10.085,09**; anggota teratas hari itu **bjorn (=bjornXBT) +$9.184,96**,
**Friday7th +$611,05**, **MunchMunch_FOMO +$221,60**, **ippo +$206,66**. Jadi proksi Fantom Troupe di §0
memang **salah klan** — dan `unipcs` yang saya kira "handle klan itu" sebenarnya anggota **Fantom Troupe**,
bukan Elit Global.

## B.1 Mencari daftar 18 anggota — dan mengapa hanya 4 yang terverifikasi

| sumber | hasil |
|---|---|
| `sumber_china` jenis=`alliance` (produksi) | **tidak ada** "Elit Global"; hanya 15 klan |
| `985monitor.xyz/fomo-leaderboards.json` (ditarik penuh, 115 KB) | **15 aliansi saja** (Fantom Troupe #1 … Milkers #15). Cermin ini hanya memuat **papan atas**; klan peringkat #88 memang di luar jangkauannya. Tidak satu pun dari 9 handle target muncul di seluruh berkas. |
| `fomo.family/api/*`, `api.fomo.family/*` | semua mengembalikan **shell SPA** (HTTP 200, HTML yang sama) — tidak ada JSON klan publik tanpa login |
| WebSearch "Elit Global fomo clan" | tidak ada hasil relevan |
| `fomoscan.sh/<handle>` | **berhasil untuk alamat**, tetapi halaman fomoscan **tidak menampilkan klan maupun daftar anggota** |

**Kesimpulan: daftar 18 anggota tidak dapat diperoleh tanpa login ke aplikasi Fomo.** Yang terverifikasi
hanyalah **4 anggota** yang pemilik sendiri baca dari halaman klan. Lima handle sisanya adalah daftar
pantauan pemilik dari perintah sebelumnya dan **keanggotaannya di Elit Global belum terbukti** — satu di
antaranya (`unipcs`) malah terbukti anggota klan LAIN.

| handle | status keanggotaan | alamat EVM (kontrak) | alamat Solana |
|---|---|---|---|
| **bjornXBT** ("bjorn") | ✅ anggota terverifikasi | `0xecc0c56dc499d4b8df20907a4052b9af6631a390` | `8KeJ4BRodS3MNUqa5b3i3tL5iCMVnVQ8sMASyMu5uecE` |
| **Friday7th** | ✅ anggota terverifikasi | — (tidak ada di fomoscan) | `7RJgsHFqSNMimrsq7UBpBhawF4NvXKKoEmTs1iWzjdnF` |
| **MunchMunch_FOMO** | ✅ anggota terverifikasi | **fomoscan 404** (7 ejaan dicoba) | — |
| **ippo** | ✅ anggota terverifikasi | **fomoscan 404** (3 ejaan dicoba) | — |
| 0xcryptosaiyan | ❔ belum terbukti anggota | `0x448479536078083d407a37f03863349d4e124268` | `FzC6aPQcrxgf9UmGrULSbeNc3aGo2YFXXPQoA7VuT9ds` |
| Hands | ❔ belum terbukti anggota | — | `HeiF98juuaCVxu2xGqjsQjRYW7keMXMQMpT2UgEHXHLR` |
| itszerocap | ❔ belum terbukti anggota | `0xa84c8edd70243399897eb3404623126a7256e1f8` | `CgJRMEFwdTqyuYdemKXiA85i3xMPDbA7yySjMpTr6QsF` |
| AFoolOne | ❔ belum terbukti anggota | `0xdae46d850edf73071668bc72fdb7faa912637fad` | `73DbKtGybFN3ZEi9u9MviargsNRbM4o4J5hgjmxRREnB` |
| unipcs | ❌ **anggota Fantom Troupe**, bukan Elit Global | (lihat §1) | (lihat §1) |

**18 baris** diimpor ke `fomo_wallet` (`verifikasi:"fomoscan"`, EVM didaftarkan untuk robinhood/bsc/base,
Solana terpisah). Jeda fomoscan ≥ 2,5 dtk dipatuhi.

## B.2 Mengapa analisis KE **tidak bisa** diulang untuk klan ini

| handle | `kol_fomo_events` | `sumber_china` | `kol_alert` | `rh_tape` | `wb_tape` | `fomo_wallet_tx` |
|---|---|---|---|---|---|---|
| bjornXBT | **0** | 0 | 0 | **0** | 0 | 0 |
| Friday7th | **0** | 0 | 0 | — | 0 | 0 |
| MunchMunch_FOMO | **0** | 0 | 0 | — | — | 0 |
| ippo | **0** | 0 | 0 | — | — | 0 |
| 0xcryptosaiyan | **0** | 0 | 0 | **0** | 0 | 0 |
| Hands | **0** | 0 | 0 | — | 0 | 0 |
| itszerocap | 6 | 0 | 0 | 0 | **20 (10 token)** | 0 |
| AFoolOne | 1 | 0 | 0 | 0 | **6 (2 token)** | 0 |

**Enam dari delapan handle punya NOL baris di setiap sumber data kita.** Anggota yang pemilik sebut paling
untung — bjorn, +$9.184,96 dalam 24 jam — **tidak punya satu baris pun** di mana pun. Karena itu:

> **Konfluensi klan, uji tiru, posisi sekarang, dan deteksi side wallet berbasis tape TIDAK DAPAT dihitung
> untuk Elit Global.** Bukan "hasilnya nol" — melainkan **tidak ada bahan untuk dihitung sama sekali**.
> Mengulang §2–§4 untuk klan ini sekarang hanya akan menghasilkan tabel kosong yang terlihat seperti
> analisis. Saya tidak membuat tabel seperti itu.

Ini **bukan** berarti mereka tidak berdagang. Artinya umpan kita (copyfomo, 985monitor, `rh_tape` 147
wallet, `wb_tape`) **tidak meliput mereka** — `rh_tape` khususnya hanya lubang kunci 147 wallet dari
seluruh chain Robinhood.

## B.3 Temuan on-chain yang nyata: **alamat mereka adalah KONTRAK, bukan EOA**

Izin pemilik dipakai untuk pemeriksaan on-chain (RPC publik; **Alchemy tidak disentuh**):

| handle | Robinhood nonce | BSC nonce | Base nonce | saldo native | jenis akun |
|---|---|---|---|---|---|
| bjornXBT | **11** | 1 | 1 | 0 | **kontrak** |
| 0xcryptosaiyan | 1 | 1 | 1 | 0 | **kontrak** |
| itszerocap | 1 | 1 | 1 | 0 | **kontrak** |
| AFoolOne | 4 | 0 | 1 | 0 | **kontrak** (BSC: belum ada) |

Dua akibat penting:

1. **bjornXBT hidup di chain Robinhood** (nonce 11) — jadi ketiadaannya di `rh_tape` benar-benar soal
   **cakupan kita**, bukan soal dia tidak berdagang. Ini mengonfirmasi angka +$9.184,96 yang pemilik lihat.
2. **Semua alamat ini smart-contract wallet** (dompet bawaan Fomo/account abstraction), saldo native nol.
   Itu mengubah arti "side wallet": dompet semacam ini dibuat oleh **factory yang sama** untuk setiap
   pengguna dan dioperasikan lewat bundler/paymaster, sehingga "didanai oleh alamat X" **tidak lagi
   menandakan hubungan pribadi** — seluruh pengguna Fomo akan berbagi pendana yang sama. Penyaring
   "infrastruktur bersama" karena itu menjadi **wajib, bukan opsional**, dan kesimpulan kepemilikan
   bersama dari jejak pendanaan pada dompet kontrak **jauh lebih lemah** daripada pada EOA biasa.
   BSC dan Base dilewati dari jejak pendanaan karena nonce ≤ 1 di sana = hanya penyebaran kontrak.

## B.4 Jejak pendanaan on-chain — **nol side wallet pribadi**

Izin pemilik dipakai: `eth_getLogs` Transfer **30 hari** (blok 39.466.091 → 65.386.091), chunk 1 juta blok,
jeda 600 ms, 429 dihormati, **RPC publik Robinhood saja — Alchemy tidak disentuh**. 239 request.
Angka mentah: `docs/riset/hasil-klan-pendanaan.json`.

**Batas yang harus dibaca lebih dulu:** dari 52 chunk per alamat, **14–20 gagal** (RPC "log query timed
out" pada rentang lama). Cakupan efektif **62–73 %** jendela 30 hari. Jadi ini **batas bawah** — pasangan
yang tidak terlihat belum tentu tidak ada.

| lawan transaksi | muncul pada | arah | volume |
|---|---|---|---|
| **`0xb92fe925dc43a0ecde6c8b1a2709c170ec4fff4f`** | **keempat anggota** | masuk **dan** keluar | bjornXBT 23↓/29↑ · AFoolOne 144↓/78↑ · 0xcryptosaiyan 49↓/18↑ · itszerocap 235↓/137↑, sampai **93 token** |
| `0x0000…0000` (alamat nol) | 3 anggota | masuk | mint/burn |
| `0xc93ef1f0f34778a0c80ce33859fbfe2fce9af93e` | bjornXBT, itszerocap | masuk | 4 tx / 1 token |
| `0xc2f799ff3c16dbe4801a8bf9c9b47177bcfd2479` | AFoolOne, itszerocap | masuk | 10 tx / 10 token |
| `0x7bfb183a67279a603bed465cb50b0cb1d15c6908` | AFoolOne, 0xcryptosaiyan | masuk | 1 tx / 1 token |

**Hasil: tidak ada side wallet pribadi yang ditemukan.** Satu alamat —
`0xb92fe925dc43a0ecde6c8b1a2709c170ec4fff4f` — adalah lawan transaksi **setiap** anggota, di **kedua
arah**, pada puluhan token berbeda. Itu bukan "dompet cadangan seseorang"; itu **router/penyelesaian Fomo
yang dipakai bersama**, persis kategori yang penyaring "infrastruktur bersama" di §3 dibuat untuk membuang.
Alamat nol adalah mint/burn. Tiga sisanya dipakai dua anggota sekaligus dengan volume sangat kecil —
kandidat router/agregator, bukan bukti kepemilikan bersama.

Sesudah infrastruktur dibuang, yang tersisa untuk tiap anggota hanyalah lawan **sekali-dua kali pada satu
token** — tidak ada pasangan berulang yang bisa disebut side wallet. Pada itszerocap ada beberapa lawan
ber-frekuensi tinggi tetapi **satu token saja** (`0x778e344d…` 285 tx/1 token, `0x4285d6c1…` 131 tx/1
token, `0x067292a5…` 67 tx/1 token) — pola khas **kontrak pool/pair** token itu, bukan dompet orang.

**Jadi dugaan pemilik "mungkin mereka punya side wallet yang perlu dideteksi" tidak didukung bukti
on-chain untuk Elit Global.** Dan sebagaimana diperingatkan di §B.3, pada dompet **kontrak** lahiran satu
factory, jejak pendanaan memang tidak mampu memisahkan "dompet kedua orang yang sama" dari "pengguna lain
di platform yang sama" — sehingga hasil nol di sini adalah **nol yang lemah**, bukan bantahan kuat.

Ini juga menutup pertanyaan §3.1 dari sisi lain: 31 "kandidat side wallet" Fantom Troupe yang ditemukan
lewat co-buy **tidak** memperoleh dukungan pendanaan, dan detektor "side wallet keluar" tetap tanpa daya
prediksi (n = 10, +30/+60 mnt identik acak).
