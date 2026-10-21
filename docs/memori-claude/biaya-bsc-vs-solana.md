---
name: biaya-bsc-vs-solana
description: Model biaya paper dikalibrasi Solana ($0,207/tx) padahal gas BSC nyata cuma $0,0139/tx — 15x terlalu mahal; posisi kecil di BSC sebenarnya murah
metadata:
  type: project
---

Diukur 10 Sep 2026 dari 14 transaksi live BSC kita sendiri: gas median **$0,0139 per transaksi** (p90 $0,0237), ~3 transaksi per posisi. Model biaya paper (`src2/dagang/biaya.ts`, `eksekutorPaper.ts`) memakai biaya tetap $0,207/tx = priority fee + Jito tip + sewa ATA, angka Solana/pump.fun. Akibatnya biaya BSC dilebihkan ~15x.

Biaya pulang-pergi BSC nyata: $5 → 6,94%, $21 → ~6,9%, $30 → 7,21% (price impact menghukum posisi besar). Jadi di BSC posisi kecil TIDAK lebih mahal.

**Why:** menentukan apakah uji posisi kecil layak, dan membuat simulasi tidak pesimis palsu. Juga: hasil paper SUDAH bersih biaya (fee dibebankan di eksekutorPaper) — jangan kurangi biaya lagi di atas ROI paper (penghitungan ganda).

**How to apply:** butuh biaya tetap per-chain sebelum uji ukuran kecil apa pun. Gerbang `estimasiBiayaPulangPergi` TIDAK dipanggil di jalur varian uji (`ujiVarian.ts`), jadi jangan mengandalkannya sebagai pengaman. Terkait [[live-gmgn]].
