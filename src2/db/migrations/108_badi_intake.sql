-- INTAKE-1 MEMEBADI (19 Sep 2026 malam; audit PM Astra "integrasi intake ke profit").
--
-- (a) badi_resolusi_antre: resolusi CA/ticker yang GAGAL tidak lagi hilang diam-diam. Sebelum ini kegagalan sesaat hanya
--     menjadi baris log, dan replay pesan yang sama berhenti di INSERT OR IGNORE badi_pesan (changes = 0) -> kehilangan permanen.
--     status: UNRESOLVED (menunggu retry, tahan restart) -> RESOLVED | AMBIGU | GAGAL_FINAL | EXPIRED
--     kode  : FETCH_FAILED | UNRESOLVED_CA | EXPIRED (kosakata src2/pipa/kodeStatus.ts)
-- (b) badi_pesan.ca_konteks_json / balas_ke_msg_id: CA yang datang dari KONTEKS (pesan yang dibalas, URL entitas tautan),
--     bukan dari teks pesan itu sendiri. Kasus nyata 19 Sep: pemilik grup mengetik "Cek" sebagai balasan ke pesan ber-CA.
-- (c) badi_call.asal_ca: teks | tautan | balasan | suntingan -- supaya rapor rekam jejak bisa memisahkan call warisan konteks.
--
-- Idempoten: ALTER yang kolomnya sudah ada dilewati pemutar migrasi ("duplicate column name").

CREATE TABLE IF NOT EXISTS badi_resolusi_antre (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pesan_id INTEGER NOT NULL,
  msg_id INTEGER,
  kunci TEXT NOT NULL,
  ticker TEXT,
  ca TEXT,
  asal_ca TEXT,
  status TEXT NOT NULL DEFAULT 'UNRESOLVED',
  kode TEXT,
  percobaan INTEGER NOT NULL DEFAULT 0,
  coba_lagi_pada INTEGER,
  galat TEXT,
  bahan_json TEXT NOT NULL,
  dibuat INTEGER NOT NULL,
  diperbarui INTEGER NOT NULL,
  UNIQUE (pesan_id, kunci)
);

CREATE INDEX IF NOT EXISTS idx_badi_resolusi_status ON badi_resolusi_antre(status, coba_lagi_pada);

ALTER TABLE badi_pesan ADD COLUMN ca_konteks_json TEXT;

ALTER TABLE badi_pesan ADD COLUMN balas_ke_msg_id INTEGER;

ALTER TABLE badi_call ADD COLUMN asal_ca TEXT
