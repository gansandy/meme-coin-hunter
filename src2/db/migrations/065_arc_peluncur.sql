-- PENARIKAN LIKUIDITAS ARC + RINGKASAN PELUNCUR (17 Sep 2026, tindak lanjut docs/riset/audit-arc-30.md).
--
-- Audit 30 pool membuktikan "sel sniper" Riset N adalah artefak SATU launchpad yang menarik kembali
-- likuiditasnya: 93 % pool rug (median +259 dtk sesudah likuiditas masuk), 149/168 token bytecode identik,
-- 167/168 likuiditas lewat satu position manager 0x6049c9a0..., setoran USDC identik 7000,53. Jalur sniper
-- DITUTUP. Yang tersisa berguna adalah PENGENALAN PELUNCUR-nya.
--
-- Kolektor 064 menyimpan delta_liq bertanda, tetapi hanya sebagai angka kumulatif: berapa USDC yang KELUAR pada
-- satu event tidak pernah tercatat, jadi rug tidak terlihat sama sekali di DB. Tiga kolom pertama memperbaiki itu.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Potongan yang
-- isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan pernah menaruh
-- ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

-- Per EVENT ModifyLiquidity (bukan kumulatif): usdc_delta bertanda, plus penarikan yang dipisahkan sendiri.
-- Estimasi memakai harga LAHIR pool (sqrt0) seperti kolom kumulatif di atasnya — untuk burn yang terjadi jauh
-- dari harga lahir angkanya perkiraan, tetapi cukup untuk pertanyaan "apakah setoran awal ditarik kembali".
ALTER TABLE arc_pool_liq ADD COLUMN usdc_delta REAL;
ALTER TABLE arc_pool_liq ADD COLUMN tarik INTEGER;
ALTER TABLE arc_pool_liq ADD COLUMN usdc_tarik REAL;
CREATE INDEX IF NOT EXISTS idx_arc_pool_liq_tarik ON arc_pool_liq(tarik, pada);

-- ISI ULANG baris lama. usdc_nyata sudah disimpan KUMULATIF sejak 064, jadi USDC per event = selisih dengan baris
-- sebelumnya pada pool yang sama (urut blok, logIndex). Tanpa ini seluruh riwayat yang sudah terkumpul tidak bisa
-- dipakai menghitung rug dan pengenalan peluncur baru mulai dari nol.
UPDATE arc_pool_liq SET usdc_delta = usdc_nyata - COALESCE((
  SELECT b.usdc_nyata FROM arc_pool_liq b
   WHERE b.pool_id = arc_pool_liq.pool_id
     AND (b.blok < arc_pool_liq.blok OR (b.blok = arc_pool_liq.blok AND b.log_index < arc_pool_liq.log_index))
   ORDER BY b.blok DESC, b.log_index DESC LIMIT 1), 0)
 WHERE usdc_delta IS NULL AND usdc_nyata IS NOT NULL;
UPDATE arc_pool_liq SET tarik = CASE WHEN CAST(delta_liq AS REAL) < 0 THEN 1 ELSE 0 END WHERE tarik IS NULL;
UPDATE arc_pool_liq SET usdc_tarik = CASE WHEN tarik = 1 THEN ABS(COALESCE(usdc_delta, 0)) ELSE 0 END WHERE usdc_tarik IS NULL;

-- Sidik jari peluncur di baris pool: siapa yang menaruh likuiditas (position manager / kontrak launchpad) dan
-- hash bytecode token (keccak eth_getCode, satu panggilan per token, di-cache selamanya lewat kode_pada).
ALTER TABLE arc_pool ADD COLUMN pm_liq TEXT;
ALTER TABLE arc_pool ADD COLUMN kode_hash TEXT;
ALTER TABLE arc_pool ADD COLUMN kode_pada INTEGER;
CREATE INDEX IF NOT EXISTS idx_arc_pool_peluncur ON arc_pool(pm_liq, kode_hash);

-- pm_liq baris lama diambil dari pengirim ModifyLiquidity PERTAMA yang sudah tercatat (kolom `pengirim`, 064).
UPDATE arc_pool SET pm_liq = (
  SELECT l.pengirim FROM arc_pool_liq l WHERE l.pool_id = arc_pool.id ORDER BY l.blok, l.log_index LIMIT 1)
 WHERE pm_liq IS NULL;

-- Ringkasan per PELUNCUR (position manager + bytecode token), dihitung ulang tiap 10 menit dari
-- arc_pool_liq + arc_swap. Murni pengamatan: tidak memicu kartu, tidak memicu posisi paper apa pun.
CREATE TABLE IF NOT EXISTS arc_peluncur (
  kunci TEXT PRIMARY KEY,          -- pm_liq + '|' + kode_hash (kode_hash '?' bila belum diambil)
  pm TEXT,
  kode_hash TEXT,
  n_pool_24 INTEGER NOT NULL DEFAULT 0,
  n_pool_72 INTEGER NOT NULL DEFAULT 0,
  n_matang_24 INTEGER NOT NULL DEFAULT 0,  -- penyebut rug-rate: pool yang umurnya sudah melewati jendela 60 mnt
  n_matang_72 INTEGER NOT NULL DEFAULT 0,
  n_rug_24 INTEGER NOT NULL DEFAULT 0,     -- likuiditas ditarik ≥ 80 % dari setoran dalam 60 menit pertama
  n_rug_72 INTEGER NOT NULL DEFAULT 0,
  med_detik_rug REAL,                      -- median detik dari setoran pertama sampai ambang 80 % terlewati
  med_usdc_setor REAL,                     -- median USDC yang disetor per pool (penanda template: nilai identik)
  n_bertahan INTEGER NOT NULL DEFAULT 0,   -- pool > 6 jam, volume > $1k, tanpa rug
  pada INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_arc_peluncur_pool24 ON arc_peluncur(n_pool_24)
