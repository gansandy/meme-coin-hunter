---
name: copyfomo-ca-kuota
description: copyfomo menulis alamat token KUOTA saat pasangan dagang bukan native/stable; 4,8% alert, 14 posisi salah token
metadata:
  type: project
---

Bila pasangan dagang di alert copyfomo memakai token meme lain sebagai kuota (BABYBREW/BREW, TEST/Sue, Fork/FLORK,
Stonks/QQQB, PIKA/ASH), alamat kontrak di dasar pesan adalah token KUOTA, bukan token yang dibeli. Terverifikasi dari
pesan mentah 7 Sep 2026. Skala: 224 dari 4.691 alert lima hari (4,8%), 14 posisi paper terbuka pada token yang salah,
dan MCAP di alert milik token lain sehingga saringan MCAP bisa terlewati (TEST MC $10rb padahal CA = Sue MC $4,8jt).

**Why:** alamat token yang dibeli TIDAK ADA di pesan, jadi alert semacam itu tidak bisa dipakai, hanya bisa ditolak.
**How to apply:** penjaga di `prosesAlertFomo` menolak alert bila simbol token di CA sama dengan sisi kuota pasangan dan
beda dari simbol alert (kv `ca_kuota_<ca>` untuk notifikasi sekali). Jangan longgarkan jadi "simbol beda" saja: token
bisa ganti nama. Lihat [[fw-verifikasi-beli]] dan [[live-gmgn]].
