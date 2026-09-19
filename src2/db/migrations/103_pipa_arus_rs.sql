-- PIPA FASE 2 lanjutan (PIPA-RS-1, 19 Sep 2026): ARUS PENUH per pool + RUNNER STATE pasca-entry. Tanpa jalur live.
-- pipa_trade       : trade mentah per pool dari GeckoTerminal (300 terakhir per panggilan, diakumulasi antar-evaluasi, retensi 48 jam)
-- pipa_trade_liput : rentang waktu yang TERBUKTI diliput per pool (bin kosong di dalam rentang = nol sah, di luar = UNKNOWN)
-- pipa_rs_pos      : subjek yang dipantau Runner State (PA paper / BP live BACA-SAJA / entry manual)
-- pipa_rs          : deret as-of per posisi (state, skor, arah, level TSL)
-- pipa_rs_aksi     : klaim per aksi paper PA (TP1/TP2/KELUAR) - kunci unik = tidak ada jual ganda
CREATE TABLE IF NOT EXISTS pipa_trade (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  chain      TEXT NOT NULL,
  pool       TEXT NOT NULL,
  id_sumber  TEXT NOT NULL,
  tx         TEXT,
  idx        INTEGER NOT NULL DEFAULT 0,
  ts         INTEGER NOT NULL,
  arah       INTEGER,
  usd        REAL,
  wallet     TEXT,
  sumber     TEXT NOT NULL DEFAULT 'geckoterminal',
  diambil    INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pipa_trade ON pipa_trade(chain, pool, id_sumber);
CREATE INDEX IF NOT EXISTS idx_pipa_trade_pool_ts ON pipa_trade(chain, pool, ts);
CREATE INDEX IF NOT EXISTS idx_pipa_trade_ts ON pipa_trade(ts);

CREATE TABLE IF NOT EXISTS pipa_trade_liput (
  chain         TEXT NOT NULL,
  pool          TEXT NOT NULL,
  liput_dari    INTEGER NOT NULL,
  liput_sampai  INTEGER NOT NULL,
  n_terakhir    INTEGER NOT NULL DEFAULT 0,
  putus         INTEGER NOT NULL DEFAULT 0,
  reserve_usd   REAL,
  PRIMARY KEY (chain, pool)
);

CREATE TABLE IF NOT EXISTS pipa_rs_pos (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  jenis              TEXT NOT NULL,
  ref_id             INTEGER NOT NULL,
  pipa_token_id      INTEGER,
  chain              TEXT NOT NULL,
  ca                 TEXT NOT NULL,
  ca_kunci           TEXT NOT NULL,
  symbol             TEXT,
  token_id           INTEGER,
  status             TEXT NOT NULL DEFAULT 'PANTAU',
  entry_mc           REAL,
  entry_label        TEXT,
  entry_ts           INTEGER NOT NULL,
  stop_awal          REAL,
  stop_mc            REAL,
  qty_sisa_pct       REAL NOT NULL DEFAULT 100,
  modal_usd          REAL,
  pnl_usd            REAL NOT NULL DEFAULT 0,
  state_terakhir     TEXT,
  eval_pada          INTEGER,
  kartu_pada         INTEGER,
  kartu_state        TEXT,
  kartu_skor         REAL,
  kartu_stop         REAL,
  wallet_entry_json  TEXT,
  wallet_keluar_json TEXT,
  jejak_json         TEXT,
  dibuat_pada        INTEGER NOT NULL,
  diperbarui_pada    INTEGER NOT NULL,
  versi_aturan       TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pipa_rs_pos ON pipa_rs_pos(jenis, ref_id);
CREATE INDEX IF NOT EXISTS idx_pipa_rs_pos_status ON pipa_rs_pos(status, entry_ts);

CREATE TABLE IF NOT EXISTS pipa_rs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  pos_id        INTEGER NOT NULL REFERENCES pipa_rs_pos(id),
  pada          INTEGER NOT NULL,
  as_of         INTEGER NOT NULL,
  state         TEXT NOT NULL,
  skor          REAL,
  pita          TEXT NOT NULL,
  cakupan_pct   REAL NOT NULL,
  himpunan      TEXT NOT NULL,
  wajib_hilang  TEXT,
  lads          REAL,
  arah          TEXT,
  delta         REAL,
  reakumulasi   INTEGER NOT NULL DEFAULT 0,
  mc            REAL,
  stop_mc       REAL,
  saran         TEXT NOT NULL,
  cek_json      TEXT NOT NULL,
  kartu         INTEGER NOT NULL DEFAULT 0,
  versi_aturan  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pipa_rs_pos_pada ON pipa_rs(pos_id, pada);
CREATE INDEX IF NOT EXISTS idx_pipa_rs_pada ON pipa_rs(pada);

CREATE TABLE IF NOT EXISTS pipa_rs_aksi (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  pos_id     INTEGER NOT NULL REFERENCES pipa_rs_pos(id),
  aksi       TEXT NOT NULL,
  qty_pct    REAL NOT NULL,
  mc         REAL NOT NULL,
  pnl_usd    REAL NOT NULL,
  alasan     TEXT,
  pada       INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_pipa_rs_aksi ON pipa_rs_aksi(pos_id, aksi);
