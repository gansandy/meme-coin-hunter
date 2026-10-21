---
name: badi-grup-pelajaran-27sep
description: "Isi grup MEMEBADI 26 Sep 03:00 – 27 Sep 00:02 (363 pesan) — aturan Badidoyo: level entri, fee MC/10, TP 75 % di 2×, SL 30–50 %, gambar sebelum aped; BDY mode level (297b7df)"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-26T17:41:38.792Z
---

Dibaca penuh 27 Sep 2026 atas perintah boss. Pernyataan Badidoyo (anggota#ba34f5) yang mengikat:
- CA grade A: "Khusus call dari ca grade A, nanti tetep sy kasih gambar sebelum aped" → CA polos BUKAN beli; level datang sesudahnya (ALX: "Tidak ada entri sebelum ada reaksi di MC 300k", "di bawah 300 invalid", "nunggu breakout 400k").
- 👍 (jempol) = "sy langsung aped" → pilihan jempol tetap masuk langsung.
- Fee: "Dari MC dibagi 10 … mc 100 → 8-10 sol", "Mc 1M minimal 100 sol", MC SAAT INI (bukan ATH); fee tak lazim → skip walau keluar dari bot.
- "Cukup liat fee dan sosial media X"; copycat = "ada kembarannya yang sudah deploy duluan".
- Exit: "konsisten 2x tp ambil 75% yg 25% moonbag"; "Amanin modal kalau mau moonbag"; T/ACC: "Geser stop loss di harga entry" sesudah +75 %; untuk yang aped dari call "pasang SL 30-50% dari harga entry".
- Gaya: "santai nunggu koreksi, kalau ketinggalan ya sudah"; jam gacor 20:00–24:00 WIB; pakai terminal pump.fun.
- badidogbot: CLEAN = 1/3 + 2/3 (TP1 +50 %, TP2 +100 %, SL −30 %); SUSPECT = TANPA Entry 1, hanya pada ZONA ENTRI KONFIRMASI, TP1 +30 %, SL −25 %, posisi kecil; NETWORK = no trade.
Boss sendiri ALX: masuk ±250k, jual ±400k.
Tindakan: BDY mode level (commit 297b7df) — replay ALX: masuk 19:05 di MC 286k (bukan 737k), puncak 488k = 1,71× (TP 2× tak tersentuh), sekarang 0,92×.

**Why:** BDY membeli CA polos 7 detik sesudah posting (ALX −55 %) padahal instruksinya tunggu level.
**How to apply:** exit BDY (50 % di 2×, tanpa SL) = keputusan boss; beda dengan Badidoyo (75 % di 2×, SL 30–50 %) — tanyakan/ajukan dengan data, jangan ubah diam-diam. SUSPECT 👍 belum dibedakan (masih Entry 1 langsung). Gambar level tidak terbaca (hanya teks).

27 Sep 01:54 (commit c3aa98a): BACA GAMBAR — foto Badidoyo diunduh sesi pengguna → label kuning sumbu kanan dari piksel (belajar/labelKuning.ts, sharp) → angka dibaca NIM meta/llama-3.2-11b-vision (satu-satunya model vision yang jalan di akun NVIDIA gratis; 90B timeout, gemma/phi/neva/cosmos 404) → badi_pesan.teks_gambar (migrasi 155); BDY mode level baca teks+gambar. 11B TIDAK andal membaca chart utuh (label merah disebut kuning, kartu PnL disebut chart) → hanya dipakai membaca potongan label. Kotak zona (rectangle) belum terbaca. Boss: exit BDY tetap aturan boss.

KOTAK ZONA (27 Sep 04:5x, commit adb5c5f): Badidoyo menandai entri dengan KOTAK olive transparan (RGB ±64,61,28) tanpa label → labelKuning.cariKotakZona + barisLabelSumbu + skalaSumbu (≥3 label dibaca 11B, regresi linear, tolak bila tak konsisten). Uji nyata: DIABLO 188–209k (teks 185–210k), Claimr 161–177k, kartu ONIT tanpa zona. Baca ulang 68 gambar tersimpan: 7 berlevel (3 zona, 4 label); sisanya kartu PnL/bubblemaps/teks. Gambar 26 Sep sesudah 23:53 25 Sep tidak terunduh (sebelum pengunduh real-time).

27 Sep 23:3x: bug parser MC koma ribuan ("MC: $42,042" → $42) di bacaAngkaSkala/RE_MCAP (sumberBadi) diperbaiki f02fc31; data dibetulkan: 322 badi_pesan + 104 badi_call + 1 bdy_posisi (PUMPPET). Analisis Badi sebelum 27 Sep yang memakai mcap_saat < $1.000 = salah baca.
