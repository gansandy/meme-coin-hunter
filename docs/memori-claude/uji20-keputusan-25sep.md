---
name: uji20-keputusan-25sep
description: "25 Sep malam: siklus Jewawut (support→resistance→beli lagi) RUGI di kartu conviction Solana (token terlalu muda, 81 % tanpa grafik 4H); uji $20 diarahkan ke tangga Jewawut Robinhood; /uji20 🅰/🅱 saklar pemilik; chat GanAlpha ringkas"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-25T15:17:18.129Z
---

Fakta 25 Sep 2026 malam (docs/riset/skrip/support-zona-bt, support-zona-1h-bt, siklus-swing-conviction — semua diverifikasi pemeriksa
independen, tanpa look-ahead):
- Kartu conviction Solana umurnya jam-jaman: 157/194 belum punya zona support 4H (median 1 lilin 4H). Support 1H tidak menolong (108
  kartu ≤ 4 lilin 1H). Runner terbesar (KNOTS 136×, PAID) selalu kartu tanpa zona → metode S/R tidak pernah membelinya.
- Siklus penuh sim-sr-swing (beli support, jual 40 % bag dagang di resistance ≥1,25× rata, beli lagi, inti 30 % TP 10×) pada kartu
  conviction: S1 −6 % (median −21 %), S2 tangga 10/20/70 −9 % (median −32 %); beli-lagi hanya +0,8 %. Kembaran mekanis (puncak 7h
  ×0,7/0,5/0,35) +25 % tapi bergantung 2 token. Metode Jewawut butuh token bergrafik terbentuk (PONS), bukan token baru.
- Bot GanAlpha = @cuanlpbot (bot kita). Chat utama RINGKAS (kv chat_ringkas, /kartu): hanya notifyPenting (uang nyata, laporan
  profit) + balasan perintah. Kartu uji $20: dagang/kartuTj.ts (RENCANA/BELI/JUAL/UPDATE RENCANA JUAL).
- /uji20 → tombol 🅰 Robinhood (tangga Jewawut, didukung data: level tertulis 3/4 bertahan) atau 🅱 Solana (conviction, tidak
  disarankan). Saklar ditekan PEMILIK; jobIzin live-tj & live didaftarkan inert (hd39). Dana: 0,19 SOL di Solana; Robinhood butuh ETH.
- Exit TJ "resistance": jual 25 % sisa di resistance DI ATAS close 4H & rata-rata (bukan zona support/flip), hanya bila untung bersih >
  biaya; bag inti ≥ 44 %; level belum terisi tetap aktif; zona terjual dicatat di live_trades (idempoten). Backtest aturan persis ini
  tanpa beli-lagi: −3,7 % (CI negatif) vs E3 +1,6 % — pemilik menolak E3 (moonbag wajib).

**How to apply:** jangan usulkan conviction Solana untuk S/R; cari token bergrafik terbentuk + pemilih manusia (Jewawut, dompet swing
pemenang RH). Terkait [[jewawut-sr-swing]], [[support-bukan-persen]], [[live-tj-jewawut]], [[backup-db-server]].
