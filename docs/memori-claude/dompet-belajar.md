---
name: dompet-belajar
description: 25 Sep — penilaian dompet harus terus belajar (pemilik); job wallet-memori & wallet-profit dinyalakan lagi (mati sejak MODE HANYA DATA 23 Sep); buku besar pra-pump + skor Beta berpeluruhan + kejujuran KOL sedang dibangun
metadata:
  type: project
---

Pemilik 25 Sep 01:50: "kemampuan manusia harus diriset dengan data wallet — insider, wallet yang beli berulang sebelum pump besar, KOL fomo
wallet, dll.; penilaian wallet harus diupdate seiring waktu dengan penemuan baru".

**Temuan:**
- wallet_profil_snapshot terakhir 22 Sep (113K Solana: 554 tier A, 1.088 B). MODE HANYA DATA mematikan semua job belajar dompet: wallet-memori, wallet-profit, wallet-hebat, wallet-fitur, edge-trader, wallet-scout.
- 25 Sep 01:55: wallet-memori & wallet-profit diizinkan lagi (hd26). Load server 0,35. Job belajar lain menyusul bila CPU aman.

**Dibangun** (agen, modul bukuPraPump.ts, migrasi 145):
- runner harian → pembeli AWAL/PRA_PUMP/TELAT dari GMGN top traders;
- penyebut dari tape sendiri (rh_tape, dt_tape, wb_tape, cepat_deteksi) + GMGN untuk ≤ 20 kandidat;
- skor Beta dengan half-life 14 hari; kelas INSIDER/ALPHA/KOL/PAUS/PENAHAN/SCALPER/BAHAYA, riwayat as_of;
- kejujuran KOL (jual ≤ 60 mnt sesudah posting);
- sinyal "≥ 2 INSIDER/ALPHA tak terkait beli dalam 60 mnt" → kartu + paper dompet_alpha;
- wallet teratas ditambahkan ke pantauan cepat.

**Why:** satu-satunya aturan yang terbukti di data kita = "siapa yang membeli". Kualitas daftar dompet menentukan kualitas sinyal itu.
**How to apply:** jangan membiarkan penilaian dompet beku. Cek tanggal as_of terakhir wallet_profil_snapshot tiap evaluasi. Terkait [[jobizin-server]], [[pola-harga-gagal]].

27 Sep 03:09 (commit 3b3e53a, boss: lacak wallet yang beli di bawah sebelum pump di runner conviction): dompetDasarBerulang() di bukuPraPump.ts = AWAL/PRA_PUMP di ≥2 runner, tanpa BAHAYA & penyemprot (trial_n ≥100). Terlacak real-time: Solana 20 (jalur cepat, handle dompet:DASAR<n>, slot dompet 15→30, total 90 wallet Helius), RH 3 (WS FW QuickNode, KANDIDAT pantau-saja, 169→172), BSC 0. Kartu conviction/Top Tier: baris "🐋 N pembeli-dasar runner di dalam". Data 27 Sep: 72 runner, AWAL 673 + PRA_PUMP 406 dompet, 28 berulang ≥2 runner.

KOREKSI 27 Sep 03:20 (commit 1abab58): dompetDasarBerulang memakai bukti SAH v2 (buy_usd>0, bukan vault/authority, pra-pump ≤60 mnt) — sebelumnya vault ikut (2 uji uji-pra-pump gagal, sudah diperbaiki, 101/101). Hasil sah: Solana 15 dompet (semua kelas ALPHA), RH 0, BSC 0. Bug lain diperbaiki (1887bb8): penilaian percobaan dompet kini yang matang & terlama dulu (3.604 TUNGGU lama tak pernah dinilai, mayoritas milik penyemprot 0x267444/0xe5e702/GpMZ). Uji ikut-dompet-dasar tanpa look-ahead baru n=5 (5 HIT) — belum cukup; sebelum-syarat 33 % vs 1-runner 22 % vs penyemprot 20 %.

28 Sep 03:5x: kelas dompet_skor = PENAHAN 553 · BIASA 261 · KOL 231 · PAUS 75 · BAHAYA 28 · ALPHA 21 · SCALPER 6 · INSIDER 0. Paper dompet_alpha (rekening $50, 10 slot, batas rugi $25) HABIS sejak 27 Sep 13:46 → 21 sinyal berikutnya 'tidak_terisi' (tak dinilai); 15 terisi +$11 (5 kena 3×). Kartu sinyal dompet dulu ke topik pascaEntry (tak terpasang → chat utama) — c1a5988 pindah ke conviction. Penilaian uji kertas kini mendahulukan grup aktif.
