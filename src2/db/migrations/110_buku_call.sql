-- BUKU CALL PER CALLER (23 Sep 2026) -- "MODE HANYA DATA": pemilik menghentikan semua varian dagang; tujuan baru
-- adalah data "siapa call apa, profit berapa, per address/caller". Sumber mentah SUDAH ADA (dm_pantau, badi_pesan,
-- kol_alert) -- migrasi ini hanya menambah tabel PENGURAIAN & PENILAIAN, tidak mengubah sumber mentah.
--
-- buku_call: satu baris per (sumber, msg_id, ca) -- satu pesan bisa menyebut >1 CA, tiap CA dapat barisnya sendiri.
-- caller sudah dinormalisasi (huruf kecil, tanpa @) supaya "Solo666" dan "@solo666" adalah entitas yang sama.
-- pertama_di_chat / pertama_global dihitung SAAT INSERT (lihat src2/belajar/bukuCall.ts) -- bukan dihitung ulang
-- belakangan, supaya "siapa duluan" tidak berubah kalau baris lama diproses ulang (idempoten lewat UNIQUE).
CREATE TABLE IF NOT EXISTS buku_call (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sumber TEXT NOT NULL,             -- nama chat dm_pantau ("fomoleaderboardfeed", "ggxyztrading", ...), "copyfomo" (dari kol_alert), atau "memebadi"
  chat_id TEXT,
  msg_id INTEGER,
  pengirim_mentah TEXT,             -- dari/pengirim asli sebelum normalisasi (audit)
  caller TEXT NOT NULL,             -- identitas caller dinormalisasi (huruf kecil, tanpa @)
  jenis_caller TEXT NOT NULL,       -- manusia | kol_teks | bot
  aksi TEXT NOT NULL,               -- call | buy | sell | thesis | check | kartu_bot
  chain TEXT,
  ca TEXT NOT NULL,                 -- kunciCa (EVM huruf kecil, Solana peka huruf)
  pada INTEGER NOT NULL,
  mc_teks REAL,
  mc_jenis TEXT,                    -- mcap | fdv
  pertama_di_chat INTEGER NOT NULL DEFAULT 0,
  pertama_global INTEGER NOT NULL DEFAULT 0,
  label_risiko TEXT,                -- kartu ggxyz: teks sesudah "Risk:" dinormalisasi
  teks TEXT,
  UNIQUE(sumber, msg_id, ca)
);
CREATE INDEX IF NOT EXISTS idx_buku_call_caller ON buku_call(caller, pada DESC);
CREATE INDEX IF NOT EXISTS idx_buku_call_ca ON buku_call(ca, pada);
CREATE INDEX IF NOT EXISTS idx_buku_call_pada ON buku_call(pada DESC);
CREATE INDEX IF NOT EXISTS idx_buku_call_sumber ON buku_call(sumber, pada DESC);

-- Penilaian hasil per call (job terpisah, dievaluasi 24j & diperbarui 72j sesudah call).
CREATE TABLE IF NOT EXISTS buku_call_hasil (
  call_id INTEGER PRIMARY KEY REFERENCES buku_call(id),
  dinilai_pada INTEGER NOT NULL,
  harga_call REAL,
  harga_masuk_pengikut REAL,        -- harga pada call + 2 menit -- realistis untuk PENGIKUT call ini, bukan caller-nya sendiri
  puncak_1j REAL,                   -- kelipatan terhadap harga_call
  puncak_6j REAL,
  puncak_24j REAL,
  puncak_72j REAL,
  dasar_sebelum_puncak_24j REAL,    -- kelipatan (turun) terendah sebelum puncak_24j tercapai
  kelipatan_pengikut_24j REAL,      -- puncak_24j (harga) / harga_masuk_pengikut
  ret_1j REAL,
  ret_6j REAL,
  ret_24j REAL,
  sentuh_2x_24j INTEGER,            -- 0/1
  sentuh_min50_dulu INTEGER,        -- 0/1/NULL (NULL = ambigu: 2x & -50% di lilin yang sama)
  cakupan TEXT NOT NULL,            -- lengkap | parsial | tanpa_data
  sumber_harga TEXT,
  versi INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_buku_call_hasil_dinilai ON buku_call_hasil(dinilai_pada);
