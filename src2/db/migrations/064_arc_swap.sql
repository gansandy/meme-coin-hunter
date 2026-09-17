-- KOLEKTOR SWAP ARC BERKELANJUTAN + VARIAN PAPER AS (18 Sep 2026, tindak lanjut Riset N).
--
-- Riset N (docs/riset/hasil-n.md) hanya punya 6,7 jam data dari DB scratchpad sekali jalan, jadi satu-satunya sel
-- sah yang positif (pool V4/USDC dua sisi, USDC nyata $5–20k, masuk sebelum swap pertama) berstatus SEMENTARA.
-- Tabel di bawah membuat data yang sama terkumpul TERUS di DB produksi supaya uji "dua paruh waktu" dan
-- "satu hari ≤ 60 %" sah setelah ≥ 72 jam, dan supaya exit bisa diuji ulang pada data baru.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Potongan yang
-- isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan pernah menaruh
-- ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

-- Satu baris per event Swap V4 pada pool berpasangan USDC. `harga` diisi hanya bila desimal token sudah diketahui,
-- `sqrt`/`liq` selalu disimpan supaya harga & kedalaman bisa dihitung ulang offline walau desimal terbaca belakangan.
CREATE TABLE IF NOT EXISTS arc_swap (
  pool_id TEXT NOT NULL,
  blok INTEGER NOT NULL,
  log_index INTEGER NOT NULL,
  tx TEXT,
  pada INTEGER NOT NULL,           -- ms, dari nomor blok (Arc ±0,5 dtk/blok)
  arah INTEGER,                    -- 1 = beli token (bayar USDC), 0 = jual, NULL = tidak jelas
  usd REAL,                        -- nilai sisi USDC swap ini
  jumlah_token TEXT,               -- |amount| sisi token, satuan mentah
  harga REAL,                      -- USD per token SESUDAH swap (dari sqrtPriceX96)
  sqrt TEXT NOT NULL,
  liq TEXT NOT NULL,
  fee_ppm INTEGER,
  pengirim TEXT,                   -- topics[2] event Swap (router/pemanggil, bukan pemilik wallet)
  PRIMARY KEY (pool_id, blok, log_index)
);
CREATE INDEX IF NOT EXISTS idx_arc_swap_blok ON arc_swap(blok);
CREATE INDEX IF NOT EXISTS idx_arc_swap_pool_pada ON arc_swap(pool_id, pada);

-- Event ModifyLiquidity V4. Rekonstruksi state pool SEBELUM keputusan (syarat Astra): kedalaman USDC dihitung dari
-- Initialize (sqrtPriceX96 saat lahir) + ModifyLiquidity yang sudah diterima, urut blok & logIndex — TIDAK PERNAH
-- dari field `liquidity` event Swap (itu sudah state sesudah ada yang berdagang).
CREATE TABLE IF NOT EXISTS arc_pool_liq (
  pool_id TEXT NOT NULL,
  blok INTEGER NOT NULL,
  log_index INTEGER NOT NULL,
  tx TEXT,
  pada INTEGER NOT NULL,
  tick_bawah INTEGER,
  tick_atas INTEGER,
  delta_liq TEXT NOT NULL,         -- int128 bertanda, satuan mentah
  liq_kumulatif TEXT,              -- L pool sesudah event ini (jumlah delta yang rentangnya memuat harga lahir)
  usdc_nyata REAL,                 -- USDC yang BENAR-BENAR dipegang pool sesudah event ini, pada harga lahir
  kedalaman_usd REAL,              -- L×√P dalam USDC (untuk dampak harga, bukan untuk menilai isi pool)
  satu_sisi INTEGER,               -- 1 = rentang mulai di harga lahir → pool tidak memegang USDC (75 % pool Arc)
  pengirim TEXT,                   -- topics[2]: kontrak yang menambah likuiditas = penanda template launchpad
  PRIMARY KEY (pool_id, blok, log_index)
);
CREATE INDEX IF NOT EXISTS idx_arc_pool_liq_blok ON arc_pool_liq(blok);
CREATE INDEX IF NOT EXISTS idx_arc_pool_liq_pool ON arc_pool_liq(pool_id, blok, log_index);

-- SEMUA pool kandidat AS, termasuk yang DITOLAK: tanpa penyebutnya, "10 pemicu per jam" tidak bisa ditafsirkan.
CREATE TABLE IF NOT EXISTS arc_as_kandidat (
  pool_id TEXT NOT NULL,
  blok_liq INTEGER NOT NULL,
  pada INTEGER NOT NULL,           -- waktu DETEKSI (bukan waktu blok)
  jeda_ms INTEGER,                 -- latensi deteksi: blok likuiditas → saat baris ini ditulis
  usdc_nyata REAL,
  kedalaman_usd REAL,
  fee_ppm INTEGER,
  hook TEXT,
  quote_aset TEXT,                 -- 'native' (0x0, 18 desimal) | 'erc20' (0x3600, 6 desimal)
  satu_sisi INTEGER,
  ada_swap INTEGER,                -- 1 = pool sudah diperdagangkan saat kita mendeteksinya
  lolos INTEGER NOT NULL,
  alasan TEXT NOT NULL,
  posisi_json TEXT,                -- id posisi paper yang dibuka (bila lolos)
  PRIMARY KEY (pool_id, blok_liq)
);
CREATE INDEX IF NOT EXISTS idx_arc_as_kandidat_pada ON arc_as_kandidat(pada);

-- Fakta Initialize yang selama ini tidak pernah disimpan radar (radar hanya butuh peta pool → token): hook,
-- fee statis, tickSpacing, dan sqrtPriceX96 SAAT LAHIR. Tiga dari empat penyaring sah Riset N ada di sini.
ALTER TABLE arc_pool ADD COLUMN hooks TEXT;
ALTER TABLE arc_pool ADD COLUMN fee_init INTEGER;
ALTER TABLE arc_pool ADD COLUMN tick_spacing INTEGER;
ALTER TABLE arc_pool ADD COLUMN sqrt0 TEXT;
ALTER TABLE arc_pool ADD COLUMN quote_aset TEXT;
CREATE INDEX IF NOT EXISTS idx_arc_pool_hooks ON arc_pool(hooks);
