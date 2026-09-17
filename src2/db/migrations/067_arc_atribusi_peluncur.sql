-- ATRIBUSI PELUNCUR ARC YANG BENAR (17 Sep 2026, docs/riset/atribusi-peluncur-arc.md).
--
-- Migrasi 065 memakai `pengirim` event ModifyLiquidity (topics[2]) sebagai "peluncur" dan menaruh
-- 0x6049c9a0e26405c0985f9e3685c87d0ae917f82b di daftar hitam config. Verifikasi RPC + dokumentasi resmi
-- Uniswap membuktikan alamat itu adalah **PositionManager v4 resmi Arc** — INFRASTRUKTUR BERSAMA:
--   name() = "Uniswap v4 Positions NFT", symbol() = "UNI-V4-POSM", poolManager() = 0x8366a39c… (PoolManager
--   singleton), permit2() = 0x000000000022d473… kanonik, nextTokenId() = 163.050 posisi.
-- Akibatnya gerbang peluncur memblokir 97,3 % SELURUH pool Arc 24 jam (97.843 dari 100.519) padahal rug-rate
-- nyata seluruh chain hanya 2,0 % (1.859 dari 94.039 pool matang).
--
-- Atribusi yang benar (diukur pada 60 pool acak 24 j + 30 pool sel audit):
--   • pemilik LP = `tx.from` transaksi ModifyLiquidity, BUKAN `sender` di log (itu selalu PositionManager).
--     60 pool acak → 50 pemilik LP berbeda; 30 pool sel audit → 28 pemilik berbeda, dan pemilik = deployer
--     token pada 30/30. Jadi bukan satu operator melainkan template peluncuran publik yang dipakai banyak orang.
--   • pendana = pengirim dana native pertama ke pemilik LP. 11 dompet segar → 28 pendana berbeda; 4 pendana
--     yang muncul dua kali semuanya hot wallet (nonce 1.277–1.512). TIDAK ada satu dompet induk.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Potongan
-- yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan pernah
-- menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

-- Atribusi per pool. pm_liq (065) DIPERTAHANKAN sebagai diagnostik saja — sejak sekarang ia tidak pernah lagi
-- menjadi kunci peluncur.
ALTER TABLE arc_pool ADD COLUMN lp_owner TEXT;
ALTER TABLE arc_pool ADD COLUMN pendana TEXT;
ALTER TABLE arc_pool ADD COLUMN lp_tx TEXT;
ALTER TABLE arc_pool ADD COLUMN atribusi_pada INTEGER;
ALTER TABLE arc_pool ADD COLUMN pendana_pada INTEGER;
CREATE INDEX IF NOT EXISTS idx_arc_pool_lp_owner ON arc_pool(lp_owner);
CREATE INDEX IF NOT EXISTS idx_arc_pool_pendana ON arc_pool(pendana);
CREATE INDEX IF NOT EXISTS idx_arc_pool_atribusi ON arc_pool(atribusi_pada, pada_lahir);

-- Ringkasan peluncur dihitung ulang penuh tiap tick, jadi cukup menambah kolom; baris lama yang kuncinya masih
-- memakai position manager dibuang sekali di bawah.
ALTER TABLE arc_peluncur ADD COLUMN jenis TEXT;
ALTER TABLE arc_peluncur ADD COLUMN induk TEXT;

-- Baris ringkasan lama memakai kunci pm_liq|kode_hash yang sudah tidak sah. Dihapus supaya gerbang tidak
-- memvonis dari kunci infrastruktur sampai job berikutnya menulis ulang (≤ 5 menit).
DELETE FROM arc_peluncur;

-- lp_owner baris lama TIDAK bisa diisi dari data yang ada (tx.from tidak pernah disimpan); kolektor arcSwap
-- mengisinya di latar, pool termuda dulu. Yang bisa diisi sekarang hanya `lp_tx`, dari riwayat likuiditas.
UPDATE arc_pool SET lp_tx = (
  SELECT l.tx FROM arc_pool_liq l WHERE l.pool_id = arc_pool.id AND l.tx IS NOT NULL
   ORDER BY l.blok, l.log_index LIMIT 1)
 WHERE lp_tx IS NULL
