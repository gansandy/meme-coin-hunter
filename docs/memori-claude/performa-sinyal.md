---
name: performa-sinyal
description: 5 Okt 2026 pelacak performa sinyal bot ala AWS GMGN Signals (harga sinyal→puncak→kini, tonggak, TOP 10) — panel Ringkasan + API /performa; untuk etalase 0xAlpha
metadata:
  type: project
---

Boss 5 Okt 2026 (gambar AWS GMGN Signals: "5X · $TEXCAT Called/Peak/Now/Elapsed", "TOP 10 · 214 signals today"): "untuk showing performance scan bot ini", juga lewat API ke webapp lain.
Terpasang commit 405fd41: `belajar/performaSinyal.ts`, migrasi 173 (sinyal_performa, sinyal_tonggak), job `performa-sinyal` 30 dtk (jobIzin server sudah).
Sinyal = kartu pertama per CA 24 jam (jenis di config performaSinyal.jenis; forensik/riset_x/fundamental tidak dihitung). Harga DexScreener SAJA;
puncak = DUA bacaan berturut; kartu terlambat > 3 mnt = tanpa_data. Isi balik GMGN DIHAPUS 5 Okt (perintah boss, lihat [[gmgn-hanya-untuk-sinyal]]); tab sendiri "Performa", bawaan 24 jam.
Telegram kartu tonggak MATI (performaSinyal.topikTonggak "") — tawarkan bila boss mau.

**Why:** etalase track record untuk 0xAlpha / akun Free; angka harus jujur (puncak ≠ untung realisasi, lonjakan umpan palsu disaring).
**How to apply:** jangan longgarkan konfirmasi dua bacaan demi angka lebih besar; tambah jenis sinyal lewat config. Lihat [[api-luar]], [[live-roi-pelajaran]].
