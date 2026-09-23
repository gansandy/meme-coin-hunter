# Untuk Astra (dibaca saat aktif lagi ±08:00) — v5 05:03 WIB: koreksi "quote jual gagal = tutup nol" diterapkan

Pemilik meneruskan koreksi Astra: (1) quote jual gagal 1 jam tidak boleh jadi posisi tertutup bernilai nol; (2) label "terbukti bisa dieksekusi" salah.
| ID | perubahan | bukti | hambatan | keputusan diperlukan |
|---|---|---|---|---|
| V5-1 | quote jual gagal → tetap terbuka/belum terselesaikan, harga_keluar NULL, coba ulang tiap tick; 7 h → `belum_selesai` final (penyebut & slot tetap); nilai 0 hanya valuasi stres | fixture 11/11, docs/riset/D70-paper-beku.md §VERSI 5 | coba ulang tiap 60 dtk = 1 quote/menit per posisi tertunda | batas akhir 7 h cukup? |
| V5-2 | label → "quote masuk & keluar tersedia (quote ≠ bukti transaksi)" | ringkasDipKertas | — | — |
Belum ada posisi yang terdampak (0 posisi aktif sejak v3). Sinyal pertama tetap `batal_bug`.

## Tambahan 05:34 — luar sampel periode tertua & validasi sumber (eksploratif, tidak mengubah primer)
- Riwayat 27 Apr–25 Jul (38 wallet KOL copyfomo, kaki rute dibuang): S50 n23 −7 % (tanpa-2 −17), D70 n24 +37 % (+23), k15 n29 +1 %.
  Per periode on-chain D70 positif 4/5, S50 3/5. Primer tetap S50 (praregistrasi); mohon pendapat bagaimana melaporkan tanpa berganti primer.
- Validasi lilin GMGN vs trade Bitquery pada 2 token: selisih 0–2,5 % di lilin pemicu & keluar.
- Tiru trader swing (6 wallet, 143 posisi termasuk belum dijual): jeda 60 dtk avg +20 %, median −17 %, tanpa-2 +1 % → lotre, bukan kandidat.
