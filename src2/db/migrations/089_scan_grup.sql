-- GRUP SCAN (Rick / TokenScan) SEBAGAI SUMBER DATA YANG DICATAT -- 18 Sep 2026.
--
-- Pemilik membuat satu grup Telegram khusus berisi bot pemindai Rick (RickBurpBot) dan TokenScan, lalu
-- mengizinkan bot ini MENGIRIM alamat kontrak ke grup itu lewat sesi akunnya. Bot API tidak bisa dipakai
-- (bot Telegram tidak menerima pesan dari bot lain), jadi jalurnya sesi MTProto (GramJS).
--
-- IZIN PEMILIK SANGAT SEMPIT, dan tabel ini adalah BUKU BESARNYA: setiap kiriman dicatat SEBELUM dikirim
-- dan balasannya ditempel ke baris yang sama. Kalau ada kiriman yang tidak ada di sini, berarti ada jalur
-- lain -- dan jalur lain tidak boleh ada. Kolom `teks_mentah` disimpan apa adanya supaya parser bisa
-- diperbaiki belakangan tanpa mengirim ulang apa pun (kuota grup = kuota nyata, bukan sumber tak terbatas).
--
-- FIELD YANG TIDAK TERBACA DISIMPAN NULL, TIDAK PERNAH 0. Kartu scan bot pihak ketiga sering menghilangkan
-- baris yang datanya tidak mereka punya; membaca baris hilang sebagai "bundle 0 %" akan membuat token yang
-- tidak diperiksa terlihat lebih bersih daripada token yang diperiksa.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris.
-- Potongan yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START.
-- Jangan pernah menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

CREATE TABLE IF NOT EXISTS scan_bot (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ca TEXT NOT NULL,
  chain TEXT,                        -- chain yang KITA kira saat meminta (bisa null; bot yang menjawab)
  diminta_pada INTEGER NOT NULL,     -- ms, ditulis SEBELUM pesan dikirim
  sumber_permintaan TEXT NOT NULL,   -- cek | kartu | latar  (prioritas antrean, sekaligus audit)
  chat_id TEXT,                      -- chat tujuan APA ADANYA -- bukti bahwa hanya satu chat yang disentuh
  msg_id_kirim INTEGER,              -- id pesan kita di grup (null = gagal terkirim)
  teks_kirim TEXT,                   -- isi persis yang dikirim (selalu CA atau perintah pindai)
  bot TEXT,                          -- username pembalas apa adanya (rickburpbot / tokenscan...)
  dibalas_pada INTEGER,
  msg_id_balas INTEGER,
  latensi_ms INTEGER,                -- dibalas_pada - diminta_pada
  teks_mentah TEXT,                  -- balasan APA ADANYA (bahan perbaikan parser)
  json_terurai TEXT,                 -- DataScan hasil parser; null = belum/ tidak terurai
  terbaca_n INTEGER,                 -- berapa field terisi -- mutu parser per balasan, bukan mutu token
  gagal INTEGER NOT NULL DEFAULT 0,  -- 1 = tidak ada balasan sah / kirim gagal
  timeout INTEGER NOT NULL DEFAULT 0,-- 1 = lewat tungguBalasDetik tanpa balasan
  alasan TEXT
);

CREATE INDEX IF NOT EXISTS idx_scan_bot_ca ON scan_bot(ca, diminta_pada);
CREATE INDEX IF NOT EXISTS idx_scan_bot_pada ON scan_bot(diminta_pada);

ALTER TABLE observasi_ledger ADD COLUMN scan_pada INTEGER;
ALTER TABLE observasi_ledger ADD COLUMN scan_bot TEXT;
ALTER TABLE observasi_ledger ADD COLUMN scan_bundle_pct REAL;
ALTER TABLE observasi_ledger ADD COLUMN scan_sniper_pct REAL;
ALTER TABLE observasi_ledger ADD COLUMN scan_top10_pct REAL;
ALTER TABLE observasi_ledger ADD COLUMN scan_dev_pct REAL;
ALTER TABLE observasi_ledger ADD COLUMN scan_fresh_pct REAL;
ALTER TABLE observasi_ledger ADD COLUMN scan_insider_pct REAL;
ALTER TABLE observasi_ledger ADD COLUMN scan_holder INTEGER;
ALTER TABLE observasi_ledger ADD COLUMN scan_dex_paid INTEGER;
ALTER TABLE observasi_ledger ADD COLUMN scan_json TEXT;

CREATE INDEX IF NOT EXISTS idx_obs_scan ON observasi_ledger(scan_pada)
