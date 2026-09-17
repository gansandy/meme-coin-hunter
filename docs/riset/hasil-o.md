# Riset O — exit asimetris: "potong cepat, biarkan lari 3–10×" (17 Sep 2026)

Pertanyaan direktur: seluruh backtest fee-nyata 16–17 Sep memakai `GRID_EXIT` lib-bt yang **TP terbesarnya hanya
+150 %** dan jendela tahan 6 jam, lalu menyimpulkan "ikut alert KOL rugi setelah fee". Dengan lantai fee ≈ 8–10 %
per putaran, TP +30 % butuh menang ≥ 65 %, tetapi TP 5× dengan menang 15 % sudah positif. **Mungkin yang salah
bukan sinyalnya, melainkan exit-nya.** Riset O menguji itu.

Skrip: `src2/alat/bt-o.ts` (baru; `GRID_EXIT` lama tidak disentuh). Angka mentah: `hasil-o.json`.
Perintah ulang: `BT_DB=<bt-data.db> npx tsx src2/alat/bt-o.ts` (opsi `--modal 40,8 --jeda 45 --hari 15 --keluarga …`).
KINI 2026-09-16 17:42 UTC, dataset ekspor 15 hari, jeda masuk 45 dtk, fee nyata per chain + slippage 1,5 %/sisi +
biaya tetap tiap beli DAN tiap jual, modal **$40 dan $8**, aturan lolos `evaluasi()` lib-bt **tanpa diubah**.
`tengah` = median waktu masuk tiap keluarga. **Dampak harga diabaikan** (sama seperti riset A–K).

**2.673 baris diuji** = 11 keluarga masuk × **121 exit** × 2 modal (+ baris sensitivitas fee).

## Putusan singkat

> **TIDAK.** Exit asimetris **tidak** membalik keluarga masuk yang rugi. Dari 11 keluarga, hanya dua yang
> menghasilkan baris LOLOS — **AP** dan **EDGE-SOL (rugdalio)** — dan keduanya memang sudah lolos di riset
> sebelumnya dengan exit kecil. Seluruh keluarga copy-alert lebar (KOL Solana/Robinhood, handle inti, dip ≥ 30 %,
> kapitulasi, semesta bersih) tetap gagal pada **setiap** exit asimetris.
> **Satu temuan positif yang nyata:** exit baku varian **AP** memang ketinggalan uang. Pada 129 titik masuk yang
> sama, mengganti `SL25 / TP+150 jual 50 % / trailing 30 / time stop 60 mnt` menjadi **`SL35–50 / TP +300…+500 %
> jual 100 % / batas tahan 6 jam`** menaikkan tanpa-terbaik dari **+793** ke **+1.228 … +1.327**, dan kandidat itu
> bertahan terhadap kontrol acak yang bisa dijalankan di live maupun plasebo +3 jam.

## 0. Mesin uji & pemeriksaannya

`simulasi()` lib-bt tidak bisa menyatakan exit yang diminta (jual 100 % di TP — lib menarik satu biaya tetap ekstra,
lihat `hasil-i.md`; trailing tanpa TP; time stop tanpa syarat "< +10 %"; TP bertingkat; lantai impas sesudah 2×).
Jadi `bt-o.ts` punya mesin sendiri, `simO`, yang merupakan **superset** lib-bt. Mesin itu diadu langsung dengan
`simulasiLengkap()` lib-bt pada konfigurasi yang bisa dinyatakan keduanya (SL35 TP150 jual 50 % trailing 45,
jendela 6 jam): **n 274, 0 selisih, beda maksimum 0,00000000**. Aturan lolos tetap memakai `evaluasi()` lib-bt apa
adanya, termasuk kriteria "≥ 3/4 exit tetangga > 0" (tetangga ExitO dipetakan ke 4 slot `tetanggaDari()`).

Grid baru (121 exit), semuanya di luar `GRID_EXIT` lama kecuali 3 pembanding:

| grup | isi |
|---|---|
| **A-TP** (50) | TP tunggal **+100/+200/+300/+500/+900 %** jual 100 % × SL 30/35/40/50 × batas tahan 6/24 j (+ 2/12 j pada SL35) |
| **B-2x30** (32) | TP bertingkat 2×: jual **30 %** di +100 %, sisa 70 % lari dengan **trailing 50 %** × SL 30/35/40/50 × batas tahan 2/6/12/24 j, ± **lantai impas sesudah 2×** |
| **C-trail** (36) | **trailing lebar 50/60/70 % tanpa TP** × SL 30/35/40/50 × batas tahan 2/6/12/24 j, ± lantai impas |
| **D-baku** (3) | exit yang dipakai paper/live sekarang, direplikasi persis gaya lib-bt: PT `SL35 TP150/50 tr45 ts240m`, AP `SL25 TP150/50 tr30 ts60m`, MK riset G `SL50 TP+50 jual 100 % tr30` |

SL selalu diisi di harga terburuk `min(harga snapshot, harga lantai)`. "Lantai impas" = harga jual yang persis
mengembalikan modal + seluruh fee, dihitung ulang dari kas yang sudah dibukukan.

## 1. Batas data — sejauh mana TP 5–10× bisa diukur sama sekali

**Jalur harga berakhir.** Ini membatasi seluruh riset ini dan harus dibaca lebih dulu.

| keluarga | titik | dipakai | token unik | tanpa jalur masuk | jalur median | jalur penuh 24 j |
|---|---|---|---|---|---|---|
| KOL-SOL | 2.500 | 2.160 | 355 | 13,6 % | 21,3 j | 42,7 % |
| KOL-RH | 3.897 | 3.393 | 546 | 12,9 % | 20,2 j | 38,5 % |
| INTI-SOL | 1.039 | 852 | 233 | 18,0 % | 21,9 j | 45,0 % |
| INTI-RH | 2.299 | 1.967 | 420 | 14,4 % | 19,3 j | 34,2 % |
| EDGE-SOL | 58 | 58 | **10** | 0 % | 24,0 j | 70,7 % |
| AP | 137 | 129 | **129** | 5,8 % | 21,2 j | 44,2 % |
| DIP-SOL | 256 | 238 | 83 | 7,0 % | 23,8 j | 51,7 % |
| DIP-RH | 401 | 380 | 158 | 5,2 % | 20,2 j | 41,6 % |
| MK (kapitulasi) | 1.387 | 1.370 | 584 | 1,2 % | 17,5 j | 34,0 % |
| BERSIH-SOL | 725 | 708 | 62 | 2,3 % | 23,9 j | 59,3 % |
| BERSIH-RH | 731 | 676 | 113 | 7,5 % | 23,2 j | 51,0 % |

Dan langit-langitnya rendah. Diukur dari **harga masuk** (bukan harga alert) untuk 6.397 alert beli Solana+RH,
kelipatan **tertinggi** yang dicapai di dalam jendela:

| jendela | median | ≥ 1,8× | ≥ 2× | ≥ 3× | ≥ 4× | ≥ 6× | ≥ 10× |
|---|---|---|---|---|---|---|---|
| 6 j | 1,15× | 17,9 % | 13,7 % | 6,5 % | 4,5 % | 2,4 % | 1,1 % |
| 12 j | 1,18× | 20,2 % | 16,4 % | 7,7 % | 5,1 % | 2,7 % | 1,3 % |
| 24 j | 1,26× | 23,8 % | 20,3 % | 9,8 % | 6,8 % | 4,1 % | 1,8 % |
| 48 j | 1,29× | 27,0 % | 22,3 % | 11,7 % | 8,0 % | 5,0 % | 2,6 % |

Aritmetika yang mematahkan hipotesis di muka: TP +500 % (6×) tercapai **4,1 %** dalam 24 jam. Dengan SL −30 % yang
memakan 0,39 unit termasuk fee, titik impasnya butuh **≥ 7,5 %** yang tercapai. **4,1 % < 7,5 %.** Angka populasi
"41 % alert Solana mencapai ≥ 1,8× dalam 24 jam" berlaku dari **harga alert**; dari harga masuk (45 dtk + slippage
1,5 %) hanya **23,8 %**. Selisih itulah yang selama ini menutupi kesimpulan.

## 2. Hasil per keluarga (modal $40, fee nyata, exit terbaik per keluarga)

| keluarga | exit terbaik | n | token | menang | total | tanpa terbaik | paruh 1 / 2 | top3 % net | **% net dari alasan pengukuran** | acak jam-sama | acak 60 mnt sesudah | lolos |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| KOL-SOL | SL50 tanpaTP trail70 ts24j | 2160 | 355 | 17,5 % | **+10.474** | +8.681 | −2.873 / +10.624 | 51,3 % | **138 %** | +37.962 (5/5 lolos) | +7.778 (0/5) | — |
| KOL-RH | SL35 tanpaTP trail70 ts2j | 3393 | 546 | 15,8 % | −6.960 | −8.792 | −3.277 / −7.273 | — | 28 % | +17.673 (0/5) | −12.088 (0/5) | — |
| INTI-SOL | SL35 tanpaTP trail70 ts12j | 852 | 233 | 16,1 % | +12.596 | +8.458 | −750 / +8.278 | **98,6 %** | 1 % | +22.393 (1/5) | +14.474 (0/5) | — |
| INTI-RH | SL35 tanpaTP trail70 ts2j | 1967 | 420 | 15,4 % | −2.728 | −4.560 | −966 / −5.352 | — | 45 % | +7.618 (1/5) | −6.341 (0/5) | — |
| EDGE-SOL | SL50 +900 jual 100 % ts24j | 58 | **10** | 44,8 % | +1.806 | +1.471 | +332 / +1.064 | 46,4 % | 69 % | +2.309 (5/5) | +1.480 (3/5) | ✅ |
| AP | SL40 +900 jual 100 % ts24j | 129 | **129** | 23,3 % | +2.470 | +2.136 | +1.014 / +788 | 40,6 % | 44 % | +3.850 (5/5) | −216 (0/5) | ✅ |
| DIP-SOL | SL35 +900 jual 100 % ts12j | 238 | 83 | 21,4 % | −533 | −868 | −893 / −114 | — | −18 % | −420 (0/5) | −1.632 (0/5) | — |
| DIP-RH | SL35 tanpaTP trail70 ts2j | 380 | 158 | 25,0 % | +118 | −303 | +763 / −1.384 | 994 % | **943 %** | +1.652 (0/5) | −2.295 (0/5) | — |
| MK | SL50 tanpaTP trail70 ts6j | 1370 | 584 | 25,7 % | −713 | −2.987 | −1.977 / −3.185 | — | **−256 %** | +1.231 (0/5) | −5.433 (0/5) | — |
| BERSIH-SOL | SL50 +900 jual 100 % ts24j | 708 | 62 | 23,3 % | +1.230 | +895 | −906 / +1.647 | 81,6 % | **205 %** | +2.538 (0/5) | +203 (0/5) | — |
| BERSIH-RH | SL50 +100/30 % trail50 ts2j | 676 | 113 | 19,1 % | −3.310 | −3.413 | −1.503 / −2.009 | — | 11 % | −978 (0/5) | −3.409 (0/5) | — |

Baris LOLOS seluruhnya: **EDGE-SOL 117 ($40) + 89 ($8)**, **AP 56 ($40) + 35 ($8)**. **Nol** dari sembilan
keluarga lain, pada modal mana pun, pada exit mana pun.

### Mengapa angka "+10.474 untuk semua alert KOL Solana" itu palsu

`data putus` (jeda snapshot > 15 mnt) dan `akhir data` (jalur habis sebelum time stop) adalah **aturan pengukuran,
bukan aturan dagang** — di live posisi tetap terbuka. Pada jendela 24 jam keduanya menelan separuh sampel:
KOL-SOL `SL50 trailing 70 % ts24j` menutup **931/2.160 posisi karena "data putus"** dan **654 karena "akhir data"**,
dan dua alasan itu menyumbang **+14.424** dari net +10.474 — yakni **138 %**. Sisa yang benar-benar ditutup aturan
dagang: **−3.950**. Pola yang sama di BERSIH-SOL (205 %), DIP-RH (943 %) dan MK (−256 %).

Uji baku: seluruh 297 baris LOLOS diulang dengan posisi ber-alasan pengukuran **dibuang** (juga di exit tetangga).
Hanya **62/297** bertahan — dan 60 di antaranya milik **AP**, 2 milik EDGE-SOL. Seluruh baris EDGE-SOL bergaya
"trailing lebar 24 jam" berubah tanda begitu posisi itu dibuang (mis. `SL50 trailing 70 % ts24j`: +1.972 → **−115**).

### Kontrol acak: dua mode, dan mereka memberi jawaban berbeda

Perintah direktur adalah "masuk acak pada token yang sama di **jam yang sama**". Kontrol itu dijalankan (5 ulangan)
dan hasilnya **acak mengalahkan sinyal nyata di 9 dari 11 keluarga**, sering berlipat (KOL-SOL +37.962 vs +10.474).
Tetapi kontrol itu punya cacat yang harus diakui: **± separuh titik acaknya jatuh SEBELUM sinyal**, jadi sebagian
tidak bisa dijalankan di live. Yang ia buktikan bukan "aturan kita kalah oleh keacakan", melainkan bahwa
**alert KOL dan post grup alpha mendarat di puncak lokal harga** — satu menit acak di jam itu (separuhnya lebih
awal) memang lebih murah. Itu konsisten dengan hasil-b ("konfluensi KOL = sinyal negatif").

Karena itu ditambahkan kontrol kedua yang **bisa dijalankan**: masuk acak dalam **60 menit SESUDAH sinyal**.
Di mode ini acak **gagal di mana-mana** (0/5 lolos di 10 dari 11 keluarga) — termasuk −216 di AP dan −12.088 di
KOL-RH. Jadi: menitnya memang penting, dan kandidat AP tidak dikalahkan oleh keacakan yang bisa ditiru live.

## 3. Satu-satunya temuan yang bisa dipakai: exit baku varian AP terlalu kecil

129 titik masuk, **129 token unik** (1 posisi per token), semuanya titik masuk AP yang sudah dibantah-uji di
`bantah-ap.md`. Yang berubah hanya exit-nya. Gradien TP (jual 100 %, batas tahan 6 jam, total/tanpa-terbaik, `*` = LOLOS):

| | TP +100 | TP +200 | TP +300 | TP +500 | TP +900 |
|---|---|---|---|---|---|
| **SL30** | 235/200 | 885/813* | 986/877* | 1430/1245* | 1998/1664* |
| **SL35** | 229/195 | 876/804* | 976/866* | 1413/1228* | 1972/1638* |
| **SL40** | 255/220 | 971/899* | 1142/1032* | 1720/1536* | 2224/1890* |
| **SL50** | 348/313* | 1169/1096* | **1437/1327*** | 1873/1688* | 2244/1910* |

Pembanding, exit baku live AP (`SL25 TP+150 jual 50 % trailing 30 time stop 60 mnt`): **+972 / tanpa-terbaik +793**,
menang 29,5 %. Gradiennya **monoton naik** pada TP dan pada SL yang **lebih longgar** — perhatikan arahnya:
hipotesis direktur "potong cepat, biarkan lari" hanya benar di paruh keduanya. Untuk AP, **memotong lebih cepat
justru merugikan**; yang membayar adalah stop yang LEBIH LEBAR digabung TP tunggal yang besar.

Trailing lebar tanpa TP dan TP bertingkat 2× **lebih buruk** untuk AP: trailing 50–70 % memberi total besar
(+1.492…+1.852) tetapi tanpa-terbaik hanya +404…+763, dan TP bertingkat yang tampak bagus (`ts12j`/`ts24j`,
+2.174…+2.431) hidup dari jendela panjang, bukan dari aturan dagang.

### Kandidat yang bertahan terhadap semua serangan

| kandidat | n | menang | total | tanpa terbaik | paruh 1 / 2 | top3 | % pengukuran | buang pengukuran | acak 60 mnt sesudah | plasebo +3 j |
|---|---|---|---|---|---|---|---|---|---|---|
| baku AP `SL25 +150/50 tr30 ts1j` | 129 | 29,5 % | +972 | +793 | +506/+159 | 44,1 % | 32 % | n 109, +658 ✅ | — | — |
| **`SL50 TP+300 jual 100 % ts6j`** | 129 | **33,3 %** | **+1.437** | **+1.327** | **+680/+538** | **22,9 %** | **5 %** | n 93, **+1.359 ✅** | **−445 (0/5)** | **−1.004 gagal** |
| `SL50 TP+500 jual 100 % ts6j` | 129 | 31,0 % | +1.873 | +1.688 | +947/+557 | 29,5 % | 19 % | n 89, +1.514 ✅ | −613 (1/5) | −1.084 gagal |
| `SL35 TP+500 jual 100 % ts6j` | 129 | 25,6 % | +1.413 | +1.228 | +824/+220 | 39,2 % | 29 % | n 94, +998 ✅ | — | — |
| `SL50 TP+500 jual 100 % ts24j` | 129 | 27,9 % | +1.939 | +1.755 | +950/+621 | 28,5 % | 21 % | n 81, +1.525 ✅ | −241 (0/5) | −1.141 gagal |

Baris terbaiknya adalah **`SL50 / TP +300 % jual 100 % / batas tahan 6 jam`**: paruh waktu paling seimbang, hanya
22,9 % net dari 3 posisi terbaik, hanya **5 %** net dari alasan pengukuran, dan tetap LOLOS ketika posisi-posisi itu
dibuang (n 93, +1.359). **Batas tahan 6 jam** berarti ia **tidak bergantung pada jendela 24 jam** yang bermasalah.
Pada **modal $8** ia tetap LOLOS (+238 / tanpa-terbaik +217, menang 30,2 %). Lama tahan median **21 menit**.

**Catatan yang membatasi (wajib ikut dibaca):** kontrol "jam-sama" untuk kandidat ini **+1.588 (4/5 lolos) > +1.437**
— artinya masuk sedikit lebih awal dari post akan lebih baik, dan kita memang membayar lonjakan yang dipicu post
itu sendiri. Live tidak bisa melakukannya, jadi ini bukan alasan menolak kandidat, tetapi ia menegaskan bahwa
marginnya berasal dari "token sedang bergerak", bukan dari ketepatan waktu kita. Ditambah seluruh catatan
`bantah-ap.md` yang masih berlaku: `caller_post` hanya **6,28 hari**, jadi tiap paruh ≈ 3,1 hari.

## 4. EDGE-SOL (rugdalio): banyak baris LOLOS, tetapi tidak berarti apa-apa

117 baris LOLOS pada $40 — dan itu justru mencurigakan. **58 posisi hanya dari 10 token unik**; 69 % net dari alasan
pengukuran; hanya **2/206** baris LOLOS bertahan ketika posisi pengukuran dibuang; kandidat yang bertahan bukan exit
asimetris melainkan `SL50 TP+50 jual 100 %` (exit MK riset G) dengan +235, **di bawah** exit baku PT (+554);
kontrol acak 60-menit-sesudah **lolos 5/5** dan plasebo +3 jam **juga lolos**. Persis diagnosis SINTESIS.md nomor 4:
`n` = jumlah posisi, bukan token unik. **EDGE-SOL tidak menjawab pertanyaan riset ini.**

## 5. Sensitivitas fee — fee bukan penyebab utamanya

Baris terbaik tiap keluarga diulang dengan fee ≈ 3–3,5 % per putaran (tanpa routing GMGN 1 %/sisi, slippage
0,5 %/sisi), dan dengan tanpa fee sama sekali:

| keluarga | fee nyata | fee ≈ 3 % | tanpa fee | lolos pada fee 3 %? |
|---|---|---|---|---|
| KOL-SOL | +10.474 | +14.517 | +19.195 | tidak (paruh 1 ≤ 0) |
| KOL-RH | −6.960 | −1.610 | +4.448 | tidak (semua kriteria gagal) |
| INTI-SOL | +12.596 | +14.487 | +16.653 | tidak (paruh 1 ≤ 0; satu hari 84 %) |
| INTI-RH | −2.728 | +524 | +4.118 | tidak |
| MK | −713 | +1.512 | +4.125 | tidak |
| BERSIH-SOL | +1.230 | +2.460 | +3.856 | tidak (paruh 1 ≤ 0) |
| BERSIH-RH | −3.310 | −2.314 | −1.193 | tidak |
| **AP** | +2.470 | +2.742 | +3.076 | **ya** |
| **EDGE-SOL** | +1.806 | +1.986 | +2.172 | ya (tetapi lihat §4) |

Memangkas fee dari ≈ 8 % ke ≈ 3 % per putaran **memperbaiki angka di mana-mana tetapi tidak membuat satu pun
keluarga baru lolos**. Bahkan **tanpa fee sama sekali**, KOL-RH hanya +4.448 atas 3.393 posisi (+$1,3/posisi) dan
BERSIH-RH tetap **negatif**. Jadi jawaban untuk "apakah fee yang membunuh atau sinyalnya": untuk keluarga copy-alert
lebar, **sinyalnya**. Fee hanya memperbesar lubang yang sudah ada.

## 6. Keluarga (f) — `dex_trending`

Tabel `dex_trending` **belum ada di ekspor ini** (pengumpulnya baru dipasang 17 Sep, lihat `hasil-j.md` §10).
Sebagai pengganti dipakai **semesta BERSIH** `bt-j.ts` dengan ambang identik (likuiditas ≥ 50k, umur ≥ 1 j,
holder ≥ 300, vol24 ≥ 2× likuiditas, pajak ≤ 5 %, bukan honeypot, `skor_rug` ≤ 40, dinilai pada waktu sinyal).
Hasilnya di tabel §2: BERSIH-SOL dan BERSIH-RH, **nol** baris lolos. Keterbatasan yang sama seperti bt-j:
`gmgn_json`/`security_json` tidak bercap waktu.

## 7. Keputusan yang disarankan

1. **Ganti exit baku varian AP.** `config.ap.exit`: dari `SL25 / TP+150 jual 50 % / trailing 30 / time stop 60 mnt`
   menjadi **`SL50 / TP +300 % jual 100 % / batas tahan 6 jam`** (tanpa-terbaik +793 → +1.327 pada 129 token unik;
   bertahan tanpa posisi pengukuran, pada modal $8, pada fee 3 %, terhadap kontrol acak yang bisa dijalankan, dan
   terhadap plasebo +3 jam). **Bila `pt.slMaksPct = 35` dipertahankan** (aturan user "sekali entry gagal mati kau"),
   varian yang sah adalah **`SL35 / TP +500 % jual 100 % / batas tahan 6 jam`** (+1.413 / +1.228) — lebih menguntungkan
   tetapi paruh 2 lebih tipis (+220) dan lebih terkonsentrasi (top3 39 %). Keduanya **paper dulu**, gerbang
   `edgeTrader.ptSiapTick` tidak diubah.
2. **Jangan ubah exit varian lain.** PT/F4*/MK tidak punya bukti untuk diganti; EDGE-SOL justru lebih buruk dengan
   exit asimetris begitu posisi pengukuran dibuang.
3. **Jangan pakai jendela tahan 12/24 jam atau trailing lebar tanpa TP di mana pun.** Seluruh angka besar di grup
   itu berasal dari `data putus`/`akhir data`; dataset ini hanya punya jalur penuh 24 jam untuk 34–59 % posisi.
4. **Tutup hipotesis "exit asimetris menyelamatkan copy-alert KOL".** Ia diuji pada 121 exit dan gagal di sembilan
   keluarga; bahkan tanpa fee sama sekali sebagian tetap negatif.
5. **Perbaikan `lib-bt.ts` yang riset ini tambahkan ke daftar SINTESIS:** laporkan **net per alasan keluar** dan
   **% net dari `data putus` + `akhir data`** di `Evaluasi` — tanpa kolom itu, setiap keluarga tampak untung begitu
   jendela diperpanjang. (Lib tetap tidak disentuh selama riset berjalan.)

## Keterbatasan

- **Dampak harga diabaikan** — pada $40 di pool tipis, angka $40 optimistis; angka $8 lebih dekat kenyataan.
- 5,8–18 % sinyal tidak punya snapshot masuk dan **dibuang diam-diam**; di live posisi tetap dibuka.
- `caller_post` (sumber AP) hanya **6,28 hari** — tiap paruh ≈ 3,1 hari.
- Kontrol acak "jam-sama" mengandung titik masuk sebelum sinyal (tidak bisa dijalankan live); kontrol
  "60 menit sesudah sinyal" yang dipakai untuk menilai kandidat.
- `simO` tidak mensimulasikan kegagalan eksekusi, honeypot saat jual, atau antrean RPC.
