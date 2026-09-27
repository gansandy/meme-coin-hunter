#!/usr/bin/env bash
# SETUP SESI CLOUD CLAUDE CODE (28 Sep 2026). Dipasang sebagai "setup script" environment cloud.
# Butuh 2 rahasia (secret) environment, diisi PEMILIK sendiri:
#   TS_AUTHKEY   — kunci Tailscale sekali pakai (ephemeral, reusable), dibuat di admin Tailscale
#   MCH_SSH_KEY  — isi kunci privat ~/.ssh/claude_cloud_key dari laptop (hanya diterima server dari IP Tailscale 100.64.0.0/10)
# Hasil: `ssh -i ~/.ssh/claude_key root@100.79.160.47` (perintah yang sama dengan di laptop) jalan lewat Tailscale mode userspace.
set -euo pipefail
if [ -z "${TS_AUTHKEY:-}" ] || [ -z "${MCH_SSH_KEY:-}" ]; then echo "cloud-setup: TS_AUTHKEY / MCH_SSH_KEY belum diisi — akses server dilewati"; exit 0; fi
command -v tailscale >/dev/null || curl -fsSL https://tailscale.com/install.sh | sh
command -v nc >/dev/null || (apt-get update -qq && apt-get install -y -qq netcat-openbsd) || true
mkdir -p ~/.ssh && chmod 700 ~/.ssh
printf '%s\n' "$MCH_SSH_KEY" > ~/.ssh/claude_key && chmod 600 ~/.ssh/claude_key
# kontainer cloud biasanya tanpa /dev/net/tun → mode userspace + proksi SOCKS5 lokal
pgrep tailscaled >/dev/null || (nohup tailscaled --tun=userspace-networking --socks5-server=localhost:1055 --state=mem: >/tmp/tailscaled.log 2>&1 &)
for _ in 1 2 3 4 5 6 7 8 9 10; do tailscale status >/dev/null 2>&1 && break; tailscale up --authkey="$TS_AUTHKEY" --hostname=claude-cloud --ephemeral >/dev/null 2>&1 && break; sleep 2; done
grep -q "100.79.160.47" ~/.ssh/config 2>/dev/null || cat >> ~/.ssh/config <<'EOF'
Host 100.79.160.47 memehunter
  HostName 100.79.160.47
  User root
  IdentityFile ~/.ssh/claude_key
  ProxyCommand nc -X 5 -x localhost:1055 %h %p
  StrictHostKeyChecking accept-new
  ServerAliveInterval 20
EOF
chmod 600 ~/.ssh/config
ssh -o BatchMode=yes -o ConnectTimeout=20 root@100.79.160.47 'echo "cloud-setup: server OK, bot $(systemctl is-active memecoinhunter)"' || echo "cloud-setup: SSH ke server GAGAL — cek /tmp/tailscaled.log"
