# Backtest ATURAN ARUS DOMPET (holder flow) — hasil & batasan

Skrip: `bt-arus.cjs` (dijalankan di server, DB readonly, ~62 detik). Keluaran mentah: `bt-arus-out.json`.
Titik masuk disalin verbatim dari `docs/riset/skrip/konviksi-bt/bt-conviction.cjs` (semesta **conviction**) dan
`docs/riset/skrip/nadir-bt/bt-nadir-v2.cjs` (semesta **nadir** N0). Model biaya identik skrip lain di repo
(`FEE(x)=(x*0.9875²*5-0.004)/5-1` per $5 posisi; jual bertahap pakai proceeds kumulatif + $0.002/tx).

## Aturan yang dikunci (ringkas — teks lengkap ada di kepala `bt-arus.cjs`)

- **BAGUS** = wallet dgn baris `wallet_profil_snapshot` terbaru (as_of ≤ waktu keputusan, tanpa look-ahead) bertier `A`.
- **WHALE** = usd_value di ~10% teratas holder token itu pada snapshot yang sama (holder_snapshots per token
  cuma menyimpan top holder, median ~20 baris/snapshot → WHALE praktis = ~2 teratas dari 20).
- **TOP-10 NON-LP** = holder rank ke-2..11 by usd_value (rank-1 diasumsikan pool LP — **asumsi, tidak
  diverifikasi via label on-chain**, lihat Batasan).
- Qty per holder = usd_value ÷ harga token_snapshots terdekat ≤ ts snapshot itu sendiri.
- W1 KELUAR: ≥2 wallet BAGUS yang ada di snapshot sebelumnya, rata² (bobot usd) menjual ≥40% qty dlm ≤60 mnt.
- W2 KELUAR: total qty top-10 non-LP (identitas sama) turun ≥25% dlm ≤60 mnt.
- W3 TAHAN: ≥2 wallet BAGUS/WHALE masuk baru (≥$200) atau menambah qty ≥50% dlm ≤60 mnt → jeda trailing 6 jam.
- Semua varian W & WK: ambil modal — jual 50% pertama kali harga ≥2×. Sebelum 2×: W1/W2 bisa memicu jual
  semua; W3 tak berefek; tak ada stop harga (murni sinyal dompet). Sesudah 2× (sisa 50%): default trailing
  struktural (harga < swing-low 15 mnt terakhir × 0,97); W1/W2 override jual semua sisa; W3 menjeda trailing
  6 jam; WK = gabungan ketiganya.
- BT (pembanding): 50%@2×, 25%@4×, sisa trailing 40% dari puncak sejak 2×, stop −60% hanya sebelum 2×.
- B3 (pembanding): jual semua di 3×. Horizon 7 hari, "diam >24 jam & harga <5% entry → nilai 0" identik nadir-v2.

## Cakupan data (temuan penting SEBELUM menilai hasil)

- `holder_snapshots`: 1,44 jt baris, 38.220 token, tapi **hanya 4.643 token (12%) yang punya ≥2 snapshot-instant
  berbeda waktu** — mayoritas token cuma tersnapshot SEKALI sepanjang riwayatnya. Dari 1.147 posisi (conviction+
  nadir, solana+robinhood) yang punya data harga, **hanya 172 (15%) yang lolos syarat cakupan** (≥2 instant,
  jarak rata² ≤30 menit) untuk dinilai dengan W1/W2/W3/WK. Sisanya (85%) hanya dinilai dengan B3/BT.
- `wallet_profil_snapshot` cuma mencakup **18–22 Sep 2026** (bukan 2–23 Sep seperti `holder_snapshots`/`token_snapshots`).
  Posisi yang masuk sebelum 18 Sep otomatis tidak akan pernah menemukan wallet BAGUS (tak ada profil utk
  dicocokkan), jadi W1/W3 pada posisi lama secara struktural bias ke "tidak ada sinyal".
- Kesimpulan: n efektif untuk aturan wallet SANGAT KECIL (conviction gabungan n=152, nadir gabungan n=20) —
  jauh di bawah target statistik yang wajar. Angka di bawah ini deskriptif, bukan bukti kuat.

## Hasil — semesta **conviction** (kartu conviction, entry harga = kartu+2 mnt)

| chain | aturan | n | winrate | mean%/posisi | median%/posisi | total $ | tanpa 2 terbaik |
|---|---|---|---|---|---|---|---|
| solana | B3 | 396 | 36% | +12.3% | -22.9% | $243.22 | $223.97 |
| solana | BT | 396 | 33% | -6.5% | -39.4% | -$129.35 | -$182.60 |
| solana | W1 | 51 | 24% | -18.1% | -4.9% | -$46.05 | -$64.81 |
| solana | W2 | 51 | 31% | +0.4% | -2.7% | $0.92 | -$23.19 |
| solana | W3 | 51 | 24% | -20.9% | -4.9% | -$53.41 | -$71.85 |
| solana | WK | 51 | 31% | 0.0% | -2.7% | $0.10 | -$24.01 |
| robinhood | B3 | 562 | 30% | -8.5% | -37.3% | -$239.44 | -$258.69 |
| robinhood | BT | 562 | 31% | -12.4% | -45.3% | -$348.83 | -$390.71 |
| robinhood | W1 | 101 | 32% | -22.1% | -65.3% | -$111.52 | -$153.33 |
| robinhood | W2 | 101 | 34% | -7.1% | -45.1% | -$36.06 | -$99.58 |
| robinhood | W3 | 101 | 32% | -27.8% | -65.3% | -$140.27 | -$165.87 |
| robinhood | WK | 101 | 34% | -6.6% | -45.1% | -$33.31 | -$96.84 |
| **gabungan** | B3 | 958 | 32% | +0.1% | -33.5% | $3.78 | -$15.47 |
| **gabungan** | BT | 958 | 32% | -10.0% | -43.9% | -$478.17 | -$531.42 |
| **gabungan** | W1 | 152 | 29% | -20.7% | -51.1% | -$157.57 | -$202.27 |
| **gabungan** | W2 | 152 | 33% | -4.6% | -17.1% | -$35.13 | -$98.66 |
| **gabungan** | W3 | 152 | 29% | -25.5% | -51.1% | -$193.68 | -$226.49 |
| **gabungan** | WK | 152 | 33% | -4.4% | -17.1% | -$33.21 | -$96.74 |

Bootstrap per hari CI90% (WK − BT), gabungan: mean diff **+4.0 poin%**, CI90% **[-9,1%, +14,5%]** (n=152,
15 hari) → **melewati nol, tidak signifikan**. W2 saja: diff +3,8 poin%, CI90% [-9,0%, +15,3%] — sama, tak
signifikan. Ekor (puncak ≥10×) untuk W2: n=5 dari 152, sumbangan $60,25 (≈lebih dari total $ WK/W2 sendiri —
artinya di luar 5 posisi ekor itu W2/WK justru rugi bersih). Tidak ada posisi conviction-cakupan-cukup yang
puncaknya ≥50×/100×. Paruh waktu W2: paruh1 (76 posisi, +0,5% mean) vs paruh2 (76 posisi, -9,8% mean) — turun
tajam, konsisten dgn makin sedikit wallet BAGUS teridentifikasi/profil makin basi di paruh kedua.

## Hasil — semesta **nadir** N0 (entry di zona nadir 10–30% dari puncak sesudah pump ≥3×)

| chain | aturan | n | winrate | mean%/posisi | median%/posisi | total $ | tanpa 2 terbaik |
|---|---|---|---|---|---|---|---|
| solana | B3 | 101 | 38% | +12.5% | -25.3% | $62.97 | $43.73 |
| solana | BT | 101 | 50% | +12.1% | -0.8% | $61.13 | $37.11 |
| solana | W1 | 7 | 57% | +15.3% | +53.8% | $5.36 | -$5.22 |
| solana | W2 | 7 | 57% | +17.3% | +53.8% | $6.07 | -$4.51 |
| solana | W3 | 7 | 57% | +15.3% | +53.8% | $5.36 | -$5.22 |
| solana | WK | 7 | 57% | +17.3% | +53.8% | $6.07 | -$4.51 |
| robinhood | B3 | 88 | 38% | +11.1% | -35.1% | $48.75 | $29.50 |
| robinhood | BT | 88 | 43% | +11.6% | -30.7% | $51.02 | $13.86 |
| robinhood | W1 | 13 | 62% | +4.4% | +26.6% | $2.86 | -$6.22 |
| robinhood | W2 | 13 | 62% | +12.7% | +26.6% | $8.28 | -$1.15 |
| robinhood | W3 | 13 | 62% | +0.8% | +6.3% | $0.52 | -$8.25 |
| robinhood | WK | 13 | 62% | +13.3% | +25.6% | $8.63 | -$0.80 |
| **gabungan** | B3 | 189 | 38% | +11.8% | -30.5% | $111.72 | $92.48 |
| **gabungan** | BT | 189 | 47% | +11.9% | -10.7% | $112.16 | $72.94 |
| **gabungan** | W1 | 20 | 60% | +8.2% | +30.8% | $8.22 | -$2.36 |
| **gabungan** | W2 | 20 | 60% | +14.3% | +35.5% | $14.35 | $3.57 |
| **gabungan** | W3 | 20 | 60% | +5.9% | +7.3% | $5.88 | -$4.70 |
| **gabungan** | WK | 20 | 60% | +14.7% | +37.8% | $14.70 | $3.93 |

Bootstrap per hari CI90% (WK − BT), gabungan: mean diff **-3,5 poin%**, CI90% **[-11,2%, +5,3%]** (n=20, 10
hari) → melewati nol, tidak signifikan (dan n=20 terlalu kecil utk hari-bootstrap yang berarti). Tidak ada
posisi nadir-cakupan-cukup yang puncaknya ≥10×. Paruh waktu WK: paruh1 (n=10, +32,6% mean) vs paruh2 (n=10,
-3,2% mean) — juga menurun, sama seperti conviction.

## Deskriptif — lead time peringatan sebelum dump/lonjakan besar (semua posisi cakupan-cukup, n=172)

| | n event (dump ≥50% dlm 6 jam) | ada peringatan W1/W2 sebelumnya | rata² lead time |
|---|---|---|---|
| conviction | 129 | 25 (19%) | 33 menit |
| nadir | 30 | 2 (7%) | 167 menit |
| gabungan | 159 | 27 (17%) | 43 menit |

| | n event (lonjakan ≥2× dlm 6 jam) | ada peringatan W3 sebelumnya | rata² lead time |
|---|---|---|---|
| conviction | 113 | 46 (41%) | 62 menit |
| nadir | 31 | 3 (10%) | 137 menit |
| gabungan | 144 | 49 (34%) | 67 menit |

W3 (masuk/tambah wallet BAGUS/WHALE) mendahului sekitar sepertiga lonjakan besar di semesta conviction dengan
lead time median puluhan menit — sinyal paling menjanjikan dari ketiganya secara deskriptif, tapi 59-66% dump
dan lonjakan tetap TANPA peringatan sama sekali, jadi tak bisa diandalkan sebagai gerbang tunggal.

## Kesimpulan jujur

1. **Tidak ada bukti keunggulan WK/W1/W2/W3 atas BT (pembanding fix) yang lolos uji signifikansi** — semua
   selisih bootstrap CI90% melewati nol, baik di semesta conviction (n=152) maupun nadir (n=20).
2. Di semesta conviction, WK/W2 justru mendekati impas (mean ~0% s.d -4%) sementara B3 murni (jual semua di
   3×) mengungguli BT — arus dompet TIDAK memperbaiki hasil dibanding cuma pegang & jual di 3×.
3. Di semesta nadir, angka WK (+14,7%) terlihat lebih baik dari B3/BT (+11,8%/+11,9%) tapi n=20 sangat kecil,
   CI90% negatif-ke-positif, dan performa menurun tajam di paruh waktu kedua — **tidak layak dijadikan aturan
   siap pakai**.
4. Penyebab utama n kecil: kepadatan `holder_snapshots` sangat rendah (88% token cuma 1 snapshot seumur
   hidup) dan `wallet_profil_snapshot` cuma mencakup 18-22 Sep — bukan kegagalan logika aturan, tapi
   keterbatasan data historis yang direkam. Kalau perekaman holder snapshot diperbanyak (mis. tiap 15-30 mnt
   utk token yang sedang dipantau) dan profil wallet direkam sejak awal, n bisa jauh lebih besar dan
   kesimpulan bisa berubah.
5. Asumsi yang belum diverifikasi: rank-1 usd_value = LP/pool (tanpa label on-chain); ambang MASUK $200; WHALE
   = persentil 90 dari daftar top-~20 holder (bukan seluruh holder token). Kalau hasil ini mau dipakai lebih
   jauh, asumsi ini perlu dicek dulu.

Sesuai perintah pemilik: tidak ada perubahan pada bot/live/paper. Ini murni riset baca-data.
