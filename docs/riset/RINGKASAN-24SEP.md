# Ringkasan riset PM — 24 Sep 2026 (02:45–05:00 WIB)

## Yang terbukti TIDAK menguntungkan untuk bot kita (sudah dipotong biaya)
| Cara | Hasil per transaksi | Kenapa |
|---|---|---|
| Ikut beli wallet top GMGN (copy trade) | median −17 % (jeda 2 dtk), bahkan jeda 0 dtk −13 % | mereka masuk paling awal; kita beli di atas, jual di bawah |
| Kawanan wallet (≥ 2 wallet beli token sama) | −1 … −9 % | makin ramai wallet kita masuk → makin sering jadi pucuk |
| Scalping tingkat menit (grid tunggu/masuk) | terbaik −3 % | tidak ada keunggulan; biaya yang membuat rugi |
| Kartu Early | −7 … −23 % | token mikro, mayoritas mati dalam 1 jam |
| Beli pertama KOL | −35 … −43 % | KOL mendarat di puncak lokal |
| Konfluensi KOL, beli LANGSUNG | −10 … −18 % | sama |

## Kandidat (masih uji kertas, BELUM bukti)
**S50 — tunggu harga jatuh setelah konfluensi KOL.** Saat KOL copyfomo ke-2 membeli token yang sama dalam 24 jam, bot TIDAK ikut beli;
bot menunggu harga turun ke ≤ 50 % harga saat sinyal, lalu beli, jual di 1,5×, maksimal 7 hari, tanpa SL.
| Data lama | S50 | beli langsung (kontrol) |
|---|---|---|
| copyfomo Solana 3–23 Sep (n136) | +31 % | −11 % |
| wallet on-chain KOL copyfomo 60 hari (n137) | +22 % | −12 % |
| copyfomo BSC (n58) | +10 % | −18 % |
| copyfomo Robinhood (n167) | +9 % | −10 % |
| wallet "KOL" papan GMGN (n527) | 0 % | −15 % |
Tiga dari empat periode dua-mingguan positif. Karena banyak kombinasi diuji, hasil lama bisa kebetulan → dibuktikan dengan uji kertas BEKU:
- **conv_s50** (utama), **conv_d70** (varian: patokan puncak, −70 %), **conv_k15** (kontrol: beli langsung), **conv_f** & **conv_a** (KOL averaging & pembanding).
- Rekening kertas $50, $5/posisi, maks 10 posisi, berhenti bila rugi $25. Harga masuk/keluar dari quote Jupiter nyata.
- Jadwal: cek kualitas data sampai 27 Sep, uji sampai 11 Okt, hasil final 18 Okt. Aturan tidak diubah di tengah jalan.
- Lihat kapan saja: `/ujikertas` di bot.

## Biaya = tuas terbesar
Quote Jupiter: rugi putaran $5 hanya 1–3,4 %, biaya jaringan ≈ $0,001 per transaksi (GMGN: fee bot 1 %/sisi + ±$0,08/tx).
Lewat Jupiter hasil naik ±10 poin. Syarat live lewat Jupiter: wallet Solana baru yang DIBUAT PEMILIK, kunci dimasukkan pemilik sendiri.

## Perbaikan bot hari ini
- Jalur cepat Helius: 4 wallet "banjir" (±300 notifikasi/dtk) membuang deteksi wallet lain → penahan banjir, harga dari struk, jeda ±1,6 dtk.
- Query buku call memblokir bot 98 dtk sekali jalan → ±70 ms (kartu Conviction/Early tidak lagi tertahan).
- WA Moonchad: admin yang benar "noid" (bukan noin); pesan sementara/view-once kini terbaca.

## Info untuk trading manual (statistik, bukan saran)
Kartu Conviction pemicu konfluensi 👥: beli saat kartu muncul rata-rata negatif; menunggu harga turun separuh jauh lebih baik di data lama.
Pemicu averaging 📉 (F) lebih baik dari beli pertama KOL tetapi di luar sampel ≈ impas.

## Tambahan 05:12 — riwayat AWSnum topik GMGN 🎯 (1.512 sinyal dibaca lewat sesi pengguna; sampel 400 token unik, 20–23 Sep)
Lilin 1 dtk 15 mnt pertama, lalu 1 mnt & 15 mnt; biaya Jupiter; masuk +3 dtk di high detik itu.
| aturan | avg | median | menang |
|---|---|---|---|
| paper sekarang: TP modal 2× (50 %) + moonbag 14×, tanpa SL | −30 % | −82 % | 36 % |
| moonbag 6× (gaya WA) | −26 % | −82 % | 36 % |
| jual semua 2× | −19 … −21 % | −82 % | 35 % |
| S50 / D70 (tunggu jatuh, jual 1,5×) | −20 % | −43 … −32 % | 28–29 % |
Puncak sesudah masuk: median 1,59×; ≥2× 36 %, ≥6× 8 %, ≥14× 3 %. Semua aturan rugi — token mikro baru mati, bukan sekadar koreksi.
Paper awsnum tetap berjalan (permintaan pemilik) dengan ekspektasi negatif.
