---
name: meta-tema
description: Pendeteksi meta dari nama token (metaTema.ts, 11 Sep malam) — kucing/anjing/kodok/ai/tokoh/saham dari alert beli KOL 24 jam; pembaca alpha dulu memberi tema generik sehingga meta kucing tak terlihat; masuk prompt saran, tab Alpha, laporan Telegram
metadata:
  type: project
---

User 11 Sep malam: "perhatikan group2 yang aku kasih… sekarang ini keliatannya banyak meta kucing… kucing bisa jadi banyak runner".
Temuan: alert KOL memang penuh token kucing (22 token, 475 alert/24 jam, 280 KOL) tapi 98 % di Solana; di Robinhood/BSC hanya 5 alert dan tidak
ada token kucing kecil. Pembaca alpha (model) melabeli tema sebagai kategori pesan ("info token robinhood", "thesis trader robinhood"), jadi meta
konten tidak pernah muncul → prompt diubah (tema = meta pasar, bukan chain/kategori).
Terpasang (commit 7585c87, d09f950): `src2/belajar/metaTema.ts` — `cocokKeluarga(simbol, nama)` (KELUARGA_BAKU; kata 2 huruf utuh, 3 huruf
awalan/akhiran, CJK substring), `hitungMetaTema()` dari kol_alert ∪ kol_fomo_events 24 jam (dedup 2 mnt): token/alert/KOL/per chain, momentum
6 jam vs 18 jam, `kecilChainLive` (mcap ≤ metaTema.mcapKecilUsd di chain gmgnTrade/runnerWatch). Dipakai: prompt agen saran (bagian META +
kandidat token kecil dari meta ramai + bonus pra-skor 10), `ringkasanAlpha().meta` → tab Alpha, job `meta-tema` 15 mnt → laporan Telegram
(minAlert6j 8, minMomentum 1.8, minToken24j 4, jeda 6 jam). Uji `src2/alat/uji-meta-tema.ts`.
**Catatan:** "META SAHAM" bisa didominasi satu token ($STONK 368 alert) — lihat jumlah token, bukan alert saja. Lihat [[agen-saran-alpha]].
