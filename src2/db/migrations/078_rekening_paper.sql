-- REKENING PAPER $40 PER KEBIJAKAN (18 Sep 2026) — Astra P2 `astra/jawaban/20260917-2115-progres-profit.md`
-- §"Prioritas 2": "Rekening paper 40 per kebijakan yang benar-benar MEMBATASI kas dan posisi, dengan fill/no-fill,
-- fee, realized/unrealized, drawdown. Utamakan ini sebelum menambah varian supaya hasil punya arti bagi modal pemilik."
--
-- MASALAH YANG DIPERBAIKI: sampai 17 Sep tiap lengan membuka posisi paper dengan modal yang SELALU tersedia.
-- $7.614 modal virtual kumulatif tidak berarti butuh $7.614 (rekening $40 bisa berputar), tetapi juga tidak
-- membuktikan $40 cukup: tidak ada pembatas kas, tidak ada batas slot, dan posisi bersamaan tidak direkonsiliasi.
--
-- KUNCI KEBIJAKAN = varian + lengan + exit, mis. `KW:BUY:X1`, `TS:B:struktural`, `DL:E3`, `WP:ikut:X1`.
-- Tiap kebijakan adalah rekening TERPISAH $40 (cadangan biaya $2, TANPA top-up) — JANGAN DIJUMLAHKAN.
--
-- DUA CABANG disimpan berdampingan, masing-masing dengan kas, slot, ukuran dan jumlah entry SENDIRI:
--   pusat = posisi `unresolved` (gap data) tetap dipercaya sampai bukti keluar ada
--   stres = `unresolved` dianggap HILANG SAAT TERJADI, sehingga kas — dan karena itu ukuran serta jumlah entry
--           BERIKUTNYA — ikut mengecil. Bukan pengurangan di akhir (koreksi lib-portofolio 17 Sep).
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris. Potongan
-- yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL START. Jangan pernah
-- menaruh ";" di akhir baris komentar, dan jangan menutup berkas ini dengan blok komentar.

-- 1. Satu baris per (kebijakan, cabang). Ini SATU-SATUNYA sumber kebenaran saldo rekening paper.
CREATE TABLE IF NOT EXISTS rekening_paper (
  kebijakan TEXT NOT NULL,              -- 'KW:BUY:X1' | 'TS:B:struktural' | 'DL:E3' | 'WP:ikut:X1'
  cabang TEXT NOT NULL,                 -- 'pusat' | 'stres'
  varian TEXT NOT NULL,
  lengan TEXT,
  exit_kode TEXT,
  dibuat INTEGER NOT NULL,
  saldo_awal REAL NOT NULL,             -- $40
  cadangan REAL NOT NULL,               -- $2 cadangan biaya, TIDAK boleh dipakai beli
  kas REAL NOT NULL,                    -- kas bebas sekarang
  realized REAL NOT NULL DEFAULT 0,     -- jumlah (kredit jual - modal) posisi yang SUDAH tutup
  unrealized REAL NOT NULL DEFAULT 0,   -- nilai tanda posisi terbuka - modal yang masih tertanam
  fee_total REAL NOT NULL DEFAULT 0,    -- fee + biaya tetap + sewa, dihitung pada UKURAN REKENING
  ekuitas REAL NOT NULL,                -- kas + nilai tanda posisi terbuka
  ekuitas_puncak REAL NOT NULL,
  ekuitas_terendah REAL NOT NULL,
  mdd REAL NOT NULL DEFAULT 0,          -- drawdown terdalam dari KURVA EKUITAS (negatif)
  mdd_pct REAL NOT NULL DEFAULT 0,
  n_percobaan INTEGER NOT NULL DEFAULT 0,
  n_masuk INTEGER NOT NULL DEFAULT 0,
  n_tolak_modal INTEGER NOT NULL DEFAULT 0,   -- ditolak `modal_habis`
  n_tolak_slot INTEGER NOT NULL DEFAULT 0,    -- ditolak `slot_penuh`
  n_tolak_lain INTEGER NOT NULL DEFAULT 0,    -- rejected/expired/error/skipped/no_quote
  modal_dilewati REAL NOT NULL DEFAULT 0,     -- nominal $ yang TIDAK jadi ditempatkan karena kas kurang
  slot_terpakai INTEGER NOT NULL DEFAULT 0,
  maks_slot INTEGER NOT NULL,
  n_unresolved INTEGER NOT NULL DEFAULT 0,
  eksposur_unresolved REAL NOT NULL DEFAULT 0,
  diperbarui INTEGER NOT NULL,
  PRIMARY KEY (kebijakan, cabang)
);
CREATE INDEX IF NOT EXISTS idx_rekening_paper_varian ON rekening_paper(varian, cabang);

-- 2. APPEND-ONLY. Tiap kejadian kas: debit entry, kredit jual (termasuk TP parsial), fee, tolak, tutup, unresolved.
-- `kas_sesudah` membuat saldo bisa direkonstruksi ulang tanpa mempercayai kolom agregat di atas.
CREATE TABLE IF NOT EXISTS rekening_paper_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,
  kebijakan TEXT NOT NULL,
  cabang TEXT NOT NULL,
  jenis TEXT NOT NULL,                  -- debit | kredit | tutup | tolak | unresolved | mark
  percobaan_id INTEGER,
  pos_id INTEGER,
  usd REAL NOT NULL DEFAULT 0,          -- negatif = keluar dari kas, positif = masuk
  fee_usd REAL NOT NULL DEFAULT 0,
  kas_sesudah REAL NOT NULL,
  ekuitas REAL,
  slot INTEGER,
  catatan TEXT
);
CREATE INDEX IF NOT EXISTS idx_rp_ledger_kebijakan ON rekening_paper_ledger(kebijakan, cabang, pada);
CREATE INDEX IF NOT EXISTS idx_rp_ledger_pos ON rekening_paper_ledger(pos_id);

-- 3. LEDGER PERCOBAAN — satu baris per peluang x lengan x exit yang DIHARAPKAN (Astra §"Yang terlewat":
-- "Delapan peluang -> 15 posisi tidak membuktikan 0 no-fill. Buat ledger expected attempt per opportunity x arm
-- x exit, kemudian filled/rejected/expired/error/skipped").
--
-- DEDUP TOKEN-EPISODE (Astra §"Yang terlewat" + §2): `kawanan_peluang` 8.760 baris adalah evaluasi TICK BERULANG,
-- bukan 8.760 token. UNIQUE(kebijakan, token_episode_id) memaksa satu baris per token-episode per kebijakan;
-- evaluasi ulang tick berikutnya hanya menaikkan `n_ulang` dan memperbarui status. Multi-lengan pada token yang
-- sama memakai token_episode_id yang SAMA, jadi COUNT(DISTINCT token_episode_id) tidak pernah menggelembung.
CREATE TABLE IF NOT EXISTS peluang_percobaan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,                -- percobaan PERTAMA untuk episode ini
  terakhir_pada INTEGER NOT NULL,       -- evaluasi terakhir
  n_ulang INTEGER NOT NULL DEFAULT 0,   -- berapa tick mengevaluasi ulang episode yang sama
  kebijakan TEXT NOT NULL,
  varian TEXT NOT NULL,
  lengan TEXT,
  exit_kode TEXT,
  sumber TEXT NOT NULL,                 -- sumber sinyal (kunci `sinyal_eligible`)
  peluang_ref TEXT,                     -- 'kawanan_peluang:123' | 'dipliq_sinyal:7' | 'ts_entry:12'
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  symbol TEXT,
  token_episode_id TEXT NOT NULL,       -- chain:ca:ember6jam — unit token INDEPENDEN
  eligible INTEGER NOT NULL DEFAULT 1,  -- 0 = eksplorasi (sebelum eligible_from), TIDAK masuk evaluasi utama
  eligible_from INTEGER,
  aturan_usd REAL,                      -- ukuran menurut aturan lengan (beku), sebelum pembatas rekening
  -- cabang PUSAT
  status TEXT NOT NULL,                 -- filled|rejected|expired|error|skipped|modal_habis|slot_penuh|no_quote
  alasan TEXT,
  ukuran_usd REAL NOT NULL DEFAULT 0,   -- yang benar-benar dialokasikan rekening
  kas_sebelum REAL,
  slot_sebelum INTEGER,
  harga_masuk REAL,
  qty REAL NOT NULL DEFAULT 0,
  kredit REAL NOT NULL DEFAULT 0,
  fee REAL NOT NULL DEFAULT 0,
  net REAL,
  -- cabang STRES (keputusan kas SENDIRI: bisa ditolak di sini walau pusat mengisi)
  status_stres TEXT,
  alasan_stres TEXT,
  ukuran_stres REAL NOT NULL DEFAULT 0,
  kas_stres REAL,
  slot_stres INTEGER,
  harga_masuk_stres REAL,
  qty_stres REAL NOT NULL DEFAULT 0,
  kredit_stres REAL NOT NULL DEFAULT 0,
  fee_stres REAL NOT NULL DEFAULT 0,
  net_stres REAL,
  unresolved_stres INTEGER NOT NULL DEFAULT 0,
  -- eksekusi
  pos_id INTEGER,
  harga_quote REAL,
  quote_pada INTEGER,
  quote_umur_ms INTEGER,
  latensi_ms INTEGER,
  keluar_pada INTEGER,
  keluar_alasan TEXT,
  UNIQUE (kebijakan, token_episode_id)
);
CREATE INDEX IF NOT EXISTS idx_pp_kebijakan ON peluang_percobaan(kebijakan, pada);
CREATE INDEX IF NOT EXISTS idx_pp_status ON peluang_percobaan(status, pada);
CREATE INDEX IF NOT EXISTS idx_pp_pos ON peluang_percobaan(pos_id);
CREATE INDEX IF NOT EXISTS idx_pp_episode ON peluang_percobaan(token_episode_id);

-- 4. `eligible_from` PER SUMBER SINYAL (Astra §1 "Jam nol"): jam nol statistik adalah waktu sejak lookback fitur
-- TERPANJANG lengkap sesudah start/outage — BUKAN otomatis waktu proses start. Sinyal sebelum itu berlabel
-- `eksplorasi` dan tidak masuk evaluasi utama. "Jangan reset jam nol diam-diam setiap hasil tidak bagus":
-- `amati_sejak` hanya boleh maju lewat outage yang TERCATAT di `feed_outage`.
CREATE TABLE IF NOT EXISTS sinyal_eligible (
  sumber TEXT PRIMARY KEY,
  amati_sejak INTEGER NOT NULL,         -- start bot / akhir outage terakhir
  lookback_ms INTEGER NOT NULL,         -- lookback fitur TERPANJANG yang dipakai sumber ini
  eligible_from INTEGER NOT NULL,       -- amati_sejak + lookback_ms
  denyut INTEGER,                       -- heartbeat terakhir (deteksi outage)
  n_outage INTEGER NOT NULL DEFAULT 0,
  alasan TEXT,
  diperbarui INTEGER NOT NULL
);

-- 5. OUTAGE UMPAN — mulai/selesai/sumber. Dicatat, bukan disembunyikan; tiap outage MENUNDA eligible_from.
CREATE TABLE IF NOT EXISTS feed_outage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sumber TEXT NOT NULL,
  mulai INTEGER NOT NULL,
  selesai INTEGER,
  terdeteksi INTEGER NOT NULL,
  durasi_ms INTEGER,
  alasan TEXT,
  UNIQUE (sumber, mulai)
);
CREATE INDEX IF NOT EXISTS idx_feed_outage_sumber ON feed_outage(sumber, mulai DESC)
