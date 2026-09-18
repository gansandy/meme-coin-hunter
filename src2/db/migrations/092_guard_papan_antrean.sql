-- VERSI GUARD PAPAN + ANTREAN ADIL TINDAK LANJUT + FRESHNESS KANDIDAT DAY PHASE (18 Sep 2026).
-- Menjawab `astra/jawaban/STATUS-20260918-2.md` §"Yang terlewat" (papan lama sesudah migrasi; follow-up 60
-- token yang bisa membuat sebagian tidak pernah dipotret) dan §P0 (holder yang salah umur jangan eligible).
--
-- Tidak satu pun kolom di bawah mengubah arti kolom lama. Semuanya menambah LABEL versi/pembukuan antrean.

-- ── 1. Papan wallet: versi guard yang BERLAKU saat baris papan dibangun ─────────────────────────────────
-- Astra: "Guard baru ketika membangun papan belum otomatis membatalkan papan lama yang dibangun sebelum
-- verified-close berlaku. Kaitkan ranking/cohort ke versi guard, atau tolak cohort pre-migration untuk
-- penggunaan entry." Baris papan yang ditulis SEBELUM migrasi 087 tidak punya pemisahan
-- n_tutup_verifikasi/n_tutup_perkiraan, jadi peringkatnya dibuat dengan ambang yang LEBIH LONGGAR.
-- NULL = pra-guard (dibangun sebelum kolom ini ada) — sengaja TIDAK diisi nilai palsu secara retroaktif.
ALTER TABLE wallet_profit ADD COLUMN versi_guard TEXT;
CREATE INDEX IF NOT EXISTS idx_wp_versi_guard ON wallet_profit(chain, tanggal, versi_guard);

-- ── 2. Antrean ADIL tindak lanjut prospektif ────────────────────────────────────────────────────────────
-- Astra: "daftarTokenTindakLanjut mengurutkan horizon_habis lalu LIMIT 60. Kandidat pending yang sama dapat
-- memenuhi slot setiap tick hingga kedaluwarsa. P=1 hanya berarti semua dipilih masuk antrian, bukan semua
-- memperoleh observasi." Tabel ini memegang `last_attempt`/`next_due` per token sehingga urutan berputar
-- (round-robin) dan tiap token mendapat giliran dalam satu cadence, bukan hanya yang horizonnya tercepat.
--
-- SATU BARIS PER TOKEN (bukan per kandidat): dedup terjadi di kunci primer, bukan di SELECT DISTINCT yang
-- kemudian dipotong LIMIT.
CREATE TABLE IF NOT EXISTS tindak_lanjut_antre (
  token_id INTEGER PRIMARY KEY,
  pertama_pada INTEGER NOT NULL,      -- kapan token ini pertama kali masuk antrean
  horizon_habis INTEGER NOT NULL,     -- horizon TERJAUH di antara kandidat pending token ini
  last_attempt INTEGER,               -- kapan terakhir kali token ini DILAYANI (dikembalikan ke kolektor)
  next_due INTEGER NOT NULL,          -- paling cepat kapan ia boleh dilayani lagi
  n_diminta INTEGER NOT NULL DEFAULT 0,   -- berapa kali ia JATUH TEMPO (requested)
  n_dilayani INTEGER NOT NULL DEFAULT 0,  -- berapa kali ia benar-benar dikembalikan (served)
  n_telat INTEGER NOT NULL DEFAULT 0,     -- dilayani lebih dari satu cadence sesudah next_due (late)
  n_gagal INTEGER NOT NULL DEFAULT 0      -- horizon habis padahal belum pernah dilayani (failed)
);
CREATE INDEX IF NOT EXISTS idx_tla_due ON tindak_lanjut_antre(next_due, last_attempt);
CREATE INDEX IF NOT EXISTS idx_tla_horizon ON tindak_lanjut_antre(horizon_habis);

-- ── 3. Kandidat Day Phase: kesegaran sumber DICATAT, bukan disimpulkan ──────────────────────────────────
-- PY-DAYPHASE-2 menolak holder yang salah umur. Supaya penolakan itu bisa diaudit belakangan, umur NYATA
-- kedua endpoint (dihitung dari source_as_of, bukan dari label `titik`) dan klausa kontrak yang dilanggar
-- disimpan pada barisnya sendiri.
ALTER TABLE dayphase_kandidat ADD COLUMN holder_kini_umur_jam REAL;
ALTER TABLE dayphase_kandidat ADD COLUMN holder_histori_umur_jam REAL;
ALTER TABLE dayphase_kandidat ADD COLUMN holder_pelanggaran TEXT;      -- JSON array klausa H1–H6
ALTER TABLE dayphase_kandidat ADD COLUMN sumber_freshness TEXT;        -- JSON: umur & sumber tiap masukan
ALTER TABLE dayphase_kandidat ADD COLUMN jalur_titik INTEGER;          -- jumlah titik harga ≤ ts keputusan
ALTER TABLE dayphase_kandidat ADD COLUMN sideways_status TEXT;
CREATE INDEX IF NOT EXISTS idx_dpk_versi ON dayphase_kandidat(versi_aturan, pada DESC);
