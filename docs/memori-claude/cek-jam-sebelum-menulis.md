---
name: cek-jam-sebelum-menulis
description: Jalankan `date` sebelum menulis jam WIB di dokumen/surat Astra — perkiraan jam saya berkali-kali maju 20–30 menit
metadata:
  type: feedback
---

24 Sep 2026 saya empat kali menulis jam yang terlalu maju (04:30/04:45/04:50 padahal 04:00–04:28) di dokumen beku & surat Astra.
Pemilik menekankan "jangan ada salah ambil data atau mengolah data".

**Why:** jadwal uji beku (72 j, 14 h) dihitung dari jam pembekuan; jam salah = catatan bukti salah.
**How to apply:** sebelum menulis cap waktu, jalankan `date` (laptop = WIB) dan pakai angka itu; jangan menebak dari alur kerja.

Catatan 26 Sep: di Git Bash `TZ=Asia/Jakarta date` diam-diam jatuh ke UTC (tampil 00:14 padahal 07:14 WIB). Pakai `TZ=UTC-7 date` (tanda POSIX terbalik) atau jam server/candle.

**Git Bash:** `TZ=Asia/Jakarta date` diabaikan (menampilkan UTC berlabel WIB). Pakai `date -u` lalu +7 jam, atau `date -d "+7 hours" -u`. (26 Sep: hampir salah menulis 16:45 WIB padahal 23:46.)
