# Dev kabur?
1. GMGN token info → creator_address, status, cto_flag, balance.
2. wallet_activity dev: buy/sell + **transferOut**. Pola buang tersembunyi: dev beli rutin → transfer besar ke wallet B → B jual di menit yang sama. Ikuti wallet B (terima kiriman token lain? = jaringan/promotor, tandai DUGAAN).
3. Dev "masih hidup" ≠ masih pegang: banyak airdrop token lain masuk ke dev → abaikan, lihat saldo token itu.
5. GMGN creator_close bisa berarti dev MEMBAKAR token (event `burn` di token_trades maker=dev), bukan menjual — cek dulu sebelum menyebut "dev kabur".
6. Cek produk: buka web di browser (WebFetch tidak melihat app JS), lalu UJI fiturnya (mis. scan satu CA).
7. Domain: RDAP registri (.xyz → `https://rdap.centralnic.com/xyz/domain/<d>`; rdap.org kadang kosong) → tanggal daftar vs lahir token.
8. X: buka profil di browser (login), `window.scrollTo` lalu baca `article` + `time[datetime]` (scroll pakai koordinat sering gagal).
9. Klaim "chain/L2/L3 sendiri": `web3_clientVersion` (anvil/hardhat = node uji; nitro = Arbitrum Orbit), lalu buktikan batch di chain induk: `batchCount()` (0x06f13056) pada sequencer inbox lewat RPC induk (RH testnet 46630: robinhood-testnet.drpc.org). Proyek bisa berubah dalam jam — cantumkan jam pengecekan.
10. GitHub: `api.github.com/repos/<org>/<repo>` + `/commits?per_page=8` → tanggal dibuat, commit terakhir; bandingkan dengan klaim tweet.
11. X profil kosong saat dibuka → `location.reload()`, tunggu 6 dtk, lalu scroll + baca `article`.
12. "Produknya berguna?": cari statistik pemakaian di app/explore (jumlah user/automasi/run, nilai dipindah, siapa pemiliknya — demo tim atau orang luar, tingkat gagal).
4. Laporkan tabel waktu WIB: beli rutin / transfer / jual / saldo kini.
Contoh 25 Okt: IGNITION `0x01e6301bc1118be90cc6bc2d1b5c0c44bb883111`, dev `0x7d17bfa7383e42e8df00ae042dcaf24748dd69b9` → `0x42a7c90297a1a20340d1de47b0587d0a4471da14` jual $5.251 (23 Okt 21:32 WIB).
