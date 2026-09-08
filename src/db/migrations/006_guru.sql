-- TOKEN GURU: contract yang di-call influencer/KOL dan TERBUKTI profit besar.
-- Ini bahan belajar berkualitas tinggi — sedikit tapi bersih. Kebalikan dari
-- membaca 22.000 token acak yang mayoritas sampah.
CREATE TABLE IF NOT EXISTS guru_token (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  address TEXT NOT NULL,
  symbol TEXT,
  caller TEXT,                    -- nama influencer/KOL yang nge-call
  perkalian_klaim REAL,           -- perkalian yang diklaim, mis. 100 untuk 100x
  catatan TEXT,                   -- catatan bebas dari user
  ditambahkan_pada INTEGER NOT NULL,
  dianalisa_pada INTEGER,
  status TEXT NOT NULL DEFAULT 'MENUNGGU',  -- MENUNGGU | SELESAI | GAGAL
  pesan_gagal TEXT,
  laporan_json TEXT,              -- sidik jari lengkap hasil analisa
  UNIQUE (chain, address)
);

CREATE INDEX IF NOT EXISTS idx_guru_status ON guru_token (status);

-- Wallet yang muncul sebagai pembeli awal di token guru. Wallet yang muncul di
-- BANYAK token guru = kemungkinan besar wallet si influencer sendiri, atau smart
-- money yang selalu hadir lebih dulu. Inilah yang paling berharga untuk diikuti.
CREATE TABLE IF NOT EXISTS guru_wallet (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  address TEXT NOT NULL,
  guru_token_id INTEGER NOT NULL,
  beli_usd REAL,
  profit_usd REAL,
  masih_hold INTEGER DEFAULT 0,
  urutan_masuk INTEGER,           -- peringkat sebagai pembeli awal
  dicatat_pada INTEGER NOT NULL,
  UNIQUE (chain, address, guru_token_id)
);

CREATE INDEX IF NOT EXISTS idx_guru_wallet_addr ON guru_wallet (chain, address);
