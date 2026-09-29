-- PENULIS TWEET KATALIS (29 Sep 2026, "kejar cara fundamental dulu"): siapa yang menulis tweet sumber token katalis.
-- Data dari api.fxtwitter.com (publik, tanpa login X). Studi 261 posisi np_katalis tutup (docs/riset/katalis-fundamental-29sep.md):
-- penulis persona 100K–1 jt follower + tweet segar = 30 % ≥2× vs <1K follower 4 %. Hanya CREATE + ADD COLUMN.
CREATE TABLE IF NOT EXISTS tweet_penulis (
  tweet_id TEXT PRIMARY KEY,
  handle TEXT,                         -- screen_name asli
  follower INTEGER,
  verifikasi TEXT,                     -- individual | organization | business | government | null
  tweet_pada INTEGER,                  -- ms, waktu cuitan
  view INTEGER,                        -- saat diambil (bukan as-of lahir token)
  suka INTEGER,
  teks TEXT,
  gagal TEXT,                          -- alasan bila fxtwitter tidak memberi tweet
  diambil_pada INTEGER NOT NULL
);
ALTER TABLE katalis_klaster ADD COLUMN f1_status TEXT;
ALTER TABLE katalis_klaster ADD COLUMN f1_alasan TEXT;
