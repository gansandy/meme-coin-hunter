-- REKAM JEJAK KOL YANG BISA DIVERIFIKASI (17 Sep 2026) -- perintah pemilik: "bangun rekam jejak Lord Jewawut
-- yang bisa diverifikasi, lalu pantau posting barunya".
--
-- Ini DATA KOL, bukan kartu dan bukan rencana kita: satu baris = satu CALL yang benar-benar diposting seseorang
-- di X, dengan waktu posting ASLI (bukan waktu kita mengambilnya), kutipan apa adanya, dan -- bila ia menyebut --
-- zona mcap/harga yang ia tunggu. Kolom hasil (zona tersentuh, puncak 24 j/72 j/7 hari, dasar) diisi BELAKANGAN
-- oleh job label dari data kita sendiri, supaya "dia selalu profit besar" bisa diuji dengan angka, bukan dengan
-- ingatan. Klaim tanpa baris di sini = gap, dan gap ditulis sebagai gap.
--
-- Kenapa terpisah dari `x_sebut`: x_sebut adalah pipa mentah semua sebutan (termasuk retweet & obrolan biasa).
-- kol_call hanya potongan yang punya SIKAP (rencana zona / sudah beli / TP / exit / peringatan) dan sudah
-- dipetakan ke token. Satu posting bisa menyebut beberapa ticker -> beberapa baris, dibedakan kolom `ticker`.
--
-- Kenapa append-only secara praktik: baris tidak pernah ditimpa selain kolom hasil/label. Kutipan, waktu, dan
-- zona yang ia sebut adalah bukti; kalau bisa ditulis ulang sesudah harga bergerak, rekam jejaknya tidak berarti.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Potongan
-- yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan pernah
-- menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.
CREATE TABLE IF NOT EXISTS kol_call (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,                 -- ms, saat baris ditulis bot (pada - waktu = latensi kita)
  handle TEXT NOT NULL,                  -- handle X huruf kecil, tanpa '@'
  tweet_id TEXT NOT NULL,                -- id snowflake sebagai TEKS; '0' bila tidak terbaca
  waktu INTEGER NOT NULL,                -- ms, WAKTU POSTING ASLI (pubDate RSS / halaman status)
  teks TEXT NOT NULL,                    -- kutipan apa adanya, dipotong 280 karakter
  url TEXT,
  ticker TEXT NOT NULL DEFAULT '',       -- simbol yang dibicarakan baris ini ('' bila hanya CA)
  ticker_json TEXT NOT NULL DEFAULT '[]',-- semua ticker di posting itu
  chain TEXT,                            -- chain hasil resolusi (robinhood/arc/solana/bsc/base/...)
  ca TEXT,                               -- alamat kontrak setelah resolusi (huruf kecil untuk EVM)
  token_id INTEGER,                      -- id tabel tokens bila token sudah dikenal bot
  jenis TEXT NOT NULL,                   -- rencana | sudah-beli | tp | exit | peringatan | sebut
  zona_lo REAL,                          -- batas BAWAH zona yang ia sebut (USD mcap, atau harga bila satuan='harga')
  zona_hi REAL,                          -- batas ATAS zona
  zona_json TEXT NOT NULL DEFAULT '[]',  -- tangga penuh apa adanya, mis. [25000000,20000000,15000000]
  satuan TEXT,                           -- 'mcap' | 'harga' | NULL (tidak menyebut angka)
  target REAL,                           -- target TP yang ia sebut (mis. 1e9 untuk "TP di 1B")
  alasan TEXT,                           -- kata kunci alasan yang benar-benar ada di teks (narasi/support/volume/...)
  mcap_saat REAL,                        -- mcap USD saat posting, dari data kita bila ada
  harga_saat REAL,
  backfill INTEGER NOT NULL DEFAULT 0,   -- 1 = isi-mundur dari arsip, BUKAN pengamatan langsung
  kartu INTEGER NOT NULL DEFAULT 0,      -- 1 = kartu 'JEWAWUT' sudah dikirim untuk baris ini
  tesis_id INTEGER,                      -- tesis_ledger.id yang dibuat dari call ini (bukti sumber tunggal)
  -- kolom HASIL, diisi job label dari token_snapshots -- kosong = belum terukur, bukan nol
  zona_sentuh_pada INTEGER,              -- ms, pertama kali harga/mcap masuk zona sesudah posting
  zona_sentuh_mcap REAL,
  puncak_24j REAL,                       -- mcap tertinggi 24 j sesudah sentuh (atau sesudah posting bila tanpa zona)
  puncak_72j REAL,
  puncak_7h REAL,
  dasar_7h REAL,                         -- mcap terendah 7 hari sesudah dasar pengukuran (drawdown maksimum)
  dasar_ukur REAL,                       -- mcap yang dipakai sebagai penyebut (sentuh, atau saat posting)
  dilabel_pada INTEGER,
  catatan TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_kol_call ON kol_call(handle, tweet_id, ticker);
CREATE INDEX IF NOT EXISTS idx_kol_call_waktu ON kol_call(waktu DESC);
CREATE INDEX IF NOT EXISTS idx_kol_call_handle ON kol_call(handle, waktu DESC);
CREATE INDEX IF NOT EXISTS idx_kol_call_token ON kol_call(chain, ca, waktu DESC);
CREATE INDEX IF NOT EXISTS idx_kol_call_label ON kol_call(dilabel_pada, waktu)
