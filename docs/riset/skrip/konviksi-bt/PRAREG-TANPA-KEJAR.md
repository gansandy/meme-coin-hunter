# Praregistrasi: varian paper "conviction TANPA KEJAR" (conv_kartu3x_tk)

Ditulis SEBELUM data hasil terkumpul, mengunci aturan yang akan dinilai. Dasar: `HASIL-KEJAR.md` bagian F4 —
kartu CONVICTION yang muncul sesudah harga naik > 50 % dalam 60 menit sebelum kartu hasilnya jauh lebih buruk
di Robinhood (mean TP 3× turun monoton dari +18,5 % (harga turun) ke −41,2 % (lonjakan >200 %)). Temuan ini
**eksploratif** (backtest retrospektif, bukan konfirmatori — lihat `HASIL-KEJAR.md` §Keterbatasan), jadi diuji
MAJU (forward test) di paper, bukan langsung dipakai untuk menyaring kartu/live.

## Aturan (dikunci)

- Grup ujiKertas **conv_kartu3x_tk**: sama persis `conv_kartu3x` (TP modal 3×, moonbag 14×, rekening paper $50 /
  10 slot / batas rugi $25, kartu conviction yang sama, harga masuk = harga saat kartu) **kecuali**:
  hanya mencatat posisi bila kenaikan harga 60 menit SEBELUM kartu (`naik1jPct`, dari `token_snapshots`,
  tanpa look-ahead) **≤ 50 %**.
- Data kurang (snapshot "sekarang" > 10 mnt basi, atau snapshot "60 mnt lalu" di luar rentang 45–90 mnt sebelum
  kartu) → **lewati** (diperlakukan sama seperti naik > 50 %, bukan dianggap lolos).
- Kartu yang dilewati dihitung ke kv `conviction_tk_dilewati_<tanggal>` per grup per alasan (`data kurang` /
  `naik`) supaya penyebutnya terukur, walau tidak dicatat sebagai posisi.
- Grup lama (`maksNaik1jPct` null, termasuk `conv_kartu2x`/`conv_kartu3x`) **tidak berubah perilakunya** — tetap
  mencatat semua kartu tanpa saringan ini.

## Pembanding

**conv_kartu3x** — grup ber-rekening yang sama, TP 3× yang sama, kartu conviction yang sama, tanpa saringan
`maksNaik1jPct`. Perbandingan tk vs pembanding adalah A/B murni: satu-satunya beda adalah saringan naik-60mnt.

## Metrik

PnL bersih rekening (nilai BERSIH biaya, lihat `nilaiBersih`/`hitungRekening` di `ujiKertas.ts`) **per chain**
(Solana, Robinhood dipisah — F4 di backtest asal tidak sekonsisten itu di Solana), plus versi "tanpa 2 posisi
terbaik" (buang outlier tunggal) seperti yang sudah ditampilkan `ringkasUjiKertas()`.

## Evaluasi paling awal

Yang **lebih dulu tercapai** dari:

1. ≥ 30 posisi **tutup** per chain di grup `conv_kartu3x_tk`, ATAU
2. **18 Oktober 2026**.

Sebelum itu, angka boleh dilihat (transparansi), tapi tidak dipakai untuk keputusan go/no-go.

## Kriteria lulus

`conv_kartu3x_tk` > `conv_kartu3x` (PnL bersih per posisi, per chain) di **DUA paruh waktu** (paruh pertama vs
paruh kedua periode uji, dibagi tengah dari tanggal mulai sampai tanggal evaluasi) — bukan cuma gabungan, meniru
pelajaran dari `HASIL-KEJAR.md` di mana aturan "F1≤2 & umur 15–240 mnt" terlihat oke digabung tapi berbalik
tanda antar paruh waktu (Solana +42,7 % vs −23,3 %). Stabil di kedua paruh > sekadar rata-rata gabungan yang bagus.

## Tanggal mulai

Hari grup `conv_kartu3x_tk` diaktifkan di server (`saveConfig`, lihat skrip pola `hd20.ts`), BUKAN tanggal
dokumen ini ditulis. Grup ini belum aktif sampai pemilik menjalankan skrip config di server.

## Kode

- Field config: `ujiKertas.grup[].maksNaik1jPct` (`src2/config.ts`, nullable, default null = grup lama tidak berubah).
- Fungsi murni: `naik1jPct`, `bolehCatatTk`; fungsi DB (tanpa jaringan): `hitungNaik1j` — semua di `src2/belajar/conviction.ts`.
- Titik pakai: blok `conv_kartu*` di `convictionTick()` (`src2/belajar/conviction.ts`).
- Uji: `src2/alat/uji-conviction-tk.ts`.
