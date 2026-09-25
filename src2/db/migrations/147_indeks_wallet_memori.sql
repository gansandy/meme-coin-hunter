-- 25 Sep 2026: wallet-memori ingest membaca "WHERE last_seen > ? ORDER BY last_seen" (wallet_play, 910 rb baris) dan
-- "WHERE last_ts > ? ORDER BY last_ts" (mikro_wallet, 1,2 jt baris) TANPA indeks: SCAN + temp B-tree 3,5 dtk masing-masing
-- tiap 10 mnt → event loop macet. Hanya menambah indeks (tanpa DROP/RENAME).
CREATE INDEX IF NOT EXISTS idx_wallet_play_last_seen ON wallet_play(last_seen);
CREATE INDEX IF NOT EXISTS idx_mikro_wallet_last_ts ON mikro_wallet(last_ts);
