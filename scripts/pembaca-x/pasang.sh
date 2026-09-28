#!/usr/bin/env bash
# PASANG PEMBACA X DI SERVER BROWSER (28 Sep 2026, perintah laptop P4). Jalankan sebagai root di server `browser` (DigitalOcean,
# Tailscale 100.110.122.97). Idempoten — aman diulang. Prasyarat (sudah dipasang laptop): Xvfb, fluxbox, x11vnc, websockify/noVNC,
# Google Chrome, user `peramban`, Node 18.
#   bash pasang.sh <direktori berisi pembaca.mjs & cdp.mjs>
# Layanan (systemd, semua user peramban):
#   pembaca-xvfb    Xvfb :1 1280x800
#   pembaca-fluxbox fluxbox di :1
#   pembaca-chrome  Chrome profil tetap /home/peramban/chrome, DevTools 127.0.0.1:9222 SAJA
#   pembaca-vnc     x11vnc -localhost (5900, hanya lokal), kata sandi acak → /root/vnc-pass (0600, tidak pernah dicetak)
#   pembaca-novnc   websockify/noVNC di IP TAILSCALE:6080 saja (bukan 0.0.0.0/publik)
#   pembaca-x.timer pembaca.mjs tiap 12 mnt ± 3 mnt (oneshot, Nice 10, batas RAM 300 MB)
set -euo pipefail
SUMBER="${1:-$(dirname "$0")}"
TSIP="$(tailscale ip -4 2>/dev/null | head -1 || true)"
[ -n "$TSIP" ] || { echo "pasang: Tailscale belum up (tailscale ip -4 kosong) — jalankan 'tailscale up' dulu"; exit 1; }
id peramban >/dev/null

install -d -o peramban -g peramban -m 700 /home/peramban/chrome /home/peramban/.vnc /home/peramban/.ssh
install -d -o peramban -g peramban -m 750 /var/lib/pembaca-x
install -d -m 755 /opt/pembaca-x /etc/pembaca-x
install -m 644 "$SUMBER/pembaca.mjs" "$SUMBER/cdp.mjs" /opt/pembaca-x/

# kata sandi VNC acak (sekali) — boss membaca /root/vnc-pass lewat ssh; tidak ditampilkan di keluaran skrip ini
if [ ! -s /root/vnc-pass ]; then
  umask 077
  head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 8 > /root/vnc-pass   # x11vnc hanya memakai 8 karakter pertama
  echo >> /root/vnc-pass
fi
x11vnc -storepasswd "$(head -1 /root/vnc-pass)" /home/peramban/.vnc/passwd >/dev/null 2>&1
chown peramban:peramban /home/peramban/.vnc/passwd; chmod 600 /home/peramban/.vnc/passwd

# kunci transport ke bot (perintah-paksa src2/alat/pembaca-masuk.sh; baris authorized_keys dipasang LAPTOP di server bot)
if [ ! -f /home/peramban/.ssh/pembaca_bot ]; then
  sudo -u peramban ssh-keygen -q -t ed25519 -N "" -C "pembaca-x@browser" -f /home/peramban/.ssh/pembaca_bot
fi
# kunci host server bot disematkan (sama dengan scripts/gossh/known_hosts)
echo "100.79.160.47 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIM4AGttryHElpC1K7BF6Gg3gpBqjZnCIexTHpAcsG3SA" > /home/peramban/.ssh/known_hosts_bot
chown peramban:peramban /home/peramban/.ssh/known_hosts_bot

# konfigurasi pembaca (handle cadangan = kolCall.handle bot 28 Sep; daftar hidup diambil dari bot bila gerbang sudah dipasang)
if [ ! -f /etc/pembaca-x/pembaca.json ]; then
  cat > /etc/pembaca-x/pembaca.json <<'EOF'
{
  "handleCadangan": ["lordjewawut", "unipcs", "0xcryptosaiyan", "bjornxbt", "itszerocap", "afoolone"],
  "tokoh": ["elonmusk", "realDonaldTrump", "cz_binance", "toly", "saylor", "nvidia", "WhiteHouse", "a1lon9"],
  "perPutaran": { "kol": 4, "tokoh": 3, "riset": 2 }
}
EOF
fi

unit() { cat > "/etc/systemd/system/$1"; }
unit pembaca-xvfb.service <<'EOF'
[Unit]
Description=Pembaca X: layar maya Xvfb :1
After=network.target
[Service]
User=peramban
ExecStart=/usr/bin/Xvfb :1 -screen 0 1280x800x24 -nolisten tcp
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF
unit pembaca-fluxbox.service <<'EOF'
[Unit]
Description=Pembaca X: fluxbox di :1
After=pembaca-xvfb.service
Requires=pembaca-xvfb.service
[Service]
User=peramban
Environment=DISPLAY=:1
ExecStartPre=/bin/sleep 2
ExecStart=/usr/bin/fluxbox
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF
unit pembaca-chrome.service <<'EOF'
[Unit]
Description=Pembaca X: Chrome login X (DevTools hanya 127.0.0.1:9222)
After=pembaca-fluxbox.service
Requires=pembaca-xvfb.service
[Service]
User=peramban
Environment=DISPLAY=:1
ExecStartPre=/bin/sleep 3
ExecStart=/usr/bin/google-chrome --user-data-dir=/home/peramban/chrome --remote-debugging-port=9222 --remote-debugging-address=127.0.0.1 \
  --no-first-run --no-default-browser-check --disable-dev-shm-usage --disable-gpu --window-size=1280,800 --window-position=0,0 \
  --renderer-process-limit=2 --disable-features=Translate,MediaRouter,OptimizationHints --disk-cache-size=52428800 https://x.com/home
Restart=always
RestartSec=10
MemoryHigh=650M
MemoryMax=800M
[Install]
WantedBy=multi-user.target
EOF
unit pembaca-vnc.service <<'EOF'
[Unit]
Description=Pembaca X: x11vnc (hanya localhost:5900)
After=pembaca-xvfb.service
Requires=pembaca-xvfb.service
[Service]
User=peramban
ExecStartPre=/bin/sleep 2
ExecStart=/usr/bin/x11vnc -display :1 -localhost -rfbport 5900 -rfbauth /home/peramban/.vnc/passwd -forever -shared -noxdamage -quiet
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF
unit pembaca-novnc.service <<EOF
[Unit]
Description=Pembaca X: noVNC di IP Tailscale ${TSIP}:6080 (bukan publik)
After=pembaca-vnc.service tailscaled.service
Wants=tailscaled.service
[Service]
User=peramban
ExecStart=/usr/bin/websockify --web /usr/share/novnc ${TSIP}:6080 127.0.0.1:5900
Restart=always
RestartSec=10
[Install]
WantedBy=multi-user.target
EOF
unit pembaca-x.service <<'EOF'
[Unit]
Description=Pembaca X: satu putaran (timeline KOL, tokoh, riset X) — hanya membaca
After=pembaca-chrome.service
[Service]
Type=oneshot
User=peramban
Nice=10
MemoryMax=300M
TimeoutStartSec=600
ExecStart=/usr/local/bin/node /opt/pembaca-x/pembaca.mjs
EOF
unit pembaca-x.timer <<'EOF'
[Unit]
Description=Pembaca X tiap 12 mnt (± 3 mnt acak)
[Timer]
OnBootSec=5min
OnUnitActiveSec=12min
RandomizedDelaySec=180
[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now pembaca-xvfb pembaca-fluxbox pembaca-chrome pembaca-vnc pembaca-novnc >/dev/null 2>&1
systemctl restart pembaca-novnc
systemctl enable --now pembaca-x.timer >/dev/null 2>&1
sleep 8
for s in pembaca-xvfb pembaca-fluxbox pembaca-chrome pembaca-vnc pembaca-novnc pembaca-x.timer; do echo "$s: $(systemctl is-active $s)"; done
echo "--- port mendengar (harus: 9222 & 5900 hanya 127.0.0.1, 6080 hanya ${TSIP}) ---"
ss -ltnp | grep -E ':(9222|5900|6080)\b' | awk '{print $4}'
echo "--- kunci publik transport (untuk authorized_keys server bot, dipasang LAPTOP) ---"
echo "command=\"/opt/memehunter/src2/alat/pembaca-masuk.sh\",from=\"${TSIP}\",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding $(cat /home/peramban/.ssh/pembaca_bot.pub)"
echo "noVNC: http://${TSIP}:6080/vnc.html (dari perangkat di Tailscale) · kata sandi: cat /root/vnc-pass"
