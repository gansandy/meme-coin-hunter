-- WHOBOUGHT (10 Sep 2026, riset docs/WHOBOUGHT.md): kolektor PASIF tape swap trader fomo.family / pump.fun
-- dari whobought.xyz ("who's buying what, live"; backend OpenDEX). Satu baris = satu swap (id_sumber = txHash:index).
-- Hanya arsip bahan riset/kandidat wallet; TIDAK dipakai keputusan beli/jual, tidak memicu posisi, tidak menulis fomo_wallet.
CREATE TABLE IF NOT EXISTS wb_tape (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  id_sumber TEXT NOT NULL UNIQUE,  -- id dari whobought ("<txHash>:<idx>")
  ts_ms INTEGER NOT NULL,          -- waktu swap menurut sumber (ms epoch UTC)
  chain TEXT NOT NULL,             -- 'solana' | 'bsc' | 'robinhood' | 'base'
  sumber TEXT NOT NULL,            -- 'FOMO' | 'PUMPFUN' | 'KOL' (label yang dipilih)
  handle TEXT,                     -- handle fomo.family / pump.fun (bisa NULL untuk label tanpa handle)
  wallet TEXT,                     -- alamat wallet trader (base58 Solana / 0x EVM)
  side TEXT NOT NULL,              -- 'BUY' | 'SELL'
  usd REAL,                        -- nilai swap USD
  token_symbol TEXT,
  token_name TEXT,
  pair_address TEXT,
  token_address TEXT,              -- alamat token (bila ada)
  json_mentah TEXT,
  diterima_pada INTEGER NOT NULL   -- waktu disimpan bot (ms epoch)
);
CREATE INDEX IF NOT EXISTS idx_wb_tape_chain_ts ON wb_tape (chain, ts_ms);
CREATE INDEX IF NOT EXISTS idx_wb_tape_wallet ON wb_tape (chain, wallet);
CREATE INDEX IF NOT EXISTS idx_wb_tape_handle ON wb_tape (chain, handle);
CREATE INDEX IF NOT EXISTS idx_wb_tape_token ON wb_tape (chain, token_address, ts_ms);
