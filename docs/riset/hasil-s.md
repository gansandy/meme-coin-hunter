# Riset S — simulator jujur: lima cacat `lib-bt.ts` diperbaiki, semua keluarga dijalankan ulang (17 Sep 2026)

Pemicu: review partner AI Astra `astra/jawaban/20260917-1500-arah-strategi.md` §1–§2 + probe
`astra/usulan/20260917-1500-probe-lib-bt.mjs` (SHA-256 source lama `1cdb925d…6b9bc48`).
Seluruh riset A–R memakai `src2/alat/lib-bt.ts`, jadi laporan ini menentukan apakah kesimpulan sebelumnya berdiri.

Perintah:
`BT_DB=<bt-data.db> npx tsx src2/alat/bt-s.ts --seed 200 --out docs/riset/hasil-s`
Uji regresi: `npx tsx src2/alat/uji-lib-bt.ts` (kelima probe Astra + ledger portofolio, harga sintetis).
Angka mentah: `hasil-s.json`. Mesin LAMA direplikasi persis di dalam `bt-s.ts` (`simLama`/`indeksMasukLama`/`loadJalurLama`),
jadi kolom "sebelum" dihitung ulang pada data yang sama — bukan disalin dari laporan lama.

## Putusan

**AP TIDAK lagi lolos. rugdalio tetap TIDAK lolos (seperti sebelumnya), dan sekarang alasannya lebih buruk.**

- **AP**: dengan mesin lama, n 115, total **+$1.066,5**, tanpa-terbaik **+$887,0**, kedua paruh positif → **LOLOS**.
  Dengan mesin jujur, n 69 dari 137 sinyal, total **+$1.163,8** — tetapi **PnL TERVERIFIKASI hanya −$37,6**.
  Seluruh angka positif berasal dari **34 posisi `unresolved`** (data putus > 180 dtk saat posisi terbuka) dengan
  eksposur **$1.456**; skenario stres (sisa −100 %) = **−$1.304,4**. AP gagal syarat lolos ("satu hari 67 % dari untung")
  dan gagal total di skenario stres. **Hasil AP tidak ditentukan oleh data, bukan edge yang terbukti.**
- **rugdalio (Solana)**: sebelum gagal ("paruh 1 ≤ 0"), sesudah tetap gagal dengan alasan sama. Terverifikasi +$286,7
  atas 33 posisi dari 58 sinyal, tapi kontrol masuk ACAK sesudah sinyal sudah memberi rata-rata +$128,4 (terverifikasi +$95,0):
  sebagian besar "edge" adalah memegang token Solana yang sedang panas, bukan waktunya alert.
- **Seluruh alert KOL** (Solana & Robinhood) tetap **rugi besar** setelah biaya, di semua skenario.

## 1. Kelima cacat: direproduksi, lalu diperbaiki

| # | cacat | direproduksi? | perbaikan | uji regresi |
|---|---|---|---|---|
| 1 | jual MUNDUR sebelum data putus (`lib-bt.ts:77` lama): 100 → 110 → 1 memberi **+$4** dari modal $40 | **ya** (`cases.gap`) | kebijakan tetap di muka: gap > `gapMaksDetik` (180 dtk) → posisi **`unresolved`**, sisa dilepas di quote PERTAMA **sesudah** gap (skenario pusat), `netStres` = sisa −100 %, `eksposur` dicatat. Tidak ada yang dibuang diam-diam | `uji-lib-bt.ts` [1]: net −39,60 (bukan +4), keluar menit 20, stres −40, eksposur 44 |
| 2 | `indeksMasuk` butuh ≥ 3 snapshot TERSISA → seleksi jalur yang bertahan | **ya** (`cases.futureCoverage`) | `minSisa` default **1**; semua sinyal masuk ledger: `masuk` / `tanpa_quote` / `data_hilang` / `unresolved`; penyebut laporan = **semua sinyal** | [2] |
| 3 | tanpa TTL entry: diminta +45 dtk, diterima di menit 120 | **ya** (`cases.entryExpiry`) | `ttlMasukDetik` default **120**; tidak ada quote sampai TTL → `tanpa_quote`, tidak masuk | [3] |
| 4 | cache rentang per MENIT: query [15000, 95000] memakai cache [0, 90000] | **ya** (`cases.cache`) | kunci cache **eksak**; hasil tidak pernah memuat baris di luar batas | [4] + hitungan nyata: **1.241 pembacaan** mesin lama memakai rentang cache yang tidak sama persis |
| 5 | TP jual 100 % masih ditagih biaya lagi (laba $37 → $36, waktu keluar salah) | **ya** (`cases.fullTp`) | sisa ≤ 0 → selesai "TP habis" | [5]: net 37,00, satu penjualan, keluar detik 60 |
| + | `timeStopMode` tersembunyi | — | parameter eksplisit `"bersyarat"` (lama: hanya sebelum TP1 & harga < +10 %) vs `"keras"` | [5b] |
| + | `rekonPaper.ts:79` juga menjual sebelum gap | **ya** (baca source) | kebijakan `unresolved` yang sama; ambang tetap 15 mnt (`GAP_REKON_DETIK`) supaya yang berubah hanya ARAH penilaian; `HasilRekon` kini punya `unresolved`/`konsStres`/`eksposur`; syarat "≥ 2 snapshot tersisa" dibuang | `uji-rekon-paper.ts` **lulus** |

Definisi `evaluasi` sekarang ditulis persis di kepala `lib-bt.ts`: `tanpaTerbaik` per paruh dihitung **tanpa-terbaik
masing-masing paruh**; `hariTerbesarPct` berpenyebut **jumlah hari yang untung** (bukan net seluruh hari);
`dd` adalah drawdown penjumlahan trade menurut waktu masuk, **bukan** drawdown ekuitas satu rekening.

## 2. Sebelum vs sesudah (exit BAKU sama untuk semua: SL 25 / TP +150 jual 50 % / trailing 30 / time stop 60 mnt BERSYARAT, modal $40/posisi, jeda 45 dtk, jendela 6 j)

Exit ini ditetapkan **di muka**; exit hasil riset O sengaja tidak dipakai supaya perbandingan tidak dicampur pencarian grid.

| keluarga | sinyal | n sebelum → sesudah | total sebelum → sesudah | **terverifikasi** | unresolved (eksposur) | **stres** | tanpa-terbaik sebelum → sesudah | paruh 1 / paruh 2 (sesudah) | lolos sebelum → sesudah |
|---|---|---|---|---|---|---|---|---|---|
| **AP** post pertama @fomomulti (Solana) | 137 | 115 → **69** | +1.066,5 → +1.163,8 | **−37,6** | 34 ($1.456) | **−1.304,4** | +887,0 → +440,2 | +283,1 / +79,6 (n 37/32) | **LOLOS → GAGAL** (satu hari 67 % dari untung) |
| **RUG** alert beli @rugdalio (Solana) | 58 | 48 → **33** | +352,7 → +556,4 | **+286,7** | 11 ($580) | **−153,3** | +202,5 → +406,2 | −24,9 / +395,9 (n 12/21) | GAGAL → **GAGAL** (paruh 1 ≤ 0) |
| **KOLSOL** semua alert beli KOL (Solana) | 2.500 | 1.704 → **1.296** | −3.727,9 → +1.706,6 | **−4.659,6** | 247 ($10.234) | **−14.213,4** | −4.983,4 → −760,5 | +1.137,3 / −2.349,8 | GAGAL → **GAGAL** |
| **KOLRH** semua alert beli KOL (Robinhood) | 3.897 | 2.466 → **1.930** | −7.828,7 → −6.153,1 | **−5.775,3** | 235 ($9.732) | **−14.848,4** | −8.136,3 → −6.460,7 | +221,4 / −6.883,9 | GAGAL → **GAGAL** |

Sinyal yang TIDAK jadi posisi (dulu dibuang diam-diam, sekarang masuk penyebut):

| keluarga | `tanpa_quote` (tidak ada quote dalam TTL 120 dtk) | `data_hilang` (jalur kosong) |
|---|---|---|
| AP | 54 | 14 |
| RUG | 18 | 7 |
| KOLSOL | 802 | 402 |
| KOLRH | 1.083 | 884 |

Catatan penting: **`total` kolom "sesudah" naik bukan karena strategi membaik**, melainkan karena mesin lama menjual
posisi gap di harga sebelum gap (sering kali harga jelek) sementara mesin baru melepas di quote sesudah gap
(sering kali harga jauh berbeda, ke dua arah). Yang benar dibaca adalah **terverifikasi** dan **stres**, yang
mengurung nilai sebenarnya. Untuk AP selang itu adalah **−$1.304 … +$1.164** dari modal total 69 × $40 —
lebarnya lebih besar dari klaim aslinya.

## 3. Kontrol: masuk ACAK sesudah sinyal, 200 seed, paired per sinyal

Aturan kesempatan identik (TTL, ambang gap, fee, exit, modal); waktu masuk acak seragam 45 dtk – 60 mnt sesudah sinyal;
no-fill = kas tetap dan tetap di penyebut. Dua varian jendela memberi hasil praktis sama, jadi hanya varian
"jendela berakhir bersama sinyal" ditabelkan.

| keluarga | sinyal (pusat) | kontrol rerata | kontrol **terverifikasi** | kontrol **stres** | median | 5–95 % | seed ≥ sinyal | selisih pasangan |
|---|---|---|---|---|---|---|---|---|
| AP | +1.163,8 | −91,3 | −278,5 | −553,9 | −125,2 | −350,8 … +473,3 | **0/200** | +1.255,1 |
| RUG | +556,4 | +128,4 | +95,0 | −96,2 | +114,8 | −9,0 … +295,2 | **0/200** | +428,0 |
| KOLSOL | +1.706,6 | −4.055,1 | −4.128,7 | −8.642,8 | −4.146,1 | −4.818,2 … −3.057,0 | 0/200 | +5.761,7 |
| KOLRH | −6.153,1 | −8.298,2 | −7.998,5 | −12.877,6 | −8.309,2 | −9.185,1 … −7.388,0 | 0/200 | +2.145,1 |

Bacaan yang jujur: 200 seed **bukan** 200 sampel pasar independen — mereka memakai token, hari, dan biaya yang sama.
"0/200" berarti tidak ada penarikan acak yang menyamai angka sinyal **pada skenario pusat**; tetapi angka sinyal pusat
AP sendiri ditentukan oleh 34 posisi yang hasilnya tidak diketahui. Pada perbandingan **terverifikasi**, AP sinyal
(−$37,6) juga lebih baik dari kontrol (−$278,5), namun kedua-duanya negatif: **waktu masuk tepat pada post hanya
mengurangi kerugian, tidak menghasilkan untung yang terbukti.** Untuk rugdalio, kontrol acak terverifikasi +$95,0
vs sinyal +$286,7 — sepertiga "edge" bertahan, dengan n 33 dan paruh 1 negatif.

## 4. Replay SATU REKENING $40 (`src2/alat/lib-portofolio.ts`)

Saldo awal $40, cadangan gas $2, ukuran = 25 % saldo (`gmgnTrade.modalPctSaldo`) dengan lantai $6, maksimum
1 posisi terbuka per chain, tanpa top-up; posisi disimulasi ULANG pada ukuran yang benar-benar dialokasikan
(biaya tetap per tx membuat PnL tidak proporsional terhadap ukuran); TP parsial mengkredit kas pada waktunya sendiri;
drawdown dari **kurva ekuitas menurut waktu**, bukan penjumlahan trade.

| keluarga / varian | saldo akhir | MDD (dari kurva) | terendah | fee | masuk / sinyal | lewat modal | lewat slot | unresolved (eksposur) |
|---|---|---|---|---|---|---|---|---|
| AP, 25 % saldo | **$522,32** | −$400,12 (−57,9 %) | $39,57 | $331,61 | 65 / 69 | 0 | 4 | 34 ($1.291) |
| AP, $8 tetap | $222,50 | −$28,29 (−11,8 %) | $39,61 | $74,42 | 65 / 69 | 0 | 4 | 34 ($285) |
| **AP, 25 % — SKENARIO STRES** (unresolved −100 %, ledger dijalankan ULANG) | **$3,61** | −$46,84 (−92,8 %) | $3,61 | — | **6** / 69 | **63** | 4 | — |
| AP, $8 tetap — stres | $7,02 | −$41,25 (−85,5 %) | $7,02 | — | 5 / 69 | 64 | 4 | — |
| RUG, 25 % saldo | $228,86 | −$68,94 (−27,2 %) | $37,69 | $40,58 | 14 / 33 | 0 | **19** | 4 ($118) |
| RUG, $8 tetap | $106,73 | −$21,22 (−17,8 %) | $38,12 | $17,55 | 14 / 33 | 0 | 19 | 4 ($39) |
| **RUG, 25 % — SKENARIO STRES** | **$41,00** | −$38,25 (−60,4 %) | $15,10 | — | 14 / 33 | 0 | 19 | — |
| RUG, $8 tetap — stres | $54,65 | −$35,21 (−46,0 %) | — | — | 14 / 33 | 0 | 19 | — |

Yang paling penting di tabel ini:

1. **Batas 1 posisi per chain membuang 19 dari 33 sinyal rugdalio** (58 % sinyal keluarga itu tidak dapat diambil
   satu rekening). Menjumlahkan hasil $40-per-posisi seperti laporan A–R **tidak sama** dengan pertumbuhan rekening $40.
2. **Skenario stres AP menghancurkan rekening**: $40 → $3,61, dan 63 dari 69 sinyal berikutnya dilewati karena modal habis.
   Antara $522 dan $3,61 — itulah lebar ketidaktahuan yang disembunyikan penjualan mundur di mesin lama.
3. Fee AP 25 % saldo = $331,61 atas saldo awal $40: biaya **delapan kali modal awal** karena putaran modal yang cepat.

## 5. Sensitivitas: berapa banyak perubahan datang dari TTL dan dari ambang gap

TTL entry (jeda 45 dtk, gap 180 dtk):

| keluarga | TTL 120 dtk (baku) | TTL 300 dtk | TTL 600 dtk | tanpa TTL (mesin lama) |
|---|---|---|---|---|
| AP | n 69, total +1.163,8, verif −37,6 | n 97, +1.887,0, verif +81,5 | n 103, +1.848,3, verif +23,3 | n 122, +1.946,0, verif **−92,8** |
| RUG | n 33, +556,4, verif +286,7 | n 34, +545,5, verif +286,7 | n 37, +529,5, verif +283,4 | n 51, +480,8, verif +276,8 |
| KOLSOL | n 1.296, +1.706,6, verif −4.659,6 | n 1.453, verif −4.846,7 | n 1.573, verif −4.921,9 | n 2.078, verif −5.726,9 |
| KOLRH | n 1.930, −6.153,1, verif −5.775,3 | n 2.079, verif −5.894,3 | n 2.149, verif −5.862,2 | n 2.987, verif −7.032,6 |

Ambang gap (TTL 120 dtk):

| keluarga | gap 180 dtk (baku) | gap 300 dtk | gap 900 dtk (ambang lama rekonPaper) |
|---|---|---|---|
| AP | unres 34, verif −37,6, stres −1.304,4 | unres 12, verif +387,0, stres −46,4 | unres 5, verif +603,2, stres +449,8 |
| RUG | unres 11, verif +286,7, stres −153,3 | unres 10, verif +299,4, stres −100,6 | unres 10, verif +299,4, stres −100,6 |
| KOLSOL | unres 247, verif −4.659,6, stres −14.213,4 | unres 160, verif −2.609,7, stres −8.730,1 | unres 108, verif −2.356,7, stres −6.490,2 |
| KOLRH | unres 235, verif −5.775,3, stres −14.848,4 | unres 125, verif −6.333,1, stres −11.239,7 | unres 96, verif −6.391,4, stres −10.044,6 |

Bacaan: **AP sangat sensitif terhadap ambang gap**; pada gap 900 dtk ia terverifikasi +$603,2 dan bahkan stresnya
positif. Artinya sebagian besar "gap" AP adalah lubang 3–15 menit di liputan snapshot, bukan token mati. Itu tidak
menyelamatkan klaimnya — pada gap 900 dtk AP juga masih gagal syarat lolos — tapi menunjukkan bahwa **masalah utama
AP adalah kualitas data, bukan (hanya) strateginya**. rugdalio sebaliknya hampir tidak berubah oleh ambang gap.

## 6. Yang masih BELUM benar (jangan diklaim sudah beres)

1. **TTL memakai snapshot, bukan quote.** `tanpa_quote` berarti "tidak ada baris `token_snapshots` di jendela TTL",
   bukan "tidak bisa membeli". Bot live mengambil harga pool langsung. Jadi 54 sinyal AP yang gugur bisa jadi
   sebenarnya dapat dieksekusi. Tabel sensitivitas TTL ada supaya ini transparan; jawaban sebenarnya butuh kolektor
   quote beli/jual yang rapat (Astra "fitur/data paling bernilai" nomor 1).
2. **Jendela 6 jam tetap aturan pengukuran, bukan aturan dagang.** Posisi yang keluar dengan alasan "akhir data":
   AP 2 posisi (+$14,3), RUG 1 (+$32,8), KOLSOL 74 (+$427,3), KOLRH 175 (+$1.716,9). Untuk KOLRH ini besar.
3. **Snapshot ±60 dtk masih bisa melewatkan TP, SL, dan urutan keduanya.** `min(snapshot, SL)` bukan harga terburuk
   sebenarnya. Tidak diperbaiki dengan interpolasi (mengarang lintasan lebih buruk daripada mengaku tidak tahu).
4. **Kontrol 200 seed bukan 200 sampel independen.** Tidak ada holdout baru di laporan ini; data tetap ±13 hari yang sama.
5. **Data yang sama sudah dilihat berkali-kali** (riset A–R). Bailey dkk. berlaku: dua paruh yang dipakai berulang
   untuk memilih pemenang bukan holdout.
6. `rekonPaper` sudah diubah → **PERLU DEPLOY** ke server (gerbang paper → live memakai `pnlKonservatifPosisi`).

## 7. Dampak pada riset A–R

Semua laporan A–R memakai mesin lama. Arah biasnya:

- Keluarga yang kesimpulannya **RUGI** (A, B sebagian besar, J, P, Q, KOLSOL/KOLRH di sini) **tidak berubah** —
  mesin jujur membuatnya sama atau lebih rugi pada angka terverifikasi.
- Keluarga yang kesimpulannya **UNTUNG dan bergantung pada posisi "data putus"** harus dianggap **belum terbukti**
  sampai dijalankan ulang. Di laporan bantah-AP, "data putus" = 10 trade; dengan ambang 180 dtk jumlah posisi tak
  tuntas menjadi 34 dari 69. **AP adalah kasus terburuknya dan sekarang terbantah.**
- `hasil-o.md` sudah memakai `simO` sendiri untuk cacat 5, jadi cacat itu tidak otomatis ada di semua hasil O;
  cacat 1–4 tetap berlaku untuk O karena O memakai `loadJalur`/`indeksMasuk` pustaka ini.
- Riset N (Arc) memakai mesin sendiri (`bt-arc-lahir.ts`) dan tidak tersentuh laporan ini.

## 8. Rekomendasi

1. **Jangan majukan AP ke tahap berikutnya.** Bukan karena terbukti rugi, tapi karena **hasilnya tidak ditentukan
   oleh data yang kita punya**. Yang dibutuhkan bukan exit baru: kolektor harga yang tidak bolong.
2. **rugdalio**: terverifikasi positif tetapi gagal paruh 1, n 33, dan lebih dari separuh keuntungannya terulang oleh
   masuk acak sesudah sinyal. Layak dipantau, tidak layak dinaikkan ukurannya.
3. **Prioritas teknis berikutnya**: kolektor quote beli DAN jual pada ukuran nyata dengan stempel waktu — tanpa itu
   setiap laporan berikutnya akan menabrak dinding yang sama (`tanpa_quote` + `unresolved`).
4. Setiap laporan baru **wajib** menyebutkan tiga angka sekaligus: terverifikasi, unresolved + eksposur, dan stres.
   Satu angka "total" saja sudah terbukti menyesatkan.
