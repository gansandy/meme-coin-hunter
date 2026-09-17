-- KOLEKTOR SWAP SELURUH-CHAIN ROBINHOOD (17 Sep 2026, riset ST / STAMPEDE).
--
-- Kenapa tabel ini ada: riset ST membuktikan batasnya ada di DATA, bukan di hipotesis. `rh_tape` hanya memuat
-- 120 wallet trader Fomo, dan pada lubang kunci itu "kawanan rotasi >= 5 wallet" hanya terjadi SATU KALI dalam
-- 6,5 hari — terlalu jarang untuk diuji. Uji waktu (docs/riset/hasil-stampede.md §3.5) menunjukkan kerumunan
-- pembeli memang mendahului harga (22-36 % capai +50 % dalam 60 mnt vs 9-14 % pada momen acak), jadi yang
-- kurang adalah CAKUPAN: semua swap chain, bukan 120 wallet.
--
-- Kelayakan sudah diukur langsung di rantai (VPS, docs/riset/hasil-stampede.md §8), bukan diperkirakan:
-- blok 0,1 dtk, ~20 swap V4/dtk, RPC publik menerima 0,5 req/dtk berkelanjutan tanpa satu pun 429, dan SATU
-- eth_getLogs dengan topics [[Swap, Transfer]] mengembalikan kedua jenis log sekaligus -- jadi wallet pemakai
-- didapat dari kaki Transfer di tx yang sama, TANPA eth_getTransactionByHash per swap.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Potongan
-- yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan pernah
-- menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

-- Satu baris per event Swap V4 PoolManager. `wallet` adalah pemakai SESUNGGUHNYA (ujung kaki Transfer), bukan
-- topics[2] event Swap -- topics[2] berisi router (diukur: 0x8876...0904), yang sama untuk ribuan orang berbeda.
CREATE TABLE IF NOT EXISTS rh_swap (
  blok INTEGER NOT NULL,
  log_index INTEGER NOT NULL,
  tx TEXT NOT NULL,
  pada INTEGER NOT NULL,           -- ms, diturunkan dari nomor blok (0,1 dtk/blok) + jangkar waktu
  pool_id TEXT NOT NULL,           -- topics[1] event Swap V4 (poolId 32 byte)
  token TEXT,                      -- alamat token non-quote pada tx ini (dari kaki Transfer)
  quote TEXT,                      -- WETH / USDG bila terlihat
  arah INTEGER,                    -- 1 = beli token (token KELUAR dari PoolManager), 0 = jual, NULL = tidak jelas
  wallet TEXT,                     -- ujung kaki Transfer token (bukan PoolManager/router)
  pengirim TEXT,                   -- topics[2] event Swap = router/pemanggil; disimpan untuk memetakan router
  jumlah_token TEXT,               -- |amount| sisi token, satuan mentah (desimal bisa dibaca belakangan)
  jumlah_quote TEXT,               -- |amount| sisi quote, satuan mentah
  usd REAL,                        -- hanya diisi bila quote stabil (USDG); NULL = hitung offline
  sqrt TEXT,                       -- sqrtPriceX96 sesudah swap
  liq TEXT,                        -- likuiditas pool sesudah swap
  fee_ppm INTEGER,
  PRIMARY KEY (blok, log_index)
);
CREATE INDEX IF NOT EXISTS idx_rh_swap_pada ON rh_swap(pada);
CREATE INDEX IF NOT EXISTS idx_rh_swap_token_pada ON rh_swap(token, pada);
CREATE INDEX IF NOT EXISTS idx_rh_swap_wallet_pada ON rh_swap(wallet, pada);
CREATE INDEX IF NOT EXISTS idx_rh_swap_pool_pada ON rh_swap(pool_id, pada);

-- Kesehatan kolektor per tick: tanpa ini "kawanan turun hari ini" tidak bisa dibedakan dari "kolektor tertinggal".
-- Beban RPC dan blok tertinggal WAJIB terlihat sebelum data ini dipakai untuk keputusan apa pun.
CREATE TABLE IF NOT EXISTS rh_swap_tick (
  pada INTEGER PRIMARY KEY,
  blok_awal INTEGER NOT NULL,
  blok_akhir INTEGER NOT NULL,
  n_log INTEGER NOT NULL,
  n_swap INTEGER NOT NULL,
  n_wallet INTEGER NOT NULL,       -- swap yang berhasil dipetakan ke wallet ujung
  n_req INTEGER NOT NULL,
  ms INTEGER NOT NULL,
  tertinggal INTEGER NOT NULL,     -- blok terakhir chain - blok_akhir
  gagal TEXT
);
CREATE INDEX IF NOT EXISTS idx_rh_swap_tick_pada ON rh_swap_tick(pada)
