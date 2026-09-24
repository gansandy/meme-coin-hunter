-- NADIR: kejar uji maju setia backtest v2 (25 Sep 2026, docs/riset/skrip/nadir-bt/bt-nadir-v2.cjs) — kursor
-- kol_alert kini diinisialisasi 14 hari ke belakang (bukan MAX(id)), sehingga sentuhan zona 10-30% pertama bisa
-- terjadi SEBELUM "nadir_mulai" (uji maju baru dimulai) -> baris itu dicatat sbg PENYEBUT saja (tanpa posisi
-- paper). `jenis` membedakan hasil sentuhan pertama per baris; `backlog` menandai token yang scan snapshotnya
-- masih terpotong LIMIT (belum mengejar `now`) supaya ringkasNadir bisa melaporkan "belum mengejar" jujur.
ALTER TABLE nadir_status ADD COLUMN jenis TEXT;
ALTER TABLE nadir_status ADD COLUMN backlog INTEGER NOT NULL DEFAULT 0;
