-- LEDGER TESIS (17 Sep 2026) — contoh pemilik: $MI di Arc. Kronologi publik: mage scan 16 Sep 10:15 di $408k;
-- alert copyfomo yeon__ beli 16 Sep 17:12 di $364k; tweet @socratesxbt 16 Sep 19:48 "sub 200k feels cheap";
-- lalu $2,18 jt (5,3×). Semua sebutan itu SUDAH masuk DB kita, tetapi tidak pernah dirangkai menjadi satu
-- CERITA bertimestamp, jadi tidak ada yang bisa diuji sesudahnya.
--
-- Usul partner Astra yang dipakai di sini: narasi = SHORTLIST + LEDGER TESIS BERTIMESTAMP, bukan grid varian baru.
-- Tiap baris = satu FOTO tesis pada satu saat: apa ceritanya, siapa yang menyebut, kapan, dengan mcap berapa.
-- Baris LAMA TIDAK PERNAH DIUBAH; bukti bertambah → baris BARU (riwayat), supaya "kapan kita sebenarnya tahu"
-- bisa dibaca ulang tanpa look-ahead.
--
-- INI BUKAN SKOR PROFIT. `kepercayaan` menilai MUTU BUKTI (berapa sumber independen, apakah kutipannya nyata),
-- bukan peluang naik. Uji tesis pemilik dijawab job label `label-tesis`: puncak 6/24/72 jam sejak baris tesis
-- PERTAMA per token, dikelompokkan per jenis narasi & kepercayaan, dibandingkan baseline token seumur yang
-- TIDAK punya tesis — dinilai setelah 7 hari (24 Sep 2026).
CREATE TABLE IF NOT EXISTS tesis_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,              -- ms, saat baris tesis dibuat (untuk backfill: saat bukti terakhir)
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,                   -- alamat token (huruf kecil untuk EVM, apa adanya untuk Solana)
  token_id INTEGER,                   -- id tabel tokens bila token sudah dikenal bot
  symbol TEXT,
  tesis TEXT NOT NULL,                -- ≤3 kalimat, HANYA dari bukti (model dilarang mengarang)
  jenis TEXT NOT NULL,                -- launchpad-backed | komunitas-internal | meta-tema | KOL-hype | tanpa-tesis
  n_sumber_independen INTEGER NOT NULL DEFAULT 0,  -- dua feed yang menyalin sumber yang sama dihitung SATU
  kepercayaan TEXT NOT NULL,          -- rendah | sedang | tinggi — MUTU BUKTI, bukan skor profit
  mcap_saat REAL,                     -- mcap USD pada saat baris ini dibuat (token_snapshots/tokens/Gecko)
  harga_saat REAL,                    -- harga USD pada saat itu (dasar rapor puncak 6/24/72 jam)
  bukti_json TEXT NOT NULL DEFAULT '[]', -- [{sumber, aktor, pada, kutipan(≤200), mcap, url}]
  n_bukti INTEGER NOT NULL DEFAULT 0, -- jumlah butir bukti mentah (sebelum dedup sumber independen)
  umur_jam REAL,                      -- umur token saat baris dibuat
  model TEXT,                         -- model NIM yang merangkum
  backfill INTEGER NOT NULL DEFAULT 0,-- 1 = baris hasil isi-mundur 48 jam, bukan pengamatan langsung
  kartu INTEGER NOT NULL DEFAULT 0,   -- 1 = kartu '📜 TESIS BARU' dikirim untuk baris ini
  -- kolom rapor, diisi job label-tesis (hanya untuk baris PERTAMA per token)
  puncak_6j REAL,
  puncak_24j REAL,
  puncak_72j REAL,
  dilabel_pada INTEGER
);
CREATE INDEX IF NOT EXISTS idx_tesis_pada ON tesis_ledger(pada DESC);
CREATE INDEX IF NOT EXISTS idx_tesis_token ON tesis_ledger(chain, ca, pada);
CREATE INDEX IF NOT EXISTS idx_tesis_label ON tesis_ledger(dilabel_pada, pada);
CREATE INDEX IF NOT EXISTS idx_tesis_jenis ON tesis_ledger(jenis, kepercayaan, pada);
