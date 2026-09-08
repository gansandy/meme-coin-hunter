-- BUKU BESAR WALLET PER TOKEN ("kulitin wallet", bandarmology memecoin — arahan user
-- 3 Sep 2026): siapa masuk token apa, di MC berapa, untung berapa, masih pegang atau
-- tidak, tag perilakunya apa. Diisi dari top trader GMGN tiap penilaian penuh (upsert
-- per wallet+token). Dasar untuk: menandai solo smart wallet vs kelompok (co-buy),
-- profil "cara main" tiap wallet, dan konvergensi wallet dikenal pada token baru.
CREATE TABLE IF NOT EXISTS wallet_play (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  token_id INTEGER NOT NULL,
  first_seen INTEGER NOT NULL,       -- kapan kita pertama melihat wallet ini di token ini
  last_seen INTEGER NOT NULL,
  mcap_first_seen REAL,              -- MCAP token saat pertama terlihat (proksi "masuk di MC berapa")
  avg_cost REAL,                     -- harga rata-rata beli (dari GMGN)
  profit_usd REAL,                   -- PnL (realized+unrealized) menurut GMGN saat terakhir dilihat
  realized_usd REAL,
  usd_value REAL,                    -- nilai posisi saat terakhir dilihat
  buy_tx INTEGER,
  sell_tx INTEGER,
  masih_hold INTEGER,
  didebu INTEGER,
  tags TEXT,                         -- tag perilaku GMGN (csv)
  mencurigakan INTEGER,
  pegang_sejak INTEGER,              -- start_holding_at (detik epoch) → berapa awal dia masuk
  PRIMARY KEY (chain, wallet, token_id)
);
CREATE INDEX IF NOT EXISTS idx_wallet_play_wallet ON wallet_play(chain, wallet, last_seen DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_play_token ON wallet_play(token_id);
