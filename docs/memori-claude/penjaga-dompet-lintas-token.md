---
name: penjaga-dompet-lintas-token
description: 24 Okt — 41 dompet penjaga hasil riset 51 CA tweet cryptoiz (beli ≤50 % ATH & tahan); job penjaga-dompet Helius WS → ALARM KERUMUNAN; X login di panel browser
metadata:
  type: project
---
24 Okt 2026 (b855e4a): boss minta cari wallet penjaga dari token yang disebut @cryptoiz_IDN. Cara: 51 CA dari 113 tweet (`docs/riset/penjaga-cryptoiz-tweets.md`) → GMGN token_holders + token_traders (profit) → 81 wallet ≥ 4 token → token_trades `&maker=` + lilin 1 jam: jaga = beli ≤ 50 % ATH, tahan = sisa ≥ 50 %. Tier A/B/C/T di `src2/belajar/penjagaDompet.ts`, override kv `penjaga_dompet`. Pemantau `src2/cepat/pantauPenjaga.ts` (Helius WS, terpisah dari jalur cepat QuickNode 100 wallet).
Uji awal /penjaga: XLBL 4 penjaga pegang, ヤギ 5, COMPUTE 6 — jauh di bawah patokan cryptoiz ≥ 10 (daftar kita baru 41 dari ±5000 milik mereka).
**Why:** cryptoiz bilang penjaga berganti wallet → daftar basi; perlu riset ulang dengan CA baru dari tweet mereka.
**How to apply:** X di panel browser Claude sudah login boss (24 Okt); GMGN endpoint `token_trades?maker=` untuk transaksi satu wallet di satu token. Terkait [[penjaga-cryptoiz]].

**Uji jujur 24 Okt (beli 21 dompet A/B, 14 hari, DI LUAR 51 token cryptoiz, 584 token, lilin 1 jam):** puncak 24 j median ×1,50; ≥2× 28 %; ≤0,5× dalam 24 j 42 %; harga akhir median ×0,77. PnL penjaga −$114K dari beli $1,04 jt (tanpa DdM1tyCdoEyoxYYmGMjdf5rRPcpmj3UzZTpE7ScuTf7d −$141K → +$27K), token untung 37 %. Tier A +$32K/$276K (CPLD +$39K), untung 32 %. KERUMUNAN (≥2 penjaga ≤10 mnt, n33): dari beli penjaga ke-2 puncak 24 j med ×1,83, ≥2× 48 %, TAPI ≤0,5× juga 48 %, akhir med ×0,63 → sinyal pompa-lalu-buang: wajib TP cepat, jangan tahan. Klaim cryptoiz = token pilihan pemenang (bias seleksi).

**Koreksi 24 Okt sore (2b7efc0) — boss: "yakin ini wallet yang dia maksud?":** definisi cryptoiz di tweet $DOPE (2110278568286793756): menjaga = harga turun ≥ 40 % SESUDAH wallet beli & masih pegang ≥ 80 %; bukan whale terbesar/dev; tier S/A/C; dilacak walau pindah wallet (klaster). Daftar diganti 76 dompet (S 5, A 16, C 55) dari 53 token (+DOPE 33jENUQnjoitkMFpvNJcSHyLAHFWJuHwT6E3E8CNpump, fone CTPoyCwkjMvoJwU4xvZZqoD8tiYk6yDchySiN5gGpump). Cek silang: fone 10 dompet kita vs 12 di layar tool dia; DOPE 11 vs 21. Tool dia: "Cek Penjaga" — penjaga inti, wallet daftar (foundation/base_accumulator/early_flipper/kol/bot), DIJAGA = ≥ 2 penjaga masih pegang. Uji jujur sebelumnya memakai daftar LAMA (definisi salah) — perlu diulang.

**Video screener cryptoiz (tweet 2113668886868681157, 23 Okt, 480px):** tool menyembunyikan alamat ("Penjaga 1..4"); per snapshot: wallet memegang, pemilik berbeda, % suplai, MC, tier "A/B/C/tanpa tier" + peran (pembangun harga, pengumpul, pembeli cepat jual, lainnya, bot); Riwayat penjaga keluar. Menit 6: GMGN Normie DzMwArmdzPqcqgvyqAmTxy79XdA9NwK9mMteqWLJpump dengan label tracker "foundation"/"other" → cocok saldo SOL: foundation 6.354 SOL = 2snHHreXbpJ7UwZxPe37gnUNf7Wx7wv6UKDSR2JckKuS (sudah tier A kita), other 0,433 SOL = 9H7nQxF1vmrr9fjcE55Y9RoTb1uhKtE7934y8Ww8oijr.
