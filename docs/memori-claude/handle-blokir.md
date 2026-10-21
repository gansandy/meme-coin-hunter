---
name: handle-blokir
description: daftar blokir trader copyfomo (uji.handleBlokir di config server); rodotfun 7 Sep & Rowdy 8 Sep 2026 atas perintah user
metadata:
  type: feedback
---

User (7 Sep 2026): "buang dari semua daftar. wallet sampah ini" untuk rodotfun. Bukti: 56 beli, median beli-tahan
−85% Robinhood, −96% BSC, −23% Solana, −13% Base; 20 posisi paper −$21,90 (10 posisi F4 −$11,86); pemicu HEYI pajak
92%, sponsor −60%, PEG −58%, Penis rug 25 detik setelah masuk. Bukan trader inti, jadi live tidak pernah mengikutinya.

**Why:** trader yang terbukti merugikan harus berhenti memakan slot posisi dan perhatian, bukan sekadar diperingatkan.
**How to apply:** tambahkan handle ke `uji.handleBlokir` (bawaan kode, bukan config server). Efeknya: alert tetap
disimpan untuk riwayat, tapi tidak membuka varian apa pun, walletnya tidak dipantau on-chain (FW) dan tidak dipelajari
lagi; hapus juga barisnya di tabel `fomo_wallet`. Kandidat berikutnya bila terus merugi: ResellCalendar, FullPinkYak,
NachSOL, NotARandomUser. Lihat [[uji-varian-berjalan]].


**Rowdy diblokir 8 Sep 2026 05:30 WIB** (config server, bukan bawaan kode): 37 alert beli sejak 6 Sep, 34 token sarang bot (median 22,9 tx/holder vs 6,9 trader lain), masuk telat (umur median 14 jam), paper F4+F −$70 dari 18 posisi. Sebelumnya sempat dicabut 03:15 karena wallet VC18Z ternyata bukan miliknya; blokir kali ini berdasar alert aslinya. Wallet resminya 0x03ba951f… tetap di fomo_wallet tapi tidak dipantau (handle diblokir). Kandidat berikutnya: Quanterty (pola sama, 21 alert), lordarbiter & Iknowwhyy (belum cukup posisi).
