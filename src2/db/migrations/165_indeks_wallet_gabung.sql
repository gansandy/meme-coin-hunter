-- 3 Okt 2026 (boss: "kol ini sama aja fungsinya dengan wallet ... kalau wallet bagus dia beli di mana"): halaman Wallet gabungan
-- (src2/belajar/walletBagus.ts, GET /api/v2/wallet/gabung) mencari "beli terakhir" PER WALLET di fomo_wallet_tx dan dompet_beli_alpha.
-- Kedua tabel hanya punya indeks per token (fomo_wallet_tx) atau per waktu / PK chain+ca+wallet (dompet_beli_alpha), jadi kueri
-- "chain = ? AND wallet = ? ORDER BY ts DESC" memindai seluruh tabel untuk tiap wallet (±400 wallet per muat = event loop tersendat,
-- lihat memori indeks-lower-event-loop). Dengan indeks di bawah, kueri itu menjadi SEARCH (dicek EXPLAIN QUERY PLAN di DB lokal).
-- HANYA CREATE INDEX IF NOT EXISTS (tanpa DROP, tanpa ubah data).
-- CATATAN DEPLOY (direktur): fomo_wallet_tx besar dan tidak pernah dipangkas, CREATE INDEX saat bot start bisa menahan event loop
-- server 1 core beberapa detik. Wajib pra-uji ujimig.cjs di server (memori migrasi-pra-uji), deploy saat live 0, satu restart gabungan.
CREATE INDEX IF NOT EXISTS idx_fwt_chain_wallet_ts ON fomo_wallet_tx(chain, wallet, ts DESC);
CREATE INDEX IF NOT EXISTS idx_dba_chain_wallet_ts ON dompet_beli_alpha(chain, wallet, ts DESC);
