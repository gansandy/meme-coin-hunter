# Prompt "bot trading AI" @waveking1314 (tweet 26 Okt 2026, 93K view) — dibaca 27 Okt
Sumber: https://x.com/waveking1314/status/2114577598068187198 (gambar prompt XML, bahasa Mandarin; ringkasan, bukan salinan).
- Peran: asisten membangun BOT PENGINGAT (bukan eksekutor): hanya "memantau & menghitung", buka posisi selalu keputusan manusia.
- Wawancara dulu → `交易档案.md` (profil: pengalaman, periode, rugi maks/transaksi, modal, long/dua arah, jam bisa lihat HP).
- Data: K-line publik Binance (tanpa API key) + berita X/web Grok; data tak terverifikasi ditandai, dilarang mengarang.
- Pantau BTC/ETH; 4h = arah (harga > EMA50 & EMA20 > EMA50 = naik; berbelit = range → hanya dicatat), 1h = entry; sinyal melawan 4h dibuang.
- Entry 1h, minimal 2 dari 4: pantul zona EMA20/50 + candle balik; tembus high/low lalu retest; RSI(14) keluar jenuh + divergensi; volume > 1,5× rata-rata 20 candle.
- SL di luar swing + 0,5×ATR(14); target 1R/2R/3R; resistance < 1,5R → turun jadi "pantau".
- Ukuran posisi = modal × risiko% (default 1 %) ÷ (entry − SL); cek harga likuidasi di luar SL.
- Risiko: maks 2 sinyal terbuka; 2 rugi beruntun → jeda 12 jam; rugi harian 3R → stop; ±1 jam sekitar CPI/FOMC tanpa sinyal baru.
- Format alert ≤10 baris: aset|arah|periode → pemicu → zona entry → SL → 1R/2R/3R → ukuran → kekuatan A/B/C → komentar → syarat batal.
- Larangan: tanpa hak order; tidak janji untung; tidak paksa sinyal tanpa data; tidak longgarkan aturan karena didesak; TIDAK ubah parameter sesudah 1 kali rugi.
- Jurnal `交易日志.md`: sinyal diambil/tidak + hasil; sinyal yang TIDAK diambil tetap dicatat kelanjutannya untuk menguji aturan.
- Review harian 09:00 + rangkuman tiap 20 sinyal; ubah parameter berdasar data kumulatif, keputusan manusia.
- Urutan bangun: data → indikator → sinyal → risiko → push → jurnal → review; tiap tahap uji + replay histori; lalu tugas cloud 24 jam.
Catatan untuk kita: untuk BTC/ETH (pasar likuid), bukan meme; pola kerja (jurnal sinyal termasuk yang tak diambil, R, jeda setelah rugi beruntun, larangan ubah parameter karena 1 rugi) cocok dengan aturan boss "untung 2 periode / anti-overfit".
