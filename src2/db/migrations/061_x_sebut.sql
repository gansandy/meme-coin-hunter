-- SEBUTAN X (17 Sep 2026, user: "coba cari 3rd party X yang free") — X/Twitter sebagai sumber sinyal TANPA
-- X API resmi ($100+/bulan). Riset kelayakan: docs/riset/sumber-x-gratis.md.
--
-- Satu-satunya jalur GRATIS & TANPA KUNCI yang terbukti masih memberi timeline segar (17 Sep 2026) adalah RSS
-- instance Nitter yang hidup (nitter.netbub.com: 20 pos, pos terbaru 42 mnt, juga bisa /search/rss?f=tweets&q=…
-- yang memuat CA mentah). Endpoint sindikasi X (syndication.twitter.com/srv/timeline-profile/screen-name/<h>)
-- HIDUP (HTTP 200, 100 tweet JSON) tetapi isinya CACHE non-kronologis — elonmusk tertinggal 2 hari, akun kecil
-- tertinggal berbulan-bulan → hanya cadangan untuk profil/riwayat, bukan sinyal.
--
-- Tabel ini murni PENGUMPUL (seperti dex_trending): tidak membuka posisi, tidak mengirim kartu. Satu baris per
-- tweet yang terbaca, dengan ticker/CA yang berhasil diekstrak supaya nanti bisa disambung ke token:
--   • semesta30 nanti bisa membaca: SELECT ca_json FROM x_sebut WHERE waktu > ? (lihat docs/riset/sumber-x-gratis.md)
--   • backtest "apakah sebutan X mendahului alert KOL" tinggal membandingkan x_sebut.waktu dengan kol_alert.pada.
CREATE TABLE IF NOT EXISTS x_sebut (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,              -- ms, saat baris ditulis bot (pada - waktu = latensi pengumpul)
  handle TEXT NOT NULL,               -- handle X huruf kecil, tanpa '@'
  tweet_id TEXT NOT NULL,             -- id snowflake sebagai TEKS (> 2^53); '0' bila tidak terbaca
  waktu INTEGER NOT NULL,             -- ms, waktu tweet (pubDate RSS / created_at sindikasi)
  teks TEXT NOT NULL,                 -- isi ringkas, dipotong 280 karakter
  ticker_json TEXT NOT NULL DEFAULT '[]',  -- ["BONK","WIF"] — cashtag $TICKER yang lolos daftar bukan-simbol
  ca_json TEXT NOT NULL DEFAULT '[]',      -- ["Dez…263","0xabc…"] — alamat kontrak mentah dari teks
  chain TEXT,                         -- tebakan chain (solana/bsc/base/ethereum/robinhood/arc) atau NULL
  sumber TEXT NOT NULL,               -- 'nitter:<host>' | 'nitter-cari:<host>' | 'sindikasi'
  url TEXT
);
-- satu baris per (handle, tweet): tick yang diulang / instance yang berbeda tidak menggandakan data
CREATE UNIQUE INDEX IF NOT EXISTS uq_x_sebut ON x_sebut(handle, tweet_id);
CREATE INDEX IF NOT EXISTS idx_x_sebut_waktu ON x_sebut(waktu DESC);
CREATE INDEX IF NOT EXISTS idx_x_sebut_handle ON x_sebut(handle, waktu DESC);
