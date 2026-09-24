# Backtest AVERAGING bertahap ala Lord Jewawut (tangga 10/20/70) pada CONVICTION & NADIR (25 Sep 2026)

Dikerjakan di laptop (query berat) + SSH baca-saja ke server produksi (`/opt/memehunter/data/hunter.db`, `{readonly:true}`, `nice -n19 timeout 600`, tidak ada tulis/restart/deploy, file sementara di `/tmp` server dihapus setelah selesai). Skrip: `bt-tangga-avg.cjs`.

## ATURAN DIKUNCI (ditulis sebelum dijalankan)

Modal per sinyal **$5** (sama dengan pembanding FULL). **Porsi tak terisi = tetap TUNAI** (hasil 0 untuk porsi itu, BUKAN rugi):

- **FULL** (pembanding): 100% di harga sinyal.
- **T1**: 10% di sinyal, +20% (kumulatif 30%) bila harga ≤0,70× sinyal, +70% (kumulatif 100%) bila ≤0,50×; masa isi 7 hari.
- **T2**: 10% di sinyal, +30% (kumulatif 40%) bila ≤0,60×, +60% (kumulatif 100%) bila ≤0,40×; masa isi 7 hari.
- **T3** (rata-rata naik, "tambah saat terkonfirmasi"): 30% di sinyal, +70% (kumulatif 100%) bila harga ≥1,3× sinyal dalam 24 jam (kalau tidak, tetap 30%).

**EXIT** dihitung dari harga **RATA-RATA terisi** (rata-rata tertimbang harmonik, `Σporsi / Σ(porsi/harga)`, pola sama seperti `src2/belajar/tanggaKol.ts`): **E3** = jual semua begitu harga ≥3× rata-rata; **M3** = 1/3 @3× rata-rata, 1/3 @10× rata-rata, sisa trailing‑stop 50% dari puncak pasca‑10×. Horizon exit **21 hari** sejak sinyal; token mati (diam >24 jam & harga terakhir <5% rata-rata) → nilai 0.

Ini dijalankan seperti yang direncanakan, tidak ada penyimpangan dari aturan di atas.

## Metodologi

- **Titik sinyal "kartu" (CONVICTION)** dan **"nadir" (N0 v2, tanpa survivorship)** disalin **PERSIS** dari `docs/riset/skrip/konviksi-bt/bt-conviction.cjs` dan `docs/riset/skrip/nadir-bt/bt-nadir-v2.cjs` (via replikasi identik di `bt-moonbag-v2.cjs` SEMESTA 1 & 2) — pemicu `evaluasiPemicu` + dedup `layakUlang` untuk kartu; pump≥3× lalu sentuh zona nadir 10–30% dari puncak untuk nadir, TANPA filter "hidup 24 jam" (semesta N0 murni causal).
- **Saringan harga nyata** (dari `bt-moonbag-v2.cjs` BAGIAN S: konfirmasi ≥2 snapshot dalam ±3 menit ≥70% nilai, syarat likuiditas, buang lonjakan 1‑snapshot >20× yang balik <50%) diterapkan pada path SEBELUM dipakai untuk **harga isi tangga** dan **harga TP/trailing**. Harga sinyal (level pertama, 10%/30% awal) TETAP harga entry mentah (tidak disaring), sama seperti semua backtest lain di repo.
- **Biaya**: `net = investedUSD × 0,9875² × grossXW − 0,002×(nBeliTx+nJualTx) − investedUSD`, dihitung **per transaksi beli** (tangga = sampai 3 transaksi beli untuk T1/T2, 2 untuk T3) ditambah per transaksi jual — generalisasi dari formula biaya standar repo (`net = (x·0,9875²·5−biayaTetap)/5−1`) yang sebelumnya selalu mengasumsikan 1 transaksi beli.
- **Batasan metodologis penting (dicatat jujur)**: exit E3/M3 dievaluasi atas **rata-rata isi FINAL** (setelah masa isi 7 hari/24 jam selesai) diterapkan ke **seluruh** path bersih dari sinyal sampai horizon 21 hari — bukan rata-rata berjalan yang diperbarui tiap kali level baru terisi. Ini sesuai literal instruksi ("EXIT dihitung dari harga rata-rata terisi") dan menghindari ambiguitas urutan kejadian, tapi berarti TP yang secara teknis tersentuh SEBELUM tangga selesai terisi (mis. rebound cepat sebelum level 3 sempat mengisi) tetap dihitung memakai rata-rata akhir — sedikit optimis untuk posisi yang TP duluan sebelum isi penuh, sedikit pesimis untuk posisi yang isi penuh dulu baru TP. Modal tak terisi dianggap tunai murni (tanpa bunga/kesempatan lain).
- Server 1 core/2 GB: diproses PER posisi (path mentah dibuang segera sesudah difilter, tidak disimpan semua di memori) — total waktu jalan **66,6 detik** untuk 971 posisi kartu + 189 posisi nadir × 4 varian × 2 exit.

## Data

- **Kartu (CONVICTION)**: 995 event setelah dedup → 971 posisi (0 tanpa token, 24 tanpa snapshot). Solana 403, Robinhood 568.
- **Nadir (N0 v2)**: universe 1630 (alert pertama 3–21 Sep) → 240 pump≥3×, 191 sentuh zona nadir → 189 posisi (2 tanpa entry/path sesudah nadir). Solana 101, Robinhood 88.

## Tabel utama — KARTU (CONVICTION)

| Chain | Varian | Exit | n | Modal terpakai | Mean% ($5) | Mean% (terpakai) | Win% | Total $ | Total $ tanpa2 | MaxDD $ | diff vs FULL (CI90%) |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| solana | FULL | E3 | 403 | 100,0% | 15,0% | 15,0% | 34,0% | $302,64 | $283,40 | $37,71 | - |
| solana | FULL | M3 | 403 | 100,0% | 30,8% | 30,8% | 33,7% | $620,79 | $505,67 | $109,84 | - |
| solana | T1 | E3 | 403 | 67,1% | 53,8% | 77,6% | 57,6% | $1084,19 | $1064,95 | $0,00 | 38,8% [24,8%, 52,4%] |
| solana | T1 | M3 | 403 | 67,1% | 66,7% | 96,4% | 56,8% | $1343,57 | $1218,49 | $6,66 | 35,9% [8,1%, 60,1%] |
| solana | T2 | E3 | 403 | 62,3% | 65,2% | 92,9% | 64,5% | $1312,78 | $1293,55 | $0,09 | 50,1% [33,9%, 65,6%] |
| solana | T2 | M3 | 403 | 62,3% | 76,3% | 110,2% | 64,0% | $1537,77 | $1395,71 | $1,59 | 45,5% [14,2%, 74,6%] |
| solana | T3 | E3 | 403 | 60,4% | 3,3% | -1,6% | 28,8% | $66,58 | $47,34 | $92,54 | -11,7% [-17,6%, -6,3%] |
| solana | T3 | M3 | 403 | 60,4% | 15,2% | 17,6% | 28,8% | $306,57 | $175,97 | $130,33 | -15,6% [-28,5%, -4,7%] |
| robinhood | FULL | E3 | 568 | 100,0% | -9,1% | -9,1% | 26,1% | -$259,28 | -$278,52 | $379,07 | - |
| robinhood | FULL | M3 | 568 | 100,0% | -12,4% | -12,4% | 25,4% | -$351,70 | -$415,87 | $498,70 | - |
| robinhood | T1 | E3 | 568 | 65,5% | 34,7% | 49,5% | 50,7% | $985,09 | $965,85 | $9,41 | 43,8% [33,3%, 51,8%] |
| robinhood | T1 | M3 | 568 | 65,5% | 40,5% | 55,9% | 50,2% | $1151,51 | $941,70 | $26,41 | 52,9% [32,7%, 74,5%] |
| robinhood | T2 | E3 | 568 | 60,3% | 51,2% | 68,2% | 55,5% | $1453,03 | $1433,79 | $7,22 | 60,3% [47,2%, 71,3%] |
| robinhood | T2 | M3 | 568 | 60,3% | 48,9% | 67,5% | 53,7% | $1388,97 | $1157,45 | $12,73 | 61,3% [41,0%, 82,6%] |
| robinhood | T3 | E3 | 568 | 57,9% | -5,5% | -19,0% | 21,0% | -$157,18 | -$176,42 | $260,40 | 3,6% [-1,6%, 8,0%] |
| robinhood | T3 | M3 | 568 | 57,9% | -8,3% | -23,0% | 20,1% | -$235,23 | -$307,05 | $343,64 | 4,1% [-0,4%, 8,9%] |
| gabungan | FULL | E3 | 971 | 100,0% | 0,9% | 0,9% | 29,4% | $43,37 | $24,12 | $149,55 | - |
| gabungan | FULL | M3 | 971 | 100,0% | 5,5% | 5,5% | 28,8% | $269,10 | $153,97 | $197,25 | - |
| gabungan | T1 | E3 | 971 | 66,1% | 42,6% | 61,2% | 53,6% | $2069,27 | $2050,03 | $0,00 | 41,7% [34,4%, 48,3%] |
| gabungan | T1 | M3 | 971 | 66,1% | 51,4% | 72,7% | 52,9% | $2495,08 | $2285,27 | $2,53 | 45,8% [30,6%, 59,3%] |
| gabungan | T2 | E3 | 971 | 61,2% | 57,0% | 78,4% | 59,2% | $2765,81 | $2746,57 | $0,00 | 56,1% [45,7%, 65,1%] |
| gabungan | T2 | M3 | 971 | 61,2% | 60,3% | 85,2% | 58,0% | $2926,74 | $2695,22 | $0,00 | 54,7% [38,5%, 69,6%] |
| gabungan | T3 | E3 | 971 | 58,9% | -1,9% | -11,7% | 24,2% | -$90,60 | -$109,84 | $122,55 | -2,8% [-8,0%, 1,3%] |
| gabungan | T3 | M3 | 971 | 58,9% | 1,5% | -6,2% | 23,7% | $71,34 | -$59,26 | $188,84 | -4,1% [-10,5%, 1,1%] |

## Tabel utama — NADIR (N0 v2)

| Chain | Varian | Exit | n | Modal terpakai | Mean% ($5) | Mean% (terpakai) | Win% | Total $ | Total $ tanpa2 | MaxDD $ | diff vs FULL (CI90%) |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| solana | FULL | E3 | 101 | 100,0% | 10,0% | 10,0% | 34,7% | $50,49 | $31,24 | $21,14 | - |
| solana | FULL | M3 | 101 | 100,0% | 14,1% | 14,1% | 34,7% | $71,40 | $8,68 | $27,01 | - |
| solana | T1 | E3 | 101 | 65,3% | 74,8% | 98,5% | 70,3% | $377,67 | $358,44 | $0,08 | 64,8% [43,2%, 86,6%] |
| solana | T1 | M3 | 101 | 65,3% | 40,6% | 66,1% | 70,3% | $204,98 | $126,55 | $1,16 | 26,5% [10,3%, 42,2%] |
| solana | T2 | E3 | 101 | 58,1% | 82,1% | 112,3% | 75,2% | $414,60 | $395,36 | $0,38 | 72,1% [50,2%, 95,5%] |
| solana | T2 | M3 | 101 | 58,1% | 44,8% | 72,8% | 75,2% | $226,27 | $137,46 | $0,38 | 30,7% [14,5%, 46,4%] |
| solana | T3 | E3 | 101 | 75,7% | -2,9% | -5,8% | 27,7% | -$14,47 | -$33,71 | $36,82 | -12,9% [-20,2%, -5,0%] |
| solana | T3 | M3 | 101 | 75,7% | -4,9% | -4,3% | 26,7% | -$24,59 | -$74,54 | $56,54 | -19,0% [-35,5%, -6,1%] |
| robinhood | FULL | E3 | 88 | 100,0% | 11,2% | 11,2% | 36,4% | $49,37 | $30,12 | $20,09 | - |
| robinhood | FULL | M3 | 88 | 100,0% | -0,3% | -0,3% | 36,4% | -$1,47 | -$67,64 | $77,47 | - |
| robinhood | T1 | E3 | 88 | 66,0% | 48,7% | 72,4% | 60,2% | $214,33 | $195,09 | $3,52 | 37,5% [8,1%, 61,8%] |
| robinhood | T1 | M3 | 88 | 66,0% | 33,3% | 60,4% | 59,1% | $146,36 | $90,72 | $3,52 | 33,6% [4,1%, 56,9%] |
| robinhood | T2 | E3 | 88 | 59,1% | 59,9% | 87,7% | 62,5% | $263,67 | $244,43 | $2,99 | 48,7% [26,6%, 68,4%] |
| robinhood | T2 | M3 | 88 | 59,1% | 27,1% | 61,6% | 61,4% | $119,26 | $69,80 | $6,95 | 27,4% [4,0%, 45,6%] |
| robinhood | T3 | E3 | 88 | 72,2% | 10,2% | 0,1% | 29,5% | $44,86 | $25,61 | $17,80 | -1,0% [-8,5%, 8,5%] |
| robinhood | T3 | M3 | 88 | 72,2% | -2,1% | -12,8% | 29,5% | -$9,22 | -$66,42 | $65,04 | -1,8% [-8,1%, 5,1%] |
| gabungan | FULL | E3 | 189 | 100,0% | 10,6% | 10,6% | 35,4% | $99,86 | $80,61 | $29,41 | - |
| gabungan | FULL | M3 | 189 | 100,0% | 7,4% | 7,4% | 35,4% | $69,93 | -$3,86 | $43,48 | - |
| gabungan | T1 | E3 | 189 | 65,7% | 62,6% | 86,3% | 65,6% | $592,00 | $572,76 | $2,79 | 52,1% [37,1%, 67,7%] |
| gabungan | T1 | M3 | 189 | 65,7% | 37,2% | 63,5% | 65,1% | $351,34 | $271,42 | $2,89 | 29,8% [12,9%, 45,3%] |
| gabungan | T2 | E3 | 189 | 58,6% | 71,8% | 100,8% | 69,3% | $678,27 | $659,03 | $0,37 | 61,2% [48,4%, 74,0%] |
| gabungan | T2 | M3 | 189 | 58,6% | 36,6% | 67,6% | 68,8% | $345,53 | $256,72 | $0,41 | 29,2% [15,9%, 43,2%] |
| gabungan | T3 | E3 | 189 | 74,1% | 3,2% | -3,1% | 28,6% | $30,39 | $11,15 | $21,56 | -7,4% [-13,1%, -0,1%] |
| gabungan | T3 | M3 | 189 | 74,1% | -3,6% | -8,2% | 28,0% | -$33,81 | -$96,62 | $58,32 | -11,0% [-19,5%, -2,4%] |

`diff vs FULL` = rata-rata selisih mean%($5) per posisi (T − FULL), bootstrap 1000× **resample per hari** (bukan per posisi, supaya tidak menganggap hari ramai sebagai lebih banyak bukti independen), CI90% = persentil 5–95.

## Seberapa sering level 2/3 terisi, dan hasil posisi yang terisi PENUH (apakah averaging menangkap "pisau jatuh")

| Semesta | Chain | Varian | Level2 terisi | Level3/terisi‑penuh | n terisi penuh (% dari n) | Mean%($5) terisi penuh — E3 | — M3 |
|---|---|---|---:|---:|---|---:|---:|
| kartu | gabungan | T1 | 72,4% | 59,5% | 578 (59,5%) | 65,9% | 80,1% |
| kartu | gabungan | T2 | 66,5% | 52,0% | 505 (52,0%) | 97,7% | 101,9% |
| kartu | gabungan | T3 | 41,3% (lvl2=lvl "naik") | — | 401 (41,3%) | 5,7% | 11,5% |
| nadir | gabungan | T1 | 74,6% | 58,2% | 110 (58,2%) | 98,2% | 54,0% |
| nadir | gabungan | T2 | 65,6% | 48,1% | 91 (48,1%) | 129,3% | 57,0% |
| nadir | gabungan | T3 | 63,0% | — | 119 (63,0%) | 9,4% | -2,5% |

Level dalam (≤0,50×/≤0,40×, "pisau jatuh") terisi pada **48–60%** posisi (T1/T2, kedua semesta) — bukan kasus langka. Pada subset yang **terisi penuh**, hasil rata-rata JAUH lebih tinggi lagi (mis. nadir T2/E3 terisi-penuh: **+129%** dari $5) — averaging BUKAN sekadar menghindar dari yang jelek; ketika harga benar-benar jatuh ke level dalam dan sempat pulih ke 3×/10× dari rata-rata yang jauh lebih rendah, hasilnya sangat besar. Ini konsisten dengan tesis "tangga menangkap pisau jatuh yang akhirnya memantul" — TAPI perlu diingat token yang **tidak pernah** pulih (mati total) juga masuk subset ini dengan nilai 0 pada exit tersebut, jadi angka di atas sudah termasuk kegagalan.

## Stabilitas paruh waktu (3–12 Sep vs 13–24 Sep, gabungan chain, mean%($5))

| Semesta | Varian/Exit | Awal (3–12 Sep) | Akhir (13–24 Sep) |
|---|---|---:|---:|
| kartu | FULL/E3 | -0,1% (n=548) | +2,2% (n=423) |
| kartu | T1/E3 | +43,7% | +41,3% |
| kartu | T2/E3 | +55,4% | +59,0% |
| kartu | T1/M3 | +67,0% | +31,2% |
| kartu | T2/M3 | +76,1% | +39,8% |
| nadir | FULL/E3 | +11,5% (n=74) | +10,0% (n=115) |
| nadir | T1/E3 | +59,0% | +65,0% |
| nadir | T2/E3 | +69,5% | +73,3% |
| nadir | T1/M3 | +57,6% | +24,1% |
| nadir | T2/M3 | +58,0% | +22,8% |

**E3 STABIL** di kedua paruh (kartu T2/E3: 55%→59%; nadir T2/E3: 70%→73%) — bukan artefak periode awal. **M3 TIDAK stabil**: turun tajam di paruh kedua pada kedua semesta (kartu T2/M3 76%→40%; nadir T2/M3 58%→23%), menandakan sebagian besar keunggulan M3 ditarik oleh sedikit runner ekstrem di paruh awal (3–12 Sep), bukan efek yang berulang.

## Kesimpulan

- **Varian terbaik secara konsisten: T2 (10/30/60, ambang isi 0,60×/0,40×)**, disusul dekat oleh T1 (10/20/70, ambang 0,70×/0,50×) — keduanya MENGALAHKAN FULL di **SEMUA** kombinasi semesta×chain×exit yang diuji (12 dari 12), dengan CI90% bootstrap-per-hari yang **seluruhnya di atas nol** kecuali robinhood‑nadir (masih positif tapi n kecil, CI lebar). T3 (tambah saat konfirmasi naik) TIDAK membantu — flat atau NEGATIF vs FULL di hampir semua kombinasi kartu, dan negatif signifikan di nadir‑solana & nadir‑gabungan.
- **Signifikansi**: keunggulan T1/T2 atas FULL besar (+30% s/d +72% dari modal $5) dan CI90% bootstrap per‑hari TIDAK menyentuh nol pada 20 dari 24 baris T1/T2 (kecuali robinhood‑nadir T1/T3‑ish yang tetap positif tapi tidak seketat). ini BUKAN cuma efek 1-2 outlier: kolom "tanpa 2 terbaik" tetap besar dan positif untuk semua baris T1/T2.
- **Stabilitas paruh waktu**: E3 stabil (edge T1/T2 bertahan penuh di kedua paruh 3–12 vs 13–24 Sep); **M3 tidak stabil** — sebagian besar keunggulannya berasal dari runner ekstrem paruh awal dan menyusut tajam di paruh kedua. **Rekomendasi bila memilih satu kombinasi: T2 + E3** (paling stabil DAN paling tinggi mean% di 4 dari 6 grup chain×semesta).
- **Sebab utama edge T1/T2 bukan sekadar "beli lebih murah"**: modal terpakai rata-rata hanya 58–67% (bukan 100%), artinya sebagian besar keunggulan datang dari **menghindar** dari token yang FULL beli 100% lalu jatuh dan tak pernah pulih (porsi itu tetap tunai = 0, bukan rugi penuh seperti FULL) — winrate T1/T2 (50–75%) jauh di atas FULL (21–37%). Pada subset yang SEMPAT terisi penuh (harga benar-benar jatuh ke level terdalam), hasilnya tetap sangat positif (rata-rata +55% s/d +129%), jadi bukan cuma efek "menghindar", tapi juga menangkap pantulan pisau jatuh secara nyata.

## Batasan

1. Exit dihitung dari rata-rata isi FINAL diterapkan ke seluruh path (bukan rata-rata berjalan) — lihat "Batasan metodologis" di atas; bisa sedikit optimis untuk kasus TP sangat cepat sebelum tangga selesai terisi.
2. Modal tak terisi dianggap tunai TANPA hasil apa pun (tidak dipakai untuk posisi lain, tidak ada bunga) — dalam praktik nyata modal itu bisa dialokasikan ke sinyal lain; laporan ini tidak menghitung biaya kesempatan itu ATAUPUN keuntungan potensialnya.
3. Saringan GMGN (rug/honeypot/bundler/scam-transfer-in dll.) TIDAK diterapkan — sama seperti bt-conviction/bt-nadir/bt-moonbag, di luar cakupan riset harga historis ini; hasil di atas berpotensi melebih-lebihkan kartu produksi asli yang sudah disaring lebih ketat.
4. n per sel cukup kecil untuk beberapa breakdown (mis. nadir×robinhood×T3 n=88, atau subset terisi-penuh yang lebih kecil lagi) — CI90% lebar di baris-baris itu, baca dengan hati-hati.
5. Horizon exit 21 hari dari sinyal; posisi yang sangat baru (dekat 24 Sep) belum matang penuh dan dinilai mark-to-last/mati-nol sesuai aturan yang sama seperti backtest lain di repo — tidak dilaporkan terpisah "matang vs belum" di sini (beda dari bt-conviction) karena horizon 21 hari + tanggal data terbaru membuat mayoritas kartu sudah matang, tapi nadir yang menyentuh titik nadir belakangan bisa masih berjalan.
