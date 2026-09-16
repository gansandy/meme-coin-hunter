-- Papan trader Arc (16 Sep 2026): hasil pindaian on-chain pool V4 Arc per jendela waktu.
-- Arc belum diliput copyfomo/GMGN, jadi wallet on-chain = satu-satunya sumber "siapa trader bagus di sana".
CREATE TABLE IF NOT EXISTS arc_trader (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wallet TEXT NOT NULL,
  pada INTEGER NOT NULL,          -- akhir jendela pindaian (ms)
  blok_awal INTEGER NOT NULL,
  blok_akhir INTEGER NOT NULL,
  beli_usd REAL NOT NULL DEFAULT 0,
  jual_usd REAL NOT NULL DEFAULT 0,
  net_usd REAL NOT NULL DEFAULT 0, -- jual - beli pada jendela ini (bukan PnL penuh: sisa pegangan tidak dihitung)
  token_n INTEGER NOT NULL DEFAULT 0,
  tx_n INTEGER NOT NULL DEFAULT 0,
  detail_json TEXT                 -- {"token":{"<ca>":{"b":usd,"j":usd}}}
);
CREATE INDEX IF NOT EXISTS idx_arc_trader_pada ON arc_trader(pada);
CREATE INDEX IF NOT EXISTS idx_arc_trader_wallet ON arc_trader(wallet, pada);
