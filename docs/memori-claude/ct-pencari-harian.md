---
name: ct-pencari-harian
description: 14 Okt: job harian cari wallet copy trade — tugas terjadwal laptop ct-pencari 03:20 (GMGN web, pipeline scripts/ct-pencari/pipeline.js) → alat/ct-kandidat.ts → job bot ct-kandidat kirim kartu 🧪 (b0? commit 14 Okt, migrasi 176)
metadata:
  type: project
---
Boss 14 Okt: "buat job harian cari wallet CT seperti ini". Terpasang:
- Bot: migrasi 176 ct_kandidat, belajar/ctKandidat.ts (calonCt: dompet_skor Solana ALPHA→PENAHAN, nilai ulang yang lolos tiap 7 hari; kartu 🧪 KANDIDAT COPY TRADE topik conviction, alamat lengkap), alat/ct-kandidat.ts calon|masuk|daftar, job ct-kandidat (10 mnt) di jobIzin server.
- Laptop: tugas terjadwal ct-pencari 03:20 WIB, instruksi di ~/.claude/tugas-mch/ct-pencari.md; browser bawaan GMGN login; maks 5 calon/hari.
- Lolos = 6 pengaturan diuji, ≥15 posisi tiap periode, untung semua 3 periode × 5 hari DAN tanpa 2 terbaik > 0.
Lari pertama manual 14 Okt ±04:35 (9 calon termasuk 9LXWa). Terkait [[wallet-9lxwa-copy]], [[akun-claude-bergantian]] (tugas tak ikut pindah akun).
14 Okt siang: rikz_ = 9LXWa7V3AE15VfBupcx5gDts2ix3Y9NzbcKZKjkkq6hV — ditemukan lewat tape degentape (21 Sep) → dompet_skor KOL (28 Sep) → dompet_pilihan grup "Trader inti" (2 Okt) → ALPHA (7 Okt). Masih di dompet_pilihan (cek kv PENUH, bukan substr 4000); label diganti "⚡ rikz_ (trader inti)", cadangan kv dompet_pilihan_bak_14okt.
Sumber calon: 1 dompet_skor tanpa handle (boss: wallet biasa), 2 ctCariRunner (top trader runner GMGN tanpa twitter, ≥2 runner), 3 `ct-kandidat.ts mirip` (trader tape beli awal ≥2 runner, scalper ≤60 mnt, pola rikz_; izinkanPopuler). Lari 14 Okt: ALPHA 0/6 lolos, runner 0/8 (nyaris 91hi6qyPt9byJoCUAhZSeG9D5UPAR4vgj969RZ4Emei8), mirip-rikz 10 sedang diuji.
