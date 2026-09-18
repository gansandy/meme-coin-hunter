-- 095 — VARIAN BD: alur MEMEBADI dikodekan apa adanya (18 Sep 2026).
-- Pra-registrasi: docs/riset/RANCANGAN-BD.md · ambang beku: keputusan/aturanVersi.ts BD-2 (BD_DIP2TAHAP).
--
-- Satu baris per KANDIDAT per episode (ember 6 jam), berisi seluruh jejak keputusan: gerbang fast, dip dari ATH
-- teramati as-of, zona support, dua tahap sentuh → valid/batal, entry, exit. `bd_transisi` append-only supaya
-- perpindahan state bisa diaudit ulang (termasuk input yang tersedia saat itu).

CREATE TABLE IF NOT EXISTS bd_kandidat (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  kunci           TEXT NOT NULL UNIQUE,          -- chain|ca|ember6j
  pada            INTEGER NOT NULL,
  chain           TEXT NOT NULL,
  ca              TEXT NOT NULL,
  token_id        INTEGER,
  symbol          TEXT,
  sumber          TEXT NOT NULL,                 -- baru|trending|xsebut|kol|badi (gabungan dipisah "+")
  state           TEXT NOT NULL,                 -- PANTAU|DIP|SENTUH|VALID|BATAL|KADALUARSA|ENTRY|KELUAR|TOLAK|OBSERVASI
  alasan          TEXT,
  state_pada      INTEGER NOT NULL,
  -- gerbang fast (8)
  gerbang_vonis   TEXT,                          -- LOLOS|UNKNOWN|REJECT
  gerbang_json    TEXT,
  skor_kepatuhan  REAL,
  n_gagal         INTEGER,
  n_unknown       INTEGER,
  -- fakta as-of saat keputusan
  mcap_usd        REAL,
  liq_usd         REAL,
  umur_jam        REAL,
  ath_harga       REAL,
  dip_pct         REAL,
  vol1j_usd       REAL,
  vol1j_puncak    REAL,
  vol_sumber      TEXT,                          -- snapshot|kumulatif|tape|unknown
  -- zona support (keputusan/support.ts) ATAU low dip as-of
  zona_lo         REAL,
  zona_hi         REAL,
  zona_skor       REAL,
  zona_sumber     TEXT,                          -- support|lowDip
  -- dua tahap
  sentuh_pada     INTEGER,
  sentuh_harga    REAL,
  valid_pada      INTEGER,
  valid_harga     REAL,
  konfirmasi_vol  TEXT,                          -- ya|tidak|unknown
  -- entry & posisi
  entry_pada      INTEGER,
  entry_harga     REAL,
  pos_id          INTEGER,
  percobaan_id    INTEGER,
  keluar_pada     INTEGER,
  keluar_alasan   TEXT,
  horizon_habis   INTEGER NOT NULL,
  versi_aturan    TEXT NOT NULL,
  kartu           INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_bd_state ON bd_kandidat(state, state_pada);
CREATE INDEX IF NOT EXISTS idx_bd_token ON bd_kandidat(token_id, pada);
CREATE INDEX IF NOT EXISTS idx_bd_pos ON bd_kandidat(pos_id);

CREATE TABLE IF NOT EXISTS bd_transisi (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  pada          INTEGER NOT NULL,
  kandidat_id   INTEGER NOT NULL,
  dari          TEXT NOT NULL,
  ke            TEXT NOT NULL,
  alasan        TEXT,
  input_json    TEXT,
  cakupan       TEXT,
  versi_aturan  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bd_transisi ON bd_transisi(kandidat_id, pada);
