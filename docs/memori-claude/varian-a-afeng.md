---
name: varian-a-afeng
description: Varian A (paper, BSC) pengikut wallet afeng — dibangun 10 Sep 2026 atas permintaan user; TP bertahap 30/30/20, moonbag 20%, ikut keluar saat afeng jual, $2,50/posisi
metadata:
  type: project
---

Varian **A** aktif di server sejak 10 Sep 2026, PAPER SAJA (tidak ada di `gmgnTrade.varianChain`, jadi tidak dicerminkan live). Config `uji.afeng`.

Aturan: masuk saat afeng (0xbf004bff…4903) membeli ≥$100 di BSC, terdeteksi lewat daftar pantau `pantauWalletFomo` yang sama (nol panggilan RPC tambahan). Modal $2,50. TP bertahap 30% di +40%, 30% di +100%, 20% di +200% (jualPorsi = bagian dari SISA: 0,30 / 0,4286 / 0,50), menyisakan **moonbag 20%** dengan trailing 40% dari puncak. SL −20%, time stop 30 menit, maks 4 posisi terbuka dan 12 per hari.

**Ikut keluar saat dia jual**: dibaca dari `mikro_wallet` (pengumpul mikro sudah jalan untuk token yang kita pegang) — tanpa RPC tambahan, latensi ≤60 dtk. Menutup 100% termasuk moonbag.

**Why:** user ingin membuktikan sendiri apakah mengikuti afeng menguntungkan. Analisis 10 Sep menyimpulkan data lama TIDAK punya daya untuk menjawab (daya deteksi minimum 19,7 pp).

**How to apply:** angka TP/SL berasal dari simulasi 106 token; uji belah dua memberi −5,8% vs +13,0%, jadi JANGAN perlakukan sebagai terbukti. Butuh ~150 posisi sebelum layak dinilai. Terkait [[afeng-wallet-bsc]], [[biaya-bsc-vs-solana]].
