-- SHADOW LEDGER SELURUH KANDIDAT OBSERVASI + METADATA PEMBEKUAN ATURAN (18 Sep 2026).
--
-- Perintah Astra (`astra/jawaban/20260917-pdf-fidelity-profit.md` §3 "Shadow observasi" & §"Eksperimen
-- berikutnya", `astra/jawaban/STATUS-20260918.md`):
--   "catat SEMUA kandidat observasi yang memenuhi definisi beku ke shadow ledger terpisah. Itu mengukur biaya
--    diam. Shadow bukan bukti fill: missing quote/depth/route → return tak terukur, bukan transaksi gratis.
--    Tetapkan entry reference, latency, ukuran, exit/horizon, fee dan aturan no-fill SEBELUM outcome.
--    Jangan menghapus token mati atau missing. Kartu yang dikirim hanyalah SUBSET ledger."
--
-- Karena itu tabel ini:
--   • diisi oleh SW / absorpsi(AB) / MP / TS untuk setiap kandidat yang memenuhi definisi beku — TERMASUK yang
--     tidak pernah menjadi kartu (`kartu_dikirim = 0`) dan yang ditolak di gerbang pemicu (`status`) —
--   • menyimpan referensi entry, latensi, ukuran hipotetis, exit/horizon, fee dan aturan no-fill SEBELUM hasil —
--   • memisahkan `fill` / `no_fill` / `unpriced` — tanpa quote, hasilnya TIDAK PERNAH dihitung sebagai return —
--   • memakai `maturity` (pending/selesai/tak_terukur) supaya jendela yang belum lengkap tidak dibaca sebagai
--     negatif (censoring), dan MAE/MFE hanya DIAGNOSTIK, bukan return yang bisa direalisasikan —
--   • TIDAK PERNAH menghapus baris: token mati / data hilang tetap tinggal sebagai bukti kehilangan.
-- Rekening shadow TIDAK mengambil modal rekening live/paper mana pun.
CREATE TABLE IF NOT EXISTS observasi_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kunci TEXT NOT NULL UNIQUE,           -- varian|chain|ca|ember → satu baris per kandidat per ember dedup
  pada INTEGER NOT NULL,                -- ms, saat KEPUTUSAN dinilai (bukan saat hasil diketahui)
  varian TEXT NOT NULL,                 -- SW | AB | MP | TS
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  token_id INTEGER,
  symbol TEXT,
  versi_aturan TEXT NOT NULL,           -- aturan_versi.versi yang berlaku saat keputusan
  -- ── status & kelengkapan fitur ──
  status TEXT NOT NULL,                 -- lulus | observasi | ditolak
  missing_required TEXT NOT NULL DEFAULT '[]',  -- JSON: syarat WAJIB yang UNKNOWN (bukan nol)
  hilang TEXT NOT NULL DEFAULT '[]',    -- JSON: harga | ca | tape | depth — kehilangan data mentah
  alasan TEXT,
  observed_score REAL,                  -- skor dari fitur yang DIKETAHUI saja
  observed_max REAL,                    -- maksimum yang bisa dicapai fitur yang diketahui
  coverage REAL,                        -- 0–1 cakupan data (nominal/bin/tape); null = tidak terukur
  -- ── referensi entry (ditetapkan SEBELUM hasil) ──
  entry_harga REAL,                     -- harga acuan; null = unpriced
  entry_sumber TEXT,                    -- snapshot | quote | tape
  quote_pada INTEGER,                   -- quote_at: kapan harga acuan itu benar-benar diketahui
  pemicu_pada INTEGER,                  -- trigger_at
  alert_dilihat_pada INTEGER,           -- alert_seen_at (kapan SISTEM KITA membacanya)
  latensi_ms INTEGER,                   -- quote_at − trigger_at
  ukuran_usd REAL NOT NULL,             -- ukuran HIPOTETIS (shadow, tidak memakai modal rekening lain)
  -- ── exit & biaya BEKU ──
  exit_aturan TEXT NOT NULL,
  horizon_jam REAL NOT NULL,
  horizon_habis INTEGER NOT NULL,
  invalidasi_harga REAL,
  tp1_harga REAL,
  tp2_harga REAL,
  fee_pct REAL NOT NULL,                -- fee + slip (fraksi) per sisi
  fee_tetap REAL NOT NULL,              -- biaya tetap per tx (USD)
  no_fill_aturan TEXT NOT NULL,
  fill TEXT NOT NULL,                   -- fill | no_fill | unpriced
  no_fill_alasan TEXT,
  kartu_dikirim INTEGER NOT NULL DEFAULT 0,
  posisi_dibuka INTEGER NOT NULL DEFAULT 0,
  -- ── hasil pada horizon BEKU (diisi job pematangan, tidak pernah menimpa kolom keputusan) ──
  maturity TEXT NOT NULL DEFAULT 'pending',  -- pending | selesai | tak_terukur
  keluar_pada INTEGER,
  keluar_harga REAL,
  keluar_alasan TEXT,
  net_usd REAL,                         -- net SESUDAH fee/slip pada ukuran hipotetis
  net_pct REAL,
  mae_pct REAL,                         -- DIAGNOSTIK: excursion terburuk
  mfe_pct REAL,                         -- DIAGNOSTIK: excursion terbaik (bukan return yang bisa direalisasikan)
  n_bacaan INTEGER,
  dinilai_pada INTEGER,
  catatan TEXT
);
CREATE INDEX IF NOT EXISTS idx_obs_pada ON observasi_ledger(pada DESC);
CREATE INDEX IF NOT EXISTS idx_obs_matang ON observasi_ledger(maturity, horizon_habis);
CREATE INDEX IF NOT EXISTS idx_obs_varian ON observasi_ledger(varian, status, pada);
CREATE INDEX IF NOT EXISTS idx_obs_token ON observasi_ledger(chain, ca, pada);

-- METADATA PEMBEKUAN AMBANG (Astra §1: "ambang yang dikarang tidak otomatis post-hoc; menjadi post-hoc bila
-- dipilih setelah melihat outcome yang sama lalu hasil itu dianggap validasi. Simpan rationale, versi, waktu
-- pembekuan, universe, dan kasus desain yang sudah dilihat (termasuk ARGUS)").
-- Satu baris = satu versi ambang. Baris lama TIDAK PERNAH diubah; ambang berubah = versi baru = baris baru,
-- dan hasil lama tetap berlabel versi lamanya (jangan disambung sebagai satu eksperimen homogen).
CREATE TABLE IF NOT EXISTS aturan_versi (
  nama TEXT NOT NULL,                   -- SW_ENTRY | ABSORPSI | TS | KAWAL
  versi TEXT NOT NULL,
  dibekukan_pada INTEGER NOT NULL,      -- ms, saat ambang dibekukan (BUKAN saat baris ini ditulis)
  rationale TEXT NOT NULL,
  universe TEXT NOT NULL,               -- semesta tempat ambang ini berlaku
  kasus_desain_dilihat TEXT NOT NULL,   -- JSON: kasus yang SUDAH dilihat saat mengarang ambang (ARGUS/OPTIMUS/MUSEBOOK)
  nilai_json TEXT NOT NULL,             -- nilai ambang apa adanya
  hash TEXT NOT NULL,                   -- hash nilai: ambang berubah diam-diam akan terlihat
  dicatat_pada INTEGER NOT NULL,
  PRIMARY KEY (nama, versi)
);

-- TS: timestamp zona/support & bukti wallet as-of (Astra: "Support yang terlihat sesudah reversal tidak boleh
-- dipakai seolah tersedia sebelum reversal. Persist zone_created_at, confirmed_at, constituent timestamps,
-- trigger_at, alert_seen_at dan quote_at").
ALTER TABLE ts_watch ADD COLUMN zona_dibuat_pada INTEGER;
ALTER TABLE ts_watch ADD COLUMN zona_konfirmasi_pada INTEGER;
ALTER TABLE ts_watch ADD COLUMN zona_bukti_ts TEXT;
ALTER TABLE ts_watch ADD COLUMN pemicu_pada INTEGER;
ALTER TABLE ts_watch ADD COLUMN alert_dilihat_pada INTEGER;
ALTER TABLE ts_watch ADD COLUMN quote_pada INTEGER;

-- Bukti wallet AS-OF pada SETIAP kandidat TS, disimpan SEBELUM hasil diketahui (Astra STATUS §2).
ALTER TABLE ts_entry ADD COLUMN bukti_wallet_json TEXT;
ALTER TABLE ts_entry ADD COLUMN bukti_wallet_pada INTEGER;
CREATE TABLE IF NOT EXISTS ts_wallet_bukti (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,                -- ts KEPUTUSAN (as-of) — bukan waktu baris ini ditulis
  kandidat_id INTEGER NOT NULL,
  token_id INTEGER,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  reputasi REAL,                        -- rekam jejak historis; null = UNKNOWN
  dukungan_aktif REAL,                  -- dukungan posisi SAAT keputusan; null = UNKNOWN
  retensi TEXT NOT NULL,                -- bought | added | reduced | exited | unknown
  independen INTEGER NOT NULL DEFAULT 0,
  unknown INTEGER NOT NULL DEFAULT 0,
  sumber TEXT NOT NULL,
  todo TEXT,                            -- field yang BELUM ada di kualitasWalletToken (jangan dikarang)
  versi_aturan TEXT NOT NULL,
  UNIQUE (kandidat_id, pada)
);
CREATE INDEX IF NOT EXISTS idx_tswb_kandidat ON ts_wallet_bukti(kandidat_id, pada);
