---
name: cara-nilai-wallet-boss
description: 2 Okt — cara boss menilai wallet di GMGN (PnL Calendar per bulan, Total PnL, winrate, per token); API wallet_stats & judul halaman TIDAK boleh dipakai
metadata:
  type: feedback
---
Boss (2 Okt 2026) marah: "ga ada bagus2nya … ngurus beginian saja ga bisa". Wallet 0x6d8ac7… yang saya sebut "+$1,29 jt" ternyata:
- di Robinhood Total PnL −$179 rb, winrate 33 %;
- PnL Calendar September −$110,8 rb (3 hari hijau / 11 merah), Agustus −$53,1 rb;
- per token: hampir semua Sell All rugi −25 sampai −97 %.

**Why:** dua sumber angka yang saya pakai menyesatkan:
- API wallet_stats (period=30d) menggelembung: jual token lama atau transfer masuk dihitung tanpa modal.
- Judul halaman "30D Realized Profit" sebenarnya angka tab 7D.
- Satu wallet EVM aktif di beberapa chain; saya hanya melihat satu chain.

**How to apply:** sebelum memberi wallet ke boss, buka halaman address GMGN di SETIAP chain aktifnya, lalu baca:
- (1) Total PnL All + winrate;
- (2) PnL Calendar bulan ini dan bulan lalu (jumlah hari hijau vs merah, total bulan);
- (3) daftar token: Realized Profit per token, jangan cuma 1–2 pemenang besar.
Bulan negatif atau Total PnL negatif = buang. Angka API hanya untuk menyaring kasar, tidak boleh jadi bukti. Terkait [[paus-swing-daed]].

**3 Okt (pembanding 96 wallet trader conviction, docs/riset/pembanding-trader-gmgn-cielo-20261003.md):**
- Wallet Fomo di Robinhood/BSC menerima token lewat transfer relayer (62/66: beli ≈0, transfer masuk ribuan) → GMGN tak bisa menilai, Cielo tak dukung RH. Hanya Solana yang bisa dinilai.
- Solana: GMGN & Cielo sepakat tanda di 19/24. Kelas A/B kita (hit runner) ≠ untung: 0xAvast, picadura, soby0x, Binkieee dkk rugi 30 hari.
- Untung di kedua sumber: frankdegods, RugDalio, sadcrissy, ether_monk, Salem1299534, CardinalSaint2. Leaderboard Fomo menggelembung (soby0x +$1,82 jt vs Cielo −$54 rb).
- Cielo dibaca dari teks <main> halaman profil lewat next.router.push (tab latar, tunggu ±8 dtk); GMGN lewat penyadap respons profit_stat/30d & /all.

**3 Okt 02:00 — ATURAN BOSS (wajib):** "ya sesuai chainnya lah" — nilai PER CHAIN (usul "RH/BSC dinilai dari Solana" ditolak keras);
"token transfer masuk ga usah dihitung, dianggap tidak ada". Cara: GMGN OpenAPI bertanda tangan /v1/user/wallet_holdings (permintaanTandaTangan,
tx30d, hide_airdrop) → per token f = beli ÷ (beli + transfer masuk), jual & saldo dikali f, token tanpa beli dibuang. TAK_TERNILAI bila jual < 10 atau modal < $2 rb.
Hasil: Solana trader UNTUNG frankdegods, sadcrissy, brrrgrrrz, notanicecat69, RugDalio, CardinalSaint2, 0xnobi; RH/BSC hampir semua trader Fomo tak ternilai.
**Rate limit:** skrip 1,2 dtk/panggilan + bot → IP server di-ban GMGN 01.59–02.10 (bot pakai cadangan). Jeda ≥4 dtk, berhenti 15 mnt saat 429, jangan lanjut wallet berikut saat 429.

**3 Okt 03:20 — KOREKSI aturan transfer (boss: "datamu salah lagi", RugDalio untung ratusan ribu–jutaan; "bisa jadi scammer juga"):**
Transfer dari RELAYER FOMO = pembelian lewat aplikasi Fomo → DIHITUNG beli (biaya = nilai saat diterima). Transfer lain (debu, airdrop, scam, dari wallet tak dikenal) = tidak dihitung.
Bukti: Robinhood 0x7b7b0ab1408d929b375d9bcc6fc3fa8e150f5605 mengirim Quanterty $806 rb, RugDalio $673 rb (MICRO), frankdegods $415 rb; 0xb92fe925dc43a0ecde6c8b1a2709c170ec4fff4f juga ke banyak trader (RH/BSC).
Solana: beli Fomo = swap biasa; transfer masuk Solana (HuBMeYW3…, 8Ltnn…) = debu bernilai ±$0.
hide_airdrop=true MENYEMBUNYIKAN token hasil relayer di EVM → wajib hide_airdrop=false untuk EVM.
RugDalio Solana yang benar: terealisasi +$73,7 rb + ALLINU belum dijual +$135 rb (modal $90 rb); "rugi" sebelumnya = toleransi unit 2 % terlalu ketat.

**3 Okt 05:40 — TERBUKTI COCOK dengan aplikasi Fomo (screenshot boss):** RugDalio nilai posisi Fomo $2.229.534 vs jumlah posisi terbuka LIKUID (liq ≥ $1k, bukan honeypot) di wallet RH 0xaf3a73… + Solana Ak6gss… = $2.217.114 (PONS $1,49 jt, BUN $374 rb). Alamat Solana dari Fomo/fomoscope (CCJse…) = alamat akun tanpa transaksi.
Aturan benar: semua posisi (bukan hanya aktif 30 hari) + token masuk lewat transfer DIHITUNG (nilai saat diterima, seperti GMGN) + buang token tanpa likuiditas/honeypot (RH RugDalio punya $4,27 jt "nilai" sampah). Persen untung per posisi bisa beda dengan Fomo (BUN app +446 %) — modal versi Fomo belum direkonsiliasi.
fomoscope.xyz BERHENTI diperbarui sejak 14 Sep 2026 — kol_fomo pnl & kol_fomo_events basi sejak itu.
**Batas GMGN jalur bertanda tangan (wallet_holdings):** jeda 1,2 dtk → ban 10 mnt; 10 dtk → ban ±2 mnt setelah ±25 panggilan (bersama beban bot). Job nilai-dompet-chain memakai 30 dtk. Ban juga memblokir data bot & (kelak) jalur dagang — jangan jalankan skrip GMGN paralel dengan job ini.
