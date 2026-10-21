---
name: penjaga-cryptoiz
description: 21 Okt — fitur 🛡 penjaga harga di server RUSAK (snapshot holder cuma 1×/token → semua top holder = penjaga, sisa 100 %); ringkasan aturan cryptoiz dari 40 tweet
metadata:
  type: project
---
21 Okt 2026: job `penjaga` (src2/belajar/penjaga.ts, migrasi 177, jobIzin) jalan tiap 5 mnt, 484 token dipantau, tapi arus_snapshot hanya 1 snapshot per token → hitungPenjaga menganggap semua holder snapshot pertama "masuk" → 97 token "punya penjaga" dengan sisa 100 % (palsu). Hanya 32 token difoto per 6 jam; COMPUTE GWe3TNg1UPxeaSazxK8U49PDAqXCaX9Jc8zbttFLpump & LUKE Ez7eEs53hQiXgCGmcbhdX5i1jgg2gC3F6MoeosuVpump tak pernah difoto. Sumber snapshot = GMGN (bentrok aturan [[gmgn-hanya-untuk-sinyal]]).

Aturan @cryptoiz_IDN (search from:cryptoiz_IDN penjaga, 9–21 Okt): penjaga = wallet yang menahan saat turun >50 %, kuat minus besar, BERGANTI wallet berkala; koin bangkit dari fase krisis biasanya ≥10 penjaga (contoh 10 penjaga pegang >3 % suplai); ada tier penjaga A/B/S + tier holder $1K/$10K akumulasi; jumlah bot MEV dihitung (tunggu turun); koin <1 hari selalu punya "fase kritis awal" (turun >50 % sesudah lonjakan, penjaga & trader cepat jual sebagian) → hitung sisa penjaga lalu putuskan; alur: status MA50 → akumulasi tier holder → penjaga; target 30–100 %; sinyal otomatis mereka diuji ±22 Okt; sengaja tanpa auto-trade.
