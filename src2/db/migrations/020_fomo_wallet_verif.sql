-- FW (5 Sep 2026 sore): transfer masuk bukan berarti beli. Simpan hasil verifikasi struk transaksi.
ALTER TABLE fomo_wallet_tx ADD COLUMN payer TEXT;
ALTER TABLE fomo_wallet_tx ADD COLUMN verifikasi TEXT;
ALTER TABLE fomo_wallet_tx ADD COLUMN harga_efektif REAL;
