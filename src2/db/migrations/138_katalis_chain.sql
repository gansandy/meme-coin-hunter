-- KATALIS MULTI-CHAIN (24 Sep 2026 malam): katalis nyata (Xi Jinping -> panda "Ping Ping and Fu Shuang") meledak di
-- BSC (Flap ...7777, 9 KOL) tapi detektor katalis sebelumnya hanya membaca rank chain sol. Tambah kolom chain;
-- baris LAMA dianggap solana (default). Klaster & cache token dikunci per chain (lihat klasterKatalis di
-- belajar/katalis.ts) supaya klaster sol dan bsc tidak pernah bercampur. np_katalis (paper via quote Jupiter)
-- TETAP hanya solana; bsc dicatat "lewat: chain bsc belum ada paper" supaya penyebut tetap terukur.
--
-- katalis_klaster: UNIQUE lama (kunci, pertama_pada) TIDAK cukup — klaster sol & bsc dengan kunci sama (mis.
-- sym:PEPE) bisa punya pertama_pada (anchor, ms) SAMA PERSIS (mis. sumber katalis yang sama menembak dua chain di
-- detik yang sama) dan bentrok UNIQUE. SQLite tidak bisa ALTER constraint langsung → tabel dibangun ulang dengan
-- UNIQUE (kunci, chain, pertama_pada).
CREATE TABLE katalis_klaster_v138 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kunci TEXT NOT NULL,
  chain TEXT NOT NULL DEFAULT 'solana',
  pertama_pada INTEGER NOT NULL,
  terdeteksi_pada INTEGER NOT NULL,
  diperbarui_pada INTEGER NOT NULL,
  n_token INTEGER NOT NULL,
  tokoh TEXT,
  pemimpin_ca TEXT,
  pemimpin_mc REAL,
  token_json TEXT NOT NULL,
  kartu_terkirim INTEGER NOT NULL DEFAULT 0,
  kartu_terkirim_pada INTEGER,
  riset_ditambah_pada INTEGER,
  hasil_json TEXT,
  np_katalis_status TEXT,
  np_katalis_alasan TEXT,
  np_katalis_pada INTEGER,
  UNIQUE (kunci, chain, pertama_pada)
);
INSERT INTO katalis_klaster_v138 (id, kunci, chain, pertama_pada, terdeteksi_pada, diperbarui_pada, n_token, tokoh,
    pemimpin_ca, pemimpin_mc, token_json, kartu_terkirim, kartu_terkirim_pada, riset_ditambah_pada, hasil_json,
    np_katalis_status, np_katalis_alasan, np_katalis_pada)
  SELECT id, kunci, 'solana', pertama_pada, terdeteksi_pada, diperbarui_pada, n_token, tokoh,
    pemimpin_ca, pemimpin_mc, token_json, kartu_terkirim, kartu_terkirim_pada, riset_ditambah_pada, hasil_json,
    np_katalis_status, np_katalis_alasan, np_katalis_pada
  FROM katalis_klaster;
DROP TABLE katalis_klaster;
ALTER TABLE katalis_klaster_v138 RENAME TO katalis_klaster;
CREATE INDEX IF NOT EXISTS idx_katalis_klaster_label ON katalis_klaster (terdeteksi_pada) WHERE hasil_json IS NULL;
CREATE INDEX IF NOT EXISTS idx_katalis_klaster_waktu ON katalis_klaster (terdeteksi_pada);
CREATE INDEX IF NOT EXISTS idx_katalis_klaster_chain ON katalis_klaster (chain, kunci);

ALTER TABLE katalis_token ADD COLUMN chain TEXT NOT NULL DEFAULT 'solana';
CREATE INDEX IF NOT EXISTS idx_katalis_token_chain ON katalis_token (chain);
