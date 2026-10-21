---
name: sesi-cloud
description: 28 Sep — kredit cloud $250 (klaim ≤ 7 Okt, butuh GitHub) dipakai sesi cloud terpisah untuk kerja berat; sesi laptop tetap untuk server/X/tugas terjadwal; akses SSH cloud lewat Tailscale + kunci khusus
metadata:
  type: project
---

Boss 28 Sep: "Buka sesi cloud terpisah, dan sesi ini tetap di laptop"; "push ke github yang diperlukan.. toh ini kan private". Kuota mingguan saat itu 84 % (reset Kamis 1 Okt 11:00 WIB). Sesi cloud memotong kredit $250 dulu (menurut berita ghacks, belum dari halaman resmi), sesi laptop memotong kuota paket.
Disiapkan: kunci `~/.ssh/claude_cloud_key` (server hanya menerima dari 100.64.0.0/10, cadangan authorized_keys.bak-cloud), `scripts/cloud-setup.sh` (Tailscale userspace + SOCKS 1055), `docs/CLOUD-SESI.md` (pegangan untuk sesi cloud tanpa memori). Push main ee4446b ke github gansandy/meme-coin-hunter.
**How to apply:** boss harus membuat kunci Tailscale ephemeral dan mengisi rahasia TS_AUTHKEY + MCH_SSH_KEY sendiri; kerja berat → cloud, cek server/X → laptop. Tailnet juga berisi mesin lain (bowo) → sarankan ACL. Terkait [[akun-claude-bergantian]].
