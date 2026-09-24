-- TANGGA KOL (24 Sep 2026): PAPER — HANYA MENGUKUR metode Lord Jewawut (KOL): watchlist token dengan 3 level market cap
-- (mis. $MUSEBOOK 15M-11M-6M Robinhood) dan bobot DCA 10%/20%/70%; isi tiap level HANYA bila MC turun sampai level itu,
-- tahan dengan conviction ("slow cook"). Tidak ada eksekusi beli/jual nyata maupun paper di sini — hanya mencatat kapan
-- tiap level "kena" dan bagaimana MC bergerak sesudahnya (puncak/dasar) relatif rata-rata isi tertimbang. Lihat belajar/tanggaKol.ts.
CREATE TABLE IF NOT EXISTS tangga_kol (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sumber TEXT NOT NULL,                        -- mis. "lord_jewawut"
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  simbol TEXT,
  dibuat_pada INTEGER NOT NULL,                 -- ms, watchlist diposting/dicatat
  berlaku_sampai INTEGER NOT NULL,              -- ms, default dibuat_pada + 14 hari
  level_mc TEXT NOT NULL,                       -- JSON array 3 angka MC MENURUN, mis. [15000000,11000000,6000000]
  porsi TEXT NOT NULL DEFAULT '[0.1,0.2,0.7]',  -- JSON array bobot DCA per level (sejajar dengan level_mc)
  modal_usd REAL NOT NULL DEFAULT 10,           -- modal PAPER (bukan uang nyata) untuk skala pengukuran
  terisi TEXT NOT NULL DEFAULT '[null,null,null]', -- JSON array per level: null atau {"pada":ms,"mc":angka}
  mc_awal REAL,                                 -- MC saat watchlist dicatat (as-of)
  mc_terakhir REAL,                             -- MC pada pengecekan terakhir
  puncak_mc_sesudah_isi REAL,                   -- MC tertinggi sejak level pertama terisi
  dasar_mc_sesudah_isi REAL,                    -- MC terendah sejak level pertama terisi
  dicek_pada INTEGER,                           -- ms, pengecekan terakhir (sukses atau galat)
  galat TEXT,                                   -- pesan galat pengecekan MC terakhir (bila ada)
  status TEXT NOT NULL DEFAULT 'menunggu',      -- menunggu | sebagian | penuh | kedaluwarsa
  catatan TEXT,
  UNIQUE (sumber, chain, ca, dibuat_pada)
);
CREATE INDEX IF NOT EXISTS idx_tangga_kol_status ON tangga_kol (status, dicek_pada);
