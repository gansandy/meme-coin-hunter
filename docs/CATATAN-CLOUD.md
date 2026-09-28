# Catatan sesi cloud

Diisi sesi cloud: tanggal WIB · commit · yang diubah · yang menunggu boss. Sesi laptop memindahkan yang penting ke memori.

## 28 Sep 2026 (WIB) — akses server dari cloud diperbaiki · cabang `claude/funny-turing-lg0er6`
- **Masalah:** (1) `tailscaled` ikut dimatikan saat hook SessionStart selesai; (2) `TS_AUTHKEY` lama ditolak ("invalid key") — boss sudah menggantinya dan kunci baru jalan; (3) kontainer tidak punya klien `ssh` sama sekali, dan apt/pip/npm/proxy.golang.org diblokir.
- **Perbaikan `scripts/cloud-setup.sh`:** `tailscaled` dijalankan dengan `setsid … < /dev/null &` di dalam blok `if` (bentuk `pgrep || cmd &` membuat subshell yang menahan pipa hook sehingga hook menggantung). Bila `ssh` tidak ada, skrip membangun `gossh` dari `scripts/gossh/main.go` (Go bawaan + x/crypto v0.40.0 / x/sys v0.34.0 dari cermin GitHub). Kunci host server disematkan (`scripts/gossh/known_hosts`, ed25519), dan config OpenSSH memakai `StrictHostKeyChecking yes` dengan berkas yang sama.
- **Diuji:** hook dijalankan dari nol → selesai dalam 9 detik, `tailscaled` tetap hidup, `gossh` terbangun, server menjawab `bot active`, REVISI server `c1a5988` (leluhur HEAD).
- **Cara pakai di cloud:** `gossh 'perintah'`; unggah untuk deploy: `gossh 'cat > /tmp/mch-deploy.tar' < mch-deploy.tar`.
- **Temuan di log server (belum disentuh):** `pantau-db: WAL 1478 MB > 1024 MB · penulis arc_swap BASI 12176 mnt` (±8,5 hari tanpa tulisan arc_swap).
- **Menunggu boss:** gabungkan cabang ini ke `main` dari laptop; putuskan apakah penulis arc_swap yang basi dan WAL besar perlu ditangani.

## 28 Sep 2026 (WIB) — kotak surat dua arah laptop ⇄ cloud
- **Masalah:** pesan SendMessage dari sesi laptop tidak pernah sampai ke sesi cloud (notifikasi kosong, ListAgents tidak melihat sesi lain).
- **Perbaikan:** `scripts/kotak.sh` — `baca` menampilkan pesan laptop yang belum dibaca dari `/root/kotak-cloud/pesan.md` (penanda `.dibaca-cloud`), `balas "Judul"` menambah ke `balasan.md` dengan kepala tanggal WIB. Hook awal sesi kini menjalankan `kotak.sh baca` (keluaran hook `tail -60` agar pesan tidak terpotong). Aturan di `docs/CLOUD-SESI.md` diperbarui.
- **Diuji:** pesan uji ditulis ke pesan.md → terbaca sekali, pembacaan berikutnya "tidak ada pesan baru"; hook penuh selesai dalam 2 detik.
- **Menunggu:** sesi laptop mulai menulis perintah ke `pesan.md` (boleh plus SendMessage "cek kotak") dan membaca `balasan.md`.
