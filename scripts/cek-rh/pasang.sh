#!/usr/bin/env bash
# PASANG CEK RH DI SERVER BROWSER (27 Okt 2026). Jalankan sebagai root di 100.110.122.97:
#   bash pasang.sh <direktori berisi cekRh.mjs> <topik ntfy>
# Layanan systemd `cek-rh` (user peramban, Nice 10, batas RAM 300 MB, restart otomatis). Data: /var/lib/cek-rh/memori.json.
set -euo pipefail
SUMBER="${1:?direktori sumber}"; TOPIK="${2:?topik ntfy}"
install -d -m 755 /opt/cek-rh
install -d -o peramban -g peramban -m 750 /var/lib/cek-rh
install -m 644 "$SUMBER/cekRh.mjs" /opt/cek-rh/cekRh.mjs
umask 077; printf 'NTFY_TOPIK=%s\n' "$TOPIK" > /etc/cek-rh.env
cat > /etc/systemd/system/cek-rh.service <<'UNIT'
[Unit]
Description=Cek RH: beli wallet RH pilihan -> cek holder/dev/proyek -> ntfy (hanya membaca)
After=network-online.target
[Service]
User=peramban
EnvironmentFile=/etc/cek-rh.env
ExecStart=/usr/bin/node /opt/cek-rh/cekRh.mjs
Restart=always
RestartSec=15
Nice=10
MemoryMax=300M
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now cek-rh
systemctl restart cek-rh
sleep 3; systemctl is-active cek-rh
