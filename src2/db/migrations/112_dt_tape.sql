-- PEREKAM DEGENTAPE (23 Sep 2026) -- tape publik trade wallet yang dilacak (±1.046 wallet, semua chain),
-- degentape.com/api/tape & wss://degentape.com/ws. Simpan APA ADANYA (semua kind: swap/airdrop/...) -- hanya
-- kind='swap' yang dihitung beli/jual di pemakai hilir (src2/belajar/bukuCall.ts). id = id degentape sendiri
-- (bukan AUTOINCREMENT) supaya insert idempoten lewat INSERT OR IGNORE / ON CONFLICT DO NOTHING.
--
-- PENTING (diverifikasi dari contoh nyata API): untuk baris chain='solana', kolom `wallet` mentah berisi
-- alamat EVM akun Fomo, alamat Solana SEBENARNYA ada di kolom `solana`. Kita simpan KEDUANYA:
--   wallet_akun  = kolom `wallet` mentah (akun Fomo, EVM meski chain solana)
--   wallet_chain = alamat yang BENAR di chain baris ini (solana untuk chain solana, wallet untuk EVM)
CREATE TABLE IF NOT EXISTS dt_tape (
  id INTEGER PRIMARY KEY,           -- id dari degentape (BUKAN autoincrement lokal)
  chain TEXT NOT NULL,
  tx TEXT,
  wallet_akun TEXT,                 -- kolom `wallet` API apa adanya (akun Fomo/EVM)
  wallet_chain TEXT,                -- alamat yang benar di chain baris ini (solana|wallet sesuai chain)
  handle TEXT,                      -- @handle KOL/wallet yang dilacak (kolom `handle` API), boleh NULL
  followers INTEGER,
  platform TEXT,                    -- "fomo", dst.
  side TEXT,                        -- buy | sell
  kind TEXT,                        -- swap | airdrop | ... ; HANYA swap dihitung beli/jual di hilir
  token TEXT,                       -- kunciCa(chain, ca) dari src2/pipa/identitas.ts
  symbol TEXT,
  usd REAL,
  price REAL,
  mcap REAL,
  first_buy INTEGER,                -- 0/1
  is_stock INTEGER,                 -- 0/1
  verified INTEGER,                 -- 0/1
  flags_json TEXT,                  -- JSON array (mis. ["airdrop"])
  ts INTEGER NOT NULL,              -- milidetik epoch (API detik * 1000)
  diterima_pada INTEGER NOT NULL    -- milidetik epoch saat kolektor menyimpan baris ini
);
CREATE INDEX IF NOT EXISTS idx_dt_tape_wallet_ts ON dt_tape(wallet_chain, ts DESC);
CREATE INDEX IF NOT EXISTS idx_dt_tape_token_ts ON dt_tape(token, ts DESC);
CREATE INDEX IF NOT EXISTS idx_dt_tape_handle_ts ON dt_tape(handle, ts DESC);
