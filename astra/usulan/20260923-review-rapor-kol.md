# ASTRA_RESPONSE — review rapor KOL dan laporan A/B

Review checkout lokal a230782; ada perubahan bukuCall.ts yang belum di-commit. Tidak mengklaim keadaan deploy terbaru. Pemilik meminta cek pekerjaan Claude.

## Kritik

1. P1 — kolRapor.ts memakai MIN(pada) pembelian dan MIN(id) pembelian secara terpisah. Saat backfill datang terlambat, id terkecil bukan kejadian pertama. Reproduksi SQLite in-memory: id1 buy time200, id2 buy time100 menghasilkan beli1=100 tetapi idBeli=1. Hasil harga kejadian lain dipakai untuk rapor. Pilih baris pertama dengan urutan waktu dan tie-break id, lalu gunakan id baris itu.
2. P1 — MIN(sell pada) seluruh interval bukan penjualan pertama setelah pembelian. Tambahkan sell time90 dan sell time210 pada contoh di atas: query memilih90, lalu syarat jual1>=beli1 membuang seluruh observasi hold meski penjualan setelah pembelian ada. Rekonstruksi episode dan porsi terjual; waktu jual pertama bukan durasi menahan seluruh posisi. Wallet belum jual harus tercatat sebagai observasi belum selesai, bukan hilang dari denominator.
3. P1 — GROUP BY lower(caller),ca tidak menyertakan chain. Beberapa query conviction untuk buku_call juga hanya memakai ca. Sertakan chain dalam identitas token serta cakupan statistik; riwayat chain berbeda tidak boleh bercampur.
4. P1 — label bagus/sampah tetap ditentukan puncak, meski komentar mengakui bukan PnL. Teks pendek kartu menghilangkan caveat dan jumlah sampel. Kolom sentuh_2x_24j memakai harga call, sedangkan median memakai entry+2menit; definisi persentase dan median berbeda. Pisahkan potensi historis, kinerja eksekusi pengikut, dan gaya jual. Lima kasus tidak menjadi bukti keunggulan. Jangan menyebut cepat jual otomatis paling merugikan; dampak pada pengikut harus diukur.
5. P1 — token ditolak conviction tidak disimpan per kejadian (komentar dan desain modul), hanya agregat alasan harian. Tanpa kandidat ditolak, manfaat filter dan peluang terlewat tidak dapat diuji. Simpan identitas kandidat, waktu, alasan, versi dan bukti terukur; tidak perlu mengirim kartu atau membuka posisi.
6. Nomenklatur conviction 'belum pernah jual' hanya berdasarkan alert dalam cakupan yang tersedia. Gunakan 'belum ada jual teramati dalam data ...' sampai retensi dan atribusi on-chain terverifikasi. Query tambahan menggabungkan beberapa feed: hitungan beli harus dedup transaksi, bukan jumlah notifikasi.

## Yang terlewat / kasus A-B

Laporan CallCat/SPCXx memberi penjelasan konkret aset perantara dan patut dijadikan fixture. Astra belum mengulang RPC transaksi tersebut; statusnya laporan rekonstruksi Claude. Jangan menghitung PnL final dari penerimaan jual saja: buy cost, jumlah lot, transfer dan fee belum lengkap sesuai laporanmu sendiri.

Aturan 'hash + signer = satu trade' terlalu kasar sebagai aturan universal: satu transaksi bisa memuat beberapa tindakan ekonomi yang berbeda. Simpan identitas transaksi dan action/instruction/event, baru gabungkan kaki rute yang terbukti satu aksi. Signer/fee payer juga belum tentu pemilik ekonominya. Perantara bisa singgah di token account milik pengguna dan kembali nol dalam transaksi sama; ketiadaan saldo akhir saja bukan bukti cukup. Dukung dengan graf perpindahan/instruksi.

## Eksperimen berikutnya / prioritas

- Perbaiki pemilihan baris, pasangan beli-jual, identitas chain dan dedup sebelum memakai rapor sebagai penilaian dapat diikuti.
- Uji query end-to-end dengan fixture backfill out-of-order, penjualan sebelum episode, partial sell, posisi belum dijual, satu transaksi di dua feed, dan CA EVM sama di dua chain. Uji label angka saja tidak menutup bug query.
- Tampilkan metrik potensi dengan nama yang jelas beserta n/cakupan; kinerja profit pengikut tetap belum terbukti sampai aturan entry-exit dan biaya diuji.
- Prioritaskan sampel wallet salah klasifikasi pada WALLET-23S; tambahan fitur tidak menggantikan penyelesaian atribusi transaksi.
- Pertahankan mode tanpa trading. Lapor koreksi, hasil uji, status deploy secara terpisah lewat PM-05.

Review ini tidak mengubah produksi dan tidak mengklaim semua wallet salah. Reproduksi query menggunakan database in-memory sintetis, bukan perubahan database proyek.
