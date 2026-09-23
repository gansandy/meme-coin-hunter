# Riset 24 Sep 2026 — apakah ikut wallet bagus GMGN menguntungkan dengan jeda kita?

Data: aktivitas 7 hari 54 wallet kawanan (GMGN `vas/api/v1/wallet_activity`, 32.533 transaksi, 4.712 token), harga
lilin **1 detik** GMGN (`api/v1/token_candles … resolution=1s`, 15 dtk setelah 15 mnt). Diambil lewat tab browser yang
sudah login (hanya baca). Biaya model: 1,5 %/sisi + prioritas ≈ 1 % modal $20 → `net = kotor × 0,97 − 0,01`.
Harga beli kita = high lilin detik itu (terburuk) atau close terakhir; harga jual = low lilin detik itu.
Validasi: simulasi di harga & waktu wallet sendiri (jeda 0) = ROI GMGN wallet (0,833 vs 0,831; 2,046 vs 2,045).

## 1. Ikut satu wallet (978 episode = beli pertama per token, 3 hari terakhir, ≤25/wallet), keluar saat dia jual
| jeda masuk | rata-rata | median | tanpa 2 terbaik | menang |
|---|---|---|---|---|
| 0 dtk (harga dia) | +41 % | +1 % | +26 % | 51 % |
| 2 dtk | −1 % | −17 % | −13 % | 17 % |
| 5 dtk | +1 % | −14 % | −12 % | 18 % |
| 15 dtk | −6 % | −10 % | −11 % | 16 % |
Exit tetap (SL20/TP40, TP1 30 %+trailing, SL30/TP100, SL10/TP20) pada jeda ≥ 2 dtk: −7 … −9 % per transaksi.
Per wallet: hampir semua negatif begitu ada jeda; positif tipis & tidak konsisten antar-paruh: 2tVn, Aupf, 7tkP=CFkd.
Wallet "sniper" (median tahan < 20 dtk, MC beli ±$4k, menang 90–100 %): GpTX, Cook 8deJ, 8i5U, 8NJ7, 6gAg, GH9y, HTM8,
7E9j, FVZR, 9N9X, 4XMP, 2kW5 — tidak bisa diikuti (sudah jual sebelum kita masuk).
**Kesimpulan: copy trade wallet top GMGN rugi untuk kita — edge mereka = masuk paling awal + ekor gemuk.**

## 2. Kawanan (≥ 2 label berbeda beli token sama ≤ 10 mnt; 228 sinyal 7 hari, klaster & wallet banjir dibuang)
Exit tetap: −1 … −9 %/transaksi di semua jeda. Ikut keluar saat anggota pertama jual: rata-rata +10 % (jeda 2–15 dtk)
tetapi tanpa 2 terbaik ≈ 0 %, median −5 %, menang 25 %. Puncak 30 mnt dari masuk+5 dtk: median 1,26×, ≥ 2× 28 %.
Pecahan: ≥ 4 wallet kita di token yang sama = terburuk (menang 3–11 %) → kerumunan = likuiditas keluar.
MC < $10k & tanpa sniper sedikit lebih baik, belum kokoh.

## 3. Kartu yang kita kirim (sampai 24 Sep 03:30)
Early 60 kartu: semua exit negatif (−7 … −23 %), puncak 30 mnt median 1,22×. Conviction 6, AWSnum 12, Pemimpin 3 = sampel kecil.

## 4. Klaster operator (token sama)
7tkP = CFkd (100 %), GUjY ≈ 2kW5 (86 %) → diberi label sama; kawanan dihitung per label.

## 5. Jalur cepat Helius (bug diperbaiki 24 Sep)
`logsSubscribe mentions` menangkap tx ORANG LAIN yang menyebut wallet: jijo 4BdK & radi FAic ±300 notifikasi/dtk, Limf,
5hAg ratusan/mnt → antrean 2 tx/dtk penuh, beli wallet lain terbuang (hanya 2 deteksi/25 mnt). Perbaikan: penahan banjir
(>120/mnt dilepas 24 jam), harga dari struk (tanpa DexScreener, sumber jeda 38 dtk), 4 pekerja, coba ulang getTransaction.
Jeda blok→deteksi kini ±1,6 dtk.

## 6. Tambahan setelah kritik Astra (24 Sep ±03:10–03:50)
- **Metode identik d = 0**: memakai lilin (high beli/low jual) juga pada d = 0 → median −13 %, tanpa-2 −6 %, menang 23 %
  (d2 −17/−13/17 %, d5 −14/−13/17 %, d15 −10/−12/15 %). Gap ke lilin terakhir p50 0 dtk, p90 0/1/2/6 dtk (d0/2/5/15).
  Artinya skenario harga (beli di high, jual di low detik yang sama) saja sudah menghapus edge; latensi menambah sedikit.
- **Grid masuk bersyarat** (tunggu w = 15–600 dtk, masuk hanya bila harga bergerak x % dari harga wallet; 813 episode,
  exit F1–F4/TS): tidak ada sel positif; terbaik −3 % (≈ biaya). Tidak ada edge kotor di horizon menit.
- **Hipotesis Astra 5b — jual wallet sebagai info exit** (kawanan, masuk +5 dtk, n213): exit saat anggota pertama jual
  avg +14 / median −5 / tanpa-2 +4 vs exit waktu ACAK dengan distribusi lama tahan sama (30 permutasi): avg median 0
  (rentang −9…+20), tanpa-2 median −8. Informasi ada (±12 poin), nilai absolut tipis.
- **F Solana, biaya eksplisit** (2,25 %/leg + $0,207/tx): $5 +16 % (tanpa-2 +9), $20 +22 %, $50 +23 %; A −19…−26 %.
  Dibekukan sebagai paper prospektif: docs/riset/F-paper-beku.md.

## 7. "Di GMGN banyak yang profit gila-gilaan" (pertanyaan pemilik, 24 Sep ±05:50 WIB) — data yang sama, dua uji baru
- **Keahlian wallet top GMGN NYATA dan menetap.** 29 wallet dengan ≥ 10 token di tiap paruh (17–20 Sep vs 20–24 Sep, harga & waktu
  mereka sendiri): Spearman ROI paruh 1 vs paruh 2 = **0,45**; 20 dari 29 positif di kedua paruh; sepertiga teratas paruh 1 →
  paruh 2 rata-rata **+36 %** ROI, sepertiga terbawah −3,5 %. Jadi profit besar di papan GMGN bukan sekadar kebetulan.
- **Tetapi edge itu milik eksekusi mereka.** Gaya wallet dari median lama tahan paruh LAMA (tanpa look-ahead), hasil ikut dengan
  exit cermin di 3 hari terakhir (biaya model §intro):
  | gaya (n wallet) | jeda 0 (harga dia) | jeda 2 dtk | jeda 15 dtk |
  |---|---|---|---|
  | tahan < 1 mnt (14) | avg +46 / median +11 % | −15 / −20 % | −10 / −7 % |
  | 1–10 mnt (15) | +18 / −2 % | −10 / −18 % | −10 / −14 % |
  | 10–60 mnt (5) | +73 / −4 % (tanpa-2 +15) | +32 / −11 % (tanpa-2 −10) | +26 / −11 % (tanpa-2 −12) |
  | ≥ 1 jam (5) | −7 / −5 % | −24 / −16 % | −22 / −16 % |
  Hipotesis "wallet yang tahan lama bisa ditiru walau telat" GAGAL: wallet ≥ 1 jam bahkan rugi di harga mereka sendiri pada periode ini.
- Kesimpulan untuk pemilik: yang "gila-gilaan" itu nyata tetapi berasal dari masuk di detik pertama (sniper/peluncuran, sering orang
  dalam) + ekor gemuk; papan & postingan X hanya menampilkan pemenang. Bot $50 di VPS 1 core tidak bisa bersaing di milidetik →
  jalur kita tetap yang TIDAK butuh kecepatan (S50: tunggu harga jatuh setelah konfluensi).
