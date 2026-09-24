-- KATALIS MULTI-CHAIN (24 Sep 2026 malam): katalis nyata (Xi Jinping -> panda "Ping Ping and Fu Shuang") meledak di
-- BSC (Flap ...7777, 9 KOL) tapi detektor katalis sebelumnya hanya membaca rank chain sol. Tambah kolom chain;
-- baris LAMA dianggap solana (default). Klaster & cache token dikunci per chain di belajar/katalis.ts.
--
-- REVISI 22:55 WIB: versi pertama membangun ulang katalis_klaster (DROP TABLE) → di server GAGAL "FOREIGN KEY
-- constraint failed" (katalis_token.klaster_id & katalis_kartu_log.klaster_id merujuk tabel ini dan berisi data;
-- foreign_keys = ON) dan bot restart berulang 22:43–22:49. Sekarang HANYA menambah kolom — tanpa DROP/rename.
-- UNIQUE lama (kunci, pertama_pada) tetap; bentrok lintas chain (kunci sama + anchor ms sama) nyaris mustahil dan
-- ditangani INSERT OR IGNORE di katalis.ts (klaster itu dilewati, tick tidak gagal).
ALTER TABLE katalis_klaster ADD COLUMN chain TEXT NOT NULL DEFAULT 'solana';
CREATE INDEX IF NOT EXISTS idx_katalis_klaster_chain ON katalis_klaster (chain, kunci);
ALTER TABLE katalis_token ADD COLUMN chain TEXT NOT NULL DEFAULT 'solana';
CREATE INDEX IF NOT EXISTS idx_katalis_token_chain ON katalis_token (chain);
