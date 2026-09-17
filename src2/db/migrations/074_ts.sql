-- VARIAN TS (TESIS -> SUPPORT -> ABSORPSI), 17 Sep 2026 -- pra-registrasi docs/riset/RANCANGAN-TS.md.
--
-- Alur pemilik: "dapatkan narasi dan conviction terhadap proyek; jika proyek bagus, tunggu harga jatuh ke
-- support untuk diambil." Bentuk yang diminta Astra (usulan pdf-fidelity-profit sec 4 + jawaban 2230 sec 1/3):
--
--   THESIS_WATCH -> SUPPORT_WATCH -> ABSORPTION_CANDIDATE -> BASE_DIP_ENTRY atau RECLAIM_ENTRY
--     -> ABSORPTION / REACCUMULATION / EXPANSION / DISTRIBUTION -> STRUCTURAL_EXIT
--   UNKNOWN_DATA bisa muncul di tiap tahap dan TIDAK PERNAH boleh dibaca sebagai ABSORPTION.
--
-- Empat tabel:
--   ts_kandidat  satu baris per token = keadaan mesin sekarang (penyebut lengkap, termasuk yang gagal)
--   ts_watch     APPEND-ONLY versi rencana (zona, invalidasi, horizon, ukuran) -- disimpan SEBELUM entry
--   ts_transisi  APPEND-ONLY tiap perpindahan state: waktu keputusan, input saat itu, alasan, sumber, versi
--   ts_entry     satu baris per (kandidat, LENGAN) -- lengan A/B/C/U/TS0 dievaluasi TERPISAH
--   ts_episode   label diagnostik runner (>=2x dalam 6 jam), satu episode per token per 6 jam
--
-- DUA JAM YANG TIDAK BOLEH DICAMPUR (Astra sec 3): `pada`/`ts` = clock sumber (blok/tape) dan `diterima` =
-- saat SISTEM KITA menerima baris itu. Replay ketersediaan nyata memakai `diterima`, bukan clock blok.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Potongan
-- yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan pernah
-- menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

CREATE TABLE IF NOT EXISTS ts_kandidat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,              -- ms, kandidat masuk mesin (THESIS_WATCH)
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  token_id INTEGER,
  symbol TEXT,
  tesis_status TEXT NOT NULL,         -- ada | unknown -- lengan tesis-UNKNOWN DIPISAH, tidak dicampur
  tesis_id INTEGER,                   -- tesis_ledger.id (NULL bila tesis_status = unknown)
  jenis TEXT,
  kepercayaan TEXT,
  n_sumber INTEGER,
  bukti_publikasi INTEGER,            -- ms bukti terbit menurut sumbernya
  bukti_diterima INTEGER,             -- ms baris tesis masuk DB kita (received_at)
  keputusan_pada INTEGER NOT NULL,    -- ms tick yang memutuskan
  umur_jam REAL,
  liq_usd REAL,
  harga_awal REAL,                    -- harga saat masuk mesin = harga masuk lengan pembanding TS0
  mcap_awal REAL,
  horizon_jam REAL NOT NULL,
  horizon_habis INTEGER NOT NULL,
  versi_aturan TEXT NOT NULL,
  state TEXT NOT NULL,                -- THESIS_WATCH | SUPPORT_WATCH | ABSORPTION_CANDIDATE | ENTRY |
                                      -- ABSORPTION | REACCUMULATION | EXPANSION | DISTRIBUTION |
                                      -- STRUCTURAL_EXIT | UNKNOWN_DATA | BATAL | TAK_TERSENTUH
  alasan TEXT,
  state_pada INTEGER NOT NULL,
  watch_id INTEGER,                   -- ts_watch.id rencana yang BERLAKU
  sentuh_pada INTEGER,
  arus_catatan TEXT,
  arus_cakupan TEXT,                  -- ledger gap/coverage saat keputusan terakhir
  kartu INTEGER NOT NULL DEFAULT 0,
  UNIQUE (chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_ts_kandidat_state ON ts_kandidat(state, state_pada DESC);
CREATE INDEX IF NOT EXISTS idx_ts_kandidat_pada ON ts_kandidat(pada DESC);
CREATE INDEX IF NOT EXISTS idx_ts_kandidat_tesis ON ts_kandidat(tesis_status, state, pada DESC);

CREATE TABLE IF NOT EXISTS ts_watch (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,
  kandidat_id INTEGER NOT NULL,
  tesis_id INTEGER,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  token_id INTEGER,
  symbol TEXT,
  state TEXT NOT NULL,
  harga_saat REAL,
  liq_usd REAL,                       -- kedalaman PROXY (TVL), bukan executable depth -- dilabeli di kartu
  zona_lo REAL,
  zona_hi REAL,
  zona_tengah REAL,
  zona_skor REAL,
  zona_komponen TEXT,                 -- JSON komponen penyusun
  zona_keluarga TEXT,                 -- JSON keluarga bukti INDEPENDEN (dua turunan harga yang sama = satu)
  zona_bukti TEXT,                    -- JSON catatan bukti
  zona_uji INTEGER,                   -- jumlah uji zona yang SELESAI sebelum keputusan
  zona_respons_pct REAL,              -- median pantulan saat diuji
  zona_vol_usd REAL,                  -- volume/transaksi di zona bila terukur
  zona2_lo REAL,                      -- zona BERIKUTNYA di bawahnya (pemilik minta dua zona)
  zona2_hi REAL,
  n_zona_terdeteksi INTEGER,
  struktur TEXT,
  invalidasi_harga REAL,
  invalidasi_aturan TEXT NOT NULL,
  tp1_harga REAL,                     -- resistance/supply terdekat yang SUDAH ada sebelum entry
  tp2_harga REAL,                     -- prior high
  horizon_jam REAL NOT NULL,
  horizon_habis INTEGER NOT NULL,
  ukuran_usd REAL NOT NULL,
  ukuran_kembar_usd REAL,
  versi_aturan TEXT NOT NULL,
  alasan TEXT
);
CREATE INDEX IF NOT EXISTS idx_ts_watch_kandidat ON ts_watch(kandidat_id, pada DESC);
CREATE INDEX IF NOT EXISTS idx_ts_watch_pada ON ts_watch(pada DESC);

-- APPEND-ONLY. Satu baris per perpindahan state: apa yang KITA TAHU saat itu, dari sumber apa, aturan versi apa.
CREATE TABLE IF NOT EXISTS ts_transisi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,              -- waktu KEPUTUSAN kita
  kandidat_id INTEGER NOT NULL,
  dari TEXT,
  ke TEXT NOT NULL,
  alasan TEXT NOT NULL,
  input_json TEXT,                    -- input yang tersedia saat itu (harga, zona, bin, cakupan, tesis)
  sumber TEXT,                        -- rh_swap | arc_swap | wb_tape | snapshot | tesis_ledger | (gabungan)
  cakupan TEXT,                       -- ledger gap/coverage saat transisi
  versi_aturan TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ts_transisi_kandidat ON ts_transisi(kandidat_id, pada);
CREATE INDEX IF NOT EXISTS idx_ts_transisi_pada ON ts_transisi(pada DESC);

-- Satu baris per (kandidat, LENGAN). Lengan dibekukan sebelum data baru:
--   A    = support + tesis dasar (entry saat zona tersentuh + konfirmasi)
--   B    = BASE_DIP + flow (ABSORPTION_CANDIDATE + SELL_DECAY, entry pada quote BERIKUTNYA)
--   C    = RECLAIM + flow (tutup bin 15 mnt di atas atap zona + retest bertahan + buyUSD > median 8 bin)
--   U    = lengan tesis UNKNOWN (support yang sama, TANPA tesis) -- kontrol, TIDAK dicampur ke A/B/C
--   TS0  = tesis + entry SAAT DITEMUKAN (pembanding berpasangan, virtual)
CREATE TABLE IF NOT EXISTS ts_entry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kandidat_id INTEGER NOT NULL,
  lengan TEXT NOT NULL,               -- A | B | C | U | TS0
  virtual INTEGER NOT NULL DEFAULT 0, -- 1 = tidak membuka posisi paper (lengan pembanding)
  keputusan_pada INTEGER NOT NULL,    -- waktu keputusan kita
  diterima_pada INTEGER,              -- received_at bukti/bin yang memicu (bukan clock blok)
  sentuh_pada INTEGER,                -- clock sumber saat pemicu
  status TEXT NOT NULL,               -- masuk | no_fill | batal | keluar
  alasan TEXT,
  harga_acuan REAL,                   -- harga acuan keputusan (dasar label runner >=2x)
  masuk_pada INTEGER,
  masuk_harga REAL,
  pos_utama INTEGER,                  -- posisi paper $8 (kebijakan exit DASAR)
  pos_kembar INTEGER,                 -- posisi paper $38
  invalidasi_harga REAL,
  tp1_harga REAL,
  tp2_harga REAL,
  horizon_habis INTEGER,
  keluar_pada INTEGER,
  keluar_alasan TEXT,
  sell_decay TEXT,                    -- YA | TIDAK | UNKNOWN saat keputusan
  cakupan TEXT,
  versi_aturan TEXT NOT NULL,
  UNIQUE (kandidat_id, lengan)
);
CREATE INDEX IF NOT EXISTS idx_ts_entry_lengan ON ts_entry(lengan, status, keputusan_pada DESC);
CREATE INDEX IF NOT EXISTS idx_ts_entry_kandidat ON ts_entry(kandidat_id);

-- LABEL DIAGNOSTIK RUNNER (Astra sec 3): harga jual yang dapat diverifikasi mencapai >=2x harga acuan
-- keputusan dalam 6 jam. Satu episode per token per 6 jam. Jendela belum lengkap = pending (censored),
-- BUKAN negatif. Token mati / gagal keluar TIDAK dihapus. Label ini BUKAN profit terealisasi.
CREATE TABLE IF NOT EXISTS ts_episode (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  token_id INTEGER,
  ember INTEGER NOT NULL,             -- awal ember 6 jam UTC (satu episode per token per 6 jam)
  mulai INTEGER NOT NULL,
  harga_acuan REAL NOT NULL,
  kandidat_id INTEGER,
  lengan TEXT,                        -- lengan yang memberi sinyal sebelum crossing (NULL = tanpa sinyal)
  sinyal_pada INTEGER,
  label TEXT NOT NULL,                -- runner | bukan | pending
  puncak REAL,                        -- harga tertinggi terverifikasi dalam jendela
  crossing_pada INTEGER,              -- saat >=2x pertama kali tercapai
  lead_menit REAL,                    -- sinyal -> crossing (negatif = sinyal sesudah crossing)
  cakupan TEXT,
  dinilai_pada INTEGER,
  UNIQUE (chain, ca, ember)
);
CREATE INDEX IF NOT EXISTS idx_ts_episode_label ON ts_episode(label, mulai DESC);
CREATE INDEX IF NOT EXISTS idx_ts_episode_token ON ts_episode(chain, ca, ember)
