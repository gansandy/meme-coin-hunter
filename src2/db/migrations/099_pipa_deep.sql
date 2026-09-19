-- 099 — PIPA DEEP ANALYSIS (PIPA-DEEP-1, 19 Sep 2026): forensik dalam yang dihitung sendiri (meniru cek bot MEMEBADI)
-- untuk token Solana yang sudah lolos gerbang cepat T1. Tabel ini = CACHE 30 menit + pencatat kuota per jam +
-- arsip nilai mentah. Data hilang = NULL (bukan 0). Tidak ada posisi yang dibuka dari tabel ini.
CREATE TABLE IF NOT EXISTS pipa_deep (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  chain         TEXT NOT NULL,
  ca            TEXT NOT NULL,
  ca_kunci      TEXT NOT NULL,             -- huruf kecil; dibandingkan apa adanya (tanpa lower(kolom))
  pada          INTEGER NOT NULL,          -- ms
  mc_usd        REAL,
  skor_insider  INTEGER,
  rekomendasi   TEXT,
  cakupan_pct   REAL,
  n_gagal       INTEGER NOT NULL DEFAULT 0,
  n_panggilan   INTEGER NOT NULL DEFAULT 0,
  durasi_ms     INTEGER NOT NULL DEFAULT 0,
  hasil_json    TEXT NOT NULL,             -- keluaran nilaiDeep (komponen[], skor, rekomendasi)
  masukan_json  TEXT,                      -- masukan mentah yang dinilai (holder ringkas, dev, fee)
  catatan_json  TEXT,                      -- panggilan gagal / anggaran habis / abort
  versi_aturan  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pipa_deep_kunci ON pipa_deep(chain, ca_kunci, pada DESC);
CREATE INDEX IF NOT EXISTS idx_pipa_deep_pada ON pipa_deep(pada);
