---
name: afeng-wallet-bsc
description: afeng 0xbf004bff64725914ee36d03b87d6965b0ced4903 (BSC) — sniper peluncuran, 84% bundler; data kita TIDAK cukup untuk menyimpulkan mengikuti dia untung atau rugi
metadata:
  type: reference
---

Dianalisis 10 Sep 2026 (9 sudut + 3 penyangkal, hanya baca DB). Sniper peluncuran: median masuk 0,9 mnt setelah pool dibuat, 75% <5 mnt, median pegang 3 mnt on-chain. #14 tersibuk dari 27.621 wallet BSC, tapi #205 menurut untung. Tag: wash_trader 100%, bundler 84%. Sudah diblokir dua kali oleh sistem kita (wallet_watch aktif=0; filter bundler/wash di `ujiVarian.ts` sejak 5 Sep).

Profit GMGN $157.722 tidak dapat dipercaya: 34% belum realisasi, 51% dari satu token (Sue), wallet_play hanya merekam 26% aktivitas on-chain dan hanya saat trader menonjol. wallet_stats mencatat 218 token, 9 menang, 21 rug.

**Why:** hasil paper kita di token dia (n=109, +$8,28/$100) vs token BSC lain (n=438, +$7,16/$100) TIDAK konklusif — daya deteksi minimum 19,7 pp. Subset bersih look-ahead (74 posisi, sinyal ada sebelum entry) justru +13,43% vs +6,12%.

**How to apply:** jangan mengklaim "sudah diuji dan gagal" dari sampel ratusan posisi; hitung dulu daya deteksinya. Selalu saring look-ahead (`wallet_play.first_seen <= opened_at`) sebelum membandingkan. Terkait [[biaya-bsc-vs-solana]], [[riset-beli-kecil]].
