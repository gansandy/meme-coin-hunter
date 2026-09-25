-- ANTREAN RISET X OLEH AGEN AI (26 Sep 2026, perintah pemilik): cek X TIDAK lewat API berbayar dulu — agen AI (Claude) membuka X
-- di browser untuk token CONVICTION BARU yang unik (satu kali per token) dan PEMIMPIN narasi meledak. Kartu 𝕏 RISET X menyusul
-- terpisah di topik conviction. Modul src2/belajar/xRiset.ts, CLI src2/alat/x-riset.ts (antre [n] / hasil <file.json>),
-- uji src2/alat/uji-narasi-xbuzz.ts. HANYA CREATE.
--
-- Satu baris per (chain, ca_kunci) seumur hidup (INSERT OR IGNORE) — token yang sudah pernah diantrekan tidak diriset ulang.
-- status: antre → diambil (CLI antre) → selesai (CLI hasil) | kedaluwarsa (tak diriset dalam 2 jam sejak antre / diambil).
CREATE TABLE IF NOT EXISTS x_riset_antre (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,                  -- apa adanya
  ca_kunci TEXT NOT NULL,            -- EVM huruf kecil, Solana apa adanya (dedupe)
  ticker TEXT,
  nama TEXT,
  sumber TEXT NOT NULL,              -- 'conviction' | 'narasi'
  pada INTEGER NOT NULL,             -- ms kartu asal (= saat diantrekan)
  mc_kartu REAL,                     -- MC di kartu asal
  status TEXT NOT NULL DEFAULT 'antre',
  diambil_pada INTEGER,
  hasil_json TEXT,                   -- hasil riset agen yang lolos validasi (ringkas dihitung nilaiBuzz bila agen mengirim tweet mentah)
  hasil_pada INTEGER,
  kartu_terkirim_pada INTEGER,       -- kartu 𝕏 RISET X dikirim job narasi-meledak (topik conviction)
  UNIQUE(chain, ca_kunci)
);
CREATE INDEX IF NOT EXISTS idx_x_riset_antre_status ON x_riset_antre(status, pada);
