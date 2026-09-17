-- CACHE SWAP & TIMESTAMP BLOK UNTUK PENGAWAL POSISI MANUAL (17 Sep 2026, review Astra).
--
-- Alasan tabel ini ada (tiga cacat yang diperbaiki sekaligus):
--   1. Sumber arus HARUS event Swap v3 dengan kaki USDC bertanda, bukan Transfer masuk/keluar pool. Transfer
--      ikut menghitung deposit/withdraw LP, donation, dan lalu lintas router sebagai "beli/jual".
--   2. Nominal USD harus diambil dari kaki USDC swap ITU SENDIRI, bukan jumlah token x harga sekarang —
--      kalau tidak, ambang "jual >= $1k" berubah hanya karena harga terbaru bergerak.
--   3. Bin 5/15 menit harus tetap pada batas UTC dan ditentukan oleh NOMOR BLOK nyata, supaya dua pemindaian
--      pada detik berbeda menghasilkan bin yang sama (bukan jendela yang bergeser tiap scan).
-- Cache ini juga membuat ringkasan 6-10 jam bisa dihitung ulang tanpa memindai RPC berulang.

-- Timestamp blok NYATA dari header (bukan interpolasi). Dipakai untuk mengunci batas bin UTC ke nomor blok;
-- karena batas bin selalu kelipatan 5/15 menit, tiap batas hanya perlu dicari sekali seumur hidup.
CREATE TABLE IF NOT EXISTS kawal_blok (
  blok INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL
);

-- Satu baris per event Swap v3 pool yang dikawal. `usd` = |kaki USDC| pada saat swap; `beli` = 1 bila pool
-- MENERIMA USDC (trader membeli token). `wallet` = recipient untuk beli / sender untuk jual (perkiraan pemilik
-- ekonomi; router disaring belakangan), `pengirim` = sender mentah. txHash + log_index disimpan agar dedup dan
-- penelusuran ulang bisa diverifikasi.
CREATE TABLE IF NOT EXISTS kawal_swap (
  pool_id TEXT NOT NULL,
  blok INTEGER NOT NULL,
  log_index INTEGER NOT NULL,
  tx TEXT,
  usd REAL NOT NULL,
  beli INTEGER NOT NULL,
  wallet TEXT,
  pengirim TEXT,
  PRIMARY KEY (pool_id, blok, log_index)
);
CREATE INDEX IF NOT EXISTS idx_kawal_swap_pool_blok ON kawal_swap(pool_id, blok);
CREATE INDEX IF NOT EXISTS idx_kawal_swap_wallet ON kawal_swap(pool_id, wallet)
