# BP — rencana sumber (MEMEBADI) vs implementasi kita (PM-02b, 19 Sep 2026)

Status kolom terakhir: **E** = aturan eksplisit mereka yang kita ikuti · **P** = default yang disetujui pemilik · **A** = asumsi programmer (belum disetujui siapa pun).
Dokumen ini TIDAK mengubah perilaku live; pilihan di bagian bawah menunggu pemilik.

| Unsur | Sumber (pesan mereka) | Implementasi BP | Status |
|---|---|---|---|
| Siapa/di mana | Badidoyo menempel CA di topik "CA grade A"; rencana bisa di teks, di CAPTION gambar, atau ditulis SEBELUM CA (XP 17:04→17:06) | `bacaCallGradeA` + `pemilikGrup` (hash & handle); rencana tanpa CA ditautkan ke CA ≤ 20 mnt; caption terbaca sejak pembaca 18 Sep 18:43 | E; jendela 20 mnt = A |
| Call lama | Pemilik: "yang sudah terjadi ga usah diambil" | Hanya pesan baru; `bp-susul` manual untuk call terbaru | P |
| Skenario | Huruf tidak konsisten (LCAT A=support/B=breakout; DOG A=base reclaim/B=deep discount; BRAIN A/B/C) | Pilih JENIS support dengan zona TERDALAM → BP; dangkal/breakout → BPa paper | P ("yang agak dalam") |
| Judul "A — Buy the base reclaim" | Skenario A DOG tanpa kata "Skenario" | **Tidak tertangkap parser** (hanya B) → BPa DOG tidak ada | cacat parser (tidak memengaruhi BP live) |
| Entry | Zona MC + SYARAT: "candle reversal + vol spike" (DOG B), "5m vol > $15K + 2 candle stabil / wick" (XP), "15m close di atas $27K" (LCAT A) | Beli saat harga MASUK zona (limit tiruan); syarat hanya dicatat teksnya; `konfirmasiClose` dipakai bila angka close tertulis | **A — penyimpangan #1** |
| Harga melompati zona | "jangan masuk saat jebol di bawah support; tunggu kembali" | Gap di bawah zona → tidak dikejar, tunggu kembali; di bawah SL sebelum isi → BATAL | E |
| Stop | "SL: 1h close < $95K" (DOG), "5m close < $640K" (XP), "close 15m di bawah" (LCAT) | SL paper/live = SENTUHAN level; `slBerbasisClose` tidak mengenali "1h close" (regex berorientasi menit) | **A — penyimpangan #2** + cacat parser |
| TP | TP1/TP2/TP3 dalam MC; porsi TIDAK pernah ditulis | 25 % / ⅓ sisa / ½ sisa, sisanya moonbag trailing 40 %; setelah TP1 stop dinaikkan (DOG: ke atas harga masuk) | **A — penyimpangan #3** |
| Tanpa TP/SL di rencana | Baku grup: 2× jual 75 %, moonbag 25 %, CL −50 % (sering tidak dieksekusi bila volume hidup) | Sama, berlabel `bawaan_grup`; ditambah thesis stop "volume mati" milik mesin posisi kita (BONKCAT keluar −27 % karenanya) | E + **A — penyimpangan #4 (thesis stop)** |
| "Gas" tanpa zona | = dia sudah beli | BPg paper saja, tidak pernah live | P |
| Pembatalan/edit | "Skip", kartu turun; pesan sering DIEDIT | `deteksiPembatalanBadi`; edit pesan direkam (094) tetapi **rencana ANTRE tidak diperbarui dari edit** | A |
| Kedaluwarsa | tidak ditulis | 24 jam | A |
| Ukuran | "maks 1–2 % pool", ±10 % modal | $20 tetap (perintah pemilik); pagar liq ≥ $10k, impact ≤ 5 % | P |
| Gerbang live | — | Pengaman bencana saja; gerbang v2 ikut-alert DIBEBASKAN sejak 19 Sep 03:1x (sebelumnya memblokir beli DOG) | P |
| Pengisian ganda | — | Klaim atomik ANTRE→MENGISI (insiden DOG 23:25) | perbaikan bug |

## Bukti pertama (paper, n = 1): DOG B
Isi MC $111,7k → TP1 $140k kena (25 %) → stop dinaikkan → tutup +$1,80 (+9 %). Dengan stop "1h close < $95k" dan tanpa menaikkan stop, posisi itu masih terbuka (DOG ±$124k saat tutup). Bukan bukti mana yang lebih baik — hanya menunjukkan penyimpangan #2/#3 mengubah hasil.

## Pilihan untuk pemilik (tidak ada yang diubah sebelum dipilih)
1. **Stop:** (a) tetap sentuhan [sekarang] · (b) ikut mereka: close candle sesuai rencana, dengan `loss_stop` GMGN lebih dalam sebagai pengaman bencana.
2. **Entry:** (a) tetap beli saat masuk zona [sekarang] · (b) tunggu konfirmasi sederhana yang bisa diukur (mis. 2 lilin 5 m tidak membuat low baru).
3. **Porsi TP:** (a) 25 % / ⅓ / ½ + moonbag [sekarang] · (b) baku grup untuk semua rencana: 75 % di TP yang ≈ 2×, sisanya moonbag.
4. **Thesis stop "volume mati" pada posisi BP:** (a) tetap aktif [sekarang] · (b) dimatikan untuk BP (mereka menahan moonbag 2–3 hari).
Saranku (boleh ditolak): uji (b) berdampingan di PAPER dulu untuk butir 1, 2, 4 — tanpa mengubah live — sampai ada ≥ 10 rencana.
