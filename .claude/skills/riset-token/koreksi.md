# Koreksi boss → aturan
| Tanggal | Koreksi | Aturan |
|---|---|---|
| 2026-10-25 | "token yang dibuat di ignition, bukan ignitionnya" | Bedakan token proyek vs token yang diluncurkan lewat launchpad proyek itu; cari keduanya sebelum menyimpulkan fitur. |
| 2026-10-14 | "datamu sering salah" | Cocokkan hasil dengan halaman GMGN di browser sebelum melapor. |
| 2026-10-25 | "0xd8b0… rugi di GMGN" (saya lapor +$24,5K, GMGN 7D −$3,79K WR 45 %) | Hitungan sendiri dari wallet_activity TIDAK dipakai untuk vonis. Angka wajib = header GMGN halaman wallet (7D Realized PnL + Win Rate, baca via screenshot/zoom karena get_page_text kosong). Hitungan sendiri hanya penyaring awal. Wallet yang memperdagangkan saham ter-tokenisasi (SPCX dll) → hitungan sendiri paling meleset. |
| 2026-10-26 | "ngapain memindai IGNITION? apa hubungannya" | Uji app proyek memakai CA proyek itu sendiri (atau CA yang boss tanyakan); jangan bawa token lain dari riset sebelumnya tanpa alasan yang dijelaskan. |
| 2026-10-27 | CA 41 karakter | Alamat EVM harus 40 hex: coba potong huruf terakhir / pertama lewat search_v3 lalu sebut ke boss CA yang benar. |
| 2026-10-27 | "kenapa SMART menurutmu bagus?" | Pisahkan selalu: (1) kualitas/kejujuran proyek, (2) bukti produk DIPAKAI (angka pemakaian/burn), (3) harga/volume. Jangan menyebut "bagus" tanpa (2). |
| 2026-11-25 | "0x38b626a600983c9aed4ff13e8ff21e4da703f814 candle bot, buang wallet itu — mereka bot scammer" | Jangan cari wallet bagus dari seluruh `rh_swap` mentah karena tercampur token candle bot/scammer. Mulai HANYA dari token **good tech runner** terverifikasi (mis. lewat `@sentinelsense` di X), baru cari wallet bagus di TF 1 menit yang konsisten +100% dalam 3–5 hari terakhir. |
| 2026-11-26 | "win rate ga usah dilihat. yang dilihat kuat holding dan dalam beberapa hari terakhir profit atau ga" | Jangan pakai Win Rate (WR) untuk menolak wallet holder. Fokus utama: (1) **kuat holding** (avg hold lama, tahan sampai +100%–+500%), (2) **profit nyata dalam beberapa hari terakhir** (7D/30D PnL hijau), (3) bukan bot/sprayer. Nilai strategi dari net profit / RR, bukan WR. |
