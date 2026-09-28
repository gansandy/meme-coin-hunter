# Catatan sesi cloud

Diisi sesi cloud: tanggal WIB · commit · yang diubah · yang menunggu boss. Sesi laptop memindahkan yang penting ke memori.

## 28 Sep 2026 (WIB) — akses server dari cloud diperbaiki · cabang `claude/funny-turing-lg0er6`
- **Masalah:** (1) `tailscaled` ikut dimatikan saat hook SessionStart selesai; (2) `TS_AUTHKEY` lama ditolak ("invalid key") — boss sudah menggantinya dan kunci baru jalan; (3) kontainer tidak punya klien `ssh` sama sekali, dan apt/pip/npm/proxy.golang.org diblokir.
- **Perbaikan `scripts/cloud-setup.sh`:** `tailscaled` dijalankan dengan `setsid … < /dev/null &` di dalam blok `if` (bentuk `pgrep || cmd &` membuat subshell yang menahan pipa hook sehingga hook menggantung). Bila `ssh` tidak ada, skrip membangun `gossh` dari `scripts/gossh/main.go` (Go bawaan + x/crypto v0.40.0 / x/sys v0.34.0 dari cermin GitHub). Kunci host server disematkan (`scripts/gossh/known_hosts`, ed25519), dan config OpenSSH memakai `StrictHostKeyChecking yes` dengan berkas yang sama.
- **Diuji:** hook dijalankan dari nol → selesai dalam 9 detik, `tailscaled` tetap hidup, `gossh` terbangun, server menjawab `bot active`, REVISI server `c1a5988` (leluhur HEAD).
- **Cara pakai di cloud:** `gossh 'perintah'`; unggah untuk deploy: `gossh 'cat > /tmp/mch-deploy.tar' < mch-deploy.tar`.
- **Temuan di log server (belum disentuh):** `pantau-db: WAL 1478 MB > 1024 MB · penulis arc_swap BASI 12176 mnt` (±8,5 hari tanpa tulisan arc_swap).
- **Menunggu boss:** gabungkan cabang ini ke `main` dari laptop; putuskan apakah penulis arc_swap yang basi dan WAL besar perlu ditangani.

## 28 Sep 2026 (WIB) — P3 kerja rutin tanpa Claude · cabang `claude/rutin-otomatis`
- **`laporan-direktur`** (30 mnt, `belajar/laporanDirektur.ts`): kartu HANYA bila ada isi sejak laporan terakhir — klaster katalis (katalis_kartu_log), kartu narasi terkirim, paper np_katalis/np_bayang dibuka/ditutup (hasil vs modal), conviction baru (buku_call sumber conviction), X MONEY (usepaid_token.kartu_pada), galat GMGN (di-ban / HTTP 401 / 403), lag event loop (p95 ≥ 1 dtk atau maks baru ≥ 5 dtk). Tanpa isi → log saja.
- **Galat GMGN dicatat di jalur HTTP**, bukan grep log: `util/kejadianGmgn.ts` (cincin 500 kejadian di memori) diisi `util/http.ts` (429 ban + 401/403, host *.gmgn.ai saja) dan `apiPost` gmgnOpen. "SQL LAMBAT 401 ms" tidak lagi terhitung. gmgnTrade (live) tidak disentuh.
- **`evaluator-harian`** (sekali sesudah 07:30 WIB): semua grup uji_kertas AKTIF (config) + narasi_kartu + bdy_posisi @ $10/posisi, realisasi + terbuka, ± pemenang terbesar, jendela semua & 7 hari → tabel `evaluasi_harian` (migrasi 158) + kartu. Hanya USULAN: USUL_MATIKAN (rugi bahkan dengan pemenang terbesar, n ≥ 20) / PANTAU (untung hanya karena 1 pemenang) / LANJUT / SAMPEL_KURANG. Tidak ada saklar diubah.
- Pratinjau baca-saja di server (`src2/alat/pratinjau-evaluator.ts`, DB readonly): USUL MATIKAN narasi_kartu (n 52, −32 %), conv_kartu3x_semua (n 24, −25 %), conv_tangga_t1 (n 23, −9 %); 16 grup lain sampel < 20. Laporan direktur 30 mnt terakhir berisi 4 klaster, 2 narasi, 3+3 paper NP, 1 conviction, 1 X MONEY.
- **Uji:** `uji-laporan-direktur.ts` 34 lulus (termasuk fetch tiruan: 401/429 GMGN tercatat, host lain tidak), `uji-katalis.ts` 149 lulus, typecheck lulus.
- **Menunggu boss/laptop:** tambahkan `"laporan-direktur"` dan `"evaluator-harian"` ke `hanyaData.jobIzin` di config SERVER (skrip node + cadangan .bak) lalu deploy; tanpa itu job ditolak MODE HANYA DATA.
