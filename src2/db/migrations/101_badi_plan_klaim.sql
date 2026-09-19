-- BADI PLAN — waktu klaim ANTRE->MENGISI (PM-01b/PM-02, 19 Sep 2026, lihat astra/jawaban/20260919-0345-pm01b-pm02b.md).
--
-- Insiden DOG (18 Sep 23:25 WIB): klaim atomik ANTRE->MENGISI sudah ada, tapi `finally` di isiRencana()
-- mengembalikan MENGISI->ANTRE tiap kali `bukaPosisiUji` gagal MENGEMBALIKAN nilai (termasuk saat ia
-- MELEMPAR sesudah efek samping sudah terjadi -- posisi paper sudah terbuka). `!pos` bukan bukti
-- "belum terjadi apa-apa". Kolom ini menyimpan SAAT klaim terjadi, dipakai dua jalur:
--   1. isiRencana() sendiri: kalau bukaPosisiUji melempar, cari posisi yang terbuka SEJAK `pada_klaim`
--      sebelum memutuskan antre ulang (lihat rekonsiliasiSetelahKlaim() di mesinBp.ts).
--   2. Pemulihan restart: baris MENGISI yang `pada_klaim`-nya lebih tua dari beberapa menit saat bpTick
--      berikutnya jalan (proses lama kemungkinan crash sebelum sempat menutup status) -- direkonsiliasi
--      dengan cara yang SAMA, bukan otomatis dikembalikan ANTRE.
-- Baris lama (dibuat sebelum migrasi ini) tidak punya pada_klaim -- rekonsiliasi memakai pada_antre sebagai
-- gantinya (lebih tua, jadi ambang "basi" tetap konservatif untuk baris warisan itu).

ALTER TABLE badi_plan ADD COLUMN pada_klaim INTEGER;

CREATE INDEX IF NOT EXISTS idx_badi_plan_mengisi ON badi_plan(status, pada_klaim);
