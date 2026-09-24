-- ARUS DOMPET (25 Sep 2026, src2/belajar/arusDompet.ts): pemantau arus dompet per posisi terbuka — siapa jual/beli,
-- berapa % tas-nya, dari snapshot top holder GMGN berkala (per posisi >= 3 mnt). HANYA CREATE (pelajaran 24 Sep:
-- DROP tabel ber-FK membuat bot crash). State disimpan untuk DIEVALUASI — belum mengubah exit arm mana pun.

-- Snapshot mentah top holder (jumlah TOKEN, bukan USD — perubahan harga saja bukan jual/beli).
CREATE TABLE IF NOT EXISTS arus_snapshot (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  ts INTEGER NOT NULL,                 -- ms, waktu snapshot diambil
  wallet TEXT NOT NULL,                -- EVM huruf kecil, Solana apa adanya
  jumlah_token REAL NOT NULL,
  usd REAL,
  tags TEXT,                           -- tag GMGN digabung koma; "lp" = pool/bursa (addr_type != 0 atau exchange terisi)
  PRIMARY KEY (chain, ca, ts, wallet)
);
CREATE INDEX IF NOT EXISTS idx_arus_snapshot_ts ON arus_snapshot(ts);

-- Kejadian per wallet hasil beda dua snapshot berurutan.
CREATE TABLE IF NOT EXISTS arus_kejadian (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  ts INTEGER NOT NULL,                 -- ms, ts snapshot BARU
  wallet TEXT NOT NULL,
  jenis TEXT NOT NULL,                 -- MASUK | TAMBAH | KURANGI | KELUAR
  pct_tas REAL,                        -- KURANGI/KELUAR: % tas terjual; TAMBAH: % tambahan terhadap tas lama; MASUK: NULL
  usd REAL,                            -- nilai perubahan (harga snapshot baru)
  kelas TEXT,                          -- BAGUS,WHALE,… (digabung koma); UNKNOWN bila tanpa profil/tag
  profil_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_arus_kejadian_token ON arus_kejadian(chain, ca, ts);

-- State arus per token tiap penilaian.
CREATE TABLE IF NOT EXISTS arus_state (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  ts INTEGER NOT NULL,
  state TEXT NOT NULL,                 -- EKSPANSI | ABSORPSI | DISTRIBUSI | MATI | UNKNOWN
  tingkat TEXT,                        -- PANAS | HANGAT | DINGIN (jadwal pantau mengikuti pasar) — tingkat SESUDAH penyesuaian anggaran
  skor_json TEXT,                      -- ringkas nilaiArus + holderCount + data pasar tingkat
  alasan TEXT,
  PRIMARY KEY (chain, ca, ts)
);
