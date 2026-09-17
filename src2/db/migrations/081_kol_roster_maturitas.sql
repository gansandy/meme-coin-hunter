-- MATURITAS, HORIZON TANPA HINDSIGHT & IDENTITAS (18 Sep 2026) — koreksi Asisten PM atas kol_roster.
--
-- Tiga cacat yang diperbaiki, semuanya membuat rapor 17-18 Sep terlalu percaya diri:
--
--   1. CENSORING DIHITUNG SEBAGAI KEGAGALAN. hit24/hit7h/hit_horizon dibagi dengan SELURUH call (n_call),
--      termasuk call yang jendelanya belum lewat. Call kemarin belum punya 7 hari ke depan; menghitungnya
--      sebagai "tidak kena" membuat setiap KOL yang rajin posting terlihat makin buruk hanya karena ia baru
--      saja posting. Kolom n_eligible*/n_pending* memisahkan penyebut yang sah dari yang belum jatuh tempo.
--   2. HORIZON BULANAN DIUKUR DI 7 HARI. Kolom hit30h menutup itu: horizon bulanan dinilai di 30 hari.
--   3. HORIZON DITENTUKAN DARI WAKTU PUNCAK HASIL YANG SEDANG DINILAI = hindsight. Sekarang horizon datang
--      dari rencana yang ditulis penulisnya sendiri atau dari histori call sebelumnya, dan ASALNYA disimpan
--      di horizon_sumber supaya pembaca tahu penggarisnya sah atau tidak.
--
-- Plus dua pemisahan yang diminta: identitas (timeline terbaca vs tautan lintas-platform terbukti) dan
-- sumber jalur harga (backfill candle bursa vs prospektif yang kita saksikan sendiri).
--
-- ============================================================================================
-- SEKALIGUS MENAMBAL DRIFT SKEMA 076 (bug produksi yang ditemukan saat menulis migrasi ini).
-- `076_kol_roster.sql` DITULIS ULANG setelah sempat dijalankan: DB yang memakai versi pertama punya
-- kol_roster TANPA kolom horizon/jam_puncak_med/jam_2x_med/hit_horizon/hit7h/tier_mcap/mcap_med/dd_med/
-- n_rencana, sedangkan DB yang dibuat sesudahnya punya semuanya. Karena `CREATE TABLE IF NOT EXISTS` tidak
-- pernah jalan dua kali, DB lama diam-diam tertinggal — dan `simpanRoster` yang menulis kolom itu GAGAL di
-- produksi sejak 17 Sep. Kolom-kolom itu karena itu ikut di-ADD di sini; `ALTER TABLE ADD COLUMN` yang
-- kolomnya sudah ada dilewati oleh runSqlScript (lihat catatan di src2/db/database.ts), jadi berkas ini aman
-- dijalankan pada KEDUA bentuk skema. Semua ALTER berada DI ATAS UPDATE: UPDATE tidak boleh menyentuh kolom
-- yang belum tentu ada.
-- ============================================================================================
--
-- CATATAN KOLOM LAMA: x_terkonfirmasi kini berarti "timeline X pernah terbaca" saja (sama dengan x_ada).
-- Bukti bahwa handle Fomo = handle X pindah ke identitas_verif — handle Fomo yang dipakai apa adanya sebagai
-- handle X hanya DUGAAN (5 dari 58 profil fomoscan yang diperiksa memang cocok; itu bukan bukti untuk 981 lain).
--
-- SIFAT: kolom rapor saja. Tidak membuka posisi, tidak memicu kartu, tidak menambah saringan.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris; potongan
-- yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan menaruh
-- ";" di akhir baris komentar, dan jangan menutup berkas dengan blok komentar.

-- (a) tambalan drift 076 — dilewati bila kolomnya memang sudah ada
ALTER TABLE kol_roster ADD COLUMN horizon TEXT;
ALTER TABLE kol_roster ADD COLUMN jam_puncak_med REAL;
ALTER TABLE kol_roster ADD COLUMN jam_2x_med REAL;
ALTER TABLE kol_roster ADD COLUMN hit_horizon REAL;
ALTER TABLE kol_roster ADD COLUMN hit7h REAL;
ALTER TABLE kol_roster ADD COLUMN tier_mcap TEXT;
ALTER TABLE kol_roster ADD COLUMN mcap_med REAL;
ALTER TABLE kol_roster ADD COLUMN dd_med REAL;
ALTER TABLE kol_roster ADD COLUMN n_rencana INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN n_call_backfill INTEGER NOT NULL DEFAULT 0;

-- (b) kolom baru 078
ALTER TABLE kol_roster ADD COLUMN x_ada INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN identitas_verif INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN identitas_sumber TEXT;
ALTER TABLE kol_roster ADD COLUMN horizon_sumber TEXT;
ALTER TABLE kol_roster ADD COLUMN hit30h REAL;
ALTER TABLE kol_roster ADD COLUMN n_call_prospektif INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN n_retrospektif INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN n_eligible24 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN n_eligible7d INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN n_eligible30d INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN n_pending24 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN n_pending7d INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN n_pending30d INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN n_eligible_horizon INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN n_pending_horizon INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN hit_horizon_prospektif REAL;
ALTER TABLE kol_roster ADD COLUMN n_eligible_horizon_pro INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN n_eligible_rug INTEGER NOT NULL DEFAULT 0;
ALTER TABLE kol_roster ADD COLUMN kelas_json TEXT NOT NULL DEFAULT '{}';

-- (c) baris lama memakai penyebut yang salah (seluruh call, termasuk yang belum matang). Dikosongkan supaya
-- tidak ada yang membacanya sebagai angka baru; tick roster berikutnya mengisi ulang seluruhnya dari x_sebut.
UPDATE kol_roster SET x_ada = x_terkonfirmasi, hit24 = NULL, hit7h = NULL, hit_horizon = NULL, horizon = NULL,
  status = 'belum', alasan = 'perlu hitung ulang: penyebut lama memakai call belum matang (migrasi 078)'
