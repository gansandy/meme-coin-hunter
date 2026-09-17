-- PAPAN FEE CLAWRENA / CLAWPUMP (17 Sep 2026) — narasi jenis baru yang ditunjukkan pemilik lewat tweet KOL
-- Indonesia @Andri_Snnn ("$PUMPRPG maxi") dan @yizhuosol ("$MADE on TOP"): proyek diperingkat menurut
-- PENDAPATAN FEE 24 JAM + BUYBACK SOL, bukan menurut hype. Ini narasi "pendapatan-fee/buyback".
--
-- Sumber: halaman publik https://clawpump.tech/analytics (SSR Next.js) yang MEMUAT data lengkap per proyek di
-- payload React Flight: mint, symbol, xHandle, grossFeesSol, platformFeesSol, buybackSol, volume24hUsd,
-- firstFeeAt/lastFeeAt. Diuji 17 Sep 2026: HTTP 200, tanpa login, tanpa kunci, ~283 KB. Tidak ada endpoint JSON
-- resmi (/api/leaderboard → 404), jadi kita mengurai payload halaman; parser sengaja toleran dan gagal-diam.
--
-- Satu baris = satu proyek pada satu tick (snapshot), supaya "fee naik berapa dalam 24 jam" bisa dihitung
-- dari selisih dua snapshot tanpa look-ahead. Pengumpul murni: tidak membuka posisi, tidak mengirim kartu.
CREATE TABLE IF NOT EXISTS clawrena_fee (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,                  -- ms, awal tick (dibulatkan: satu tick = satu ts)
  mint TEXT NOT NULL,                   -- alamat token Solana
  symbol TEXT,
  project_name TEXT,
  x_handle TEXT,
  peringkat INTEGER,                    -- urutan menurut fee kotor (1 = teratas) pada tick ini
  gross_fees_sol REAL,
  platform_fees_sol REAL,
  buyback_sol REAL,
  buyback_usd REAL,
  volume_sol REAL,
  volume_usd REAL,
  volume24h_usd REAL,
  collections INTEGER,
  first_fee_at INTEGER,                 -- ms
  last_fee_at INTEGER                   -- ms
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_clawrena_fee ON clawrena_fee(ts, mint);
CREATE INDEX IF NOT EXISTS idx_clawrena_mint ON clawrena_fee(mint, ts DESC);
CREATE INDEX IF NOT EXISTS idx_clawrena_ts ON clawrena_fee(ts DESC);
