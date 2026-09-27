-- USEPAID / X MONEY (28 Sep 2026, boss: "kalau x money bagaimana"). Meta "fee token dikirim ke akun X tokoh lewat X Money"
-- (PAID, p(doom)→Yudkowsky, CALI→Maye Musk). Halaman publik usepaid.app/explore memuat token + handle penerima + MC + fee terkirim.
-- Modul src2/belajar/usepaidPantau.ts. HANYA CREATE.
CREATE TABLE IF NOT EXISTS usepaid_token (
  mint TEXT PRIMARY KEY,
  venue TEXT,                         -- pump (Solana) | pons (Robinhood)
  ticker TEXT,
  handle TEXT,                        -- penerima fee, huruf kecil tanpa @
  nama TEXT,
  pertama_terlihat INTEGER NOT NULL,  -- ms
  umur_saat_terlihat_mnt REAL,        -- umur token menurut UsePaid saat pertama kita lihat
  mc_pertama REAL,
  mc_terakhir REAL,
  mc_puncak REAL,                     -- MC tertinggi yang KITA lihat di halaman (bukan ATH on-chain)
  sent_terakhir REAL,                 -- USD fee yang sudah terkirim ke penerima
  diperbarui INTEGER,
  kartu_pada INTEGER                  -- ms kartu momentum terkirim (sekali per token)
);
CREATE INDEX IF NOT EXISTS idx_usepaid_handle ON usepaid_token (handle);
CREATE INDEX IF NOT EXISTS idx_usepaid_terlihat ON usepaid_token (pertama_terlihat);
