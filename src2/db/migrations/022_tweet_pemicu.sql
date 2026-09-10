-- Varian T (10 Sep 2026, docs/RENCANA-RUNNER-ENGINE.md bagian B): tweet tokoh (Elon/Trump/CZ/He Yi) dari
-- channel repost Telegram → kata kunci → token narasi on-chain → posisi paper. Satu baris per pesan repost.
CREATE TABLE IF NOT EXISTS tweet_pemicu (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,             -- waktu pesan Telegram diterima bot (ms)
  chat TEXT,                         -- username channel repost
  msg_id INTEGER,
  penulis TEXT,                      -- handle X huruf kecil (elonmusk, realdonaldtrump, …)
  sumber TEXT,                       -- x | truthsocial | null
  tweet_id TEXT,                     -- ID snowflake (teks, > 2^53)
  url TEXT,
  waktu_tweet INTEGER,               -- dari snowflake: (id >> 22) + 1288834974657 (ms)
  latensi_ms INTEGER,                -- pada - waktu_tweet = latensi channel repost
  teks TEXT,                         -- isi tweet bersih (tanpa header/URL channel)
  teks_mentah TEXT,
  kata_kunci_json TEXT,              -- {cashtag:[], kata:[], emoji:[], semua:[]}
  chains TEXT,                       -- chain yang dicoba (koma)
  mode TEXT,                         -- a = token lama (cashtag/nama), b = token baru 0–15 mnt sesudah tweet
  n_kandidat INTEGER DEFAULT 0,
  token_id INTEGER,                  -- pemimpin yang dipilih (entry pertama)
  position_id INTEGER,
  latensi_entry_ms INTEGER,          -- opened_at - waktu_tweet
  status TEXT NOT NULL DEFAULT 'BARU',  -- BARU | PANTAU (jendela mode b) | MASUK | LEWAT
  alasan TEXT,
  nilai_pada INTEGER,                -- penilaian pemimpin N menit kemudian
  nilai_json TEXT,
  UNIQUE(chat, msg_id)
);
CREATE INDEX IF NOT EXISTS idx_tweet_pemicu_pada ON tweet_pemicu(pada DESC);
CREATE INDEX IF NOT EXISTS idx_tweet_pemicu_status ON tweet_pemicu(status);

-- Semua kandidat token per tweet (cluster) — untuk menilai apakah pemimpin yang dipilih benar.
CREATE TABLE IF NOT EXISTS tweet_kandidat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pemicu_id INTEGER NOT NULL,        -- tweet_pemicu.id
  pada INTEGER NOT NULL,
  token_id INTEGER,
  chain TEXT,
  address TEXT,
  symbol TEXT,
  name TEXT,
  mode TEXT,
  cocok TEXT,                        -- kata kunci yang cocok
  skor REAL,
  liq_usd REAL,
  holders INTEGER,
  holder_per_menit REAL,
  pair_created_at INTEGER,
  alasan_tolak TEXT,
  dipilih INTEGER NOT NULL DEFAULT 0,
  position_id INTEGER,
  harga_saat REAL,
  harga_nilai REAL,                  -- harga saat penilaian
  puncak_nilai REAL,                 -- harga tertinggi (snapshot) sampai penilaian
  kelipatan_nilai REAL,              -- puncak_nilai / harga_saat
  dinilai_pada INTEGER,
  UNIQUE(pemicu_id, chain, address)
);
CREATE INDEX IF NOT EXISTS idx_tweet_kandidat_pemicu ON tweet_kandidat(pemicu_id);
