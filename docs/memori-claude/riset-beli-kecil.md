---
name: riset-beli-kecil
description: "Riset 6 Sep 2026 (+TP cepat, on-chain 60 mnt; candle GMGN V4 telat 20–120 mnt): ikut beli KECIL (<$500) trader terpantau (323 event, 293 token, 17 jam Robinhood) merugi di semua aturan exit (TP500 SL50 −0,37/$1, F4 −0,22); beli kecil = penanda negatif (akhir 6 jam median 0,33×), bukan sinyal pump; subset konfluensi positif hanya karena look-ahead; skrip src2/alat/riset-beli-kecil.ts, data data/riset-beli-kecil-robinhood.json"
metadata:
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
---

User bertanya (6 Sep 2026): trader yang masuk kecil-kecil di awal apa selalu profit, bisa dipakai, ide
"beli kecil ikut mereka, TP 500%". Riset `src2/alat/riset-beli-kecil.ts` (fomo_wallet_tx beli terverifikasi
+ candle 1 mnt GMGN, horizon 6 jam, entry close menit beli +3%), hasil `data/riset-beli-kecil-robinhood.json`
di server. Diaudit 5 agen (bootstrap per token, CI95 semua negatif):
- KECIL n=323 (64% NotARandomUser, penyemprot ~14 token/jam): ≥2× 23%, ≥5× 6%, akhir 6 jam median 0,33×;
  PnL/$1: TP500 SL50 −0,37 (menang 7%), TP500 tanpa SL −0,45, TP200 −0,26, 2×/trailing −0,24, F4 −0,22.
  Tanpa NotARandomUser tetap negatif (≈ −0,20 F4). TP500 benar-benar kena 1,5–2,8% event; impas butuh ≥7%.
- BESAR n=151: ≥2× 26%, akhir median 0,60×; semua aturan juga negatif (F4 −0,15). Ukuran beli bukan
  prediktor pump; kecil justru penanda negatif.
- Subset "konfluensi 15 mnt" (+0,036) & "ditambah ≥$500" memakai informasi masa depan → tidak bisa
  diperdagangkan; versi jujur (masuk saat pembeli kecil ke-2 muncul, n=32) ≈ 0 (2×/trailing +0,007, F4 −0,13).
  Edge CardinalSaint2 (n=8) = satu token BELL 17×.
- Bias simulasi (trailing terisi di harga trail, token mati dibuang, wick untuk ≥N×, tanpa latensi) semuanya
  MEMPERBAIK → hasil nyata lebih buruk. Penjualan trader tidak direkam (hanya beli).
- Kesimpulan ke user: jangan dipakai sebagai sinyal masuk; kalau mau, uji hipotesis beku di paper ≥2 minggu:
  event = pembeli ke-2 trader berbeda ≤15 mnt, entry di candle pembeli ke-2, exit F4 / 2× jual 50% + trailing.

**Why:** agar tidak mengulang riset yang sama dan tidak membangun varian "ikut beli kecil TP 500%" tanpa
data baru. **How to apply:** data ≥2 minggu + rekaman jual trader dulu; laporkan n token unik; hindari fitur
look-ahead. Lihat [[statistik-alpha-nanti]], [[wallet-bsc-smart]].

**Lanjutan 6 Sep (TP cepat + on-chain).** `src2/alat/riset-tp-grid.ts` (grid TP 20–150% × SL 30/50/tanpa,
candle GMGN, cache `data/cache-candle/`) dan `src2/alat/riset-awal-onchain.cjs` (swap event PoolManager V4,
60 mnt setelah beli pertama, `data/riset-awal-onchain.json`). Temuan penting: **candle GMGN untuk pool V4
Robinhood baru muncul 20–120 mnt setelah pool lahir** (124 dari 403 token tanpa candle saat trader beli;
113 di antaranya V4) → riset berbasis candle GMGN melewatkan justru token paling awal; jangan pakai candle GMGN
sebagai acuan harga token < 2 jam. Hasil on-chain 60 mnt (322 event): 36% sempat 2× (median 2 mnt lalu
ambruk, akhir median 0,36×); TP cepat jual semua +20…+50% tetap negatif di semua kelas (impas butuh win ≥60%,
nyata 30–50%). Satu-satunya sel positif: token AWAL (GMGN belum terindeks) & kecil tanpa NotARandomUser, n=44,
TP +75–100% tanpa SL, time stop 60 mnt → +0,10…+0,13/$1 (n kecil, satu hari, entry optimis). Token yang
sudah terindeks GMGN saat beli = sudah telat (akhir median 0,14×).
