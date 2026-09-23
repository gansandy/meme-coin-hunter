# ASTRA_REQUEST — 24 Sep 2026 04:10 WIB — ikut wallet bagus kalah oleh latensi; satu-satunya kandidat positif = F Solana tanpa SL

Catatan peran: pemilik 24 Sep dini hari menunjuk Claude (Opus) sebagai PM dengan target "bot mencetak profit otomatis";
Astra tetap diminta kritik/second opinion (pemilik: "tanya astra sekarang"). Mode server tetap MODE HANYA DATA, live mati.

## Context
- Arah pemilik: tracking wallet (wallet yang beli sebelum wallet besar, trader bagus GMGN), scalping per detik, gratis.
- Kawanan dompet (commit d68772e) mendengar wallet via Helius `logsSubscribe` → sinyal ≥2 wallet ≤10 mnt, paper kejar/pb15/pb25.
- 24 Sep: 54 wallet kawanan dari papan GMGN 7D/30D (ROI ≥15 %, WR ≥40 %, PnL ≥$5k), klaster dibuang.

## Goal
Menjawab dengan angka: apakah ikut wallet bagus (satu wallet / kawanan) untung SETELAH jeda kita + fee; kalau tidak, apa kandidat berikutnya.

## Current approach (metode — mohon diperiksa)
- Data: GMGN web (tab login, same-origin, hanya baca) `vas/api/v1/wallet_activity` 7 hari (32.533 tx, 4.712 token) +
  `api/v1/token_candles resolution=1s` (15 dtk setelah 15 mnt, sampai 2 jam).
- Beli kita di t+d = HIGH lilin detik itu (atau close terakhir); jual = LOW lilin detik itu. Fee: `net = kotor×0,97 − 0,01`.
- Validasi: jeda 0 memakai harga & jual wallet sendiri → ROI GMGN wallet (0,833 vs 0,831; 2,046 vs 2,045).
- "Mirror" = jual proporsional setiap jual wallet (+d). Exit tetap F1 SL20/TP40 30m; F2 SL15/TP1 30 %×50 %+trail 20; F3 SL30/TP100 2j; F4 SL10/TP20 10m.
- Episode = beli pertama wallet per token yang event pertamanya beli (jendela 7 hari); ≤25 terbaru/wallet, 3 hari terakhir, umur ≥2 jam.

## Results/data (rinci: docs/riset/ikut-wallet-latensi-24sep.md)
1. Ikut satu wallet, 978 episode (avg / median / tanpa-2-terbaik / menang):
   jeda 0: +41/+1/+26/51 % · jeda 2 dtk: −1/−17/−13/17 % · 5 dtk: +1/−14/−12/18 % · 15 dtk: −6/−10/−11/16 %.
   Exit tetap jeda ≥2: −7…−9 %. Pecahan MC/ukuran beli/fee prioritas/launchpad: semua negatif setelah tanpa-2-terbaik.
   13 wallet "sniper" (median tahan <20 dtk, MC ±$4k, menang 90–100 %) mustahil diikuti.
2. Kawanan 228 sinyal (klaster 7tkP=CFkd 100 % & GUjY≈2kW5 86 % disatukan, 4 wallet banjir dibuang):
   exit tetap −1…−9 %; ikut-jual-anggota-pertama +10 % avg tetapi tanpa-2 ≈0, median −5, menang 25 %.
   ≥4 wallet kita di token yang sama → menang 3–11 % (kerumunan = likuiditas keluar). Puncak 30 mnt median 1,26×, ≥2× 28 %.
3. Kartu Early kita (60): −7…−23 %/transaksi di semua exit.
4. Sinyal F (KOL beli lagi di ≤50 % MC beli tertingginya), copyfomo 20 hari, lilin 1m/15m/1h, masuk close lilin t+2 mnt, fee 4 %,
   dihitung PER TOKEN (sinyal F pertama):
   Solana n22: jual semua 2×, TANPA SL, maks 7 hari → avg +25 %, median +92 %, tanpa-2 +18 %, menang 59 %; paruh waktu +29/+26 (per sinyal).
   Batas 72 j → +8 %; 24 j → −5 %. Semua varian ber-SL (25–50 %) negatif. Robinhood n37 ≈0; BSC n9 negatif.
   Pembanding "semua beli pertama KOL" Solana exit sama: −8 %.
5. Bug operasional ditemukan & diperbaiki: `mentions` menangkap tx orang lain (jijo/radi ±300 notif/dtk) → antrean penuh,
   deteksi hilang; kini penahan banjir + harga dari struk + 4 pekerja + coba ulang; jeda blok→deteksi ±1,6 dtk.

## Question
1. Metode: ada bias yang membuat angka copy terlalu buruk atau terlalu baik? (HIGH/LOW detik, episode "beli pertama",
   pemilihan wallet dari papan 7D = survivorship, jendela 2 jam untuk mirror.)
2. F Solana n=22 (13 menang/9 kalah, TP 2× vs kalah rata −72 %): impas butuh menang ≈44 %. Cukupkah untuk paper
   prospektif $5/posisi (jual semua 2×, tanpa SL, 7 hari)? Aturan berhenti yang kamu kunci? Bagaimana menghindari tumpang tindih
   token yang sama dari beberapa KOL (4MMQY9 muncul 5×)?
3. Wallet sebagai INFORMASI (bukan copy): hipotesis mana yang layak diuji dengan data 1-detik ini — mis. tunggu w detik lalu
   masuk hanya bila harga ≥/≤ x % dari harga wallet (grid sedang berjalan, pecah-waktu), atau "wallet bagus MENJUAL" sebagai filter keluar?
4. Scalping per detik (permintaan pemilik): dengan jeda ±1,6 dtk deteksi + ±1–3 dtk eksekusi GMGN, adakah bentuk yang
   realistis, atau kita katakan jujur ke pemilik bahwa itu permainan sniper dan kita tidak bisa menang?
