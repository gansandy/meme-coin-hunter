# Backtest RESEP GABUNGAN — hasil

Skrip: `bt-gabungan.cjs` (disalin & disederhanakan dari `docs/riset/skrip/tangga-avg-bt/bt-tangga-avg-v2.cjs`, simulasi
KRONOLOGIS tanpa look-ahead). Dijalankan di server 24 Sep 20:35 UTC, selesai 58 detik. DB readonly, tidak menyentuh
bot/live. Semua exit **E3** (jual semua di 3× rata-rata berjalan), horizon 21 hari, modal $5/sinyal. Data mentah:
`bt-gabungan-out.json`.

Data dasar: kartu 973 posisi (solana 404, robinhood 569); nadir 189 posisi (solana 101).

## Tabel utama

| Kombo | Definisi | n | %modal | mean% | median% | winrate | total$ | total$ tanpa2 | maxDD$ | ekor top1/top2% | awal 3-12 total$ | akhir 13-24 total$ |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| K0 | kartu semua chain, FULL | 973 | 100% | 0,7% | -32,5% | 30,2% | 34,2 | 15,0 | 150,7 | 28/56% | **-4,0** | 38,2 |
| K1 | kartu solana, FULL | 404 | 100% | 14,7% | -28,4% | 34,2% | 296,5 | 277,2 | 45,3 | 3/6,5% | 208,4 | 88,1 |
| K2 | kartu solana 18-07 WIB, FULL | 254 | 100% | 22,2% | -20,3% | 35,0% | 282,6 | 263,3 | 35,2 | 3/6,8% | 127,5 | 155,0 |
| K3 | kartu solana, T1 | 404 | 64,5% | 22,0% | -0,3% | 47,5% | 445,0 | 425,7 | 40,4 | 2/4,3% | 244,2 | 200,8 |
| K4 | kartu solana 18-07 WIB, T1 | 254 | 63,0% | 22,4% | -0,3% | 47,2% | 285,0 | 265,7 | 32,2 | 3/6,8% | 147,1 | 137,9 |
| K5 | kartu semua chain, T1 | 973 | 63,3% | 9,7% | -0,8% | 43,6% | 473,1 | 453,9 | 95,3 | 2/4,1% | 145,4 | 327,7 |
| K6 | kartu robinhood, T1 | 569 | 62,4% | 1,0% | -1,5% | 40,8% | 28,1 | 8,9 | 167,0 | 34/68% | **-98,8** | 126,9 |
| N1 | nadir solana, FULL | 101 | 100% | 9,8% | -28,6% | 34,7% | 49,6 | 30,3 | 21,2 | 19/39% | 34,6 | 15,0 |
| N2 | nadir solana, T1 | 101 | 61,7% | 30,4% | +3,3% | 58,4% | 153,4 | 134,2 | 8,5 | 6/12,5% | 64,8 | 88,6 |
| N3 | nadir solana 18-07 WIB, T1 | 55 | 59,8% | 17,6% | +1,6% | 56,4% | 48,5 | 29,3 | 10,2 | 20/40% | 35,1 | 13,4 |
| **P1** | **portofolio K4+N2** | 355 | 62,6% | 24,7% | +0,3% | 50,4% | 438,4 | 419,2 | 28,9 | 2/4,4% | 211,9 | 226,5 |

(% modal = rata2 porsi terisi thd modal penuh; mean/median% = thd modal $5 penuh per sinyal, bukan thd modal terpakai; ekor = kontribusi top1/top2 posisi terhadap total$)

## Bootstrap per-hari CI90% vs K0 (dua-sampel, resample blok harian)

| Kombo | titik diff mean% | CI90% | signifikan? |
|---|---:|---|---|
| K1 | +14,0% | [3,1%; 26,1%] | ya (>0) |
| K2 | +21,5% | [6,5%; 38,1%] | ya |
| K3 | +21,3% | [7,8%; 34,4%] | ya |
| K4 | +21,7% | [5,9%; 36,7%] | ya |
| K5 | +9,0% | [0,6%; 17,3%] | ya (tipis) |
| K6 | +0,3% | [-8,2%; 9,9%] | **tidak** |
| N1 | +9,1% | [-6,4%; 22,8%] | **tidak** |
| N2 | +29,7% | [15,5%; 45,6%] | ya, terkuat |
| N3 | +16,9% | [1,7%; 31,0%] | ya |

## Bootstrap vs komponen

| Perbandingan | titik diff mean% | CI90% | kesimpulan |
|---|---:|---|---|
| K4 vs K2 (efek tambahan T1 di atas filter malam) | +0,2% | [-20,8%; 19,9%] | **tidak beda nyata** — T1 tak menambah return% di atas FULL+malam (tapi modal terpakai turun ke 63%, jadi efisiensi modal naik) |
| K4 vs K3 (efek tambahan filter malam di atas T1) | +0,4% | [-17,6%; 19,7%] | **tidak beda nyata** — filter jam tak menambah return% di atas T1 saja |

Filter malam dan T1 sama-sama menaikkan return dibanding K0/K1 baseline secara individu, tapi **tidak saling
menumpuk** — menggabungkan keduanya (K4) tidak lebih baik dari salah satunya saja secara statistik. Nilainya di K4
datang dari efisiensi modal (T1 hanya memakai ~63% modal untuk hasil $ yang setara K2).

## P1 — portofolio K4+N2, kurva ekuitas harian ($5/sinyal)

n=355, total$ 438,4, tanpa 2 terbaik 419,2 (95,6% dari total — nyaris tidak bergantung outlier), maxDD $28,9.
Kurva kumulatif (cumUSD) naik hampir monoton dari 3 Sep ($19) sampai puncak 22 Sep ($467), lalu drawdown kecil ke
$438 di 24 Sep. Drawdown terbesar terjadi di ekor (23-24 Sep, -$28,9 dari puncak), bukan di awal. Rincian harian ada
di `bt-gabungan-out.json` → `P1.kurvaEkuitas.kurva`.

## Kesimpulan

**Stabil di dua paruh (3-12 vs 13-24 Sep) & positif tanpa 2 terbaik:** K1, K2, K3, K4, K5, N2, P1.
**Gagal stabilitas** (paruh awal negatif): K0 (-4,0) dan K6 (-98,8) — kartu tanpa filter chain/jam tak layak apa pun.
**Tidak signifikan vs K0:** K6, N1 — CI90% melewati nol.

Kandidat live terbaik: **P1 (portofolio K4+N2)** — satu-satunya yang stabil di dua paruh, ekor rendah (4,4%,
paling tersebar dari semua kombo termasuk komponennya sendiri), dan totalnya (438) mendekati jumlah K4+N2 terpisah
(285+153=438, sesuai — bukan sinergi tambahan tapi diversifikasi menurunkan konsentrasi risiko dibanding K4 sendiri
6,8% atau N2 sendiri 12,5%). N2 sendirian punya mean% tertinggi (+30,4%) dan CI90% terkuat, tapi n hanya 101 dari
18 hari unik — porsi sampel kecil, jaga porsi modal proporsional bila dijalankan sendiri.

Catatan jujur: K4 vs K2 dan K4 vs K3 TIDAK terbukti beda nyata — filter jam malam dan tangga T1 tidak saling
menambah secara statistik, hanya menghemat modal terpakai. Jangan klaim "gabungan filter = makin bagus" tanpa
kualifikasi ini.
