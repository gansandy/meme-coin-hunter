# Hasil keluarga E — rekayasa exit & sizing (17 Sep 2026)

Perintah untuk mengulang semuanya (dataset HANYA BACA, tidak menyentuh server, tidak mengubah lib/config/kode bot):

```
BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
  npx tsx src2/alat/bt-e.ts --modal 40
```

Skrip: `src2/alat/bt-e.ts` (typecheck `npx tsc --noEmit` lolos). KINI = MAX(kol_alert.pada) = 1789580556571
(2026‑09‑16 17:42 UTC), 14 hari, jeda masuk 45 dtk, jendela pengamatan 6 jam, modal datar $40, fee/slippage/SL
dari `lib-bt.ts`, evaluasi selalu lewat `evaluasi()` yang sama.

## Ringkasan

Rekayasa exit **tidak menambah apa pun** pada titik masuk yang sudah bagus, dan hampir tidak menyelamatkan yang jelek.
Saya menambahkan satu kontrol yang tidak diminta brief — **"tahan": beli lalu diam sampai jendela habis, tanpa SL, tanpa TP,
tanpa trailing** — dan kontrol itu mengalahkan setiap mesin exit yang saya bangun di rugdalio Solana (+$1.134 vs +$651 exit
baku, vs +$581 tangga 25/25/25/25). Urutannya konsisten: makin banyak aturan keluar, makin kecil hasilnya. Tangga empat anak
malah membayar biaya tetap 4× ($0,83 dari $40 = 2 % modal). "Jual saat alert jual trader" nyaris tidak pernah menyala
(hanya 4 dari 48 posisi rugdalio benar-benar keluar lewat jalur itu) dan hasilnya **lebih buruk** daripada diam saja.
Re-entry sesudah TP menggeser hasil ±$30–130 tanpa arah yang jelas — itu derau, bukan edge. Satu-satunya mesin yang benar-benar
berguna adalah **trailing bertingkat**: ia mengubah titik masuk E2 (Robinhood mcap < $200k) dari GAGAL (+$378 tanpa-terbaik,
paruh 2 −$350) menjadi LOLOS (+$1.816, kedua paruh positif) dan tetap LOLOS pada jendela 2 / 6 / 24 jam.
Tetapi bagian sizing membatalkan sebagian besar kegembiraan itu: **simulasi saldo $40 urut waktu menunjukkan hanya E1 yang bisa
dijalankan dengan modal segitu.** E2 melempar ~24 sinyal/hari; akun $40 hanya sanggup mengambil 10 dari 343 dan berakhir di
$16,52 walaupun angka datar‑$40‑nya +$2.378. Angka "total $" pada modal datar adalah ukuran kualitas sinyal, **bukan** ramalan
saldo.

## Titik masuk yang dipakai

Brief meminta rugdalio Solana + 2 kandidat terkuat dari keluarga A–D. Keluarga A–D belum menaruh hasil di `docs/riset/`
saat saya jalan, jadi saya menyaring sendiri (skrip penyaringan sementara, sudah dihapus; semua hasilnya di bagian
"Yang gagal" di bawah). Dari ~60 aturan masuk yang diuji, **hanya rugdalio Solana yang LOLOS** dengan exit baku. Dua yang
saya pilih adalah yang paling kuat berikutnya, dan keduanya GAGAL di gerbang — itu justru dipakai sebagai bahan uji:
"apakah exit yang lebih baik bisa menyelamatkannya?"

| kode | titik masuk | aturan masuk PERSIS | n |
|---|---|---|---|
| E1 | rugdalio Solana | `kol_alert.arah='beli' AND chain='solana' AND lower(handle)='rugdalio'`; masuk di snapshot pertama ≥ alert + 45 dtk | 48 (58 alert, 48 punya jalur harga) |
| E2 | Robinhood mcap < $200k | `kol_alert.arah='beli' AND chain='robinhood' AND mcap_usd < 200000` (mcap pada alert); masuk di snapshot pertama ≥ alert + 45 dtk | 343 (426 alert) |
| E3 | frankdegods Solana | `kol_alert.arah='beli' AND chain='solana' AND lower(handle)='frankdegods'`; masuk di snapshot pertama ≥ alert + 45 dtk | 123 (165 alert) |

## Mesin exit yang diuji

| mesin | isi |
|---|---|
| `baku` | model `lib-bt.simulasi`: SL −x %, TP1 jual 50 %, sesudah TP1 trailing dari puncak (lantai impas), time stop bila < +10 % |
| `tahan` | **kontrol**: beli, tidak melakukan apa pun sampai jendela habis (varian tanpa SL / SL −35 / SL −50) |
| `tangga` | 25 % di TP1, 25 % di TP1×2,5, 25 % di TP1×5, sisa 25 % trailing; SL sampai anak pertama, lalu lantai impas |
| `bertingkat` | tanpa TP; SL keras sampai puncak ≥ +tp1 %, sesudah itu trailing yang menyempit: puncak < 1,5× → trail+15, < 3× → trail, < 6× → trail−10, ≥ 6× → trail−15 (minimum 15 %) |
| `ikutjual` | `baku` + keluar penuh saat ada `kol_alert arah='jual'` dari handle yang sama pada token yang sama (+45 dtk) |
| `ikutjual-murni` | **hanya** aturan jual trader, tanpa SL, tanpa TP, tanpa trailing |
| `+re` | semua mesin di atas, ditambah satu re-entry mekanis: snapshot pertama ≥ keluar + 15 mnt yang harganya ≥ harga keluar, sekali saja |

Biaya identik lib: masuk kena slippage 1,5 % + pct chain + biaya tetap; **setiap jual kena biaya tetap lagi** (itu sebabnya
tangga 4 anak mahal). Grid: baku 36, tahan 3, tangga 32, bertingkat 54, ikutjual 24, ikutjual-murni 3 kombinasi per titik masuk.

## Tabel kandidat (exit terbaik per mesin, modal datar $40)

Kolom "tetangga" = 4 exit tetangga versi `tetanggaDari` lib. "kombinasi +" = berapa kombinasi grid mesin itu yang
tanpaTerbaik > 0 (untuk melihat apakah yang terbaik itu kebetulan atau tidak).

### E1 — rugdalio Solana (n 48)

| mesin | exit | n | menang | total $ | tanpa terbaik $ | paruh 1/2 $ | tetangga $ | hari terbesar | DD $ | tanpa fee $ | kombinasi + | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **tahan** | tanpa SL, keluar di ujung jendela 6 j | 48 | 56 % | **+1.134** | **+826** | +125/+678 | +692 +1.042 +1.134 +1.134 | 48 % | −57 | +1.402 | 3/3 | **LOLOS** |
| ikutjual-murni+re | jual trader saja, tanpa SL | 49 | 53 % | +1.024 | +813 | +125/+665 | +576 +942 +583 +1.024 | 53 % | −60 | +1.286 | 3/3 | LOLOS |
| ikutjual-murni | jual trader saja, tanpa SL | 48 | 52 % | +1.023 | +812 | +125/+664 | +577 +941 +506 +1.023 | 53 % | −60 | +1.282 | 3/3 | LOLOS |
| bertingkat | SL50 arm+100 tr50 | 48 | 48 % | +897 | +650 | +63/+563 | +685 +821 +897 +456 | 50 % | −59 | +1.145 | 54/54 | LOLOS |
| tangga+re | SL50 TP100/250/500 tr45 ts240 | 53 | 53 % | +714 | +591 | +75/+489 | +459 +643 +802 +558 | 53 % | −59 | +980 | 32/32 | LOLOS |
| ikutjual | SL50 TP150/50 tr45 ts240 + jual trader | 48 | 44 % | +666 | +534 | +78/+418 | +359 +594 +525 +647 | 46 % | −62 | +890 | 24/24 | LOLOS |
| **baku (pembanding)** | SL50 TP150/50 tr45 ts240 | 48 | 48 % | +651 | +532 | +78/+416 | +344 +585 +509 +645 | 47 % | −59 | +873 | 36/36 | LOLOS |
| tangga | SL50 TP100/250/500 tr45 ts240 | 48 | 48 % | +581 | +458 | +75/+356 | +374 +510 +772 +517 | 43 % | −59 | +811 | 32/32 | LOLOS |

Semua LOLOS — titik masuknya yang kuat, bukan exitnya. Peringkatnya terbalik dari yang diharapkan: **makin sedikit aturan,
makin besar hasilnya.** `baku` ulangan `bt-contoh.ts` persis (+651,0 / +532,0), jadi mesin saya sebanding dengan lib.

### E2 — Robinhood mcap < $200k (n 343)

| mesin | exit | n | menang | total $ | tanpa terbaik $ | paruh 1/2 $ | tetangga $ | hari terbesar | DD $ | tanpa fee $ | kombinasi + | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **bertingkat** | SL35 arm+100 tr40 ts240 | 343 | 27 % | +2.378 | **+1.816** | +1.050/+245 | +2.309 +1.855 +2.219 +1.795 | 44 % | −887 | +3.707 | 53/54 | **LOLOS** |
| bertingkat+re | SL35 arm+100 tr40 ts240 | 376 | 26 % | +2.338 | +1.776 | +1.112/+143 | +2.202 +1.702 +2.221 +1.725 | 41 % | −955 | +3.782 | 49/54 | LOLOS |
| tahan | SL35, keluar di ujung jendela | 343 | 16 % | +7.290 | +3.605 | +2.091/−223 | +7.486 +6.544 +7.290 +7.290 | 40 % | −1.485 | +8.966 | 3/3 | GAGAL: paruh 2 ≤ 0 |
| ikutjual-murni+re | jual trader saja, tanpa SL | 366 | 21 % | +2.559 | +824 | +1.077/−855 | +2.127 +3.017 −1.015 +2.559 | 58 % | −1.503 | +4.031 | 3/3 | GAGAL: paruh 2 ≤ 0 |
| ikutjual | SL35 TP150/50 tr30 ts60 + jual trader | 343 | 26 % | +713 | +406 | +451/−317 | +600 +370 +589 +479 | 51 % | −830 | +1.935 | 12/24 | GAGAL: paruh 2 ≤ 0 |
| **baku (pembanding)** | SL35 TP150/50 tr30 ts240 | 343 | 26 % | +686 | +378 | +456/−350 | +670 +92 +470 +184 | 47 % | −1.036 | +1.889 | 6/36 | GAGAL: paruh 2 ≤ 0 |
| tangga | SL35 TP100/250/500 tr30 ts240 | 343 | 28 % | +611 | +393 | +439/−246 | +588 +165 +817 +98 | 46 % | −950 | +1.814 | 5/32 | GAGAL: paruh 2 ≤ 0 |
| ikutjual-murni | jual trader saja, tanpa SL | 343 | 21 % | +1.820 | +84 | +392/−695 | +1.526 +2.260 −1.047 +1.820 | 72 % | −1.446 | +3.151 | 1/3 | GAGAL: paruh 2 ≤ 0; satu hari 72 % |

Ini satu-satunya tempat rekayasa exit benar-benar bekerja: **trailing bertingkat mengubah GAGAL jadi LOLOS**, dengan 53 dari
54 kombinasi grid tanpaTerbaik > 0 (jadi bukan satu titik beruntung) dan tetap LOLOS di jendela 2 / 6 / 24 jam. Perhatikan
juga betapa buruk grid lainnya: exit baku hanya 6/36 kombinasi positif, tangga 5/32 — kalau saya hanya melaporkan yang
terbaik, 83–86 % kombinasi yang rugi akan tersembunyi.

### E3 — frankdegods Solana (n 123)

| mesin | exit | n | menang | total $ | tanpa terbaik $ | paruh 1/2 $ | tetangga $ | hari terbesar | DD $ | tanpa fee $ | kombinasi + | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| bertingkat | SL50 arm+60 tr40 ts60 | 123 | 28 % | +5.643 | +2.924 | +2.597/+42 | +5.613 +5.355 +5.613 +5.019 | **90 %** | −218 | +6.535 | 54/54 | GAGAL: satu hari 90 % dari untung |
| tahan | SL50, keluar di ujung jendela | 123 | 32 % | +3.066 | +1.842 | +1.101/+215 | +2.999 +2.554 +3.066 +3.066 | 70 % | −240 | +3.756 | 3/3 | GAGAL: satu hari 70 % |
| baku+re | SL50 TP100/50 tr30 ts240 | 130 | 34 % | +2.476 | +1.229 | +1.198/−118 | +2.346 +2.223 +2.450 +857 | 89 % | −227 | +3.118 | 36/36 | GAGAL: paruh 2 ≤ 0; satu hari 89 % |
| **baku (pembanding)** | SL50 TP150/50 tr30 ts60 | 123 | 27 % | +2.446 | +1.190 | +1.130/−99 | +2.401 +2.269 +2.386 +833 | 86 % | −239 | +3.119 | 36/36 | GAGAL: paruh 2 ≤ 0; satu hari 86 % |
| ikutjual | SL35 TP60/50 tr30 ts240 + jual trader | 123 | 35 % | +2.318 | +1.079 | +1.186/−189 | +2.266 +2.270 +2.334 +755 | **98 %** | −237 | +2.947 | 24/24 | GAGAL: paruh 2 ≤ 0; satu hari 98 % |
| ikutjual-murni | jual trader saja, tanpa SL | 123 | 31 % | +1.944 | +1.014 | +849/−120 | +1.884 +2.030 −266 +1.944 | 78 % | −289 | +2.549 | 3/3 | GAGAL: paruh 2 ≤ 0; satu hari 78 % |
| tangga | SL50 TP100/250/500 tr30 ts240 | 123 | 32 % | +1.334 | +643 | +616/−117 | +1.334 +1.243 +1.399 +495 | 82 % | −225 | +1.891 | 30/32 | GAGAL: paruh 2 ≤ 0; satu hari 82 % |

Tidak ada mesin exit yang bisa menolong E3: 70–98 % untungnya datang dari satu hari, di semua mesin. Angka "+$5.643" itu
adalah satu hari raksasa yang diperbesar oleh trailing longgar, bukan aturan yang bisa diulang.

## Simulasi saldo dari $40 (urut waktu)

Aturan: ukuran posisi = pct × ekuitas (kas + modal posisi terbuka), dibatasi kas bebas → 25 % berarti paling banyak 4 posisi
bersamaan, 50 % berarti 2. Kas dikunci sampai posisi tutup. Sinyal yang datang saat kas < $5 **dilewat** (itu biaya nyata
dari modal kecil). Kolom "batas $100" = ukuran posisi dibatasi $100 — model slippage datar 1,5 % hanya masuk akal untuk
posisi kecil, jadi kolom itu yang paling jujur; kolom tanpa batas menaruh sampai $1.025 di satu token mikro dan tidak
boleh dipercaya.

| titik masuk & mesin | 25 % akhir | 25 % terendah | 25 % rugi beruntun | ambil/lewat | 25 % batas $100 | 50 % akhir | 50 % terendah | 50 % rugi beruntun | ambil/lewat | 50 % batas $100 |
|---|---|---|---|---|---|---|---|---|---|---|
| **E1 tahan** | $1.131 | $35,54 | 10 | 41/7 | **$893** | $2.386 | $34,56 | 6 | 27/21 | **$1.076** |
| E1 ikutjual-murni | $832 | $35,54 | 12 | 41/7 | $731 | $1.589 | $34,56 | 8 | 27/21 | $809 |
| E1 bertingkat | $718 | $35,54 | 10 | 41/7 | $660 | $1.863 | $34,56 | 6 | 28/20 | $928 |
| E1 baku | $415 | $35,54 | 10 | 41/7 | $415 | $1.006 | $34,56 | 6 | 28/20 | $614 |
| E1 tangga | $380 | $35,54 | 10 | 42/6 | $380 | $917 | $34,56 | 6 | 29/19 | $583 |
| E2 bertingkat (LOLOS datar!) | **$16,52** | $16,52 | 3 | **10/333** | $16,52 | **$5,63** | $5,63 | 3 | 8/335 | $5,63 |
| E2 baku | $12,63 | $12,63 | 3 | 12/331 | $12,63 | $7,16 | $7,16 | 3 | 8/335 | $7,16 |
| E3 bertingkat | $19,93 | $19,93 | 11 | 26/97 | $19,93 | $9,54 | $9,54 | 11 | 72/51 | $27,73 |
| E3 tahan | $18,95 | $18,95 | 8 | 14/109 | $18,95 | $6,35 | $6,35 | 11 | 52/71 | $6,35 |
| E3 baku | $19,15 | $19,15 | 11 | 28/95 | $19,15 | $5,82 | $5,82 | 11 | 70/53 | $8,38 |

Tiga hal penting dari tabel ini:

1. **Hanya E1 yang muat di akun $40.** 48 sinyal / 14 hari = 3,4 per hari; akun mengambil 41 dan hanya melewat 7.
   E2 melempar 24 sinyal/hari dan E3 sekitar 9 — akun $40 memblokir dirinya sendiri (4 slot × tahan berjam-jam),
   lalu ekuitas turun di bawah $20 sehingga 25 % × ekuitas < $5 dan **semua sinyal berikutnya dilewat**. E2 berakhir
   $16,52 walaupun angka datar‑$40‑nya +$2.378. Itu bukan kontradiksi: untung datar E2 tertumpuk pada segelintir pemenang
   besar di antara 343 posisi, dan akun kecil tidak sanggup hadir di semuanya.
2. **Titik terendah E1 sangat dangkal** ($34,56–$35,54 dari $40, yaitu −14 %), tapi **rugi beruntun terpanjang 10 posisi
   (25 %) / 6 posisi (50 %)** — secara psikologis itu 10 kekalahan berturut-turut sebelum pemenang datang.
3. 50 % per posisi memberi saldo akhir lebih besar tapi **melewat 21 dari 48 sinyal** (hanya 2 slot). Dengan batas $100,
   25 % dan 50 % hampir sama ($893 vs $1.076) — jadi bedanya sebagian besar adalah efek ukuran posisi yang tak realistis.

## Uji sensitivitas jendela pengamatan (2 / 6 / 24 jam)

Karena "tahan" menang, hasilnya bisa saja cuma "harga 6 jam sesudah alert lebih tinggi" — artefak pilihan jendela.
Uji: exit yang sama, jendela diubah.

| titik masuk & exit | 2 j (total / tanpa terbaik) | 6 j | 24 j | vonis |
|---|---|---|---|---|
| E1 tahan tanpa SL | +845 / +413 LOLOS | +1.134 / +826 LOLOS | +2.048 / +1.567 LOLOS | **stabil, naik monoton** |
| E1 tahan SL −50 | +817 / +385 LOLOS | +1.116 / +808 LOLOS | +2.002 / +1.521 LOLOS | stabil |
| E1 baku SL50 TP150/50 tr45 | +453 / +334 LOLOS | +651 / +532 LOLOS | +694 / +575 LOLOS | stabil tapi selalu di bawah "tahan" |
| E1 ikutjual-murni | +603 / +392 LOLOS | +1.023 / +812 LOLOS | +1.530 / +1.177 GAGAL (satu hari 62 %) | selalu di bawah "tahan" |
| E2 bertingkat SL35 arm+100 tr40 | +2.383 / +1.821 LOLOS | +2.378 / +1.816 LOLOS | +2.310 / +1.748 LOLOS | **sangat stabil** |
| E2 tahan tanpa SL | +3.245 / +1.553 GAGAL | +6.128 / +2.443 GAGAL | +4.985 / +1.300 GAGAL | paruh 2 selalu ≤ 0 |
| E2 baku SL50 TP150/50 tr45 | −358 / −594 GAGAL | −415 / −711 GAGAL | −496 / −791 GAGAL | rugi di semua jendela |
| E3 semua | GAGAL | GAGAL | GAGAL | tidak pernah lolos |

Kesimpulan: E1 dan E2‑bertingkat **bukan** artefak panjang jendela. Menahan lebih lama di E1 terus menambah hasil sampai
24 jam — yang berarti "jual di jam ke‑6" sendiri adalah pilihan sewenang-wenang yang masih menyisakan uang di meja.

## Pemeriksaan artefak "data putus" (penting)

`lib-bt.simulasi` menutup posisi di harga terakhir sebelum jeda snapshot > 15 menit, dengan alasan `data putus`. Itu **aturan
pengukuran, bukan aturan dagang** — bot sungguhan tidak tahu umpan akan berhenti. Kalau untung datang dari situ, angkanya palsu.
Tabel ini memakai exit TETAP untuk semua titik masuk (tahan tanpa SL; baku SL50 TP150/50 tr45 ts240), bukan exit terbaik
per titik masuk, supaya perbandingannya adil.

| titik masuk & mesin | net dari `data putus` | net dari `akhir data` | net exit sungguhan (SL/TP/trailing/time stop) | jalur utuh (tanpa jeda > 15 mnt, penuh 6 j) |
|---|---|---|---|---|
| **E1 tahan** | n 27 → **+96** | n 21 → **+1.039** | — | **n 20 → +1.026** |
| E1 baku | n 27 → +125 | n 6 → +249 | n 15 → +277 | n 20 → +513 |
| E2 tahan | n 86 → −343 | n 257 → +6.471 | — | n 116 → +3.609 |
| E2 baku | n 61 → −107 | n 31 → +125 | n 251 → −433 | n 116 → **−477** |
| **E3 tahan** | n 52 → **+2.345** | n 71 → +666 | — | n 47 → +815 |
| E3 baku | n 47 → −41 | n 27 → +103 | n 49 → +726 | n 47 → **−7** |

- **E1 bersih**: hanya +$96 dari 27 posisi "data putus"; hampir seluruh untung (+$1.039) datang dari 21 posisi yang jalurnya
  utuh sampai ujung jendela. Dibatasi ke jalur yang benar-benar utuh: n 20, +$1.026. (n 20 < 30 → secara formal gagal aturan
  n ≥ 30, tapi per-posisi edge-nya jelas bukan artefak umpan.)
- **E3 kotor**: +$2.345 dari 52 posisi "data putus", dan pada jalur utuh exit baku justru −$7. Angka besar E3 sebagian besar
  adalah harga terakhir sebelum umpan mati.
- E2 di tengah: "tahan" tetap +$3.609 pada jalur utuh, tapi exit baku −$477.

## Yang GAGAL (dengan angkanya)

**Penyaringan titik masuk** (semua dengan exit grid baku lib, modal $40, 14 hari). Dari yang diuji, hanya rugdalio Solana
LOLOS. Yang lain, angka terbaiknya masing-masing:

| aturan masuk | n | total $ | tanpa terbaik $ | kenapa gagal |
|---|---|---|---|---|
| rugdalio Robinhood | 65 | −208 | −264 | tanpa terbaik ≤ 0; paruh 2 ≤ 0; tetangga 0/4 |
| rugdalio semua chain digabung | 115 | +201 | +82 | paruh 2 ≤ 0 |
| frankdegods Robinhood | 146 | −832 | −946 | rugi di kedua paruh, tetangga 0/4 |
| m0f0 Robinhood | 75 | +1.302 | +1.199 | satu hari **100 %** dari untung; paruh 1 ≤ 0 |
| notarandomuser Robinhood | 243 | −563 | −635 | paruh 2 ≤ 0, tetangga 0/4 |
| bluntz_capital Solana / Robinhood | 79 / 58 | −191 / −136 | −195 / −184 | rugi di kedua paruh |
| loganlim_x Robinhood | 160 | −503 | −554 | paruh 2 ≤ 0 |
| konfluensi ≥2 handle/5–30 mnt Solana | 79–112 | −187…−9 | −358…−179 | tanpa terbaik ≤ 0 di semua varian |
| konfluensi ≥2 handle/5–30 mnt Robinhood | 120–171 | −583…−111 | −829…−357 | tanpa terbaik ≤ 0 |
| konfluensi ke‑3 dalam 10 mnt Robinhood | 28 | +104 | +7 | n < 30; kedua paruh ≤ 0 |
| size beli ≥ $1k/$3k/$10k (Solana & RH) | 252–1.749 | −5.700…+361 | −5.850…−858 | semua tanpa terbaik ≤ 0 |
| umur token 0–60 mnt Solana | 348 | +1.287 | +41 | paruh 2 −604; satu hari 72 % |
| mcap $500k–2jt Solana | 348 | +1.721 | +466 | paruh 2 −378; satu hari 74 % |
| mcap < $100k Robinhood | 163 | +768 | +461 | paruh 1 −329; satu hari 68 % |
| caller_post grup alpha < 1 j sebelum alert (Solana) | 164 | +279 | +99 | paruh 1 kosong (caller_post hanya ada di paruh 2) |
| alert pertama token vs lanjutan (kedua chain) | 311–1.986 | −6.414…+490 | −6.742…−765 | semua tanpa terbaik ≤ 0 |
| wb_tape (masuk pada beli tape wallet Solana) | 0 | — | — | **tidak bisa diuji**: `wb_tape` hanya mulai 2026‑09‑10 (6,5 hari), paruh 1 kosong |

**Rekayasa exit yang gagal memberi nilai tambah:**

- **Tangga 25/25/25/25**: lebih buruk daripada TP tunggal 50 % di E1 (+458 vs +532 tanpa terbaik) dan E3 (+643 vs +1.190);
  hanya sedikit lebih baik di E2 (+393 vs +378, dan tetap GAGAL). Empat kali jual = 4 × biaya tetap; pada $40 Solana itu
  $0,83 atau 2 % modal per posisi, sebelum menghitung bahwa anak ketiga (TP1×5) jarang kena.
- **Jual saat alert jual trader**: di E1 hanya 17 dari 48 posisi pernah punya alert jual dari handle yang sama, dan pada
  varian murni hanya **4 posisi** benar-benar keluar lewat jalur itu. Sebagai lapisan di atas SL/TP: E1 +666 vs +651 (+$15),
  E2 +713 vs +686 (+$27), E3 +2.318 vs +2.446 (**−$128**). Sebagai satu-satunya exit: E1 +1.023 vs kontrol diam saja +1.134
  (**−$111**). Kesimpulan: **tidak ada nilainya** — trader yang dipantau menjual terlalu telat, atau tidak mengumumkan sama sekali.
- **Re-entry sesudah TP**: E1 baku +651 → +681, tangga +581 → +714 (terbaik +$133), bertingkat +897 → **+879** (lebih buruk);
  E2 baku +686 → +609 (lebih buruk), bertingkat +2.378 → +2.338 (lebih buruk); E3 campur. Tanda bolak-balik → derau.
  Secara agregat: `bertingkat` 161/162 kombinasi positif vs `bertingkat+re` 157/162, `ikutjual` 60/72 vs `ikutjual+re` 51/72.
- **Stop loss sendiri**: di E1, SL −50 % pada mesin "tahan" hanya memakan $18 dari +$1.134 (+1.134 → +1.116). Jadi SL bukan
  sumber kerugian di sini — tapi juga bukan sumber untung; ia asuransi murah. Yang memakan hasil adalah TP dan trailing ketat.

## Pelajaran

1. **Untuk E1 (rugdalio Solana, satu-satunya yang benar-benar lolos), exit paling sederhana menang.** Beli di snapshot
   pertama ≥ alert + 45 dtk, pasang SL −50 % sebagai asuransi bencana (biayanya $18 dari $1.134), lalu **jangan sentuh
   sampai 6 jam** (24 jam lebih baik lagi: +$2.002 tanpaTerbaik +$1.521). Jangan pasang TP, jangan trailing ketat,
   jangan tangga, jangan ikut jual trader, jangan re-entry. Setiap tambahan aturan menurunkan hasil.
2. **Sizing lebih menentukan daripada exit ketika modal $40.** Aturan sederhana: jangan pakai titik masuk yang melempar
   lebih dari ~4 sinyal/hari. E2 LOLOS pada modal datar tetapi menghancurkan akun $40 ($40 → $16,52) semata-mata karena
   4 slot dan biaya tetap $0,27/fill. Kalau E2 mau dipakai, ia butuh modal ≥ ~$300 atau saringan yang memangkas 343 sinyal
   jadi ≤ 50.
3. **Angka "total $" pada modal datar bukan ramalan saldo.** Selisihnya bisa 150× (E2: +$2.378 datar vs −$23 nyata).
   Setiap kandidat dari keluarga lain sebaiknya wajib melampirkan simulasi saldo sebelum disebut "profit".
4. **Trailing bertingkat adalah satu-satunya rekayasa exit yang menambah nilai**, dan hanya pada titik masuk dengan menang %
   rendah dan ekor panjang (E2: menang 27 %, SL kena 184 dari 343 kali, tapi 79 trailing menutupi semuanya). Pada titik
   masuk dengan menang % tinggi (E1: 56 %) ia justru merugikan.
5. **Selalu pecah hasil per alasan keluar.** E3 terlihat seperti mesin uang (+$5.643) sampai dipecah: 90 % dari satu hari,
   dan pada jalur harga yang utuh exit bakunya −$7.
6. Kombinasi yang rugi jauh lebih banyak daripada yang untung di titik masuk lemah: E2 exit baku 6/36 kombinasi positif,
   tangga 5/32. Di titik masuk kuat (E1) hampir semua kombinasi positif (36/36, 54/54) — itu tanda pembeda yang berguna:
   **kalau hanya 1–2 kombinasi grid yang untung, itu pemilihan, bukan edge.**

## Bug / jebakan di `lib-bt.ts` (tidak saya ubah, sesuai perintah)

1. **`sl: null` bukan "tanpa SL".** Baris 72: `x.sl === null ? Math.min(x.slStruktur ?? hargaMasuk * 0.7, hargaMasuk * 0.95)`
   — bila `slStruktur` tidak diberikan, hasilnya `hargaMasuk * 0.7`, yaitu **stop −30 % yang tersembunyi**, bukan tanpa stop.
   `GRID_EXIT` tidak memakai `sl: null` jadi jebakan ini hanya menggigit pemakai yang menulis exit sendiri. Di `bt-e.ts` saya
   memperlakukan `sl: null` sebagai benar-benar tanpa stop, jadi angka "tahan tanpa SL" saya **tidak** bisa langsung
   dibandingkan dengan `simulasi()` lib pada `sl: null`.
2. **`namaExit` mencetak "SLstruktur" untuk `sl: null`** walaupun tidak ada `slStruktur` — label yang menyesatkan di semua
   laporan. Baca "SLstruktur" di keluaran saya sebagai "tanpa SL".
3. **Exit `data putus` adalah aturan pengukuran, bukan aturan dagang.** Pada dataset ini ia menutup 27/48 posisi E1,
   61/343 E2, dan 47/123 E3 — dan pada E3 ia menyumbang +$2.345 dari +$3.066. Saran: `evaluasi()` sebaiknya ikut melaporkan
   net per alasan, atau setidaknya `% net dari data putus`, supaya artefak ini tidak lolos ke laporan keluarga mana pun.
4. **`jendelaJam` default 6 diam-diam menetapkan lama tahan maksimum.** Karena "tahan sampai ujung jendela" mengalahkan semua
   aturan exit di E1, sebagian besar hasil keluarga lain sebenarnya sedang mengukur "berapa harga 6 jam sesudah sinyal".
   Angka jendela wajib dicantumkan di setiap klaim.
5. **`hariTerbesarPct` hanya membagi dengan jumlah hari yang untung** (baris 112–113), jadi strategi dengan banyak hari rugi
   bisa terlihat kurang terkonsentrasi daripada sebenarnya. Kecil, tapi mempengaruhi gerbang (d).
6. Bukan bug lib, tapi bug saya sendiri yang layak dicatat supaya tidak diulang keluarga lain: versi pertama simulasi saldo
   saya lupa mengurangi kas saat posisi dibuka, sehingga tiap posisi yang tutup "mencetak" modalnya kembali — saldo akhir
   keluar $3,9 juta dan ekuitas negatif. Kalau simulasi saldo Anda menghasilkan angka eksponensial, periksa itu dulu.

## Yang tidak sempat / tidak bisa dikerjakan

- **`wb_tape` (tape wallet Solana whobought) hanya berisi 2026‑09‑10 → 09‑16** (6,5 hari dari 14). Titik masuk berbasis tape
  otomatis punya paruh 1 kosong dan tidak bisa lolos gerbang pecah-waktu. Saya hentikan jalur itu, bukan memaksakannya.
- Saya tidak menguji ukuran posisi dinamis berbasis keyakinan (mis. lebih besar saat likuiditas tinggi) — itu keluarga
  tersendiri dan brief membatasi E pada tangga/trailing/jual-trader/re-entry + sizing 25/50 %.
- Model slippage tetap 1,5 % apa pun ukuran posisi. Semua saldo akhir yang > ~$300 adalah **batas atas**, bukan ramalan;
  kolom "batas $100" lebih dekat ke kenyataan, dan bahkan itu pun mengandaikan bisa menjual di harga snapshot.
