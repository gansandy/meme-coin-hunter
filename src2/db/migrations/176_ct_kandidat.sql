-- KANDIDAT COPY TRADE (14 Okt 2026, boss: "buat job harian cari wallet CT seperti ini").
-- Hasil uji copy per wallet dari pipeline browser laptop (GMGN web login: wallet_activity + lilin 1 dtk) → alat/ct-kandidat.ts masuk.
-- Wallet lolos = untung di 3 periode terpisah DAN tetap positif tanpa 2 token terbaik. Job ct-kandidat mengirim kartu 🧪 CT. Hanya CREATE.
CREATE TABLE IF NOT EXISTS ct_kandidat (
  wallet TEXT PRIMARY KEY,
  chain TEXT NOT NULL DEFAULT 'solana',
  sumber TEXT,                 -- dompet_skor:ALPHA / gmgn_rank / manual
  handle TEXT,
  dinilai_pada INTEGER NOT NULL,
  lolos INTEGER NOT NULL DEFAULT 0,
  skor REAL,                   -- min per periode: (hasil tanpa 2 terbaik) / n, $ per posisi $5
  pengaturan TEXT,             -- nama pengaturan terbaik
  ringkas_json TEXT,           -- {periode:[{n,tot,tanpa2}], posPerHari, dompetPct, mcMedian, pegangMenit}
  alasan TEXT,                 -- bila tidak lolos / dilewati prasaring
  kartu_terkirim_pada INTEGER
);
CREATE INDEX IF NOT EXISTS idx_ct_kandidat_dinilai ON ct_kandidat(dinilai_pada);
