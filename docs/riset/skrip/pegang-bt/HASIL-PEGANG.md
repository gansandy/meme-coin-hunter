# Backtest EXIT DINAMIS "PG" vs exit rumus tetap — 25 Sep 2026

Pertanyaan pemilik: apakah exit yang "membaca keadaan seperti manusia" (holder, buy/sell ratio, volume,
likuiditas, struktur swing-low) mengalahkan exit rumus tetap, supaya berani menahan runner 100x tanpa
TP/SL forex-style?

**Jawaban singkat: TIDAK secara meyakinkan.** PG mengalahkan BT (trailing 40%/stop −60%) di semesta
*conviction* (kartu KOL) dengan selisih signifikan (+7,9 pp/posisi, CI90 tidak melewati nol), tapi TIDAK
berbeda signifikan dari B3 (jual semua di 3x) — dan di semesta *nadir* (re-entry di dasar dip) PG justru
**kalah signifikan** dari BT pada Robinhood (−16,9 pp/posisi, CI90 [−31,1%, −3,1%]). PG tidak menahan
runner lebih baik dari perbandingnya: pada beberapa subset ekor (posisi puncak ≥10x), x realisasi rata-rata
PG malah LEBIH RENDAH dari BT/M1 (lihat bagian Sumbangan Ekor).

## Metodologi (disalin persis sesuai kunci)

- **Titik masuk 1 — "conviction"**: replikasi 1:1 `evaluasiPemicu`+dedup kartu dari
  `docs/riset/skrip/konviksi-bt/bt-conviction.cjs`, dibatasi kartu 3–24 Sep 2026. Entry = snapshot pertama
  ≥ waktu kartu + 2 menit.
- **Titik masuk 2 — "nadir N0 v2"**: replikasi 1:1 dari `docs/riset/skrip/nadir-bt/bt-nadir-v2.cjs`
  (universe alert pertama 3–21 Sep, pump≥3x lalu sentuh zona 10–30% dari puncak, causal). Entry = nadir + 2 menit.
- **Horizon**: sampai data terakhir, maks 21 hari, dipotong pada `NOW_MS` (waktu skrip dijalankan). Token
  dianggap mati (nilai 0, tanpa transaksi jual) bila snapshot berhenti >24 jam DAN harga terakhir <5% entry —
  identik konvensi `bt-nadir-v2.cjs`.
- **Biaya**: sama seluruh skrip — `net = 5·0.9875²·grossXW − 0.002·(1+nSell) − 5`, posisi $5.
- **PG (dikunci)**: TP tetap 50% di ≥2x (satu-satunya TP tetap). Lalu STATE per snapshot: EKSPANSI
  (H60>2% & BS≥1,1 & V≥1,0 → tahan), DISTRIBUSI ((BS<0,8 & H60<0) ATAU L60<−30% → jual 50% sisa sekali per
  episode, jika bertahan ≥30 menit → jual semua), MATI (V<0,3 & H60<−1% ≥6 jam → jual semua), selain itu
  ABSORPSI (tahan). Sebelum 2x: DISTRIBUSI/MATI → jual semua (bukan 50%). Struktur (sesudah modal diambil):
  rata-rata 3 snapshot < HL×0,97 (PG) / ×0,93 (PG-lebar) → jual semua; HL = swing low 15-menit terkonfirmasi
  (fraktal 3-bar causal, terkonfirmasi begitu bar berikutnya selesai).
- **Pembanding**: B3 (jual semua di 3x), BT (50%@2x, 25%@4x, trailing 40%, stop −60% — sama seperti "ET" di
  `bt-nadir-v2.cjs`), M1 (1/3 di 3x, sisa trailing 50% dari puncak).
- **Cakupan data**: posisi dianggap "cukup data" bila ≥30% snapshot pada rentang posisinya memiliki
  `holder_count`, `buys1h`, `sells1h` sekaligus (ambang saya pilih sendiri, tidak diberikan di brief —
  didokumentasikan sebagai batasan). Posisi tanpa data dinilai hanya dengan B3/BT/M1, dilaporkan terpisah.

## Jalannya proses (catatan teknis)

Run pertama OOM (heap out of memory) karena skrip awal menahan seluruh array snapshot mentah untuk 1159
posisi sekaligus di memori pada VPS 1 core/2GB RAM. Diperbaiki: setiap posisi diproses satu per satu
(fetch → indikator → simulasi → ringkas jadi objek kecil), array mentahnya dibuang sebelum posisi
berikutnya — heap turun dari >1000MB (crash) menjadi puncak ~46MB. Juga ditemukan & diperbaiki bug: build
awal salah menaruh field `entryTs`/`entry` hanya di posisi nadir, membuat 989 kartu conviction gagal
terbentuk semua — sudah diperbaiki (kartu conviction sekarang membentuk entry-nya sendiri persis seperti
`bt-conviction.cjs` baris 94). Run final: 70 detik, 1159 posisi (970 conviction + 189 nadir), tanpa
kegagalan build. File sementara di server (`/tmp/bt-pegang*.{cjs,json,log}`) sudah dihapus.

## Cakupan data

| Semesta | Total posisi | Cukup data | % cukup |
|---|---|---|---|
| conviction (solana) | 402 | 367 | 91,3% |
| conviction (robinhood) | 568 | 542 | 95,4% |
| conviction gabungan | 970 | 909 | 93,7% |
| nadir (solana) | 101 | 97 | 96,0% |
| nadir (robinhood) | 88 | 87 | 98,9% |
| nadir gabungan | 189 | 184 | 97,4% |

Cakupan tinggi di kedua semesta — `holder_count`/`buys1h`/`sells1h` umumnya terisi di data 3–24 Sep.

## Hasil utama (subset "cukup data", $5/posisi)

### Semesta CONVICTION (n=909 gabungan)

| Exit | rata-rata%/posisi | median% | winrate | total $ | tanpa 2 terbaik $ |
|---|---|---|---|---|---|
| PG | −2,4% | −24,0% | 35,0% | −109,05 | −243,55 |
| PG-lebar | −2,0% | −25,4% | 35,2% | −92,29 | −216,93 |
| B3 | +1,7% | −35,4% | 30,7% | **+76,75** | +57,50 |
| BT | −10,3% | −56,7% | 29,0% | −467,89 | −521,14 |
| M1 | +3,4% | −35,4% | 30,7% | **+152,90** | +40,10 |

Per chain: solana positif utk semua exit kecuali BT (PG +10,0%/posisi, B3 +18,3%, M1 +26,6%); robinhood
NEGATIF utk semua exit (PG −10,8%, B3 −9,5%, BT −15,6%, M1 −12,3%) — robinhood menyeret rata-rata gabungan
turun. **BT selalu terburuk** di conviction (stop −60% pre-TP1 kena rug/washout sebelum sempat naik).

### Semesta NADIR (n=184 gabungan)

| Exit | rata-rata%/posisi | median% | winrate | total $ | tanpa 2 terbaik $ |
|---|---|---|---|---|---|
| PG | +7,4% | −2,6% | 41,3% | +68,33 | +39,11 |
| PG-lebar | +6,0% | −2,6% | 40,8% | +55,03 | +31,33 |
| B3 | +11,1% | −34,0% | 37,5% | +102,45 | +83,21 |
| BT | **+12,6%** | −7,4% | **47,3%** | **+115,63** | +76,42 |
| M1 | +11,2% | −34,0% | 37,5% | +103,15 | +20,30 |

Di nadir, semua exit rumus tetap sama-atau-lebih-baik dari PG; BT terbaik di semua metrik (rata-rata,
winrate, total). Per chain: nadir-solana PG kompetitif (win 48,5%), tapi nadir-**robinhood** PG jelek
(rata-rata −1,2%, win 33,3%) sedangkan BT robinhood +15,7% win 42,5%.

## Bootstrap per hari, CI90% (PG − pembanding)

| Semesta/chain | PG−B3 (pointMean, CI90) | PG−BT (pointMean, CI90) |
|---|---|---|
| conviction solana | −0,082 [−0,219, 0,082] tdk sig | **+0,125 [0,024, 0,226] SIGNIFIKAN (+)** |
| conviction robinhood | −0,013 [−0,093, 0,067] tdk sig | **+0,048 [0,006, 0,092] SIGNIFIKAN (+)** |
| conviction gabungan | −0,041 [−0,122, 0,039] tdk sig | **+0,079 [0,033, 0,128] SIGNIFIKAN (+)** |
| nadir solana | +0,036 [−0,121, 0,187] tdk sig | +0,054 [−0,030, 0,130] tdk sig |
| nadir robinhood | −0,119 [−0,261, 0,036] tdk sig | **−0,169 [−0,311, −0,031] SIGNIFIKAN (−)** |
| nadir gabungan | −0,037 [−0,148, 0,095] tdk sig | −0,051 [−0,119, 0,015] tdk sig (mendekati) |

**Pola konsisten**: PG unggul signifikan atas BT hanya di semesta *conviction* (entry saat KOL alert baru).
Di semesta *nadir* (entry di dasar dip pasca-pump), PG tidak pernah unggul signifikan, dan kalah signifikan
dari BT di Robinhood. PG vs B3 (jual-semua-di-3x) tidak pernah signifikan di kedua arah — data belum cukup
kuat menyimpulkan PG mengalahkan strategi paling sederhana sekalipun.

## Sumbangan ekor (posisi puncak ≥10x/50x/100x) & x realisasi rata-rata

Ini bagian paling relevan dengan tesis "berani menahan runner". Bandingkan **x realisasi rata-rata**
(rasio kotor yang benar-benar direalisasikan, bukan puncak) pada subset posisi yang pernah menyentuh
puncak ≥10x — conviction gabungan (n=42 dari 909, 4,6%):

| Exit | x realisasi rata² @puncak≥10x | @puncak≥50x (n=6) | @puncak≥100x (n=2) |
|---|---|---|---|
| PG | 3,51x | 5,45x | 6,75x |
| PG-lebar | 3,62x | 6,72x | 6,67x |
| B3 | 3,00x (flat, sesuai definisi) | 3,00x | 3,00x |
| BT | 2,61x | 2,59x | 1,45x |
| **M1** | **5,12x** | 3,19x | 1,85x |

Di conviction, PG memang mengalahkan B3-flat dan BT pada realisasi ekor (3,5–6,8x vs 3,0x/2,6x) — ini
mendukung tesis "menahan lebih lama menangkap lebih banyak". Tapi **M1 (sepertiga di 3x, sisa trailing
50%)** mengalahkan PG di ekor≥10x (5,12x vs 3,51x) dengan mekanisme jauh lebih sederhana.

Sebaliknya di **nadir-robinhood** (n=3 posisi ekor≥10x — sampel sangat kecil), PG cuma merealisasikan
**1,08x** rata-rata sementara BT 4,24x dan M1 5,97x — PG keluar jauh lebih dini (state DISTRIBUSI/struktur
kena washout normal pasca-dip, bukan tanda rug sungguhan), kehilangan hampir semua upside.

**Catatan validitas ekor**: 2 dari 5 contoh runner dengan peakRatio ekstrem (8153x dan 4322x, token yang
sama "PENIS") mencapai ≥2x pada snapshot PERTAMA sesudah entry — indikasi kuat **lonjakan harga satu-snapshot
(artefak data/wash trade)**, bukan pergerakan harga yang benar-benar bisa dieksekusi manusia. Statistik ekor
di atas kemungkinan sedikit terinflasi oleh kasus semacam ini; semua exit (PG maupun pembanding) terkena
artefak yang sama karena memakai deret harga mentah yang sama, jadi perbandingan RELATIF antar-exit tetap
cukup adil, tapi angka $ absolut sebaiknya tidak dibaca sebagai hasil yang bisa dieksekusi persis di dunia nyata.

## Split paruh waktu

Conviction gabungan: paruh1 (entry lebih awal) PG rata-rata −3,0%, paruh2 (entry lebih baru, horizon lebih
pendek krn dipotong NOW) PG −1,8% — relatif stabil, tidak ada perbaikan tajam dari waktu ke waktu. Nadir
gabungan (tidak ditunjukkan detail di sini, ada di JSON `laporan.*.paruhWaktu`): performa PG kembali
bervariasi, tidak ada tren jelas.

## 5 contoh runner (timeline keputusan PG)

1. **nadir/solana, PENIS** (puncak 8153x) — modal diambil di ratio 8150x pada snapshot pertama sesudah
   entry (indikasi lonjakan 1-snapshot, lihat catatan di atas); lalu DISTRIBUSI jual 50% sisa 56 menit
   kemudian, lalu STRUKTUR break-HL jual semua 36 menit setelah itu. Hasil PG net +65,4% vs B3 +192,5%
   vs BT −69,9% (B3 lebih baik karena TP tetap 3x tercapai sebelum drama distribusi/struktur PG).
2. **conviction/solana, token sama** (entry berbeda, puncak 4322x) — pola serupa, PG +33,5% vs B3 +192,5%.
3. **conviction/solana, 98kfF7…pump** (puncak 127x) — modal diambil wajar di 2,72x (27 menit sesudah
   entry), lalu DISTRIBUSI 50% di 24,3x (2,5 jam kemudian), STRUKTUR jual semua di 20,2x (1 jam lagi). PG
   net **+1082%**, mengalahkan B3 (+192,5%) dan BT (+150,2%) — ini contoh PG BEKERJA seperti tesis:
   menahan lewat 2x, terus naik ke puluhan x sebelum keluar.
4 & 5. **conviction/solana, 4MMQY9…** (dua entry berbeda hari sama, puncak 93x & 70x) — modal diambil di
   ~2,1–2,3x, lalu langsung STRUKTUR break-HL jual semua ~3,5 jam kemudian di ratio 3,6–4,8x — PG net
   +173–232%, sedikit di atas B3 tapi jauh di bawah puncak 70–93x (keluar terlalu awal relatif ke puncak
   sebenarnya, meski masih untung besar).

Pola dari 5 contoh: PG **bisa** menangkap runner besar (#3), tapi lebih sering keluar jauh sebelum puncak
sesungguhnya begitu STRUKTUR/DISTRIBUSI terpicu (#1, #2, #4, #5) — konsisten dengan gambaran statistik di
atas (PG unggul di conviction tapi kalah di nadir, dan seringkali kalah dari M1 pada realisasi ekor).

## Keterbatasan (jujur)

1. **Ambang cakupan 30%** untuk "cukup data" saya pilih sendiri, tidak dispesifikasi di brief — hasil
   "tanpa data" (di JSON, dievaluasi B3/BT/M1 saja) sensitif terhadap pilihan ini.
2. **Struktur swing-low** adalah fraktal 3-bar 15-menit paling sederhana yang memenuhi definisi "diapit
   dua low lebih tinggi" — bukan deteksi struktur yang canggih; trader manusia mungkin membaca struktur
   berbeda (higher-timeframe, volume profile, dll).
3. **Horizon dipotong NOW_MS** (waktu run, 25 Sep dini hari) — kartu conviction yang masuk di akhir rentang
   (~22–24 Sep) punya horizon efektif hanya 1–3 hari, jauh dari 21 hari penuh; posisi ini dinilai
   mark-to-last, bukan hasil final.
4. **Artefak lonjakan 1-snapshot** pada token-token dengan peakRatio ekstrem (ribuan x) kemungkinan
   mendistorsi angka absolut ekor, meski perbandingan relatif antar-exit tetap adil (data harga sama).
5. **Sampel kecil di beberapa subset** (ekor≥50x/100x seringkali n=1–2, nadir-robinhood ekor≥10x n=3) —
   x realisasi rata-rata pada subset itu tidak bisa digeneralisasi dengan percaya diri tinggi.
6. Semesta *nadir* memakai jendela universe 3–21 Sep (sesuai skrip asli `bt-nadir-v2.cjs`), sedikit lebih
   sempit dari *conviction* (3–24 Sep) — bukan inkonsistensi, tapi perbedaan definisi semesta asli yang
   sengaja dipertahankan sesuai instruksi "salin persis".

## Kesimpulan

Bukti dari data 3–24 Sep TIDAK mendukung klaim bahwa exit dinamis "PG" secara umum mengalahkan exit rumus
tetap. Satu-satunya kemenangan signifikan PG adalah atas **BT** (trailing 40%/stop −60%) di semesta
**conviction** — dan itu sebagian besar karena BT dihukum oleh stop −60% pre-TP1-nya sendiri, bukan karena
PG istimewa. PG tidak pernah unggul signifikan atas **B3** (jual semua di 3x) di semesta manapun, dan kalah
signifikan dari BT di semesta nadir-robinhood. Pada metrik yang paling relevan dengan tesis pemilik
(realisasi di posisi-posisi runner ekor≥10x), exit sesederhana **M1** (1/3 di 3x + trailing 50%) sering
mengalahkan PG. Kesimpulannya: menahan "seperti manusia" dengan aturan holder/BS/volume/struktur di atas
BELUM terbukti lebih baik dari trailing sederhana — indikator dan ambang PG perlu dirancang ulang (atau
memang trailing-50% ala M1 sudah cukup dekat dengan optimal) sebelum dipertimbangkan untuk live.

---
*Skrip: `bt-pegang.cjs` · keluaran lengkap: `bt-pegang-out.json` · dijalankan di server (readonly DB, tidak
menyentuh live/bot).*
