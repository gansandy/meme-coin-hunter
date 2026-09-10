-- 049 (10 Sep 2026 malam): riwayat saran agen alpha (belajar/saranAlpha.ts) — satu baris per token per putaran.
-- Hasil 1/6/24 jam dinilai lewat tabel sinyal (sumber 'saran-alpha:ENTRY' / 'saran-alpha:PANTAU').
CREATE TABLE IF NOT EXISTS saran_alpha (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,
  token_id INTEGER,
  chain TEXT,
  ca TEXT NOT NULL,
  simbol TEXT,
  aksi TEXT NOT NULL,            -- ENTRY | PANTAU | HINDARI
  keyakinan INTEGER,
  alasan TEXT,
  risiko TEXT,
  narasi_json TEXT,              -- narasi yang sedang jalan saat saran dibuat
  model TEXT
);
CREATE INDEX IF NOT EXISTS idx_saran_alpha_pada ON saran_alpha(pada DESC);
CREATE INDEX IF NOT EXISTS idx_saran_alpha_ca ON saran_alpha(ca, pada DESC);
