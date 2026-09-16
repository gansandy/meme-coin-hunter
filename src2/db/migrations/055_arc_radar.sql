-- Radar Arc (16 Sep 2026): user "kenapa koin bagus sebanyak ini tidak ada yang kamu track?" — FAZE +4.036 %/6 jam,
-- INDEX +1.479 %, PEPE +866 %, RADIAN +631 % lewat tanpa kartu karena penemuan Arc bergantung pada daftar pendek
-- GeckoTerminal (sering 429) + 6 token volume teratas. Radar membaca SEMUA swap Arc langsung dari rantai
-- (PoolManager V4, pool V3, pool V2) dan menilai tiap pool berpasangan USDC.

-- Peta pool → token (hanya pool yang salah satu sisinya USDC: native 0x0 18 desimal atau ERC-20 0x3600 6 desimal)
CREATE TABLE IF NOT EXISTS arc_pool (
  id TEXT PRIMARY KEY,             -- V4: poolId (bytes32) · V3/V2: alamat kontrak pool (huruf kecil)
  jenis TEXT NOT NULL,             -- 'v4' | 'v3' | 'v2'
  token TEXT,                      -- alamat token non-USDC (NULL = pool bukan pasangan USDC → diabaikan)
  usdc_sisi INTEGER,               -- 0 = USDC adalah currency0/token0, 1 = currency1/token1
  usdc_dec INTEGER,                -- 18 (native) atau 6 (ERC-20)
  token_dec INTEGER,
  simbol TEXT,
  nama TEXT,
  supply REAL,                     -- totalSupply / 10^desimal (untuk perkiraan market cap)
  blok_lahir INTEGER,
  pada_lahir INTEGER,              -- ms; dari blok Initialize (V4) atau pertama terlihat
  pada_catat INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_arc_pool_token ON arc_pool(token);

-- Ember 5 menit per pool: jumlah swap, arah, volume USD, harga buka/tutup/maks/min (USD per token)
CREATE TABLE IF NOT EXISTS arc_pool_5m (
  pool_id TEXT NOT NULL,
  ember INTEGER NOT NULL,          -- awal ember (ms, kelipatan 5 menit)
  n_swap INTEGER NOT NULL DEFAULT 0,
  n_beli INTEGER NOT NULL DEFAULT 0,
  n_jual INTEGER NOT NULL DEFAULT 0,
  vol_usd REAL NOT NULL DEFAULT 0,
  harga_buka REAL,
  harga_tutup REAL,
  harga_maks REAL,
  harga_min REAL,
  PRIMARY KEY (pool_id, ember)
);
CREATE INDEX IF NOT EXISTS idx_arc_pool_5m_ember ON arc_pool_5m(ember);
