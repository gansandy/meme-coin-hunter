---
name: d70-konfluensi-dip
description: 24 Sep kandidat terkuat — konfluensi KOL ke-2 ≤24 j lalu beli setelah koreksi 70 % (close 15m), jual 1,5×; paper conv_d70 beku
metadata:
  type: project
---

24 Sep 2026 04:16 WIB dipasang paper `conv_d70` (src2/belajar/dipKonfluensi.ts, tabel dip_kertas, job dip-kertas, /ujikertas).
Backtest konservatif (close-to-close 15m, slip 2 %, biaya Jupiter): copyfomo n148 +31 %/posisi (72 % menang, kedua paruh +),
on-chain KOL ≥$200k n140 +25 %; beli langsung saat sinyal ≈ +3 %, 1 KOL saja −8 %. Banyak sel diuji → hanya prospektif yang dinilai.
Jadwal sama dengan conv_f: terima data s.d. 27 Sep, prospektif s.d. 11 Okt, matang s.d. 18 Okt. Aturan: docs/riset/D70-paper-beku.md.

04:22 arm kedua `conv_s50` (patokan HARGA SINYAL: masuk close ≤ 50 % harga sinyal, jual 1,5×) — positif di 3 sumber
(copyfomo SOL +31 %, on-chain ≥$200k +23 %, Robinhood +8 %); D70 gagal di RH (−2 %) → S50 kandidat utama.

04:57 v4 (arahan Astra): S50 = PRIMER praregistrasi (endpoint PnL bersih rekening S50 + selisih vs kontrol k15 per peluang),
isi = quote Jupiter saat diproses, job 60 dtk, status tak_cair/batal_bug, rekening stres; penerimaan 72 j mulai ulang dari 04:57.

Luar sampel tertua (27 Apr–25 Jul, n≈24): S50 −7 %, D70 +37 %, kontrol +1 % → per periode D70 positif 4/5, S50 3/5; primer TIDAK diganti.
Validasi lilin GMGN vs Bitquery: selisih 0–2,5 %. Tiru trader swing = lotre (tanpa-2 ≈ 0).

**Why:** satu-satunya pola yang positif di dua sumber & semua paruh; edge = menunggu dump sesudah konfluensi, bukan ikut beli.
**How to apply:** jangan ubah ATURAN_D70 selama periode; bila Astra/pemilik minta varian, buat arm baru. Terkait [[ikut-wallet-rugi-latensi]], [[pm-claude-24sep]].
