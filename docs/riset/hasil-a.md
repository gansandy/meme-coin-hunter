# Hasil keluarga A — trader × kondisi (17 Sep 2026)

Perintah (berurutan, semuanya dengan `BT_DB=<bt-data.db>`):
```
npx tsx src2/alat/bt-a.ts --modal 40                                   # tahap 1-3
npx tsx src2/alat/bt-a.ts --tahap 4 --modal 40 --tambah                # tahap 4 (ikut jual trader)
npx tsx src2/alat/bt-a.ts --tahap 1 --chains robinhood --jeda 120 --tambah   # ketahanan latensi
npx tsx src2/alat/bt-a.ts --tahap 2,4 --chains solana --jeda 120 --tambah
npx tsx src2/alat/bt-a.ts --tahap 1,2 --geser 180 --tambah             # plasebo (masuk 3 j sesudah alert)
```
KINI 2026-09-16T17:42:36.571Z = MAX(pada) kol_alert; 14 hari; modal $40/posisi; jeda masuk 45 dtk; fee + slippage + biaya tetap dari `lib-bt.ts`.
Cakupan jalur harga (alert beli yang punya snapshot ≥ alert+45 dtk): solana 1704/2500 (68 %), robinhood 2466/3897 (63 %), bsc 864/1079 (80 %), base 218/316 (69 %) — sisanya tidak bisa diuji sama sekali.

## Ringkasan
Dari **639 kombinasi aturan masuk** (tahap 1 kondisi global 95, tahap 2 per handle 75, tahap 3 handle × kondisi 413, tahap 4 exit ikut-jual 56), hanya **3** yang lolos kelima syarat kejujuran
(solana @rugdalio · ikut jual trader; solana @rugdalio; robinhood · mcap < 150k). Sisanya — 636 kombinasi, termasuk semua acuan "SEMUA alert beli" per chain — rugi
atau gagal salah satu syarat (paruh, tetangga, satu-hari). Menyaring alert KOL dengan kondisi umum (umur token, mcap, ukuran beli,
alert ke-n, konfluensi, jam, bendera perilaku bot) **tidak** membalik kerugian dasar: yang tersisa hanya edge per-trader.

## Kandidat LOLOS
| Nama | Aturan masuk PERSIS | Exit | n | menang | total $ | tanpa terbaik $ | paruh 1/2 $ | tetangga | hari terbesar | DD $ | tanpa fee $ | Lolos |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| solana @rugdalio · ikut jual trader | alert beli @rugdalio di solana, keluar saat @rugdalio alert jual (+45 dtk) / batas tahan | SL95 TP999/50 tr45 ts1440 | 58 | 41.4 % | +1610.0 | +1257.1 | +154.7/+1071.3 (18/40) | 4/4 | 58.7 % | -104.6 | +1950.8 | **LOLOS** |
| solana @rugdalio | semua alert beli @rugdalio di solana | SL50 TP150/50 tr45 ts240 | 48 | 47.9 % | +651.0 | +532.0 | +78.3/+415.6 (18/30) | 4/4 | 47 % | -58.9 | +873.2 | **LOLOS** |
| robinhood · mcap < 150k | alert beli robinhood dengan mcap < 150k (diketahui saat alert) | SL35 TP150/50 tr45 ts60 | 241 | 25.7 % | +783.2 | +487.5 | +121.1/+131.0 (113/128) | 4/4 | 58.6 % | -557.8 | +1627.5 | **LOLOS** |

**Baca dulu sebelum memakainya:** dari 3 yang lolos, hanya @rugdalio yang bertahan di uji latensi 120 dtk — dan @rugdalio **sudah diketahui sebelum riset ini**
(disebut di brief), jadi keluarga A tidak menemukan titik masuk baru. `robinhood · mcap < 150k` runtuh menjadi −321 pada jeda 120 dtk (lihat tabel ketahanan)
dan sebaiknya dianggap GAGAL. Dua baris @rugdalio berasal dari sampel yang sama: 48–58 posisi, tetapi hanya **10 token unik**, dan 71–73 % untungnya dari satu token (ALLINU).

## 25 kandidat GAGAL teratas (urut tanpa-terbaik; ini yang akan dipilih kalau syarat dilonggarkan)
| Nama | Aturan masuk PERSIS | Exit | n | menang | total $ | tanpa terbaik $ | paruh 1/2 $ | tetangga | hari terbesar | DD $ | tanpa fee $ | Lolos |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| solana @frankdegods · ikut jual trader | alert beli @frankdegods di solana, keluar saat @frankdegods alert jual (+45 dtk) / batas tahan | SL35 TP999/50 tr45 ts1440 | 141 | 24.8 % | +11103.5 | +7814.9 | +504.0/+6660.5 (60/81) | 4/4 | 85.2 % | -317.5 | +12521.6 | GAGAL — satu hari 85 % dari untung |
| solana SEMUA · ikut jual trader | semua alert beli solana, keluar saat handle yang sama alert jual (+45 dtk) / batas tahan | SL95 TP999/50 tr45 ts1440 | 1990 | 20.3 % | +9169.4 | +5880.9 | -1535.4/+6765.8 (633/1357) | 3/4 | 66.8 % | -4008.8 | +17033.2 | GAGAL — paruh 1 ≤ 0; satu hari 67 % dari untung |
| robinhood @m0f0 · ikut jual trader | alert beli @m0f0 di robinhood, keluar saat @m0f0 alert jual (+45 dtk) / batas tahan | SL95 TP999/50 tr45 ts240 | 78 | 44.9 % | +2834.5 | +2522.7 | -70.2/+2588.3 (22/56) | 4/4 | 100 % | -227.6 | +3332.9 | GAGAL — paruh 1 ≤ 0; satu hari 100 % dari untung |
| robinhood @m0f0 · perilaku konfirmasi ≥ 1 | alert beli @m0f0 di robinhood dengan perilaku konfirmasi ≥ 1 | SL50 TP150/50 tr45 ts60 | 42 | 61.9 % | +1498.3 | +1395.1 | -35.1/+1430.8 (9/33) | 4/4 | 100 % | -69.9 | +1754.1 | GAGAL — paruh 1 ≤ 0; satu hari 100 % dari untung |
| solana @rodotfun · ikut jual trader | alert beli @rodotfun di solana, keluar saat @rodotfun alert jual (+45 dtk) / batas tahan | SL95 TP999/50 tr45 ts240 | 90 | 32.2 % | +1649.4 | +1334.0 | -176.9/+1514.2 (23/67) | 4/4 | 71.5 % | -364.9 | +2105.4 | GAGAL — paruh 1 ≤ 0; satu hari 72 % dari untung |
| robinhood @m0f0 · alert ke-3+ token | alert beli @m0f0 di robinhood dengan alert ke-3+ token | SL50 TP150/50 tr45 ts60 | 65 | 49.2 % | +1372.3 | +1269.1 | -47.3/+1311.8 (14/51) | 4/4 | 100 % | -123.0 | +1693.5 | GAGAL — paruh 1 ≤ 0; satu hari 100 % dari untung |
| robinhood @m0f0 | semua alert beli @m0f0 di robinhood | SL50 TP150/50 tr45 ts60 | 75 | 42.7 % | +1301.8 | +1198.7 | -76.5/+1270.5 (20/55) | 4/4 | 100 % | -160.7 | +1652.5 | GAGAL — paruh 1 ≤ 0; satu hari 100 % dari untung |
| solana @frankdegods | semua alert beli @frankdegods di solana | SL50 TP150/50 tr30 ts60 | 123 | 26.8 % | +2446.0 | +1190.5 | +1130.0/-98.6 (57/66) | 4/4 | 86.3 % | -239.5 | +3119.4 | GAGAL — paruh 2 ≤ 0; satu hari 86 % dari untung |
| solana @resellcalendar · ikut jual trader | alert beli @resellcalendar di solana, keluar saat @resellcalendar alert jual (+45 dtk) / batas tahan | SL95 TP999/50 tr45 ts240 | 70 | 21.4 % | +1743.3 | +1061.0 | -375.3/+1375.1 (28/42) | 4/4 | 55.1 % | -497.3 | +2132.3 | GAGAL — paruh 1 ≤ 0 |
| robinhood @m0f0 · mcap ≥ 2jt | alert beli @m0f0 di robinhood dengan mcap ≥ 2jt | SL50 TP150/50 tr45 ts60 | 43 | 53.5 % | +1145.3 | +1047.4 | -18.1/+1068.7 (4/39) | 4/4 | 100 % | -69.9 | +1377.3 | GAGAL — paruh terlalu kecil; paruh 1 ≤ 0; satu hari 100 % dari untung |
| robinhood @m0f0 · umur < 60 mnt | alert beli @m0f0 di robinhood dengan umur < 60 mnt | SL50 TP150/50 tr45 ts60 | 37 | 56.8 % | +1130.2 | +1027.0 | -39.4/+1067.1 (9/28) | 4/4 | 100 % | -70.0 | +1338.7 | GAGAL — paruh 1 ≤ 0; satu hari 100 % dari untung |
| robinhood @m0f0 · perilaku menambah | alert beli @m0f0 di robinhood dengan perilaku menambah | SL50 TP150/50 tr45 ts240 | 44 | 50 % | +1127.6 | +1024.4 | -40.2/+1065.2 (11/33) | 4/4 | 100 % | -99.1 | +1360.8 | GAGAL — paruh 1 ≤ 0; satu hari 100 % dari untung |
| bsc · jam UTC 06–11 | alert beli bsc dengan jam UTC 06–11 (diketahui saat alert) | SL35 TP150/50 tr45 ts240 | 223 | 15.2 % | +2600.4 | +923.2 | +1164.7/-308.7 (142/81) | 4/4 | 98.3 % | -519.9 | +3398.5 | GAGAL — paruh 2 ≤ 0; satu hari 98 % dari untung |
| bsc · umur 360–1440 mnt | alert beli bsc dengan umur 360–1440 mnt (diketahui saat alert) | SL35 TP60/50 tr45 ts60 | 170 | 25.9 % | +2579.8 | +919.5 | +1028.6/-109.3 (159/11) | 3/4 | 100 % | -420.5 | +3184.8 | GAGAL — paruh 2 ≤ 0; satu hari 100 % dari untung |
| robinhood @m0f0 · beli < $1k | alert beli @m0f0 di robinhood dengan beli < $1k | SL50 TP150/50 tr45 ts60 | 46 | 47.8 % | +993.9 | +901.9 | -30.4/+933.0 (8/38) | 4/4 | 100 % | -108.9 | +1223.4 | GAGAL — paruh 1 ≤ 0; satu hari 100 % dari untung |
| robinhood @m0f0 · perilaku skor ≥ 4 | alert beli @m0f0 di robinhood dengan perilaku skor ≥ 4 | SL50 TP150/50 tr45 ts240 | 28 | 67.9 % | +943.4 | +840.2 | -19.2/+854.8 (5/23) | 4/4 | 99.9 % | -69.9 | +1109.6 | GAGAL — n 28 < 30; paruh terlalu kecil; paruh 1 ≤ 0; satu hari 100 % dari untung |
| robinhood · umur 360–1440 mnt | alert beli robinhood dengan umur 360–1440 mnt (diketahui saat alert) | SL50 TP150/50 tr45 ts60 | 290 | 26.2 % | +1120.7 | +792.9 | +926.7/-429.4 (73/217) | 4/4 | 81.6 % | -757.6 | +2699.8 | GAGAL — paruh 2 ≤ 0; satu hari 82 % dari untung |
| robinhood · ≥ 2 handle lain 30 mnt | alert beli robinhood dengan ≥ 2 handle lain 30 mnt (diketahui saat alert) | SL35 TP150/50 tr45 ts60 | 209 | 23 % | +1055.3 | +727.5 | +1175.4/-551.1 (55/154) | 4/4 | 39.8 % | -1121.2 | +1859.3 | GAGAL — paruh 2 ≤ 0 |
| robinhood @rowdy · perilaku konfirmasi ≥ 1 | alert beli @rowdy di robinhood dengan perilaku konfirmasi ≥ 1 | SL50 TP150/50 tr45 ts60 | 26 | 42.3 % | +799.8 | +650.2 | +650.2/+0.0 (26/0) | 4/4 | 100 % | -91.7 | +1197.7 | GAGAL — n 26 < 30; paruh terlalu kecil; paruh 2 ≤ 0; satu hari 100 % dari untung |
| solana @frankdegods · jam UTC 12–17 | alert beli @frankdegods di solana dengan jam UTC 12–17 | SL35 TP150/50 tr45 ts240 | 33 | 48.5 % | +1077.5 | +586.0 | +529.3/+10.1 (15/18) | 4/4 | 84 % | -74.0 | +1283.7 | GAGAL — satu hari 84 % dari untung |
| robinhood · jam UTC 00–05 | alert beli robinhood dengan jam UTC 00–05 (diketahui saat alert) | SL50 TP150/50 tr45 ts240 | 631 | 24.4 % | +904.0 | +576.2 | +428.2/-65.9 (258/373) | 4/4 | 46.1 % | -2109.1 | +3663.6 | GAGAL — paruh 2 ≤ 0 |
| robinhood @rowdy · mcap ≥ 2jt | alert beli @rowdy di robinhood dengan mcap ≥ 2jt | SL50 TP150/50 tr45 ts60 | 44 | 29.5 % | +716.0 | +566.5 | +613.4/-46.5 (34/10) | 4/4 | 100 % | -113.7 | +1170.8 | GAGAL — paruh 2 ≤ 0; satu hari 100 % dari untung |
| robinhood @rowdy · jam UTC 00–05 | alert beli @rowdy di robinhood dengan jam UTC 00–05 | SL50 TP150/50 tr45 ts60 | 39 | 28.2 % | +690.9 | +541.3 | +647.8/-106.0 (28/11) | 4/4 | 100 % | -139.7 | +1126.2 | GAGAL — paruh 2 ≤ 0; satu hari 100 % dari untung |
| solana @frankdegods · mcap 500k–2jt | alert beli @frankdegods di solana dengan mcap 500k–2jt | SL50 TP150/50 tr45 ts60 | 28 | 28.6 % | +1014.2 | +522.7 | +431.9/-30.4 (11/17) | 4/4 | 79.7 % | -108.4 | +1197.5 | GAGAL — n 28 < 30; paruh 2 ≤ 0; satu hari 80 % dari untung |
| bsc · beli $3k–10k | alert beli bsc dengan beli $3k–10k (diketahui saat alert) | SL35 TP60/50 tr45 ts60 | 285 | 18.2 % | +2138.3 | +478.0 | +955.2/-510.6 (210/75) | 3/4 | 95.7 % | -667.6 | +3097.9 | GAGAL — paruh 2 ≤ 0; satu hari 96 % dari untung |

## Uji ketahanan latensi: aturan yang sama, masuk 120 dtk sesudah alert (bukan 45 dtk)
| Nama | Aturan masuk PERSIS | Exit | n | menang | total $ | tanpa terbaik $ | paruh 1/2 $ | tetangga | hari terbesar | DD $ | tanpa fee $ | Lolos |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| solana @rugdalio [jeda120-modal40] | semua alert beli @rugdalio di solana | SL50 TP150/50 tr45 ts240 | 48 | 52.1 % | +608.8 | +470.1 | +27.2/+401.2 (18/30) | 4/4 | 51.7 % | -59.8 | +925.0 | **LOLOS** |
| solana @rugdalio · ikut jual trader [jeda120-modal40] | alert beli @rugdalio di solana, keluar saat @rugdalio alert jual (+45 dtk) / batas tahan | SL50 TP999/50 tr45 ts1440 | 58 | 41.4 % | +1621.0 | +1285.0 | +159.6/+1095.0 (18/40) | 4/4 | 60.5 % | -107.2 | +1962.4 | GAGAL — satu hari 60 % dari untung |
| robinhood · mcap < 150k [jeda120-modal40] | alert beli robinhood dengan mcap < 150k (diketahui saat alert) | SL35 TP150/50 tr45 ts60 | 237 | 21.9 % | -71.1 | -321.3 | -295.7/-253.2 (109/128) | 1/4 | 0 % | -621.9 | +786.9 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 1/4 positif |

(Baris ini memakai exit terbaik dari grid pada jeda 120 dtk, jadi exitnya bisa berbeda dari baris dasar — itu sengaja: pertanyaannya "apakah aturan masuknya masih menghasilkan apa pun", bukan "apakah satu exit tertentu bertahan".)

## Plasebo: aturan yang sama, tetapi masuk 3 jam SESUDAH alert (sinyalnya sengaja dirusak)
Diuji 170 kombinasi plasebo → **0 lolos**, 13 bertanda tanpa-terbaik positif. Bandingkan dengan varian dasar: 82/639 tanpa-terbaik positif, 3 lolos. Artinya saringan lima syarat memang menolak kebetulan, tetapi "total $ positif" saja sama sekali bukan bukti.

## Bedah 3 aturan yang lolos (`--tahap rinci`)
| Aturan | n posisi | token unik | token terbaik | tanpa token terbaik | net per alasan keluar | hari terbesar (dari net) |
| --- | --- | --- | --- | --- | --- | --- |
| A2 solana @rugdalio (SL50 TP150/50 tr45 ts240) | 48 | **10** | ALLINU +463.9 (71 %) | +187.1 | data putus n27 +125.4 · akhir data n6 +249.0 · trailing n5 +355.3 · time stop n8 −34.8 · SL n2 −43.9 | 13 Sep +327.7 = 50 % |
| A4 solana @rugdalio · ikut jual (SL95 TP999 tr45 ts1440) | 58 | **10** | ALLINU +1182.3 (73 %) | +427.7 | **akhir data n14 +1133.0** · ikut jual n9 +417.6 · data putus n35 +59.4 | 13 Sep +1005.2 = 62 % |
| A1 robinhood mcap < 150k (SL35 TP150/50 tr45 ts60) | 241 | 175 | LIQLORACLE +506.4 | +276.8 | SL n123 −2502.2 · trailing n47 +3127.7 · akhir data n12 +317.1 · time stop n21 −126.9 · data putus n38 −32.4 | 11 Sep +998.5 = 127 % (8 dari 14 hari rugi) |

## Pelajaran
1. **Menyaring alert KOL dengan kondisi umum tidak menolong.** Umur token, mcap, ukuran beli, alert ke-n, konfluensi 30 mnt, jam UTC,
   dan bendera `perilaku_json` bot: dari 95 kombinasi kondisi global, hanya 1 yang lolos (robinhood mcap < 150k) dan itu pun runtuh di uji latensi.
   Semua acuan "SEMUA alert beli" per chain rugi besar (robinhood −8 041, base −757, bsc −1 685 tanpa-terbaik).
2. **Per handle × kondisi: 413 sel diuji, 0 lolos.** Tidak ada satu pun pasangan trader+kondisi baru yang bertahan. Memotong sampel per handle
   membuat n jatuh di bawah 30 dengan cepat — inilah batas dataset 13 hari, bukan sekadar hasil jelek.
3. **Satu-satunya yang bertahan adalah @rugdalio di Solana — dan itu sudah diketahui sebelum riset ini.** Keluarga A tidak menemukan trader baru.
   Lebih penting: 48–58 "posisi" rugdalio hanya berasal dari **10 token**; ALLINU sendirian menyumbang 71–73 %. Tanpa ALLINU sisanya +187 (A2) / +428 (A4).
   Syarat `n ≥ 30` di lib menghitung posisi, bukan peristiwa token yang bebas satu sama lain — jadi kepercayaan kita harus jauh lebih rendah daripada yang disiratkan angka n.
4. **Exit "ikut jual trader" TIDAK terbukti.** Digabung per chain: robinhood −8 848, base −745, bsc −1 543, solana gagal syarat paruh.
   Pada @rugdalio angkanya lolos, tetapi hanya **9 dari 58** posisi benar-benar keluar karena alert jual; +1 133 dari +1 610 berasal dari posisi yang
   menyentuh ujung jendela 24 jam. Jadi yang untung adalah "tanpa SL + tahan 24 jam" pada satu hari (13 Sep), bukan sinyal jualnya.
5. **Latensi masuk adalah penyaring yang paling tajam.** Dengan 120 dtk (bukan 45 dtk) robinhood mcap < 150k berubah dari +487 menjadi −321 dan kedua paruh negatif,
   sedangkan @rugdalio tetap lolos (+470). Usul untuk semua keluarga: jadikan "masih positif pada jeda 120 dtk" syarat wajib ke-6.
6. **Bias cakupan data.** Hanya solana 1704/2500 (68 %), robinhood 2466/3897 (63 %), bsc 864/1079 (80 %), base 218/316 (69 %) alert beli yang punya jalur harga. Token yang tidak pernah dipantau bot (mati cepat / tidak lolos gerbang)
   otomatis tidak ikut diuji, sehingga semua angka di sini condong optimistis.

## Bug / catatan `lib-bt.ts` (tidak diubah, sesuai brief)
- `hariTerbesarPct` dihitung terhadap jumlah hari yang **untung saja**, bukan terhadap total bersih. A4 @rugdalio tercatat 58,7 % padahal 13 Sep
  menyumbang 62 % dari net; aturan "satu hari ≤ 60 %" jadi lebih longgar dari maksudnya. Usul: laporkan juga porsi terhadap net.
- `n` = jumlah posisi, bukan jumlah token unik. Alert berulang pada token yang sama (rugdalio: 58 posisi / 10 token) membuat n terlihat aman padahal tidak.
  Usul: tambahkan `nToken` dan syarat minimal token unik (mis. ≥ 15).
- Exit `"data putus"` (jarak snapshot > 15 mnt) menjual di harga snapshot **sebelumnya** dan memakai porsi besar dari sampel (A2 @rugdalio 27/48 posisi).
  Di dunia nyata tidak ada exit seperti ini; ia menutup posisi pada harga yang kebetulan terakhir terlihat.
- Jumlah posisi berubah mengikuti `jendelaJam` karena `indeksMasuk(minSisa = 3)`: aturan @rugdalio yang sama memberi n 48 (jendela 6 j) dan n 58 (24 j).
  Membandingkan hasil antar keluarga dengan jendela berbeda berarti membandingkan sampel berbeda.
- `tetanggaDari` menilai exit tetangga memakai `total`, bukan `tanpaTerbaik`, sehingga tetangga bisa positif hanya karena satu trade besar.

_Semua 879 baris (angka mentah, termasuk yang gagal) ada di `hasil-a.json`; field `varian` memisahkan dasar / ketahanan / plasebo._
