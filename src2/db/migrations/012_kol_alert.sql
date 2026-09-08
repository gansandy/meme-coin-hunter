-- Alert transaksi trader terpantau dari @copyfomo_bot (36 trader, dinyalakan 3 Sep 2026 23:15).
-- Riset bandarmology: siapa masuk apa, di MC berapa, umur berapa, keluar berapa kali lipat.
CREATE TABLE IF NOT EXISTS kol_alert (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,
  handle TEXT NOT NULL,
  arah TEXT NOT NULL,              -- beli | jual
  symbol TEXT,
  nama TEXT,
  chain TEXT,
  ca TEXT,
  size_usd REAL,
  harga REAL,
  mcap_usd REAL,
  umur_menit REAL,
  pair TEXT,
  kelipatan REAL,                  -- "sold at 12x" / "since their first buy 1.8x"
  teks TEXT
);
CREATE INDEX IF NOT EXISTS idx_kol_alert_pada ON kol_alert(pada DESC);
CREATE INDEX IF NOT EXISTS idx_kol_alert_ca ON kol_alert(ca);
CREATE INDEX IF NOT EXISTS idx_kol_alert_handle ON kol_alert(handle);
