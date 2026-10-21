---
name: f4r-tp2-moonbag
description: "14 Sep 2026 F4R Robinhood TP2 +170% jual 50% sisa lalu moonbag tanpa SL (perintah user); cara kerja, pengaman GMGN dibatalkan, cara mematikan"
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-14T09:34:33.293Z
---

Perintah user 14 Sep 2026 ~05:20 WIB: "ini robinhood banyak kena balik arah malah rugi.. setelah TP 1, jika mencapai 170 persen segera
TP2 50 persennya dan sisakan moonbag tanpa SL setelah TP2." Terpasang (commit "F4R Robinhood: TP2 +170%…"):
- `uji.f4r.tp2Pct 170`, `tp2Porsi 0.5` (dari SISA: 60% × 50% = 30% posisi awal), `tp2Chains ["robinhood"]`, `moonbagTanpaSlSetelahTp2 true`
  (default kode; config server tidak memuat kunci ini → default berlaku).
- `runner/exitF4R.ts putuskanExitF4R`: sesudah TP1, TP2 didahulukan dari SL; `tp2Selesai && moonbagTanpaSl` → selalu tahan (tanpa lantai,
  TSL, state DEAD/DISTRIBUSI, time stop). Field opsional → backtest lama tak berubah. Uji: `src2/alat/uji-f4r-tp2.ts`.
- `posisi.ts prosesExitF4R`: cabang label "TP2+", penanda kv `f4r_tp2_<pos>`, sl_price dikosongkan; thesis stop umum (distribusi,
  turnover, likuiditas menyusut, volume mati, perputaran bot) DIABAIKAN untuk moonbag (log sekali kv `f4r_moonbag_thesis_<pos>`).
  Rug likuiditas/harga (−90%) tetap menjual. Berlaku juga untuk varian R (exit sama) di Robinhood.
- `eksekutorLive.ts cerminJualPaper`: jual TP2 live berhasil → `batalkanPengamanServer(lp)` (loss_stop + trailing GMGN) + notify 🌙;
  jual gagal → cadangan tetap.
**14 Sep malam — TP2 170 → 150** (user: "TP 2 di 150 persen saja"; config server `uji.f4r.tp2Pct 150` + default kode).
Audit hari itu: live RH 12 posisi −$80,41 (picadura 6 posisi −$60,47; 5 posisi dibeli ≥1,39× harga trader −$43; VLAD/TWIN/DARWIN
dijual stop cadangan GMGN −50 % di −54…−59 %). Grid TP1 dengan TP2 150, SL −30, sisa impas (skrip scratchpad sim-tp1-grid.cjs,
jalur mikro+snapshot per menit, biaya 3 %): TP1 **+60 %** terbaik di dua set — live 34 posisi jual 50 % −$65 (aturan lain −$86…−$199),
paper F4R 73 posisi jual 40 % +$297 / tanpa terbaik +$61. Trailing 40 % sesudah TP2 selalu lebih baik dari tanpa SL (±+$50 live,
±+$200 paper). Semua aturan TP tetap rugi di entry live → masalah utama entry (picadura RH, kejar harga), bukan TP.
Usulan menunggu user: TP1 +60 %, sisa trailing 40 % (bukan tanpa SL), SL −30 % termasuk cadangan GMGN, stop picadura RH, anti-kejar 1,3× harga trader.
**Risiko yang disetujui user:** moonbag bisa turun ke nol tanpa dijual. Mematikan: set `uji.f4r.moonbagTanpaSlSetelahTp2 false` atau
`tp2Pct null` di config server lalu restart. Lihat [[live-gmgn]], [[tp2-bsc-100]].
