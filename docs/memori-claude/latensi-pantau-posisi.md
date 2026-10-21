---
name: latensi-pantau-posisi
description: Hasil paper sebelum 4 Sep 2026 14:40 WIB terdistorsi — pantauan posisi memakan 6–10 menit per putaran sehingga TP/SL terlaksana 3–73 menit terlambat; sudah diperbaiki (candle ke loop latar)
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-04T07:35:32.146Z
---

Sampai 4 Sep 2026 ~14:45 WIB, `monitorTick` menarik candle & top-traders di dalam loop per
posisi; dengan 24–50 posisi terbuka satu putaran 6–10 menit walau interval 20 dtk. Terukur:
12 jual TP terakhir telat 3–73 mnt (F #589 $MEME: target +30% → terjual 17,6×, +$335 dari $21).
Perbaikan: loop latar `latarCandle` + cache kv `candle_cache_<pos>`; `processPosition` tanpa
jaringan (lihat docs/ARSITEKTUR-V2.md "LATENSI PANTAUAN POSISI").

**Why:** PnL paper F/W/semua varian sebelum waktu itu menggelembung di pasar naik (jual telat di
harga lebih tinggi) dan SL telat di pasar turun — jangan dipakai mentah untuk memilih varian
atau menaikkan TP. Live mencerminkan jual paper, jadi latensi ini juga mengenai live.
**How to apply:** saat menilai hasil varian, pisahkan posisi yang dibuka setelah 4 Sep 14:45
(`opened_at` > 1788507900000) dari sebelumnya; cek log "Pantauan posisi lambat" bila putaran
> 10 dtk. Lihat [[uji-varian-berjalan]], [[fwk-beku]], [[live-gmgn]].

Tambahan 4 Sep 15:58: token tanpa pair DexScreener (mis. gmgn:pons_v2 di Robinhood) harganya beku
(W3 $UPTOOMUCH −70% terbaca −1%). Sejak itu harga cadangan dari close candle GMGN (45 dtk) dan
posisi tidak dibuka tanpa sumber harga hidup. Saat menilai posisi lama: cek `pair_address` NULL.
