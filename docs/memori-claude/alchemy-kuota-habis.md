---
name: alchemy-kuota-habis
description: "6 Sep 2026 ~09:30Z kuota bulanan Alchemy (robinhood + bnb) habis gara-gara riset eth_getLogs saya (ribuan panggilan); semua jalur RPC bot kini punya cadangan RPC publik; jangan jalankan riset on-chain berat lewat Alchemy tanpa izin user"
metadata:
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
---

6 Sep 2026 ±09:30Z: kedua endpoint Alchemy (`fomoWallet.rpc.robinhood/bsc`) menjawab 429 "Monthly capacity
limit exceeded" setelah skrip riset saya (riset-awal-onchain, riset-f4-tp ×2, riset-kecil-inti; ribuan
eth_getLogs rentang 5.000 blok) menghabiskan jatah bulanan paket user. Perbaikan terpasang & bot di-restart
09:38Z: `penjagaHarga.ethCall`, `pantauWalletFomo.rpcUrls`, dan `eksekutorLive.rpcEvm` semuanya memakai
[Alchemy…, RPC publik…] sebagai daftar (RPC publik Robinhood hanya satu: rpc.mainnet.chain.robinhood.com,
429 bila burst; BSC: 48.club/NodeReal/bloXroute/drpc). WSS Alchemy mati → watcher memakai polling.
Cache riset: `data/cache-candle/` (GMGN), `data/cache-swap/` (kosong), hasil `data/riset-*.json`.

**Why:** riset jalur harga per posisi/token via getLogs sangat mahal dalam compute unit; user membayar paket
Alchemy kecil. **How to apply:** sebelum riset on-chain berat, minta izin user & batasi (≤ beberapa ratus
panggilan); pakai cache; cek dashboard Alchemy/reset bulanan lewat user. Lihat [[fw-verifikasi-beli]],
[[riset-beli-kecil]].
