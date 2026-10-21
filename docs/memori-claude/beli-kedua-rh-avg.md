---
name: beli-kedua-rh-avg
description: "26 Sep — \"second buy > first buy\" (artikel coinbiopsy) SALAH di data kita; satu-satunya pola bertahan = RH KOL averaging (beli ke-2 MC ≤1,1×) jual 2×; paper rh_avg2"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-26T10:37:25.743Z
---

26 Sep 2026 backtest 14 hari (kol_alert, pasangan KOL+token beli ≥2× ≤6 j tanpa jual, lilin 5 m, $10, biaya 2 %, 72 j):
- Masuk di beli ke-2 lebih jelek dari beli ke-1 di RH & Solana; "menambah sesudah naik ≥10 %" (contoh artikel) PALING jelek (RH jual-2× −$239 vs −$29).
- Beli ke-1 bersyarat "nanti menambah" = look-ahead, tak bisa ditradingkan.
- Tradable & tahan uji tanpa-2-terbaik: RH, beli ke-2 di MC ≤1,1× beli ke-1 → jual semua 2× = +$80/107 (t2t +$60). Solana pola sama ≈ 0.
- Akumulasi/konfluensi (Solana) semua negatif tanpa 2 terbaik (PAID 150×, e/acc 67×) → strategi lotre.
Terpasang: paper `rh_avg2` (commit bbfae71, pemicuAvg2 di conviction.ts, grup ujiKertas tangga [{x:2,porsi:1}] horizon 3 hari) + `conv_kartu_tahan72` (kartu conviction Solana tahan 72 j). Uji belah waktu rh_avg2 dijalankan 26 Sep sore (/tmp/avgsplit.log).

**Why:** agenda = profit ([[ambisius-persisten]]); satu-satunya kandidat baru yang positif tanpa pemenang terbesar.
**How to apply:** baca paper rh_avg2 sesudah ≥30 posisi tutup; kalau positif & belah waktu positif → usulkan live ke pemilik (pemilik yang menyalakan). Pola skrip riset: skrip tsx di src2/zz-*.ts server via file jalan-*.sh (pkill di baris ssh membunuh ssh sendiri).

BELAH WAKTU (26 Sep sore): rh_avg2 jual-2× di beli ke-2 → 7 hari PERTAMA +$79 (n73, t2t +60) · 7 hari TERAKHIR −$10 (n33, t2t −29). GAGAL di paruh terbaru → edge memudar; paper rh_avg2 tetap jalan murah tapi JANGAN diusulkan live tanpa bukti maju. Per KOL tersebar (picadura +22 terbaik; tanpa dia +46).
