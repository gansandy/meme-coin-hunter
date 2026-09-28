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
## 28 Sep 2026 (WIB) — P2 laporan & perluasan INSIDER · cabang `claude/laporan-insider`
- **Diagnosis (data server, baca saja):** backlog runner 0 (26–36 runner/hari, semua dicek; GMGN baru ±30 panggilan/hari) → penghambat INSIDER bukan anggaran, tapi bukti: syarat "≤ 15 mnt pra-pump di ≥ 3 runner" maksimal baru 2. Top holder GMGN tak punya nilai beli (bukan bukti v2) → tidak dipakai.
- **a) Perbanyak pemeriksaan tanpa API:** langkah 2b `pembeliTapeTick` — pembeli runner dari dt_tape, wb_tape, rh_tape, rh_swap (semua swap Robinhood), cepat_deteksi → pump_pembeli (INSERT OR IGNORE, tag `tape:<sumber>`), 40 runner/tick. Ukur di 107 runner: +329 pembeli AWAL/PRA_PUMP; wallet ≥ 2 runner 29 → 83; wallet ≤ 15 mnt pra-pump di ≥ 3 runner 0 → 4. Chain runner + base. Ambang TIDAK diubah. Laporan kandidat: hampir ALPHA 8 (hit 8 %), hampir INSIDER 5 (hit 9 %), ALPHA 20 (hit 36 %) — data mendukung ambang tetap.
- **b) Kartu 🧬:** per wallet USD + MC saat beli, Σ USD, MC & harga masuk rata-rata (tertimbang USD).
- **c) Susulan** (tabel `dompet_susul`): ALPHA/INSIDER/pilihan MENAMBAH/MENJUAL token berkartu ≤ 72 j → satu kartu per token, maks 6/jam, jeda token 15 mnt. **Ringkasan harian** sesudah 07:00 WIB per wallet: token, USD, MC masuk, jual terlihat, untung/rugi HANYA bila jual wallet terekam (cepat_deteksi tak merekam jual → "tak diketahui", tidak ditebak), hit rate.
- **d) Paper bayangan** (tabel `dompet_bayangan`): semua sinyal $10, aturan grup (TP 3×/moonbag 3×) + tahan 7 hari, realisasi + terbuka, dengan & tanpa pemenang terbesar. Harga masuk uji_kertas (59/59). Lilin: snapshot dulu, cadangan GMGN 1 jam ≤ 2 baris/5 mnt, ulang tiap 12 j (≤ 0,4 panggilan/mnt terburuk; gerbang kunci/ban/rank/order live). Catch-up 58 sinyal ±2,5 jam sesudah deploy.
- **e) Wallet pilihan boss:** `config.dompetPilihan` (baku @tullytubs) + kv `dompet_pilihan` → kartu ⭐ bila beli ≥ $1.000 atau bersamaan INSIDER/ALPHA ≤ 60 mnt; maks 4/jam.
- Semua di job `dompet-sinyal`/`pra-pump` yang sudah ada (tidak perlu ubah jobIzin). Migrasi 157 hanya CREATE/ADD COLUMN.
- **Uji:** `uji-laporan-insider.ts` 53 lulus, `uji-pra-pump.ts` 101 lulus (setup ditambah penanda harian), typecheck lulus. Pratinjau baca-saja di server: `src2/alat/pratinjau-insider.ts` (DB readonly + tabel TEMP, tanpa GMGN).
- **Menunggu boss:** deploy (restart); tambah wallet pilihan lain via kv `dompet_pilihan`.

## 28 Sep 2026 (WIB) — koreksi boss 08:5x untuk P1 & P2 (fokus BNB, Arc tidak diperluas) · cabang `claude/laporan-insider`
- **Arc:** P1 tidak memperluas Arc — hanya berhenti memantau arc_swap karena job-nya memang mati (arcSwap.aktif=false, tak di jobIzin). Tak ada beban. `base` yang sempat ditambah ke chain runner DIBUANG lagi.
- **Kode:** runner BSC lalu Solana didahulukan di langkah GMGN & tape (uji: anggaran 1 panggilan → BSC 6× diproses sebelum Solana 50×); `bsc_tape` jadi sumber pembeli pra-pump + sinyal/susulan; laporan kandidat per chain (ALPHA/INSIDER, runner, pembeli).
- **Data BSC di server (28 Sep, baca saja) — penghambat utama:** `bsc_tape` beku sejak 19 Sep (trenches.aktif=false, `trenches-bsc` tak di jobIzin); wb_tape & dt_tape BSC 0 baris 7 hari; token BSC diperbarui ±10–30/hari (gmgn:flap, call:smart-money, gecko); pump_runner BSC 1; ALPHA per chain: SOL 20, RH 0, BSC 0.
- **Usulan (butuh boss, config server):** (1) nyalakan kolektor gratis bsctrenches: `trenches.aktif=true`, `trenches.arc.aktif=false` (Arc tidak diperluas), `trenches.bsc.aktif=true`, jobIzin + `"trenches-bsc"`; (2) tambah BSC ke radar token GMGN (rank/trending) agar runner BSC terdeteksi — hemat, sesuai anggaran; (3) QuickNode BSC (berbayar) hanya untuk pembeli awal per runner BSC (log Transfer [lahir, pump]) — ±1–3 panggilan/runner, runner BSC kini ±0–3/hari; belum diimplementasi.
- **Uji:** uji-laporan-insider 56 lulus, uji-pra-pump 101 lulus, typecheck lulus.
## 28 Sep 2026 (WIB) — P3 kerja rutin tanpa Claude · cabang `claude/rutin-otomatis`
- **`laporan-direktur`** (30 mnt, `belajar/laporanDirektur.ts`): kartu HANYA bila ada isi sejak laporan terakhir — klaster katalis (katalis_kartu_log), kartu narasi terkirim, paper np_katalis/np_bayang dibuka/ditutup (hasil vs modal), conviction baru (buku_call sumber conviction), X MONEY (usepaid_token.kartu_pada), galat GMGN (di-ban / HTTP 401 / 403), lag event loop (p95 ≥ 1 dtk atau maks baru ≥ 5 dtk). Tanpa isi → log saja.
- **Galat GMGN dicatat di jalur HTTP**, bukan grep log: `util/kejadianGmgn.ts` (cincin 500 kejadian di memori) diisi `util/http.ts` (429 ban + 401/403, host *.gmgn.ai saja) dan `apiPost` gmgnOpen. "SQL LAMBAT 401 ms" tidak lagi terhitung. gmgnTrade (live) tidak disentuh.
- **`evaluator-harian`** (sekali sesudah 07:30 WIB): semua grup uji_kertas AKTIF (config) + narasi_kartu + bdy_posisi @ $10/posisi, realisasi + terbuka, ± pemenang terbesar, jendela semua & 7 hari → tabel `evaluasi_harian` (migrasi 158) + kartu. Hanya USULAN: USUL_MATIKAN (rugi bahkan dengan pemenang terbesar, n ≥ 20) / PANTAU (untung hanya karena 1 pemenang) / LANJUT / SAMPEL_KURANG. Tidak ada saklar diubah.
- Pratinjau baca-saja di server (`src2/alat/pratinjau-evaluator.ts`, DB readonly): USUL MATIKAN narasi_kartu (n 52, −32 %), conv_kartu3x_semua (n 24, −25 %), conv_tangga_t1 (n 23, −9 %); 16 grup lain sampel < 20. Laporan direktur 30 mnt terakhir berisi 4 klaster, 2 narasi, 3+3 paper NP, 1 conviction, 1 X MONEY.
- **Uji:** `uji-laporan-direktur.ts` 34 lulus (termasuk fetch tiruan: 401/429 GMGN tercatat, host lain tidak), `uji-katalis.ts` 149 lulus, typecheck lulus.
- **Menunggu boss/laptop:** tambahkan `"laporan-direktur"` dan `"evaluator-harian"` ke `hanyaData.jobIzin` di config SERVER (skrip node + cadangan .bak) lalu deploy; tanpa itu job ditolak MODE HANYA DATA.

## 28 Sep 2026 (WIB) — P4 pembaca X server browser · cabang `claude/pembaca-x`
- `gossh -host browser` / `-pindai`; kunci host browser disematkan (SHA256:LxkWYaE7mtlyL3x3SwPA2Q0vuWGFoMltr7jgptt5pnQ).
- `scripts/pembaca-x/`: cdp.mjs (CDP tanpa dependensi), pembaca.mjs, pasang.sh, uji-pembaca.mjs (20 lulus, termasuk Chromium sungguhan).
- Bot: src2/alat/pembaca-masuk.sh, x-tokoh-masuk.ts, belajar/xTokoh.ts, migrasi 159 x_tokoh (uji 7 lulus). Petunjuk: docs/PEMBACA-X.md.
- Temuan keamanan server browser: root + kata sandi SSH di IP publik, ufw nonaktif.
