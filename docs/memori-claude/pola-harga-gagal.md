---
name: pola-harga-gagal
description: 24 Sep — aturan pola harga MEKANIS buatan saya gagal (BUKAN berarti support/level manusia gagal — lihat koreksi 25 Sep: level Jewawut bertahan 3/4) di data kita (gelombang kedua −20 %, runner-dip OOS gagal, probe, stop −50 %); yang positif hanya "siapa yang membeli" (conviction) + sabar 3×
metadata:
  type: project
---

Backtest 24 Sep (docs/riset/skrip/leg2-bt/HASIL-LEG2.md, konviksi-bt/HASIL-*.md, runner-dip-24sep.md):
- **Gelombang kedua** (breakout setelah konsolidasi pasca pump 2×): −19,7 %/posisi, winrate 24 %; kalah dari masuk di alert pertama (−2 %) dan dari kejar pucuk (−11 %) di semua chain & kedua paruh. CI negatif.
- **Runner-dip r80:** gagal out-of-sample.
- **Probe** (potong menit 5 lalu tambah): lebih buruk. **Stop −50 %:** lebih buruk. **Ikut jual KOL:** tidak lebih baik.
- **Yang positif:** kartu conviction Solana (≥2 KOL / averaging), masuk langsung, jual semua di 3×, tanpa stop: +9,4 % semua kartu, +73 % kartu matang.
  - Didukung 40 dompet pemenang: median umur token saat beli pemenang 14 jam; profit dari ekor sempit.
  - Didukung qkl2058: wallet profitable tak terkait masuk bersamaan dan terus menambah.

**Why:** pemilik meminta meniru trader hebat; banyak klaim metode dari X (leg 2, beli kiri/kanan) tidak bertahan di data kita.
**How to apply:** jangan membangun varian baru dari pola chart saja; uji dulu dengan backtest praregistrasi dan split waktu. Prioritas = sinyal siapa-yang-membeli + exit sabar. Terkait [[runner-dip-oos-gagal]], [[katalis-jirachi]].

**KOREKSI 25 Sep (pemilik: "berarti semua support thesismu salah"):** kegagalan di atas adalah kegagalan PROKSI MEKANIS saya
(swing low median 15m, persentase dari puncak, pola breakout) — BUKAN bukti bahwa masuk di support tidak berguna. Level asli
yang dipilih manusia berpengalaman (Jewawut, kol_call + tangga_kol) bertahan 3/4: OPTIMUS 3,5–2M → 3,4× dalam 7 hari, PAIR 5M
→ +24 %, MUSEBOOK 15M → +18 %; ARGUS 15M tembus (dia sudah exit 20M). Jangan pernah lagi menyimpulkan "konsep X tidak
berguna" dari proksi mekanis; tulis "proksi saya untuk X gagal" dan uji level/keputusan manusia aslinya bila ada.

**KOREKSI KEDUA 25 Sep 20:00:** koreksi pertama di atas terlalu jauh. Uji lengkap level manusia (level-manusia-25sep.md): level
yang DITULIS manusia rata-rata 0,0 % (Jewawut 9 level −6 %), sedangkan limit diskon mekanis 0,7×/0,5× dari harga saat pesan
+6,6 %/+10,2 % pada pesan yang sama, dan beli saat pesan −18,7 %. Pelajaran: yang berguna = PILIHAN TOKEN manusia + JANGAN KEJAR
(beli di bawah harga call). Selalu uji dengan riwayat LENGKAP sumber, jangan dari 3–4 kasus terbaru yang belum matang.

**KOREKSI FINAL 25 Sep 20:30:** "koreksi kedua" salah — uji itu memotong di 1,5×/7 hari. Dengan cara Jewawut sebenarnya (tahan
drawdown 40–60 %, TP berminggu-minggu) 5/5 untung (lihat [[live-tj-jewawut]]). PELAJARAN UTAMA: saat meniru trader manusia, ukur
dengan HORIZON & EXIT MEREKA (baca tweet exit/TP mereka), bukan aturan exit saya; dan jangan membantah pemilik tanpa data jalur penuh.
