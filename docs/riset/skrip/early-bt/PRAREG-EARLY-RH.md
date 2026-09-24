# Call ⚡ EARLY — puncak setelah entry (25 Sep 2026 05:30 WIB) + praregistrasi

Data: 131 call early 24 jam (buku_call sumber 'early'), candle GMGN 1m (jam pertama) + 5m; entry = close candle 1m saat call;
dalam satu candle low dianggap lebih dulu (konservatif). Biaya 3 %/posisi. Skrip: tarik-puncak-early.ts.txt (salin ke src2/
lalu `MCH_RISET=1 nice npx tsx`), analisis-early.cjs.

| Himpunan | n | puncak median | ≥2× | menit ke puncak | harga akhir | terbaik |
|---|---|---|---|---|---|---|
| semua | 131 | 1,37× | 32 % | 3 | 0,34× | TP200+SL50 −7,9 % |
| Solana | 81 | 1,30× | 30 % | 2 | 0,34× | semua negatif |
| Robinhood | 50 | 1,50× | 36 % | 6 | 0,32× | TP200+SL50 −1,2 % (paruh −9,0 / +6,5) |
| MC call ≥ $50K | 40 | 1,56× | 40 % | 8 | 0,22× | TP200+SL50 +5,7 % (paruh −3,0 / +14,5) |
| jam WIB 04–18 | 81 | 1,65× | 36 % | 4 | 0,31× | TP200+SL50 −0,9 % |
Tidak ada aturan exit yang positif di kedua paruh. Lonjakan 04:15–04:45 WIB 25 Sep = gelombang Robinhood
(FELS puncak 6,7×, SW 2,6×, BANK 2,3×, LossDog 2,3×) — momen pasar, bukan perubahan kode (early.ts terakhir berubah 24 Sep 02:41).

## Praregistrasi (dibekukan 25 Sep 05:30 WIB)
Hipotesis: call early ROBINHOOD dengan MC call ≥ $50K, jual semua 3× + stop −50 %, rata-rata > 0 setelah biaya.
Uji: jalankan ulang kedua skrip pada call SESUDAH 25 Sep 05:30 WIB, dinilai 28 Sep (atau ≥ 30 call). Lulus = rata-rata > 0,
kedua paruh > 0. Tanpa pencatat baru di server (buku_call sudah merekam semua call; tarik candle ±260 panggilan GMGN per uji).
