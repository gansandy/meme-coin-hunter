-- CUITAN TOKOH dari pembaca X server browser (28 Sep 2026, perintah laptop P4): elonmusk, realDonaldTrump, cz_binance, toly,
-- saylor, nvidia, WhiteHouse, a1lon9 … — dibaca SKRIP (Chrome login X), dikirim lewat src2/alat/x-tokoh-masuk.ts.
-- Bahan radar katalis (kata kunci/cashtag tokoh → token lahir sesudahnya). Hanya CREATE.
CREATE TABLE IF NOT EXISTS x_tokoh (
  tweet_id TEXT PRIMARY KEY,
  handle TEXT NOT NULL,                -- huruf kecil tanpa @
  waktu INTEGER NOT NULL,              -- ms, waktu cuitan
  teks TEXT NOT NULL,
  url TEXT NOT NULL,
  ticker_json TEXT,                    -- ["DOGE", …] dari $CASHTAG
  ca_json TEXT,                        -- CA EVM/Solana di teks
  diterima_pada INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_x_tokoh_waktu ON x_tokoh(waktu);
CREATE INDEX IF NOT EXISTS idx_x_tokoh_handle ON x_tokoh(handle, waktu DESC);
