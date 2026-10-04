-- PAPAN BUKTI ROTASI MODAL (4 Okt 2026, permintaan peninjau Astra: astra/usulan/20261004-bsc-prioritas-setelah-fundamental.md).
-- HANYA DATA RISET — bukan sinyal beli, tidak menyentuh live. Modul: src2/belajar/papanRotasi.ts, job "papan-rotasi" (6 jam), /rotasi.
-- Aturan peninjau yang dipegang skema ini:
--   * setiap nilai bertanggal: ts_sumber (waktu titik data di provider) + diambil_pada (waktu kita mengambil) + sumber/url/definisi,
--   * data yang tidak ada = NULL + status/alasan, TIDAK PERNAH 0,
--   * cohort token DIBEKUKAN pada run pertama (papan_rotasi_kohort) supaya token mati/hilang tetap di sampel.
-- HANYA CREATE TABLE/INDEX IF NOT EXISTS (tanpa DROP).

-- Satu baris per (run, chain, metrik, jendela). metrik: tvl | stablecoin | dex_volume | dex_pangsa | harga_native | bridge_net
-- jendela: 24j | 7h. status: ok | tidak_tersedia | gagal.
CREATE TABLE IF NOT EXISTS papan_rotasi_snapshot (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_pada INTEGER NOT NULL,
  chain TEXT NOT NULL,
  metrik TEXT NOT NULL,
  jendela TEXT NOT NULL,
  nilai REAL,
  banding REAL,
  perubahan_pct REAL,
  ts_sumber INTEGER,
  ts_banding INTEGER,
  diambil_pada INTEGER,
  sumber TEXT,
  url TEXT,
  definisi TEXT,
  status TEXT NOT NULL DEFAULT 'ok',
  alasan TEXT
);
CREATE INDEX IF NOT EXISTS idx_papan_rotasi_snapshot_run ON papan_rotasi_snapshot(run_pada);
CREATE INDEX IF NOT EXISTS idx_papan_rotasi_snapshot_chain ON papan_rotasi_snapshot(chain, metrik, run_pada);

-- Cohort beku: diisi SEKALI per chain (run pertama yang menemukan ≥ 1 token), tidak ditambah/dikurangi sesudahnya.
CREATE TABLE IF NOT EXISTS papan_rotasi_kohort (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  symbol TEXT,
  first_seen INTEGER,
  reason TEXT,
  dibekukan_pada INTEGER NOT NULL,
  PRIMARY KEY (chain, ca)
);

-- Pengamatan per token cohort per run. ditemukan=1 ada pair, 0 = DexScreener tidak mengembalikan pair (token mati/hilang, kolom pasar NULL),
-- NULL = permintaan gagal (BUKAN bukti token mati).
CREATE TABLE IF NOT EXISTS papan_rotasi_kohort_snap (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_pada INTEGER NOT NULL,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  ditemukan INTEGER,
  pair TEXT,
  dex TEXT,
  pair_dibuat INTEGER,
  umur_pool_jam REAL,
  likuiditas_usd REAL,
  vol24h_usd REAL,
  harga_usd REAL,
  perubahan_24j_pct REAL,
  tema TEXT,
  diambil_pada INTEGER NOT NULL,
  sumber TEXT
);
CREATE INDEX IF NOT EXISTS idx_papan_rotasi_kohort_snap_run ON papan_rotasi_kohort_snap(run_pada);
CREATE INDEX IF NOT EXISTS idx_papan_rotasi_kohort_snap_ca ON papan_rotasi_kohort_snap(chain, ca, run_pada);

-- Laporan teks per run (dibaca /rotasi).
CREATE TABLE IF NOT EXISTS papan_rotasi_laporan (
  run_pada INTEGER PRIMARY KEY,
  teks TEXT NOT NULL
);
