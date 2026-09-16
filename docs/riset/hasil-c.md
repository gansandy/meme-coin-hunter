# Keluarga C — Struktur on-chain sesudah atensi (17 Sep 2026)

Pelaksana: agen Opus. Data: `bt-data.db` (ekspor 15 hari, KINI = `1789580556571` = 2026-09-16T17:42:36Z), 14 hari,
chain solana + robinhood, modal **$40**, jeda masuk 45 dtk, fee/slippage lib-bt.

**Perintah untuk mengulang** (typecheck lolos, `tsc --noEmit` bersih untuk `bt-c.ts`):

```
BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
  npx tsx src2/alat/bt-c.ts --modal 40
```

## Ringkasan

**Keluarga C GAGAL total: tidak ada satu pun aturan struktur yang lolos, dan tidak ada yang mendekati.** Dari **333
kombinasi** yang diuji (28 aturan × 2 chain × 4 cara masuk × 2 cara hitung n, masing-masing memilih exit terbaik dari
36 exit grid), **0 aturan struktur** lolos uji ketat; hanya 12 baris yang bahkan punya `tanpaTerbaik > 0`, dan 9 di
antaranya adalah baris kontrol rugdalio (bukan aturan struktur) sementara 3 sisanya gagal karena n < 30 atau satu hari
menyumbang 74–93 % untung. Menunggu 5/10/20 menit sesudah alert lalu menyaring dengan likuiditas naik, holder naik,
turnover, volume-baru-vs-likuiditas, atau absorpsi **tidak pernah** mengubah tanda hasil: baseline Solana rugi
−$1.721…−$2.126 (n 392–432) dan Robinhood −$3.018…−$3.780 (n 604–672), dan tidak satu pun saringan struktur membawanya
ke positif. Yang terbaik hanya mengecilkan kerugian per trade dari −$4,92 ke sekitar −$0,4…−$1,3 (tetap negatif); hanya
4 sel struktur (dari 151 sel dengan n ≥ 30 ber-dedupe) yang totalnya positif, dan keempat-empatnya runtuh begitu
posisi terbaik dibuang atau satu hari dipisahkan — mis. solana +20 mnt "liq naik sebelum & sesudah" total +$62 (n 59)
tetapi tanpa-terbaik **−$133**, 0 dari 36 exit grid positif, dan 87 % untung dari satu hari.
Temuan yang paling berguna justru bukan saringan: pada Solana, masuk 10–20 menit sesudah alert menghasilkan
**+$99 / +$10 TANPA fee pada n 1.185 / 1.119** (≈ +$0,01…+$0,08 per trade) tetapi −$3.916 / −$3.812 **dengan** fee —
artinya sesudah menunggu, edge alert praktis nol dan **seluruh kerugian adalah ongkos** (≈ $3,3/trade ≈ 8 % bolak-balik
pada $40). Di Robinhood keadaannya lebih buruk: fitur struktur justru **terbalik** — tersil teratas Δlikuiditas,
Δholder, volume-baru dan Δharga semuanya lebih rugi daripada tersil terbawah (−$10,45 vs −$4,44 per trade untuk
Δlikuiditas), yaitu "struktur yang terlihat paling sehat 10 menit sesudah alert" adalah harga paling mahal untuk dibeli.

## Cakupan data (batas yang harus diketahui)

- Dari 6.397 alert beli (solana 2.500 + robinhood 3.897), hanya **2.830–3.068** yang punya snapshot struktur pra-masuk
  **dan** jalur harga: 2.781 alert tidak punya ≥ 3 snapshot di jendela [alert−35 mnt, alert+N]; dari jumlah itu 1.238
  bahkan **tidak punya snapshot sama sekali** sesudah alert (jadi tidak bisa disimulasikan keluarga mana pun), dan 260
  baru mulai dilacak pada saat alert. Jadi keluarga C hanya bisa bicara tentang token yang **sudah dilacak bot sebelum
  alert** — itu sendiri sebuah seleksi (token yang lebih ramai).
- **`mikro_token` tidak meliput Solana sama sekali.** Isinya hanya robinhood (334 token, 80.547 baris) dan bsc (90 token,
  44.334 baris). Jadi semua fitur rasio beli/jual, pembeli baru, dan absorpsi-mikro **hanya bisa diuji di Robinhood**,
  dan di sana hanya 647 dari 1.865 titik yang punya datanya. Untuk Solana, absorpsi hanya bisa dipakai lewat proxy
  snapshot (volume naik besar sementara harga tertahan).
- `token_snapshots` rapat dan lengkap (~60 dtk; 1.682.343/1.682.737 baris punya likuiditas, 1.639.328 punya holder),
  jadi fitur likuiditas/holder/vol24h dapat dipercaya — kelemahan bukan di kualitas data snapshot.
- Dua cara hitung n dilaporkan: **dedupe** (satu posisi per token per 4 jam — realistis untuk bot) dan **tanpa dedupe**
  (semua alert, sebanding dengan `bt-contoh.ts`). Dedupe memotong n ~60 % dan tidak mengubah kesimpulan mana pun.

## Tabel kandidat — semua baris dengan `tanpaTerbaik > 0` (dari 333 kombinasi)

Angka $ pada modal $40. "tetangga" = 4 exit tetangga lib. Baris `rugdalio` adalah **kontrol**, bukan aturan struktur.

| nama | chain | masuk | exit | n | menang % | total $ | tanpa terbaik $ | paruh 1/2 $ (n) | tetangga $ | hari terbesar % | DD $ | tanpa fee $ | grid+ | LOLOS/GAGAL |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| rugdalio — tunggu 10 mnt *(kontrol)* | solana | +10 mnt, tanpa dedupe | SL50 TP150/50 tr30 ts240 | 32 | 71,9 | +694 | +624 | +231/+342 (12/20) | +220 +517 +606 +694 | 39,8 | −57 | +841 | 36/36 | **LOLOS** |
| rugdalio — masuk seketika, subset sama dgn +10 mnt *(kontrol adil)* | solana | alert+45 dtk, tanpa dedupe | SL50 TP150/50 tr45 ts240 | 32 | 65,6 | +712 | +593 | +98/+456 (12/20) | +393 +641 +570 +705 | 44,9 | −32 | +882 | 36/36 | **LOLOS** |
| rugdalio — tunggu 10 mnt & struktur tidak memburuk (Δliq ≥ 0 & Δholder ≥ 0) | solana | +10 mnt, tanpa dedupe | SL50 TP150/50 tr30 ts240 | 26 | 76,9 | +614 | +543 | +231/+262 (12/14) | +219 +437 +554 +614 | 46,5 | −57 | +753 | 36/36 | GAGAL: n 26 < 30 |
| rugdalio — masuk seketika (replikasi hasil yang sudah diketahui) | solana | alert+45 dtk, tanpa dedupe | SL50 TP150/50 tr45 ts240 | 48 | 47,9 | +651 | +532 | +78/+416 (18/30) | +344 +585 +509 +645 | 47,0 | −59 | +873 | 36/36 | **LOLOS** |
| struktur3 + mikro beli/jual ≥ 1,2 | robinhood | +20 mnt, tanpa dedupe | SL35 TP150/50 tr45 ts60 | 31 | 32,3 | +386 | +294 | +0/+294 (0/31) | +348 +384 +327 +221 | 80,6 | −83 | +546 | 21/36 | GAGAL: paruh 1 kosong (0 posisi); satu hari 81 % dari untung |
| rugdalio — masuk seketika, subset sama dgn +10 mnt | solana | alert+45 dtk | SL35 TP150/50 tr45 ts240 | 13 | 69,2 | +389 | +270 | +16/+216 (3/10) | +189 +389 +280 +393 | 42,9 | −16 | +466 | 36/36 | GAGAL: n 13 < 30 |
| rugdalio — masuk seketika (replikasi) | solana | alert+45 dtk | SL35 TP150/50 tr45 ts240 | 19 | 52,6 | +360 | +241 | +9/+194 (5/14) | +167 +355 +252 +364 | 43,4 | −26 | +457 | 36/36 | GAGAL: n 19 < 30 |
| liq naik sebelum & sesudah alert (Δliq ≥ 3 % di 15 mnt sebelum DAN sesudah) | solana | +10 mnt, tanpa dedupe | SL50 TP60/50 tr30 ts60 | 154 | 37,7 | +402 | +228 | −277/+481 (43/111) | +274 +363 +330 +143 | 72,4 | −273 | +968 | 12/36 | GAGAL: paruh 1 ≤ 0; satu hari 72 % dari untung |
| rugdalio — tunggu 10 mnt & liq +3 % | solana | +10 mnt, tanpa dedupe | SL50 TP150/50 tr30 ts240 | 19 | 68,4 | +284 | +218 | +1/+196 (6/13) | +132 +107 +272 +282 | 75,8 | −57 | +373 | 36/36 | GAGAL: n 19 < 30; satu hari 76 % |
| rugdalio — tunggu 10 mnt | solana | +10 mnt | SL50 TP150/50 tr30 ts240 | 13 | 61,5 | +224 | +165 | +3/+113 (3/10) | +22 +144 +170 +217 | 40,4 | −46 | +267 | 18/36 | GAGAL: n 13 < 30 |
| absorpsi-proxy (vol ≥ 0,5 liq & harga tertahan) | solana | +20 mnt, tanpa dedupe | SL50 TP150/50 tr30 ts60 | 67 | 20,9 | +372 | +161 | −114/+261 (17/50) | +265 +348 +335 +220 | 92,8 | −242 | +623 | 19/36 | GAGAL: paruh 1 ≤ 0; satu hari **93 %** dari untung |
| struktur3 + mikro beli/jual ≥ 1,2 | robinhood | +20 mnt | SL35 TP150/50 tr45 ts60 | 12 | 33,3 | +76 | +0 | +0/+0 (0/12) | +57 +63 +56 +58 | 73,8 | −49 | +123 | 1/36 | GAGAL: n 12 < 30; paruh 1 kosong; satu hari 74 % |

**Aturan masuk PERSIS untuk dua baris struktur yang sempat positif** (keduanya tetap GAGAL):

- *liq naik sebelum & sesudah alert*: pada alert beli KOL di Solana, ambil snapshot terakhir ≤ waktu alert (A) dan
  snapshot terakhir ≤ alert+10 mnt (E). Masuk bila `liq(A)/liq(alert−15 mnt) − 1 ≥ 0,03` **dan** `liq(E)/liq(A) − 1 ≥ 0,03`.
  Harga masuk = snapshot pertama ≥ alert + 10 mnt + 45 dtk. Gagal: paruh 1 −$277, satu hari menyumbang 72 % untung,
  hanya 12 dari 36 exit grid positif.
- *absorpsi-proxy*: masuk pada alert+20 mnt bila `(vol24h(E) − vol24h(A))/liq(E) ≥ 0,5` **dan** `−0,03 ≤ harga(E)/harga(A) − 1 ≤ 0,10`.
  Gagal: satu hari menyumbang 93 % dari seluruh untung — ini satu token beruntung, bukan aturan.

## Tabel lengkap semua aturan (dedupe, n / total $ / $ per trade)

Kolom = cara masuk. `pemicu ≤30 mnt` = masuk pada snapshot **pertama** dalam 30 menit sesudah alert yang memenuhi
syarat (bukan waktu tetap). Bidang lengkap (tanpa-terbaik, paruh, tetangga, DD, tanpa-fee, alasan gagal) untuk
**semua 333 baris** ada di `hasil-c.json`. Tidak ada satu pun sel di bawah ini yang lolos uji. Hanya **4 sel** yang
totalnya positif (ditebalkan), dan semuanya punya tanpa-terbaik **negatif atau nol**: solana +20 mnt liq-naik
(+62 tapi tanpa-terbaik −133), robinhood +5 mnt mikro n_beli/n_jual (+17 / −44), robinhood +20 mnt mikro n_beli/n_jual
(+19 / −16), robinhood +20 mnt struktur3+mikro (+76 / +0,06 dengan n 12).

### Solana

| aturan masuk | +5 mnt | +10 mnt | +20 mnt | pemicu ≤30 mnt |
|---|---|---|---|---|
| baseline (semua alert, tanpa syarat) | n 432 / −2126 / $−4,92 | n 423 / −1727 / $−4,08 | n 392 / −1721 / $−4,39 | — |
| likuiditas +3 % | n 238 / −1112 / $−4,67 | n 233 / −848 / $−3,64 | n 196 / −959 / $−4,89 | n 337 / −437 / $−1,30 |
| likuiditas +10 % | n 176 / −986 / $−5,60 | n 171 / −490 / $−2,87 | n 143 / −788 / $−5,51 | — |
| likuiditas TURUN *(kontrol −)* | n 176 / −1187 / $−6,74 | n 191 / −1038 / $−5,43 | n 199 / −790 / $−3,97 | — |
| holder +10 | n 172 / −1240 / $−7,21 | n 170 / −776 / $−4,57 | n 142 / −819 / $−5,76 | n 196 / −103 / $−0,53 |
| holder +30 | n 157 / −1115 / $−7,10 | n 156 / −643 / $−4,12 | n 130 / −741 / $−5,70 | — |
| holder +3 % | n 128 / −832 / $−6,50 | n 119 / −328 / $−2,75 | n 92 / −500 / $−5,43 | — |
| holder TURUN *(kontrol −)* | n 29 / −189 / $−6,53 | n 33 / −72 / $−2,19 | n 39 / −206 / $−5,28 | — |
| turnover vol24h/liq ≥ 2 | n 372 / −2134 / $−5,74 | n 367 / −1574 / $−4,29 | n 338 / −1522 / $−4,50 | — |
| turnover vol24h/liq ≥ 5 | n 280 / −1458 / $−5,21 | n 285 / −1184 / $−4,15 | n 265 / −1172 / $−4,42 | — |
| volume baru ≥ 0,25×liq | n 234 / −1527 / $−6,53 | n 249 / −1295 / $−5,20 | n 239 / −1181 / $−4,94 | n 324 / −2017 / $−6,23 |
| volume baru ≥ 1×liq | n 170 / −1242 / $−7,30 | n 178 / −915 / $−5,14 | n 166 / −812 / $−4,89 | — |
| harga +5 % (momentum) | n 247 / −1206 / $−4,88 | n 232 / −959 / $−4,13 | n 196 / −963 / $−4,91 | — |
| harga −5 % (dip) | n 126 / −922 / $−7,32 | n 144 / −774 / $−5,38 | n 157 / −671 / $−4,27 | — |
| harga datar ±3 % | n 138 / −253 / $−1,84 | n 130 / −588 / $−4,53 | n 116 / −270 / $−2,33 | — |
| absorpsi-proxy (vol ≥ 0,5 liq & harga tertahan) | n 35 / −115 / $−3,30 | n 40 / −50 / $−1,25 | n 41 / −57 / $−1,40 | n 152 / −748 / $−4,92 |
| struktur3 (liq+3 % & holder+10 & vol ≥ 0,25 liq) | n 92 / −649 / $−7,05 | n 86 / −292 / $−3,40 | n 57 / −284 / $−4,98 | n 139 / −1032 / $−7,42 |
| struktur3 ketat (liq+10 % & holder+30 & vol ≥ 0,5 liq) | n 76 / −584 / $−7,69 | n 73 / −204 / $−2,79 | n 46 / −221 / $−4,80 | — |
| struktur3 + momentum +5 % | n 87 / −587 / $−6,75 | n 81 / −418 / $−5,17 | n 51 / −249 / $−4,89 | — |
| struktur MEMBURUK *(kontrol −)* | n 126 / −684 / $−5,42 | n 133 / −223 / $−1,68 | n 140 / −196 / $−1,40 | — |
| likuiditas ≥ $50k *(kontrol level)* | n 260 / −922 / $−3,54 | n 261 / −1051 / $−4,03 | n 253 / −856 / $−3,38 | — |
| liq naik sebelum & sesudah alert | n 71 / −57 / $−0,80 | n 66 / −27 / $−0,42 | n 59 / **+62** / $1,05 | — |

### Robinhood

| aturan masuk | +5 mnt | +10 mnt | +20 mnt | pemicu ≤30 mnt |
|---|---|---|---|---|
| baseline (semua alert, tanpa syarat) | n 672 / −3208 / $−4,77 | n 651 / −3780 / $−5,81 | n 604 / −3018 / $−5,00 | — |
| likuiditas +3 % | n 439 / −2378 / $−5,42 | n 403 / −3114 / $−7,73 | n 347 / −1871 / $−5,39 | n 562 / −2339 / $−4,16 |
| likuiditas +10 % | n 326 / −2160 / $−6,63 | n 290 / −2486 / $−8,57 | n 254 / −1350 / $−5,32 | — |
| likuiditas TURUN *(kontrol −)* | n 244 / −830 / $−3,40 | n 294 / −1362 / $−4,63 | n 307 / −1494 / $−4,87 | — |
| holder +10 | n 284 / −1500 / $−5,28 | n 292 / −2268 / $−7,77 | n 259 / −1262 / $−4,87 | n 320 / −1234 / $−3,86 |
| holder +30 | n 268 / −1429 / $−5,33 | n 274 / −2260 / $−8,25 | n 246 / −1264 / $−5,14 | — |
| holder +3 % | n 223 / −1263 / $−5,66 | n 231 / −1980 / $−8,57 | n 204 / −928 / $−4,55 | — |
| holder TURUN *(kontrol −)* | n 47 / −165 / $−3,52 | n 54 / −282 / $−5,22 | n 73 / −513 / $−7,03 | — |
| turnover vol24h/liq ≥ 2 | n 549 / −3206 / $−5,84 | n 530 / −3406 / $−6,43 | n 485 / −2770 / $−5,71 | — |
| turnover vol24h/liq ≥ 5 | n 400 / −2220 / $−5,55 | n 405 / −2955 / $−7,30 | n 378 / −1953 / $−5,17 | — |
| volume baru ≥ 0,25×liq | n 394 / −2155 / $−5,47 | n 409 / −2982 / $−7,29 | n 383 / −2343 / $−6,12 | n 471 / −2463 / $−5,23 |
| volume baru ≥ 1×liq | n 282 / −1426 / $−5,06 | n 313 / −2266 / $−7,24 | n 294 / −1699 / $−5,78 | — |
| harga +5 % (momentum) | n 443 / −2384 / $−5,38 | n 398 / −3069 / $−7,71 | n 345 / −1748 / $−5,07 | — |
| harga −5 % (dip) | n 160 / −454 / $−2,84 | n 215 / −1293 / $−6,01 | n 228 / −1264 / $−5,54 | — |
| harga datar ±3 % | n 206 / −930 / $−4,51 | n 177 / −574 / $−3,24 | n 156 / −587 / $−3,76 | — |
| absorpsi-proxy (vol ≥ 0,5 liq & harga tertahan) | n 61 / −390 / $−6,40 | n 63 / −443 / $−7,04 | n 55 / −547 / $−9,94 | n 239 / −1944 / $−8,13 |
| struktur3 (liq+3 % & holder+10 & vol ≥ 0,25 liq) | n 187 / −1338 / $−7,16 | n 171 / −1711 / $−10,01 | n 136 / −770 / $−5,66 | n 255 / −1023 / $−4,01 |
| struktur3 ketat | n 154 / −1170 / $−7,60 | n 136 / −1525 / $−11,21 | n 118 / −613 / $−5,20 | — |
| struktur3 + harga datar ±8 % | n 12 / −65 / $−5,42 | n 13 / −33 / $−2,54 | n 11 / −131 / $−11,95 | — |
| struktur3 + momentum +5 % | n 186 / −1328 / $−7,14 | n 162 / −1665 / $−10,28 | n 130 / −694 / $−5,34 | — |
| struktur MEMBURUK *(kontrol −)* | n 169 / −917 / $−5,43 | n 188 / −964 / $−5,13 | n 208 / −1114 / $−5,36 | — |
| likuiditas ≥ $50k *(kontrol level)* | n 534 / −2237 / $−4,19 | n 496 / −2285 / $−4,61 | n 463 / −2197 / $−4,75 | — |
| liq naik sebelum & sesudah alert | n 169 / −991 / $−5,87 | n 143 / −1311 / $−9,17 | n 116 / −732 / $−6,31 | — |
| mikro beli/jual ≥ 1,5 | n 62 / −206 / $−3,33 | n 51 / −180 / $−3,53 | n 40 / −194 / $−4,86 | n 90 / −350 / $−3,89 |
| mikro beli/jual ≥ 2 & pembeli baru ≥ 20 | n 29 / −84 / $−2,89 | n 22 / −125 / $−5,67 | n 16 / −87 / $−5,45 | — |
| mikro n_beli/n_jual ≥ 1,5 | n 46 / **+17** / $0,36 | n 31 / −42 / $−1,36 | n 23 / **+19** / $0,83 | — |
| mikro absorpsi (jual ≥ 3 % liq & harga ≥ −2 %) | n 154 / −1149 / $−7,46 | n 145 / −1241 / $−8,55 | n 133 / −546 / $−4,11 | n 192 / −1309 / $−6,82 |
| struktur3 + mikro beli/jual ≥ 1,2 | n 17 / −4 / $−0,23 | n 18 / −127 / $−7,08 | n 12 / **+76** / $6,37 | — |

## Apakah fitur struktur membawa informasi sama sekali? (tersil, deskriptif)

N = 10 mnt, exit **tetap** `SL35 TP100/50 tr45 ts240` untuk semua sel, dedupe. Ini **bukan** aturan dagang (batas tersil
dihitung dari populasi 14 hari, jadi in-sample); gunanya hanya melihat apakah $/trade bergerak searah fitur.

| fitur (10 mnt sesudah alert) | chain | tersil bawah | tersil tengah | tersil atas | arah |
|---|---|---|---|---|---|
| Δlikuiditas | solana | n141 $−5,21 (menang 19,1 %) | n141 $−4,39 (19,1 %) | n141 $−3,80 (30,5 %) | naik lemah, tetap rugi |
| Δholder (abs) | solana | n141 $−3,94 (24,1 %) | n141 $−3,99 (19,9 %) | n141 $−5,48 (24,8 %) | **terbalik** |
| turnover vol24h/liq | solana | n141 $−4,37 (20,6 %) | n141 $−3,30 (24,8 %) | n141 $−5,73 (23,4 %) | tanpa arah |
| volume baru / liq | solana | n141 $−2,30 (19,9 %) | n141 $−5,65 (24,8 %) | n141 $−5,46 (24,1 %) | **terbalik** |
| Δharga | solana | n141 $−4,95 (18,4 %) | n141 $−3,77 (20,6 %) | n141 $−4,68 (29,8 %) | tanpa arah |
| likuiditas ($) | solana | n141 $−6,33 (19,9 %) | n141 $−3,69 (27,7 %) | n141 $−3,39 (21,3 %) | naik lemah, tetap rugi |
| Δlikuiditas | robinhood | n217 $−4,44 (18,4 %) | n217 $−5,76 (18,4 %) | n217 **$−10,45** (13,4 %) | **terbalik kuat** |
| Δholder (abs) | robinhood | n217 $−4,85 (18,4 %) | n217 $−4,59 (16,6 %) | n217 **$−11,21** (15,2 %) | **terbalik kuat** |
| turnover vol24h/liq | robinhood | n217 $−4,00 (17,1 %) | n217 $−8,82 (16,1 %) | n217 $−7,83 (17,1 %) | **terbalik** |
| volume baru / liq | robinhood | n217 $−3,76 (15,2 %) | n217 $−6,27 (18,9 %) | n217 **$−10,62** (16,1 %) | **terbalik kuat** |
| Δharga | robinhood | n217 $−4,50 (19,4 %) | n217 $−5,76 (17,5 %) | n217 **$−10,39** (13,4 %) | **terbalik kuat** |
| likuiditas ($) | robinhood | n217 $−9,59 (17,5 %) | n217 $−7,29 (18,9 %) | n217 $−3,77 (13,8 %) | naik, tetap rugi |
| mikro beli/jual | robinhood | n63 $−6,78 (20,6 %) | n63 $−16,70 (4,8 %) | n65 $−7,68 (20,0 %) | tanpa arah |

## Struktur sebagai veto pada satu-satunya edge yang sudah lolos (rugdalio Solana)

Uji terpisah: apakah menunggu + syarat struktur **memperbaiki** sinyal yang sudah terbukti? Semua tanpa dedupe supaya
n sebanding dengan hasil yang sudah diketahui.

| varian | masuk | exit | n | menang % | total $ | tanpa terbaik $ | paruh 1/2 | tetangga | hari terbesar % | DD $ | tanpa fee $ | hasil |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| masuk seketika (replikasi hasil lama) | alert+45 dtk | SL50 TP150/50 tr45 ts240 | 48 | 47,9 | +651 | +532 | +78/+416 | +344 +585 +509 +645 | 47,0 | −59 | +873 | **LOLOS** (cocok dengan brief) |
| **kontrol adil**: masuk seketika, 32 alert yang sama | alert+45 dtk | SL50 TP150/50 tr45 ts240 | 32 | 65,6 | **+712** | **+593** | +98/+456 | +393 +641 +570 +705 | 44,9 | −32 | +882 | **LOLOS** |
| tunggu 10 mnt (tanpa syarat) | +10 mnt | SL50 TP150/50 tr30 ts240 | 32 | 71,9 | +694 | +624 | +231/+342 | +220 +517 +606 +694 | 39,8 | −57 | +841 | **LOLOS** |
| tunggu 10 mnt & struktur tidak memburuk | +10 mnt | SL50 TP150/50 tr30 ts240 | 26 | 76,9 | +614 | +543 | +231/+262 | +219 +437 +554 +614 | 46,5 | −57 | +753 | GAGAL: n 26 < 30 |
| tunggu 10 mnt & liq +3 % | +10 mnt | SL50 TP150/50 tr30 ts240 | 19 | 68,4 | +284 | +218 | +1/+196 | +132 +107 +272 +282 | 75,8 | −57 | +373 | GAGAL: n 19 < 30; satu hari 76 % |

Bacaan yang jujur: **menunggu 10 menit tidak merusak edge rugdalio, tetapi juga tidak memperbaikinya.** Pada 32 alert
yang persis sama, masuk seketika +$712 vs tunggu-10-menit +$694 — seri. Kelihatan "lebih baik" (+694 dari n 32 vs +651
dari n 48) hanya karena 16 alert hilang oleh liputan snapshot, bukan karena menunggu. Menambah syarat struktur di atas
rugdalio justru **membuang trade yang menguntungkan**: veto "struktur tidak memburuk" memotong n 32 → 26 dan total
+694 → +614; veto "liq +3 %" memotong ke n 19 dan +284.

## Pelajaran

1. **Struktur on-chain sesudah alert bukan saringan yang berguna untuk masuk.** 0 dari 333 kombinasi lolos. Fitur
   yang paling sering dipakai orang (likuiditas naik, holder naik, volume tinggi, turnover tinggi) di Robinhood
   **berkorelasi negatif** dengan hasil: makin bagus strukturnya 10 menit sesudah alert, makin mahal harganya dan
   makin rugi ($−10,45 vs $−4,44 per trade). Ini konsisten dengan ide "anti-kejar" yang sudah ada di bot.
2. **Kontrol negatif membuktikan tidak ada sinyal, bukan sekadar sinyal lemah.** "likuiditas TURUN" dan "struktur
   MEMBURUK" kadang **lebih baik** daripada saringan positif (solana +20 mnt: struktur memburuk $−1,40/trade vs
   struktur3 $−4,98/trade). Kalau kontrol negatif mengalahkan kontrol positif, fiturnya tidak membawa arah.
3. **Masalahnya ongkos, bukan pemilihan token.** Solana, masuk 10 mnt sesudah alert, n 1.185 tanpa dedupe:
   **tanpa fee +$99, dengan fee −$3.916**. Pada +20 mnt: tanpa fee +$10, dengan fee −$3.812. Jadi setelah kerumunan
   pertama reda, alert KOL Solana adalah lemparan koin impas, dan ~$3,3/trade (≈ 8 % bolak-balik pada $40) ongkos
   memakannya habis. Tidak ada saringan struktur yang bisa menutup 8 %; yang bisa hanyalah sinyal yang punya edge
   besar (seperti rugdalio, +$13–22/trade) atau ukuran posisi jauh lebih besar.
4. **Menunggu memang mengurangi kerugian pra-fee, tapi tidak cukup.** Solana +5 mnt tanpa fee −$1.192 → +10 mnt +$99.
   Artinya masuk cepat sesudah alert benar-benar membayar harga kejar (≈ $1/trade); menunggu 10 menit menghapusnya.
   Ini pantas dipakai sebagai **penyesuaian latensi** pada sinyal yang sudah terbukti, bukan sebagai sinyal sendiri.
5. **`mikro_token` tidak bisa menjawab pertanyaan Solana.** Semua pekerjaan rasio beli/jual & absorpsi mikro hanya ada
   untuk Robinhood/BSC. Kalau direktur mau menguji absorpsi di Solana (tujuan proyek), datanya harus dikumpulkan dulu;
   proxy snapshot (vol24h vs liq) terlalu kasar — satu-satunya sel yang positif (solana +20 mnt absorpsi-proxy,
   tanpa dedupe +$372) ternyata 93 % untungnya dari satu hari.
6. **Dedupe tidak mengubah kesimpulan** tapi mengubah n besar-besaran (−60 %). Untuk perbandingan antar keluarga,
   perlu sepakat satu konvensi; saya melaporkan keduanya.

## Bug / catatan pustaka `lib-bt.ts` (tidak saya ubah)

1. **`GRID_EXIT` berisi 36 exit, bukan 24** seperti tertulis di komentar (`3 sl × 3 tp1 × 2 trail × 2 ts = 36`).
   Brief juga menyebut "grid exit standar (24)". Angka ini penting karena dipakai untuk menilai berapa banyak
   kombinasi yang diuji; laporan siapa pun yang menulis "24 exit" salah hitung.
2. **`evaluasi().hariTerbesarPct` memakai penyebut "jumlah hari untung saja"**, bukan total bersih
   (`max(hari untung) / Σ(hari untung)`). Jadi syarat "satu hari ≤ 60 %" lebih ketat daripada bunyinya. Selain itu,
   bila `total ≤ 0` nilainya dipaksa 0 — sehingga aturan yang rugi otomatis "lolos" kriteria (d); tidak berbahaya
   karena gagal di kriteria lain, tapi jangan dibaca sebagai "sebaran harian sehat".
3. **`Trade.netTanpaFee` hanya terisi lewat `simulasiLengkap`.** Siapa pun yang memanggil `simulasi()` langsung lalu
   `evaluasi()` akan mendapat `tanpaFee = 0` tanpa peringatan.
4. `tetanggaDari` bisa menghasilkan exit di luar grid (mis. `tp1 = 90` dari `tp1 = 60`), jadi "tetangga" tidak selalu
   sebanding dengan sel grid mana pun. Bukan salah, tapi perlu diingat saat membaca kolom tetangga.
5. Catatan halus di `simulasi`: `puncak` diperbarui **sesudah** pemeriksaan trailing pada iterasi yang sama, jadi
   trailing pada snapshot yang membuat puncak baru masih memakai puncak lama. Ini konservatif (tidak menguntungkan
   hasil), jadi saya biarkan.

## Yang TIDAK saya kerjakan / batas

- Tidak menyentuh server, tidak mengubah `lib-bt.ts`/config/kode bot, tidak commit.
- Fitur konsentrasi holder (50 wallet ≥ 45 %) tidak diuji: `token_snapshots` hanya punya `holder_count`, tidak ada
  sebaran kepemilikan di dataset ekspor.
- BSC tidak diuji (di luar chain keluarga ini) meski `mikro_token` punya 90 token BSC.
- Ambang aturan sengaja bulat dan ditetapkan di muka; saya **tidak** mencari ambang optimal, karena dengan 333
  kombinasi yang semuanya rugi, mengoptimalkan ambang hanya akan menghasilkan kurva yang pas pada satu hari beruntung.
