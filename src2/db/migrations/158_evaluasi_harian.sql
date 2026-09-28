-- EVALUATOR HARIAN (28 Sep 2026, perintah laptop P3): nilai harian tiap sumber paper dalam $ @ $10 per posisi —
-- semua grup uji_kertas aktif + narasi_kartu + bdy_posisi — realisasi + terbuka, dengan & tanpa pemenang terbesar,
-- dan USULAN (bukan tindakan) mematikan. Hanya CREATE (aturan migrasi server).
CREATE TABLE IF NOT EXISTS evaluasi_harian (
  tanggal TEXT NOT NULL,               -- YYYY-MM-DD WIB
  sumber TEXT NOT NULL,                -- uji_kertas | narasi_kartu | bdy_posisi
  grup TEXT NOT NULL,                  -- nama grup uji_kertas; '-' untuk narasi_kartu / bdy_posisi
  jendela TEXT NOT NULL,               -- semua | 7h (posisi dibuka 7 hari terakhir)
  n INTEGER NOT NULL,                  -- posisi ternilai
  n_belum INTEGER NOT NULL,            -- posisi belum punya nilai (belum dinilai / tanpa harga)
  modal REAL NOT NULL,                 -- $10 × n
  realisasi REAL NOT NULL,
  terbuka REAL NOT NULL,
  nilai REAL NOT NULL,                 -- realisasi + terbuka
  terbesar_ref TEXT,                   -- CA / simbol posisi bernilai terbesar
  terbesar_nilai REAL,
  nilai_tanpa_terbesar REAL,
  modal_tanpa_terbesar REAL,
  usul TEXT NOT NULL,                  -- LANJUT | PANTAU | USUL_MATIKAN | SAMPEL_KURANG
  alasan TEXT,
  dibuat_pada INTEGER NOT NULL,
  PRIMARY KEY (tanggal, sumber, grup, jendela)
);
CREATE INDEX IF NOT EXISTS idx_evaluasi_harian_usul ON evaluasi_harian(usul, tanggal);
