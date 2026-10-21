---
name: ssh-server-tanpa-sleep-panjang
description: SSH ke server produksi menggantung bila ada sleep panjang tanpa keepalive; pola perintah yang aman
metadata: 
  node_type: memory
  type: feedback
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-03T12:19:23.098Z
---

Perintah `ssh root@162.243.55.229 'sleep 240; …'` menggantung/timeout (exit 124/143) dua kali pada 3 Sep 2026; `sleep ≤ 75` aman.

**Why:** koneksi idle tanpa keepalive diputus di tengah; `sleep` lokal di Bash tool juga diblokir.

**How to apply:** untuk menunggu satu siklus bot, pakai `timeout 380 ssh -o ServerAliveInterval=15 -o ServerAliveCountMax=6 … 'sleep 280; …'` atau cukup jalankan cek langsung tanpa sleep (satu siklus penilaian ≈ 4 menit). Deploy: pisahkan `scp` (timeout 120) dan `ssh` (timeout 90, sleep 30) daripada satu perintah panjang. Lihat [[bot-jalan-di-server]].
