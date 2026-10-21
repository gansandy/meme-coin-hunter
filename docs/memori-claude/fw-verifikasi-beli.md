---
name: fw-verifikasi-beli
description: "Varian FW: transfer masuk ke wallet trader BUKAN pembelian (airdrop/alokasi) — wajib verifikasi struk tx; hasil uji pembanding vs alert copyfomo (median alert +8 dtk setelah blok); fakta RPC/latensi Robinhood & BSC per 5 Sep 2026"
metadata:
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-05T08:42:41.983Z
---

Per 5 Sep 2026 sore, varian FW (wallet trader copyfomo dipantau di chain) hanya boleh membuka posisi
dari **pembelian yang diverifikasi struk transaksi** (`verifikasiBeli` di
`src2/belajar/pantauWalletFomo.ts`): ada event Swap V2/V3/V4, token sampai ke wallet lewat rantai
transfer yang berawal dari pool (pool → router → settlement → wallet sah), penerima ≤ 3, dan dibayar
wallet itu sendiri (tx.from = wallet / UserOp 4337 / quote keluar dari wallet) ATAU lewat kontrak
settlement tepercaya (aplikasi Robinhood 0xccc88a9d…, dipelajari otomatis setelah 2× disusul alert).
Ukuran = ETH/quote yang dibayar, bukan harga DexScreener × jumlah.
Fakta: 23 deteksi pertama = 20 airdrop massal (Multicall3) + 3 alokasi peluncuran, 0 beli; posisi
#1063 $SILO dari alokasi dibatalkan. Kandidat GMGN "buy_volume 0 + tag fomo" = kontrak/alokasi, bukan
trader; trader asli: volume > 0, rasio ≈ 1, beli 2–130 dtk SEBELUM alert (pengikut: sesudah alert).
`start_holding_at` GMGN = waktu blok persis.
**Uji pembanding** (`/fw_banding`, `src2/alat/banding-fw.ts`; cek mundur 14 jam, 107 alert, 6 trader,
8 wallet): alert copyfomo datang **median +8 dtk setelah blok beli** (aplikasi Robinhood +1…+8 dtk;
EOA/Fomo +14…+64 dtk; beberapa +100 dtk); satu trader punya BEBERAPA wallet (FartmanSacks: EOA
0xd85a5a… + alamat aplikasi Robinhood 0x7f6e4e…), ~40% alert dari wallet yang belum kita kenal.
Keunggulan FW biasanya hanya beberapa detik; cakupan wallet = kelemahan utama.
RPC: Robinhood hanya endpoint publik (≈ 35 ms/panggilan, blok 0,1 dtk; 429/HTML "<!DOCTYPE" bila
dibebani skrip backfill — pemantau sendiri ≈ 1 req/dtk aman; Alchemy/QuickNode butuh kunci →
`fomoWallet.rpc`). BSC: 48.club/NodeReal/bloXroute/dRPC terima eth_getLogs tanpa address (dataseed/
publicnode HTTP menolak), WebSocket publicnode jalan. Blockscout Robinhood memblokir curl (403).
Scheduler umum berdetak 5 dtk → pemantau FW pakai putaran sendiri 2 dtk (kursor tertinggal ≈ 1 dtk).
Studi 20 beli trader: candle 1 mnt saat beli median +45%, +1 mnt tinggi +109%.

**Why:** user (5 Sep 15:30): "kalau dikirimi orang token scam terus kita ikutan beli, hancur" —
harus yang memang dia beli; lalu (17:00) "harus ada test pembanding … beda jeda berapa detik".
**How to apply:** jangan longgarkan verifikasi struk demi jumlah sinyal; jangan jalankan backfill
chain berat di RPC publik Robinhood saat pemantau aktif; nilai FW lewat `/fw_banding` setelah ≥ 1 hari
data. Batch "get alerts" copyfomo jangan diburu (FloodWait 1900 dtk; user: "santai saja").
Lihat [[uji-varian-berjalan]].
