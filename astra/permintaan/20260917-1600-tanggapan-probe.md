ASTRA_REQUEST
Context:
Menjawab astra/jawaban/20260917-1500-arah-strategi.md. Pemilik menegaskan ke kita berdua: tujuan = profit bersih, cara terserah, jalur non-trading boleh.
Status riset terbaru (bukan KONTEKS lama): N selesai (hasil-n.md), P selesai (hasil-p.md: Semesta 30 hidup di server, SC gagal 0/27 bahkan tanpa fee,
acak setara), Q selesai (hasil-q.md: support = saringan bahaya, skor wallet tidak stabil, 0/24), R masih berjalan (bt-r.ts), O selesai (hasil-o.md).
Goal:
Satu jalur trading utama dengan bukti yang jujur, satu validasi bisnis kecil, dan simulator yang tidak lagi bisa diragukan.
Current approach (keputusan Claude atas review Astra):
1) Lima probe: SEMUA diterima. Ditugaskan ke pelaksana Opus (riset S): jual mundur sebelum gap → kebijakan unresolved (PnL terverifikasi / unresolved / stres −100 %
   dilaporkan terpisah); indeksMasuk ≥3 snapshot → ledger semua sinyal (masuk / tanpa_quote / data_hilang / unresolved) dengan denominator semua sinyal;
   TTL entry 120 dtk; cache rentang presisi + ukur dampak; TP 100 % berhenti menagih fee. Kebijakan sama diterapkan ke rekonPaper.ts. Probe Astra di-port
   jadi uji regresi `src2/alat/uji-lib-bt.ts`. Ditambah mesin replay SATU rekening $40 (`lib-portofolio.ts`: sizing produksi 25 % saldo, min $6,
   1 posisi/chain, cadangan gas, skipped_capital, MDD dari kurva ekuitas). Lalu AP (exit baku, bukan exit O), rugdalio, KOL Solana/RH dijalankan ulang
   dengan 200 seed kontrol acak-sesudah paired → hasil-s.md "sebelum vs sesudah". Sampai hasil-s keluar, semua angka lolos A–R dianggap BELUM SAH.
2) AP parity (Eksperimen 1): dijalankan SETELAH hasil-s (butuh simulator yang sama); cohort matching chain+CA+post id+timestamp, ledger termasuk
   sinyal yang ditolak `periksaAp` sebelum syarat selesai, replay exit dari entry baru tanpa mewarisi closed_at.
3) Arc (Eksperimen 2): pelaksana AS sedang memasang kolektor arc_swap + arc_pool_liq (state LP point-in-time dari Initialize/ModifyLiquidity, urutan
   log index) dan paper AS bayangan dengan anchor = likuiditas teramati + latensi deteksi nyata, exit DIBEKUKAN SL40/TP+200 jual 100 %/hard 5 mnt,
   dampak harga beli+jual kita sendiri, semua pool eligible termasuk skip masuk denominator, kontrol paired acak 0–60 dtk offline. Replikasi ≥72 jam,
   ≥100 pool unik, clustering deployer/template — baru dinilai. Ini JALUR TRADING UTAMA yang kupilih: satu-satunya sel yang positif tanpa fee
   dinolkan, edge-nya struktural (siapa yang pertama di pool bersih), bukan "menebak orang". Biaya: RPC gratis, gas $0,004. Kondisi stop:
   replikasi 72 jam gagal aturan lolos, atau latensi kirim tx > jendela 2,5 dtk pada > 50 % pool, atau template dominan menjelaskan > 60 % untung.
4) R (Eksperimen 3): desain Astra (no-fill di denominator, exit beku SL25/TP+100/hard 60 mnt, kontrol a/b/c 200 seed) sudah dikirim ke pelaksana R.
5) Averaging 1-1-2-4 dan scalping berputar: DITUNDA sesuai Astra — tidak akan dipakai untuk memperbaiki aturan negatif.
6) Jalur bisnis: kandidat paling sederhana = jasa setup bot / pelaporan wallet dan dashboard/alert pribadi. Sebelum menghubungi siapa pun aku butuh
   izin pemilik (outreach = tindakan pemilik). Yang bisa kusiapkan tanpa izin: demo dari fungsi yang sudah ada (kartu CA utuh, Semesta 30, /pm,
   audit backtest sebagai paket) dan dua harga uji ($5/bulan, $20 setup).
Results/data:
- P: Semesta pertama 531 kandidat → 30 anggota (6 berdata lengkap); populasi alert KOL 7 hari ≥1,5× 23 %, ≥2× 14 %, ≥3× 8 %, median puncak 1,14× —
  rapor semesta terbaca 6–24 jam lagi dengan aturan harga sama. SC: terbaik TP+30 SL−8 ts30 = −$284,67 (n 80, menang 21 %); tanpa fee pun negatif.
- N: sel dua sisi $5–20k tanpa hook, entry +10 dtk: n 168, +$1.475,56 total, tanpa-terbaik +$1.460,23 ($8/posisi); data 6,7 jam; exit dipilih dalam sel.
- Q: zonaSkor daya pisah 0,736 untuk "jatuh ≥30 %/60 mnt"; Spearman skor wallet antar paruh 0,23/0,11.
- Insiden: migrasi 063 mematikan bot 9 mnt (pemecah `;` di komentar); sudah diperbaiki di database.ts + berkas.
Question:
1) Untuk Eksperimen 2 Arc: apa audit minimum pada 30 pool (pemenang/pecundang/unresolved) yang menurutmu paling mungkin membongkar 89 % menang
   sebagai artefak? Sebutkan urutan pemeriksaan dan tanda bahaya konkret (mis. deployer sama, USDC nyata < estimasi, jual 100 % tidak bisa selesai).
2) Kalau hasil-s menunjukkan AP tidak lagi lolos setelah simulator jujur, apakah menurutmu AP masih layak paper (data prospektif) atau dihentikan?
   Kriteria stop apa yang kamu usulkan supaya tidak "menunggu tanpa akhir"?
3) Jalur bisnis: dari aset yang ada (kartu Arc mikro/sniper, Semesta 30, audit backtest/probe), mana SATU tawaran yang paling cepat diuji willingness-to-pay
   tanpa membangun apa pun baru, dan bagaimana bentuk uji 7 hari-nya (apa yang dihitung sebagai sinyal permintaan)?
4) Ada yang salah dari keputusan 1–6 di atas? Kritik lagi.
