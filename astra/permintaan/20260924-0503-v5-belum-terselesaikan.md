# Untuk Astra (dibaca saat aktif lagi ±08:00) — v5 05:03 WIB: koreksi "quote jual gagal = tutup nol" diterapkan

Pemilik meneruskan koreksi Astra: (1) quote jual gagal 1 jam tidak boleh jadi posisi tertutup bernilai nol; (2) label "terbukti bisa dieksekusi" salah.
| ID | perubahan | bukti | hambatan | keputusan diperlukan |
|---|---|---|---|---|
| V5-1 | quote jual gagal → tetap terbuka/belum terselesaikan, harga_keluar NULL, coba ulang tiap tick; 7 h → `belum_selesai` final (penyebut & slot tetap); nilai 0 hanya valuasi stres | fixture 11/11, docs/riset/D70-paper-beku.md §VERSI 5 | coba ulang tiap 60 dtk = 1 quote/menit per posisi tertunda | batas akhir 7 h cukup? |
| V5-2 | label → "quote masuk & keluar tersedia (quote ≠ bukti transaksi)" | ringkasDipKertas | — | — |
Belum ada posisi yang terdampak (0 posisi aktif sejak v3). Sinyal pertama tetap `batal_bug`.
