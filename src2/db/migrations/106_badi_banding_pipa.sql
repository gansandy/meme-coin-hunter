-- BANDING MEMEBADI vs PIPA (19 Sep 2026, perintah pemilik: "setiap dia ada CA baru coba test di tempat kita ...
-- bandingkan dan pelajari"). Tabel badi_banding (migrasi 088) dipakai sebagai ANTRE + HASIL oleh src2/pipa/bandingBadi.ts.
-- Idempoten: ALTER yang kolomnya sudah ada dilewati pemutar migrasi ("duplicate column name").
-- status: ANTRE -> JALAN (klaim ber-id) -> SELESAI | KEDALUWARSA | GAGAL. Baris lama (sebelum migrasi ini) = SELESAI.
ALTER TABLE badi_banding ADD COLUMN status TEXT NOT NULL DEFAULT 'SELESAI';
ALTER TABLE badi_banding ADD COLUMN klaim_id TEXT;
ALTER TABLE badi_banding ADD COLUMN klaim_pada INTEGER;
ALTER TABLE badi_banding ADD COLUMN diproses_pada INTEGER;
ALTER TABLE badi_banding ADD COLUMN msg_id INTEGER;
ALTER TABLE badi_banding ADD COLUMN pengirim_mereka TEXT;
ALTER TABLE badi_banding ADD COLUMN peran_mereka TEXT;
ALTER TABLE badi_banding ADD COLUMN vonis_norm_mereka TEXT;
ALTER TABLE badi_banding ADD COLUMN data_mereka_kosong INTEGER NOT NULL DEFAULT 0;
ALTER TABLE badi_banding ADD COLUMN vonis_t0 TEXT;
ALTER TABLE badi_banding ADD COLUMN vonis_t1 TEXT;
ALTER TABLE badi_banding ADD COLUMN vonis_deep TEXT;
ALTER TABLE badi_banding ADD COLUMN vonis_norm_kita TEXT;
ALTER TABLE badi_banding ADD COLUMN as_of_kita INTEGER;
ALTER TABLE badi_banding ADD COLUMN harga_asof REAL;
ALTER TABLE badi_banding ADD COLUMN bukan_asof INTEGER NOT NULL DEFAULT 0;
ALTER TABLE badi_banding ADD COLUMN deep_baru INTEGER NOT NULL DEFAULT 0;
ALTER TABLE badi_banding ADD COLUMN vonis_beda INTEGER;
ALTER TABLE badi_banding ADD COLUMN detail_json TEXT;
ALTER TABLE badi_banding ADD COLUMN maks_kali_1j REAL;
ALTER TABLE badi_banding ADD COLUMN min_kali_1j REAL;
ALTER TABLE badi_banding ADD COLUMN maks_kali_6j REAL;
ALTER TABLE badi_banding ADD COLUMN min_kali_6j REAL;
ALTER TABLE badi_banding ADD COLUMN min_kali_24j REAL;
ALTER TABLE badi_banding ADD COLUMN hasil_24j TEXT;
ALTER TABLE badi_banding ADD COLUMN benar_24j TEXT;
ALTER TABLE badi_banding ADD COLUMN ukur_tahap INTEGER NOT NULL DEFAULT 0;
ALTER TABLE badi_banding ADD COLUMN kartu_pada INTEGER;

CREATE INDEX IF NOT EXISTS idx_badi_banding_status ON badi_banding(status, pada);
CREATE INDEX IF NOT EXISTS idx_badi_banding_ca ON badi_banding(ca, pada);

-- Kuota deep TERPISAH: asal = 'banding' tidak dihitung ke kuota corong (pipa.deep.maksTokenPerJam), dan sebaliknya.
-- Cache tetap dipakai bersama (hasil deep banding = cache gratis bagi corong).
ALTER TABLE pipa_deep ADD COLUMN asal TEXT
