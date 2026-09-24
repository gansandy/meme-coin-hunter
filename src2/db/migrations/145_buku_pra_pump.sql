-- BUKU BESAR PRA-PUMP + PENILAIAN DOMPET YANG TERUS BELAJAR (25 Sep 2026, src2/belajar/bukuPraPump.ts; pemilik:
-- "kemampuan manusia harus diriset dengan data wallet — insider, wallet yang beli berulang sebelum pump besar, KOL fomo
-- wallet, dll.; penilaian wallet harus diupdate seiring waktu dengan penemuan baru"). HANYA CREATE (pelajaran 24 Sep:
-- DROP tabel ber-FK membuat bot crash). Praregistrasi: docs/riset/skrip/dompet-alpha/PRAREG-DOMPET-ALPHA.md.

-- Runner: token yang dalam 24 jam naik >= 5x dari harga dasar (token_snapshots). Buku pelajaran: label boleh melihat sesudahnya.
CREATE TABLE IF NOT EXISTS pump_runner (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,                    -- EVM huruf kecil, Solana apa adanya (sama dengan tokens.address)
  symbol TEXT,
  t_lahir INTEGER,                     -- ms, tokens.pair_created_at (NULL = tidak diketahui)
  t_dasar INTEGER NOT NULL,            -- ms, snapshot harga dasar (minimum sebelum puncak)
  harga_dasar REAL NOT NULL,
  t_pump_mulai INTEGER NOT NULL,       -- ms, awal jendela <= 15 mnt tempat harga naik >= 50 % pertama kali sesudah dasar
  harga_pump_mulai REAL,
  pump_presisi TEXT,                   -- tepat (naik 50 % dalam <= 15 mnt terlihat) | kasar (snapshot jarang: sentuh 1,5x dasar pertama)
  puncak_x REAL NOT NULL,              -- harga puncak / harga dasar
  t_puncak INTEGER NOT NULL,
  mc_dasar REAL,
  supply REAL,                         -- mcap/harga (perkiraan) untuk mc_masuk pembeli
  ditemukan_pada INTEGER NOT NULL,
  diperbarui_pada INTEGER NOT NULL,
  pembeli_dicek_pada INTEGER,          -- NULL = top trader GMGN belum diambil
  n_pembeli INTEGER,                   -- baris pump_pembeli tercatat (0 = GMGN kosong)
  creator TEXT,                        -- alamat dev bila diketahui (dev-linked -> BAHAYA)
  PRIMARY KEY (chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_pump_runner_temu ON pump_runner(ditemukan_pada);
CREATE INDEX IF NOT EXISTS idx_pump_runner_cek ON pump_runner(pembeli_dicek_pada, puncak_x);

-- Pembeli runner (top trader GMGN) dengan peran relatif terhadap menit pump mulai.
CREATE TABLE IF NOT EXISTS pump_pembeli (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  wallet TEXT NOT NULL,
  t_masuk INTEGER,                     -- ms, start_holding_at
  t_keluar INTEGER,                    -- ms, end_holding_at (NULL = masih pegang)
  menit_relatif_pump REAL,             -- (t_masuk - t_pump_mulai) / 60 000; negatif = sebelum pump
  peran TEXT NOT NULL,                 -- AWAL (<= 10 mnt sejak lahir) | PRA_PUMP (2-60 mnt sebelum pump) | DINI (> 60 mnt sebelum) | SAAT_PUMP | TELAT (sesudah puncak)
  mc_masuk REAL,                       -- perkiraan: avg_cost x supply
  buy_usd REAL,
  sell_usd REAL,
  sold_pct REAL,                       -- 0..100 porsi token terjual
  profit_usd REAL,
  tags TEXT,                           -- tag GMGN digabung koma
  funder TEXT,                         -- native_transfer.from_address (klaster dana)
  bahaya INTEGER NOT NULL DEFAULT 0,   -- 1 = jual cepat ke pump / bundler / dev-linked
  alasan_bahaya TEXT,
  dicatat_pada INTEGER NOT NULL,
  PRIMARY KEY (chain, ca, wallet)
);
CREATE INDEX IF NOT EXISTS idx_pump_pembeli_wallet ON pump_pembeli(chain, wallet);
CREATE INDEX IF NOT EXISTS idx_pump_pembeli_funder ON pump_pembeli(chain, funder);

-- Percobaan (penyebut): tiap token yang dibeli wallet kandidat, dari sumber tanpa biaya (tape, deteksi cepat, alert, buku call,
-- wallet_play) + runner. HIT = token naik >= 5x dalam 24 jam sesudah beli (atau beli sebelum pump mulai runner).
CREATE TABLE IF NOT EXISTS dompet_percobaan (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  ca TEXT NOT NULL,
  t_beli INTEGER NOT NULL,             -- ms, beli pertama yang terlihat
  sumber TEXT NOT NULL,                -- runner | rh_tape | dt_tape | wb_tape | cepat | kol_alert | buku_call_wallet | wallet_play | gmgn_aktivitas
  hasil TEXT NOT NULL,                 -- HIT | MISS | TUNGGU | TAK_TERNILAI
  puncak_x REAL,                       -- puncak 24 jam / harga saat beli (bila ternilai)
  dinilai_pada INTEGER NOT NULL,
  PRIMARY KEY (chain, wallet, ca)
);
CREATE INDEX IF NOT EXISTS idx_dompet_percobaan_hasil ON dompet_percobaan(hasil, dinilai_pada);

-- Skor dompet TERKINI (satu baris per wallet per chain). kelas = kelas utama; flags = semua kelas yang berlaku.
CREATE TABLE IF NOT EXISTS dompet_skor (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  kelas TEXT NOT NULL,                 -- BAHAYA | INSIDER | ALPHA | KOL | PAUS | PENAHAN | SCALPER | BIASA
  flags TEXT,
  skor REAL,                           -- rata posterior Beta berpeluruhan
  skor_bawah REAL,                     -- batas bawah kasar (rata - 1,28 sd)
  alpha REAL, beta REAL,
  hit_n INTEGER, trial_n INTEGER,      -- tanpa peluruhan (hitungan mentah)
  n_eff REAL,                          -- bukti berbobot (peluruhan half-life 14 hari)
  n_pra15 INTEGER,                     -- runner berbeda dengan masuk <= 15 mnt sebelum pump
  n_awal_pra INTEGER,                  -- runner berbeda dengan peran AWAL/PRA_PUMP
  n_bahaya INTEGER,
  buy_usd_median REAL,
  hold_median_menit REAL,
  handle TEXT,                         -- peta KOL (fomo_wallet/degentape/rhtrenches/whobought)
  funder TEXT,                         -- funder terbanyak (klaster dana)
  alasan TEXT,
  as_of INTEGER NOT NULL,
  PRIMARY KEY (chain, wallet)
);
CREATE INDEX IF NOT EXISTS idx_dompet_skor_kelas ON dompet_skor(kelas, skor DESC);

-- Riwayat penilaian: baris baru hanya bila kelas berubah atau skor bergeser >= 0,05 (perubahan tier terlacak + alasannya).
CREATE TABLE IF NOT EXISTS dompet_skor_riwayat (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  as_of INTEGER NOT NULL,
  kelas TEXT NOT NULL,
  kelas_lama TEXT,
  skor REAL,
  hit_n INTEGER, trial_n INTEGER,
  arah TEXT,                           -- baru | naik | turun | tetap
  alasan TEXT,
  PRIMARY KEY (chain, wallet, as_of)
);
CREATE INDEX IF NOT EXISTS idx_dompet_skor_riwayat_asof ON dompet_skor_riwayat(as_of);

-- Kejujuran KOL: per posting (alert/call) handle ber-wallet — beli sebelum posting normal; JUAL <= 60 mnt sesudah posting
-- sementara pengikut beli = merah.
CREATE TABLE IF NOT EXISTS kol_kejujuran (
  handle TEXT NOT NULL,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  t_posting INTEGER NOT NULL,
  sumber_posting TEXT,                 -- kol_alert | buku_call
  t_beli_pertama INTEGER,              -- beli wallet terpetakan paling awal (boleh sebelum posting)
  t_jual_pertama INTEGER,              -- jual wallet terpetakan pertama sesudah posting
  menit_jual REAL,                     -- (t_jual_pertama - t_posting) / 60 000
  pengikut_beli_n INTEGER,             -- wallet lain yang membeli dalam 60 mnt sesudah posting
  merah INTEGER NOT NULL DEFAULT 0,
  dicatat_pada INTEGER NOT NULL,
  PRIMARY KEY (handle, chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_kol_kejujuran_posting ON kol_kejujuran(t_posting);

CREATE TABLE IF NOT EXISTS kol_kejujuran_riwayat (
  handle TEXT NOT NULL,
  as_of INTEGER NOT NULL,
  n INTEGER, n_merah INTEGER,
  skor REAL,                           -- rata posterior Beta berpeluruhan porsi posting jujur
  alasan TEXT,
  PRIMARY KEY (handle, as_of)
);

-- Beli real-time wallet INSIDER/ALPHA (sumber: cepat_deteksi, rh_tape, dt_tape, wb_tape) — bahan sinyal konfluensi.
CREATE TABLE IF NOT EXISTS dompet_beli_alpha (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  wallet TEXT NOT NULL,
  ts INTEGER NOT NULL,                 -- ms beli pertama wallet ini di token ini
  sumber TEXT NOT NULL,
  kelas TEXT,
  usd REAL,
  PRIMARY KEY (chain, ca, wallet)
);
CREATE INDEX IF NOT EXISTS idx_dompet_beli_alpha_ts ON dompet_beli_alpha(ts);

-- Sinyal ">= 2 wallet INSIDER/ALPHA tak terkait membeli token yang sama dalam 60 mnt" (sekali per token).
CREATE TABLE IF NOT EXISTS dompet_sinyal (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  ts INTEGER NOT NULL,
  n_wallet INTEGER NOT NULL,
  n_klaster INTEGER NOT NULL,          -- wallet tak terkait (satu klaster dana = satu)
  wallets_json TEXT,
  kartu INTEGER NOT NULL DEFAULT 0,    -- 1 = kartu Telegram dikirim
  paper INTEGER NOT NULL DEFAULT 0,    -- 1 = dicatat ke uji kertas grup dompet_alpha
  PRIMARY KEY (chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_dompet_sinyal_ts ON dompet_sinyal(ts);

-- cepat_deteksi belum punya indeks per wallet (penyebut membaca beli per wallet kandidat).
CREATE INDEX IF NOT EXISTS idx_cepat_deteksi_wallet ON cepat_deteksi(wallet, waktu_blok);
