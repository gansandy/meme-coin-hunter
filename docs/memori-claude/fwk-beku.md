---
name: fwk-beku
description: "Varian uji F (ikut trader copyfomo), W (bandarmology), K (meta kucing/anjing) dibekukan oleh user — jangan ubah syarat masuk, exit, atau sumber datanya tanpa persetujuan"
metadata: 
  node_type: memory
  type: feedback
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-03T20:45:45.758Z
---

User (4 Sep 2026 01:30 WIB): "F W K jangan sampai terganggu.. jangan ada yang berubah, itu tadi
hasilnya cukup bagus." Saat itu F 7/7 menang +$123, W +$31 (15 posisi), K −$4 (16 posisi).

**Why:** ketiganya sedang diuji sebagai kandidat aturan tetap; perubahan diam-diam
(mis. menambah 74 wallet turunan runner ke wallet_watch pada 00:25 yang ikut memperluas W)
merusak perbandingan hasil.

**How to apply:** definisi F/W/K terkunci pada versi 3 Sep 23:04 (`dagang/ujiVarian.ts`,
`belajar/alertFomo.ts`): W hanya wallet_watch berlabel Fomo/HOOD/riset + tag GMGN
smart/renowned/kol, tanpa label "runner:"/"pemenang:". Eksperimen baru harus jadi varian
baru (seperti X/R), bukan mengubah F/W/K. Kalau perlu menyentuh ketiganya, tanyakan dulu.
Pengecualian yang DIMINTA user (4 Sep 04:00): daftar W untuk chain BSC ditambah 12 wallet
"lintas-bsc" (wallet Robinhood yang terbukti aktif & untung di BSC via GMGN wallet_stats).
W di Solana/Robinhood tetap versi 23:04.
Lihat [[uji-varian-berjalan]].

**Tambahan 7 Sep 2026 (user, $HEYI pajak 92%):** "jangan masuk token begini, tax max 2 persen masih ok" →
`uji.pajakMaksPct` 2: semua varian uji (bukaPosisiUji) dan live (keamananBuruk + cek segar fetchSecurityOpen
sebelum beli) menolak pajak beli/jual > 2% atau honeypot; data keamanan kosong → diambil dari GMGN saat itu.


**Pengecualian 9 Sep 2026:** aturan perputaran bot (`uji.perputaranBot`, varian kosong = semua) berlaku untuk SEMUA posisi termasuk F/W/K dan inti, atas perintah user ("berlaku untuk semua, masa per varian"). Ini penjaga keselamatan, bukan perubahan logika masuk.
