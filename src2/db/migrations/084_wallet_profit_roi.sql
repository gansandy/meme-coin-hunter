-- PAPAN KEDUA "ROI" + LENGAN PAPER WR (18 Sep 2026) -- pra-registrasi docs/riset/RANCANGAN-WP-ROI.md,
-- versi aturan PY-WALLET-ROI-2 (src2/keputusan/aturanVersi.ts).
--
-- KENAPA ADA: ponyin.id menilai wallet dari ROI dan MENOLAK win rate ("win rate 30 % dengan ROI besar jauh
-- lebih berharga"), sedangkan walletProfit.ts mensyaratkan menang >= 50 %. Riset kita sendiri (hasil-pw.md:
-- median 89 % PnL wallet pemenang berasal dari SATU token) searah dengan ponyin, bukan dengan kode kita.
-- Karena itu papan kedua dijalankan BERDAMPINGAN sebagai pembanding; papan lama TIDAK diubah.
--
-- KENAPA KOLOM BARU DAN BUKAN KOLOM `papan` ('menang' | 'roi'): PRIMARY KEY tabel wallet_profit adalah
-- (chain, wallet, tanggal). Menambah 'papan' ke dalam kunci berarti MEMBANGUN ULANG tabel di DB produksi yang
-- sedang dipakai bot -- risiko yang tidak sebanding dengan manfaatnya. Dengan kolom terpisah, satu baris
-- memuat metrik KEDUA papan sekaligus, sehingga (a) analitik pasangan yang diminta langsung tersedia tanpa
-- join, dan (b) papan tidak mungkin saling menimpa: satu tulis mengisi kedua sisi.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Potongan
-- yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan pernah
-- menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

ALTER TABLE wallet_profit ADD COLUMN roi_peringkat INTEGER;
ALTER TABLE wallet_profit ADD COLUMN roi_per_dolar REAL;
ALTER TABLE wallet_profit ADD COLUMN roi_skor REAL;
ALTER TABLE wallet_profit ADD COLUMN roi_alasan_tolak TEXT;
ALTER TABLE wallet_profit ADD COLUMN lead_time_menit REAL;
ALTER TABLE wallet_profit ADD COLUMN lead_time_n INTEGER;
ALTER TABLE wallet_profit ADD COLUMN kelas TEXT;
ALTER TABLE wallet_profit ADD COLUMN keyakinan_kelas REAL;

CREATE INDEX IF NOT EXISTS idx_wallet_profit_papan_roi ON wallet_profit(chain, tanggal, roi_peringkat);

-- LEDGER SELURUH KESEMPATAN lengan WR. Tabel SENDIRI, bukan menumpang wp_sinyal: indeks unik wp_sinyal adalah
-- (chain, wallet, address, beli_ts) TANPA lengan, jadi satu beli oleh wallet yang ada di KEDUA papan hanya
-- akan menghasilkan satu baris dan lengan kedua hilang diam-diam. Baris tanpa_isi/ditolak WAJIB ikut: tanpa
-- penyebut yang jujur, net lengan menjadi optimistis (cacat riset S dan hasil-u).
CREATE TABLE IF NOT EXISTS wr_sinyal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,             -- waktu KEPUTUSAN (tick), bukan waktu beli wallet
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  handle TEXT,
  lengan TEXT NOT NULL,              -- WR (kohort papan ROI)
  papan_tanggal TEXT,                -- papan ROI D-1 yang membekukan kohort ini
  peringkat INTEGER,                 -- peringkat ROI wallet di papan itu
  roi_per_dolar REAL,                -- ROI per dolar wallet itu di papan (untuk dibaca ulang tanpa join)
  lead_time_menit REAL,              -- lead-time median wallet itu saat papan dibuat
  juga_papan_menang INTEGER NOT NULL DEFAULT 0,  -- 1 = wallet ini juga ada di kohort WP (irisan)
  token_id INTEGER,
  address TEXT NOT NULL,
  symbol TEXT,
  beli_ts INTEGER NOT NULL,
  beli_usd REAL,
  umur_menit REAL,
  liq_usd REAL,
  harga REAL,
  status TEXT NOT NULL,              -- masuk | tanpa_isi | ditolak
  alasan TEXT,
  jeda_dtk REAL,                     -- beli wallet -> keputusan kita (latensi nyata, bukan asumsi)
  percobaan_id INTEGER,              -- id baris peluang_percobaan (rekening WR:ikut:X1)
  observasi_id INTEGER,              -- id baris observasi_ledger varian WR
  pos_wr INTEGER                     -- id posisi paper lengan WR
);
CREATE INDEX IF NOT EXISTS idx_wr_sinyal_pada ON wr_sinyal(pada DESC);
CREATE INDEX IF NOT EXISTS idx_wr_sinyal_status ON wr_sinyal(lengan, status, pada DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wr_sinyal_unik ON wr_sinyal(chain, wallet, address, beli_ts)
