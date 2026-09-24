# ATURAN MOONBAG — backtest exit yang tetap ambil modal tapi menangkap ekor runner besar (25 Sep 2026)

Sumber pertanyaan pemilik: *"bagaimana kalau ada token running 100× ke atas? kalau jual semua di 3× tidak ada
cerita $6 jadi $1 juta"*. Tujuan: cari exit yang tetap disiplin ambil modal di awal TAPI tidak otomatis
memotong upside kalau tokennya ternyata runner ekstrem.

Dijalankan di server (readonly `/opt/memehunter/data/hunter.db`), 1 proses `nice -n 19`, selesai **54 detik**.
Skrip: `bt-moonbag.cjs`. Titik masuk disalin **persis** dari dua skrip acuan (dibaca lebih dulu, tidak diubah):
`docs/riset/skrip/konviksi-bt/bt-conviction.cjs` (semesta **kartu**) dan
`docs/riset/skrip/nadir-bt/bt-nadir-v2.cjs` (semesta **nadir** N0, versi tanpa filter "hidup 24 jam" —
bebas survivorship). Hanya EXIT dan horizon yang diubah.

## ATURAN DIKUNCI (ditulis sebelum melihat hasil)
- Horizon diperpanjang 7 → **21 hari**, dibatasi data yang tersedia (bukan dipotong paksa).
- Posisi belum tertutup saat horizon: nilai = harga snapshot terakhir (mark-to-last). Token dianggap **mati** →
  nilai 0 tanpa biaya jual, bila snapshot berhenti >24 jam DAN harga terakhir <5% harga masuk.
- "puncak" (max harga/entry) posisi dihitung dari seluruh path yang ada, independen dari exit — dipakai untuk
  klasifikasi ekor ≥10×/50×/100× dan distribusi.
- Model biaya = disalin dari nadir v2 (FEE_FACTOR 0,9875² dikali gross multiple, FIXED_PER_TX $0,002/transaksi
  termasuk beli), $5/posisi.
- **Enam exit:**
  - **B3** — jual semua di 3× (baseline kartu).
  - **BT** — 50% di 2×, 25% di 4×, sisa 25% trailing 40% dari puncak, stop −60% (hanya sebelum 2×) (baseline nadir).
  - **M1** — 1/3 di 3× (modal kembali), sisa 2/3 trailing 50% dari puncak, tanpa stop.
  - **M2** — 50% di 2×, 25% di 5×, sisa 25% trailing 60% dari puncak, tanpa stop.
  - **M3** — 1/3 di 3×, 1/3 di 10× (sebelum 10× tanpa trailing), sisa 1/3 trailing 50% dari puncak **mulai
    sesudah 10×**, tanpa stop.
  - **M4** — 50% di 2×, sisa 50% moonbag murni dipegang tanpa trailing sampai horizon; exit hanya jika turun
    −90% dari puncak.

## Cakupan
| Semesta | Tahap | n |
|---|---|---:|
| kartu | event kartu setelah dedup | 989 |
| kartu | posisi (ada token+snapshot) | **964** |
| nadir | universe alert pertama 3–21 Sep | 1630 |
| nadir | pump ≥3× tercapai | 240 |
| nadir | zona nadir tersentuh | 191 |
| nadir | posisi N0 | **189** |

## Hasil utama — semesta KARTU ($5/posisi, net biaya, horizon 21 hari)
| chain | exit | n | winrate | rata % | median % | total $ | total $ tanpa 2 terbaik |
|---|---|---:|---:|---:|---:|---:|---:|
| solana (398) | B3 | 398 | 36,9% | +16,5% | −26,3% | +329,12 | +309,87 |
| solana | BT | | 33,9% | −2,6% | −52,9% | −50,88 | −104,13 |
| solana | M1 | | 36,9% | +23,7% | −26,3% | +471,14 | +358,34 |
| solana | M2 | | 45,7% | +17,6% | −2,7% | +350,56 | +292,21 |
| solana | **M3** | | 36,7% | **+33,5%** | −26,3% | **+666,21** | **+549,12** |
| solana | M4 | | 46,5% | +18,6% | −2,7% | +370,19 | +215,93 |
| robinhood (566) | B3 | 566 | 27,2% | −9,1% | −38,5% | −258,42 | −277,67 |
| robinhood | BT | | 26,3% | −15,1% | −49,8% | −427,29 | −469,17 |
| robinhood | M1 | | 27,2% | −11,8% | −38,5% | −333,28 | −409,68 |
| robinhood | M2 | | 31,3% | −12,2% | −29,9% | −346,29 | −380,47 |
| robinhood | M3 | | 26,1% | −12,7% | −38,5% | −358,48 | −429,05 |
| robinhood | M4 | | 33,2% | −18,5% | −29,9% | −524,86 | −614,68 |
| **gabungan (964)** | B3 | 964 | 31,2% | +1,5% | −35,3% | +70,70 | +51,45 |
| gabungan | BT | | 29,5% | **−9,9%** | −50,8% | −478,16 | −531,41 |
| gabungan | M1 | | 31,2% | +2,9% | −35,3% | +137,86 | +25,05 |
| gabungan | M2 | | 37,2% | +0,1% | −20,3% | +4,27 | −54,08 |
| gabungan | **M3** | | 30,5% | **+6,4%** | −35,3% | **+307,73** | +190,64 |
| gabungan | M4 | | 38,7% | −3,2% | −20,3% | −154,67 | −309,64 |

## Hasil utama — semesta NADIR N0 ($5/posisi, net biaya, horizon 21 hari)
| chain | exit | n | winrate | rata % | median % | total $ | total $ tanpa 2 terbaik |
|---|---|---:|---:|---:|---:|---:|---:|
| solana (101) | B3 | 101 | 35,6% | +10,2% | −29,9% | +51,26 | +32,01 |
| solana | BT | | 49,5% | +8,8% | −0,8% | +44,50 | +20,48 |
| solana | M1 | | 35,6% | +8,4% | −29,9% | +42,33 | −12,99 |
| solana | M2 | | 55,4% | +13,2% | +3,8% | +66,66 | +38,63 |
| solana | M3 | | 35,6% | +12,8% | −29,9% | +64,59 | +1,62 |
| solana | M4 | | 55,4% | +7,6% | +6,9% | +38,50 | +3,39 |
| robinhood (88) | B3 | 88 | 36,4% | +10,7% | −35,1% | +46,87 | +27,63 |
| robinhood | BT | | 40,9% | +15,4% | −35,1% | +67,97 | +30,14 |
| robinhood | M1 | | 36,4% | +12,8% | −35,1% | +56,50 | −4,19 |
| robinhood | M2 | | 43,2% | +4,8% | −26,9% | +20,96 | −10,77 |
| robinhood | M3 | | 36,4% | +3,6% | −35,1% | +15,66 | −50,52 |
| robinhood | M4 | | 43,2% | −8,6% | −26,9% | −37,68 | −69,71 |
| **gabungan (189)** | B3 | 189 | 36,0% | +10,4% | −33,0% | +98,13 | +78,89 |
| gabungan | BT | | 45,5% | **+11,9%** | −8,4% | **+112,47** | +73,25 |
| gabungan | M1 | | 36,0% | +10,5% | −33,0% | +98,83 | +15,98 |
| gabungan | M2 | | 49,7% | +9,3% | −0,8% | +87,62 | +50,19 |
| gabungan | M3 | | 36,0% | +8,5% | −33,0% | +80,25 | +6,45 |
| gabungan | M4 | | 49,7% | +0,1% | −0,8% | +0,82 | −34,29 |

## Sumbangan ekor (posisi dengan puncak ≥10×) — gabungan chain
| Semesta | n ekor ≥10× (dari total) | exit | x realisasi rata² pada ekor | kontribusi $ dari ekor |
|---|---|---|---:|---:|
| kartu | 42/964 (4,4%) | B3 | **3,00** (selalu tepat, mekanis) | +404,18 |
| kartu | | BT | 2,61 | +324,45 |
| kartu | | M1 | 5,12 | +838,43 |
| kartu | | M2 | 3,92 | +592,45 |
| kartu | | **M3** | **7,32** (tertinggi) | **+1288,23** (tertinggi) |
| kartu | | M4 | 4,49 | +708,23 |
| nadir | 9/189 (4,8%) | B3 | **3,00** | +86,61 |
| nadir | | BT | 2,85 | +80,18 |
| nadir | | M1 | 4,89 | +169,33 |
| nadir | | M2 | 3,45 | +106,25 |
| nadir | | **M3** | **6,52** (tertinggi) | **+241,07** (tertinggi) |
| nadir | | M4 | 3,21 | +95,70 |

Posisi puncak ≥50×: kartu 6/964 (0,6%), nadir 1/189 (0,5%). Puncak ≥100×: kartu **2/964** (0,2%), nadir **1/189**
(0,5%). Pada 2 token kartu ≥100× itu, x realisasi: B3=3,00; BT=1,45; M1=1,85; M2=5,39; **M3=7,17**; **M4=9,83**
(n terlalu kecil untuk disimpulkan andal, tapi arahnya konsisten — makin banyak tahap trailing, makin banyak
ekor tertangkap).

## Bootstrap per hari, CI90% selisih vs baseline B3
| Semesta | chain | exit vs B3 | selisih rata % | CI90% | signifikan? |
|---|---|---|---:|---|---|
| kartu | gabungan | BT | −11,4pp | [−16,6; −6,8] | **YA, lebih buruk** |
| kartu | **solana** | **M3** | **+16,9pp** | **[+1,7; +34,6]** | **YA, lebih baik** |
| kartu | robinhood | M4 | −9,4pp | [−16,8; −2,6] | **YA, lebih buruk** |
| kartu | gabungan | M3 | +4,9pp | [−2,9; +12,6] | tidak (titik terbaik, CI lebar) |
| nadir | gabungan | M4 | −10,3pp | [−18,1; −1,9] | **YA, lebih buruk** |
| nadir | lainnya (BT/M1/M2/M3) | — | — | semua melewati nol | tidak |

## Distribusi puncak (semua posisi, gabungan chain)
| Semesta | p50 | p90 | p95 | max | <2× | 2–5× | 5–10× | 10–50× | 50–100× | ≥100× |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| kartu (964) | 1,51× | 5,51× | 8,80× | **4322×** | 67,8% | 21,3% | 6,5% | 3,7% | 0,4% | 0,2% |
| nadir (189) | 1,72× | 6,01× | 9,14× | **8153×** | 58,7% | 28,0% | 8,5% | 4,2% | 0% | 0,5% |

## Split paruh waktu — contoh ketidakstabilan
- kartu M3 gabungan: awal +0,4% (n482) → akhir +12,4% (n482).
- nadir BT gabungan: awal +4,0% (n94) → akhir +19,7% (n95).
Hasil bergeser besar antar paruh — konsisten dengan sampel ekor yang kecil (9–42 posisi) mendominasi total $.

## Kesimpulan jujur
1. **Hipotesis pemilik terbukti secara mekanis**: B3 selalu merealisasikan **tepat 3,00×** pada setiap posisi
   ekor, termasuk dua token kartu yang puncaknya 4322× dan 8153× — "cerita $6 jadi $1 juta" memang dibuang
   oleh rule jual-semua-di-3×.
2. **M3** (1/3 di 3×, 1/3 di 10×, sisa trailing 50% pasca-10×) paling konsisten unggul menangkap ekor di
   **kedua** semesta (x realisasi & kontribusi $ ekor tertinggi) dan unggul rata² gabungan di semesta kartu
   (+6,4% vs B3 +1,5%) — tapi baru **signifikan CI90% khusus di Solana** (+16,9pp), bukan di gabungan chain
   maupun di semesta nadir (di nadir M3 malah sedikit di bawah B3).
3. **BT** (baseline nadir, ada stop −60%) signifikan **lebih buruk** dari B3 di semesta kartu — stop ketat
   sebelum 2× menghukum semesta yang median-nya sudah negatif.
4. **M4** (moonbag murni, tanpa TP bertahap) tampil **terburuk atau nyaris terburuk** di kedua semesta,
   signifikan lebih buruk dari B3 di Robinhood (kartu) dan gabungan (nadir) — memegang tanpa ambil untung
   parsial menggerus rata² dari 95%+ posisi yang TIDAK jadi runner besar.
5. **Chain sangat menentukan**: Solana punya runner ekstrem (maks 4322×/8153×), Robinhood tidak (maks
   62,6×/32,7× saja) — di Robinhood exit bertahap cenderung rugi lebih, bukan untung.
6. **Batasan**: (a) posisi ekor ≥10× hanya 6–42 per sel, ≥100× cuma 0–2 — satu-dua token ekstrem mendominasi
   total $ (lihat kolom tanpa-2-terbaik yang sering nyaris nol/negatif untuk M1/M3/M4); (b) horizon 21 hari
   masih memotong runner yang baru naik di ujung jendela data (dinilai mark-to-last, belum final); (c) ambang
   "mati=0" (diam >24j & harga <5%) bisa salah klasifikasi token yang sebenarnya masih hidup tapi ilikuid;
   (d) tidak ada slippage tambahan untuk ukuran posisi lebih besar dari $5 — order jual besar di puncak
   runner sering tak fill penuh pada harga snapshot; (e) split paruh waktu tidak stabil. **Belum ada bukti
   cukup kuat untuk deploy live** — M3 adalah kandidat terkuat (terutama Solana), tapi butuh sampel ekor lebih
   besar sebelum dipercaya.
