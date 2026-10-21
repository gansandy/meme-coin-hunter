---
name: tp2-bsc-100
description: Exit baku F4* sejak 11 Sep malam — SL −50 %, TP1 +80 % jual 50 %, tanpa TP2, trailing 50 % segera setelah TP1, lantai impas (grid uji-exit-grid.cjs + uji-trailing-runner.cjs); live 80/50 + SL server
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-10T13:58:48.741Z
---

User: "sepertinya bsc ga bagus dengan strategy tp 2 nya.. TP 2 di 100 persen saja." → `strategi.tp2PctChain = { bsc: 100 }`,
chain lain tetap 130. Tangga TP baku kini satu tempat: `src2/dagang/rencanaTp.ts` (`tpsStandar(chain)`: TP1 +43 % jual 40 %,
TP2 +tp2(chain) jual 50 % sisa, moonbag trailing pengamanServer 130/35 tidak diubah). Dipakai alertFomo (F4/F4S/F5),
firstSignal (FF), tweetPemicu (T), pantauWalletFomo (FW/uji), eksekutorLive (cadangan bila plan tanpa tps).

**Why:** perubahan aturan chain-wide dari user berlaku untuk semua varian (user tidak suka pengecualian per varian), termasuk
F/W/K yang "beku" — pembekuan itu melarang eksperimen saya, bukan keputusan user.
**How to apply:** hanya posisi BARU; rencana posisi terbuka & order kondisi GMGN yang sudah terpasang tidak disentuh (saya tidak
boleh memindahkan order live). Kalau user ingin mengubah TP chain lain, cukup tambah entri di `tp2PctChain`. Lihat [[fwk-beku]], [[live-gmgn]].

**Pembaruan 11 Sep 2026 (user "pasang keduanya"):** TP2 dimatikan semua chain — `strategi.tp2Aktif=false` (tpsStandar hanya TP1 43 %/40 %),
moonbag 60 % trailing `strategi.trailingMoonbagPct 50` (aktif setelah TP1, `trailingSetelahTp 1`), lantai `strategi.lantaiMoonbagPct 0`
(per posisi lewat kv uji_posisi.lantaiProfitPct; global kunciProfitMinPct 12 tetap untuk W/K). Uji 342 posisi F4* 14 hari
(`src2/alat/uji-moonbag.cjs`, `uji-lantai-sl.cjs`): tanpa TP2 + trailing 50 = +3,2 %, lantai impas ≈ +1,4 % vs +5 %. Live mengikuti:
pengamanServer 100/50/0. `tp2PctChain` tetap dipakai bila tp2Aktif dinyalakan lagi.

**11 Sep 2026 malam (user "hitung semua.. SL berapa terbaik… terapkan"), commit 5f07358.** Grid `src2/alat/uji-exit-grid.cjs`
(SL × TP1 × porsi × trailing × mulai × lantai = 4.368 kombinasi, 346 posisi F4* 14 hari, juga subset jalur ≥24 jam 196 posisi):
SL −50 % terbaik di antara SL (−35 % nyaris terburuk); tanpa SL rata tertinggi tapi median 0,75, win 41 %, drawdown 16–19 per $1 → ditolak.
TP1 +80 % > +60 > +43 (di atas +80 datar, win rate turun); porsi 30–60 % beda tipis (jual 50 % kompromi); trailing 35 % > 50 % > 25 %
(perubahan siang 35→50 ternyata −2 %); trailing boleh langsung setelah TP1 (dari2x/segera sama); lantai impas menang di tanpa-3-terbaik & win.
Terpasang: `strategi.slStandarPct 50`, `tp1NaikPct 80`, `tp1JualPorsi 0.5`, `trailingMoonbagPct 35`, `lantaiMoonbagPct 0`; live
pengamanServer trailingSetelahPct 80 / drawdown 35 / **tanpaSl false** (loss_stop GMGN −50 % kembali). Hasil per $1: 1,335 → 1,401
(tanpa 3 terbaik 1,222 → 1,288; jalur ≥24 jam 1,189 → 1,250). Hanya varian ber-tangga baku (F4/F4S/F5/FF/T/FW-uji); F/W/K & varian A tetap.
**How to apply:** kalau user ingin ubah exit lagi, jalankan grid ini dulu (2 dtk di server) dan bandingkan kolom tanpa-3-terbaik & drawdown, bukan rata saja.

**Trailing 35 → 50 (11 Sep malam, commit de70626).** User: "trailing 35 persen di live selalu kena kemudian terbang". Data live: 3 dari 4 keluar
trailing GMGN disusul harga naik lagi (AMD 2,3×, Fruitless 1,8×, INU 6×). Paper (`uji-trailing-runner.cjs`): ~50 % keluar trailing disusul
≥1,5× apa pun lebarnya; 35 vs 50 rata sama (1,393/1,383) tapi 50 keluar lebih jarang (148 → 95) dan lebih baik di runner ≥10× (4,39 → 4,70).
GMGN menghitung puncak dari tick (wick), jadi 35 % di live efektif lebih ketat daripada paper 1 menit → 50 % di live & paper.

**12 Sep 2026 (user "bsc trial TP 60 persen paper.. stop dulu bsc.. fokus robinhood saja"), commit 5ec46b9.**
`strategi.tp1PctChain` = { bsc: 60 } → `tpsStandar("bsc")` jadi TP1 +60 % jual 50 % (chain lain tetap +80 %). Berlaku hanya untuk
varian ber-tangga baku (F4/F4b/F5/F5b/FF/FW-uji) dan hanya posisi BARU; F4R tetap memakai `uji.f4r.tp1Pct` 43 %. BSC LIVE DIJEDA
(`gmgnTrade.chains=["robinhood"]`), jadi trial ini murni paper. Kosongkan entri bsc untuk kembali ke +80 %.
