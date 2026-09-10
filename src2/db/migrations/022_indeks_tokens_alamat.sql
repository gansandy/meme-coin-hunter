-- 10 Sep 2026: indeks ekspresi untuk pencarian token per alamat.
-- Sembilan tempat di src2/ memakai bentuk
--   WHERE chain = ? AND lower(address) = lower(?)
-- UNIQUE(chain, address) tidak bisa dipakai karena kolomnya dibungkus lower(),
-- jadi SQLite memindai seluruh tabel (1,85 ms vs 0,02 ms pada ~98 rb token, +10 rb/hari).
-- SQLite mendukung indeks ekspresi; syaratnya ekspresi di query harus PERSIS
-- sama dengan di indeks — jadi tetap tulis lower(address), jangan LOWER() atau
-- lower(tokens.address). Semantik query tidak berubah.
CREATE INDEX IF NOT EXISTS idx_tokens_chain_lower_addr ON tokens(chain, lower(address));
