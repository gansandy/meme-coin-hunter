# Pembaca X tanpa Claude — server `browser` (P4, 28 Sep 2026)

Server DigitalOcean "Browser" (1 CPU, 1 GB + swap 2 GB), Tailscale `100.110.122.97` (hostname `browser`).
X dibaca oleh SKRIP (`scripts/pembaca-x/pembaca.mjs`) memakai Chrome yang login X. HANYA MEMBACA — tanpa like/follow/post.

## Pasang (root di server browser, idempoten)
```
scp -r scripts/pembaca-x root@100.110.122.97:/root/pembaca-x-src
ssh root@100.110.122.97 'node /root/pembaca-x-src/uji-pembaca.mjs /usr/bin/google-chrome && bash /root/pembaca-x-src/pasang.sh /root/pembaca-x-src'
```
`pasang.sh` mencetak status layanan, port yang mendengar, dan BARIS authorized_keys untuk server bot.

| Layanan | Isi | Dengar |
|---|---|---|
| pembaca-xvfb | Xvfb :1 1280x800 | — |
| pembaca-fluxbox | fluxbox | — |
| pembaca-chrome | Chrome profil `/home/peramban/chrome` | DevTools **127.0.0.1:9222** |
| pembaca-vnc | x11vnc `-localhost`, sandi di `/root/vnc-pass` (0600) | **127.0.0.1:5900** |
| pembaca-novnc | websockify/noVNC | **100.110.122.97:6080** (Tailscale saja) |
| pembaca-x.timer | `pembaca.mjs` tiap 12 mnt ± 3 | — |

## Login X (boss, sekali)
1. Dari perangkat yang tersambung Tailscale buka `http://100.110.122.97:6080/vnc.html` → Connect → sandi: `ssh root@100.110.122.97 cat /root/vnc-pass`.
2. Di jendela Chrome (tab x.com) login X. Cookie tersimpan di profil Chrome.
3. Bila X menantang login lagi, pembaca BERHENTI sendiri (`journalctl -u pembaca-x`) dan mencoba lagi ≥ 60 mnt kemudian.

## Kiriman ke bot (gerbang perintah-paksa)
Tempel baris `command="/opt/memehunter/src2/alat/pembaca-masuk.sh",from="100.110.122.97",…` yang dicetak `pasang.sh` ke
`/root/.ssh/authorized_keys` SERVER BOT (laptop, sesudah deploy yang memuat `src2/alat/pembaca-masuk.sh`, `x-tokoh-masuk.ts`,
migrasi 159). Hanya 5 subperintah: `kol-handle`, `kol-masuk`, `xriset-antre N`, `xriset-hasil`, `tokoh-masuk`. Sebelum itu
hasil antre di `/var/lib/pembaca-x/keluar` (riset > 2 jam dan lainnya > 24 jam dibuang).

## Per putaran (±10 halaman, jeda acak 6–14 dtk, satu tab, gambar/video diblokir)
- a) 4 handle `kolCall.handle` bergilir → posting baru → `kol-call-masuk.ts masuk`.
- b) ≤ 2 antrean `x_riset_antre` → pencarian live CA & $TICKER → `x-riset.ts hasil` format B.
- c) 3 tokoh bergilir (elonmusk, realDonaldTrump, cz_binance, toly, saylor, nvidia, WhiteHouse, a1lon9) → tabel `x_tokoh`.
Data dari respons GraphQL X (UserTweets / SearchTimeline) yang dimuat Chrome.

## Keamanan server browser (temuan 28 Sep — keputusan boss)
`sshd`: `PermitRootLogin yes` + `PasswordAuthentication yes` (50-cloud-init.conf dibaca lebih dulu) di IP publik, ufw nonaktif.
Usul: `PasswordAuthentication no`, atau ssh hanya dari Tailscale (`ufw allow in on tailscale0; ufw deny 22; ufw enable`).
