---
name: gaya-trader-besar
description: "27 Sep goal \"profit seperti meme trader besar\" — dompet pemenang pegang berhari-hari; uji semua token: Solana ≥2 KOL/24j MC 100k–1,5M tahan 7 hari +58 % (ekor), RH rugi; paper gaya_besar_7h + evaluator harian"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-26T19:06:38.802Z
---

27 Sep 2026 (/goal boss: "profit seperti para meme trader besar").
- Dompet di ≥3 token pemenang (745; data dompet_pemenang_token 30k baris, 305 token ≥5×): median pegang 30–390 JAM, banyak belum jual (0 %), MC masuk median 65k–700k, modal kecil relatif untung. Bias: hanya token pemenang.
- Uji SEMUA token (kol_alert 21 hari, pertama kali ≥2 KOL/24 j, MC 100k–1,5M, lilin 1 j, $10, biaya 2 %): SOLANA n149 tahan 7 hari +$826 (+55 %), + stop −80 % +$871 (+58 %), 50 %@3× +$391, trailing 60 % −$412, jual 2× −$130; tanpa 5 terbaik −$770 (satu token ≈100× = +$1.024); median −$8. ROBINHOOD n139 rugi semua cara (tahan −50 %). Per minggu (gabungan): +304 / −141 / +32.
- Terpasang: paper `gaya_besar_7h` (commit 456cab3; pemicu di conviction.ts, Solana, tangga x1000 horizon 7 hari, rekening 600/60 slot); scheduled task `evaluator-profit-harian` 07:30 WIB (nilai semua jalur $, matikan kertas rugi ≥25 posisi, lapor boss, tanpa sentuh live).

**Why:** exit kita (TP 2×, trailing) memotong sumber untung trader besar = pegang ekor; copy mekanis lain gagal.
**How to apply:** jangan usulkan live sebelum ≥ 3–4 minggu maju positif (pola ekor butuh sampel besar); RH jangan pakai pola ini; ukuran kecil & banyak posisi (±50 serentak) bila kelak live.

Uji lanjutan 27 Sep: (a) ciri Solana (MC, umur, $ KOL, trader inti, jam WIB) — TIDAK ada yang tahan tanpa 2 terbaik; 11/149 (7 %) ≥10×, banyak masih 9–105× di hari 7. (b) sumber degentape (≥2 wallet terlacak/24 j, MC 100k–1,5M, 7 hari terakhir, n305): tahan 7 hari −18 %, ≥10× hanya 3,3 % → pola ekor TIDAK muncul di sumber lain/minggu terbaru. Kesimpulan: gaya trader besar = portofolio ekor; bukti belum kokoh → tunggu paper maju gaya_besar_7h ≥3–4 minggu.
