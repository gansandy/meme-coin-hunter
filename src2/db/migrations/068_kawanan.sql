-- KAWANAN 7 HARI (17 Sep 2026, jalur utama partner Astra §A) — shadow aliran wallet seluruh launchpad Robinhood.
--
-- Pra-registrasi: docs/riset/RANCANGAN-KAWANAN7.md. Modul: src2/belajar/kawanan.ts. Sumber: rh_swap (migrasi 066).
-- TIDAK ada live di sini: varian paper "KW" saja, dan KW tidak masuk pt.varianGerbang.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Jangan
-- pernah menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

-- 1. `diterima` pada rh_swap: waktu baris ini benar-benar DITERIMA bot (Date.now() saat tick), berbeda dari
-- `pada` yang DITURUNKAN dari nomor blok. Astra §A hari 1 mewajibkan block_time DAN received_at dicatat,
-- supaya "kawanan turun" tidak bisa tertukar dengan "kolektor tertinggal". `lag` = diterima - pada (ms).
ALTER TABLE rh_swap ADD COLUMN diterima INTEGER;

-- 2. Setiap PELUANG yang dinilai job `kawanan`, lolos maupun tidak, beserta alasan gagalnya. Astra §A:
-- "Laporkan setiap peluang dan semua alasan gagal." Filter tambahan disimpan sebagai KOLOM TERPISAH
-- (f_rank1, f_umur, f_antipump, f_konfirmasi) dan TIDAK digabung menjadi satu gerbang — supaya gabungan
-- filter yang menghasilkan nol trade tidak bisa disalahartikan sebagai "mekanismenya kalah".
CREATE TABLE IF NOT EXISTS kawanan_peluang (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,            -- ms, waktu KEPUTUSAN (bukan waktu blok)
  lengan TEXT NOT NULL,             -- 'BUY' | 'ROT-node' | 'ROT-edge'
  token TEXT NOT NULL,
  pool_id TEXT,
  sumber_a TEXT,                    -- hanya ROT-edge: token sumber A yang sama
  n INTEGER NOT NULL,               -- nilai lengan ini (pembeli unik / rotator / wallet pada edge A->B)
  n_buy INTEGER NOT NULL,           -- ketiga lengan dicatat pada setiap peluang, untuk pembanding setara
  n_rot_node INTEGER NOT NULL,
  n_rot_edge INTEGER NOT NULL,
  wallets TEXT,                     -- JSON array wallet (dipotong) — untuk permutasi identitas & audit
  swap_jendela INTEGER NOT NULL,    -- logical trade beli dalam jendela (sesudah dedup rute)
  umur_menit REAL,                  -- umur token (rh_swap pertama / pair_created_at), NULL = tidak diketahui
  likuiditas REAL,
  harga REAL,                       -- harga pool saat keputusan (quote), NULL = tidak tersedia
  mom_pct REAL,                     -- momentum SEBELUM sinyal (% 15 mnt) — pembanding utama Astra
  unknown_pct REAL,                 -- % swap tanpa wallet pada jendela ini (missing-data != gagal)
  lag_p50 INTEGER,                  -- latensi kolektor p50 (ms) pada jendela
  lag_p95 INTEGER,
  f_rank1 INTEGER NOT NULL DEFAULT 0,      -- 1 = token peringkat 1 (pembeli unik terbanyak) pada tick ini
  f_umur INTEGER NOT NULL DEFAULT 0,       -- 1 = umur <= 24 jam
  f_antipump INTEGER NOT NULL DEFAULT 0,   -- 1 = belum +30 % dalam 15 mnt
  f_konfirmasi INTEGER NOT NULL DEFAULT 0, -- 1 = lengan ini lolos pada 2 bacaan berturut-turut
  lolos INTEGER NOT NULL DEFAULT 0,        -- 1 = semua filter lolos (hanya ini yang dapat kartu)
  alasan TEXT,                             -- alasan gagal / catatan, selalu diisi
  pos_id INTEGER,                          -- posisi paper KW bila dibuka
  exit_kode TEXT,                          -- 'X1' | 'X2'
  latensi_ms INTEGER,                      -- jeda keputusan -> fill (sensitivitas 1/5/15/45 dtk)
  -- Lengan ke-4 BUY+SUP (permintaan pemilik "gabungkan dengan teknikal"): BUY memilih token, entry menunggu
  -- zona support VALID (>= 2 komponen independen, src2/keputusan/support.ts). `pasangan_id` menunjuk baris
  -- BUY POLOS dari pemicu yang SAMA, supaya perbandingan BUY+SUP vs BUY dilakukan BERPASANGAN pada token yang
  -- sama; baris `tanpa_support` (TTL habis tanpa zona valid) tetap ditulis sebagai DENOMINATOR.
  pasangan_id INTEGER,
  tunggu_ms INTEGER,                       -- jeda sinyal BUY -> entry di support (atau sampai TTL habis)
  sup_skor REAL,                           -- skor zona support saat entry
  sup_komponen TEXT                        -- komponen independen yang sepakat (JSON array)
);
CREATE INDEX IF NOT EXISTS idx_kawanan_pada ON kawanan_peluang(pada);
CREATE INDEX IF NOT EXISTS idx_kawanan_lengan_pada ON kawanan_peluang(lengan, pada);
CREATE INDEX IF NOT EXISTS idx_kawanan_token_pada ON kawanan_peluang(token, pada)
