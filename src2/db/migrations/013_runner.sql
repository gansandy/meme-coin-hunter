-- Lapisan intel sendiri ala HOOD untuk semua chain (arahan user 4 Sep 2026 dini hari):
-- snapshot menyimpan volume 1 jam & beli/jual 1 jam agar "lonjakan vs baseline token itu
-- sendiri" bisa dihitung; wallet_runner = wallet pintar turunan sendiri (pembeli awal
-- token yang terbukti runner, ≥2 kali).
ALTER TABLE token_snapshots ADD COLUMN vol1h_usd REAL;
ALTER TABLE token_snapshots ADD COLUMN buys1h INTEGER;
ALTER TABLE token_snapshots ADD COLUMN sells1h INTEGER;
CREATE TABLE IF NOT EXISTS wallet_runner (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  hits INTEGER NOT NULL,           -- berapa runner terbukti yang dia masuki lebih awal
  tokens_json TEXT,                -- [{id, symbol, x, masukMenit}]
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (chain, wallet)
);
