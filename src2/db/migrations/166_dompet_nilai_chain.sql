-- NILAI DOMPET PER CHAIN, metode BELI-SENDIRI-2 (3 Okt 2026, boss: wallet dinilai PER CHAIN; "token transfer masuk ga usah
-- dihitung transaksi dia, dianggap tidak ada"). Reviewer Astra menolak rumus proporsional agregat lama (beli ÷ (beli + transfer)
-- dikali seluruh jual) karena mengabaikan urutan waktu → src2/belajar/nilaiDompetChain.ts menilai token beli-bersih dengan biaya
-- rata-rata dan token campuran dengan kejadian berurutan. Satu baris per (chain, wallet); kontrak bukti lengkap di kontrak_json.
-- Alamat EVM huruf kecil, Solana apa adanya; chain internal ("solana", bukan "sol"). Gagal di tengah → baris lama TIDAK diubah,
-- hanya gagal_terakhir/gagal_pada yang diisi (fetched_at lama = kedaluwarsa terlihat). HANYA CREATE (tanpa DROP).
CREATE TABLE IF NOT EXISTS dompet_nilai_chain (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  metode_versi TEXT,
  fetched_at INTEGER,               -- epoch ms pengambilan holdings GMGN yang menghasilkan kontrak ini
  vonis TEXT,                       -- UNTUNG | UNTUNG_1_TOKEN | BELUM_JUAL_UNTUNG | RUGI | DATA_KURANG
  terealisasi_usd REAL,
  belum_usd REAL,                   -- NULL bila tak satu pun token dinilai punya harga
  modal_usd REAL,
  n_terjual INTEGER,
  kontrak_json TEXT,
  gagal_terakhir TEXT,
  gagal_pada INTEGER,
  PRIMARY KEY (chain, wallet)
);
