-- SEMESTA "TRENDING BERSIH" (17 Sep 2026) — kritik direktur/user: "trader yang untung memilih token yang SUDAH
-- TERSARING PASAR (halaman utama/trending DexScreener, bukan rug, bukan tax 99 %), lalu entry."
--
-- Riset J (docs/riset/hasil-j.md) hanya bisa menyaring alert KOL setelah kejadian; kita TIDAK punya rekaman
-- historis "apa yang ada di halaman depan DexScreener pada jam sekian". Tabel ini mulai merekamnya: snapshot
-- daftar trending/boost/profil tiap 15 menit per chain, lengkap dengan mcap/likuiditas/volume/umur pada saat itu
-- dan bendera keamanan (honeypot/pajak/skor rug) dari data yang SUDAH ada di tabel `tokens` (tanpa memanggil
-- GMGN per token; maksimum `dexTrending.maksSecurityPerTick` token BARU yang diambil keamanannya per tick).
--
-- Tujuan: dalam beberapa hari ada semesta "trending bersih" HISTORIS yang bisa dipakai backtest berikutnya
-- tanpa look-ahead — peringkat & angka yang direkam adalah persis yang terlihat pada `ts` itu.
CREATE TABLE IF NOT EXISTS dex_trending (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,             -- ms, awal tick (dibulatkan supaya satu tick = satu nilai ts)
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,                -- alamat token (huruf kecil untuk EVM, apa adanya untuk Solana)
  symbol TEXT,
  nama TEXT,
  pair_address TEXT,
  mcap_usd REAL,
  liq_usd REAL,
  vol24_usd REAL,
  vol1h_usd REAL,
  umur_menit REAL,                 -- (ts - pair_created_at) / 60000; NULL bila umur tak diketahui
  pair_created_at INTEGER,
  sumber TEXT NOT NULL,            -- 'ds:boost-top' | 'ds:boost-latest' | 'ds:profil' | 'gt:trending'
  peringkat INTEGER,               -- urutan dalam daftar sumber itu (1 = paling atas)
  token_id INTEGER,                -- id di tabel tokens bila token sudah dikenal bot
  honeypot INTEGER,                -- 1 = ya, 0 = tidak, NULL = tak diketahui
  pajak_maks_pct REAL,             -- max(buyTax, sellTax) dalam persen
  skor_rug INTEGER,                -- skor 0-100 dari keputusan/skorRug bila data keamanan ada
  rug_keras INTEGER,               -- 1 = vektor rug keras (honeypot / pajak >= 10 % / mint-freeze aktif)
  bersih INTEGER NOT NULL DEFAULT 0, -- 1 = lolos saringan bersih PADA ts ini
  alasan_kotor TEXT                -- daftar sebab gagal, dipisah ' · ' (kosong bila bersih)
);
CREATE INDEX IF NOT EXISTS idx_dex_trending_ts ON dex_trending(ts);
CREATE INDEX IF NOT EXISTS idx_dex_trending_chain_ca ON dex_trending(chain, ca, ts);
CREATE INDEX IF NOT EXISTS idx_dex_trending_bersih ON dex_trending(bersih, ts);
-- satu baris per (tick, chain, token, sumber) — tick yang diulang tidak menggandakan data
CREATE UNIQUE INDEX IF NOT EXISTS uq_dex_trending ON dex_trending(ts, chain, ca, sumber);
