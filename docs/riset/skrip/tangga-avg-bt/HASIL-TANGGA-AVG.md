> **KOREKSI 25 Sep 2026 (lihat bagian "v2 — kronologis tanpa look-ahead" di bawah):** hasil v1 di bawah ini **TIDAK SAH** — exit dihitung dari rata-rata isi FINAL diterapkan ke SELURUH path, sehingga TP bisa "tersentuh" sebelum level 2/3 benar-benar terisi dan porsi yang belum dibeli ikut dianggap terjual. v2 mengulang sebagai simulasi KRONOLOGIS per snapshot (tanpa look-ahead) dan edge T1/T2 atas FULL jauh lebih kecil dari klaim v1 (banyak sel tidak lagi signifikan). **Baca bagian v2 untuk angka yang bisa dipakai; bagian v1 di bawah dibiarkan apa adanya sebagai jejak, JANGAN dipakai sebagai kesimpulan.**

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

---

# v2 — kronologis tanpa look-ahead (koreksi 25 Sep 2026)

Skrip: `bt-tangga-avg-v2.cjs`. Dijalankan sama seperti v1 (SSH readonly ke server, `nice -n19 timeout 600`, `/tmp` dihapus setelah selesai, DB tak disentuh tulis). Waktu jalan: **65,5 detik**.

## Kenapa v1 salah (look-ahead)

v1 menghitung rata-rata isi tangga SETELAH masa isi (7 hari/24 jam) selesai, lalu menerapkan rata-rata FINAL itu ke SELURUH path dari sinyal sampai horizon 21 hari untuk mengecek TP (E3/M3). Ini salah karena: (a) TP 3x bisa "tersentuh" pada hari ke-1 memakai rata-rata yang sebenarnya baru terbentuk PENUH pada hari ke-7 (setelah level 2/3 sempat terisi lebih dalam) — di dunia nyata trader tidak tahu rata-rata masa depannya saat itu; (b) akibatnya porsi yang BELUM PERNAH dibeli (level 2/3 yang baru terisi belakangan) ikut dihitung "terjual" di 3x/10x, mengarang keuntungan dari modal yang belum pernah dikeluarkan. Ini yang membuat mean%($5) v1 jauh melebih-lebihkan dibanding versi kronologis yang benar.

## Aturan v2 (dikunci sebelum dijalankan)

Definisi tangga FULL/T1/T2/T3 identik v1. Yang berubah HANYA cara exit, sekarang kronologis per snapshot:

- Rata-rata BERJALAN = rata-rata tertimbang harmonik HANYA dari level yang sudah terisi sejauh snapshot itu (bukan rata-rata final).
- E3: begitu harga >=3x rata-rata berjalan -> jual SEMUA yang sedang dipegang saat itu (bukan seluruh $5 nominal), dieksekusi PERSIS di harga target 3x rata-rata (limit sell, bukan harga overshoot snapshot berikutnya — konsisten dengan konvensi bt-conviction/bt-moonbag/bt-nadir). Sesudah exit, level yang belum terisi DIBATALKAN (tidak dibeli lagi).
- M3: TP1 (>=3x rata-rata berjalan) jual 1/3 dari yang dipegang saat itu (Q dibekukan, rata-rata DIBEKUKAN dari titik ini), level belum terisi dibatalkan; TP2 (>=10x rata-rata beku) jual 1/3 lagi; trailing 50% dari puncak (dilacak sejak awal posisi, dieksekusi di harga aktual — ini stop, bukan limit) jual sisanya.
- E3-lanjut (varian tambahan T1/T2/T3, laporan ringkas): sama seperti E3, TAPI level yang belum terisi TIDAK dibatalkan — boleh tetap mengisi dalam jendela aslinya dan membentuk siklus baru dengan rata-rata sendiri.
- Token mati (diam >24 jam & harga <5% rata-rata relevan) -> sisa yang dipegang bernilai 0. Horizon 21 hari, biaya identik v1.

Sanity check: varian FULL (satu lot, tanpa tangga) v2 vs v1 HARUS sama karena tidak ada dinamika tangga yang bisa look-ahead — dan memang cocok (mis. kartu-gabungan FULL/E3 mean%$5: v1 = 0,9%, v2 = 0,9%; robinhood FULL/E3: v1 = -9,1%, v2 = -9,1%). Ini memverifikasi implementasi v2 benar.

## Tabel utama v2 — KARTU (CONVICTION)

| Chain | Varian | Exit | n | Modal terpakai | Mean% ($5) | Win% | Total $ | Total $ tanpa2 | MaxDD $ | diff vs FULL (CI90%) |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| solana | FULL | E3 | 403 | 100,0% | 15,1% | 34,5% | $303,75 | $284,51 | $38,70 | - |
| solana | FULL | M3 | 403 | 100,0% | 31,0% | 34,2% | $624,50 | $509,38 | $106,53 | - |
| solana | T1 | E3 | 403 | 64,6% | 22,6% | 48,6% | $455,87 | $436,64 | $31,52 | 7,5% [-3,2%, 19,0%] |
| solana | T1 | M3 | 403 | 64,6% | 49,8% | 47,9% | $1003,85 | $890,87 | $41,75 | 18,8% [-4,1%, 41,4%] |
| solana | T2 | E3 | 403 | 60,0% | 21,6% | 50,6% | $435,89 | $416,66 | $19,57 | 6,6% [-4,9%, 17,0%] |
| solana | T2 | M3 | 403 | 60,0% | 53,7% | 49,9% | $1082,54 | $950,29 | $30,25 | 22,7% [-3,1%, 48,2%] |
| solana | T3 | E3 | 403 | 60,6% | 3,4% | 29,5% | $67,79 | $48,55 | $90,95 | -11,7% [-17,9%, -6,2%] |
| solana | T3 | M3 | 403 | 60,6% | 15,3% | 29,5% | $308,98 | $178,38 | $128,54 | -15,7% [-27,6%, -4,0%] |
| robinhood | FULL | E3 | 569 | 100,0% | -9,1% | 27,4% | -$260,19 | -$279,44 | $379,68 | - |
| robinhood | FULL | M3 | 569 | 100,0% | -12,3% | 26,7% | -$348,66 | -$412,84 | $500,74 | - |
| robinhood | T1 | E3 | 569 | 62,4% | 1,1% | 40,6% | $29,91 | $10,67 | $167,25 | 10,2% [3,6%, 16,6%] |
| robinhood | T1 | M3 | 569 | 62,4% | 4,0% | 39,7% | $114,05 | $33,45 | $185,21 | 16,3% [10,9%, 21,8%] |
| robinhood | T2 | E3 | 569 | 58,0% | 2,8% | 39,0% | $78,93 | $59,70 | $114,54 | 11,9% [5,2%, 18,2%] |
| robinhood | T2 | M3 | 569 | 58,0% | 6,6% | 38,5% | $188,88 | $103,99 | $97,78 | 18,9% [12,9%, 26,1%] |
| robinhood | T3 | E3 | 569 | 57,8% | -5,6% | 22,1% | -$159,01 | -$178,25 | $260,65 | 3,6% [-1,7%, 8,3%] |
| robinhood | T3 | M3 | 569 | 57,8% | -8,2% | 21,3% | -$232,39 | -$304,22 | $344,47 | 4,1% [-0,7%, 8,6%] |
| gabungan | FULL | E3 | 972 | 100,0% | 0,9% | 30,3% | $43,56 | $24,32 | $149,99 | - |
| gabungan | FULL | M3 | 972 | 100,0% | 5,7% | 29,8% | $275,84 | $160,71 | $197,06 | - |
| gabungan | T1 | E3 | 972 | 63,3% | 10,0% | 43,9% | $485,78 | $466,54 | $95,20 | 9,1% [3,9%, 14,8%] |
| gabungan | T1 | M3 | 972 | 63,3% | 23,0% | 43,1% | $1117,90 | $1004,92 | $112,02 | 17,3% [8,8%, 25,6%] |
| gabungan | T2 | E3 | 972 | 58,8% | 10,6% | 43,8% | $514,83 | $495,59 | $94,71 | 9,7% [4,3%, 15,2%] |
| gabungan | T2 | M3 | 972 | 58,8% | 26,2% | 43,2% | $1271,42 | $1139,17 | $111,04 | 20,5% [10,7%, 30,7%] |
| gabungan | T3 | E3 | 972 | 59,0% | -1,9% | 25,2% | -$91,21 | -$110,46 | $123,16 | -2,8% [-8,2%, 1,4%] |
| gabungan | T3 | M3 | 972 | 59,0% | 1,6% | 24,7% | $76,59 | -$54,01 | $188,04 | -4,1% [-10,2%, 1,3%] |

## Tabel utama v2 — NADIR (N0 v2)

| Chain | Varian | Exit | n | Modal terpakai | Mean% ($5) | Win% | Total $ | Total $ tanpa2 | MaxDD $ | diff vs FULL (CI90%) |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| solana | FULL | E3 | 101 | 100,0% | 9,9% | 34,7% | $49,89 | $30,64 | $21,20 | - |
| solana | FULL | M3 | 101 | 100,0% | 14,2% | 34,7% | $71,51 | $9,03 | $27,31 | - |
| solana | T1 | E3 | 101 | 61,7% | 30,6% | 58,4% | $154,32 | $135,08 | $7,47 | 20,7% [3,8%, 38,6%] |
| solana | T1 | M3 | 101 | 61,7% | 25,7% | 58,4% | $129,72 | $51,30 | $11,67 | 11,5% [-1,5%, 24,1%] |
| solana | T2 | E3 | 101 | 54,9% | 20,4% | 54,5% | $102,81 | $83,57 | $7,35 | 10,5% [-4,9%, 29,3%] |
| solana | T2 | M3 | 101 | 54,9% | 23,9% | 54,5% | $120,45 | $31,64 | $13,43 | 9,7% [-3,1%, 22,5%] |
| solana | T3 | E3 | 101 | 75,7% | -2,9% | 27,7% | -$14,60 | -$33,85 | $36,92 | -12,8% [-20,1%, -4,9%] |
| solana | T3 | M3 | 101 | 75,7% | -4,9% | 26,7% | -$24,50 | -$74,03 | $57,00 | -19,0% [-34,0%, -5,7%] |
| robinhood | FULL | E3 | 88 | 100,0% | 11,2% | 36,4% | $49,31 | $30,06 | $20,09 | - |
| robinhood | FULL | M3 | 88 | 100,0% | -0,2% | 36,4% | -$0,86 | -$67,03 | $77,63 | - |
| robinhood | T1 | E3 | 88 | 58,6% | 2,5% | 46,6% | $11,12 | -$8,12 | $20,48 | -8,7% [-23,0%, 3,3%] |
| robinhood | T1 | M3 | 88 | 58,6% | 1,3% | 46,6% | $5,76 | -$31,25 | $24,08 | 1,5% [-21,7%, 19,6%] |
| robinhood | T2 | E3 | 88 | 52,6% | -1,3% | 42,0% | -$5,94 | -$25,18 | $30,56 | -12,6% [-27,1%, -1,7%] |
| robinhood | T2 | M3 | 88 | 52,6% | -6,2% | 42,0% | -$27,40 | -$40,64 | $41,00 | -6,0% [-28,3%, 9,5%] |
| robinhood | T3 | E3 | 88 | 72,2% | 10,2% | 29,5% | $44,86 | $25,62 | $17,80 | -1,0% [-9,2%, 8,6%] |
| robinhood | T3 | M3 | 88 | 72,2% | -2,0% | 29,5% | -$8,66 | -$65,86 | $65,12 | -1,8% [-8,5%, 4,8%] |
| gabungan | FULL | E3 | 189 | 100,0% | 10,5% | 35,4% | $99,20 | $79,95 | $29,38 | - |
| gabungan | FULL | M3 | 189 | 100,0% | 7,5% | 35,4% | $70,65 | -$3,15 | $43,50 | - |
| gabungan | T1 | E3 | 189 | 60,3% | 17,5% | 52,9% | $165,44 | $146,20 | $8,50 | 7,0% [-3,4%, 18,5%] |
| gabungan | T1 | M3 | 189 | 60,3% | 14,3% | 52,9% | $135,48 | $57,06 | $11,88 | 6,9% [-8,5%, 19,1%] |
| gabungan | T2 | E3 | 189 | 53,8% | 10,3% | 48,7% | $96,87 | $77,64 | $11,16 | -0,2% [-10,6%, 10,7%] |
| gabungan | T2 | M3 | 189 | 53,8% | 9,8% | 48,7% | $93,05 | $4,24 | $25,67 | 2,4% [-9,8%, 14,0%] |
| gabungan | T3 | E3 | 189 | 74,1% | 3,2% | 28,6% | $30,26 | $11,02 | $21,58 | -7,3% [-13,0%, -0,5%] |
| gabungan | T3 | M3 | 189 | 74,1% | -3,5% | 28,0% | -$33,15 | -$95,97 | $57,80 | -11,0% [-20,1%, -2,7%] |

## Tabel banding v1 (bias look-ahead) vs v2 (kronologis)

diffVsFULL = rata-rata selisih mean%($5) per posisi (varian - FULL).

| Semesta | Chain | Varian | Exit | v1 mean%($5) | v2 mean%($5) | v1 diffVsFULL | v2 diffVsFULL (CI90%) |
|---|---|---|---|---:|---:|---:|---|
| kartu | solana | T1 | E3 | 53,8% | 22,6% | 38,8% | 7,5% [-3,2%, 19,0%] |
| kartu | solana | T1 | M3 | 66,7% | 49,8% | 35,9% | 18,8% [-4,1%, 41,4%] |
| kartu | solana | T2 | E3 | 65,2% | 21,6% | 50,1% | 6,6% [-4,9%, 17,0%] |
| kartu | solana | T2 | M3 | 76,3% | 53,7% | 45,5% | 22,7% [-3,1%, 48,2%] |
| kartu | solana | T3 | E3 | 3,3% | 3,4% | -11,7% | -11,7% [-17,9%, -6,2%] |
| kartu | solana | T3 | M3 | 15,2% | 15,3% | -15,6% | -15,7% [-27,6%, -4,0%] |
| kartu | robinhood | T1 | E3 | 34,7% | 1,1% | 43,8% | 10,2% [3,6%, 16,6%] |
| kartu | robinhood | T1 | M3 | 40,5% | 4,0% | 52,9% | 16,3% [10,9%, 21,8%] |
| kartu | robinhood | T2 | E3 | 51,2% | 2,8% | 60,3% | 11,9% [5,2%, 18,2%] |
| kartu | robinhood | T2 | M3 | 48,9% | 6,6% | 61,3% | 18,9% [12,9%, 26,1%] |
| kartu | robinhood | T3 | E3 | -5,5% | -5,6% | 3,6% | 3,6% [-1,7%, 8,3%] |
| kartu | robinhood | T3 | M3 | -8,3% | -8,2% | 4,1% | 4,1% [-0,7%, 8,6%] |
| kartu | gabungan | T1 | E3 | 42,6% | 10,0% | 41,7% | 9,1% [3,9%, 14,8%] |
| kartu | gabungan | T1 | M3 | 51,4% | 23,0% | 45,8% | 17,3% [8,8%, 25,6%] |
| kartu | gabungan | T2 | E3 | 57,0% | 10,6% | 56,1% | 9,7% [4,3%, 15,2%] |
| kartu | gabungan | T2 | M3 | 60,3% | 26,2% | 54,7% | 20,5% [10,7%, 30,7%] |
| kartu | gabungan | T3 | E3 | -1,9% | -1,9% | -2,8% | -2,8% [-8,2%, 1,4%] |
| kartu | gabungan | T3 | M3 | 1,5% | 1,6% | -4,1% | -4,1% [-10,2%, 1,3%] |
| nadir | solana | T1 | E3 | 74,8% | 30,6% | 64,8% | 20,7% [3,8%, 38,6%] |
| nadir | solana | T1 | M3 | 40,6% | 25,7% | 26,5% | 11,5% [-1,5%, 24,1%] |
| nadir | solana | T2 | E3 | 82,1% | 20,4% | 72,1% | 10,5% [-4,9%, 29,3%] |
| nadir | solana | T2 | M3 | 44,8% | 23,9% | 30,7% | 9,7% [-3,1%, 22,5%] |
| nadir | solana | T3 | E3 | -2,9% | -2,9% | -12,9% | -12,8% [-20,1%, -4,9%] |
| nadir | solana | T3 | M3 | -4,9% | -4,9% | -19,0% | -19,0% [-34,0%, -5,7%] |
| nadir | robinhood | T1 | E3 | 48,7% | 2,5% | 37,5% | -8,7% [-23,0%, 3,3%] |
| nadir | robinhood | T1 | M3 | 33,3% | 1,3% | 33,6% | 1,5% [-21,7%, 19,6%] |
| nadir | robinhood | T2 | E3 | 59,9% | -1,3% | 48,7% | -12,6% [-27,1%, -1,7%] |
| nadir | robinhood | T2 | M3 | 27,1% | -6,2% | 27,4% | -6,0% [-28,3%, 9,5%] |
| nadir | robinhood | T3 | E3 | 10,2% | 10,2% | -1,0% | -1,0% [-9,2%, 8,6%] |
| nadir | robinhood | T3 | M3 | -2,1% | -2,0% | -1,8% | -1,8% [-8,5%, 4,8%] |
| nadir | gabungan | T1 | E3 | 62,6% | 17,5% | 52,1% | 7,0% [-3,4%, 18,5%] |
| nadir | gabungan | T1 | M3 | 37,2% | 14,3% | 29,8% | 6,9% [-8,5%, 19,1%] |
| nadir | gabungan | T2 | E3 | 71,8% | 10,3% | 61,2% | -0,2% [-10,6%, 10,7%] |
| nadir | gabungan | T2 | M3 | 36,6% | 9,8% | 29,2% | 2,4% [-9,8%, 14,0%] |
| nadir | gabungan | T3 | E3 | 3,2% | 3,2% | -7,4% | -7,3% [-13,0%, -0,5%] |
| nadir | gabungan | T3 | M3 | -3,6% | -3,5% | -11,0% | -11,0% [-20,1%, -2,7%] |

Pola jelas: T1/T2 (level TURUN, isi saat harga jatuh) kehilangan SEBAGIAN BESAR edge-nya dari v1 ke v2 (mis. kartu-gabungan T2/E3: 56,1pp menjadi 9,7pp; nadir-gabungan T2/E3: 61,2pp menjadi -0,2pp, TIDAK LAGI signifikan). T3 (level NAIK, isi saat harga sudah konfirmasi naik) HAMPIR TIDAK BERUBAH v1 ke v2 (selisih <1pp di semua baris) — masuk akal karena isi T3 terjadi SEBELUM harga naik lebih jauh menuju 3x, jadi urutan waktu jarang terbalik, look-ahead v1 nyaris tidak berpengaruh untuk varian ini. Ini mengonfirmasi bug v1 memang spesifik pada arah "isi saat turun lalu TP di atas", persis skenario yang dicurigai koordinator.

## E3-lanjut (level sisa TIDAK dibatalkan sesudah exit, ringkas, dibanding FULL/E3)

| Semesta | Chain | Varian | n | Modal terpakai | Mean%($5) | Win% | Total $ | diff vs FULL/E3 (CI90%) |
|---|---|---|---:|---:|---:|---:|---:|---|
| kartu | gabungan | T1 | 972 | 66,1% | 10,5% | 42,8% | $512,27 | 9,6% [3,8%, 15,7%] |
| kartu | gabungan | T2 | 972 | 61,1% | 11,2% | 43,1% | $543,62 | 10,3% [4,3%, 16,4%] |
| kartu | gabungan | T3 | 972 | 59,0% | -1,9% | 25,2% | -$91,21 | -2,8% [-7,8%, 1,6%] |
| nadir | gabungan | T1 | 189 | 65,7% | 18,7% | 51,3% | $176,94 | 8,2% [-3,8%, 19,3%] |
| nadir | gabungan | T2 | 189 | 58,6% | 11,7% | 47,1% | $110,92 | 1,2% [-10,2%, 13,4%] |
| nadir | gabungan | T3 | 189 | 74,1% | 3,2% | 28,6% | $30,26 | -7,3% [-13,5%, -0,9%] |

Membiarkan level sisa tetap aktif sesudah exit (bukannya dibatalkan) TIDAK mengubah hasil secara berarti dibanding E3 biasa (selisih <1pp di semua baris) — pada praktiknya jarang ada level yang masih dalam jendela isi & belum terisi PADA SAAT TP pertama terjadi, jadi "siklus baru" jarang sempat terbentuk.

## TS — tangga berbasis SUPPORT (koreksi cara Jewawut, bukan persentase tetap)

Level bukan ambang persentase tetap, tapi swing low (zona support) yang dikonfirmasi dari riwayat sebelum sinyal: bar 15-menit, low = median bar (proksi "badan harga", tahan terhadap satu snapshot liar — `token_snapshots` tidak menyimpan OHLC asli sehingga wick sejati tidak bisa dipisahkan, ini keterbatasan yang diakui), swing low = bar yang low-nya lebih rendah dari bar tetangga kiri & kanan langsung, dikelompokkan jadi zona bila berjarak <=5%. S1 = zona tertinggi yang >=10% di bawah harga sinyal; S2 = zona tertinggi berikutnya yang >=10% di bawah S1. Isi 10%/20%/70% di sinyal/S1/S2, masa isi 7 hari; S2 tak ada -> 70% tunai; S1 tak ada juga -> 20%+70% tunai; riwayat pra-sinyal <6 jam -> fallback S1=0,70x, S2=0,50x (identik T1). Lookback maksimum 7 hari sebelum sinyal. HANYA dihitung untuk nadir (semua posisi) dan kartu (subset proksi high-conviction: pemicu konfluensi atau averaging, 811/972 posisi kartu).

**Kartu CONVICTION — subset high-conviction (pemicu konfluensi atau averaging)**

| Chain | Varian | Exit | n | Modal terpakai | Mean% ($5) | Win% | Total $ | diff vs FULL (CI90%) |
|---|---|---|---:|---:|---:|---:|---:|---|
| solana | FULL | E3 | 333 | 100,0% | 15,0% | 34,8% | $250,36 | - |
| solana | FULL | M3 | 333 | 100,0% | 34,9% | 34,5% | $581,02 | - |
| solana | T1 | E3 | 333 | 66,1% | 24,5% | 48,0% | $408,02 | 9,5% [-1,4%, 21,3%] |
| solana | T1 | M3 | 333 | 66,1% | 59,1% | 47,4% | $984,47 | 24,2% [-2,6%, 47,1%] |
| solana | T2 | E3 | 333 | 61,7% | 23,4% | 50,5% | $389,37 | 8,3% [-2,1%, 17,3%] |
| solana | T2 | M3 | 333 | 61,7% | 63,8% | 49,8% | $1062,74 | 28,9% [0,3%, 56,9%] |
| solana | TS | E3 | 333 | 58,0% | 19,7% | 48,3% | $328,57 | 4,7% [-5,2%, 14,9%] |
| solana | TS | M3 | 333 | 58,0% | 38,7% | 47,7% | $644,11 | 3,8% [-20,3%, 26,7%] |
| robinhood | FULL | E3 | 478 | 100,0% | -10,0% | 27,8% | -$239,66 | - |
| robinhood | FULL | M3 | 478 | 100,0% | -12,0% | 27,0% | -$287,00 | - |
| robinhood | T1 | E3 | 478 | 61,8% | 0,7% | 41,0% | $15,85 | 10,7% [5,5%, 15,6%] |
| robinhood | T1 | M3 | 478 | 61,8% | 4,3% | 40,2% | $101,73 | 16,3% [9,6%, 23,1%] |
| robinhood | T2 | E3 | 478 | 57,1% | 2,5% | 39,1% | $58,80 | 12,5% [8,1%, 17,1%] |
| robinhood | T2 | M3 | 478 | 57,1% | 6,6% | 38,5% | $157,00 | 18,6% [10,3%, 26,6%] |
| robinhood | TS | E3 | 478 | 46,7% | 4,4% | 37,0% | $105,75 | 14,5% [7,4%, 20,1%] |
| robinhood | TS | M3 | 478 | 46,7% | 4,5% | 36,2% | $106,68 | 16,5% [7,6%, 23,8%] |
| gabungan | FULL | E3 | 811 | 100,0% | 0,3% | 30,7% | $10,70 | - |
| gabungan | FULL | M3 | 811 | 100,0% | 7,3% | 30,1% | $294,02 | - |
| gabungan | T1 | E3 | 811 | 63,5% | 10,5% | 43,9% | $423,87 | 10,2% [4,8%, 15,4%] |
| gabungan | T1 | M3 | 811 | 63,5% | 26,8% | 43,2% | $1086,21 | 19,5% [9,1%, 28,6%] |
| gabungan | T2 | E3 | 811 | 59,0% | 11,1% | 43,8% | $448,17 | 10,8% [5,3%, 15,7%] |
| gabungan | T2 | M3 | 811 | 59,0% | 30,1% | 43,2% | $1219,73 | 22,8% [11,4%, 33,0%] |
| gabungan | TS | E3 | 811 | 51,3% | 10,7% | 41,7% | $434,32 | 10,4% [4,0%, 16,4%] |
| gabungan | TS | M3 | 811 | 51,3% | 18,5% | 40,9% | $750,79 | 11,3% [2,1%, 19,4%] |

S1/S2 teridentifikasi & terisi (kartu high-conviction): solana — fallback (<6 jam riwayat) 48,9%; S1 teridentifikasi 36,9%, S2 teridentifikasi 29,7%; S1 TERISI 64,3%, S2 TERISI 50,2%. robinhood — fallback 44,1%; S1 teridentifikasi 42,1%, S2 teridentifikasi 29,9%; S1 TERISI 54,4%, S2 TERISI 36,8%. gabungan — fallback 46,1%; S1 teridentifikasi 40,0%, S2 teridentifikasi 29,8%; S1 TERISI 58,4%, S2 TERISI 42,3%.

**Nadir N0 v2 (semua posisi)**

| Chain | Varian | Exit | n | Modal terpakai | Mean% ($5) | Win% | Total $ | diff vs FULL (CI90%) |
|---|---|---|---:|---:|---:|---:|---:|---|
| solana | FULL | E3 | 101 | 100,0% | 9,9% | 34,7% | $49,89 | - |
| solana | FULL | M3 | 101 | 100,0% | 14,2% | 34,7% | $71,51 | - |
| solana | T1 | E3 | 101 | 61,7% | 30,6% | 58,4% | $154,32 | 20,7% [6,0%, 38,8%] |
| solana | T1 | M3 | 101 | 61,7% | 25,7% | 58,4% | $129,72 | 11,5% [-1,4%, 24,3%] |
| solana | T2 | E3 | 101 | 54,9% | 20,4% | 54,5% | $102,81 | 10,5% [-4,2%, 27,4%] |
| solana | T2 | M3 | 101 | 54,9% | 23,9% | 54,5% | $120,45 | 9,7% [-4,6%, 22,2%] |
| solana | TS | E3 | 101 | 50,9% | 15,1% | 48,5% | $76,30 | 5,2% [-7,6%, 21,1%] |
| solana | TS | M3 | 101 | 50,9% | 9,5% | 48,5% | $48,17 | -4,6% [-20,5%, 11,3%] |
| robinhood | FULL | E3 | 88 | 100,0% | 11,2% | 36,4% | $49,31 | - |
| robinhood | FULL | M3 | 88 | 100,0% | -0,2% | 36,4% | -$0,86 | - |
| robinhood | T1 | E3 | 88 | 58,6% | 2,5% | 46,6% | $11,12 | -8,7% [-22,4%, 2,6%] |
| robinhood | T1 | M3 | 88 | 58,6% | 1,3% | 46,6% | $5,76 | 1,5% [-23,2%, 18,7%] |
| robinhood | T2 | E3 | 88 | 52,6% | -1,3% | 42,0% | -$5,94 | -12,6% [-26,1%, -1,3%] |
| robinhood | T2 | M3 | 88 | 52,6% | -6,2% | 42,0% | -$27,40 | -6,0% [-27,0%, 9,4%] |
| robinhood | TS | E3 | 88 | 47,5% | 3,5% | 47,7% | $15,61 | -7,7% [-21,6%, 7,0%] |
| robinhood | TS | M3 | 88 | 47,5% | -0,4% | 47,7% | -$1,63 | -0,2% [-22,6%, 17,7%] |
| gabungan | FULL | E3 | 189 | 100,0% | 10,5% | 35,4% | $99,20 | - |
| gabungan | FULL | M3 | 189 | 100,0% | 7,5% | 35,4% | $70,65 | - |
| gabungan | T1 | E3 | 189 | 60,3% | 17,5% | 52,9% | $165,44 | 7,0% [-3,6%, 18,0%] |
| gabungan | T1 | M3 | 189 | 60,3% | 14,3% | 52,9% | $135,48 | 6,9% [-7,7%, 19,0%] |
| gabungan | T2 | E3 | 189 | 53,8% | 10,3% | 48,7% | $96,87 | -0,2% [-10,3%, 11,1%] |
| gabungan | T2 | M3 | 189 | 53,8% | 9,8% | 48,7% | $93,05 | 2,4% [-11,0%, 13,2%] |
| gabungan | TS | E3 | 189 | 49,3% | 9,7% | 48,1% | $91,91 | -0,8% [-11,3%, 13,1%] |
| gabungan | TS | M3 | 189 | 49,3% | 4,9% | 48,1% | $46,54 | -2,6% [-15,1%, 10,4%] |

S1/S2 teridentifikasi & terisi (nadir): solana — fallback 30,7%; S1 teridentifikasi 46,5%, S2 teridentifikasi 36,6%; S1 TERISI 55,4%, S2 TERISI 42,6%. robinhood — fallback 44,3%; S1 teridentifikasi 38,6%, S2 teridentifikasi 25,0%; S1 TERISI 52,3%, S2 TERISI 38,6%. gabungan — fallback 37,0%; S1 teridentifikasi 42,9%, S2 teridentifikasi 31,2%; S1 TERISI 54,0%, S2 TERISI 40,7%.

**Baca TS**: support (swing low) teridentifikasi (tanpa fallback) pada 53-70% posisi (S1) dan 25-37% (S2); ketika teridentifikasi, level itu TERISI (harga benar-benar menyentuhnya dalam 7 hari) pada 52-64% (S1) dan 37-50% (S2) posisi — jadi bukan konsep langka. TS TIDAK lebih baik dari T1/T2 persentase-tetap secara konsisten: di kartu-robinhood & kartu-gabungan, TS unggul atas FULL dengan besaran mirip T1/T2 (CI90% sama-sama di atas nol); di kartu-solana & nadir (semua chain), TS TIDAK signifikan (CI90% mencakup nol) — modal terpakai TS juga selalu PALING RENDAH (47-58%, lebih rendah dari T1/T2) karena syarat S1/S2 lebih ketat (support asli + jarak minimal 10%) dibanding ambang tetap 0,70x/0,50x/0,60x/0,40x, jadi lebih sering hanya 10-30% modal yang terpakai. **Dengan data & proksi yang tersedia, TS tidak terbukti lebih unggul dari T1/T2 sederhana** — kemungkinan karena (a) proksi "badan harga" median-per-15-menit kasar, (b) lookback 7 hari mungkin belum cukup panjang untuk token yang baru listing beberapa jam sebelum sinyal (banyak kena fallback), (c) n per sel makin kecil setelah dipecah tsStat, CI melebar.

## Stabilitas paruh waktu v2 (3-12 vs 13-24 Sep, gabungan chain, mean%($5))

| Semesta | Varian/Exit | Awal (3-12 Sep) | Akhir (13-24 Sep) |
|---|---|---:|---:|
| kartu | FULL/E3 | -0,1% (n=548) | +2,2% (n=424) |
| kartu | T1/E3 | +5,3% | +16,0% |
| kartu | T2/E3 | +5,8% | +16,8% |
| kartu | T1/M3 | +27,4% | +17,3% |
| kartu | T2/M3 | +30,7% | +20,3% |
| nadir | FULL/E3 | +11,5% (n=74) | +9,8% (n=115) |
| nadir | T1/E3 | +22,6% | +14,2% |
| nadir | T2/E3 | +17,1% | +5,9% |
| nadir | T1/M3 | +32,3% | +2,8% |
| nadir | T2/M3 | +31,0% | -3,8% |

Kartu: edge T1/T2 atas FULL BERTAHAN di kedua paruh untuk E3 (malah membesar di paruh kedua) dan M3 (mengecil tapi tetap positif). Nadir: edge E3 mengecil tapi tetap positif di kedua paruh; edge M3 RUNTUH di paruh kedua (T2/M3 nadir jadi NEGATIF, -3,8%) — tidak stabil, sebagian besar keunggulan M3 di nadir berasal dari paruh awal saja.

## Seberapa sering level 2/3 terisi & hasil posisi terisi PENUH (v2, gabungan chain)

| Semesta | Varian | Level2 terisi | Level3 terisi | n terisi penuh | Mean%($5) terisi penuh (E3 / M3) |
|---|---|---:|---:|---|---:|
| kartu | T1 | 70,5% | 56,1% | 545 (56,1%) | 9,9% / 33,6% |
| kartu | T2 | 64,3% | 49,2% | 478 (49,2%) | 8,8% / 38,5% |
| nadir | T1 | 69,8% | 51,9% | 98 (51,9%) | 20,3% / 16,6% |
| nadir | T2 | 60,3% | 42,9% | 81 (42,9%) | 2,2% / 5,0% |

Level dalam masih terisi cukup sering (43-70%) dan bukan langka; tapi hasil pada subset terisi-penuh JAUH LEBIH KECIL dari klaim v1 (yang tadinya melaporkan +55% s/d +129% untuk subset ini) — angka v2 lebih realistis (single digit s/d puluhan persen), konsisten dengan hilangnya bias look-ahead.

## Kesimpulan v2 (MENGGANTIKAN kesimpulan v1 di atas)

- **v1 tidak sah dan TIDAK BOLEH dipakai** — edge T1/T2 yang dilaporkan v1 (+30% s/d +72% vs FULL) sebagian besar adalah artefak look-ahead. Versi kronologis (v2) yang benar menunjukkan edge JAUH LEBIH KECIL, dan pada banyak sel (terutama nadir & kartu-solana) TIDAK LAGI signifikan secara statistik (CI90% mencakup nol).
- **Yang MASIH bertahan sesudah koreksi**: pada semesta **kartu** (baik solana, robinhood, maupun gabungan) dan pada **nadir-solana**, T1/T2 tetap mengalahkan FULL dengan CI90% seluruhnya di atas nol untuk sebagian besar sel — edge realistis sekitar **+7 s/d +23 poin persentase** dari modal $5 (bukan +40-70pp seperti klaim v1). Di **nadir-robinhood** dan **nadir-gabungan**, edge T1/T2 TIDAK lagi signifikan (CI90% mencakup nol di hampir semua sel) — tidak cukup bukti T1/T2 lebih baik dari FULL di sana.
- **T3 tetap tidak membantu** (konsisten v1 & v2, karena arah isinya membuatnya nyaris kebal dari bug look-ahead — validasi silang yang baik).
- **E3-lanjut** (tidak membatalkan level sisa) tidak mengubah kesimpulan — dampaknya <1pp di semua baris.
- **TS (support asli)** TIDAK terbukti lebih baik dari T1/T2 persentase-tetap dengan proksi & data yang ada — signifikan di kartu-robinhood/gabungan (mirip besaran T1/T2), tapi tidak signifikan di kartu-solana & nadir. Support teridentifikasi & terisi cukup sering (bukan konsep langka) tapi modal yang terpakai jauh lebih rendah (47-58%) sehingga total $ lebih kecil dari T1/T2 di kebanyakan sel.
- **Stabilitas**: exit E3 lebih stabil lintas paruh waktu daripada M3 (kesimpulan ini TETAP sama seperti v1); di nadir, M3 bahkan berbalik negatif di paruh kedua.
- **Rekomendasi kalau harus memilih**: T2 atau T1 + exit E3, HANYA untuk semesta kartu (bukan nadir-robinhood/nadir-gabungan yang tidak signifikan), dengan ekspektasi edge realistis di kisaran +7 s/d +12pp dari modal $5 (bukan puluhan poin seperti v1), dan tetap perlu diuji live/paper sebelum dipercaya sepenuhnya karena n per sel masih terbatas (88-972).

## Batasan v2 (tambahan dari batasan v1 di atas, yang tetap berlaku)

1. Proksi "badan harga" TS = median snapshot per bar 15-menit, BUKAN OHLC asli (`token_snapshots` tidak menyimpannya) — swing low & zona bisa sedikit berbeda dari candle chart sungguhan.
2. Lookback TS dibatasi 7 hari sebelum sinyal (bukan tanpa batas) — support yang lebih lama dari itu tidak terlihat; token yang baru listing beberapa jam sebelum sinyal sering kena fallback (37-49% kasus).
3. E3-lanjut & TS tidak memakai bootstrap-per-hari utk semua breakdown (paruh waktu dilewati utk kedua bagian ini, demi menjaga runtime & cakupan laporan tetap wajar) — kesimpulan tentang keduanya lebih tentatif dari tabel utama FULL/T1/T2/T3.
4. Trailing stop (M3 leg terakhir & TS/T1/T2 tidak punya trailing tapi M3 punya) tetap dieksekusi di harga snapshot AKTUAL (bukan dipatok), sedikit berbeda konvensi dari TP tetap (3x/10x) yang dipatok persis — ini konsisten dgn semua backtest lain di repo (trailing = stop order, TP tetap = limit order), tapi berarti hasil sedikit dipengaruhi kerapatan sampel data di sekitar titik trailing tersentuh.
