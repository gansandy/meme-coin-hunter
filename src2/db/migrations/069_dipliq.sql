-- DIPLIQ SHADOW PROSPEKTIF (17 Sep 2026) -- sel DIP-40 x tier likuiditas $150-500k x exit E3 yang dibekukan
-- di docs/riset/hasil-dipliq.md + docs/riset/RANCANGAN-DIPLIQ.md, dipasang sebagai bayangan TANPA kartu.
--
-- Kenapa tabel ini ada: vonis riset 17 Sep adalah "nyaris" -- sel itu lolos evaluasi pusat DAN stres DAN
-- ketiga kontrol, tetapi hanya punya 14 token unik terisi dan 62 % untungnya dari SATU token (PAID). Yang
-- kurang adalah TOKEN UNIK BARU, bukan ambang baru. Karena itu di sini kita merekam SETIAP sinyal (masuk,
-- tanpa_quote, ditolak beserta alasannya) supaya penyebutnya tidak pernah hilang, dan merekam QUOTE ROUNDTRIP
-- NYATA pada ukuran yang benar-benar dipakai -- pengganti tabel biaya 8 token/satu waktu yang menjadi
-- keterbatasan nomor 1 riset itu.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Potongan
-- yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan pernah
-- menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

-- Satu baris per PEMICU dip terkonfirmasi (satu per alert KOL). status = masuk | tanpa_quote | ditolak.
CREATE TABLE IF NOT EXISTS dipliq_sinyal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,              -- waktu keputusan (tick job)
  chain TEXT NOT NULL,
  token_id INTEGER,
  address TEXT NOT NULL,
  symbol TEXT,
  alert_pada INTEGER NOT NULL,        -- alert KOL beli yang membuka jendela 6 jam
  konfirmasi_ts INTEGER,              -- ts snapshot bacaan ke-2 tanpa low baru
  puncak REAL,                        -- puncak berjalan sejak alert
  low REAL,                           -- low dip yang dikonfirmasi
  harga REAL,                         -- harga pada snapshot konfirmasi
  dip_pct REAL,                       -- (low/puncak - 1) * 100
  liq_usd REAL,                       -- liquidity_usd pada snapshot konfirmasi
  tier TEXT,
  umur_menit REAL,                    -- umur token saat alert
  status TEXT NOT NULL,
  alasan TEXT,
  pos_38 INTEGER,                     -- id posisi paper DL38
  pos_8 INTEGER,                      -- id posisi paper DL8
  roundtrip_38 REAL,                  -- rugi putaran terukur (%) pada $38 saat keputusan masuk
  roundtrip_8 REAL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_dipliq_sinyal_alert ON dipliq_sinyal(chain, address, alert_pada);
CREATE INDEX IF NOT EXISTS idx_dipliq_sinyal_pada ON dipliq_sinyal(pada DESC);
CREATE INDEX IF NOT EXISTS idx_dipliq_sinyal_status ON dipliq_sinyal(status, pada DESC);

-- Quote roundtrip NYATA (Jupiter lite-api) pada ukuran yang benar-benar dipakai, saat keputusan MASUK dan
-- saat keputusan KELUAR. Dua kaki dipisah >= 1 dtk; outAmount Jupiter SUDAH sesudah fee AMM -- jangan
-- menambahkan fee lagi di atasnya.
CREATE TABLE IF NOT EXISTS dipliq_quote (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sinyal_id INTEGER,
  position_id INTEGER,
  pada INTEGER NOT NULL,
  fase TEXT NOT NULL,                 -- masuk | keluar
  chain TEXT NOT NULL,
  address TEXT NOT NULL,
  modal_usd REAL NOT NULL,
  sol_usd REAL,
  lamport_masuk TEXT,
  out_beli TEXT,                      -- outAmount kaki 1 (token), TEXT karena bisa > 2^53
  out_jual TEXT,                      -- outAmount kaki 2 (lamport kembali)
  impact_beli REAL,
  impact_jual REAL,
  roundtrip_pct REAL,
  ms_beli INTEGER,
  ms_jual INTEGER,
  gagal TEXT
);
CREATE INDEX IF NOT EXISTS idx_dipliq_quote_sinyal ON dipliq_quote(sinyal_id);
CREATE INDEX IF NOT EXISTS idx_dipliq_quote_pos ON dipliq_quote(position_id, fase);
CREATE INDEX IF NOT EXISTS idx_dipliq_quote_pada ON dipliq_quote(pada DESC);
