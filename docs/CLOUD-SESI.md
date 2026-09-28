# Sesi cloud Claude Code — pegangan (28 Sep 2026)

Pemilik ("boss") memakai kredit cloud $250 untuk kerja berat; sesi laptop tetap untuk cek server harian, browser X, dan tugas terjadwal.
Sesi cloud TIDAK punya memori laptop (`~/.claude/projects/.../memory`) dan TIDAK punya browser ber-login X. Baca berkas ini dulu.

## Bagian kerja
- **Cloud:** coding, uji (`npm run typecheck`, `npx tsx src2/alat/uji-*.ts`), backtest/analisis, review kode.
- **Laptop:** cek direktur, riset X (browser), tugas terjadwal, serah terima memori.
- Deploy ke server boleh dari cloud bila akses SSH hidup (lihat bawah), dengan pola yang sama.

## Aturan tetap (dari boss)
- Panggil pemilik "boss", bahasa Indonesia tanpa singkatan.
- LIVE / uang nyata MATI — hanya boss yang menyalakan. Jangan sentuh /uji20, /bdy live, gmgnTrade, varianIzin, tanggaLive.
- Jangan memasukkan kredensial; jangan post/like/follow di X.
- Alur katalis → narasi meledak → riset X jangan diubah tanpa perintah boss (perbaikan bug boleh).
- Jangan mengarang angka; hasil paper dinilai realisasi + nilai terbuka, dengan dan tanpa pemenang terbesar.

## Server
- `root@100.79.160.47` (Tailscale), `/opt/memehunter`, systemd `memecoinhunter`, log `data/logs/service.log`, DB `data/hunter.db` (±14 GB, JANGAN disalin hidup).
- VPS 1 core: skrip riset di server pakai `nice -n 15`, satu sesi ssh, tanpa loop rapat; `sleep` panjang di ssh menggantung.
- Job baru wajib ditambah ke `hanyaData.jobIzin` di config SERVER; migrasi hanya CREATE/ADD COLUMN.
- Deploy: `git archive -o mch-deploy.tar HEAD src2 config/config.default.json` → scp ke `/tmp` → skrip pasang (cek live=0: live_trades MENUNGGU/DIKIRIM + live_positions OPEN, `tar xf`, tulis `data/REVISI.json`, `systemctl restart memecoinhunter`, cek `is-active`).
- File sumber campuran CRLF/LF: edit dengan skrip yang menormalkan CRLF. Hook keamanan memblokir berkas yang memuat pemanggilan child_process bernama "exec" — pakai `.match()` untuk regex.

## Akses SSH dari cloud (disiapkan 28 Sep)
1. Boss membuat kunci Tailscale **ephemeral + reusable** di admin Tailscale (sebaiknya ber-tag, ACL hanya ke `memehunter`).
2. Boss mengisi rahasia environment cloud: `TS_AUTHKEY` = kunci itu, `MCH_SSH_KEY` = isi `C:\Users\Sandy\.ssh\claude_cloud_key` (kunci khusus cloud; server hanya menerimanya dari IP Tailscale 100.64.0.0/10; cabut dengan menghapus barisnya di `/root/.ssh/authorized_keys`).
3. Network access environment: **Custom** + "include Trusted" + domain `*.tailscale.com`, `tailscale.com`, `*.tailscale.io` (atau **Full**). Setup script environment: cukup `exit 0` (repo apt Ubuntu diblokir 403; skrip memasang Tailscale dari tarball pkgs.tailscale.com dan memakai `tailscale nc`). Tiap sesi, hook SessionStart di `.claude/settings.json` menjalankan `scripts/cloud-setup.sh` (hanya bila CLAUDE_CODE_REMOTE=true). Sesudahnya `ssh -i ~/.ssh/claude_key root@100.79.160.47` jalan seperti di laptop — **bila** kontainer punya openssh-client. Kontainer cloud saat ini TIDAK punya `ssh`/`scp` (apt/pip/npm/proxy.golang.org diblokir), jadi skrip membangun `gossh` (`scripts/gossh`, Go bawaan + x/crypto dari cermin GitHub): `gossh 'perintah'`; unggah berkas: `gossh 'cat > /tmp/mch-deploy.tar' < mch-deploy.tar` (pengganti scp). Kunci host server disematkan di `scripts/gossh/known_hosts` (ed25519, SHA256:uwv8OM8H5Yp8ZzBu2YN4ZXRzNiDlCpVbKCS64Aj4q0A); bila server ganti kunci host, perbarui berkas itu. Catatan: variabel environment TERLIHAT oleh sesi — kunci SSH ini khusus cloud dan hanya diterima dari Tailscale.

## Aturan supaya dua sesi tidak saling tabrak (28 Sep)
- **Kode:** sesi cloud bekerja di cabang `cloud/<topik>`, tidak langsung di `main`. Sesi laptop yang menggabungkan ke `main` sesudah uji lulus.
- **Deploy:** sebelum deploy, `git pull` dan pastikan commit yang dipasang memuat `data/REVISI.json` server saat ini (cek `cat /opt/memehunter/data/REVISI.json` — commit itu harus leluhur HEAD, `git merge-base --is-ancestor <revisi> HEAD`). Kalau tidak, JANGAN deploy — gabungkan dulu.
- **Config server** (`config/config.json`) diubah hanya dengan skrip node + cadangan `.bak-<nama>`, dan dicatat di `docs/CATATAN-CLOUD.md`.
- **Catatan:** sesi cloud menulis ringkasan kerja & keputusan di `docs/CATATAN-CLOUD.md` (tanggal, commit, apa yang diubah, yang menunggu boss). Sesi laptop membacanya dan memindahkan yang penting ke memori.

## Komunikasi dua arah laptop ⇄ cloud (28 Sep)
- Laptop → cloud: sesi laptop mengirim pesan langsung (ListAgents/SendMessage).
- Cloud → laptop: sesi cloud tidak bisa mengirim pesan balik. SETIAP selesai menjawab/mengerjakan perintah dari laptop atau boss,
  tambahkan balasan ke server: `gossh 'cat >> /root/kotak-cloud/balasan.md' <<'X'` berisi `## <tanggal WIB> · <judul>` lalu isi
  ringkas (temuan, commit/cabang, yang menunggu keputusan). Jangan menimpa berkas, selalu tambah di akhir. Sesi laptop membacanya.
- PERINTAH laptop → cloud juga ditaruh di server: `/root/kotak-cloud/perintah.md` (pesan langsung antarsesi bisa tidak sampai bila kontainer tidur).
  Setiap sesi cloud WAJIB membacanya saat mulai dan sesudah tiap tugas: `gossh 'cat /root/kotak-cloud/perintah.md'`, kerjakan butir BARU
  berurutan, tulis status DIAMBIL/SELESAI di akhir berkas itu (`>>`), hasil ke balasan.md.
