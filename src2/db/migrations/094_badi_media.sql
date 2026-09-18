-- MEDIA, EDIT & FORWARD MEMEBADI (18 Sep 2026) -- lintasan kedua atas riwayat grup.
--
-- Lintasan pertama (088/backfill-badi.ts) hanya menyimpan pesan YANG PUNYA TEKS: 2.809 dari 3.509 id.
-- ~700 id sisanya adalah pesan media-saja, stiker, pesan layanan, dan pesan terhapus. Itu gap yang mahal,
-- karena rencana entri pemilik grup sering dikirim sebagai GAMBAR chart ber-zona ("Entry Area", "SKENARIO A/B")
-- dan kartu PNL juga gambar. Empat kolom di bawah membuat gap itu terlihat di tabel, bukan hanya di dokumen.
--
-- RINGKASAN HARIAN DIEDIT BERKALI-KALI dalam satu hari ("edited 12:43 PM"): hasil 🟢/🔴/🟡 sebuah call bisa
-- berubah setelah pertama kali ditulis. Karena itu pesan yang disunting TIDAK menimpa diam-diam: baris
-- badi_pesan diperbarui ke versi terbaru dan versi SEBELUMNYA disalin ke badi_pesan_versi. Tanpa ini,
-- "apa yang mereka tulis saat itu" hilang dan hanya versi terakhir yang bisa dibaca -- persis kebocoran
-- look-ahead yang dijaga migrasi 086/088.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063/086): jangan pernah menaruh ";" di akhir baris komentar dan
-- jangan menutup berkas ini dengan blok komentar -- runSqlScript() memecah berkas pada ";" di akhir baris.

ALTER TABLE badi_pesan ADD COLUMN edit_date INTEGER;

ALTER TABLE badi_pesan ADD COLUMN fwd_dari TEXT;

ALTER TABLE badi_pesan ADD COLUMN punya_media INTEGER NOT NULL DEFAULT 0;

ALTER TABLE badi_pesan ADD COLUMN grouped_id TEXT;

CREATE INDEX IF NOT EXISTS idx_badi_pesan_media ON badi_pesan(punya_media, pada_pesan);

CREATE TABLE IF NOT EXISTS badi_pesan_versi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pesan_id INTEGER NOT NULL,        -- badi_pesan.id
  chat_id TEXT,
  msg_id INTEGER NOT NULL,
  teks_lama TEXT NOT NULL,          -- isi SEBELUM suntingan ini
  edit_date_lama INTEGER,           -- edit_date yang tercatat sebelum suntingan (NULL = versi pertama)
  edit_date_baru INTEGER,           -- edit_date versi yang menggantikannya
  direkam INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_badi_pesan_versi_pesan ON badi_pesan_versi(pesan_id, direkam)
