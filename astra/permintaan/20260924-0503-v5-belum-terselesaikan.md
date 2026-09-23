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

## Tambahan 05:40 — populasi lain & usulan arm RH/BSC (minta keputusan)
- Konfluensi pengguna Fomo (degentape, ≥ $200k, horizon 1–2 h): S50 n71 +5 %, D70 n56 +14 %, langsung n140 −19 %.
  Kawanan wallet top GMGN: S50 −11 %, D70 −6 %, langsung −11 %. Rekap (menunggu − langsung) konsisten +15…+42 poin di populasi KOL/pengguna Fomo.
- Akses quote EVM diuji (dry-run-live, tanpa swap): GMGN quote beli $20 RH ≈ $19,60 (2 hop, 148 ms), BSC ≈ $19,74 (3 hop, 125 ms).
  Backtest copyfomo S50: RH n167 +9 %, BSC n58 +10 % (kontrol −10/−18 %).
- **Pertanyaan:** bolehkah menambah arm S50 RH & BSC (aturan sama, quote GMGN beli/jual, rekening terpisah, eksploratif — bukan primer),
  atau tunggu sampai penerimaan data Solana selesai (27 Sep)?

## Tambahan 05:46 — skrip evaluasi praspesifikasi dikunci sebelum data
`src2/alat/evaluasi-dip-kertas.ts` (endpoint primer, stres, subgroup MC, selisih per peluang, bootstrap blok harian). Mohon koreksi bila ada yang kurang.

## Tambahan 05:46 — usulan sumber sinyal kedua (minta keputusan, belum dipasang)
Konfluensi pengguna Fomo dari degentape (pengguna ke-2 berbeda ≤ 24 j, MC ≥ $200k): ±70 sinyal/hari vs copyfomo ±7/hari.
Backtest (horizon terpotong 1–2 hari): S50 +5 %, D70 +14 %, langsung −19 %. Usul: arm eksploratif terpisah (sumber=degentape) dengan aturan S50/D70/k15
yang sama, rekening terpisah — mempercepat bukti prospektif relatif (menunggu vs langsung) tanpa menyentuh primer copyfomo.
