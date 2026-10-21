---
name: state-lengket-distribusi
description: State ENTRY/KANDIDAT runner-watch lengket karena histeresis 10 menit; ditambah aturan turun seketika saat distribusi tidak terserap (10 Sep 2026, kasus $HEY)
metadata:
  type: project
---

User dua kali menunjuk baris dashboard berlabel ENTRY padahal net buy 5m & 15m minus ("kok aneh keduanya minus?").
Sebabnya bukan skor, tapi **histeresis**: turun dari ENTRY/KANDIDAT hanya bila skor <55 selama 10 menit, skor <45 selama
15 menit, breakdown, atau DROP. $HEY bertahan ENTRY di skor 51,9–53,1 selama beberapa menit dengan harga −10% sampai −15%
dan rasio absorpsi 2–3× mekanis, baru turun saat breakdown menyala.

**Why:** ENTRY di dashboard = tingkat yang masih dipertahankan, bukan sinyal baru. Kolom SKOR adalah skor sekarang.

**How to apply:** `distribusiTidakTerserap()` di `src2/runner/akselerasi.ts` (murni, config `runnerWatch.distribusi`):
net jual 15 mnt ≥1 % likuiditas DAN harga 15 mnt ≤ −3 % DAN rasio absorpsi ≥1× mekanis → KANDIDAT/ENTRY turun ke SETUP
seketika. Net sell yang TERSERAP sengaja tidak kena (contoh $AI: jual 1,4 % likuiditas, harga hanya −1 %, rasio 0,36).
Yang MASIH belum ada: penurunan state ketika mayoritas caller/KOL token itu sudah jual (kolom thesis menunjukkan "jual"
tapi tidak dipakai). Gerbang distribusi lama (TRADER_KABUR, SEMUA_NYANGKUT) hanya jalan di pipa F4, bukan runner-watch.
Lihat [[mesin-runner-pra-entry]], [[scam-transfer-in]].
