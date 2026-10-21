---
name: helius-solana-terpasang
description: Helius RPC Solana sudah terpasang di config server 8 Sep 2026 22:24 WIB (fomoWallet.rpc.solana + wss); jalur Solana live tinggal komponen bot
metadata:
  type: project
---

Helius terpasang oleh user lewat `scripts/pasang-helius.cjs` pada 8 Sep 2026 22:24 WIB. Config server: `fomoWallet.rpc.solana = [helius, api.mainnet-beta.solana.com]`, `fomoWallet.wss.solana = helius`. Kedua RPC menjawab getSlot (Helius ~100 ms).

**Why:** prasyarat jalur Solana live (Kamis 10 Sep): pembaca saldo SPL, cermin live F4S, dry-run; masih butuh wallet GMGN Solana + dana SOL dari user.

**How to apply:** jangan pernah mencetak URL Helius utuh (ada api-key). Pakai bentuk tersamar. Terkait [[live-gmgn]] dan [[rencana-kamis-runner-tweet]].

**11 Sep 2026 malam — status live Solana (user: "pasang solana bisa?").** Kode SUDAH lengkap: beli/jual/saldo
(getTokenAccountsByOwner), rekonsiliasi jual luar (signaturWallet), stop mandiri GMGN (quote_token wSOL, tanpa gas_price),
harga pool, mikro. Wallet dagang GMGN Solana **<WALLET_SOL_PEMILIK> terpasang di config** tapi **saldo 0 SOL** → user harus setor dulu
(tindakan user, bukan saya). Disiapkan di server (inert sampai chains memuat solana): `varianChain.solana=["F4S"]`,
`modalChainUsd.solana=12`, `pengamanServer.slDasarSetelahTp1Chains` + solana. Commit cf77ab0: cek top-10 holder & lantai
likuiditas jadi per chain (`top10CekChains ["bsc","solana"]`, `liqMinMasukChainUsd {solana:15000}`) — saringan launchpad tetap BSC.
Saklar live = menambahkan "solana" ke `gmgnTrade.chains`; **belum dilakukan, tunggu perintah user**.
Bukti paper F4S 14 hari: 44 posisi, +$241 dari modal $943 (+26 %), menang 33; per mcap masuk <300k +23 % (31 posisi),
300–500k +47 % (6), >1jt −47 % (1). Grid exit khusus Solana (86 posisi F4*) sedikit lebih suka SL −30 % & TP1 +100 % jual 60 %
daripada setelan global SL −50 %/TP1 +80 % — sampel kecil, belum diubah.
**Peringatan:** beli live Solana belum pernah benar-benar dieksekusi end-to-end → mulai dari 1 posisi kecil dan pantau.

**14 Sep 2026 ~02:00 WIB — wallet Solana DIVERIFIKASI lewat GMGN.** User bilang "tidak ada wallet dagang solana di address itu".
GET /v1/user/info akun dagang (kunci API bot) mengembalikan data.wallets: chain=sol address=<WALLET_SOL_PEMILIK>,
dan <WALLET_EVM_PEMILIK> untuk robinhood/bsc/base/eth/arc/stable. Alamat benar; 0 transaksi on-chain karena
belum pernah diisi. User kemungkinan melihat akun/wallet GMGN lain; ia sedang impor wallet di GMGN dan baru bisa mengisi SOL ±3 jam lagi.
Saklar live Solana tetap menunggu kata user ("nyalakan solana") setelah saldo masuk. Cara cek wallet: skrip tsx sekali pakai yang memanggil
permintaanTandaTangan (src2/dagang/gmgnTrade.ts) dan hanya mencetak chain→address; cekLive memotong raw user/info di 500 karakter.

**14 Sep 2026 ~02:30 WIB — LIVE SOLANA DINYALAKAN atas perintah user** ("nyalakan saja coba nanti begitu dana terkirim bisa langsung
aktif. aku kirim 70 dolaran"). `gmgnTrade.chains` ["robinhood"] → ["robinhood","solana"] (cadangan config.json.bak-solana), restart saat
in-flight 0. Saldo saat dinyalakan 0 SOL: beli F4S live dilewati dengan notify "⚪ LIVE lewat … saldo tidak cukup" (minimal $9) sampai
dana masuk — tidak menjeda Robinhood. Batas bersama semua chain: maksPosisiLive 6, maksBeliPerJam 5 (Solana ±10 sinyal/hari bisa
menyerobot slot Robinhood), maksRugiHarianUsd 1000. Modal Solana $20/posisi (14 Sep ~05:05 WIB user: "20 per posisi"; sebelumnya $12). Posisi live Solana PERTAMA wajib dipantau end-to-end.
Mematikan: hapus "solana" dari gmgnTrade.chains (atau pulihkan .bak-solana) lalu restart saat in-flight 0.
