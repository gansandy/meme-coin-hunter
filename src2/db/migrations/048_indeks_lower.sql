-- 048 (10 Sep 2026 malam): indeks ekspresi untuk pencarian lower(...) di jalur panas runner-watch.
-- Sebab: konteksMasuk/walletKonfirmasi mencari `wallet_profil WHERE chain = ? AND lower(wallet) = ?` → PK (chain, wallet)
-- tidak terpakai → pindai 278 rb baris per wallet × ratusan wallet per token × 29 token/menit → tick runner-watch 5 menit,
-- event loop bot terblokir, dashboard tidak bisa dibuka. Indeks ekspresi membuat pencarian itu O(log n) tanpa mengubah kode.
CREATE INDEX IF NOT EXISTS idx_wp_chain_lower_wallet ON wallet_profil(chain, lower(wallet));
CREATE INDEX IF NOT EXISTS idx_wt_chain_lower_ca ON wallet_token(chain, lower(ca), masuk_ts);
CREATE INDEX IF NOT EXISTS idx_fwt_chain_lower_token ON fomo_wallet_tx(chain, lower(token_address), ts);
CREATE INDEX IF NOT EXISTS idx_rht_lower_token_ts ON rh_tape(lower(token), ts_ms);
CREATE INDEX IF NOT EXISTS idx_kol_alert_lower_ca ON kol_alert(lower(ca), pada);
