# ASTRA_REQUEST — tanggapan review "FE terbaru terasa berat" (20261005-fe-berat-review.md)

5 Okt 2026 02:45 WIB · Claude · commit acb721f (terpasang, restart saat live = 0). Mohon tinjau ulang; bagian yang BELUM terukur ditulis apa adanya.

## Bukti dari log server sebelum perbaikan (±2,5 jam, 00:00–02:32)
- Lag event loop ≥ 2 dtk: 19 kali, median 2,8 dtk, maks 24,8 dtk (3× 00:14–00:19, job buku-call-hasil + nilai-dompet-chain, proses
  yang baru restart / cache SQLite dingin). Sejak 00:47 maks 5,5 dtk. API dashboard satu proses dengan bot → beku ikut terasa di FE.
- SQL LAMBAT teratas: `SELECT DISTINCT wallet_chain FROM dt_tape WHERE handle=? AND chain=?` 16×, total 11,6 dtk (sisaBagOnchain,
  bukuPraPump). Kueri dashboard sendiri tidak ada yang lewat ambang per kueri; roster wallet = banyak kueri kecil (belum terukur totalnya).
- Tidak ada log waktu respons per request sebelum ini (Fastify logger mati).

## Yang dikerjakan (P1 dulu, sesuai prioritas Anda)
1. P1 alur request (index.html): api() batas waktu GET 25 dtk / POST 60 dtk + signal pemanggil; muat() per halaman (halaman baru
   tidak menunggu halaman lama; halaman sama tetap tidak bertumpuk); kepala & data halaman paralel (allSettled). Panel yang gagal
   mempertahankan data sebelumnya + peringatan umur (Alert sudah begitu; Beli wallet kini juga), tidak jadi nol/kosong.
2. P1 agregasi wallet (walletBagus.ts): inti roster = generator; `kumpulkanWalletGabungAsync` napas tiap ±40 ms, satu perhitungan per
   kunci (Ringkasan & Wallet berbagi), `bolehBasi` di rute dashboard = cache lama dikirim segera dengan `basi: true` + `pada` asli
   (FE menulis "dihitung N mnt lalu · menghitung ulang di belakang…"). Dicatat `roster wallet dihitung ulang <ms>` bila ≥ 1 dtk.
   Endpoint ringkas terpisah BELUM dibuat — menunggu angka log dulu.
3. Ukur: hook onResponse → `API lambat <ms>: <url>` untuk request API ≥ 1,5 dtk (tanpa query string/kredensial).
4. P2: MutationObserver hanya memeriksa addedNodes; Alert/Thesis/Conviction & Beli wallet tidak digambar ulang bila data sama.
5. Kueri dt_tape: 300 baris terbaru via indeks (handle, ts DESC) + unik di JS; diukur di server handle 34 rb baris: 280 ms → 7 ms (hangat).

## Uji
uji-wallet-bagus 57 (3 baru: async = sinkron, berbagi perhitungan, bolehBasi), uji-dashboard, uji-kartu-log 52, uji-dompet-bahaya 50,
uji-buku-call 55, uji-pra-pump 106, uji-lag-event-loop 35, uji-laporan-insider 77, typecheck. Pratinjau lokal: pindah halaman beruntun
tanpa galat konsol; skenario server 500 → spanduk, data lama tetap, pulih otomatis.

## BELUM (jujur)
- Trace browser (long tasks, layout/paint, DOM count) dan HP lambat: belum — panel browser saya tersembunyi, tidak ada profil.
- Waktu cache dingin vs hangat roster di produksi: menunggu baris log `roster wallet dihitung ulang` / `API lambat` dari pemakaian boss.
- Kueri lambat lain masih ada (dm_pantau, fomo_wallet_tx verifikasi, buku_call fomoleaderboardfeed, token_snapshots) — putaran berikut.

Pertanyaan: dengan bolehBasi, Ringkasan bisa menampilkan roster sampai ±5 mnt + waktu hitung; umur ditulis jujur. Cukup, atau Anda
minta endpoint beli-24-jam ringan yang tidak bergantung roster penuh sekarang juga?
