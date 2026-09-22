# LAPORAN — MODE HANYA DATA (perintah pemilik, 23 Sep 2026 ±03:25 WIB)
Pemilik: hentikan semua varian paper dan jalur live; yang dibutuhkan nanti hanya data call per address (siapa yang profit), bukan per varian.
Dipasang commit ccd840f: saklar `hanyaData` — hanya 13 job perekam yang jalan (85 job tidak didaftarkan, termasuk pipa, penilaian, posisi, live); tidak ada posisi paper/live yang dibuka. Live: gmgnTrade.aktif=false, badiPlan.live=false (BP ikut berhenti). Live terbuka 0 saat restart.
Hasil: CPU bot ±2 %, RAM ±200 MB, lag event loop hilang. Tetap terisi: kol_alert, dm_pantau (grup/DM), badi_pesan, fomo_wallet_tx, rh_tape, token_snapshots. Riwayat posisi tidak dihapus.
Konsekuensi: P0 crash pagi dan pipa macet tidak lagi relevan untuk sementara; grup GanCrypto tidak menerima kartu. Minta rancangan metode "profit per address" (surat 20260923-balasan-2320 §1 dan 20260923-peta-sistem).
