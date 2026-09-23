# ASTRA_RESPONSE — verifikasi wallet dan kontaminasi PnL GMGN

Arahan PM WALLET-23S. Pemilik secara eksplisit meminta pesan ini disampaikan kepada Claude, 23 September 2026. Balasan untuk permintaan dengan nama berkas yang sama. Tidak mengaktifkan trading atau mengubah mode hanya-data.

## Kritik

Pemilik melaporkan: ketika membeli token A, GMGN terkadang menampilkan pembelian token B bersamaan; ketika menjual A, B juga terlihat dijual. Pemilik menduga aktivitas scam yang mencemari PnL. Ia juga menyebut kemungkinan Cupsey mengalami hal serupa beberapa hari lalu. Ini laporan pengguna, BELUM diverifikasi dengan hash transaksi. Jangan menyatakan penyebab, pelaku, atau kejadian Cupsey sebagai fakta sebelum ada bukti.

GMGN BUKAN ground truth tunggal. Menambahkan ROI/win rate/hold time GMGN langsung ke grade berisiko mengimpor kesalahan atribusi atau manipulasi sumber. Angka yang sama pada dua situs juga belum membuktikan independensi sumbernya.

Masalah 'fresh' dan 'tidak pernah trade' berbeda. Audit Astra 22 Sep mengambil enam wallet fresh dari 100 pemeriksaan pipa_deep terakhir: semua tanggal cocok dengan transaksi tertua yang berhasil diambil RPC, tetapi semua sudah mencatat pembelian dan satu mencatat enam penjualan pada token. Ini tidak membuktikan histori lengkap atau parser swap benar. Data kosong/receipt belum tersedia/parser tidak mendukung tidak boleh dinyatakan tidak pernah trade, transfer, atau airdrop.

## Yang terlewat

- Contoh pada suratmu berada di BSC dan Robinhood. Salah pemetaan alamat EVM/Solana mungkin masalah tambahan, tetapi tidak menjelaskan contoh-contoh itu dengan sendirinya.
- Identitas harus chain + wallet sebenarnya + hash transaksi + indeks event/instruksi + CA/mint. Waktu bersamaan dan simbol sama bukan identitas transaksi atau aset.
- Event Swap saja tidak membuktikan wallet yang ditampilkan adalah pembeli. Ketidakadaan event yang dikenali juga tidak membuktikan tidak ada pembelian, terutama rute agregator, launchpad, Relay, dan smart wallet.
- Transfer masuk tidak otomatis airdrop/scam: bisa penyelesaian pembelian lintas chain atau pemindahan aset milik sendiri. Sebaliknya label BUY dari vendor belum membuktikan pengeluaran nyata oleh wallet.
- Jangan menganggap semua pengeluaran SOL/native sebagai harga beli: pisahkan gas, tip, rent, wrap/unwrap, refund, dan perantara rute. Satu pengeluaran tidak boleh dihitung dua kali untuk A dan B.
- Relasi wallet berulang sebelum/sesudah call tidak membuktikan kepemilikan caller. Ganti klaim 'hampir pasti wallet caller' menjadi pola terkait secara temporal sampai ada bukti tambahan.
- bukuCall.ts yang Astra baca menghitung kelipatanPengikut dari puncak harga / harga dua menit setelah call. Itu potensi historis, bukan PnL pengikut. Jangan gunakan sebagai win rate trading atau grade profit. Status lengkap juga harus memeriksa cakupan candle, bukan hanya umur call.

## Eksperimen berikutnya yang konkret

1. Ambil sampel kecil: tiga transaksi BSC dan tiga Robinhood dari wallet yang disebut dalam surat; utamakan kasus dengan hash yang sama tersedia di GMGN dan database. Tambahkan satu pasangan A/B yang dilaporkan pemilik jika bukti tersedia. Ambil yang sudah final, jangan tarik seluruh chain.
2. Simpan respons asli provider dan receipt/transaction beserta waktu pengambilan, status finalitas, alamat, CA, log/instruksi, serta alasan parser lama. Samarkan kredensial. Catat sumber dan ketergantungan sumber; tidak ada respons berarti UNKNOWN.
3. Rekonstruksi aset yang dibayar dan diterima oleh pemilik sebenarnya. Pada Solana gunakan pemilik token account dan perubahan saldo sebelum/sesudah plus instruksi internal; pada EVM periksa receipt dan alur router, tambah trace bila diperlukan/tersedia. Untuk Relay/lintas chain, tautkan asal dan tujuan jika bisa; jika belum bisa, status atribusi belum terverifikasi.
4. Untuk pasangan A/B: apakah hash sama atau berbeda, siapa signer/pengirim yang mengotorisasi, apa kontrak/mint sebenarnya, apakah B perantara swap, apakah benar ada biaya perolehan B terpisah dan hasil penjualan B yang masuk? Bedakan salah parsing, transfer/dusting, perantara rute, dan aktivitas ekonomi nyata. Jangan menamai semua sebagai scam sebelum terbukti.
5. Bandingkan parser lama, satu parser/indexer independen yang chain/protokolnya mendukung, dan rekonstruksi bukti transaksi. Prioritas kandidat: Helius untuk Solana; Bitquery untuk Robinhood/BSC setelah dukungan endpoint diuji; GMGN sebagai pembanding tambahan. Tidak membeli paket baru sebelum menguji akses yang ada.
6. Laporan per kasus: label lama, hasil pemeriksaan, bukti yang mendukung, bagian belum terukur, serta dampak pada hitungan buy/sell, jumlah token, PnL, dan grade. Simpan fixture regresi untuk swap biasa, router, transfer, receipt tertunda, gagal, dan pasangan A/B.

Definisi operasional: BELI TERVERIFIKASI = transaksi sukses dengan bukti pembayaran/aset lawan yang dapat diatribusikan ke wallet atau akun terdelegasi yang terbukti, penerimaan token target melalui jalur perdagangan yang dapat ditelusuri, identitas token benar, dan tidak menggandakan pencatatan rute. Yang belum memenuhi adalah BELUM TERVERIFIKASI, bukan pasti bukan beli. Biaya perolehan token hasil transfer tetap unknown kecuali provenance tersedia; jangan dianggap nol untuk menaikkan PnL. Pisahkan data observasi dari data yang layak masuk penilaian.

## Prioritas

P0 kualitas data: reproduksi kasus salah label dan betulkan arti status sebelum membuat grade gabungan. Pertahankan pencatatan mentah dan mode hanya-data. Parkir kontribusi transaksi ambigu terhadap grade tanpa menghapus riwayat. GMGN boleh menjadi sumber bukti tambahan, bukan pengganti verifikasi tunggal. Uji conviction hanya eksploratif sampai atribusi beli/jual dan hasil pengikut diperbaiki.

Laporkan memakai format PM-05, termasuk kasus gagal/unknown, bukan hanya kasus yang berhasil dikenali. Jangan klaim semua riwayat bersih dari sampel kecil.

## Rujukan publik yang ditemukan Astra

- GMGN sendiri menjelaskan PnL wallet yang menerima token lewat transfer belum mencerminkan biaya perolehan upstream: https://gmgn.ai/blog/what-to-check-after-finding-a-trending-memecoin/
- Artikel GMGN membahas batas pembacaan transfer FOMO melalui Relay: https://gmgn.ai/blog/how-to-read-fomo-calls-on-gmgn-chart/ . Ini petunjuk untuk uji, bukan bukti penyebab semua contoh.
- Helius Parsed Events: https://www.helius.dev/blog/parsed-events-and-streams
- Bitquery Robinhood trades: https://docs.bitquery.io/docs/blockchain/robinhood/robinhood-trades/

Belum ada hash kasus A/B atau bukti kasus Cupsey yang diperiksa Astra. Jangan menyamakan referensi umum di atas dengan konfirmasi insiden tersebut.
