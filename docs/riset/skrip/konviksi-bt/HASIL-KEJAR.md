# Backtest "SUDAH TERBANG" (kejar pucuk) pada kartu CONVICTION (24 Sep 2026)

Pertanyaan pemilik: *"Bot kita sering membeli setelah harga sudah terbang; trader yang profit masuk setelah atensi terbukti (median 34 mnt setelah token lahir), bukan mengejar pucuk."* Riset ini mengukur empat fitur "sudah terbang" pada 985 kartu CONVICTION (`docs/riset/skrip/konviksi-bt/bt-conviction.cjs`, TIDAK diubah) memakai skrip turunan `bt-kejar.cjs` (baca-saja, DB readonly, dihapus dari server setelah selesai).

## Metodologi (delta dari bt-conviction.cjs)

Logika kartu (pemicu averaging/konfluensi/kolBagus, dedup `layakUlang`, sumber harga `token_snapshots`, horizon 7 hari, formula biaya, dan tiga aturan exit a) TP 1,5×, b) TP1 2×+trailing −40%, c) TP 3× — semuanya **tanpa stop**, "sama persis skrip asli") **disalin utuh**, hanya ditambah empat fitur dihitung PADA SAAT kartu terbit (tidak memakai data sesudahnya):

- **F1** = MC saat kartu ÷ MC alert-beli KOL **PERTAMA** pada token itu (seluruh riwayat token, bukan hanya jendela 14 hari pemicu).
- **F2** = MC saat kartu ÷ MC **minimum** semua alert-beli SEBELUM kartu (dihitung, tersedia di kode, tidak dibuatkan tabel bucket terpisah karena rentang bucket-nya tidak diminta secara eksplisit di tugas — hanya F1/F3/F4 yang punya definisi bucket).
- **F3** = umur token saat kartu (menit) = waktu kartu − `tokens.pair_created_at` (fallback `first_seen_at` bila kosong).
- **F4** = perubahan harga 60 menit SEBELUM kartu, dari `token_snapshots` (indeks `(token_id, ts)` dipakai, snapshot ≤ waktu target — tanpa look-ahead).

Cek skema server: `tokens.pair_created_at` terisi 242.552/364.037 (67%) baris secara keseluruhan, tapi **0/952** event di sample kartu ini yang jatuh ke fallback `first_seen_at` — semua token kartu CONVICTION punya `pair_created_at`. F4 terisi di **644/952 (67,6%)** event (sisanya tidak punya snapshot pada kedua titik waktu yang dibutuhkan).

Dijalankan di server (`NODE_PATH=/opt/memehunter/node_modules nice -n19 node bt-kejar.cjs`), 27 detik, DB readonly, tanpa restart/deploy. File sementara di server sudah dihapus.

## Ringkasan data

Sama seperti bt-conviction.cjs: 985 kartu → 952 event (33 tanpa snapshot harga) → **282 "matang"** (horizon 7 hari penuh) vs **952 "semua"** (termasuk 670 belum matang, exit di harga terakhir tersedia — bias arah tidak pasti, lihat HASIL.md keterbatasan #3). Konteks umur: dari 952 event, hanya 103 (10,8%) kartu terbit <15 menit sejak token lahir; mayoritas (610, 64%) terbit >4 jam setelah lahir — kartu CONVICTION rata-rata SUDAH menunggu lama relatif terhadap kelahiran token, pertanyaannya adalah apakah MC/harga saat itu sudah "kemahalan".

## Tabel F1 — MC saat kartu ÷ MC alert KOL pertama (exit c) TP 3× tanpa stop sebagai acuan; a/b lengkap di JSON)

**Semua kartu (n=952), gabungan chain:**

| Bucket F1 | n | mean a (1,5×) | mean b (2×+trail) | mean c (3×) | win c |
|---|---:|---:|---:|---:|---:|
| <1,2 | 300 | −4,6% | −7,5% | **−8,6%** | 32,0% |
| 1,2–2 | 177 | −3,9% | +6,0% | **+11,1%** | 33,3% |
| 2–4 | 182 | −10,7% | −8,7% | **−8,4%** | 28,6% |
| >4 | 293 | −6,5% | −0,6% | **+3,4%** | 31,4% |

**Subset matang (n=282), gabungan chain:**

| Bucket F1 | n | mean a | mean b | mean c | win c |
|---|---:|---:|---:|---:|---:|
| <1,2 | 84 | +9,5% | +10,0% | **+9,6%** | 52,4% |
| 1,2–2 | 35 | +21,4% | +37,1% | **+60,2%** | 57,1% |
| 2–4 | 53 | +19,5% | +26,5% | **+40,9%** | 54,7% |
| >4 | 110 | +8,0% | +22,7% | **+41,9%** | 46,4% |

**Temuan mengejutkan**: bucket F1 paling "belum terbang" (<1,2×) **BUKAN** yang terbaik — di kedua himpunan (semua & matang) bucket ini punya mean/win terendah atau mendekati terendah, kalah dari bucket 1,2–2× dan >4×. Arahnya **berlawanan** dengan hipotesis "makin belum terbang, makin bagus" untuk fitur F1 spesifik ini.

## Tabel F3 — umur token saat kartu (menit)

**Semua kartu (n=952), gabungan chain:**

| Bucket F3 | n | mean a | mean b | mean c | win c |
|---|---:|---:|---:|---:|---:|
| <15 mnt | 103 | −14,4% | −5,9% | **−4,9%** | 27,2% |
| 15–60 mnt | 138 | −8,2% | −6,5% | **+1,6%** | 29,7% |
| 60–240 mnt | 101 | −7,7% | −1,2% | **+2,6%** | 31,7% |
| >240 mnt | 610 | −4,2% | −2,1% | **−1,9%** | 32,5% |

Per chain (exit c, semua): Solana <15=−3,3%(n48) / 15–60=+7,6%(n64) / 60–240=**+20,6%**(n50) / >240=+10,3%(n230) — monoton naik lalu turun, kartu <15 mnt terlemah. Robinhood <15=−6,3%(n55) / 15–60=−3,6%(n74) / 60–240=−15,1%(n51,terburuk) / >240=−9,3%(n380) — tidak konsisten dengan hipotesis.

**Subset matang (n=282)**: <15 mnt justru mean TERTINGGI (+114,8%, n=13) dan >240 mnt terendah (+20,6%, n=227) — **arah terbalik** dari tabel "semua". Ini kemungkinan besar **confound**: subset matang condong ke kartu paling awal periode (perlu 7 hari penuh sejak ≤17 Sep), sehingga umur-muda-di-matang = token yang lahir DAN kartunya terbit di awal periode riset (rezim pasar awal), bukan bukti murni umur. n=13/19 terlalu kecil untuk disimpulkan.

## Tabel F4 — perubahan harga 60 menit sebelum kartu (cakupan 644/952=67,6%)

**Semua kartu (n=952), exit c (TP 3×):**

| Bucket F4 | n | mean c (gabungan) | mean c Solana | mean c Robinhood |
|---|---:|---:|---:|---:|
| <0% (turun) | 126 | **+11,3%** | +2,8% | **+18,5%** |
| 0–50% | 350 | +6,2% | +25,5% | −5,3% |
| 50–200% | 75 | −5,6% | +21,1% | −31,7% |
| >200% | 93 | **−20,1%** | +7,9% | **−41,2%** |
| na (snapshot kurang) | 308 | −8,0% | — | — |

**Ini fitur yang PALING konsisten mendukung hipotesis pemilik** — terutama di Robinhood: makin besar lonjakan harga 60 menit sebelum kartu, makin buruk hasilnya, MONOTON turun dari +18,5% (harga turun) ke −41,2% (lonjakan >200%). Solana tidak menunjukkan pola sejelas itu (bucket 0–50% dan 50–200% justru terbaik, >200% masih positif tipis). Subset matang menunjukkan arah yang sama (gabungan: <0%=+42,4% → >200%=−6,3%, turun monoton).

## Bootstrap per hari (1000×), CI90% selisih bucket terbaik vs terburuk, exit TP 3× (dataset "semua", chain digabung, 22 hari unik)

| Fitur | Terbaik vs terburuk | Selisih titik | CI90% |
|---|---|---:|---|
| F1 | 1,2–2× vs <1,2× | +19,7 pp | **[+2,4 pp, +39,5 pp]** — tidak mencakup nol |
| F3 | 60–240 mnt vs <15 mnt | +7,5 pp | [−22,0 pp, +37,0 pp] — mencakup nol |

F1: selisih signifikan secara statistik pada CI90%, TAPI arahnya berlawanan dengan hipotesis (bucket "sudah sedikit terbang" 1,2–2× MENGALAHKAN bucket "belum terbang" <1,2×, bukan sebaliknya). F3: arah konsisten dengan hipotesis (umur sangat muda terburuk) tapi TIDAK signifikan pada level ini.

## Uji aturan pra-registrasi: "lewati kartu bila F1>2" DAN "hanya umur token 15–240 menit"

Ditentukan SEBELUM melihat hasil bucket di atas. Dataset "semua" (n=952), exit c (TP 3×):

| Chain | n dasar | n lolos (%) | mean c dasar | mean c lolos | win dasar | win lolos |
|---|---:|---:|---:|---:|---:|---:|
| Solana | 392 | 53 (13,5%) | +9,5% | +12,8% | 33,7% | 30,2% |
| Robinhood | 560 | 62 (11,1%) | −8,8% | **−15,9%** | 29,8% | 24,2% |

Solana: sedikit membaik di mean tapi win rate malah turun. Robinhood: aturan justru MEMPERBURUK hasil di semua metrik.

**Split waktu (3–13 Sep vs 14–24 Sep), exit c:**

| Chain | Paruh | n dasar/lolos | mean c dasar | mean c lolos |
|---|---|---:|---:|---:|
| Solana | 3–13 Sep | 194/24 | +15,6% | **−23,3%** |
| Solana | 14–24 Sep | 198/29 | +3,6% | **+42,7%** |
| Robinhood | 3–13 Sep | 373/44 | −9,8% | −22,5% |
| Robinhood | 14–24 Sep | 187/18 | −6,7% | +0,4% |

**Solana TIDAK STABIL** — aturan berbalik dari sangat buruk (−23,3%) di paruh pertama menjadi sangat baik (+42,7%) di paruh kedua, dengan n lolos hanya 24 dan 29. Robinhood konsisten negatif/mendekati nol di kedua paruh (n lolos 44 dan 18, kecil). **Kesimpulan: aturan pra-registrasi ini TIDAK menunjukkan perbaikan yang stabil** — hasil gabungannya kelihatan oke untuk Solana hanya karena rata-rata dua paruh yang saling berlawanan tanda, bukan sinyal nyata; sample lolos terlalu kecil (18–62) untuk ditarik kesimpulan produksi.

## Kesimpulan jujur

1. **Hipotesis pemilik TIDAK didukung secara seragam oleh keempat fitur.** Fitur yang paling konsisten mendukung "jangan kejar pucuk" adalah **F4 (lonjakan harga 60 menit sebelum kartu)**, khususnya di Robinhood — monoton dari +18,5% (harga turun) sampai −41,2% (lonjakan >200%). Ini fitur yang paling layak dieksplorasi lebih lanjut sebagai saringan.
2. **F1 (MC vs alert KOL pertama) justru berlawanan arah** — bucket paling "belum terbang" adalah yang terlemah, bukan terkuat, dan selisih ini signifikan pada bootstrap CI90%. Kemungkinan penjelasan: MC yang nyaris tidak bergerak sejak alert pertama bisa menandakan minat pasar lemah (token gagal pump), bukan "murah karena belum ketahuan".
3. **F3 (umur token) arahnya konsisten lemah dengan hipotesis** di dataset "semua" (kartu <15 menit terlemah) tapi TIDAK signifikan secara statistik, dan BERBALIK di subset matang (kemungkinan besar karena confound rezim-waktu, bukan efek umur murni).
4. **Aturan pra-registrasi (F1≤2 & umur 15–240 mnt) TIDAK stabil** — Solana berbalik tanda antar paruh waktu, Robinhood konsisten memburuk atau netral. Tidak ada bukti cukup untuk mengadopsi aturan ini di produksi.
5. Cakupan data solid untuk F1/F3 (100%, tidak ada fallback/kosong pada sample kartu ini) tapi F4 hanya 67,6% — 32,4% kartu tak punya cukup snapshot untuk dihitung, dan bucket "na" untuk F4 justru bernilai negatif (−8,0%) yang bisa jadi sinyal tersendiri (token kurang terpantau) atau sekadar noise data.

## Keterbatasan (tambahan dari HASIL.md)

1. Semua keterbatasan metodologi bt-conviction.cjs tetap berlaku (saringan GMGN diabaikan, bias "belum matang" di dataset "semua", harga polling bukan tick-by-tick, dst — lihat `HASIL.md`).
2. F1/F2 memakai SELURUH riwayat alert token (tidak dibatasi jendela 14 hari pemicu) — untuk token yang baru pertama kali dapat kartu, F1≈F2≈1 secara definisi; untuk token lama dengan riwayat panjang, "alert pertama" bisa sangat jauh di masa lalu dan MC-nya sendiri noisy (alert kecil/size rendah).
3. Banyak sel bucket bersilang chain×waktu punya n kecil (13–62) — hasil granular (terutama tabel split-waktu aturan dan F3 bucket <15/15-60 mnt di subset matang) bersifat eksploratif, bukan konfirmatori.
4. Bootstrap dilakukan dengan chain digabung (Solana+Robinhood dipool) demi jumlah hari yang cukup (22 hari) — tidak dipecah per chain karena keterbatasan waktu komputasi di server 1-core; pemisahan penuh per-chain bisa memberi gambaran berbeda.
5. F4 memakai snapshot polling (bukan tick), jadi "perubahan 60 menit sebelum kartu" bisa melewatkan lonjakan sesaat di antara sampel, sama seperti keterbatasan harga entry/exit di bt-conviction.cjs.
6. F2 dihitung dalam kode tapi tidak dibuatkan tabel bucket terpisah (tugas hanya menspesifikasi rentang bucket untuk F1/F3/F4).

## Berkas

- Skrip turunan (baca-saja, dihapus dari server setelah selesai): `docs/riset/skrip/konviksi-bt/bt-kejar.cjs`
- Output mentah lengkap (semua pecahan bucket/chain/bootstrap/aturan): `docs/riset/skrip/konviksi-bt/bt-kejar-out.json`
- Skrip & hasil asli (tidak diubah): `docs/riset/skrip/konviksi-bt/bt-conviction.cjs`, `docs/riset/skrip/konviksi-bt/HASIL.md`
