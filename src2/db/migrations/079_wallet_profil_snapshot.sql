-- SNAPSHOT PROFIL WALLET "AS-OF" (kritik Astra 18 Sep 2026, P0).
--
-- Masalah: kualitasWalletToken(tokenId, tsKini) membatasi TRANSAKSI ke <= tsKini, tetapi tier/skor_edge/hit_rate
-- diambil dari `wallet_profil` KINI — yaitu hasil yang baru matang beberapa hari SESUDAH tsKini. Backtest apa pun
-- yang memakai angka itu melihat masa depan. Tabel ini merekam keadaan profil pada satu waktu (append-only,
-- satu baris per wallet per as_of) supaya pembacaan historis benar-benar kausal.
--
-- Aturan pakai (dipaksa di src2/belajar/walletMemori.ts + walletKonfirmasi.ts):
--   • pembacaan as-of memakai baris dengan as_of TERBESAR yang <= tsKini, per (chain, wallet)
--   • tidak ada snapshot <= tsKini  -> hasil diberi label "analisis sekarang", TIDAK boleh dipakai backtest kausal
--   • label hasil (runner/menang) yang baru matang setelah as_of memang tidak ada di baris itu — itu tujuannya.
CREATE TABLE IF NOT EXISTS wallet_profil_snapshot (
  as_of INTEGER NOT NULL,               -- ms; waktu snapshot diambil
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,                 -- identitas PENUH: EVM huruf kecil, Solana apa adanya (JANGAN di-lower)
  handle TEXT,
  tier TEXT,
  skor_edge REAL,
  hit_rate REAL,
  hit_runner REAL,
  n_token INTEGER,
  n_dinilai INTEGER,
  n_runner INTEGER,
  n_menang INTEGER,
  roi_median REAL,
  konsentrasi_untung REAL,
  hold_median_menit REAL,
  spray_index REAL,
  PRIMARY KEY (as_of, chain, wallet)
);
CREATE INDEX IF NOT EXISTS idx_wps_asof ON wallet_profil_snapshot(chain, wallet, as_of DESC);
CREATE INDEX IF NOT EXISTS idx_wps_waktu ON wallet_profil_snapshot(as_of DESC);

-- Daftar "wallet hebat" (kv wallet_hebat_daftar) juga berubah tiap hari dan ikut dipakai sebagai bukti.
-- Tanpa snapshot, daftar hari ini akan dipakai untuk menilai keputusan minggu lalu.
CREATE TABLE IF NOT EXISTS wallet_hebat_snapshot (
  as_of INTEGER NOT NULL,
  handle TEXT NOT NULL,                 -- huruf kecil (handle X/Fomo, bukan alamat)
  PRIMARY KEY (as_of, handle)
);
CREATE INDEX IF NOT EXISTS idx_whs_waktu ON wallet_hebat_snapshot(as_of DESC);
