---
name: konfluensi-sinyal-keluar
description: 13 Sep 2026 kartu KONFLUENSI (alpha grup & copyfomo) masuk penerima sinyal + kartu 🔴 KELUAR saat pemegang jual; batas data jual grup fomomulti
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-13T18:28:30.159Z
---

User ambil $CATS (Solana) manual dan profit dari kartu 🧲 KONFLUENSI ALPHA (grup fomomulti, 3 wallet beli token umur 1 mnt,
22:55 WIB) — 7 mnt sebelum alert picadura yang membuka F4S. Kartu itu dulu hanya ke chat utama (notify).

**Terpasang 13–14 Sep 2026:**
- `thesisKol.ts cekKonfluensiAlpha` dan `alertFomo.ts` KONFLUENSI copyfomo → juga `notifySinyal`.
- `thesisKol.ts cekKeluarKonfluensi` (job thesis-kol 60 dtk): token berkartu konfluensi ≤1 jam (14 Sep user: "kalau sudah 1 jam ga usah dilapor, biar ga pusing"; awalnya 24 jam) (kv `konfluensi_alpha_<ca>` /
  `konfluensi_<ca lower>`) → jual dari kol_alert, wb_tape SELL, rh_tape sell oleh PEMEGANG (disebut di kartu, atau beli ≤48 jam)
  → kartu 🔴 KELUAR ke sinyal + utama; rem 6 jam per (CA, handle); kursor kv `konf_keluar_kursor`. Uji: uji-thesis [3b].

- 14 Sep: kartu KONFLUENSI ALPHA memberi label per caller dari `hitungRekamCallerAlpha` (kv `alpha_caller_rekam`, hitung ulang 60 mnt):
  ✅ GOOD CALLER = ≥5 CA ternilai & (≥50 % ≥1,8× atau ≥33 % ≥3× dari harga saat post, 24 jam); ❌ lemah = ≥8 ternilai & <25 %;
  ⚪ rata-rata; ❔ belum terbukti; 🔎penemu = post di menit pertama; baris "⭐ Good caller ikut". Populasi 14 hari: 36 % / 19 %.
  Contoh 14 Sep: fomo 940 75 %/8, b1gbicep 50 %/4 (belum ≥5), koyla_sol 40 % tapi 33 % ≥3× → good.

**Batas data (penting saat user bertanya "kok caller X jual tidak dikabari"):** fomomulti hanya memposting "N wallets purchased",
tidak ada pesan jual; 228 dari 461 caller 7 hari anonim ("fomo 2163"), tak ada alamat di fomo_wallet; hanya 5 ada di copyfomo,
19 di whobought, 19 di rh_tape. Jadi KELUAR untuk konfluensi alpha umumnya berasal dari trader terpantau lain, bukan wallet grup.

**Volume (perkiraan 24 jam dari data server):** ±152 kartu konfluensi + ±83 kartu KELUAR (47 token) per hari ke penerima sinyal
≈ 10 kartu/jam. Kalau user mengeluh ramai: saring ≥3 caller, chain tertentu, atau mcap maks — ini saringan PESAN, bukan aturan
dagang (lihat [[jangan-tambah-aturan-dulu]]), tetap tanyakan dulu.

Catatan server: nama file log = tanggal bot START (mis. hunter-2026-09-12.log dipakai sampai restart), bukan tanggal hari ini —
pakai `ls -t data/logs/hunter-*.log | head -1`. Laporan harian 21:00 gagal kirim 12 & 13 Sep ("message is too long") — belum diperbaiki.
