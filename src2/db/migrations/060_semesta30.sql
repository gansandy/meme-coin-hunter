-- SEMESTA 30 (17 Sep 2026) — kritik user (pemilik): "proyek bagus itu cuma ada beberapa, paling 30 sehari,
-- bukan beberapa ribu — semestamu ngawur."
--
-- Sampai sekarang semua varian memakai semesta LUAS (tiap alert KOL = kandidat, ribuan per hari). Tabel ini
-- menyimpan semesta SEMPIT: paling banyak `semesta30.maksToken` token per saat, yaitu token yang benar-benar
-- diperhatikan pasar menurut sumber yang sudah kita punya (trending DexScreener bersih, alert KOL banyak handle,
-- posting grup alpha, beli wallet kelas A/B / trader inti / wallet papan pemenang, meta tema, volume 1 jam).
--
-- Satu baris = satu EPISODE keanggotaan sebuah token: masuk_pada … keluar_pada (NULL = masih di dalam).
-- Token yang keluar lalu masuk lagi mendapat baris baru, supaya "berapa lama dia diperhatikan" bisa dihitung.
--
-- Kolom rapor (harga_masuk, puncak_6j, puncak_24j) diisi job label — inilah yang menjawab pertanyaan
-- "semesta ini ngawur atau tidak" dalam 3–5 hari: berapa persen anggotanya mencapai 1,5× / 2× / 3×
-- dibandingkan populasi alert KOL biasa.
CREATE TABLE IF NOT EXISTS semesta30 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,                  -- alamat token (huruf kecil untuk EVM, apa adanya untuk Solana)
  token_id INTEGER,                  -- id tabel tokens bila token sudah dikenal bot
  symbol TEXT,
  masuk_pada INTEGER NOT NULL,       -- ms, saat token pertama masuk semesta pada episode ini
  keluar_pada INTEGER,               -- ms, saat token tidak lagi masuk daftar (NULL = masih anggota)
  diperbarui_pada INTEGER NOT NULL,
  skor REAL NOT NULL DEFAULT 0,      -- skor atensi terakhir
  skor_maks REAL NOT NULL DEFAULT 0, -- skor tertinggi selama episode
  peringkat INTEGER,                 -- peringkat terakhir (1 = teratas)
  peringkat_terbaik INTEGER,
  n_sumber INTEGER NOT NULL DEFAULT 0, -- berapa sumber penemuan berbeda (trending/kol/alpha/wallet)
  lengkap INTEGER NOT NULL DEFAULT 0,  -- 1 = semua field saringan diketahui (syarat 10 besar)
  sumber TEXT,                       -- json rincian skor: [{nama, poin, detail}]
  mcap_usd REAL,
  liq_usd REAL,
  umur_jam REAL,
  harga_masuk REAL,                  -- harga saat masuk semesta (dasar rapor)
  puncak_6j REAL,                    -- kelipatan harga tertinggi 6 jam sesudah masuk
  puncak_24j REAL,                   -- kelipatan harga tertinggi 24 jam sesudah masuk
  dilabel_pada INTEGER               -- NULL = rapor belum selesai
);
CREATE INDEX IF NOT EXISTS idx_semesta30_masuk ON semesta30(masuk_pada);
CREATE INDEX IF NOT EXISTS idx_semesta30_buka ON semesta30(keluar_pada, chain, ca);
CREATE INDEX IF NOT EXISTS idx_semesta30_label ON semesta30(dilabel_pada, masuk_pada);
CREATE INDEX IF NOT EXISTS idx_semesta30_token ON semesta30(chain, ca, masuk_pada);
-- satu episode per (chain, token, waktu masuk) — tick yang diulang tidak menggandakan baris
CREATE UNIQUE INDEX IF NOT EXISTS uq_semesta30 ON semesta30(chain, ca, masuk_pada);
