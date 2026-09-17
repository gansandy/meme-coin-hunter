# Roster KOL — daftar influencer kripto yang valid (dan buktinya)

**Perintah pemilik (17 Sep 2026):** *"influencer-influencer kripto yang valid kamu harus punya Twitter-nya."*
Tambahan: *"tidak selalu berminggu-minggu seperti ARGUS; di proyek harian pun ada — beda mcap beda proyek;
banyak yang lain seperti Jewawut."*

Ini bukan daftar orang hebat: isinya daftar **siapa yang punya akun X yang bisa kita baca**, dan **seberapa
jauh kita sudah bisa menilai call-nya**.

* **17 Sep (§1–§7):** 0 handle valid — dari 67 posting ber-token hanya 8 cocok dengan tabel `tokens` dan 6 punya
  jalur harga, jadi tidak ada satu pun yang mencapai ambang 5 call. Itu kekurangan DATA, bukan vonis atas
  orang-orangnya.
* **18 Sep pagi (§8):** celah itu ditutup (resolusi sebutan + isi-mundur harga). **Call terverifikasi 6 → 30, dan
  @lordjewawut menjadi handle `valid` pertama** dengan 18 call, 0 % rug, 3/3 zona tersentuh.
* **18 Sep siang (§9) — ANGKA §8.3 DITARIK.** Asisten PM menemukan tiga cacat penghitungan (censoring dihitung
  sebagai kegagalan, horizon bulanan diukur di 7 hari, horizon ditentukan dari hasil yang sedang dinilai =
  hindsight). Sesudah diperbaiki: **tidak ada handle `valid`**, @lordjewawut kembali ke `belum` dengan 0 dari 18
  call yang jendela terpanjangnya sudah lewat. **Baca §9 sebelum memakai angka mana pun di §8.3.**

* Tabel `kol_roster` (migrasi `076_kol_roster.sql` + `081_kol_roster_maturitas.sql`) · Modul `src2/belajar/kolRoster.ts` · Perintah `/kol`
* Uji sintetis: `npx tsx src2/alat/uji-kol-roster.ts` — 140 pemeriksaan · `npx tsx src2/alat/uji-kol-call.ts` — 93 pemeriksaan
* Resolusi sebutan & isi-mundur harga (18 Sep): `src2/belajar/hargaBackfill.ts`, migrasi `077_harga_backfill.sql`, alat `src2/alat/resolusi-sebutan-kol.ts` → §8
* Parser call dipinjam dari `src2/belajar/kolCall.ts` (pelaksana lain) — **tidak ada parser kedua** di repo.
  Kartu 📣 tetap milik `kolCall`; roster hanya menyediakan `handleValid()` dan `labelJenisMain()`.

---

## 1. Aturan main

**Validasi = rekam jejak call, bukan follower.** `kol_fomo.followers` tersedia (unipcs 650 rb, DumbCrayonEater
547 rb) dan **tidak dipakai sama sekali**. Yang dihitung:

> **Dua baris di tabel ini sudah usang sejak 18 Sep siang** (horizon & hit di horizon sendiri). Definisi yang
> berlaku ada di **§9.1**; yang di bawah dibiarkan supaya jejak perubahannya terbaca.

| ukuran | definisi |
|---|---|
| **n call** | posting X yang menyebut CA (atau ticker yang cocok **persis satu** token yang kita kenal) **dan** punya harga acuan di detik posting. Tanpa harga acuan → posting dibuang, bukan dihitung nol. |
| ~~**horizon**~~ *(usang)* | median jam dari posting ke puncak: **harian** ≤24 j · **mingguan** ≤7 hari · **bulanan** >7 hari. Butuh ≥3 call yang sudah matang (≥48 jam tindak lanjut), kalau tidak → `null`. **→ diganti §9.1: hindsight.** |
| ~~**hit di horizon sendiri**~~ *(usang)* | bagian call ≥2× **diukur pada horizonnya**: KOL harian pada 24 jam, KOL mingguan/bulanan pada 7 hari. **→ diganti §9.1: bulanan diukur 30 hari, penyebutnya call matang.** |
| **tier mcap** | median mcap saat ia memposting: mikro <$100k · kecil $100k–1 jt · menengah $1–10 jt · besar >$10 jt |
| **dd setelah zona** | median penurunan **lanjutan** sesudah zonanya tersentuh — seberapa dalam yang harus ditahan kalau kita masuk di zonanya |
| **rug 7 h** | bagian call yang dasar 7 harinya ≤ −90 % |
| **alert copyfomo** | **KOLOM TERPISAH.** Hit ≥1,8×/24 j dari `kol_alert`. Tidak pernah dicampur ke skor call. |

**Kenapa horizon dipisah.** Menilai KOL harian dengan jendela 7 hari membuat call apa pun terlihat kena (puncak
akhirnya lewat juga); menilai KOL mingguan dengan 24 jam membuang tesis yang memang belum jatuh tempo. ARGUS
berminggu-minggu, tapi pemilik benar: proyek harian juga ada, dan keduanya tidak boleh diukur dengan penggaris
yang sama. Uji H di `uji-kol-roster.ts` memaksa aturan ini: satu KOL sintetis yang 24 jam pertamanya **nol**
tetapi puncaknya di hari ke-4 divonis **valid**, bukan ditolak.

**Vonis:** `valid` butuh ≥5 call **matang di horizonnya** (sejak 18 Sep siang — bukan lagi ≥5 call apa pun)
**dan** ≥30 % di antaranya ≥2× **di horizonnya** **dan** rug ≤50 %. Di bawah itu → **`belum`** (belum dinilai
ATAU belum jatuh tempo — dua hal berbeda, keduanya dicetak di alasannya). `ditolak` hanya untuk sebab yang tidak
bergantung ukuran sampel: handle dibuang pemilik (`uji.handleBlokir`), rug mayoritas dari ≥5 call matang, atau
hit rendah dari ≥5 call yang sudah **matang penuh 30 hari** (§9.1).

---

## 2. Dari mana handle X-nya datang

**986 kandidat** dari DB produksi (17 Sep 2026, 23:45 WIB), tanpa login dan tanpa X API berbayar:

| sumber | jumlah | catatan |
|---|---:|---|
| `leaderboard` (`kol_fomo` Elit Global + `sumber_china` 985monitor) | 871 | papan publik; sebagian besar belum pernah kita baca |
| `fomo` (`fomo_wallet` + kv `trader_inti`) | 173 | punya alamat wallet terverifikasi |
| `x_sebut` (penulis timeline terbaca + di-mention ≥2× dalam 48 jam) | 96 | |
| `pemilik` (disebut langsung) | 10 | lordjewawut, magersih, socratesxbt, TalonXBT, alytcihuy, Andri_Snnn, yizhuosol, minarafun, arc, minara |

(jumlahnya melebihi 986 karena satu handle bisa datang dari beberapa sumber)

### Temuan: handle Fomo **adalah** handle X

59 halaman publik `fomoscan.sh/<handle>` ditarik (jeda 2,1 dtk, batas ≤60). 58 profil ada. Hanya **5** yang
menautkan X secara publik (field `twitter`) — dan **kelimanya identik dengan handle Fomo-nya**:

| handle Fomo | tautan X di fomoscan |
|---|---|
| 0xnobi | x.com/0xnobi |
| frankdegods | x.com/frankdegods |
| solswizzle | x.com/SolSwizzle |
| pointfarmcap | x.com/pointfarmcap |
| pasterniq | x.com/Pasterniq |

Jadi memakai handle Fomo sebagai dugaan handle X itu **sah**, tapi tetap dugaan sampai ada buktinya. Sejak
18 Sep siang roster memisahkan dua hal yang dulu dicampur di `x_terkonfirmasi` (§9.1): **`x_ada`** = timeline
X-nya pernah kita baca, **`identitas_verif`** = ada tautan lintas-platform eksplisit yang membuktikan handle
Fomo dan handle X itu orang yang sama. Lima baris di tabel atas adalah SATU-SATUNYA identitas yang terbukti;
981 sisanya dugaan.

**Yang belum bisa dibuktikan punya X:** dari 986 kandidat, hanya **77 timeline** pernah benar-benar terbaca,
plus 5 tautan fomoscan → **≈904 kandidat (92 %) belum punya akun X terkonfirmasi**. Mayoritasnya nama leaderboard
985monitor yang belum pernah kita coba baca sama sekali.

---

## 3. Kenapa nol handle valid: data call-nya belum ada

`x_sebut` baru menyala 17 Sep 2026. Isi 14 hari terakhir:

| tahap | jumlah | hilang di mana |
|---|---:|---|
| posting terbaca | 326 | |
| memuat ticker/CA | 67 | 259 posting adalah obrolan biasa |
| **cocok dengan token yang kita kenal** | **8** | **59 posting hilang di sini** — token yang mereka sebut tidak ada di tabel `tokens` |
| punya jalur harga (terverifikasi) | 6 | 2 hilang karena tak ada snapshot harga di detik posting |

Handle dengan posting ber-token terbanyak: **@lordjewawut — 24 posting, 2 cocok token kita, 1 bisa dinilai.**
Itu bukan soal dia; itu soal semesta token kita.

**Penyempitan terbesar bukan Nitter, melainkan cakupan `tokens`.** Selama KOL menyebut token yang tidak pernah
masuk semesta kita, call-nya tidak akan pernah terverifikasi, dan **horizon maupun tier mcap juga tidak bisa
dihitung** (keduanya butuh jalur harga). Semua kolom horizon/tier di tabel §6 karena itu masih `–`.

---

## 4. Kandidat berpola "narasi + zona + tahan" (seperti Jewawut)

Diukur dari 324 posting × 77 handle, 14 hari. `r` = posting berangka-skala **dan** berkata rencana
("nunggu di 3.5m - 2m"), `t` = kata tahan/hold/sabar, `n` = kata narasi/tesis/katalis. Bahasa ID = ≥30 % posting
memuat kata Indonesia.

| # | handle | bahasa | posting | ber-token | r / t / n | skor pola | status roster |
|---|---|---|---:|---:|---|---:|---|
| 1 | **@lordjewawut** | ID | 125 | 22 | **4 / 2 / 6** | **44** | belum (1 call terverifikasi) |
| 2 | @eagle_0x | EN | 9 | 4 | 0 / 2 / 3 | 11 | belum (0 call) |
| 3 | @chubbi230 | EN | 11 | 6 | 0 / 1 / 0 | 8 | belum (0 call) |
| 4 | @FartmanSacks | EN | 16 | 3 | 0 / 2 / 0 | 7 | belum (0 call) |
| 5 | @econoar | EN | 14 | 2 | 0 / 1 / 0 | 4 | belum (0 call) |
| 6 | @xjz | EN | 1 | 1 | 1 / 0 / 0 | 4 | belum (0 call) |
| 7 | @bluntz_capital | EN | 6 | 3 | 0 / 0 / 0 | 3 | belum (0 call) |
| 8 | @magersih | **ID** | 6 | 1 | 0 / 0 / 2 | 3 | belum (0 call) |
| 9 | @RugDalio | EN | 12 | 1 | 0 / 1 / 0 | 3 | belum (1 call terverifikasi) |
| 10 | @0xAvast | EN | 9 | 1 | 0 / 0 / 2 | 3 | belum (0 call), alert 6 / 50 % |
| 11 | @aki11a | EN | 2 | 1 | 0 / 0 / 2 | 3 | belum (0 call) |
| 12 | @DegenToDisciple | EN | 9 | 1 | 0 / 0 / 1 | 2 | belum (1 call terverifikasi) |
| 13 | @socratesxbt | ? | – | – | – | – | belum — timeline X belum terbaca |
| 14 | @TalonXBT | ? | – | – | – | – | belum — timeline X belum terbaca |
| 15 | @alytcihuy | ? | – | – | – | – | belum — timeline X belum terbaca |
| 16 | @Andri_Snnn | ? | – | – | – | – | belum — timeline X belum terbaca, di-mention 2× dalam 48 j |

**Kesimpulan jujur: pola Jewawut nyaris tidak ada di kohort yang sekarang kita baca.** Dari 77 handle, hanya
**dua** berbahasa Indonesia (lordjewawut, magersih), dan hanya lordjewawut yang benar-benar menulis rencana
berzona. Sisa kohort adalah trader satu baris ("aping $X") — itu jenis main yang berbeda, bukan jenis yang
pemilik cari. Enam handle sebutan pemilik (socratesxbt, TalonXBT, alytcihuy, Andri_Snnn, yizhuosol, minarafun,
minara) **belum pernah berhasil dibaca sama sekali** — mereka baru masuk daftar pantau malam ini, jadi barisnya
masih kosong, bukan nol.

### Satu handle sudah punya jawabannya: Jewawut = **bulanan**

Pelaksana lain membangun arsip terpisah untuk handle yang sama (`docs/riset/rekam-jejak-jewawut.md`, tabel
`kol_call`, 261 posting 5 Agt – 17 Sep). Angkanya menjawab persis pertanyaan horizon yang pemilik ajukan:
**8 dari 9 zona yang ia sebut tersentuh, 0 rug/−90 % dalam 7 hari, hanya 3 dari 8 episode ≥2× dalam 7 hari
(median puncak 7 hari 1,2×), tetapi 6 dari 8 akhirnya ≥2× setelah 19–23 hari dengan drawdown median −47 %.**

Itu adalah bukti langsung bahwa **menilai Jewawut dengan jendela 7 hari akan menjatuhkannya secara keliru**
(3/8 = 38 %, nyaris di ambang) padahal di horizonnya sendiri ia 6/8 = 75 %. Roster memakai aturan yang sama:
begitu ≥3 call-nya matang, `horizon` akan terbaca `bulanan` dan `hitHorizon` diukur di jendela panjang, bukan
di 24 jam. Drawdown −47 % itu juga yang akan muncul di kolom `dd_med` — angka yang menentukan apakah pemilik
sanggup menahan posisi di zona yang ia sebut.

Arsip `kol_call` dan roster ini **tidak boleh digabung skornya**: `kol_call` adalah arsip mendalam satu orang
(termasuk posting yang tidak punya harga di DB kita, diverifikasi terpisah lewat Bitquery), roster adalah
perbandingan lintas handle dari satu jalur data yang sama. Menggabungkannya akan membandingkan apel Bitquery
dengan jeruk `token_snapshots`.

---

## 5. Kolom terpisah: alert copyfomo (hit ≥1,8× / 24 jam)

Ini **bukan** nilai call; ini kualitas beli yang dilaporkan copyfomo. Contoh 329 pasangan handle×token pertama
dari 3.817 alert beli 7 hari (dipotong batas CPU 200 dtk di server 1 core — sampel condong ke awal jendela,
jadi indikasi, bukan papan skor final):

| handle | n alert dinilai | ≥1,8× dalam 24 j |
|---|---:|---:|
| resellcalendar | 15 | 53 % |
| picadura | 20 | 50 % |
| 0xAvast | 6 | 50 % |
| frankdegods | 21 | 43 % |
| Binkieee | 14 | 43 % |
| NotARandomUser | 12 | 42 % |
| rodotfun *(dibuang pemilik — `uji.handleBlokir`)* | 15 | 33 % |
| spicyperuvian_ | 9 | 33 % |
| m0f0 | 10 | 30 % |
| fullpinkyak | 7 | 29 % |

Jangan salah baca: **picadura 50 %** di sini sementara audit 14 Sep memblokirnya di Robinhood (0/4 live). Angka
alert dan hasil live kita bukan hal yang sama — sebab itulah kolomnya dipisah.

---

## 6. Biaya & batas yang dipasang

* **fomoscan:** ≤60 halaman per jalan, jeda 2,1 dtk, tanpa login. Alat manual, bukan job.
* **Nitter:** `xSebut.handle` di server dinaikkan **40 → 87 handle**, `maksHandle` **31 → 87**.
  Beban: **87 permintaan per 5 menit** (≈17/mnt) dengan jeda 2 dtk, dibagi ke 3 instance → ≈6 permintaan/menit
  per instance. Satu tick memakan ≈174 dtk dari jendela 300 dtk.
* **CPU server (1 core):** satu pasangan handle×token alert butuh ≈0,6 dtk (ukur langsung 17 Sep).
  14 hari penuh ≈40 menit CPU → dibatasi `maksAlertPasangan` = 300 pasangan **terbaru**, dan job harian memakai
  `hitAlertPelan()` yang melepas event loop tiap 20 pasangan. Tanpa batas ini job roster akan membekukan bot,
  persis seperti kasus indeks `lower()` 11 Sep.
  Jalur harga rinci (deret waktu, untuk horizon) hanya dipanggil untuk posting yang **sudah** cocok token —
  8 dari 326 posting di produksi — jadi biaya sebenarnya kecil.
* Backup config server dibuat sebelum patch, `chmod 600`, **bot tidak di-restart**.
  Batas skema `xSebut.maksHandle` (60 → 200) ikut ditambal di `src2/config.ts` server supaya restart pagi tidak
  menabrak validasi zod seandainya modul ini belum ter-deploy.

---

## 7. Roster (87 handle yang dipantau)

Semua berstatus **belum dinilai**. `belum (X?)` = handle ada di sumber kita tapi timeline X-nya belum pernah
terbaca sekali pun — inilah yang paling dulu berubah setelah restart pagi. Kolom `horizon` dan `tier mcap` masih
kosong untuk semua: keduanya butuh ≥3 call matang, dan call terverifikasi maksimum saat ini adalah 1.

| handle X | Fomo | wallet (chain fokus) | chain | horizon | tier mcap | n call | pos ber-token | ≥2×/24 j | rug 7 h | pola rencana/tahan/narasi | alert copyfomo (n / ≥1,8×) | status | alasan | sumber |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| @lordjewawut | – | – | – | – | – | 1 | 24 | 0 % | 0 % | 4r/2t/6n (ID) | – | belum | 1 call, butuh ≥5 | pemilik+x_sebut |
| @rugdalio | rugdalio | `0xaf3a73c19118409936bdea72fd975c7539f85359` | robinhood | – | – | 1 | 2 | 0 % | 0 % | 0r/1t/0n (EN) | – | belum | 1 call, butuh ≥5 | fomo+leaderboard+x_sebut |
| @degentodisciple | degentodisciple | `0x72f69d3739163780ceba2f1b464a6c3ae399e222` | robinhood | – | – | 1 | 1 | 0 % | 0 % | 0r/0t/1n (EN) | – | belum | 1 call, butuh ≥5 | fomo+x_sebut |
| @chubbi230 | chubbi230 | `0xc55ba66cab0298b3a67e1d0bf6a1613907941b09` | robinhood | – | – | 0 | 6 | – | – | 0r/1t/0n (EN) | – | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @loganlim_x | loganlim_x | `0x8224c04a8f66557df682fd0581eb3724bd2bee07` | robinhood | – | – | 0 | 3 | – | – | 0r/0t/0n (EN) | 6 / 17 % | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @bluntz_capital | bluntz_capital | `0x551ee8420d4a1711e5f63eb47c532738940805c8` | robinhood | – | – | 0 | 3 | – | – | 0r/0t/0n (EN) | – | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @eagle_0x | eagle_0x | `0x97fd60ac5601faa1d3fa3cc2b556dc5dc2041a36` | bsc | – | – | 0 | 3 | – | – | 0r/2t/3n (EN) | – | belum | 0 call terverifikasi | fomo+x_sebut |
| @econoar | econoar | `0x1605b59dfe3c1742c815d604aab6a2faa3a5c91f` | bsc | – | – | 0 | 2 | – | – | 0r/1t/0n (EN) | – | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @fartmansacks | fartmansacks | `0x7f6e4e1e59be05dc717c8e5429154a7408609ee2` | robinhood | – | – | 0 | 2 | – | – | 0r/2t/0n (EN) | – | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @0xavast | 0xavast | `0xcc0c581613dfd4ace7c8686668427236f8bd5cc5` | bsc | – | – | 0 | 1 | – | – | 0r/0t/2n (EN) | 6 / 50 % | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @magersih | – | – | – | – | – | 0 | 1 | – | – | 0r/0t/2n (ID) | – | belum | 0 call terverifikasi | pemilik+x_sebut |
| @quanterty | quanterty | `0x0121525f755c9e7bbc525bba6672716ab46ced57` | robinhood | – | – | 0 | 1 | – | – | 0r/0t/0n (EN) | – | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @corleonefnf | corleonefnf | `0xa4b67866cd6ee4246dd79787161bf18b5dd3518e` | bsc | – | – | 0 | 1 | – | – | – | – | belum | 0 call terverifikasi | fomo+x_sebut |
| @aki11a | aki11a | `0x3740315ddb76c09c873eddb71fcf3e2802991abe` | base | – | – | 0 | 0 | – | – | 0r/0t/2n (EN) | – | belum | 0 call terverifikasi | fomo+x_sebut |
| @brrrgrrrz | brrrgrrrz | `0x8e4f5d00a5f4d7877a0f66b98fdf9d40323bc52a` | bsc | – | – | 0 | 0 | – | – | 0r/1t/0n (EN) | – | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @binkieee | binkieee | `0x157a97fbec15059bd695513a621439bbe07c7384` | robinhood | – | – | 0 | 0 | – | – | – | 14 / 43 % | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @frankdegods | frankdegods | `0x696d1265c8fc4f14797abebfae3c43ebfa9d8e28` | robinhood | – | – | 0 | 0 | – | – | – | 21 / 43 % | belum | 0 call terverifikasi | fomo+fomoscan+leaderboard+x_sebut |
| @fullpinkyak | fullpinkyak | `0x2ed589426559024110e203a05a27efb49f4ed093` | robinhood | – | – | 0 | 0 | – | – | – | 7 / 29 % | belum (X?) | timeline X belum terbaca | fomo |
| @iknowwhyy | iknowwhyy | `0x1c7a74cd8a4944aacfd61716e874e0f1bf4df38a` | bsc | – | – | 0 | 0 | – | – | – | 12 / 25 % | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @jotagezin | jotagezin | `0xc1d4b5e64473fd90bf0390a1e0b61876064fd503` | robinhood | – | – | 0 | 0 | – | – | – | 9 / 22 % | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @m0f0 | m0f0 | `0xd9f0834e7ca9b9262df3189b850ebf9514027e82` | robinhood | – | – | 0 | 0 | – | – | – | 10 / 30 % | belum (X?) | timeline X belum terbaca | fomo |
| @notarandomuser | notarandomuser | `0xc3707421e026d540ec3471c1ab0b3ac968090879` | robinhood | – | – | 0 | 0 | – | – | – | 12 / 42 % | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @pianches | pianches | `0x1ede6ed83cb8187fce376289370ec1e67ebaa840` | robinhood | – | – | 0 | 0 | – | – | – | 12 / 25 % | belum (X?) | timeline X belum terbaca | fomo |
| @picadura | picadura | `0xa37cd19f9a6fdcc323ba42fa498807b4212222f3` | robinhood | – | – | 0 | 0 | – | – | – | 20 / 50 % | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @resellcalendar | resellcalendar | `0xf7c0d9aee226b632a25b1c096d8c285ed20d55b1` | robinhood | – | – | 0 | 0 | – | – | – | 15 / 53 % | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @spicyperuvian_ | spicyperuvian_ | `0xe4321f5e50ad918b49a7841883c8476eed8448da` | robinhood | – | – | 0 | 0 | – | – | – | 9 / 33 % | belum (X?) | timeline X belum terbaca | fomo |
| @0xdetweiler | 0xdetweiler | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | leaderboard |
| @0xfalcs | 0xfalcs | `0x1cd026a1d83f8077100c9e98ccd29507a7b8844e` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @0xleo | 0xleo | `0xeb0f432beecf10dcc828fc1e36a3386caf634637` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @0xnobi | 0xnobi | `0x8afc1142f5d3ca6c55bbc8c81d0c9cdf2cce380c` | robinhood | – | – | 0 | 0 | – | – | – | – | belum | 0 call terverifikasi | fomo+fomoscan+leaderboard+x_sebut |
| @397397 | 397397 | `0xcbaea88c17888e3c7b84117bd6ebbdbf4f95b810` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @airtightfish | airtightfish | `0x7e852343bfb6fae0fde911db16c8fcdca3b43bfd` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @alytcihuy | – | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | pemilik |
| @andri_snnn | – | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | pemilik |
| @andy | andy | `0x3ecbecb8e47702249842c29cc5aed564ad1fa84b` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @arc | – | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | pemilik |
| @asta | asta | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | leaderboard |
| @aurelius0121 | aurelius0121 | `0x0c175c6a0065ee05f871a68783d2de432a1e6cbe` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @avgjoescrypto | avgjoescrypto | `0x06de9c48b1e639ed5c13ec8fbd4080a38e39f2d1` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @boosteryting | boosteryting | `0x5b30d0e72d624e0717d038a1982c88062c97de9a` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @cardinalsaint2 | cardinalsaint2 | `0xb7749bd1a4b632f54b054a15a8066fd227fc938e` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @change | change | `0x92bff72e6c943a1348aedf15d68e758e811dec64` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @cosby | cosby | `0xf1882812aacac1df9a58195dbbd2f97fe48f81f2` | base | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @dipwheeler | dipwheeler | `0x28a92ff139536c780b3d8b172e68bd2d32a666a6` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @dopaminefeenfr1 | dopaminefeenfr1 | `0xbdce13a1cadea23a61013fbfb470c7eef4ba9520` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @drillpig_ | drillpig_ | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | leaderboard |
| @dumbcrayoneater | dumbcrayoneater | `0x8f62a08537cede87d511aca6436274ab4ca080a3` | base | – | – | 0 | 0 | – | – | – | – | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @dxranteth | dxranteth | `0x5a036136290afa666f012ad6dc2ee48aef46998e` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @ether_monk | ether_monk | `0x2408ce75d217e3a70d6ca370c78c1b34d706f5a0` | bsc | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @feeeq | feeeq | `0xfdfac5700c28661646255f1c7ce137f70943e9d0` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @fmpumpguy | fmpumpguy | `0xb0e9dcce59a1526c4277168a2505993d303f6060` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @frogmanhaha | frogmanhaha | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | leaderboard |
| @insentos | insentos | `0x93c006f2051cb72168cf8c27cafe0fb2d71682c8` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @inyourwalls | inyourwalls | `0xefe9764acb00822338a80f907075c53f60a5781e` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @juicycooks | juicycooks | `0x6ed3b31b6062679868c1036d3667c44afad44d56` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @kyle | kyle | `0x39b337121494b10cffe3e581ab3281b2d62c5b08` | robinhood | – | – | 0 | 0 | – | – | – | – | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @lordarbiter | lordarbiter | `0x712b009be8006d28738fd4810ee1440e277bae03` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @lp1111 | lp1111 | `0xf76b2a36217dd793359cfcd405efc37d830f45cb` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo |
| @memekingdom | memekingdom | `0xde7c85ed0520221b7d5802753366410fc8eba6d7` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @minara | – | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | pemilik |
| @minarafun | – | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | pemilik |
| @motiyawerey | motiyawerey | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | leaderboard |
| @natan_benish | natan_benish | `0x1890e719822bc704c4f117aa4109401c2bab6f79` | robinhood | – | – | 0 | 0 | – | – | – | – | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @notanicecat69 | notanicecat69 | `0xb02208d1b27811480cf6171bccc2b7af9513cddb` | bsc | – | – | 0 | 0 | – | – | – | – | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @ogle | ogle | `0x1bcc5f67cd17e13770f199fa03bc043b0cde1143` | bsc | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @orangie | orangie | `0x0eb6f8e5c8bc7d5c920d485b7b3d52e56cdef21f` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @pasterniq | pasterniq | `0x6c1234dc73ee99934e8553ac82c4b0755f09a80a` | robinhood | – | – | 0 | 0 | – | – | – | – | belum | 0 call terverifikasi | fomo+fomoscan+leaderboard |
| @pointfarmcap | pointfarmcap | – | – | – | – | 0 | 0 | – | – | – | – | belum | 0 call terverifikasi | fomoscan+leaderboard |
| @poorgoat_ | poorgoat_ | `0x9ce0cb4a193acbce0dca3283972341aed6f3f614` | robinhood | – | – | 0 | 0 | – | – | – | – | belum | 0 call terverifikasi | fomo+leaderboard+x_sebut |
| @rasmr | rasmr | `0x2fbd041a069bb3d7099d55179169091cfeec4221` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @runecrypto_ | runecrypto_ | `0x180906a0ef400e4747eac35d4e02ffa18979e328` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @sadcrissy | sadcrissy | `0xfec1002223824973bcd7907d133b4c027beb40c0` | base | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @salem1299534 | salem1299534 | `0xb8f305f27ccc406373de0082cc06cb1d065504ea` | base | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @seravocado | seravocado | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | leaderboard |
| @smol_intern | smol_intern | `0x194db29f5bebacf3201abc9dbdda452116a3ff23` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @soby0x | soby0x | `0x0f9a7a53b36daf1f52fe7a616ea4b25c532d2fd2` | base | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo |
| @socratesxbt | – | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | pemilik |
| @solswizzle | solswizzle | `0x44fbe0006661d6d17188f1f6d42b32b5577179f7` | robinhood | – | – | 0 | 0 | – | – | – | – | belum | 0 call terverifikasi | fomo+fomoscan+leaderboard+x_sebut |
| @songz | songz | `0xd3a61ba3bd055f6aa962cc7554e117b4baf8d0a5` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @talonxbt | – | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | pemilik |
| @the__solstice | the__solstice | `0xd1c77a04b87393e98a1220532e72e8f7d0a31c5a` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @theveeman | theveeman | `0xa0670863bd5cd0d60022bab2eed78e81e1a06bce` | base | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @tjrtradez | tjrtradez | `0x7b80bf27ccfda847aef81790a7547c5e14da36ef` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @traderpow | traderpow | `0xbe38d196d1378f8388c94c3ed73c3c11632eea7e` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @unipcs | unipcs | `0x0a6ebed0155edb4b21d92ad02897a626cd90119e` | base | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @wrld_sol | wrld_sol | `0xeea1a89465e31fbd95ab99b2f81ab3b974cb674e` | robinhood | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | fomo+leaderboard |
| @yizhuosol | – | – | – | – | – | 0 | 0 | – | – | – | – | belum (X?) | timeline X belum terbaca | pemilik |
*(`n call` = call terverifikasi; `pos ber-token` = posting 14 hari yang menyebut ticker/CA, sebelum dicocokkan ke
`tokens`; `pola r/t/n` = posting rencana-berzona / kata tahan / kata narasi. Wallet ditulis penuh, dari
`fomo_wallet` pada chain dengan bukti terbanyak.)*

899 kandidat lain (leaderboard 985monitor / Elit Global) tetap tersimpan di `kol_roster` berstatus `belum` dan
**tidak** dipantau timeline-nya. Daftar pantau dipilih dengan urutan: sebutan pemilik → `trader_inti` → hit alert
copyfomo tertinggi → handle yang sudah terbukti terbaca di X. `rodotfun` dan `Rowdy` dikeluarkan (dibuang pemilik).

---

## 8. Setelah resolusi sebutan + backfill harga (18 Sep 2026)

Penyempit yang ditemukan 17 Sep — **cakupan `tokens`, bukan Nitter** — ditutup malam ini. Tiga hal dibangun:
resolusi sebutan (`kolCall.resolusiSebutan`), arsip harga isi-mundur (`harga_backfill`, migrasi 077), dan
tabel jawaban resolusi (`kol_sebut_resolusi`, migrasi 077). Angkanya dihitung ulang **di laptop** dari ekspor
baca-saja DB produksi (server 1 core, bot tidak disentuh): `npx tsx src2/alat/resolusi-sebutan-kol.ts`.
Data mentah: `docs/riset/hasil-resolusi-sebutan.json`.

### 8.1 Sebelum → sesudah

| ukuran | 17 Sep (sebelum) | 18 Sep (sesudah) |
|---|---:|---:|
| posting 14 hari terbaca | 326 | 324 (ekspor 18 Sep) |
| posting memuat ticker/CA | 67 | 63 posting → **66 sebutan** (satu posting bisa >1 ticker) |
| sebutan terpetakan ke satu token | **8** | **48** (73 %) |
| **call terverifikasi (ada harga acuan)** | **6** | **30** |
| di antaranya memakai `harga_backfill` | 0 | **23** |
| handle dengan ≥1 call terverifikasi | 3 | **13** |
| handle mencapai ≥5 call | **0** | **1** |
| handle berstatus `valid` | **0** | **1** |

Jalur resolusi 66 sebutan: 47 dari tabel `tokens` sendiri, 16 dari CA yang ditulis langsung di posting,
2 dari pencarian DexScreener, 1 gagal. Chain hasil: robinhood 35, solana 7, arc 4, base 1, bsc 1.
Hanya **2 token baru** yang benar-benar perlu ditulis ke `tokens` — artinya sebagian besar token itu SUDAH ada
di semesta kita 17 Sep; yang hilang adalah **keputusan token mana yang dimaksud** dan **jalur harganya**.

Angka ambigu/terpetakan bisa bergeser ±1 antar jalan: ambang ambigu memakai likuiditas DexScreener saat itu,
dan beberapa ticker duduk persis di batas 30 %. Yang tidak bergeser: 30 call terverifikasi dan satu handle valid
(tiga jalan berturut-turut).

### 8.2 Apa yang sebenarnya rusak 17 Sep

Dua sebab, dan keduanya bukan "token tidak dikenal":

1. **Ticker kembar dibuang diam-diam.** `cariToken` lama hanya menerima ticker yang cocok **persis satu** token
   aktif. `$PONS`, `$OPTIMUS`, `$ARGUS` punya kembaran di chain lain, jadi semuanya jatuh ke "ambigu" walaupun
   zona mcap dan chain di posting sudah cukup untuk memutuskan. Sekarang keputusan itu diambil sekali (dengan
   jaringan, menimbang chain + zona + likuiditas) lalu **disimpan** di `kol_sebut_resolusi`, dan penilaian yang
   sinkron tinggal membacanya. Baris ber-`ambigu = 1` tetap TIDAK dipakai — 17 sebutan masih di sana.
2. **Token dikenal, tetapi tidak pernah dipotret pada jam call-nya.** Ini yang ditutup `harga_backfill`:
   **3.938 baris candle jam untuk 19 dari 22 token**, dari GeckoTerminal (245 baris, 5 token) dan GMGN kline
   (3.693 baris, 14 token — satu-satunya sumber candle historis untuk chain **robinhood**). Biaya: **51
   permintaan** (anggaran 300). Backfill TIDAK pernah ditulis ke `token_snapshots`; tiap hasil yang memakainya
   berlabel "dari backfill" dan dihitung di kolom baru `kol_roster.n_call_backfill`.

Dua jebakan yang sempat menipu dan sudah diperbaiki (tercatat di komentar kode supaya tidak terulang):
GMGN menolak `client_id`/`timestamp` yang dipakai ulang atau kedaluwarsa (401 `AUTH_CLIENT_ID_REPLAYED` →
22 permintaan, nol baris), dan pemeriksaan "token ini sudah punya jalur harga" yang dilakukan **per token**
(bukan per call) membuat call 10 & 14 Sep dilewati padahal hanya call Agustus yang punya snapshot — call
terverifikasi sempat turun 30 → 22 karenanya.

### 8.3 Vonis per horizon — **DITARIK 18 Sep siang, lihat §9.3**

> Tabel di bawah dihitung dengan penyebut yang salah (seluruh call, termasuk yang jendelanya belum lewat),
> horizon dari waktu puncak hasil yang sedang dinilai (hindsight), dan kolom "≥2×/7 h" yang sebenarnya
> mengukur **seluruh jendela pengamatan sampai 30 hari** (bug `maks7h` di `jalurRinci`). Angka penggantinya
> ada di §9.3. Tabel ini disimpan sebagai jejak, bukan sebagai hasil.

| # | handle | n call | dari backfill | horizon | ≥2× di horizon | ≥2×/24 j | rug 7 h | tier mcap | dd setelah zona | status |
|---|---|---:|---:|---|---:|---:|---:|---|---:|---|
| 1 | **@lordjewawut** | **18** | 15 | **mingguan** (median puncak 36 j) | **39 %** | 11 % | **0 %** | besar (median $27,5 jt) | −13 % | **valid** |
| 2 | @eagle_0x | 1 | 0 | – | 100 % | 100 % | 0 % | besar | – | belum |
| 3 | @0xavast | 1 | 1 | – | 0 % | 0 % | 0 % | menengah | – | belum |
| 4 | @cryptosylar | 1 | 1 | – | 0 % | 0 % | 0 % | menengah | – | belum |
| 5 | @degentodisciple | 1 | 1 | – | 0 % | 0 % | 0 % | menengah | – | belum |
| 6 | @lekorsaire | 1 | 1 | – | 0 % | 0 % | 0 % | menengah | – | belum |
| 7 | @lunavora | 1 | 1 | – | 0 % | 0 % | 0 % | besar | – | belum |
| 8 | @spacehoodx | 1 | 1 | – | 0 % | 0 % | 0 % | besar | – | belum |
| 9 | @tendies | 1 | 1 | – | 0 % | 0 % | 0 % | menengah | – | belum |
| 10 | @corleonefnf | 1 | 0 | – | 0 % | 0 % | 0 % | menengah | – | belum |

(+ @fartmansacks, @rugdalio, @xbtzeo dengan 1 call masing-masing. 13 handle punya ≥1 call terverifikasi;
sisanya dari 988 baris `kol_roster` tetap `belum` karena timeline X-nya belum pernah terbaca.)

**@lordjewawut adalah handle `valid` pertama, dan angkanya cocok dengan arsip terpisahnya.**
18 call, 39 % mencapai ≥2× di jendela pengamatannya, **0 % rug**, 3 dari 3 zona yang ia sebut tersentuh,
drawdown lanjutan median −13 %. Arsip `kol_call` (261 posting, 5 Agt – 17 Sep, jalur data lain) menyimpulkan
"3 dari 8 ≥2× dalam 7 hari, 6 dari 8 setelah 19–23 hari, 0 rug" — dua jalur data yang berbeda memberi cerita
yang sama: **jarang rug, naiknya lambat.** Bedanya horizon: roster membaca **mingguan** (median puncak 36 jam)
karena jendelanya hanya 14 hari dan call termudanya belum matang; arsip 6 minggu membaca **bulanan**. Yang
benar untuk keputusan posisi adalah yang panjang — roster akan menyusul sendiri begitu call-call ini berumur.

**Peringatan pemakaian:** 15 dari 18 call-nya berdiri di atas candle bursa (GMGN), bukan snapshot yang kita
saksikan sendiri. Itu cukup untuk menilai rekam jejak, TIDAK cukup untuk menilai latensi masuk kita sendiri
(candle jam tidak tahu harga di detik posting). Karena itu `n_call_backfill` ikut dicetak di alasan vonis.

### 8.4 Aturan vonis yang diperbaiki

Begitu @lordjewawut menyentuh 5 call, aturan lama langsung menjatuhkannya: horizon belum terbaca → vonis
memakai penggaris 24 jam → 0 % → `ditolak`. Itu persis kesalahan yang dokumen ini larang di §1. Aturannya
kini: **horizon belum terbaca = `belum`, bukan `ditolak`** (itu soal ukuran sampel, dan §1 melarang vonis
"ditolak" karena sampel). Supaya tidak jadi celah bagi KOL yang call-nya tidak pernah naik: bila ≥5 call-nya
sudah **matang penuh (≥4 minggu tindak lanjut)** dan tetap jarang ≥2× di seluruh jendela, itu `ditolak`
tanpa perlu tahu horizonnya. Diuji di bagian J `uji-kol-roster.ts`.

### 8.5 Yang TETAP tidak bisa dipetakan, dan kenapa

| sebab | jumlah | keterangan |
|---|---:|---|
| **ticker ambigu** (beberapa token sama kuat) | **17 sebutan** | $ALLINU (5), $BONER (4), $CATE (3), $MICRODUCK (2), $DKNG, $ROBBIE, $COOK. Semua punya kembaran dengan likuiditas ≥30 % dari yang teratas, dan posting-nya tidak menyebut chain maupun zona. **Sengaja dibiarkan kosong** — menebak di sini berarti menilai orang dari token yang salah. |
| **chain tidak didukung** | **1 sebutan** | hanya ada di Ethereum; bot tidak memantau Ethereum. |
| **token mati / tanpa candle** | **3 dari 22 token backfill** | 1 Solana (tanpa pool GeckoTerminal, kosong juga di GMGN), 1 Ethereum (di luar cakupan bot), 1 Robinhood kosong di GMGN — tokennya memang sudah tidak diperdagangkan. |
| **Robinhood tanpa GeckoTerminal** | 0 yang tersisa | dulu penyebab 11 dari 13 kegagalan; kini tertutup GMGN kline (14 token terisi). |

Sisa 259 posting 14 hari memang **tidak menyebut token sama sekali** (obrolan biasa) — itu bukan kegagalan
pemetaan, dan tidak pernah dihitung sebagai call.

### 8.6 Ke depan: sebutan baru dipantau 7 hari

Supaya celah ini tidak terbuka lagi, `kolCallTick` sekarang: (a) meresolusi tiap sebutan baru (hasilnya,
termasuk yang gagal dan ambigu, masuk `kol_sebut_resolusi`) dan menulis tokennya ke `tokens`, (b) menyegarkan
kv `runner_<id>` untuk token itu tiap tick selama **7 hari**, supaya `pengamatan.refreshPanasTick` memotretnya
per menit. Sesudah seminggu, call baru tidak lagi perlu backfill sama sekali.

**Batasnya disengaja:** baris `mikro_watch` TIDAK ditulis. Anggota mikro_watch dinilai runner-watch dan bisa
naik ke SETUP/KANDIDAT/ENTRY — artinya sebutan seorang KOL akan diam-diam menambah kolam kandidat varian R.
Modul ini pengumpul, bukan saringan baru (catatan pemilik: "jangan tambah aturan dulu"), jadi yang bertambah
hanya snapshot harga.

---

## 9. Koreksi Asisten PM: maturitas, horizon tanpa hindsight, identitas (18 Sep 2026 siang)

Asisten PM (`astra/jawaban/STATUS-20260918.md`) membaca `kolRoster.ts` dan menemukan tiga cara modul ini
membohongi dirinya sendiri. Ketiganya diperbaiki, dan **angka §8.3 ditarik**. Kode: `src2/belajar/kolRoster.ts`,
`src2/belajar/kolCall.ts`, migrasi `081_kol_roster_maturitas.sql`.

### 9.1 Aturan yang berlaku sekarang

| ukuran | definisi |
|---|---|
| **call** | sama seperti §1, **kecuali**: posting berkelas `retrospective` ("$X udah 10× dari call ane") **bukan call**. Ia ditulis justru karena harganya sudah naik, jadi "harga acuan saat posting" adalah harga sesudah kenaikan. |
| **kelas posting** | `mention` / `plan` / `entry` / `update` / `exit` / `retrospective` — parser kata kunci **beku** (`kolCall.kelasDariPosting`). Mengubah kata kuncinya = seluruh statistik yang sudah dilaporkan harus dihitung ulang. |
| **eligible vs pending** | sebuah call masuk penyebut jendela W hanya bila jendela itu **sudah lewat** (24 j / 7 hari / 30 hari tindak lanjut). Yang belum = `pending`, dilaporkan terpisah, **tidak** dihitung gagal. Call pending yang kebetulan sudah 2× juga **tidak** masuk pembilang: memasukkan peristiwa tetapi membuang non-peristiwa yang belum matang akan membalik biasnya ke atas. |
| **hit per horizon** | harian → ≥2× dalam **24 jam** ÷ `nEligible24` · mingguan → **7 hari** ÷ `nEligible7d` · bulanan → **30 hari** ÷ `nEligible30d`. (Versi lama memakai hit 7 hari untuk horizon bulanan.) |
| **horizon** | dari **rencana yang ia tulis sendiri** ("scalp"/"swing"/"tahan"/"jangka"/"slow cook" — `kolCall.horizonDariRencana`, beku), atau dari **histori call sebelumnya** yang puncaknya sudah terjadi sebelum call baru ditulis. `horizon_sumber` menyimpan asalnya. |
| **rug 7 h** | penyebutnya juga call matang 7 hari, dan vonis rug baru sah bila ≥5 call matang — satu call kemarin yang jatuh 90 % tidak boleh menjadi "100 % call rug". |
| **backfill vs prospektif** | dipisah di **semua** kolom, bukan hanya `n_call_backfill`: ada `hit_horizon_prospektif` dengan penyebutnya sendiri. |
| **identitas** | dua bendera: `x_ada` (timeline X-nya pernah kita baca) dan `identitas_verif` (tautan lintas-platform eksplisit, mis. field `twitter` fomoscan). Handle Fomo yang dipakai apa adanya sebagai handle X hanya **dugaan**. Vonis digerbangi `x_ada`. |

**"serok" bukan penanda horizon.** Kata itu menjelaskan CARA MASUK (mengambil di bawah), bukan lama memegang.
@lordjewawut menulis "serok" di 9 posting dan "slow cook"/"sabar" di 2; memetakan "serok" → mingguan membuat
penggarisnya 7 hari, dan arsip 6 minggunya sendiri membuktikan itu penggaris yang salah.

**Penggaris histori harus bisa melihat lebih jauh dari jawabannya sendiri.** Waktu-ke-puncak itu sendiri
tersensor: call yang baru diamati 2 hari TIDAK MUNGKIN menunjukkan puncak di hari ke-20, jadi histori pendek
selalu berbunyi "harian". Karena itu `harian` baru sah bila call lamanya sempat ditonton ≥7 hari, dan
`mingguan` baru sah bila sempat ditonton ≥30 hari. Kalau tidak: horizon `null` → status `belum`.

**Vonis `ditolak` karena hit rendah ditahan** sampai ≥5 call matang penuh (30 hari). "Belum 2× dalam 7 hari"
bukan kegagalan selama call itu masih mungkin 2× dalam 30 hari. Vonis `ditolak` karena **rug** tetap langsung —
turun 90 % adalah peristiwa yang sudah terjadi, bukan yang belum jatuh tempo.

### 9.2 Bug penghitungan yang ikut ketahuan

`jalurRinci` memakai `mx(deret)` untuk `maks7h`, padahal `deret` memanjang sampai **30 hari**. Jadi kolom
"≥2×/7 h" di §8.3 sebenarnya mengukur *seluruh jendela pengamatan*, dan horizon bulanan tidak pernah punya
angka sendiri. Dua pembacaan salah dari satu baris. Inilah sebab terbesar @lordjewawut turun dari 39 % ke 15 %.

Ikutan: **migrasi 076 pernah ditulis ulang SETELAH dijalankan**, jadi DB produksi punya `kol_roster` tanpa
kolom `horizon`/`hit7h`/… — `simpanRoster` gagal di server sejak 17 Sep dan tidak ada yang menyadarinya karena
seluruh angka §8 dihitung di laptop. Migrasi 081 menambal kedua bentuk skema sekaligus.

### 9.3 Sebelum → sesudah (ekspor yang sama, 17 Sep 17:11 UTC)

Dihitung ulang di laptop dari salinan baca-saja yang dipakai §8 (`salinan-kol.db`), bukan dari jalan baru:
jumlah call, resolusi, dan backfill-nya identik — **yang berubah hanya cara menghitungnya.**

| ukuran | §8.3 (18 Sep pagi) | §9 (18 Sep siang) |
|---|---:|---:|
| call terverifikasi | 30 | **30** (0 dibuang sebagai retrospective) |
| di antaranya backfill / prospektif | 23 / 7 | 23 / 7 |
| handle dengan ≥1 call | 13 | 13 |
| handle dengan ≥5 call | 1 | 1 |
| **handle `valid`** | **1** | **0** |
| handle `ditolak` | 1 (blokir pemilik) | 1 (blokir pemilik) |
| call yang jendela 24 j-nya lengkap | (tidak dihitung) | **30** |
| call yang jendela 7 hari-nya lengkap | (tidak dihitung) | **13** (17 pending) |
| call yang jendela 30 hari-nya lengkap | (tidak dihitung) | **0** (30 pending) |

**@lordjewawut, sebelum → sesudah maturitas:**

| ukuran | §8.3 | §9 |
|---|---:|---:|
| n call | 18 | 18 |
| horizon | mingguan (dari median puncak 36 j) | **harian**, dari **histori call sebelumnya** |
| ≥2× di horizon | 39 % (7/18) | **11 % (2 dari 18 call matang 24 j)** |
| ≥2× / 7 hari | 39 % — *sebenarnya seluruh jendela* | **15 % (2 dari 13 matang, 5 pending)** |
| ≥2× / 30 hari | tidak ada kolomnya | **– (0 dari 18 matang, 18 pending)** |
| rug 7 hari | 0 % | 0 % (dari 13 call matang) |
| zona tersentuh · dd lanjutan | 3/3 · −13 % | 3/3 · −13 % |
| **status** | **valid** | **belum** — "vonis 'ditolak' ditahan sampai jendela terpanjang lewat" |

Kelas 18 call + posting ber-tokennya: `mention` 14 · `plan` 6 · `entry` 1 · `exit` 1 · `retrospective` 0.

**Ini bukan vonis jelek atas @lordjewawut, dan bukan pula pembelaan.** Ini pengakuan bahwa **jendela 14 hari
tidak bisa menilai orang yang tesisnya matang dalam 3–4 minggu.** Arsip terpisahnya (`kol_call`, 261 posting,
5 Agt – 17 Sep) menunjukkan 6 dari 8 episode baru ≥2× setelah **19–23 hari** — di luar jangkauan jendela roster.
Yang benar untuk sekarang adalah `belum`, dan yang perlu dikerjakan adalah **memperpanjang jangkauan data**,
bukan mengganti penggarisnya supaya jawabannya enak dibaca.

### 9.4 Akibat yang harus disadari

1. **Tidak ada handle `valid`, jadi `handleValid()` kosong** — `kolCall` tidak akan menaikkan kartu 📣 atas dasar
   roster. Itu memang keadaan yang benar hari ini.
2. **Baris `kol_roster` lama dikosongkan** oleh migrasi 081 (`status = 'belum'`, alasan "perlu hitung ulang")
   supaya tidak ada yang membaca angka berpenyebut lama. Tick roster berikutnya mengisi ulang dari `x_sebut`.
3. **Horizon bulanan tidak akan pernah bisa divonis dari jendela 14 hari** (`kolRoster.hari`): 30 hari tindak
   lanjut tidak muat di dalamnya. Selama `x_sebut` baru menyimpan 14 hari, KOL bulanan akan selamanya `belum` —
   itu batas DATA, dan menaikkannya adalah keputusan pemilik, bukan keputusan modul ini.
4. **`identitas_verif` = 0 untuk semua** pada hitungan ulang ini karena fomoscan tidak ditarik ulang (tanpa
   jaringan). Jalan produksi dengan tautan fomoscan akan mengisi 5 handle (§2).
5. Tabel §7 (roster 87 handle) **belum dihitung ulang** dengan aturan baru — kolom horizon/hit di sana harus
   dibaca sebagai angka lama sampai tick roster di server jalan sekali dengan migrasi 081 terpasang.

---

## 10. Yang berikutnya menentukan

1. **Lebarkan cakupan `tokens`** untuk CA yang disebut KOL — 59 dari 67 posting ber-token hilang di sini. Tanpa
   ini, ambang ≥5 call tidak akan tercapai oleh siapa pun, dan horizon/tier/drawdown tetap kosong selamanya.
2. **Baca 7 handle sebutan pemilik yang belum pernah terbaca** (socratesxbt, TalonXBT, alytcihuy, Andri_Snnn,
   yizhuosol, minarafun, minara). Mereka kini ada di `xSebut.handle`; kalau setelah beberapa tick masih kosong,
   kemungkinan handle-nya berbeda ejaan atau akunnya terkunci — itu jawaban yang harus dicari manual, bukan
   ditebak.
3. Sesudah ada handle `valid`: `kolCall` memakai `handleValid()` untuk memutuskan kartu 📣, dan
   `labelJenisMain()` untuk mencetak label jenis main ("harian · mikro <$100k · dd setelah zona −38 % · bsc")
   di kartu itu. Sampai saat itu tidak ada kartu baru dan tidak ada saringan baru (catatan pemilik:
   "jangan tambah aturan dulu").
4. Pola Jewawut tidak akan ketemu dengan menambah trader copyfomo — kohort itu isinya trader satu baris.
   Mencarinya perlu sumber lain: pencarian X berbahasa Indonesia, atau daftar follow milik lordjewawut sendiri.
   Itu pekerjaan berikutnya, bukan pekerjaan malam ini.
