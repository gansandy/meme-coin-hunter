---
name: wallet-ss-pencarian
description: "Pencarian wallet \"SS\" 11 Sep 2026 (fomo kecil, masuk mcap <$30k, tembus +100% dengan SL 50%) — data yang ada TIDAK memuatnya; hasil terbaik 50%; jalan keluar = sapu runner ke belakang (GMGN top trader + Helius first buyers)"
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-11T01:40:04.228Z
---

Permintaan user: address fomo yang bukan follower ratusan ribu/bukan leaderboard atas, sering masuk di mcap <$30k, bisa
+100% dengan akurasi tinggi (SL 50%), untuk di-aped early lalu jual sebagian di +100% + moonbag; ditandai tier "SS".

Hasil 11 Sep (45 hari data, skrip scratchpad cari-ss30.cjs; simulasi masuk 15% lebih mahal, SL −50%, TP = tembus 2× dulu):
- 7.922 entri wallet fomo, hanya 954 di mcap $300–30k, 703 punya jalur harga, 37 wallet dengan ≥4 entri. Median TP 20%, SL 44%.
- Tidak ada wallet fomo kecil yang memenuhi TP ≥60% & SL ≤25%. Terbaik: cryptochi3f_ RH 0xd91887ad… (12 entri, TP 50%/SL 50%,
  mcap med 21k, ke-2× 23 mnt), FullPinkYak RH 0x68a83768… (8, 50%/38%). KOL besar di <30k juga buruk (frank 36%, Binkieee 21%).
- Sumber fomo (copyfomo, fomo.family feed, rhtrenches, whobought) berisi KOL; pembeli kecil <$25–30k yang konsisten TIDAK ada
  di sana. Top trader GMGN (wallet_play) baru punya avg_cost sejak 10 Sep (25 rb dari 472 rb baris) dan hanya untuk token yang
  pernah kami pantau (sesudah lari). Pembeli on-chain mikro direkam sesudah token masuk pantauan → pembeli awal terlewat.
- Kandidat non-fomo yang muncul lewat top trader GMGN: CFJr1M2z… (Solana, fomo tag, 24 runner, realisasi $51k, gaya beli dip
  token lama & launchpad, 3 hari ke 2×), CJT2f73s… (Solana Axiom, sniper launch), 0x41e508… (RH sniper launch). Dua wallet
  "8000×" = bot tabur $1 di 90 peluncuran pump.fun (buang). smartmoney.sh = kanvas Nansen, tanpa API publik.
- Simulasi 3 wallet itu: SL 30/50/tanpa ≈ sama (2,6–5,3 per $); SL 50% kompromi. Lantai TP1 live kini +5%; batas mcap masuk
  disarankan $1 jt (belum dipasang, menunggu user).

**DIHENTIKAN user 11 Sep 2026** ("ini tidak cocok untuk strategiku... kembali ke rencana semula saja dari KOL dan scan
address di web yang kukasi"). Hasil akhir penyapuan (1.414 token: 797 runner + 602 kontrol, 100.823 baris trader dengan ROI
GMGN — field `avg_sold`, `profit_change`, `unrealized_pnl`, `total_cost` dari /v1/market/token_top_traders):
- **Patokan populasi: hanya 5 % entry di mcap <$30 rb yang tembus 2×.** Wallet dengan "banyak runner" ternyata bot penebar
  (0xdfbbd4d4: 11 runner tapi 2.655 beli/30 hari = 88 per hari, 5 dari 126 token untung).
- Kandidat terbaik (0x29db5a11 & 0xf8183234, Robinhood, kemungkinan besar SATU orang dua dompet): 13 dan 9 token/7 hari,
  win rate 38 %, untung dari 2 kemenangan besar (p(doom) 4,2×, UNIPCS) menutup 8 kerugian; masuk $18–90 rb, bukan <$30 rb.
  Gaya exit mereka TP bertahap + moonbag, tapi rencana user (jual 60 % di 2×) justru memotong kemenangan besar itu.
- Alat tersisa (boleh dipakai lagi kapan saja, TIDAK jalan otomatis): `src2/alat/sapu-runner.cjs`, `analisa-ss.cjs`,
  `analisa-ss2.cjs`, `cek-ss-total.cjs`; tabel `sapu_trader` (100 rb baris) & `sapu_token` tetap di DB sebagai arsip.
- Biaya nyata: ~2.000 panggilan GMGN, nol 429. Pemakaian harian bot sendiri sudah ~25 rb panggilan.

**How to apply:** jangan mulai pencarian wallet dari daftar token pemenang — penyebutnya bias ke bot penebar. Kalau kelak
diulang: mulai dari riwayat penuh wallet (on-chain), bukan dari token. Untuk sekarang fokus kembali ke KOL + sumber web.

**Catatan lama:** jangan janjikan daftar SS dari data yang ada. Cara benar = sapu ke belakang: token 30 hari dengan ATH ≥20×
→ GMGN token_top_traders (avg_cost×supply = mcap masuk) + Helius first buyers (Solana) → wallet yang berulang di ≥3 runner,
masuk <$30k, bukan dev/sniper blok pertama, ada realisasi → SS; butuh izin API/RPC user. Lihat [[agen-saran-alpha]], [[fomoscan-wallet-resmi]].
