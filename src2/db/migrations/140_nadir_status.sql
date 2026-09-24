-- NADIR (25 Sep 2026, docs/riset/skrip/nadir-bt/HASIL-NADIR.md bagian "v2 — tanpa survivorship" +
-- docs/riset/skrip/nadir-bt/PRAREG-NADIR.md): state inkremental job `nadir` (src2/belajar/nadir.ts) — token
-- Solana/Robinhood yang sesudah alert BELI KOL pertama naik >=3x lalu turun ke 10–30% dari puncak dicatat SATU
-- KALI ke uji_kertas grup nadir_* (paper, lewat catatCaUji). Baris ini hanya STATE + PENYEBUT (jumlah token
-- dipantau/dipicu) — TIDAK dipakai untuk PnL (itu dinilai ujiKertas sendiri lewat tabel uji_kertas).
CREATE TABLE IF NOT EXISTS nadir_status (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  pertama_alert_pada INTEGER NOT NULL,   -- ms, alert BELI KOL pertama (kol_alert.pada) — anchor "puncak sejak alert"
  harga_a REAL,                          -- A: snapshot pertama >= pertama_alert_pada (null = belum ada data)
  puncak REAL,                           -- P: puncak berjalan (causal) sejak alert, dikunci begitu terpicu
  puncak_pada INTEGER,                   -- ms, KURSOR pemindaian (ts snapshot terakhir sudah masuk ke `puncak`) — bukan mesti ts persis saat puncak tercapai
  dipicu_pada INTEGER,                   -- ms, saat pemicu menyala (null = belum/tidak pernah) — SATU kali per token, baris beku sesudahnya
  harga_masuk REAL,                      -- H saat terpicu (informasi/penyebut — harga masuk NYATA dicatat ujiKertas via catatCaUji)
  catatan TEXT,
  PRIMARY KEY (chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_nadir_status_scan ON nadir_status(dipicu_pada, pertama_alert_pada);
