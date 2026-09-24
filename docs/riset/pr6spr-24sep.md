# Mempelajari @pr6spr (Ethan Prosper) — 24 Sep 2026 (perintah pemilik: "cek timeline dia … bagaimana dia bisa profit banyak sekali; pelajari")

Sumber (dibaca langsung, 24 Sep ±15:00–15:30 WIB): thread tersemat 20 Agu "How I turned $200 into multi millions…" (8 post), artikel
23 Sep "The Insider Delusion in Memecoins" (x.com/pr6spr/status/2102619114124562686), beacons.ai/pr6spr → dokumen "Track My Wallet"
(dompet publik `sAdNbe1cKNMDqDsa4npB3TfL62T14uAo2MsUQfLvzLT`, di GMGN berlabel twitter pr6spr), data GMGN web (top trader STAMP & X7,
aktivitas dompet 22 Sep 07:14 – 23 Sep 07:50 UTC, 120 transaksi). Parafrase — bukan salinan.

## Yang dia AJARKAN (thread + artikel)
1. **Narasi + psikologi.** Pantau setiap pair baru yang mulai bervolume, buka tautan tweet-nya, pahami coin-nya secepat mungkin; nilai
   ticker + nama + gambar; pilih yang "terbaik" menurut hivemind (ticker terpendek, gambar paling jelas, coin PERTAMA). Coin yang
   sudah pernah di-deploy lalu gagal biasanya gagal lagi. Butuh jam terbang penuh waktu.
2. **Meme vs proyek.** Meme = atensi/viral. Proyek = atensi + fundamental (kualitas teknologi, kegunaan, pembangun terkenal/VC).
3. **Riset proyek (artikel):** STAMP — dev wallet pernah membuat coin proyek yang tembus jutaan, meta ZEC sedang ATH + launchpad ramai,
   belum ada runner, dev diikuti founder; masuk di MC ±$10K pra-bond, ±5 % port, jual bertahap rata-rata MC $3–4 jt.
   X7 — tiruan beredar seharian, akun asli diikuti orang terpandang (alat: frontrunpro/alphagate), situs dikerjakan ±1 minggu, docs
   punya API; mint diverifikasi lewat `x7pad.com/api/public/token/<mint>.json` SEBELUM CA diumumkan → masuk MC ±$40–50K, naik 3× sebelum
   pengumuman, puncak $3 jt; dia mengaku posisi sisanya roundtrip.
4. **Ukuran & jual.** 3–10 % port per coin (lebih besar hanya bila sangat yakin); di 2× jual 25–50 % untuk mengeluarkan modal, sisanya
   ditahan bila coin bagus.
5. **Distribusi/bundling tidak otomatis buruk;** trader besar memecah beli ke beberapa dompet karena orang ragu bila satu holder > 5–6 %.
6. **Wallet tracking hanya untuk konfluensi & belajar gaya, JANGAN di-copy** ("never works" — sejalan dengan data kita).
7. **Kelompok (FNF) dan menonton streamer** mempercepat belajar; "dua trade menang bukan bukti edge — lihat rugi, biaya, keputusan".

## Yang dia LAKUKAN (dompet publik, 24 jam, 26 token tertutup)
| | |
|---|---|
| menang | **10/26 (38 %)** |
| realisasi total | **+$7.824**, dari itu **X7 +$6.872** (masuk MC $48K, pegang 13 j, jual s.d. MC $430K+) dan PQLN +$1.325 (MC $57K → 3,4× dalam 10 mnt); 24 token lain ≈ −$370 |
| ukuran | $100–900 per coin (±1–7 SOL), beli 1–2× |
| MC masuk | umumnya **$5K–57K** di launchpad pra-bond (Pump.fun, Meteora virtual curve, stonkfun, moonshot) |
| posisi rugi | dijual **0–5 mnt** sesudah beli, rugi $14–293 per coin |
Top trader STAMP & X7 (GMGN): dompet publik STAMP +$48.681, X7 +$3.869; dompet tanpa label `a16ZRR…` STAMP +$20.746, X7 +$38.871 —
jumlah keduanya mendekati klaimnya ($84K/$54K) → MUNGKIN dompet kedua (belum terbukti).

## Pelajaran untuk bot kita (jujur)
- Edge-nya = **banyak taruhan kecil yang dipotong dalam menit + sedikit pemenang besar yang ditahan berjam-jam karena risetnya yakin**.
  Win rate rendah; hasil ditentukan ekor kanan. Rata-rata tanpa pemenang besar ≈ impas/negatif.
- Kita **lebih lambat**: putaran riset 30 mnt, isi paper 45–165 dtk. Masuk pra-bond dalam menit tidak realistis untuk kita sekarang →
  fokus riset pada **proyek** yang runway-nya berjam-jam (X7: CA baru diumumkan beberapa jam kemudian).
- Batas MC $30K dan "MC ≥ 50 % puncak" di gerbang lama membuang zona masuknya → dicabut untuk jalur riset (v3, commit 079fe3b/219161d).
- Tangga exit paper kita (stop −40 %, TP 2× 50 %) tidak punya **potong cepat berbasis waktu** seperti dia (0–5 mnt bila salah). Kandidat
  versi baru (belum dipasang, perlu praregistrasi): "tidak naik dalam N menit → keluar".
