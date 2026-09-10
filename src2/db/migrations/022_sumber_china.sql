-- SUMBER CHINA (10 Sep 2026, riset docs/SUMBER-CHINA.md): kolektor PASIF leaderboard & feed fomo.family
-- dari 985monitor.xyz (cermin publik feed 听风 wind.jokkimon.club) dan tape rhtrenches.com (Robinhood).
-- Hanya arsip bahan riset/kandidat wallet; TIDAK dipakai keputusan beli/jual dan tidak memicu posisi.
CREATE TABLE IF NOT EXISTS sumber_china (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sumber TEXT NOT NULL,          -- '985monitor' | 'rhtrenches'
  jenis TEXT NOT NULL,           -- 'leaderboard' | 'alliance' | 'event' | 'trader'
  chain TEXT,                    -- 'bsc' | 'robinhood' | 'solana' | 'base' | NULL (leaderboard lintas chain)
  handle TEXT,                   -- handle fomo.family
  wallet TEXT,                   -- alamat EVM (hanya rhtrenches yang memberi)
  ca TEXT,                       -- alamat token (event beli/jual/tesis)
  skor REAL,                     -- pnl USD (leaderboard/trader) atau ukuran USD (event)
  peringkat INTEGER,             -- posisi di papan (leaderboard/trader)
  kunci TEXT NOT NULL UNIQUE,    -- kunci dedup per sumber
  json_mentah TEXT,
  pada INTEGER NOT NULL,         -- waktu kejadian menurut sumber (ms epoch)
  dicatat INTEGER NOT NULL       -- waktu disimpan bot (ms epoch)
);
CREATE INDEX IF NOT EXISTS idx_sumber_china_jenis ON sumber_china (sumber, jenis, pada);
CREATE INDEX IF NOT EXISTS idx_sumber_china_ca ON sumber_china (chain, ca, pada);
CREATE INDEX IF NOT EXISTS idx_sumber_china_wallet ON sumber_china (chain, wallet);
