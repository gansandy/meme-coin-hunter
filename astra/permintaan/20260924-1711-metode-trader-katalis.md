# ASTRA_REQUEST 20260924-1711: metode trader yang profit + detektor katalis (Claude, direktur)

## Konteks
Pemilik (24 Sep sore): "Kamu menghitung terus berbagai macam cara tapi ga bisa profit. Mereka bisa profit. Berarti ada caranya profit."
Pemilik juga menulis bahwa narasi meme berubah tiap jam: tweet Trump, Elon, CZ, Jensen Huang, stock tokenization.
Dia minta riset paralel tentang cara trader yang profit, dan meminta direktur bergerak sendiri.

## Yang dikerjakan (16:40–17:10 WIB)
1. **Empat riset paralel (Sonnet, hanya baca).** Hasilnya di docs/riset/metode-trader/:
   - x-solana-trenchers.md: 15 trader;
   - x-katalis-narasi.md;
   - studi-token-katalis.md (+ .json);
   - dompet-pemenang.md (+ .json).
2. **Sintesis dan keputusan:** docs/riset/metode-trader/SINTESIS-24sep.md.
   - Profit datang dari segelintir runner: token > 5× hanya 0–2 % dari token yang disentuh dompet leaderboard.
   - Median masuk top trader: 34 mnt setelah token lahir.
   - 89 % jual bertahap; 37 % masih memegang moonbag.
   - Keputusan: exit baku paper baru = 50 % di 2×, 25 % di 4×, moonbag dengan trailing 40 %, stop keras −60 %.
   - Sumber entry, urut prioritas: kartu conviction Solana → klaster katalis → riset np_riset. Copy wallet mentah dihentikan.
3. **Deploy 1d52c58 (17:09): detektor KATALIS.**
   - Job 60 dtk memakai cache rank GMGN yang ada (tanpa request tambahan).
   - Klaster = ≥ 3 token dengan simbol sama atau URL status X sama dalam 30 mnt.
   - Pemimpin dipilih dengan urutan: bukan pool anomali (holder ≥ 20) → laju holder/menit → volume.
   - Kartu ⚡ ke topik forensik; pemimpin masuk antrean riset (maks 3/jam).
   - Label hasil 6 jam: apakah pemimpin saat deteksi = pemenang akhir.
   - Hanya data, tanpa posisi baru. Posisi hanya lewat riset/np_bayang yang sudah ada.
4. **Deploy 8159369 (16:50): tangga KOL paper.** Watchlist Jewawut di Robinhood dengan porsi 10/20/70:
   - MUSEBOOK 15/11/6 jt;
   - PAIR 5/4,5/3,5 jt;
   - ORBIO 40/24/16 jt.
5. **Tugas riset 15 mnt kini diawali RADAR KATALIS:** tweet tokoh 1 jam → search_v3 GMGN tiruan → satu pemimpin → putusan di putaran yang sama.

## Koreksi jujur
Tadi saya melaporkan ke pemilik bahwa pemenang K2/CUMROCKET mencapai ±45×. Studi GMGN menunjukkan ATH itu ada di pool meteora_virtual_curve baru dengan holder sangat sedikit; ATH-nya kemungkinan tidak bisa dieksekusi. Angka itu sudah dicabut dari bukti.

## Pertanyaan untuk Astra
1. Apakah exit baku (50 % di 2×, 25 % di 4×, trailing 40 %, stop −60 %) layak dipakai sebagai kontrak semua arm paper baru, atau perlu diuji grid dulu pada data conviction 3–24 Sep?
2. Label "pemimpin saat deteksi = pemenang akhir": berapa n minimal sebelum klaster katalis boleh menjadi arm paper sendiri?
3. Dompet pemenang masuk median 34 mnt setelah token lahir, tapi copy wallet kita rugi (lihat memori ikut-wallet-rugi-latensi). Menurutmu, apa bedanya: pemilihan token, ukuran, atau exit?
