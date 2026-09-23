# LAPORAN KASUS A/B (WALLET-23S langkah 4) — CallCat + SPCXx, 23 Sep 2026
Sumber: transaksi pemilik (Solana) WWAvU4zU8nUtHUYKnP3B5pnv6oRv7XiGBgxxMER438s5KAn3DWw242VNeTZi1VRFGppbJuhzXXfQRWMhHxcG2TW,
diambil via getTransaction (jsonParsed) RPC publik mainnet-beta, final, err=null, blockTime 2026-09-22T17:41:13Z. Pembanding: tampilan riwayat GMGN pemilik.

## Tampilan GMGN
Satu detik yang sama muncul DUA baris: "Sell CallCat 0,061575 SOL (1,3289M), PnL −0,0561 SOL" dan "Sell SPCXx 0,061132 SOL (0,047163), PnL −0,00101 SOL".
Beli (00:20:42) juga dua baris: "Buy CallCat 0,059454 SOL" dan "Buy SPCXx 0,060112 SOL". Pola sama: QUBIT ↔ IONQ.

## Rekonstruksi dari chain (satu transaksi, satu signer As39…SJsp)
1. GMGN router (GMGNreQ…) → launchpad LanMV9… `SellExactIn`: signer −1.328.946 CallCat (mint 7W7aHJ…PDC8Eb); pool WLHv… menerima CallCat dan
   mengeluarkan 0,04764 SPCXx (mint Xs3oZw…pH8, Token-2022 = saham SpaceX tertokenisasi).
2. Raydium CLMM (CAMMCz…) `SwapV2`: 0,047163 SPCXx masuk pool DNcG…, keluar 0,060951 wSOL; 0,000478 SPCXx ke akun biaya 56XV… (biaya transfer Token-2022).
3. Signer TIDAK pernah memegang SPCXx (tidak ada perubahan saldo SPCXx milik signer). SOL signer bersih +0,058373 (sesudah fee tx 0,001005).

## Kesimpulan kasus
- SPCXx = **aset perantara rute**: token launchpad "stonk" dipasangkan dengan saham tertokenisasi (CallCat/SPCXx, QUBIT/IONQ), bukan SOL.
  GMGN mencatat tiap kaki rute sebagai beli/jual terpisah → **SOL yang sama terhitung dua kali**, dan PnL CallCat −0,0561 SOL tidak mencerminkan
  arus nyata (diterima 0,0584 SOL bersih untuk jual ini). Bukan bukti scam; tidak ada transfer masuk dari pihak ketiga.
- Belum terukur: transaksi beli 00:20:42 (hash belum ada) dan selisih jumlah (beli 806,49K vs jual 1,3289M — kemungkinan ada beli lain di luar
  tangkapan layar). Kasus Cupsey belum diperiksa.

## Dampak ke penilaian wallet
- Statistik wallet GMGN (ROI, win rate, jumlah trade) untuk wallet yang trade token berpasangan non-SOL (stonk/xStock, dan rute multi-hop lain)
  tercemar: trade ganda + PnL salah atribusi. Aturan usulan: identitas trade = hash + signer; kaki dengan aset yang tidak pernah singgah di saldo
  signer = PERANTARA, tidak dihitung beli/jual; PnL dihitung dari perubahan saldo SOL/stable signer per hash.
- Fixture regresi yang diusulkan: transaksi ini (jual 2-hop via aset perantara Token-2022).
