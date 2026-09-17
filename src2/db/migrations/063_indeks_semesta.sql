-- INDEKS EKSPRESI untuk jalur Semesta 30 (17 Sep 2026) — lanjutan pelajaran migrasi 048
-- ("lookup lower(...) tanpa indeks memblokir event loop bot").
--
-- PERINGATAN PENULIS MIGRASI: runSqlScript() memecah berkas pada ";" di akhir baris, lalu mem-prepare tiap
-- potongan. Potongan yang isinya HANYA komentar membuat better-sqlite3 melempar "The supplied SQL string
-- contains no statements" dan BOT GAGAL START (terjadi 17 Sep 2026 pukul 14.28 WIB gara-gara berkas ini).
-- Karena itu TIDAK BOLEH ada tanda ";" di akhir baris komentar. Pakai koma atau titik.
--
-- Ukuran pada DB produksi sebelum migrasi ini, satu tick semesta30 (528 kandidat) memakan 5.400 ms event loop:
--   1. kumpulkanMentah 3.348 ms. Join `wallet_emas` ↔ `wb_tape`/`rh_tape` memakai lower(wallet) di KEDUA sisi,
--      jadi tidak ada indeks yang bisa dipakai dan seluruh tape dipindai tiap tick.
--   2. faktaToken 1.802 ms untuk 391 token. `tokens WHERE chain = ? AND lower(address) = ?` memindai seluruh
--      tabel tokens SEKALI PER TOKEN (pola yang sama dipakai kapitulasi.ts, metaTema.ts, thesisKol.ts —
--      mereka ikut untung dari indeks ini).
--   3. copycat. `tokens WHERE lower(symbol) = ?` memindai seluruh tabel per simbol.
-- Indeks ekspresi di bawah membuat ketiganya jalur seek TANPA mengubah satu baris kode pemanggil.
CREATE INDEX IF NOT EXISTS idx_tokens_chain_lower_address ON tokens(chain, lower(address));
CREATE INDEX IF NOT EXISTS idx_tokens_lower_symbol ON tokens(lower(symbol), mcap_usd);
CREATE INDEX IF NOT EXISTS idx_wb_tape_chain_lower_wallet ON wb_tape(chain, lower(wallet), ts_ms);
CREATE INDEX IF NOT EXISTS idx_rh_tape_lower_wallet ON rh_tape(lower(wallet), ts_ms);
CREATE INDEX IF NOT EXISTS idx_dex_trending_chain_lower_ca ON dex_trending(chain, lower(ca), ts);
