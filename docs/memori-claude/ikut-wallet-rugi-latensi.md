---
name: ikut-wallet-rugi-latensi
description: 24 Sep backtest lilin 1 dtk — ikut wallet top GMGN (tunggal/kawanan) rugi dengan jeda ≥2 dtk; alat GMGN web 1s candle & wallet_activity
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-23T20:30:25.489Z
---

24 Sep 2026 backtest 978 episode 54 wallet + 228 sinyal kawanan + 81 kartu, lilin 1 detik GMGN, fee ≈4 %:
ikut satu wallet jeda 2 dtk median −17 %/transaksi (menang 17 %), jeda 0 hanya median +1 %; kawanan exit tetap negatif,
ikut-jual +10 % rata-rata tapi ≈0 tanpa 2 terbaik; kartu Early −7…−23 %. Rincian: docs/riset/ikut-wallet-latensi-24sep.md.

Alat (tab gmgn.ai login, fetch same-origin, hanya baca): `/vas/api/v1/wallet_activity/sol?type=buy&type=sell&wallet=…&limit=50&cursor=…`
dan `/api/v1/token_candles/sol/<ca>?resolution=1s|5s|15s|1m&from=<ms>&to=<ms>&limit=1000` (maks 1000, historis).
Kirim data browser→localhost ditolak classifier; analisis dijalankan di dalam halaman.

Lanjutan 24 Sep ±04:00: F (KOL beli ke-4+ di ≤50 % MC tertinggi, 2×/tanpa SL/7 hari) GAGAL di luar sampel —
wallet on-chain KOL copyfomo 60 hari: F ≥$200k sebelum 3 Sep −21 % (n16), F mikro GMGN −35 %; F hanya ±30 poin di atas beli pertama KOL
(−35…−43 %). Paper conv_f/conv_a tetap beku (docs/riset/F-paper-beku.md). Data wallet_activity GMGN tercemar multi-hop:
WSOL cuma 49 % kuotasi, 350/1.200 hash ganda → buang aset rute / dedup hash+signer sebelum memakai statistik wallet GMGN.

**Why:** pemilik benar soal slippage copy trade; edge wallet top = masuk paling awal + ekor gemuk.
**How to apply:** jangan usulkan copy/kawanan instan sebagai strategi live; wallet hanya info/penyaring. Uji aturan
bersyarat (tunggu konfirmasi/koreksi) dengan pecah-waktu & tanpa-terbaik sebelum paper. Terkait [[pm-claude-24sep]].
