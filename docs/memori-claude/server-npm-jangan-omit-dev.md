---
name: server-npm-jangan-omit-dev
description: Di server JANGAN npm install --omit=dev — tsx (devDependency) terhapus dan bot gagal start (23 Sep 2026, 4 menit mati)
metadata:
  type: feedback
---

23 Sep 2026 22:48 WIB: `npm install --omit=dev @whiskeysockets/baileys ...` di /opt/memehunter menghapus devDependencies,
termasuk `tsx` yang dipakai systemd menjalankan bot → service berulang "activating" ±4 menit sampai `npm install` biasa.

**Why:** bot produksi dijalankan dengan tsx (devDependency), bukan hasil build.

**How to apply:** tambah paket di server dengan `npm install <paket>@<versi> --no-audit --no-fund` (TANPA --omit=dev),
lalu cek `ls node_modules/.bin/tsx` dan `systemctl is-active memecoinhunter` sebelum menganggap selesai. Lihat [[ssh-langsung-server]].
