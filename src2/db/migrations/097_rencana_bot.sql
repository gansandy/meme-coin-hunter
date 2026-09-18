-- 097 — PENULIS RENCANA (PR-1, 19 Sep 2026). Perintah pemilik: "tiru cara grup MEMEBADI sepenuhnya oleh BOT —
-- alpha dari sumber kita → forensik bot → bot MENULIS TRADING PLAN (support + Fibonacci) → kartu ke pemilik."
--
-- Satu baris per RENCANA (token per ember dedup 6 jam). Isinya rencana APA ADANYA saat ditulis: level struktur,
-- level fib, skenario A/B/C dengan angka, dan — belakangan — hasil paper (zona tersentuh, TP1 vs SL duluan).
-- TIDAK ADA posisi yang dibuka dari tabel ini; ia murni catatan rencana + pelacak hasil.

CREATE TABLE IF NOT EXISTS rencana_bot (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  kunci          TEXT NOT NULL UNIQUE,      -- chain|ca|ember6j
  pada           INTEGER NOT NULL,          -- ms, saat rencana ditulis
  as_of          INTEGER NOT NULL,          -- ms, batas data yang dipakai (tidak ada lilin sesudah ini)
  chain          TEXT NOT NULL,
  ca             TEXT NOT NULL,
  token_id       INTEGER,
  symbol         TEXT,
  sumber_alpha   TEXT NOT NULL,             -- kol+trending+xsebut+... (dari mana token ini pertama terlihat)
  n_sumber       INTEGER NOT NULL DEFAULT 0,
  sumber_pertama TEXT,                      -- sumber yang paling dulu menyebut token ini di jendela
  -- forensik (gerbang cepat BD; UNKNOWN TIDAK PERNAH dibaca sebagai lolos)
  gerbang_vonis  TEXT,                      -- LOLOS | UNKNOWN | REJECT
  gerbang_json   TEXT,
  skor_kepatuhan REAL,
  scan_label     TEXT,                      -- label scanGrup (Rick/TokenScan) bila ada
  -- fakta as-of
  mc_kini        REAL,
  ath_mc         REAL,
  liq_usd        REAL,
  pasokan        REAL,                      -- mcap/price yang dipakai mengubah lilin harga → lilin market cap
  n_lilin        INTEGER,
  -- rencana
  ada_rencana    INTEGER NOT NULL DEFAULT 0,
  alasan         TEXT,
  major          INTEGER NOT NULL DEFAULT 0,-- ada level struktur berimpit fib 0,618
  level_json     TEXT,
  fib_json       TEXT,
  skenario_json  TEXT,
  -- hasil paper (pelacak; TIDAK membuka posisi)
  hasil_json     TEXT,
  hasil_pada     INTEGER,
  selesai        INTEGER NOT NULL DEFAULT 0,
  kartu          INTEGER NOT NULL DEFAULT 0,
  versi_aturan   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rencana_bot_pada ON rencana_bot(pada DESC);
CREATE INDEX IF NOT EXISTS idx_rencana_bot_ca ON rencana_bot(chain, ca, pada DESC);
CREATE INDEX IF NOT EXISTS idx_rencana_bot_lacak ON rencana_bot(selesai, ada_rencana, hasil_pada);
