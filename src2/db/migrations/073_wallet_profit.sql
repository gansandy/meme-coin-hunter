-- PAPAN WALLET PROFIT + SHADOW WP (17 Sep 2026) -- pra-registrasi docs/riset/RANCANGAN-WALLET-PROFIT.md.
--
-- Perintah pemilik: "Elit Global kalau pusing dibuang saja; cari yang memang profit trade-nya, tidak harus
-- mereka." Jadi yang dicari wallet mana pun yang PnL terealisasinya (FIFO per token, dari beli+jual yang
-- benar-benar kita lihat di tape) positif dan tidak bergantung pada satu token.
--
-- Kenapa RIWAYAT HARIAN dan bukan satu baris per wallet: pelajaran docs/riset/hasil-q.md adalah skor wallet
-- TIDAK STABIL antar paruh (Spearman 0,11-0,23). Tanpa menyimpan papan tiap hari, stabilitas rank D->D+1
-- tidak bisa diukur belakangan tanpa menjalankan ulang seluruh perhitungan. Karena itu PK = (chain, wallet,
-- tanggal) dan papan lama TIDAK PERNAH ditimpa.
--
-- Kenapa wallet yang DITOLAK ikut disimpan: penyebut tidak boleh hilang (cacat nomor 1 riset S). alasan_tolak
-- NULL = lolos saringan.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Potongan
-- yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan pernah
-- menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

CREATE TABLE IF NOT EXISTS wallet_profit (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,              -- alamat PENUH, apa adanya (lower untuk EVM, case asli untuk Solana)
  tanggal TEXT NOT NULL,             -- kunci hari WIB papan ini, "YYYY-MM-DD"
  dihitung_pada INTEGER NOT NULL,    -- ms saat job papan berjalan
  jendela_mulai INTEGER NOT NULL,    -- awal jendela 7 hari (ms)
  jendela_akhir INTEGER NOT NULL,
  handle TEXT,                       -- dari fomo_wallet bila ada; HIASAN, bukan syarat lolos
  n_trade_tutup INTEGER NOT NULL,    -- jual yang benar-benar termatch dengan beli teramati
  n_token INTEGER NOT NULL,          -- token dengan minimal satu trade tutup
  n_token_untung INTEGER NOT NULL,
  n_hari_aktif INTEGER NOT NULL,
  menang_pct REAL NOT NULL,          -- n_token_untung / n_token * 100
  pnl_usd REAL NOT NULL,             -- PnL terealisasi 7 hari (perkiraan untuk solana, lihat perkiraan)
  pnl_tanpa_terbaik REAL NOT NULL,   -- PnL tanpa token paling untung -- ini yang dipakai memberi peringkat
  modal_usd REAL NOT NULL,           -- jumlah biaya beli yang termatch (penyebut "per dolar")
  per_dolar REAL NOT NULL,           -- pnl_tanpa_terbaik / modal_usd
  ukuran_median REAL,                -- ukuran beli median USD
  skor REAL NOT NULL,                -- per_dolar * sqrt(min(n_token_untung,10)) -- dikunci di rancangan
  peringkat INTEGER,                 -- 1 = terbaik; NULL untuk wallet yang ditolak
  perkiraan INTEGER NOT NULL DEFAULT 0,  -- 1 = PnL mode perkiraan (wb_tape tanpa jumlah token)
  bot INTEGER NOT NULL DEFAULT 0,
  infra INTEGER NOT NULL DEFAULT 0,
  sniper INTEGER NOT NULL DEFAULT 0,
  alasan_tolak TEXT,                 -- NULL = lolos saringan dan ikut diberi peringkat
  contoh_token TEXT,                 -- JSON: token contoh + pnl, untuk kartu
  PRIMARY KEY (chain, wallet, tanggal)
);
CREATE INDEX IF NOT EXISTS idx_wallet_profit_papan ON wallet_profit(chain, tanggal, peringkat);
CREATE INDEX IF NOT EXISTS idx_wallet_profit_wallet ON wallet_profit(wallet, tanggal);

-- LEDGER SELURUH KESEMPATAN varian WP. Satu baris per beli wallet kohort yang lolos gerbang umur+likuiditas,
-- TERMASUK yang tidak terisi. Tanpa baris tanpa_isi, penyebut menjadi "hanya yang kebetulan terisi" dan
-- seluruh angka net menjadi optimistis -- persis cacat yang dihukum di riset S dan hasil-u.
CREATE TABLE IF NOT EXISTS wp_sinyal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,             -- waktu KEPUTUSAN (tick), bukan waktu beli wallet
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  handle TEXT,
  lengan TEXT NOT NULL,              -- WP (kohort papan) | WPK (kontrol acak sepadan)
  papan_tanggal TEXT,                -- papan D-1 yang membekukan kohort ini
  peringkat INTEGER,                 -- peringkat wallet di papan itu
  token_id INTEGER,
  address TEXT NOT NULL,
  symbol TEXT,
  beli_ts INTEGER NOT NULL,          -- waktu beli wallet menurut tape
  beli_usd REAL,                     -- ukuran beli wallet itu
  umur_menit REAL,                   -- umur token saat beli
  liq_usd REAL,
  harga REAL,                        -- harga saat keputusan
  status TEXT NOT NULL,              -- masuk | tanpa_isi | ditolak
  alasan TEXT,
  jeda_dtk REAL,                     -- beli wallet -> keputusan kita (latensi nyata, bukan asumsi)
  pos_wp INTEGER,                    -- id posisi paper lengan X1
  pos_wpj INTEGER                    -- id posisi paper lengan "ikut jual saat dia jual >= 50 %"
);
CREATE INDEX IF NOT EXISTS idx_wp_sinyal_pada ON wp_sinyal(pada DESC);
CREATE INDEX IF NOT EXISTS idx_wp_sinyal_status ON wp_sinyal(lengan, status, pada DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wp_sinyal_unik ON wp_sinyal(chain, wallet, address, beli_ts)
