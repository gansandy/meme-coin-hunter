-- PIPA FASE 2 (PIPA-RD-1, 19 Sep 2026): RUNNER DETECTION (T4) + antre paper PA. Tanpa jalur live.
-- pipa_rd    : SATU baris per evaluasi (tiap 5 menit, ≤ 6 jam/token) — deret skor as-of untuk akselerasi.
-- pipa_pool  : potret SEMUA pool sebuah token (cek #7 migrasi likuiditas butuh dua potret waktu).
-- pipa_antre : antre limit tiruan + posisi paper PA (siklus penuh di tabel ini; TIDAK menyentuh tabel positions).
CREATE TABLE IF NOT EXISTS pipa_rd (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  pipa_token_id  INTEGER NOT NULL REFERENCES pipa_token(id),
  pada           INTEGER NOT NULL,
  as_of          INTEGER NOT NULL,
  skor           REAL,                 -- NULL = tidak satu pun komponen terukur
  aksi           TEXT NOT NULL,        -- REJECT | WATCH | SMALL_PROBE | VALID_ENTRY | HIGH_CONVICTION | UNKNOWN
  aksi_mentah    TEXT NOT NULL,        -- dari skor saja, sebelum syarat cakupan/wajib
  vonis          TEXT NOT NULL,        -- TERUKUR | UNKNOWN
  cakupan_pct    REAL NOT NULL,
  himpunan       TEXT NOT NULL,        -- komponen terukur (akselerasi hanya antar himpunan & cakupan SAMA)
  wajib_hilang   TEXT,
  lads           REAL,
  arah           TEXT,                 -- ↑ ↓ → atau NULL (tidak sebanding)
  delta          REAL,
  n_panggilan    INTEGER NOT NULL DEFAULT 0,
  ms             INTEGER NOT NULL DEFAULT 0,
  kartu          INTEGER NOT NULL DEFAULT 0,
  versi_aturan   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pipa_rd_token ON pipa_rd(pipa_token_id, pada);
CREATE INDEX IF NOT EXISTS idx_pipa_rd_pada ON pipa_rd(pada);

CREATE TABLE IF NOT EXISTS pipa_pool (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  chain     TEXT NOT NULL,
  ca_kunci  TEXT NOT NULL,
  pada      INTEGER NOT NULL,
  sumber    TEXT NOT NULL,
  pool_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pipa_pool_token ON pipa_pool(chain, ca_kunci, pada);

CREATE TABLE IF NOT EXISTS pipa_antre (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  pipa_token_id  INTEGER NOT NULL REFERENCES pipa_token(id),
  chain          TEXT NOT NULL,
  ca             TEXT NOT NULL,
  ca_kunci       TEXT NOT NULL,
  symbol         TEXT,
  varian         TEXT NOT NULL DEFAULT 'PA',
  status         TEXT NOT NULL,        -- ANTRE | MENGISI | TERISI | TP | SL | WAKTU | KEDALUWARSA | BATAL | PERLU_CEK
  skenario       TEXT NOT NULL,
  zona_lo        REAL NOT NULL,
  zona_hi        REAL NOT NULL,
  entry_mc       REAL NOT NULL,
  sl_mc          REAL NOT NULL,
  tp_mc          REAL NOT NULL,
  tp_json        TEXT,
  modal_usd      REAL NOT NULL,
  skor           REAL,
  mc_antre       REAL,                 -- MC saat antre dipasang (limit yang sudah "marketable" terisi di MC pasar, bukan di entry)
  klaim_id       TEXT,
  pada_antre     INTEGER NOT NULL,
  pada_klaim     INTEGER,
  pada_isi       INTEGER,
  mc_isi         REAL,
  pada_tutup     INTEGER,
  mc_tutup       REAL,
  pnl_pct        REAL,                 -- BERSIH biaya paper
  pnl_usd        REAL,
  alasan         TEXT,
  versi_aturan   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pipa_antre_status ON pipa_antre(status, pada_antre);
-- SATU posisi/antre hidup per token (dijaga DB, bukan hanya kode).
CREATE UNIQUE INDEX IF NOT EXISTS uq_pipa_antre_hidup ON pipa_antre(chain, ca_kunci) WHERE status IN ('ANTRE', 'MENGISI', 'TERISI');

-- bsc_tape tidak punya indeks per token (hanya handle+token / ts / wallet) → kueri arus per token memindai tabel.
CREATE INDEX IF NOT EXISTS idx_bsc_tape_token_ts ON bsc_tape(token, ts_ms);
