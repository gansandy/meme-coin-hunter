-- JALUR HARGA ISI-MUNDUR (18 Sep 2026) — penyempit terbesar roster KOL bukan Nitter, melainkan cakupan harga:
-- dari 67 posting ber-token hanya 8 yang cocok token kita dan 6 yang punya jalur harga, sehingga TIDAK ADA satu
-- pun handle yang bisa divonis (butuh ≥5 call terverifikasi). Tabel ini menutup celah itu untuk call LAMA:
-- OHLCV jam dari GeckoTerminal (atau harga kini DexScreener) untuk token yang saat itu belum kita potret.
--
-- KENAPA TABEL SENDIRI, BUKAN token_snapshots: snapshot adalah PENGAMATAN LANGSUNG bot (dipakai pemantau posisi,
-- kapitulasi, absorpsi, runner). Menyuntik candle bursa ke sana akan membuat backfill menyamar sebagai data live
-- dan mencemari semua modul itu sekaligus. Di sini backfill berdiri sendiri, selalu berlabel sumbernya, dan
-- penilaian yang memakainya WAJIB mencetak "dari backfill" (kol_call.catatan, alasan kol_roster).
--
-- SIFAT: arsip harga saja. Tidak membuka posisi, tidak memicu kartu, tidak menambah saringan.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris; potongan
-- yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan menaruh
-- ";" di akhir baris komentar, dan jangan menutup berkas dengan blok komentar.
CREATE TABLE IF NOT EXISTS harga_backfill (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_id INTEGER,                      -- tokens.id bila token sudah dikenal; NULL = token baru dari resolusi
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,                      -- huruf kecil untuk EVM, apa adanya untuk Solana
  pool TEXT,                             -- pool sumber candle (GeckoTerminal)
  ts INTEGER NOT NULL,                   -- ms, AWAL candle
  harga REAL NOT NULL,                   -- close
  tinggi REAL,
  rendah REAL,
  volume REAL,
  sumber TEXT NOT NULL,                  -- 'gecko:hour' | 'gecko:minute15' | 'dexscreener:kini'
  diambil_pada INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_harga_backfill ON harga_backfill(chain, ca, ts, sumber);
CREATE INDEX IF NOT EXISTS idx_harga_backfill_token ON harga_backfill(token_id, ts);
CREATE INDEX IF NOT EXISTS idx_harga_backfill_ca ON harga_backfill(chain, ca, ts);

-- Berapa dari n_call sebuah handle yang jalur harganya datang dari backfill, bukan pengamatan langsung.
-- Angka ini WAJIB ikut dilaporkan: vonis yang berdiri di atas candle bursa tidak sekuat vonis dari snapshot kita.
ALTER TABLE kol_roster ADD COLUMN n_call_backfill INTEGER NOT NULL DEFAULT 0;

-- HASIL RESOLUSI SEBUTAN (ticker/CA di posting X → satu token). Tabel sendiri, BUKAN kol_call: kol_call adalah
-- arsip call mendalam (kutipan, zona, sikap) yang penyebutnya satu-dua handle, sedangkan tabel ini hanya jawaban
-- teknis "sebutan ini menunjuk token yang mana" untuk 87 handle roster. Menyatukannya akan membuat rekam jejak
-- Jewawut tercampur dengan sebutan sekilas orang lain.
--
-- Barisnya juga menyimpan KEGAGALAN dan KEAMBIGUAN apa adanya (ambigu=1, sebab terisi). Itu disengaja: laporan
-- roster harus bisa menjawab "berapa yang tetap tidak bisa dipetakan dan kenapa", bukan hanya yang berhasil.
CREATE TABLE IF NOT EXISTS kol_sebut_resolusi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  handle TEXT NOT NULL,
  tweet_id TEXT NOT NULL,
  ticker TEXT NOT NULL DEFAULT '',        -- '' bila posting hanya memuat CA
  ca_disebut TEXT,                        -- CA yang tertulis di posting (bila ada)
  waktu INTEGER NOT NULL,                 -- ms, waktu posting
  chain TEXT,
  ca TEXT,
  token_id INTEGER,
  symbol TEXT,
  ambigu INTEGER NOT NULL DEFAULT 0,      -- 1 = beberapa token sama kuat → SENGAJA tidak dipakai
  jalur TEXT NOT NULL,                    -- ca | db | cache | dexscreener | geckoterminal | gagal
  sebab TEXT,                             -- kenapa gagal (chain tak didukung, tidak ditemukan, zona mustahil)
  kandidat_json TEXT NOT NULL DEFAULT '[]',
  pada INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_kol_sebut_resolusi ON kol_sebut_resolusi(handle, tweet_id, ticker);
CREATE INDEX IF NOT EXISTS idx_kol_sebut_resolusi_token ON kol_sebut_resolusi(token_id, waktu)
