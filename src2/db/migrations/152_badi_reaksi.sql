-- REAKSI PESAN MEMEBADI (26 Sep 2026). Badidoyo (pemilik grup, handle mrbadidoyo, di badi_pesan tersamar anggota#ba34f5)
-- menandai token pilihannya dengan REAKSI jempol pada pesan badidogbot di topik TOKEN HOT DI X, BADI ALPHA, dan CA grade A.
-- Reaksi tidak pernah direkam sebelumnya, sehingga varian BDY hanya melihat sebagian pilihan hariannya.
-- Modul src2/belajar/badiReaksi.ts (rekam + pindai ulang tiap 5 mnt lewat sesi pengguna), pemicu di src2/dagang/bdy.ts
-- (uraiReaksiBdy, pemicu jempol) dan src2/belajar/early.ts. Uji src2/alat/uji-badi-reaksi.ts. HANYA CREATE.
--
-- Satu baris per (pesan, emoji, pengguna). pengguna = mrbadidoyo untuk pemilik grup (kolom pemilik = 1), handle apa adanya
-- untuk bot, anggota#hash untuk anggota lain (samarkanPengirim, sama dengan badi_pesan), kanal:id bila bereaksi sebagai kanal,
-- dan tanda bintang untuk BARIS HITUNGAN per emoji (jumlah = hitungan dari Telegram). tanpa_pengguna = 1 pada baris hitungan
-- bila tidak semua pemberi reaksi emoji itu bisa dikenali (grup menyembunyikan daftar / daftar tidak terbaca).
-- pada_dilihat = saat KITA pertama melihat reaksi itu = waktu pilihan (bukan waktu pesan, bukan pada_reaksi) supaya tanpa look-ahead.
-- awal = 1 bila terlihat pada pindaian PERTAMA sesudah fitur dipasang (tumpukan lama) sehingga tidak pernah menjadi pemicu.
-- Kursor pemicu memakai rowid tabel ini (tidak pernah ada DELETE).
CREATE TABLE IF NOT EXISTS badi_reaksi (
  chat_id TEXT NOT NULL,
  msg_id INTEGER NOT NULL,
  emoji TEXT NOT NULL,
  pengguna TEXT NOT NULL,
  pemilik INTEGER NOT NULL DEFAULT 0,
  jumlah INTEGER NOT NULL DEFAULT 1,
  tanpa_pengguna INTEGER NOT NULL DEFAULT 0,
  sumber TEXT,
  pada_reaksi INTEGER,
  pada_dilihat INTEGER NOT NULL,
  terakhir_dilihat INTEGER NOT NULL,
  awal INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chat_id, msg_id, emoji, pengguna)
);
CREATE INDEX IF NOT EXISTS idx_badi_reaksi_pemilik ON badi_reaksi(pemilik, emoji, pada_dilihat);
