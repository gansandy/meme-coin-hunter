-- 098 — PIPA TERPADU, FASE 1 (19 Sep 2026): lem & grup. Satu alur ALPHA → T0 cek ringan → T1 forensik → T2 narasi →
-- T3 struktur. TIDAK ADA logika strategi baru dan TIDAK ADA posisi yang dibuka dari tabel-tabel ini.
-- Aturan data: UNKNOWN ≠ lolos; data hilang = NULL (bukan 0); semua nilai komponen disimpan AS-OF keputusan.

-- Satu baris per token per chain: gabungan semua sumber alpha 24 jam terakhir (diperbarui tiap putaran).
CREATE TABLE IF NOT EXISTS pipa_alpha (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  chain             TEXT NOT NULL,
  ca                TEXT NOT NULL,             -- ejaan asli (Solana peka huruf)
  ca_kunci          TEXT NOT NULL,             -- huruf kecil, kunci dedup (dibandingkan di memori, bukan lower(kolom))
  token_id          INTEGER,
  symbol            TEXT,
  n_sumber          INTEGER NOT NULL DEFAULT 0,
  n_keluarga        INTEGER NOT NULL DEFAULT 0,
  keluarga          TEXT NOT NULL DEFAULT '',  -- mis. "A+C"
  pertama_terlihat  INTEGER NOT NULL,          -- ms, penampakan paling awal di jendela
  terakhir_terlihat INTEGER NOT NULL,
  sumber_json       TEXT NOT NULL,             -- [{sumber, keluarga, n, pertama, handle[], usdMaks}]
  kuat              TEXT,                      -- alasan sumber KUAT, NULL = tidak ada
  layak             INTEGER NOT NULL DEFAULT 0,-- 1 = memenuhi aturan masuk topik ALPHA
  alasan_layak      TEXT,
  layak_pada        INTEGER,                   -- ms, pertama kali layak
  diperbarui_pada   INTEGER NOT NULL,
  versi_aturan      TEXT NOT NULL,
  UNIQUE (chain, ca_kunci)
);
CREATE INDEX IF NOT EXISTS idx_pipa_alpha_layak ON pipa_alpha(layak, diperbarui_pada);
CREATE INDEX IF NOT EXISTS idx_pipa_alpha_pertama ON pipa_alpha(pertama_terlihat);
CREATE INDEX IF NOT EXISTS idx_pipa_alpha_kunci ON pipa_alpha(ca_kunci, diperbarui_pada DESC);

-- Satu baris per token per ember dedup (6 jam) yang masuk corong, atau per entry manual.
-- status: T0_ANTRE → T0_JALAN → T1_ANTRE → T1_JALAN → T2_ANTRE → T2_JALAN → T3_ANTRE → T3_JALAN → SIAP
--         berhenti: TOLAK | UNKNOWN | TANPA_RENCANA ; manual: MANUAL_MASUK → MANUAL_KELUAR
CREATE TABLE IF NOT EXISTS pipa_token (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  kunci           TEXT NOT NULL UNIQUE,        -- chain|ca_kunci|ember  atau manual|chain|ca_kunci|masuk_pada
  chain           TEXT NOT NULL,
  ca              TEXT NOT NULL,
  ca_kunci        TEXT NOT NULL,
  token_id        INTEGER,
  symbol          TEXT,
  asal            TEXT NOT NULL DEFAULT 'alpha', -- alpha | manual
  jalur           TEXT,                        -- NEW_PAIR | STRUKTUR | DAY_PHASE | MANUAL | NULL = umur tidak terukur
  umur_jam        REAL,                        -- as-of T0; NULL = tidak terukur
  n_sumber        INTEGER NOT NULL DEFAULT 0,
  n_keluarga      INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL,
  tahap_berhenti  TEXT,                        -- T0..T3 bila TOLAK/UNKNOWN/TANPA_RENCANA
  alasan          TEXT,
  vonis_t0        TEXT,                        -- LOLOS | TOLAK | UNKNOWN
  pada_t0         INTEGER,
  vonis_t1        TEXT,
  pada_t1         INTEGER,
  vonis_t2        TEXT,
  pada_t2         INTEGER,
  vonis_t3        TEXT,
  pada_t3         INTEGER,
  keputusan_manual_id INTEGER,
  dibuat_pada     INTEGER NOT NULL,
  diperbarui_pada INTEGER NOT NULL,
  klaim_pada      INTEGER,
  versi_aturan    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pipa_token_status ON pipa_token(status, n_sumber DESC, dibuat_pada);
CREATE INDEX IF NOT EXISTS idx_pipa_token_ca ON pipa_token(chain, ca_kunci, dibuat_pada DESC);
CREATE INDEX IF NOT EXISTS idx_pipa_token_dibuat ON pipa_token(dibuat_pada);
CREATE INDEX IF NOT EXISTS idx_pipa_token_kunci ON pipa_token(ca_kunci, dibuat_pada DESC);

-- SEMUA nilai komponen mentah as-of keputusan, satu baris per tahap per token.
CREATE TABLE IF NOT EXISTS pipa_nilai (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  pipa_token_id INTEGER NOT NULL REFERENCES pipa_token(id),
  tahap         TEXT NOT NULL,                 -- ALPHA | T0 | T1 | T2 | T3 | MANUAL
  pada          INTEGER NOT NULL,              -- ms, saat keputusan tahap
  as_of         INTEGER NOT NULL,              -- ms, batas data yang dipakai
  vonis         TEXT NOT NULL,                 -- LOLOS | TOLAK | UNKNOWN | CATAT
  alasan        TEXT,
  nilai_json    TEXT NOT NULL,
  versi_aturan  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pipa_nilai_token ON pipa_nilai(pipa_token_id, tahap);
CREATE INDEX IF NOT EXISTS idx_pipa_nilai_pada ON pipa_nilai(pada);

-- Jejak kartu per topik: kuota per jam + dedup per token (klaim atomik lewat UNIQUE).
CREATE TABLE IF NOT EXISTS pipa_kartu (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  kunci     TEXT NOT NULL UNIQUE,              -- topik|chain|ca_kunci|ember dedup
  topik     TEXT NOT NULL,
  chain     TEXT NOT NULL,
  ca_kunci  TEXT NOT NULL,
  pada      INTEGER NOT NULL,
  tujuan    TEXT NOT NULL                      -- topik | utama
);
CREATE INDEX IF NOT EXISTS idx_pipa_kartu_topik ON pipa_kartu(topik, pada);
