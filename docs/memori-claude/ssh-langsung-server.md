---
name: ssh-langsung-server
description: Sejak 23 Sep 2026 SSH ke server bot lewat TAILSCALE root@100.79.160.47 (stabil); jump host & IP publik tidak dipakai lagi
metadata:
  type: reference
---

23 Sep 2026: jump host 143.198.87.76 mati untuk SSH; IP publik laptop berganti-ganti (dua jalur keluar: 158.140.167.72 dan
9.154.242.7) sehingga whitelist per IP gagal putus-sambung. Pemilik memasang **Tailscale** (akun wowchickenindo): server
`memehunter` = **100.79.160.47**, laptop `laptop-sandy` = 100.120.66.47, jump host lama `wowchicken` = 100.69.59.31.
Perintah: `ssh -i ~/.ssh/claude_key -o BatchMode=yes -o ConnectTimeout=25 root@100.79.160.47` (juga untuk scp).
Koneksi pertama bisa timeout beberapa detik saat jalur Tailscale dibangun; `tailscale ping 100.79.160.47` dulu bila perlu
(`C:\Program Files\Tailscale\tailscale.exe`). Lihat [[ssh-server-tanpa-sleep-panjang]], [[server-log-cpu-satu-core]].
