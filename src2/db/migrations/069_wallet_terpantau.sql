-- WALLET TERPANTAU DI TAPE RH_SWAP (17 Sep 2026, perintah direktur, pelengkap KAWANAN7).
--
-- Kenapa: riset KE menemukan 6 dari 8 handle Elit Global NOL baris di semua sumber yang ada (copyfomo, tape,
-- sumber_china) — cakupannya memang hilang, bukan mereka tidak berdagang. `rh_swap` merekam SELURUH swap chain
-- Robinhood, jadi alamat EVM handle di `fomo_wallet` bisa dicocokkan langsung di tape itu.
--
-- CATATAN PENTING: alamat Fomo adalah dompet KONTRAK per pengguna. Yang dicocokkan adalah alamat kontrak itu
-- sebagai PEMILIK EKONOMI — bukan pembayar gas, bukan router. Kaki Transfer `wallet` maupun `pengirim`
-- (topics[2] = router/pemanggil) sama-sama diperiksa, dan sumber kecocokan disimpan supaya bisa diaudit.
--
-- Ini PENGAMATAN + kartu. Lengan uji KAWANAN7 yang sudah dibekukan TIDAK berubah karenanya.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): jangan pernah menaruh ";" di akhir baris komentar, dan jangan
-- menutup berkas ini dengan blok komentar.
CREATE TABLE IF NOT EXISTS wallet_terpantau_trade (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  handle TEXT NOT NULL,
  wallet TEXT NOT NULL,            -- alamat (dompet kontrak Fomo) yang cocok
  cocok TEXT NOT NULL,             -- 'wallet' (kaki Transfer) | 'pengirim' (topics[2])
  chain TEXT NOT NULL DEFAULT 'robinhood',
  token TEXT NOT NULL,
  arah INTEGER,                    -- 1 = beli, 0 = jual
  usd REAL,                        -- NULL bila quote bukan stabil (hitung offline, jangan ditebak)
  blok INTEGER,
  tx TEXT NOT NULL,
  pada INTEGER NOT NULL,           -- waktu blok
  diterima INTEGER,                -- waktu baris diterima bot
  umur_menit REAL,                 -- umur token saat trade (NULL = tidak diketahui/tersensor)
  pembeli8 INTEGER,                -- pembeli unik token ini dalam 8 menit terakhir saat dicatat
  UNIQUE(tx, wallet, token, arah)
);
CREATE INDEX IF NOT EXISTS idx_wtt_handle_pada ON wallet_terpantau_trade(handle, pada);
CREATE INDEX IF NOT EXISTS idx_wtt_token_pada ON wallet_terpantau_trade(token, pada);
CREATE INDEX IF NOT EXISTS idx_wtt_pada ON wallet_terpantau_trade(pada)
