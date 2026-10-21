---
name: live-roi-pelajaran
description: "Live F4 $ROI 6 Sep 2026 −$20,63: token ambruk −97% nyata dalam 6,5 mnt (dump 25% supply), DexScreener tertinggal 19× terlalu tinggi, paper SL 19:47, aturan SUSUL menjual live di dasar $0,57 saat uji tanpa SL; SUSUL kini tidak berlaku untuk paper SL bila tanpaSl, diganti penjaga waktu + rug"
metadata:
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
---

6 Sep 2026 19:44Z live F4 #8 $ROI (Robinhood, pool ROI/SPY Uniswap V2 0x83D88865…, SPY = token ETF
asli $772, pool SPY/WETH $1,4 jt). Beli $20 di harga pool wajar; 4 mnt kemudian ±25% supply dibuang ke
pool → harga pool −97% (5,6e-7 → 1,8e-8 SPY/ROI). Paper #1291 SL 19:47 (rugi −51%). Live tanpa SL
(uji user) tetap dipegang, lalu liveTick "SUSUL paper CLOSED" (paper tutup >3 mnt) menjual 100% di
dasar → $0,57 (bukti on-chain: kedua hop di harga pool yang sedang berlaku, bukan salah rute).
Token lalu naik 6×. DexScreener saat itu menampilkan 0,000264 padahal pool 0,000014 (umpan tertinggal
19× terlalu TINGGI — kebalikan kasus CATDOG).
Perbaikan (terpasang 20:19Z, `eksekutorLive.ts` liveTick langkah 2 + `alasanJagaLiveTanpaSl`):
bila `pengamanServer.tanpaSl` dan paper tutup karena "Stop-loss" → live TIDAK disusul; exit tetap
order TP/trailing GMGN; bot hanya menjual bila umur live ≥ timeStopMenit rencana (kv `uji_posisi_<id>`,
bawaan 240/720 mnt) atau likuiditas < 20% dari saat masuk (kv `live_liq_masuk_<lp>`, dua bacaan).
Paper tutup karena alasan lain (TP selesai/thesis/rug/waktu/manual) tetap disusul.
Fakta: blok Robinhood ≈ 0,1 dtk (3.872 blok = 391 dtk) — jendela "±1500 blok" hanya ±2,5 mnt.
Close manual user (HODL #9, 20:05Z) direkonsiliasi bersih: trade "PENGAMAN_GMGN", PnL +$7,13.

**Why:** user bertanya "close manual apa pengaruh ke bot"; pemeriksaan menemukan ROI −$20,63 karena
SUSUL bertentangan dengan uji tanpa SL. Data (backtest + ROI) tetap menunjukkan SL 35% lebih baik.
**How to apply:** jangan kembalikan SUSUL untuk paper SL selama tanpaSl aktif; kalau user mengakhiri
uji tanpa SL, loss_stop GMGN otomatis kembali (config `tanpaSl` false). Lihat [[live-ponsan-pelajaran]],
[[live-gmgn]], [[penjaga-harga]].

**Tambahan 6 Sep 20:57Z — acuan anti-kejar:** $WARCAT (Binkieee) & $DUST (frankdegods) live dilewati
"+78%/+99% sejak sinyal" padahal acuannya harga DexScreener yang masih SEBELUM beli trader (tertinggal
30–80%); dari harga beli trader (copyfomo `a.harga`) WARCAT hanya +24% (paper F4 +$3,6, F +$4,9),
DUST +42%. Perbaikan: `bukaPosisiUji(..., hargaTrader)` dari alertFomo F4/F5 → kv `harga_sinyal_<pos>`
= {sinyal: max(DexScreener, trader), dex, trader, masuk}; anti-kejar tidak pernah lebih ketat dari
sebelumnya. Trader di pool tipis mendorong harga sendiri (DUST $5k ke liq $34k ≈ 2×): paper tetap
membeli di harga pool, live punya pagar 40% → hasil paper F lebih bagus dari yang bisa dicapai live.
Pemicu ROI = Rowdy (scalper token umur 1–10 mnt, jual 51 dtk setelah kita masuk; 28 posisi F*: 14 menang,
+$112, 0 rug, 17 SL). Trader rugi bersih: FullPinkYak −$32, NachSOL −$20, soby0x −$13, 397397 −$12.
