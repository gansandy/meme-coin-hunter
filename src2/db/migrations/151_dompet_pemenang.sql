-- DOMPET PEMENANG PEGANG LAMA (26 Sep 2026, pemilik: "data wallet pemenang yang hold lama. Pemain ini biasanya pemenang
-- dan profit. Yang harus didata"). HANYA DATA — tidak membuka posisi, tidak mengirim kartu. Job `pemenang-lama`
-- (src2/belajar/pemenangLama.ts) mengambil GMGN token_top_traders untuk token Solana/Robinhood yang sesudah call/alert
-- pertama kita mencapai puncak >= kelipatanMin x. Hanya CREATE.

-- Satu baris per (chain, wallet, token) — PENGAMBILAN TERAKHIR (upsert; ambil ulang tiap >= ambilUlangJam menimpa baris).
-- Baris pool/program, token dari transfer, mencurigakan, dan label sniper/bundler/bot/dev TETAP disimpan, ditandai
-- `dibuang` = 1 + `alasan_buang`; agregat papanDompetPemenang() mengecualikannya.
CREATE TABLE IF NOT EXISTS dompet_pemenang_token (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,             -- kunciCa: EVM huruf kecil, Solana ejaan asli
  ca TEXT NOT NULL,
  diambil_pada INTEGER NOT NULL,    -- ms
  profit_usd REAL,                  -- GMGN profit (realisasi + belum realisasi)
  realized_usd REAL,
  unrealized_usd REAL,
  modal_usd REAL,                   -- history_bought_cost (fallback total_cost/cost)
  avg_cost REAL,                    -- harga beli rata-rata USD/token (fallback history_bought_cost / buy_amount_cur)
  mc_masuk REAL,                    -- avg_cost x circulating_supply token saat diambil (null bila salah satu tak ada)
  rasio_puncak REAL,                -- avg_cost / harga puncak token = MC masuk ÷ MC puncak (supply saling menghapus)
  mulai_pegang INTEGER,             -- ms (start_holding_at)
  selesai_pegang INTEGER,           -- ms; NULL = masih pegang
  lama_pegang_jam REAL,             -- (selesai atau diambil_pada) − mulai
  n_beli INTEGER,
  n_jual INTEGER,
  persen_terjual REAL,              -- 0..100 (sell_amount_percentage GMGN adalah pecahan 0..1)
  dari_transfer INTEGER NOT NULL DEFAULT 0,  -- 1 = token terutama datang lewat transfer, bukan beli
  label TEXT,                       -- tags + maker_token_tags (+ wallet_tag_v2 non-TOPn), ringkas
  twitter TEXT,
  sumber_dana TEXT,                 -- native_transfer ringkas: "nama|dari_alamat|jumlah"
  addr_type INTEGER,
  pool INTEGER NOT NULL DEFAULT 0,  -- 1 = addr_type ≠ 0 atau exchange terisi
  mencurigakan INTEGER NOT NULL DEFAULT 0,   -- is_suspicious GMGN
  label_bot INTEGER NOT NULL DEFAULT 0,      -- 1 = label sniper/bundler/bot/dev
  dibuang INTEGER NOT NULL DEFAULT 0,        -- 1 = dikecualikan dari agregat (lihat alasan_buang)
  alasan_buang TEXT,
  PRIMARY KEY (chain, wallet, ca)
);
CREATE INDEX IF NOT EXISTS idx_dompet_pemenang_token_chain ON dompet_pemenang_token(chain, dibuang, wallet);
CREATE INDEX IF NOT EXISTS idx_dompet_pemenang_token_ca ON dompet_pemenang_token(chain, ca);

-- Pengambilan terakhir per token pemenang (dasar jeda ambil ulang & konteks papan).
CREATE TABLE IF NOT EXISTS dompet_pemenang_ambil (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  diambil_pada INTEGER NOT NULL,    -- ms
  sumber TEXT,                      -- buku_call | nadir | buku_call+nadir
  kelipatan REAL,                   -- puncak ÷ harga call/alert pertama (maks antar sumber)
  pertama_pada INTEGER,             -- ms call/alert pertama yang dipakai sebagai acuan
  harga_acuan REAL,                 -- harga call/alert pertama
  harga_puncak REAL,                -- maks(harga_acuan x kelipatan, ath_price GMGN)
  supply REAL,                      -- circulating_supply GMGN (null bila token info gagal)
  simbol TEXT,
  n_trader INTEGER,                 -- baris dari GMGN (0 = kosong/gagal → dicoba lagi lebih cepat)
  n_bersih INTEGER,                 -- baris lolos saringan
  PRIMARY KEY (chain, ca)
);
