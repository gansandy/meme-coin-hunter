#!/usr/bin/env bash
# SETUP SESI CLOUD CLAUDE CODE (28 Sep 2026). Dijalankan hook SessionStart (.claude/settings.json) hanya bila CLAUDE_CODE_REMOTE=true.
# Butuh 2 variabel environment, diisi PEMILIK sendiri:
#   TS_AUTHKEY   — kunci Tailscale sekali pakai (ephemeral, reusable)
#   MCH_SSH_KEY  — isi kunci privat ~/.ssh/claude_cloud_key dari laptop (server hanya menerimanya dari IP Tailscale 100.64.0.0/10)
# Jaringan cloud memblokir repo apt Ubuntu (403) → Tailscale dipasang dari tarball pkgs.tailscale.com, tanpa apt/netcat;
# SSH lewat `tailscale nc` (mode userspace). Hasil: `ssh -i ~/.ssh/claude_key root@100.79.160.47` sama seperti di laptop.
set -uo pipefail
if [ -z "${TS_AUTHKEY:-}" ] || [ -z "${MCH_SSH_KEY:-}" ]; then echo "cloud-setup: TS_AUTHKEY / MCH_SSH_KEY belum diisi — akses server dilewati"; exit 0; fi
if ! command -v tailscale >/dev/null; then
  berkas=$(curl -fsSL "https://pkgs.tailscale.com/stable/?mode=json" | grep -o 'tailscale_[0-9.]*_amd64\.tgz' | head -1)
  [ -n "$berkas" ] && curl -fsSL "https://pkgs.tailscale.com/stable/$berkas" | tar xz -C /tmp \
    && cp /tmp/tailscale_*_amd64/tailscale /tmp/tailscale_*_amd64/tailscaled /usr/local/bin/ 2>/dev/null
fi
command -v tailscale >/dev/null || { echo "cloud-setup: pasang Tailscale GAGAL (akses pkgs.tailscale.com?)"; exit 0; }
mkdir -p ~/.ssh && chmod 700 ~/.ssh
printf '%s\n' "$MCH_SSH_KEY" > ~/.ssh/claude_key && chmod 600 ~/.ssh/claude_key
cp scripts/gossh/known_hosts ~/.ssh/mch_known_hosts   # kunci host server disematkan
# setsid: tailscaled harus lepas dari grup proses hook — tanpa ini ia ikut dimatikan (SIGTERM) begitu hook selesai.
# Pakai blok if: `pgrep || cmd &` membuat subshell latar yang ikut menahan pipa hook (| tail) sehingga hook tak pernah selesai.
if ! pgrep tailscaled >/dev/null; then
  setsid nohup tailscaled --tun=userspace-networking --state=mem: --socket=/tmp/tailscaled.sock >/tmp/tailscaled.log 2>&1 < /dev/null &
fi
TS="tailscale --socket=/tmp/tailscaled.sock"
for _ in 1 2 3 4 5 6 7 8 9 10; do $TS up --authkey="$TS_AUTHKEY" --hostname=claude-cloud >/dev/null 2>&1 && break; sleep 2; done
grep -q "100.79.160.47" ~/.ssh/config 2>/dev/null || cat >> ~/.ssh/config <<'EOC'
Host 100.79.160.47 memehunter
  HostName 100.79.160.47
  User root
  IdentityFile ~/.ssh/claude_key
  ProxyCommand tailscale --socket=/tmp/tailscaled.sock nc %h %p
  UserKnownHostsFile ~/.ssh/mch_known_hosts
  StrictHostKeyChecking yes
  ServerAliveInterval 20
EOC
chmod 600 ~/.ssh/config
# Kontainer cloud bisa TANPA openssh-client (apt/pip/npm diblokir). Cadangan: gossh (scripts/gossh), dibangun dengan Go
# bawaan kontainer + x/crypto dari cermin GitHub (proxy.golang.org diblokir). v0.40.0 cocok untuk Go 1.23+.
if ! command -v ssh >/dev/null && ! command -v gossh >/dev/null; then
  B=/tmp/gossh-build; rm -rf "$B"; mkdir -p "$B" && cp scripts/gossh/main.go "$B/"
  git clone -q --depth 1 -b v0.40.0 https://github.com/golang/crypto "$B/xcrypto" \
    && git clone -q --depth 1 -b v0.34.0 https://github.com/golang/sys "$B/xsys" \
    && printf 'module gossh\n\ngo 1.23\n\nrequire golang.org/x/crypto v0.40.0\n\nrequire golang.org/x/sys v0.34.0 // indirect\n\nreplace golang.org/x/crypto => ./xcrypto\n\nreplace golang.org/x/sys => ./xsys\n' > "$B/go.mod" \
    && (cd "$B" && GOTOOLCHAIN=local GOFLAGS=-mod=mod GOPROXY=off go build -o /usr/local/bin/gossh .) \
    || echo "cloud-setup: bangun gossh GAGAL"
fi
CEK='echo "cloud-setup: server OK, bot $(systemctl is-active memecoinhunter)"'
if command -v ssh >/dev/null; then ssh -o BatchMode=yes -o ConnectTimeout=20 root@100.79.160.47 "$CEK"
else timeout 60 gossh "$CEK" && echo "cloud-setup: tanpa openssh — pakai: gossh 'perintah'  (unggah: gossh 'cat > /tmp/x' < x)"
fi || echo "cloud-setup: SSH ke server GAGAL — cek /tmp/tailscaled.log"
# Kotak surat laptop → cloud: tampilkan pesan yang belum dibaca di awal sesi (lihat scripts/kotak.sh).
bash scripts/kotak.sh baca 2>&1 || true
exit 0
