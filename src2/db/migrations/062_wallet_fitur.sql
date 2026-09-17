-- RISET Q — "DUMB MONEY / EXIT LIQUIDITY" (17 Sep 2026, ide user).
-- Backtest 15 hari (docs/riset/hasil-q.md) menemukan satu sinyal kuat (kerumunan wallet Dumb membeli di dekat
-- puncak → peluang jatuh ≥30 %/60 mnt naik jauh di atas basis) tetapi TIDAK ADA sel yang lolos aturan `evaluasi`
-- lib-bt sebagai strategi uang. Sebabnya bukan idenya, melainkan data: fitur per trade dihitung ULANG dari
-- token_snapshots setiap kali riset dijalankan, jadi hanya token yang kebetulan punya snapshot yang bisa dipakai,
-- dan skor wallet tidak pernah tersimpan sehingga tidak bisa dipakai bot saat itu juga.
--
-- Dua tabel di bawah memperbaiki itu: `wallet_trade_fitur` merekam fitur SETIAP beli tape saat kejadian
-- (harga, posisi terhadap zona support struktural, kenaikan sebelum beli, average-up, dst.) dan hasil 60 menitnya,
-- `wallet_skor` menyimpan skor Dumb/Smart per wallet per hari (walk-forward: hari D hanya dari trade < D).
-- Diisi src2/belajar/walletFitur.ts — pengumpul MURNI dari tape yang sudah masuk, TANPA API baru,
-- tidak membuka posisi, tidak mengirim kartu.
CREATE TABLE IF NOT EXISTS wallet_trade_fitur (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sumber TEXT NOT NULL,              -- 'rh_tape' | 'wb_tape'
  sumber_id INTEGER NOT NULL,        -- id baris tape asal (dedup)
  ts INTEGER NOT NULL,               -- waktu beli (ms)
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,              -- huruf kecil
  handle TEXT,
  token_id INTEGER NOT NULL,
  usd REAL NOT NULL,
  harga REAL NOT NULL,               -- harga token saat beli (snapshot ±90 dtk)
  -- posisi entry (struktur, BUKAN "turun x % dari ATH")
  zona_skor REAL NOT NULL DEFAULT 0,       -- skor zona support struktural yang sedang disentuh (0 = di luar zona valid)
  zona_lo REAL, zona_hi REAL,              -- batas zona itu (untuk SL di bawah zona)
  zona_komponen TEXT,                      -- komponen yang menyusun zona, dipisah koma
  n_zona_valid INTEGER NOT NULL DEFAULT 0, -- berapa zona valid terlihat (bahan scaling 1-1-2-4)
  struktur TEXT,                           -- BOS_NAIK | BOS_TURUN | CHOCH_NAIK | CHOCH_TURUN | NETRAL
  posisi_1h REAL, posisi_6h REAL,          -- (p − low) / (high − low) pada jendela itu
  dari_puncak_6h REAL,                     -- p / high6h (level NAIF; disimpan hanya sebagai pembanding)
  -- konteks kenaikan & perilaku
  naik_5m REAL, naik_15m REAL, naik_60m REAL,
  beli_ke_n INTEGER NOT NULL DEFAULT 1,    -- beli ke-berapa wallet ini di token ini dalam 6 jam
  avg_up INTEGER NOT NULL DEFAULT -1,      -- 1 = average-up, 0 = average-down, −1 = beli pertama
  jarak_vwap_1h REAL, jarak_ema20 REAL,
  setelah_impuls INTEGER NOT NULL DEFAULT 0,
  smart_jual_15m INTEGER NOT NULL DEFAULT 0,
  size_rasio REAL,
  -- hasil (diisi saat jendela 60 mnt sudah tertutup; TIDAK pernah dipakai sebagai fitur)
  ret_60 REAL, maks_60 REAL, min_60 REAL,
  label_exit_liq INTEGER, label_turun30 INTEGER, label_naik30 INTEGER,
  dibuat_pada INTEGER NOT NULL,
  UNIQUE (sumber, sumber_id)
);
CREATE INDEX IF NOT EXISTS idx_wtf_wallet ON wallet_trade_fitur(chain, wallet, ts);
CREATE INDEX IF NOT EXISTS idx_wtf_token_ts ON wallet_trade_fitur(token_id, ts);
CREATE INDEX IF NOT EXISTS idx_wtf_ts ON wallet_trade_fitur(ts);

-- Skor per wallet per hari. WALK-FORWARD: baris hari D dihitung hanya dari wallet_trade_fitur dengan ts < D
-- (dan jendela hasilnya sudah tertutup), supaya backtest maupun bot memakai angka yang benar-benar ada saat itu.
CREATE TABLE IF NOT EXISTS wallet_skor (
  hari TEXT NOT NULL,                -- 'YYYY-MM-DD' (UTC)
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  n INTEGER NOT NULL,
  r_pucuk REAL NOT NULL,             -- bagian beli dalam 10 % dari puncak 6 jam
  r_avg_up REAL NOT NULL,
  r_exit_liq REAL NOT NULL,
  r_dip REAL NOT NULL,               -- bagian beli di dalam zona support valid
  hit REAL NOT NULL,                 -- bagian beli yang naik ≥ 30 % dalam 60 mnt
  hold_med_menit REAL,
  skor_dumb REAL NOT NULL,
  skor_smart REAL NOT NULL,
  diperbarui_pada INTEGER NOT NULL,
  PRIMARY KEY (hari, chain, wallet)
);
CREATE INDEX IF NOT EXISTS idx_wallet_skor_hari ON wallet_skor(hari, skor_dumb DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_skor_wallet ON wallet_skor(chain, wallet, hari);
