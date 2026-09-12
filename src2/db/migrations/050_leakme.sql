-- leak.me | Crypto KOL Tracker (channel Telegram @leakmealpha, user 12 Sep 2026): pos "NEW PROJECT / LIVE CAMPAIGN / …
-- @handle … N KOLs we track followed in the last 24h". Tanpa CA → simbol+chain dipetakan ke token (DB / DexScreener).
CREATE TABLE IF NOT EXISTS leakme_sinyal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,
  dm_id INTEGER,
  msg_id INTEGER,
  label TEXT,
  handle_x TEXT,
  simbol TEXT,
  chain TEXT,
  n_kol INTEGER,
  pair TEXT,
  teks TEXT,
  token_id INTEGER,
  ca TEXT,
  status TEXT NOT NULL DEFAULT 'baru',
  diproses_pada INTEGER,
  UNIQUE(dm_id)
);
CREATE INDEX IF NOT EXISTS idx_leakme_pada ON leakme_sinyal(pada DESC);
CREATE INDEX IF NOT EXISTS idx_leakme_token ON leakme_sinyal(token_id);
