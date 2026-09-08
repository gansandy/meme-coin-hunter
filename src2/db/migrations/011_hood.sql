-- HOOD INTEL (hood.vantis.sh) — call/alert mereka disimpan utuh supaya edge-nya bisa
-- diukur sebelum dipercaya (sama seperti KOL Fomo): "called at $35.6k MC → now $185k".
CREATE TABLE IF NOT EXISTS hood_alerts (
  id INTEGER PRIMARY KEY,          -- id dari HOOD (unik)
  ts INTEGER NOT NULL,             -- ms epoch
  kind TEXT NOT NULL,              -- runner | kol-converge | coil-breakout | launch-momentum | milestone | honeypot-flag | …
  addr TEXT,
  sym TEXT,
  title TEXT,
  body TEXT,
  score INTEGER,
  mcap_saat REAL,                  -- MC yang tertulis di badan alert saat call
  disimpan INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hood_alerts_ts ON hood_alerts(ts);
CREATE INDEX IF NOT EXISTS idx_hood_alerts_addr ON hood_alerts(addr);
