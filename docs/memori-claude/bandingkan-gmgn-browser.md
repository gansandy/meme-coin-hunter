---
name: bandingkan-gmgn-browser
description: Boss 14 Okt marah ("ngawur, disuruh bandingkan ya ga dibuka"): SETIAP hasil uji wallet WAJIB dicocokkan dengan HALAMAN GMGN wallet di browser sebelum dilaporkan; posisi belum dijual ≠ rugi 100 %
metadata:
  type: feedback
---
Kejadian 14 Okt: saya lapor penyalin RH 0xdc311b398f2e329f433fa45d2fddbc31fd7aa727 "−12,9 %" padahal halaman GMGN +21 % 7 hari (+$4,8K), total +$73,3K. Bug: 29 token belum dijual dihitung 0×, dan total beli vs total jual dibandingkan, bukan untung per jual.
**Why:** boss menilai dari halaman GMGN; angka saya yang bertentangan tanpa dicek = "data salah dan kacau".
**How to apply:** (1) buka https://gmgn.ai/<chain>/address/<wallet> di browser, baca 7D Realized/Win Rate/Total PnL + daftar trade, BANDINGKAN dengan angka saya sebelum lapor; (2) realisasi = Σ(cost_usd − buy_cost_usd) per jual (field activity), posisi terbuka dinilai harga kini, bukan 0; (3) bila beda > 5 poin, cari bug dulu. Terkait [[wallet-wajib-terverifikasi]], [[afeng-copy-backtest-14okt]].
