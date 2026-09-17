-- ARC MIKRO (17 Sep 2026, user: "signal chain arc yang di bawah 8k yang masih baru dan tidak rug,
-- ada wallet kualitas A atau B di dalamnya, usia di bawah 40 menit").
--
-- Saringan anti-rug butuh satu fakta yang belum pernah disimpan: SIAPA yang membuat token itu. Deployer =
-- pengirim transaksi yang memuat mint pertama token (Transfer dari 0x0). Disimpan di arc_pool supaya
-- "deployer ini sudah bikin berapa token dalam 7 hari" bisa dihitung dari DB tanpa panggilan RPC ulang.
ALTER TABLE arc_pool ADD COLUMN deployer TEXT;
CREATE INDEX IF NOT EXISTS idx_arc_pool_deployer ON arc_pool(deployer, pada_lahir);
CREATE INDEX IF NOT EXISTS idx_arc_pool_lahir ON arc_pool(pada_lahir);
