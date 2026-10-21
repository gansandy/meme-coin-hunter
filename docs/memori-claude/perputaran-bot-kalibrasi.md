---
name: perputaran-bot-kalibrasi
description: Aturan perputaran bot (uji.perputaranBot) dikalibrasi 9 Sep 2026 — holder ditaksir on-chain, pembeli baru dikecualikan, syarat ketiga konsentrasi 50 wallet tersibuk ≥45%; ELEPHANT/TOPBLAST ternyata kerumunan nyata
metadata:
  type: project
---

Aturan jual-semua "perputaran bot" berlaku untuk SEMUA posisi (varian kosong). Tiga syarat: untung ≥20%, (tx ulang per 100 holder/mnt ≥20 ATAU volume/likuiditas per menit ≥50%), DAN 50 wallet tersibuk menguasai ≥45% transaksi (`konsentrasiTop50Pct`).

**Why:** 9 Sep TOPBLAST dijual di +45% sebagai "bot" padahal holder luar basi (237 vs GMGN 2.740) dan 4.565 wallet nyata; 50 wallet tersibuk hanya 19%. Kalibrasi: bot sungguhan GME20 56%, MONEROCHAN 54%; kerumunan nyata TOPBLAST 19%, ELEPHANT 17%, COMPUTE 17%, O1BOT 15%. Rasio tx/wallet-unik TIDAK memisahkan.

**How to apply:** jangan sebut token "bot" hanya dari tx/holder; cek konsentrasi wallet di mikro_wallet dulu. holder_count di tokens bisa basi berjam-jam — pakai taksiran on-chain (holder awal + pembeli_baru kumulatif). Terkait [[fwk-beku]], [[live-gmgn]].
