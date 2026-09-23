-- BUKU CALL: WALLET & LABEL TOKEN (23 Sep 2026, perintah pemilik sesudah rangkuman Space Ponyin + temuan pemilik).
-- Semua MEREKAM saja (mode hanya data), tidak memutuskan dagang. Sumber: GMGN token_top_traders / token_holders
-- (start_holding_at, end_holding_at, realized_profit, native_transfer.name = sumber dana SOL/ETH pertama, native_balance,
-- amount_percentage) + token info (total_fee, open_timestamp, mcap).

-- 1) Hasil 5 & 15 menit (Solana: rata-rata pegang micin ±1 menit) + awal pump untuk mencari wallet pra-pump.
--    Diisi hanya saat lilin 1 menit (penilaian pertama ≤ 6 j) dan tidak ditimpa penilaian berikutnya (lilin 5 m).
ALTER TABLE buku_call_hasil ADD COLUMN puncak_5m REAL;                 -- kelipatan puncak 0..5 mnt terhadap harga_call
ALTER TABLE buku_call_hasil ADD COLUMN puncak_15m REAL;                -- kelipatan puncak 0..15 mnt
ALTER TABLE buku_call_hasil ADD COLUMN kelipatan_pengikut_15m REAL;    -- puncak 0..15 mnt / harga_masuk_pengikut
ALTER TABLE buku_call_hasil ADD COLUMN ts_mulai_pump INTEGER;          -- ms: lilin terendah sesudah call sebelum sentuh 2x pertama (≤ 7 h)

-- 2) Label per token (sekali, dekat waktu call pertama): jenis NEW PAIR vs LANJUTAN, rasio global fee : MC,
--    dan cek holder KHUSUS new pair (pemilik: sumber dana Coinbase lebih aman, saldo seragam = satu orang, ≤ 2 %/wallet).
CREATE TABLE IF NOT EXISTS buku_call_token (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  call_pertama_pada INTEGER NOT NULL,
  dicek_pada INTEGER NOT NULL,
  umur_menit_saat_call REAL,        -- dari open_timestamp GMGN (NULL = tidak diketahui)
  jenis TEXT,                       -- new_pair | lanjutan | NULL (umur tidak diketahui)
  mcap_usd REAL,
  total_fee_usd REAL,               -- (114: diganti nama total_fee_native, satuan SOL/ETH)
  rasio_fee_mc REAL,                -- (114: diganti nama fee_sol_per_10k)
  label_fee TEXT,                   -- sehat | rendah | NULL
  -- cek holder (hanya jenis = new_pair)
  holder_dicek INTEGER,             -- jumlah holder wallet (bukan pool) yang dinilai
  n_coinbase INTEGER,               -- dana pertama dari Coinbase
  n_cex_lain INTEGER,               -- dana pertama dari CEX lain (Binance, OKX, ...)
  n_funder_sama_maks INTEGER,       -- jumlah holder terbanyak yang didanai SATU alamat yang sama
  n_saldo_seragam_maks INTEGER,     -- jumlah holder terbanyak dengan saldo native identik (±0,5 %)
  maks_supply_pct REAL,             -- % supply terbesar satu wallet (bukan pool)
  n_lebih_2pct INTEGER,             -- jumlah wallet > 2 % supply
  label_holder TEXT,                -- bersih | curiga | NULL — lihat nilaiHolderNewPair()
  alasan_holder TEXT,
  PRIMARY KEY (chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_buku_call_token_jenis ON buku_call_token(jenis, call_pertama_pada DESC);

-- 3) Wallet yang ditemukan per call:
--    peran 'pra_call' = beli 1–10 mnt SEBELUM call lalu jual 0–30 mnt SESUDAH (kandidat wallet samping caller/tim)
--    peran 'pra_pump' = beli 2–15 mnt sebelum awal pump pada call yang tembus ≥ 2× (kandidat Super Smart Wallet)
CREATE TABLE IF NOT EXISTS buku_call_wallet (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  call_id INTEGER NOT NULL,
  caller TEXT NOT NULL,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  wallet TEXT NOT NULL,
  peran TEXT NOT NULL,              -- pra_call | pra_pump
  mulai_pegang INTEGER,             -- ms (start_holding_at)
  selesai_pegang INTEGER,           -- ms (end_holding_at; NULL = masih pegang)
  aktif_terakhir INTEGER,           -- ms (last_active_timestamp)
  beli_usd REAL,                    -- history_bought_cost
  jual_usd REAL,                    -- history_sold_income
  profit_realisasi_usd REAL,        -- realized_profit
  roi_realisasi REAL,               -- profit_realisasi / beli (NULL bila beli 0)
  pegang_menit REAL,
  masih_pegang INTEGER,             -- 0/1
  n_beli INTEGER,
  n_jual INTEGER,
  funder_nama TEXT,                 -- native_transfer.name (Coinbase/Binance/...), NULL = wallet biasa
  funder_alamat TEXT,
  saldo_native REAL,
  dicatat_pada INTEGER NOT NULL,
  UNIQUE (call_id, wallet, peran)
);
CREATE INDEX IF NOT EXISTS idx_bcw_wallet ON buku_call_wallet(wallet, peran);
CREATE INDEX IF NOT EXISTS idx_bcw_caller ON buku_call_wallet(caller, peran);
CREATE INDEX IF NOT EXISTS idx_bcw_call ON buku_call_wallet(call_id);

-- Penanda proses per call (supaya tiap call hanya dicek sekali per peran).
CREATE TABLE IF NOT EXISTS buku_call_wallet_cek (
  call_id INTEGER NOT NULL,
  peran TEXT NOT NULL,
  dicek_pada INTEGER NOT NULL,
  n_trader INTEGER,                 -- jumlah baris top trader yang dibaca (0 = GMGN kosong)
  n_cocok INTEGER,
  PRIMARY KEY (call_id, peran)
);

-- 4) Statistik wallet kandidat Super Smart Wallet (≥ 2 runner) dari GMGN wallet stats — ROI REALISASI, bukan win rate.
CREATE TABLE IF NOT EXISTS buku_call_ssw (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  dicek_pada INTEGER NOT NULL,
  n_runner INTEGER,                 -- jumlah runner berbeda tempat wallet ini masuk pra-pump
  winrate_pct REAL,
  pnl_30h_usd REAL,
  realisasi_usd REAL,
  modal_usd REAL,
  rasio_realisasi REAL,
  pegang_rata_detik REAL,
  tx_per_hari REAL,
  saldo_native REAL,
  PRIMARY KEY (chain, wallet)
);
