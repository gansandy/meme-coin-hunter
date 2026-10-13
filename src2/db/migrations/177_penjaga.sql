-- 🛡 PENJAGA HARGA (14 Okt 2026, boss: "aku mau fitur ini" — tool cryptoiz: wallet penjaga per koin, riwayat, papan penjaga).
-- Penjaga = wallet top holder yang MEMBELI/MENAMBAH saat harga ≤ 50 % puncak (cryptoiz: "setelah koin jatuh diatas 50% harga memantul")
-- lalu menahan. Data dari arus_snapshot/arus_kejadian (snapshot top holder GMGN) — token dipantau lewat penjaga_pantau. Hanya CREATE.
CREATE TABLE IF NOT EXISTS penjaga_pantau (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  sumber TEXT,                 -- perintah | sinyal:<jenis>
  mulai INTEGER NOT NULL,
  sampai INTEGER NOT NULL,     -- pantau (snapshot holder) sampai waktu ini
  simbol TEXT,
  PRIMARY KEY (chain, ca)
);
CREATE TABLE IF NOT EXISTS penjaga_status (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  dihitung_pada INTEGER NOT NULL,
  n_penjaga INTEGER NOT NULL,  -- pernah jadi penjaga
  n_bertahan INTEGER NOT NULL, -- sisa tas ≥ 50 % dari tas terbesarnya
  usd_bertahan REAL,
  sisa_pct REAL,               -- total tas kini / total tas puncak semua penjaga
  harga REAL,
  puncak REAL,
  skor REAL,
  json TEXT,                   -- daftar penjaga {wallet, masukTs, hargaMasuk, maks, kini, sisa, kelas}
  PRIMARY KEY (chain, ca)
);
CREATE TABLE IF NOT EXISTS penjaga_riwayat (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  ts INTEGER NOT NULL,
  n_penjaga INTEGER, n_bertahan INTEGER, usd_bertahan REAL, sisa_pct REAL, harga REAL,
  PRIMARY KEY (chain, ca, ts)
);
