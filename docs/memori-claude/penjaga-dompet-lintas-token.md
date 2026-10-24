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
