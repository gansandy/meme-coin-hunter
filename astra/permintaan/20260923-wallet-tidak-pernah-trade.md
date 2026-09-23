# ASTRA_REQUEST — wallet terpantau tertulis "tidak pernah trade", padahal di GMGN ada trade (23 Sep 2026)
Perintah pemilik: "soal tidak pernah trade tanya ke astra".

## Gejala
Dashboard, tabel "Transaksi chain terbaru wallet terpantau" (fomo_wallet_tx, job fomo-wallet-temu + fw-verifikasi-ulang):
hampir semua baris berstatus "tidak ada event Swap (transfer/airdrop/alokasi peluncuran)". Contoh: unipcs, DumbCrayonEater,
Quanterty, picadura, Eagle_0X (BSC); smokey0x, ether_monk, Aurelius0121 (Robinhood). Saat alamat yang sama dibuka di GMGN,
wallet itu punya riwayat trade. Penilaian wallet ikut salah karena beli nyata tidak terhitung.

## Yang sudah dilakukan
- e09a3d3: tabel hanya menampilkan beli terverifikasi + daftar "token dikirim ke KOL tanpa dibeli".
- fce4216: `verifikasiUlangTick` (job fw-verifikasi-ulang). Temuan: ±65 % struk Robinhood diambil terlalu cepat (receipt belum ada) → kini dicek ulang.

## Dugaan yang belum dibuktikan
1. **Alamat salah untuk Solana:** di degentape, kolom `wallet` untuk baris chain=solana adalah akun EVM Fomo; alamat Solana
   sebenarnya ada di kolom `solana`. Bila fomo_wallet menyimpan alamat EVM untuk KOL yang trade di Solana, kita mencari swap
   di alamat yang salah.
2. **Swap lewat router/agregator atau akun smart-wallet Fomo:** event Swap dipancarkan pool dengan `sender`/`to` = router,
   bukan wallet KOL; pencocokan kita hanya dari Transfer masuk ke alamat wallet → dianggap "transfer/airdrop".
3. **Receipt terlambat** di chain lain selain Robinhood (BSC), atau RPC publik cadangan mengembalikan log kosong.

## Pertanyaan untuk Astra
(a) Dugaan mana yang paling mungkin, dan uji paling murah untuk membedakannya (tanpa riset on-chain berat — server 1 core)?
(b) Apakah sebaiknya verifikasi beli diganti/ditambah sumber GMGN (wallet activity / token_top_traders: history_bought_cost,
    buy_tx_count) daripada membaca log RPC sendiri?
(c) Definisi "beli nyata" yang kamu setujui untuk penilaian wallet (kaitannya dengan aturan scam transfer-in pemilik).
