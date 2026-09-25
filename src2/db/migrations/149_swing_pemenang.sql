-- 25 Sep 2026: sinyal beli/jual DOMPET SWING PEMENANG (tipe B: beli di dasar rentang 7 hari, jual di atap; dari transaksi nyata GMGN)
-- yang terbaca perekam rh_swap. Dipakai menilai "ikut beli saat dia beli, jual saat dia jual" dengan harga nyata. Hanya CREATE.
CREATE TABLE IF NOT EXISTS swing_sinyal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rh_rowid INTEGER NOT NULL UNIQUE,     -- rowid rh_swap sumber (idempoten)
  pada INTEGER NOT NULL,                -- ms waktu swap
  wallet TEXT NOT NULL,
  token TEXT NOT NULL,
  arah INTEGER NOT NULL,                -- 1 beli, 0 jual
  usd REAL,
  jumlah_token TEXT,
  dicatat_pada INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_swing_sinyal_token ON swing_sinyal(token, pada);
CREATE INDEX IF NOT EXISTS idx_swing_sinyal_wallet ON swing_sinyal(wallet, pada);
