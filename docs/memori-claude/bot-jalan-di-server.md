---
name: bot-jalan-di-server
description: "Sejak 3 Sep 2026 bot produksi berjalan di server 162.243.55.229 (systemd memecoinhunter, /opt/memehunter); jangan start bot di laptop bersamaan"
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-02T21:05:12.891Z
---

Sejak 3 Sep 2026 04:04 WIB, Meme Coin Hunter v2 **berjalan di server** DigitalOcean
162.243.55.229 (Ubuntu 24.04, 2 GB), bukan di laptop:
- layanan systemd `memecoinhunter`, kode `/opt/memehunter`, log
  `/opt/memehunter/data/logs/service.log`, config (rahasia) `/opt/memehunter/config/config.json`
- akses SSH: `ssh -i ~/.ssh/claude_key root@162.243.55.229` (kunci sudah terdaftar)
- dashboard: http://162.243.55.229:8787, login HTTP Basic pengguna `sandy`
  (password ada di config server; user memutuskan buka di IP publik, sadar tanpa HTTPS)
- feed web gmgn.ai diblokir Cloudflare dari IP datacenter → penemuan memakai OpenAPI
  resmi (`/v1/market/rank`); kuota OpenAPI (free tier) adalah pembatas utama.

**Why:** Hanya boleh ada SATU instance: satu token Telegram (long-polling ganda = 409)
dan satu kunci GMGN (limit per akun). Laptop user juga suka tidur (lihat
[[pc-tidur-bot-berhenti]]).

**How to apply:** Jangan `npm start` / `start.bat` di laptop selama layanan server
aktif. Kirim kode baru: tar (tanpa node_modules/data/config) → scp → `tar -xzf` di
`/opt/memehunter` → `systemctl restart memecoinhunter`. Periksa dulu `systemctl
is-active memecoinhunter` sebelum menyimpulkan bot mati. Terkait: [[git-bash-tmpdir-kosong]].
