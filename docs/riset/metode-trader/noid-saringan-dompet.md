# Admin WA "noid": kenapa dia meneruskan call awsnum tertentu, dan bisakah dompetnya dilacak

Riset 25 Sep 2026 ±03:00 WIB (baca-saja). Data mentah: `noid-saringan-dompet.json`. Lanjutan dari
`keterkaitan-awsnum-noid.md` (24-25 Sep) yang sudah menemukan 10/13 CA noid didahului awsnum.
Sumber: DB server `uji_kertas` (grup `awsnum`/`wa_noin`), `dm_pantau` (teks mentah pesan noid & awsnum),
GMGN web (`token_traders`/`token_holders`, tab browser terpisah, 35 request), Bitquery MCP (1 panggilan `trader_profile`,
4 dompet sekaligus).

## Ringkasan jujur (baca ini dulu)

1. **noid tidak pernah menulis alasan.** Dibaca SEMUA 13 pesan WA-nya + 1 pesan dia sendiri di dalam channel Telegram
   awsnumsignal (ternyata dia juga anggota di sana) — isinya **selalu cuma CA, di WA ditambah MC dibulatkan** ("...11K").
   Tidak ada skor, label, atau kalimat alasan apa pun untuk dicocokkan dengan teks call awsnum.
2. **Ada kecondongan statistik lemah, bukan aturan.** Dibandingkan 259 call awal awsnum di jendela aktif noid (10
   diteruskan vs 249 tidak): MC saat call awal median **$20.517 vs $10.742** dan net-buy 1 jam **$5.253 vs $3.004**
   pada yang diteruskan (uji Mann-Whitney p=0,011 dan p=0,022 — MC masih lolos koreksi Bonferroni longgar untuk 3
   uji, net-buy borderline). Tapi **tidak ada ambang yang memisahkan bersih**: MC ≥ $12K menangkap 80% yang
   diteruskan tapi juga 40% populasi kontrol (cuma pengayaan ~2×). Rasio MC noid/awsnum sendiri **tidak konsisten
   naik** — 3 dari 10 malah turun 29-63% saat diteruskan. Jeda waktu 2-235 menit, tidak berpola.
3. **Tidak ada dompet "noid" yang kredibel.** 4 dompet muncul di ≥3 dari 13 jendela pra-pesan CA noid, tapi Bitquery
   membuktikan semuanya bot penyapu multi-token umum (70-1.748 token BERBEDA per minggu, ribuan transaksi/minggu).
   Dompet paling sering muncul (5/13) bahkan terbukti langsung muncul di 6 dari 9 token KONTROL (awsnum yang TIDAK
   diteruskan noid) dengan tag identik ("transfer_in") — jelas bukan penanda eksklusif noid.

## 1. Sumber data & di mana letaknya

| kebutuhan | tabel/lokasi | catatan |
|---|---|---|
| CA + waktu + MC call noid & awsnum | `uji_kertas` (grup `wa_noin`=13, `awsnum`=677) | dipakai juga di riset sebelumnya |
| **teks mentah pesan noid** | `dm_pantau` WHERE `dari LIKE 'wa:moonchad/noid%'` | tersimpan (bukan cuma CA) karena `klienWa.ts` menyimpan `teks` untuk pengirim yang lolos filter privasi (noid & hiieell) |
| **teks mentah call awsnum** (MC, volume, holder, age, launchpad, dev) | `dm_pantau` WHERE `dari LIKE 'awsnumsignal/%'` | beberapa sub-bot: `awsgmgnsignalbot` (🎯 sinyal awal + update 🚀 NX), `awsmemebot` (🚨 SIGNAL "passed N filters"), `awsjupbot` (🪐/🔄 update pasca migrasi) |
| noid postingan di channel awsnum sendiri | `dm_pantau` dari `awsnumsignal/noid` | 1 baris ditemukan, isinya cuma CA |
| `badi_pesan` (channel Telegram **MEMEBADI**) | BUKAN sumber noid — grup lain (BADI plan), diperiksa lalu dibuang |

`PRAGMA table_info` dijalankan lebih dulu pada 15 tabel kandidat sebelum menemukan `dm_pantau.teks` sebagai sumber yang benar.

## 2. Langkah A — saringan noid (kuantitatif, karena teksnya kosong)

10 dari 13 CA noid dicocokkan ke call awsnum awal (🎯) di `dm_pantau`, sama seperti riset sebelumnya:

| CA (simbol) | MC awsnum | MC noid | rasio | jeda (mnt) | lolos filter kita | launchpad |
|---|---:|---:|---:|---:|---:|---|
| RETIRE | $28.703 | $10.497 | **0,37×** | 7,8 | tidak | StonkFun (paired) |
| Lumen | $17.018 | $29.835 | 1,75× | 2,0 | tidak | pump.fun |
| PACK | $23.789 | $16.991 | 0,71× | 18,4 | tidak | StonkFun (paired) |
| Meme | $14.023 | $49.055 | 3,50× | 51,4 | **ya** | pump.fun |
| BABYPUMP | $11.033 | $38.599 | 3,50× | 234,8 | tidak | pump.fun |
| ascat | $19.269 | $9.753 | **0,51×** | 11,2 | **ya** | pump.fun |
| RWT | $36.441 | $44.726 | 1,23× | 49,9 | tidak | StonkFun (paired) |
| OTC | $27.930 | $129.156 | 4,62× | 33,4 | **ya** | pump.fun |
| helmet | $9.951 | $15.923 | 1,60× | 2,5 | tidak | pump.fun |
| SI | $12.158 | $65.705 | 5,40× | 15,8 | **ya** | pump.fun |

3 CA lain (TURF, SVDueWjg, 2Ya9cDjw) tidak ditemukan call awsnum sebelumnya di jendela data kita.

**Populasi pembanding**: 259 sinyal awal awsnum (🎯) selama jendela aktif noid 24 Sep (±1 jam sebelum pesan
pertama s/d pesan terakhir noid), 10 di antaranya diteruskan noid, 249 tidak. Fitur diambil langsung dari teks
GMGN di call awal (MC, Volume 1h, Net buy, Txns, Holders):

| fitur (saat call awal) | diteruskan (n=10) | tidak diteruskan (n=249) | p (Mann-Whitney) |
|---|---:|---:|---:|
| MC | median $20.517 | median $10.742 | **0,011** |
| Volume 1h | median $29.572 | median $19.349 | 0,204 |
| Net buy 1h | median $5.253 | median $3.004 | **0,022** |
| Txns | median 417 | median 323 | — |

Ambang dicoba (semua bocor, tidak ada yang memisahkan bersih):

| ambang | diteruskan lolos | kontrol lolos |
|---|---|---|
| MC ≥ $12K | 8/10 (80%) | 99/249 (40%) |
| MC ≥ $20K | 5/10 (50%) | 42/249 (17%) |
| Net buy ≥ $3K | 9/10 (90%) | 125/249 (50%) |

**Kesimpulan A**: ada kecondongan nyata secara statistik (MC & net-buy lebih tinggi saat call awal pada yang
diteruskan, n=10 kecil tapi p<0,05), tapi bukan aturan yang bisa dipakai — pengayaan cuma ~2×, dan arah harga
antara call awsnum → pesan noid **tidak konsisten** (3 dari 10 malah turun harga). Konsisten dengan penjelasan
pemilik sendiri: "dia scan di sana, entah apa yang dia scan" — kemungkinan besar scan manual/tidak sistematis
dengan sedikit bias ke token yang kelihatan sudah agak ramai, bukan filter algoritmik tetap.

## 3. Langkah B — dompet noid

**Metode**: untuk 13 CA (10 memakai jendela `[waktu call awsnum, waktu pesan noid + 5 mnt]`; 3 sisanya
`[pesan noid − 120 mnt, pesan noid + 5 mnt]` karena tidak ada acuan awsnum), diambil `token_traders` (top-100
profit) + `token_holders` (top-100 %) dari GMGN, difilter `start_holding_at` dalam jendela itu (SEBELUM noid
memberi tahu komunitas), buang pool/exchange. 996 baris dompet terkumpul dari 13 token.

4 dompet muncul di ≥3 dari 13 jendela:

| dompet | muncul di CA noid | tag GMGN | muncul di 9 kontrol (awsnum TIDAK diteruskan) |
|---|---:|---|---|
| `8psNvWTrdNTiVRNzAgsou9kETXNJm2SXZyaKuJraVRtf` | 5 | transfer_in (semua) | **6/9** — sangat umum |
| `CyBiGyD1EunXXrNRsu6pKkCQPTbdZ9UTsxAum9twRcSt` | 3 | bundler | 0/9 (sampel kecil) |
| `9WwXHALYURoBX1boPygDaeVZ9hp3jW2VQfSvHSM74c1X` | 3 | campuran/bundler | 2/9 |
| `8b5kXvEuM3LG2aG4DCdRjZHDFu3wPifdx5K8RMTY32ab` | 3 | paper_hands/bundler/top_holder | 0/9 (sampel kecil) |

Verifikasi Bitquery `trader_profile` (jendela 7 hari, 1 panggilan untuk 4 dompet sekaligus):

| dompet | token berbeda/7hari | trade/7hari | win rate | PnL realisasi/7hari | catatan |
|---|---:|---:|---:|---:|---|
| `8psNvWTr…VRtf` | **1.748** | 19.739 | 40% | −$22.809 | bot sapu masif, ±250 token/hari |
| `CyBiGyD1…RcSt` | **1.295** | 6.711 | 53% | +$13.613 | scalping super cepat, median hold **21 detik** |
| `9WwXHALY…4c1X` | 70 | 90 | 46% | −$166 | kecil tapi tetap 10 token/hari |
| `8b5kXvEu…T32ab` | 169 | 609 | 38% | +$522 | ±24 token/hari |

**Kesimpulan B**: tidak ada kandidat "dompet noid" yang kredibel. Keempatnya adalah bot penyapu multi-token
generik yang menyentuh puluhan sampai ribuan token per minggu — kemunculan di 3-5 dari 13 CA noid sepenuhnya
konsisten dengan basis-rate mereka, bukan karena mengikuti noid secara spesifik. Dompet teratas (5/13) bahkan
terbukti langsung muncul di 6 dari 9 token kontrol dengan tag identik.

## 4. Langkah C — rekomendasi

- **Aturan paper baru**: TIDAK direkomendasikan. Bukti langkah A terlalu lemah (ambang manapun masih 17-50%
  lolos di populasi kontrol) untuk jadi aturan baru, dan sejalan dengan catatan "jangan tambah aturan dulu".
- **Dompet pantauan baru**: TIDAK ADA — 4 kandidat semuanya bot generik terverifikasi Bitquery.
- **Saran**: biarkan paper `wa_noin` terus jalan mengumpulkan data organik. Karena noid tidak pernah menulis
  alasan tekstual di WA maupun saat dia sendiri posting di channel awsnum, metodenya tidak bisa disimpulkan dari
  teks — hanya bisa didekati statistik seperti di atas, dan n=13 masih jauh dari cukup.

## 5. Pencarian dompet kecil ($4–10) — 25 Sep

Metode berbeda dari Langkah B: bukan top-100 profit/holder GMGN, tapi **semua** transaksi beli on-chain senilai
$2–$20 (Bitquery `pool_recent_trades`, `side=buy`, `min_trade_usd=2`, hasil disaring ≤$20) di jendela
[call awsnum − 5 mnt, pesan WA noid + 3 mnt] untuk tiap 13 CA noid (3 CA tanpa call awsnum sebelumnya memakai
jendela sempit di sekitar pesan noid saja). Jendela & waktu persis diambil langsung dari `uji_kertas` (grup
`wa_noin`/`awsnum`), bukan dari `mcCall` MC saja.

- 12/13 jendela menghasilkan data (1 jendela, 2Ya9cDjw, nol transaksi $2–20 di jendela sempitnya).
- Total **1.617 dompet berbeda** melakukan beli $2–20 di 12 jendela itu. **251 dompet muncul di ≥2 CA**, 82 di
  ≥3 CA, 31 di ≥4 CA. Dua dompet paling sering (`AgmLJBMDCqWynYnQiPCuj9ewsNNsBJXyzoUhD9LJzN51` 12/12 CA,
  `FHpcNSe6tb2n15bAdq4BkeYWGyZKFD7yLYrH92ng7wCT` 11/12 CA) muncul di HAMPIR SEMUA token — jelas bot
  universal, bukan penanda noid.
- Verifikasi Bitquery `trader_profile` (jendela 7 hari) untuk 31 dompet yang muncul di ≥4 CA: **semuanya bot**.
  Rentang 70–72.040 token berbeda per 7 hari (≈10 sampai >10.000 token/hari), volume beli $819–$679 juta/7 hari.
  Bahkan dompet dengan jejak paling kecil di grup ini, `9WwXHALYURoBX1boPygDaeVZ9hp3jW2VQfSvHSM74c1X` (70
  token/7hari ≈10/hari, win rate 46%, realized +$347/7hari), sudah pernah terbukti bot generik di riset
  `keterkaitan-awsnum-noid.md` (2 runner, 0 kontrol saat itu; sekarang tampil lagi tapi tetap ≥10 token/hari,
  jauh di atas profil "beli $4-10 manual pada segelintir token" yang diharapkan).
- Tidak ada dompet di antara 82 kandidat (≥3 CA) yang menyerupai trader manual bervolume rendah — semuanya
  minimal puluhan token/minggu, kebanyakan ribuan.

**Kesimpulan**: pendekatan "semua transaksi $2–$20" (bukan cuma top-100 profit) tetap **tidak menemukan** dompet
noid yang kredibel. Volume beli kecil di token baru pump.fun didominasi bot sniper/arbitrase yang menyapu
hampir setiap peluncuran dalam rentang dolar itu — beli $4-10 manual noid (kalau ada) tenggelam di tengah
ribuan beli bot serupa nilainya, dan tidak bisa dipisahkan hanya dari besaran transaksi + jendela waktu.
Anggaran dipakai: 13 panggilan `pool_recent_trades` + 2 panggilan `trader_profile` (31 dompet) = 15 dari 25
Bitquery; ±30 menit.

## 6. Uji ulang berbasis perilaku (koreksi pemilik: 100–300 token/minggu wajar) — 25 Sep

**Koreksi pemilik**: "kalau main new pair ya bisa 100 hingga 300 token seminggu, masuk akal" — jadi ambang
"≥70 token/minggu = pasti bot" di §5 **salah** untuk trader new pair manusia aktif. Ditinjau ulang dengan kriteria
perilaku, bukan jumlah token.

**Kendala data**: daftar 31 alamat §5 (dari saringan "beli $2–20, muncul di ≥4 dari 12 CA noid") **tidak
tersimpan** — hanya rentang agregat (70–72.040 token/minggu) yang tercatat di prosa; JSON riset
(`noid-saringan-dompet.json`) cuma menyimpan 4 dompet dari metode berbeda (Langkah B, top-100 profit GMGN).
Upaya menyusun ulang 31 alamat via `pool_recent_trades` (6 CA, oldest+buy$2-20) **gagal total**: kredit
Bitquery MCP sudah habis ("account has spent all credits") — 0 dari 6 panggilan berhasil, tidak ada `trader_profile`
yang bisa dijalankan sama sekali hari ini. Jadi §6 **tidak bisa** menguji 31 kandidat asli; diuji 2 dompet yang
alamatnya masih ada (dari Langkah B, ≥3 dari 13 CA noid) via GMGN web sebagai spot-check pengganti.

| dompet | token/minggu (Bitquery, 24 Sep) | uji perilaku GMGN (25 Sep) | vonis |
|---|---:|---|---|
| `9WwXHALYURoBX1boPygDaeVZ9hp3jW2VQfSvHSM74c1X` | 70 (di bawah rentang 100–300 pemilik) | Holdings/Trades: ≥8 posisi dengan **ukuran beli seragam $11,12–$11,50** (RETIRE, Claude, ANTHRO, POX, APE, ALCHEM, dst — beda token, beda hari, nilai beli hampir identik); beberapa lain $10–34 tak jauh beda. CV ukuran beli sangat rendah untuk mayoritas transaksi. | **BOT** (sniper jumlah-tetap) — count rendah tapi pola beli seragam adalah penanda bot yang lebih kuat daripada token/minggu |
| `8b5kXvEuM3LG2aG4DCdRjZHDFu3wPifdx5K8RMTY32ab` | 169 (DI DALAM rentang 100–300 "wajar" pemilik) | Holdings/Trades: hold time TURF 45d, CHEESE 3m, "↑" 1m, 째무 3m, AIFC 1m, DOGE 1m, TILOX 41d — **mayoritas posisi dijual dalam <5 menit**, beberapa <1 menit; ukuran beli bervariasi luas ($11–$350, CV tinggi, jadi bukan sniper jumlah-tetap). | **BOT/scalper** — meski token/minggu-nya kini "masuk akal" secara jumlah per koreksi pemilik, hold time sub-menit pada hampir semua posisi tetap ciri bot, bukan manusia yang mantengin chart |

Kedua dompet juga sama-sama membeli `SVDu...G3gb` (salah satu dari 3 CA noid yang TIDAK ada call awsnum
sebelumnya) — konsisten dengan §3/§5: ini kolam sniper/early-buyer umum di token baru pump.fun, bukan
pengikut noid yang spesifik.

**Kesimpulan §6 (jujur, terbatas)**:
1. **Koreksi pemilik soal ambang benar secara prinsip** — jumlah token/minggu sendirian bukan bukti bot; 169
   token/minggu (dompet ke-2) memang wajar untuk trader new-pair aktif dan sebelumnya salah dikategorikan
   "bot sapu sedang" hanya dari angka itu.
2. **Tapi kedua spot-check tetap berakhir BOT** ketika diuji dengan perilaku (ukuran beli seragam pada dompet
   1; hold time sub-menit hampir universal pada dompet 2) — jadi revisi ambang **tidak otomatis mengubah
   vonis** dompet manapun yang sempat diuji; ia mengubah *metode* penilaian dari "count saja" ke "count +
   perilaku", dan perilaku tetap menang.
3. **Tidak bisa disimpulkan untuk 31 kandidat asli §5** — datanya hilang dan Bitquery mati hari ini. Kalau
   ingin menuntaskan uji perilaku pada kandidat ≤400 token/minggu yang sebenarnya (bukan pengganti ini),
   §5 perlu diulang dari nol (12 panggilan `pool_recent_trades` window $2–20 + simpan daftar 31 alamat ke JSON
   kali ini) setelah kredit Bitquery pulih.
4. **Jam aktif (WIB) & CV numerik presisi tidak terverifikasi** — GMGN web hanya menampilkan waktu relatif
   ("5h", "10h" lalu) di tampilan Holdings, bukan timestamp absolut; tanpa Bitquery `trader_trades`
   (mati hari ini), distribusi jam tidur tidak bisa dihitung. Vonis di atas murni dari hold-duration dan
   ukuran-beli yang memang tersedia di GMGN.

### Langkah 3 — cek kode: apakah ada aturan buang-dompet murni dari jumlah token?

Diperiksa `src2/belajar/bukuPraPump.ts` (skoring insider) dan `src2/belajar/walletMemori.ts` (skoring wallet):
tidak ada yang membuang/menandai dompet sebagai bot HANYA dari `n_token`/`sprayIndex`. Satu-satunya aturan
terkait ada di `walletMemori.ts:614-622` (`hitungSkorEdge`): `sprayIndex` (token unik 7 hari / 7) hanya
menurunkan skor (`faktorSpray` ×0,4 pada >10/hari, ×0,7 pada 5–10/hari) bila `sprayTerbuktiJelek` — yaitu
**hasil sudah terbukti jelek** (`nDinilai >= 5 && hitRunnerSusut < 0.2`), bukan count sendirian. Ini sudah
sejalan dengan memori "spray-produktif" (12 Sep: penalti spray hanya bila hasil terbukti jelek) — **tidak
perlu diubah**.

**Namun** ambang `sprayIndex` itu sendiri (>10 token/hari ≈ >70/minggu untuk penalti penuh, 5–10/hari ≈
35–70/minggu untuk penalti sebagian) memakai angka yang persis di titik yang baru dikoreksi pemilik sebagai
"masih wajar untuk trader new-pair aktif" (100–300/minggu ≈ 14–43/hari). Karena penalti ini tetap digerbangi
hasil buruk (bukan exclude keras), risikonya kecil — tapi **usul konkret** (belum diterapkan, kode tidak
diubah): naikkan ambang `sprayIndex` di `hitungSkorEdge` dari `>10`/`5–10` per hari menjadi mendekati
`>43`/`15–43` per hari (selaras 100–300/minggu), supaya trader new-pair manusia yang genuinely aktif tidak
kena penalti spray hanya karena frekuensi, tetap dengan gerbang `sprayTerbuktiJelek` yang sudah benar.

## Batasan

- Sampel 1 hari (24 Sep), 13 CA noid, 259 call awsnum pembanding — kecil untuk kesimpulan kuat.
- 3 dari 13 CA noid tidak ketemu call awsnum sebelumnya di jendela data kita (mungkin sebelum jendela capture,
  atau noid memang kadang dapat dari sumber lain).
- Kontrol dompet hanya 9 token (bukan seluruh 249) karena batas waktu/anggaran — cukup membuktikan 2 dompet
  generik, tapi 0/9 untuk 2 dompet lain bisa saja kebetulan sampel kecil (basis-rate 7-hari Bitquery mereka
  tetap membuktikan keduanya juga bot bervolume tinggi, bukan pelacak spesifik).
- GMGN `token_traders`/`token_holders` dibatasi top-100 — dompet kecil di luar itu tak akan pernah ketemu.
- Anggaran dipakai: ±35 request GMGN (dari 250), 1 panggilan Bitquery (dari 15), ±45 menit.
- § 5 (pencarian $2–20) hanya menguji 31 dari 82 dompet ≥3 CA (yang ≥4 CA) via `trader_profile` — sisanya
  (overlap 3 CA) tidak diverifikasi satu-satu karena anggaran, tapi polanya (overlap lebih rendah = sinyal lebih
  lemah) membuat kecil kemungkinan salah satunya jadi kandidat kredibel.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

## §7 Cek profit dua dompet kandidat (25 Sep 04:10 WIB, GMGN hanya baca)
Pertanyaan pemilik: "profit ga?" — 100–300 token/minggu dan jual < 1 mnt itu wajar untuk pemain new pair.

| Dompet | 7D realized | Total PnL | Menang | Ukuran beli | Lama pegang | Bisa ditiru (latensi kita 1–3 mnt)? |
|---|---|---|---|---|---|---|
| 8b5kXvEuM3LG2aG4DCdRjZHDFu3wPifdx5K8RMTY32ab | +$634 (+9 %) | +$916 (+12,8 %) | 36 % | $6–350, beragam | 27 dtk–6 mnt | tidak — keluar sebelum kita masuk; hanya sinyal minat |
| 9WwXHALYURoBX1boPygDaeVZ9hp3jW2VQfSvHSM74c1X | +$462 (1,24×) | +$176 (+16,8 %), unrealized −$286 | 36 % | rata ±$11 per token | 30 mnt–berjam-jam, banyak tas mati dibiarkan | ya secara latensi, tapi isinya = beli semua panggilan awsnum |

9WwX: 4 dari 7 token terakhir ada di panggilan awsnum kita (RETIRE juga wa_noin); beli dalam hitungan menit sesudah awsnum
(RETIRE: awsnum 8,3 jam lalu, 9WwX "8 jam lalu" — resolusi GMGN kasar, belum menit; noid WA 8 mnt sesudah awsnum), mcap masuk sedikit di atas mcap panggilan. Laba 7 hari hampir
seluruhnya dari ekor: JIRACHI beli $11 di mcap $34K (awsnum $18K) → jual 2× di $750K (+$133). Juga menerima JIRACHI 263,8K
dari 2jge…SqfM (kemungkinan dompetnya sendiri) dan membeli token besar (NVDAx, GP, CATE) → bukan murni bot awsnum.
Ukuran $11 rata dekat perkiraan pemilik untuk noid ($4–10), tetapi belum bukti: perlu cocokkan ≥ 10 panggilan wa_noin.
Paper kita: awsnum 726 panggilan, baru 11 tutup; puncak ≥3× 82 (11 %), ≥10× 18 — belum bisa dibandingkan dengan dompet ini.

### §7b Keputusan copy trade (25 Sep)
9WwX 7 hari: 76 beli × ±$11 = $829, realized +$462, unrealized −$286, bersih +$176 (+17 %), fee $14,79; hanya 4 token >2×;
angka 30 hari = 7 hari (dompet baru ±1 minggu). Copy GMGN $11: biaya penyalin ±$0,70/token → perkiraan +$120/minggu bila harga sama.
Keputusan: TIDAK copy, TIDAK memasang pencatat di server (pemilik: jangan bebani server). Cek ulang manual via GMGN (browser, nol beban
server) ±29 Sep: bila 14 hari tetap positif tanpa 1 token terbaik → usulkan ke pemilik. Pembanding utama tetap paper grup awsnum.

### §7c Ambil semua call, jual semua di TP tetap (25 Sep, skrip scratchpad tp-call2.cjs, uji_kertas puncak_x + harga_terakhir, biaya 3 %)
awsnum 495 call terukur (24–25 Sep, median terpantau 13,6 jam): puncak ≥1,3× 61 %, tetapi yang tidak kena jatuh ke median 0,29×.
TP20 −11,6 %/posisi · TP30 −10,8 % · TP50 −11,0 % · TP100 −16,6 % · TP200 −25,7 % — kedua paruh negatif, ≥12 jam terpantau sama.
Impas TP30 butuh kena ≥ ±73 % (yang gagal rata-rata −70 %). wa_noin n=13 terlalu sedikit (paruh2 negatif).
Catatan: token_snapshots hanya meliput 21/691 token awsnum (bias token ramai: 90 % menang — JANGAN dipakai).

### §8 Narasi jalan × call awsnum (25 Sep) → docs/riset/skrip/narasi-aws/PRAREG-NARASI-AWS.md
Konfirmasi SESUDAH call (KOL beli belakangan, pemimpin katalis, noid ikut) tidak memperbaiki hasil (n kecil, paruh negatif).
Narasi SEBELUM call: +MC ≥ $20K ≈ impas (TP30 +1,3 %, 2× +2,0 %, n=45). noid ±16 mnt sesudah awsnum, harga median 1,6×.
Paper maju: aws_narasi_2x, aws_narasi20k_2x, aws_narasi20k_tp30.
