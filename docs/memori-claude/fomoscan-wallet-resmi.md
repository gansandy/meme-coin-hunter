---
name: fomoscan-wallet-resmi
description: alamat wallet resmi trader Fomo diambil dari fomoscan.sh (publik, tanpa login) dan diverifikasi on-chain; aturan kepercayaan wallet FW diketatkan 8 Sep 2026
metadata:
  type: project
---

Copyfomo tidak pernah memberi tx hash/wallet (dicek entitas+tombol pesan 8 Sep 2026). API resmi prod-api.fomo.family/v2/users/<handle>
butuh login (431 unauthorized) → tidak dipakai. Sumber yang dipakai: **https://fomoscan.sh/<handle>** (halaman publik, tanpa
skrip luar; EVM = satu alamat untuk Robinhood/BSC/Base, SOL terpisah). Verifikasi on-chain 8 Sep: Binkieee 6/6 alert cocok,
inyourwalls 7/7, picadura 4/5, frankdegods 3/6 (pakai beberapa wallet). 32 handle diimpor ke `fomo_wallet` dengan bukti
`verifikasi:"fomoscan"` (skrip `src2/alat/impor-fomoscan.cjs`, data /tmp/fomoscan-import.json). Belum ada: chubbi230,
loganlim_x, lp1111 (halaman kosong). Alamat SOL belum diverifikasi & belum dipakai (tidak ada pemantau Solana).

Aturan kepercayaan `walletFomoTerpercaya` (src2/db/fomoWallet.ts) sekarang: bukti fomoscan, ATAU ≥2 bukti on-chain
terpisah (ukuran 0,7–1,3× alert, 0–3 mnt sebelum alert). Satu kebetulan / hits tidak cukup. Wallet busuk:
`fomoWallet.walletBlokir` (0xfd70ec56… flipper VC18Z). Handle blokir: `uji.handleBlokir` (rodotfun).

**Why:** pemetaan tebak-tebakan pernah memetakan bot penyemprot ke frankdegods (0xe990…) dan flipper ke Rowdy → FW/FF masuk di puncak.
**How to apply:** trader baru → ambil alamat dari fomoscan.sh dulu, verifikasi 3–5 alert dengan Transfer log (blok via
timestamp, bukan perkiraan; RPC publik Robinhood menantang IP server bila burst → pakai Alchemy pelan atau jeda).
Alat pihak ketiga lain (fomoguard, fomosignal, fomotags) = ekstensi browser → jangan dipasang. Lihat [[fw-verifikasi-beli]], [[handle-blokir]].

**12 Sep 2026 — hit rate ON-CHAIN alamat KOL fomoscan (fomo_wallet 417 RH/114 BSC, fomo_wallet_tx 14 hari 29.717 baris, 5.413 beli
terverifikasi; skrip scratchpad cek-fomo-wallet.cjs).** W TIDAK memakai alamat ini (W = GMGN smart-bsc 682 + runner wallet 243;
irisan dengan fomo_wallet hanya 35). Temuan: handle yang TIDAK diliput copyfomo (0 alert) tapi kuat on-chain: **fibs** 26 token
≥1,8× 73 % (≥2× 62 %, rata $148/beli), songz 6 tok 67 %, fmpumpguy 5 tok 60 %, ineedtowin 5 tok 60 % ($1.399/beli), DipWheeler 7 tok
57 %. Pembanding inti di harga alert 54 %. Diliput copyfomo tapi bukan inti: SolSwizzle 50 % (107 tok), sadcrissy 48 % (210).
Jejak on-chain inti: picadura BSC 90 %/RH 61 %, Binkieee BSC 66 %, frankdegods BSC 61 %; quanterty RH hanya 27 % dari 126 beli
(spray) padahal lewat alert +385 % → copyfomo menyaring beli besar/pertama → jalur alert lebih baik untuk trader spray.
**Ide belum dibangun:** FW terpilih — buka posisi on-chain hanya untuk whitelist handle (fibs dkk) dengan syarat beli pertama & ukuran
minimal (config fomoWallet.handleFwTerpilih); FW umum tetap mati. Butuh persetujuan user.

**17 Sep 2026 — sumber ketiga: trenches.** circletrenches.com (Arc) & bsctrenches.com (BSC) `/api/traders` memberi 147 handle→alamat EVM yang sama persis di kedua chain; diimpor ke `fomo_wallet` dengan bukti `verifikasi:"trenches"` (alat/impor-trenches.ts) — sengaja BUKAN "fomoscan"/"rhtrenches", jadi identitas saja dan tidak pernah memicu FW/FF.
Konsistensi tinggi: **146 dari 147 alamat SAMA dengan fomoscan/rhtrenches, 0 beda** → sumber ini boleh dipercaya untuk identitas. Hasil: Arc +147 baris, BSC +118 (29 sudah ada); Elit Global 49/277 dan handle inti 31/36 kini punya alamat Arc (sebelumnya 0). Lihat [[rhtrenches-api]], docs/riset/trenches-arc-bsc.md.
