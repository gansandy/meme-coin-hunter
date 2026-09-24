# SINTESIS: cara trader memecoin yang profit (24 Sep 2026, direktur)

Sumber (semua di folder ini):
- x-solana-trenchers.md: 15 trader Solana, dari tulisan mereka sendiri di X.
- x-katalis-narasi.md: pr6spr, Unipcs, Stitch, Insider's House, Murad.
- studi-token-katalis.md: K2/CUMROCKET/SI/Grok/NVIDIA/CZ, data GMGN.
- dompet-pemenang.md: 100 top trader dari 5 runner nyata ≥ 900 %, plus 18 dompet leaderboard 7 hari.
- Sebelumnya: pr6spr-24sep.md (dompet publik: 38 % menang, X7 = 88 % profit harian), metode Jewawut (tangga 10/20/70), backtest conviction (konviksi-bt/HASIL.md).

## Apa yang sama pada semua trader yang profit
1. **Profit = segelintir runner.**
   - Token yang naik > 5× hanya 0–2 % dari token yang disentuh dompet leaderboard.
   - pr6spr: 1 token = 88 % profit hari itu.
   - Winrate 25–70 %. Menang sering tidak perlu; yang perlu adalah memegang pemenang.
2. **Memotong yang salah itu murah.** pr6spr memotong dalam 0–5 menit; orangie di −5 %; game_for_one keluar begitu tesisnya berubah.
3. **Jual bertahap dan simpan moonbag.**
   - 89 % top trader menjual lebih dari 3 kali; 37 % masih memegang sisa.
   - Manusia rata-rata keluar di 5,9×.
   - Tidak ada yang menjual seluruh posisi di 1,5×.
4. **Masuk setelah atensi terbukti, bukan detik pertama.**
   - Median masuk 34 menit setelah token lahir; hanya 27 % masuk ≤ 5 menit.
   - blknoiz06 baru masuk setelah token "jalan".
   - Katalis nyata (SI) turun dulu di menit 5–30, lalu mencapai puncak di jam ke-4, ±7× dari harga menit ke-5.
5. **Pemilihan aset dari narasi/katalis hari ini.**
   - Contoh: tweet tokoh, pair saham/merek, meta platform ".fun"/collectible.
   - Satu token asli dipilih di antara tiruannya: CA resmi yang diposting sosok asal, holder tumbuh cepat, launchpad dengan likuiditas nyata, ticker pendek.
   - Token yang lahir pertama TIDAK otomatis menang.
6. **Ukuran mengikuti keyakinan, tambah saat terkonfirmasi.** Mereka tidak menambah saat harga turun tanpa alasan; pengecualiannya tangga terencana Jewawut.

## Di mana bot kita salah selama ini
| Mereka | Bot kita |
|---|---|
| Memegang runner; keluar bertahap (2× / 4× / moonbag) | Varian lama: TP 1,5× penuh, atau stop −30/−50 yang memotong pemenang sebelum jalan |
| Memilih 1 token dari narasi hari ini | Mengikuti semua alert/wallet yang lewat (copy): rugi setelah fee |
| Entry 15–60 mnt setelah atensi terbukti | Masuk mengejar harga setelah KOL beli, pada harga pucuk (XDesk, VLAD) |
| Ukuran besar hanya pada setup terbaik | Ukuran sama rata $5–8 untuk semua; biaya tetap memakan posisi kecil |

## KEPUTUSAN DIREKTUR (24 Sep 17:xx)
1. **Exit baku semua paper baru:**
   - jual 50 % di 2×;
   - jual 25 % di 4×;
   - sisa moonbag, trailing 40 % dari puncak;
   - tanpa stop sempit; stop keras hanya −60 % atau thesis patah.
   - Sama dengan np_riset. Backtest conviction mendukungnya: stop −50 % memperburuk semua varian.
2. **Sumber entry diprioritaskan:**
   - (a) kartu conviction Solana, sedang diuji conv_kartu / 2x / 3x (48 jam);
   - (b) klaster KATALIS: pemimpin yang lolos launchpad nyata + holder tumbuh, masuk 15–60 mnt, bukan detik pertama;
   - (c) riset fundamental np_riset (X-first).
   - Copy wallet/alert mentah tidak dipakai lagi (terbukti rugi, lihat memori ikut-wallet-rugi-latensi).
3. **Ukuran:** paper tetap $5. Bila live dibuka pemilik: ukuran berjenjang (skor tinggi 2×), bukan rata.
4. **Pengukuran jujur:** tiap arm memakai rekening $50 / 10 slot / batas rugi $25 dengan fee nyata. Ukuran keberhasilan = PnL bersih tanpa 2 posisi terbaik ≥ 0 dan dengan terbaik > 0; runner memang harus menjadi sumber profit, tapi rugi di luar runner harus kecil.

## Yang belum diketahui (akan diukur, bukan ditebak)
- Apakah pemimpin klaster saat terdeteksi = pemenang akhir (label hasil 6 jam dari detektor katalis).
- Apakah riset menambah nilai dibanding kartu mentah (np_riset vs np_bayang vs conv_kartu).
- Paper Solana memakai quote Jupiter; eksekusi live bisa lebih buruk (slippage di token baru).
