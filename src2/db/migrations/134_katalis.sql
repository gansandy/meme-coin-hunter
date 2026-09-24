-- DETEKTOR KATALIS (24 Sep 2026): PAPER — HANYA DATA/KARTU, TANPA posisi/eksekusi. Fakta 24 Sep: Elon menulis "K2 economy" +
-- satu post rocket, dalam ±30 menit lahir 16 token Solana bernama K2/Kardashev/CUMROCKET (hampir semua mati ~$3K, 2 pemenang
-- ATH ~45x). Katalis terlihat sebagai LEDAKAN token baru dengan simbol/nama sama, atau URL status X (x.com/.../status/<id>)
-- yang sama di kolom twitter/website. Lihat belajar/katalis.ts & alat/katalis.ts.
CREATE TABLE IF NOT EXISTS katalis_klaster (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kunci TEXT NOT NULL,                    -- sym:<SIMBOL> atau x:<handle>/<statusId>
  pertama_pada INTEGER NOT NULL,          -- ms, creation_timestamp token PERTAMA klaster (anchor jendela, stabil lintas tick)
  terdeteksi_pada INTEGER NOT NULL,       -- ms, tick PERTAMA klaster ini tercatat (>= minToken)
  diperbarui_pada INTEGER NOT NULL,       -- ms, tick TERAKHIR klaster ini diperbarui (n_token/pemimpin bisa berubah)
  n_token INTEGER NOT NULL,
  tokoh TEXT,                             -- handle di daftar TOKOH bila kunci x: dan cocok (mis. elonmusk)
  pemimpin_ca TEXT,                       -- token dengan volume/holder/laju terbaik (lihat belajar/katalis.ts pilihPemimpin)
  pemimpin_mc REAL,
  token_json TEXT NOT NULL,               -- JSON array token klaster (ca, symbol, mc, volume, holder, lahir, launchpad), urut lahir
  kartu_terkirim INTEGER NOT NULL DEFAULT 0, -- n_token SAAT kartu terakhir dikirim (0 = belum pernah); kirim ulang bila n_token naik >= 2
  riset_ditambah_pada INTEGER,            -- ms, sekali per klaster: pemimpin ditambahkan ke antrean riset Claude (guard + batas 3/jam global)
  hasil_json TEXT,                        -- diisi >= 6 jam sejak terdeteksi_pada: {pemenangCa, athX per ca, pemimpinMenang, labelPada}
  UNIQUE (kunci, pertama_pada)
);
CREATE INDEX IF NOT EXISTS idx_katalis_klaster_label ON katalis_klaster (terdeteksi_pada) WHERE hasil_json IS NULL;
CREATE INDEX IF NOT EXISTS idx_katalis_klaster_waktu ON katalis_klaster (terdeteksi_pada);

-- Cache token yang punya >=1 kunci katalis, dipakai lintas tick supaya klaster tidak hilang saat token keluar dari
-- top-100 rank GMGN sesaat. holder_awal/holder_terakhir + pertama_terlihat/dicek_pada → laju pertumbuhan holder/menit
-- (studi 24 Sep: pertumbuhan holder cepat di menit awal = sinyal pemenang asli terkuat, lebih andal dari ATH pool baru).
CREATE TABLE IF NOT EXISTS katalis_token (
  ca TEXT PRIMARY KEY,
  kunci TEXT NOT NULL,                    -- kunciKatalis(t) gabung koma, sekadar cache/debug (klaster dibentuk ulang dari simbol/twitter)
  simbol TEXT,
  lahir INTEGER,                          -- ms, creation_timestamp on-chain (dari GMGN)
  pertama_terlihat INTEGER NOT NULL,      -- ms, saat radar katalis pertama melihat token ini
  mc_saat_deteksi REAL,                   -- MC as-of pertama terlihat
  volume REAL,                            -- volume 1 j, diperbarui tiap tick token masih ada di rank
  holder_awal INTEGER,                    -- holder saat pertama terlihat
  holder_terakhir INTEGER,                -- holder saat pengecekan terakhir (diperbarui tiap tick token masih di rank)
  dicek_pada INTEGER,                     -- ms, pengecekan terakhir (holder/volume)
  twitter TEXT,                           -- twitter_username ATAU website — mana pun yang memuat URL status X (untuk cache lintas tick)
  launchpad TEXT,
  creator TEXT,
  klaster_id INTEGER REFERENCES katalis_klaster(id)
);
CREATE INDEX IF NOT EXISTS idx_katalis_token_lahir ON katalis_token (lahir);
CREATE INDEX IF NOT EXISTS idx_katalis_token_klaster ON katalis_token (klaster_id);
