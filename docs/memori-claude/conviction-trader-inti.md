---
name: conviction-trader-inti
description: "26 Sep — setiap beli trader inti + ResellCalendar/rodotfun = kartu conviction (MASUK/MENAMBAH), perintah pemilik untuk prediksi"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-26T08:53:26.665Z
---

26 Sep 2026 pemilik: "Trader inti 1x beli tetap masukkan. Resell, rodotfun juga.. masukkan ke conviction agar aku bisa prediksi. Kalau dia nambah juga keluar lagi."
Terpasang commit 27bff12: pemicu `inti` di `evaluasiPemicu` (conviction.ts); himpunan = kv trader_inti minus uji.handleBlokir (Rowdy keluar) + config `conviction.kolIkut` [ResellCalendar, rodotfun]; `intiAktif`, `maksKartuIntiPerJam` 30 (terpisah dari 12/jam biasa). Saringan gagal → kartu tetap dikirim dengan baris ⛔. Kartu hanya-inti TIDAK masuk paper conv_kartu/tangga/live CV. Kunci tolak new pair 1 j (dulu 6 j).
Asal: e/acc (ResellCalendar+rodotfun 04:22/04:30 WIB, MC 430k → 20M) ditolak saringan saat umur 16 mnt lalu terkunci 6 j.

**Why:** pemilik ingin memprediksi sendiri dari gerak trader inti, bukan aturan mekanis (lihat [[per-address-varian]], [[handle-blokir]]).
**How to apply:** rodotfun tetap diblokir untuk paper/live F (uji.handleBlokir) — hanya kartu conviction yang memakainya. ±175 beli/hari → pantau apakah kartu terlalu ramai.

Tanya status (commit 177f02a): di grup pipa pesan bertanya yang menyebut token / balas kartu / /tanya <ticker|CA> → belajar/tanyaConviction.ts (hold/sebagian/keluar: on-chain > posisi resmi Fomo > jual teramati). Bot admin grup → menerima semua pesan walau privacy mode ON.

Riset X (commit de55818): antreXRiset conviction hanya bila ≥2 KOL berbeda beli atau total beli ≥3 (config conviction.xRisetMinKol/xRisetMinBeli). "Limit" yang dimaksud pemilik = riset X dikerjakan agen Claude di browser (kuota Claude + akun X), bukan API; API X berbayar (xCari) tetap "tidak".
- 26 Sep malam: kartu 1 KOL → topik 🏆 TOP TIER; 💎 CONVICTION hanya ≥2 KOL/24 j (commit 7f4d37a)
