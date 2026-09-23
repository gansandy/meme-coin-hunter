-- PERBAIKAN 113 (23 Sep 2026, dicek pada data GMGN nyata): token info GMGN TIDAK berisi market_cap (dihitung
-- harga × circulating_supply), umur token ada di creation_timestamp (open_timestamp = 0 untuk token bonding), dan
-- total_fee dalam satuan NATIVE (SOL), bukan USD. Kolom diganti nama; rasio kini = fee SOL per MC $10k
-- (patokan Ponyin: ≥ 0,8–1 SOL per $10k), hanya diberi label untuk Solana. Baris lama (salah hitung) dihapus.
ALTER TABLE buku_call_token RENAME COLUMN total_fee_usd TO total_fee_native;
ALTER TABLE buku_call_token RENAME COLUMN rasio_fee_mc TO fee_sol_per_10k;
DELETE FROM buku_call_token;
