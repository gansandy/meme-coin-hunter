-- VARIAN BDY — IKUTI PILIHAN BADIDOYO (pemilik grup MEMEBADI), 26 Sep 2026. Modul src2/dagang/bdy.ts; uji src2/alat/uji-bdy.ts;
-- replay src2/alat/bdy-susul.ts. HANYA CREATE (tidak ada DROP/ALTER tabel lain).
--
-- bdy_posisi: SATU baris per token (UNIQUE ca) = "satu posisi per token, pilihan PERTAMA saja". Baris dibuat saat pilihan terbaca
-- (status MENUNGGU), Entry 1 saat harga terbaca (TERBUKA), [Entry 2 bila mode duaLangkah & konfirmasi], TP 2× jual 50 % (TP), lalu
-- TUTUP (SL impas / END OF RUN / cut −20 % acuan). Kaki LIVE (uang nyata) di kolom live_* — tiap keputusan beli live diklaim atomik
-- (NULL → KLAIM) sebelum efek apa pun.
CREATE TABLE IF NOT EXISTS bdy_posisi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ca TEXT NOT NULL UNIQUE,            -- mint Solana (peka huruf, apa adanya)
  sym TEXT,
  pesan_id INTEGER,                   -- badi_pesan.id pemicu (pesan Badidoyo di CA grade A / kartu First Call)
  msg_id INTEGER,                     -- badi_pesan.msg_id pemicu
  pemicu TEXT,                        -- 'badidoyo' (CA ditempel pengirim bdy.pengirim) | 'first_call' (kartu TokenScan)
  pada INTEGER NOT NULL,              -- ms pesan pemicu (pada_pesan)
  dibuat INTEGER NOT NULL,            -- ms baris dibuat (pesan terbaca job bdy)
  mode_masuk TEXT NOT NULL DEFAULT 'langsung', -- 'langsung' (modal penuh) | 'duaLangkah' (1/3 tiket + 2/3 konfirmasi) — dibekukan saat pilihan
  harga_acuan_mc REAL,                -- MC acuan: "First Call by mrbadidoyo @ X" bila ada, kalau tidak MC saat pesan
  acuan_sumber TEXT,                  -- 'first_call' | 'pesan' (MC di teks pesan) | 'baca' (MC dibaca saat Entry 1)
  anchor_harga REAL,                  -- acuan dalam HARGA token (MC acuan ÷ supply bacaan Entry 1) — zona 5–20 % & cut −20 %
  modal_usd REAL,                     -- bdy.modalUsd saat pilihan (paper; modal PENUH bila kedua entry terisi)
  harga_masuk REAL,                   -- harga masuk RATA-RATA paper (usd_masuk ÷ tok_beli) — dasar TP 2× & SL impas
  mc_masuk REAL,                      -- MC saat Entry 1
  masuk_pada INTEGER,                 -- ms Entry 1
  usd_masuk REAL NOT NULL DEFAULT 0,  -- USD paper yang benar-benar masuk (E1 [+ E2])
  tok_beli REAL NOT NULL DEFAULT 0,   -- jumlah token paper yang dibeli (E1 [+ E2])
  e1_harga REAL, e1_usd REAL,
  e2_harga REAL, e2_usd REAL, e2_pada INTEGER, e2_pemicu TEXT,  -- 'lilin' (zona + hammer + volume) | 'zona_bot' (badidogbot ZONA ENTRI KONFIRMASI)
  e2_sinyal_pada INTEGER,             -- ms konfirmasi Entry 2 terdeteksi (lilin tutup / pesan badidogbot) — sesudah ini tidak ada cut
  e2_sinyal_pemicu TEXT,
  e2_sinyal_pesan_id INTEGER,
  status TEXT NOT NULL,               -- MENUNGGU | TERBUKA | TP | TUTUP
  tp_pada INTEGER,                    -- ms TP 2× (jual 50 %) paper
  sisa REAL NOT NULL DEFAULT 1,       -- fraksi token paper yang masih dipegang (1 → 0,5 → 0)
  realisasi_usd REAL NOT NULL DEFAULT 0, -- USD diterima dari jual paper (kotor, tanpa model biaya)
  harga_terakhir REAL,                -- bacaan harga terakhir (untuk PnL belum terealisasi)
  harga_terakhir_pada INTEGER,
  eor_pada INTEGER,                   -- ms pesan badidogbot "END OF RUN" untuk CA ini (jual habis paper & live)
  eor_pesan_id INTEGER,
  keluar_pada INTEGER,
  alasan_keluar TEXT,                 -- 'SL impas' | 'END OF RUN' | 'cut −20 % acuan' | ...
  live_status TEXT,                   -- Entry 1 live: NULL | MATI | KLAIM | LEWAT | GAGAL | BELI | PERLU_CEK
  live_alasan TEXT,
  live_pada INTEGER,
  live_position_id INTEGER,           -- live_positions.id (varian BDY; Entry 2 menambah ke posisi yang sama)
  live_e2_status TEXT,                -- Entry 2 live: NULL | KLAIM | LEWAT | GAGAL | BELI | PERLU_CEK
  live_e2_alasan TEXT,
  live_e2_pada INTEGER,
  live_tp_pada INTEGER                -- ms TP 2× live (jual 50 % saldo) sukses
);
CREATE INDEX IF NOT EXISTS idx_bdy_posisi_status ON bdy_posisi(status);
CREATE INDEX IF NOT EXISTS idx_bdy_posisi_live ON bdy_posisi(live_status);
