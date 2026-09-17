-- JALUR CEPAT — PENGUKUR BAYANGAN (Riset M, 17 Sep 2026).
--
-- Hipotesis direktur: "edge ada di menit pertama; kita selalu terlambat" karena jalur kita adalah
--   trader beli on-chain → indexer → alert copyfomo → Telegram → bot → GMGN.
-- Riset M mengukur jalur itu dari data lama (docs/riset/hasil-m.md): alert copyfomo ternyata hanya
-- ±3 dtk (Solana) / ±2 dtk (Robinhood) di belakang blok — TAPI hanya 21 % alert Solana punya tape
-- padanan, jadi kita tidak tahu berapa banyak beli yang TIDAK pernah jadi alert sama sekali.
--
-- Tabel ini menampung jawabannya, direkam LANGSUNG dari chain (websocket Helius logsSubscribe per wallet):
-- tiap beli token oleh wallet KOL terpantau, dengan waktu blok & waktu kita melihatnya, lalu DIPASANGKAN
-- belakangan dengan alert copyfomo untuk (handle, token) yang sama.
--
-- PENGUKUR SAJA: tidak ada posisi paper/live yang dibuka dari tabel ini, tidak ada kartu Telegram.
-- Setelah 3–5 hari tabel ini menjawab: (a) berapa detik kita hemat dengan mendengar chain langsung,
-- (b) berapa persen beli KOL yang copyfomo lewatkan, (c) apakah detik-detik itu berharga (harga_45s).
CREATE TABLE IF NOT EXISTS cepat_deteksi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  handle TEXT,                     -- handle copyfomo pemilik wallet (fomo_wallet.handle)
  token TEXT NOT NULL,             -- mint/alamat token yang DIBELI
  symbol TEXT,
  tx TEXT NOT NULL,                -- signature Solana
  waktu_blok INTEGER,              -- ms, blockTime × 1000 (NULL bila RPC tidak memberi)
  waktu_deteksi INTEGER NOT NULL,  -- ms, saat baris ini ditulis (waktu_deteksi − waktu_blok = latensi jalur kita)
  usd REAL,                        -- nilai beli USD (USDC keluar, atau qty × harga_deteksi)
  qty REAL,                        -- jumlah token yang masuk ke wallet
  sol_keluar REAL,                 -- SOL/WSOL bersih keluar dari wallet (ui amount)
  harga_deteksi REAL,              -- harga USD token saat deteksi
  sumber_harga TEXT,               -- 'dexscreener' | 'tokens' | NULL
  -- ── kolom pasangan, diisi job pencocok tiap 60 dtk ──
  waktu_alert INTEGER,             -- kol_alert.pada untuk (handle, token) yang sama
  delta_alert_ms INTEGER,          -- waktu_alert − waktu_blok (positif = alert datang SESUDAH blok)
  harga_alert REAL,                -- harga yang tertulis di alert copyfomo
  harga_45s REAL,                  -- harga snapshot pertama ≥ waktu_blok + 45 dtk (nilai satu jeda masuk)
  cocok_pada INTEGER,              -- ms, kapan pencocokan terakhir dijalankan untuk baris ini
  tanpa_alert INTEGER NOT NULL DEFAULT 0 -- 1 = jendela pencocokan habis tanpa alert copyfomo padanan
);
-- satu baris per (transaksi, token): tx yang membeli dua token menghasilkan dua baris
CREATE UNIQUE INDEX IF NOT EXISTS uq_cepat_deteksi_tx ON cepat_deteksi(tx, token);
CREATE INDEX IF NOT EXISTS idx_cepat_deteksi_waktu ON cepat_deteksi(waktu_deteksi);
CREATE INDEX IF NOT EXISTS idx_cepat_deteksi_cocok ON cepat_deteksi(tanpa_alert, waktu_alert, waktu_blok);
CREATE INDEX IF NOT EXISTS idx_cepat_deteksi_handle ON cepat_deteksi(handle, token);
