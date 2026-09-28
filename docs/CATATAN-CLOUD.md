# Catatan sesi cloud

Diisi sesi cloud: tanggal WIB · commit · yang diubah · yang menunggu boss. Sesi laptop memindahkan yang penting ke memori.

## 28 Sep 2026 (WIB) — akses server dari cloud diperbaiki · cabang `claude/funny-turing-lg0er6`
- **Masalah:** (1) `tailscaled` ikut dimatikan saat hook SessionStart selesai; (2) `TS_AUTHKEY` lama ditolak ("invalid key") — boss sudah menggantinya dan kunci baru jalan; (3) kontainer tidak punya klien `ssh` sama sekali, dan apt/pip/npm/proxy.golang.org diblokir.
- **Perbaikan `scripts/cloud-setup.sh`:** `tailscaled` dijalankan dengan `setsid … < /dev/null &` di dalam blok `if` (bentuk `pgrep || cmd &` membuat subshell yang menahan pipa hook sehingga hook menggantung). Bila `ssh` tidak ada, skrip membangun `gossh` dari `scripts/gossh/main.go` (Go bawaan + x/crypto v0.40.0 / x/sys v0.34.0 dari cermin GitHub). Kunci host server disematkan (`scripts/gossh/known_hosts`, ed25519), dan config OpenSSH memakai `StrictHostKeyChecking yes` dengan berkas yang sama.
- **Diuji:** hook dijalankan dari nol → selesai dalam 9 detik, `tailscaled` tetap hidup, `gossh` terbangun, server menjawab `bot active`, REVISI server `c1a5988` (leluhur HEAD).
- **Cara pakai di cloud:** `gossh 'perintah'`; unggah untuk deploy: `gossh 'cat > /tmp/mch-deploy.tar' < mch-deploy.tar`.
- **Temuan di log server (belum disentuh):** `pantau-db: WAL 1478 MB > 1024 MB · penulis arc_swap BASI 12176 mnt` (±8,5 hari tanpa tulisan arc_swap).
- **Menunggu boss:** gabungkan cabang ini ke `main` dari laptop; putuskan apakah penulis arc_swap yang basi dan WAL besar perlu ditangani.

## 28 Sep 2026 (WIB) — P1 WAL & arc_swap · cabang `claude/wal-arcswap`
- **WAL 1,48 GB bukan insiden:** checkpoint PASSIVE `busy 0`, `log 791 = dipangkas 791` → tidak ada reader yang menahan, isi aktif ±3 MB. Berkas tidak menyusut karena `journal_size_limit = -1` (bawaan). Hanya proses bot yang membuka DB.
- **Perbaikan:** `db/database.ts` memasang `journal_size_limit = 64 MB` pada koneksi bot → SQLite memotong berkas -wal sendiri saat reset log berikutnya (tanpa TRUNCATE paksa, tanpa VACUUM, tanpa salin DB). Berlaku sesudah deploy + restart. `pantau-db` kini menilai **isi WAL aktif** (frame log × ukuran frame), ukuran berkas hanya cadangan; teks kartu menampilkan keduanya.
- **arc_swap basi = alarm palsu:** `arcSwap.aktif=false` di config server dan `arc-swap` tidak di `jobIzin` (seluruh job Arc mati; boss tidak memakai Arc). Tulisan terakhir 19 Sep 18:16 WIB, rowid s.d. ±1,18 jt. `pantau-db` kini hanya memantau penulis yang saklarnya aktif DAN job-nya diizinkan.
- **Uji:** `npx tsx src2/alat/uji-pantau-db.ts` 11 lulus (termasuk bukti SQLite asli: tanpa batas 23,6 MB tetap 23,6 MB; batas 1 MB → 1,00 MB). Typecheck lulus.
- **Menunggu boss:** (1) deploy cabang ini; (2) data arc_swap/arc_pool_liq lama boleh dihapus bertahap? (hanya membebaskan halaman untuk dipakai ulang, berkas DB tidak mengecil tanpa VACUUM — jangan VACUUM hidup); (3) proses sisa PID 1545835 `bash -c while pgrep -f 'node /tmp/bt-pegang.cjs' …` jalan 3 hari dan tak akan berhenti (pgrep mencocokkan dirinya sendiri) — aman di-`kill`, belum disentuh.

## 28 Sep 2026 (WIB) — P4 pembaca X server browser · cabang `claude/pembaca-x`
- `gossh -host browser` / `-pindai`; kunci host browser disematkan (SHA256:LxkWYaE7mtlyL3x3SwPA2Q0vuWGFoMltr7jgptt5pnQ).
- `scripts/pembaca-x/`: cdp.mjs (CDP tanpa dependensi), pembaca.mjs, pasang.sh, uji-pembaca.mjs (20 lulus, termasuk Chromium sungguhan).
- Bot: src2/alat/pembaca-masuk.sh, x-tokoh-masuk.ts, belajar/xTokoh.ts, migrasi 159 x_tokoh (uji 7 lulus). Petunjuk: docs/PEMBACA-X.md.
- Temuan keamanan server browser: root + kata sandi SSH di IP publik, ufw nonaktif.
