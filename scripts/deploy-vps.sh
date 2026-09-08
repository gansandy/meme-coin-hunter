#!/usr/bin/env bash
# Pemasangan Meme Coin Hunter di VPS Ubuntu/Debian.
# Jalankan di VPS:  bash scripts/deploy-vps.sh
set -euo pipefail

echo "=== Meme Coin Hunter — pemasangan VPS ==="

# 1. Node.js 22 (kalau belum ada)
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -c2-3)" -lt 20 ]; then
  echo "[1/5] Memasang Node.js 22..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs build-essential python3
else
  echo "[1/5] Node.js sudah ada: $(node -v)"
fi

# 2. Dependensi proyek
echo "[2/5] Memasang dependensi..."
npm install

# 3. Zona waktu Jakarta (agar laporan harian & jam sesuai)
echo "[3/5] Set zona waktu Asia/Jakarta..."
sudo timedatectl set-timezone Asia/Jakarta || true

# 4. Layanan systemd — bot jalan 24/7, otomatis restart, hidup lagi saat VPS reboot
echo "[4/5] Membuat layanan systemd..."
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
USER_NAME="$(whoami)"
sudo tee /etc/systemd/system/memecoinhunter.service >/dev/null <<EOF
[Unit]
Description=Meme Coin Hunter
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${USER_NAME}
WorkingDirectory=${DIR}
ExecStart=$(command -v npm) start
Restart=always
RestartSec=10
Environment=NODE_ENV=production
StandardOutput=append:${DIR}/data/logs/service.log
StandardError=append:${DIR}/data/logs/service.log

[Install]
WantedBy=multi-user.target
EOF

mkdir -p "${DIR}/data/logs"
sudo systemctl daemon-reload
sudo systemctl enable memecoinhunter
sudo systemctl restart memecoinhunter

# 5. Info akhir
echo "[5/5] Selesai."
echo ""
echo "Perintah berguna:"
echo "  sudo systemctl status memecoinhunter    # cek status"
echo "  sudo journalctl -u memecoinhunter -f    # lihat log langsung"
echo "  sudo systemctl restart memecoinhunter   # restart"
echo ""
echo "PENTING — dashboard hanya terbuka di 127.0.0.1 (aman, tidak terekspos internet)."
echo "Akses dari laptop lewat terowongan SSH:"
echo "  ssh -N -L 8787:127.0.0.1:8787 ${USER_NAME}@IP_VPS"
echo "lalu buka http://127.0.0.1:8787 di browser laptop Anda."
echo ""
echo "CATATAN ROBINHOOD CHAIN: RPC-nya hanya bisa diakses dari IP Amerika Serikat."
echo "Pilih VPS di region AS, atau pasang VPN AS di VPS ini."
