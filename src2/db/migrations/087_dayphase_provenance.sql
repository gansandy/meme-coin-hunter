-- PROVENANCE BUKTI & DAY PHASE (18 Sep 2026) — balasan lanjutan Astra `astra/jawaban/STATUS-20260918.md`.
--
-- Tiga perintah yang dijawab migrasi ini:
--   1. "Timestamp bukti TS: tambahkan recorded_at (waktu penulisan NYATA), event_at, source_available_at dan
--       reconstruction flag. isiTimestampZona memakai COALESCE(quotePada, w.pada): jika quote tidak ditemukan,
--       jangan mengganti waktu keputusan menjadi waktu quote terverifikasi; biarkan quote_at null dengan alasan."
--   2. "Pisahkan nTutupVerifikasi dari nTutupPerkiraan sebelum WP/WR dipakai memilih wallet/entry."
--   3. "Holder: perlukan endpoint historis 72 jam DAN endpoint kini, provenance sumber, fetched_at/source_as_of,
--       serta kesehatan feed sepanjang periode. Nilai sama berulang belum membuktikan feed beku maupun sehat."
--
-- Tidak satu pun kolom di bawah ini boleh mengubah apa yang dianggap DIKETAHUI saat keputusan: semuanya
-- menambah label provenance pada baris yang sudah ada, atau menyimpan observasi baru pada tabel sendiri.

-- ── 1. Provenance bukti wallet TS ────────────────────────────────────────────────────────────────────────
-- `pada` yang sudah ada TETAP berarti "ts KEPUTUSAN (as-of)". Yang baru memisahkan tiga waktu yang selama ini
-- tertimpa menjadi satu: kapan barisnya benar-benar ditulis, kapan peristiwanya terjadi, dan kapan sumbernya
-- paling awal bisa dibaca sistem kita.
ALTER TABLE ts_wallet_bukti ADD COLUMN recorded_at INTEGER;       -- waktu tulis NYATA (Date.now() saat INSERT)
ALTER TABLE ts_wallet_bukti ADD COLUMN event_at INTEGER;          -- waktu peristiwa yang dirujuk bukti (as-of)
ALTER TABLE ts_wallet_bukti ADD COLUMN source_available_at INTEGER; -- paling awal sumbernya terbaca sistem kita
-- 1 = baris ini REKONSTRUKSI as-of (job susulan), BUKAN bukti bahwa datanya tersedia sebelum keputusan.
ALTER TABLE ts_wallet_bukti ADD COLUMN reconstruction INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_tswb_rekon ON ts_wallet_bukti(reconstruction, recorded_at);

-- Quote yang TIDAK ditemukan tidak boleh diam-diam menjadi waktu keputusan (itu mengaku punya quote padahal
-- tidak). `quote_pada` dibiarkan NULL dan alasannya ditulis di sini.
ALTER TABLE ts_watch ADD COLUMN quote_alasan TEXT;
ALTER TABLE ts_watch ADD COLUMN zona_recorded_at INTEGER;

-- ── 2. Verified vs estimated close pada papan wallet ─────────────────────────────────────────────────────
-- `n_trade_tutup` lama TIDAK diubah artinya (total), tetapi ambang pemilihan wallet/entry sekarang memakai
-- `n_tutup_verifikasi` saja: posisi yang benar-benar RATA dengan unit terbukti pada timestamp relevan.
-- qty NULL (tape tanpa jumlah token) tetap unknown/estimated dan TIDAK PERNAH menambah kolom verifikasi.
ALTER TABLE wallet_profit ADD COLUMN n_tutup_verifikasi INTEGER NOT NULL DEFAULT 0;
ALTER TABLE wallet_profit ADD COLUMN n_tutup_perkiraan INTEGER NOT NULL DEFAULT 0;
-- biaya posisi terbuka yang TIDAK terukur (mode perkiraan) = NULL, bukan 0.
ALTER TABLE wallet_profit ADD COLUMN biaya_terbuka REAL;

-- ── 3. Observasi holder dengan provenance (Day Phase) ────────────────────────────────────────────────────
-- Satu baris = SATU pembacaan endpoint, bukan "keadaan holder". Perbandingan 72 jam menuntut DUA baris valid
-- dengan `source_as_of` yang BERBEDA; dua baris dengan source_as_of sama hanya SATU observasi.
CREATE TABLE IF NOT EXISTS holder_observasi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  token_id INTEGER,
  titik TEXT NOT NULL,              -- 'kini' | 'histori72j'
  n_holder INTEGER,                 -- NULL = endpoint tidak memberi jumlah holder (JANGAN diganti jumlah buyer)
  metode TEXT NOT NULL,             -- metode hitung; harus SAMA antar dua titik agar boleh dibandingkan
  sumber TEXT NOT NULL,             -- gmgn | bitquery | rpc | …
  fetched_at INTEGER NOT NULL,      -- kapan KITA mengambilnya
  source_as_of INTEGER,             -- kapan SUMBER menyatakan datanya berlaku; NULL = sumber tidak menyatakan
  feed_sehat INTEGER NOT NULL DEFAULT 0,   -- 1 = umpan terbukti hidup sepanjang periode (bukan "nilai sama")
  supply_total REAL,                -- perubahan supply/rebase/migrasi harus terlihat, bukan tersembunyi
  catatan TEXT,
  UNIQUE (chain, ca, titik, fetched_at)
);
CREATE INDEX IF NOT EXISTS idx_holderobs_token ON holder_observasi(chain, ca, fetched_at DESC);

-- Kandidat Day Phase: discovery + coverage audit PROSPEKTIF saja (PY-DAYPHASE-1). Tidak ada entry, tidak ada
-- kas, tidak ada kartu. Kandidat DITOLAK maupun DITERIMA sama-sama disimpan dan sama-sama diikuti pada cadence
-- & horizon yang sama; `maturity` dihitung 7 hari sejak FILL masing-masing, bukan deadline kalender.
CREATE TABLE IF NOT EXISTS dayphase_kandidat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada INTEGER NOT NULL,            -- ts KEPUTUSAN (hanya data ≤ ts ini yang boleh ikut menentukan status)
  recorded_at INTEGER NOT NULL,     -- waktu tulis NYATA
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  token_id INTEGER,
  symbol TEXT,
  versi_aturan TEXT NOT NULL,
  -- screened | eligible | ditolak | missing | pending  (semua disimpan; missing BUKAN kalah, BUKAN return nol)
  status TEXT NOT NULL,
  alasan TEXT,
  missing_required TEXT NOT NULL DEFAULT '[]',
  -- observed_peak AS-OF (bukan "ATH"): puncak yang DIKETAHUI pada ts keputusan dari riwayat yang kita punya.
  observed_peak REAL,
  observed_peak_pada INTEGER,
  ath_terpotong INTEGER NOT NULL DEFAULT 0,   -- 1 = riwayat tidak mencakup peluncuran/puncak → observasi saja
  dip_pct REAL,
  -- sideways: 72 j bar 1 j TERTUTUP UTC
  sideways_range REAL,              -- (H/L − 1) pada 72 bar tertutup
  sideways_coverage REAL,           -- fraksi bar yang ada (≥ 0,90 disyaratkan)
  sideways_gap_maks_jam REAL,       -- gap terpanjang (> 2 j → tidak memenuhi)
  recent_min REAL, prior_min REAL,
  -- kapitalisasi: FDV dan mcap DINYATAKAN terpisah, tidak pernah dipertukarkan diam-diam
  fdv_usd REAL, mcap_usd REAL, dasar_kapitalisasi TEXT,
  likuiditas_usd REAL,
  -- narasi: butuh baris tesis_ledger; satu sebutan = atensi/kovariat, BUKAN tesis
  tesis_id INTEGER, narasi_sebut INTEGER, narasi_status TEXT,
  -- holder: dua pembacaan endpoint valid
  holder_kini_id INTEGER, holder_histori_id INTEGER, holder_status TEXT,
  -- sampling prospektif deterministik (hash ID), dicatat SEJAK keputusan
  sampling_p REAL, sampling_diikuti INTEGER NOT NULL DEFAULT 1,
  -- outcome TERPISAH dari eligibility; diisi job pematangan, tidak pernah menimpa kolom keputusan
  fill TEXT, fill_pada INTEGER, fill_harga REAL,
  maturity TEXT NOT NULL DEFAULT 'pending',   -- pending | mature | missing | unresolved
  matang_pada INTEGER, keluar_harga REAL, keluar_alasan TEXT, net_pct REAL,
  dinilai_pada INTEGER,
  UNIQUE (chain, ca, pada)
);
CREATE INDEX IF NOT EXISTS idx_dpk_pada ON dayphase_kandidat(pada DESC);
CREATE INDEX IF NOT EXISTS idx_dpk_status ON dayphase_kandidat(status, maturity);

-- ── 4. Follow-up prospektif shadow ledger ────────────────────────────────────────────────────────────────
-- Astra 18 Sep: "Mulai follow-up prospektif kandidat DITOLAK dan DITERIMA pada cadence/horizon yang SAMA.
-- Jangan berhenti merekam setelah penolakan. Jika biaya terbatas, sampling deterministik berdasarkan hash ID
-- SEJAK KEPUTUSAN dan catat probabilitas sampling, bukan pemilihan setelah outcome."
-- Inilah penyebab survivorship retro bundle: kolektor berhenti memotret token yang sudah ditolak, sehingga
-- 1.686 dari 1.891 token 'ditolak karena bundle' tidak punya harga acuan sama sekali.
ALTER TABLE observasi_ledger ADD COLUMN sampling_p REAL;
ALTER TABLE observasi_ledger ADD COLUMN sampling_diikuti INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_obs_tindak_lanjut ON observasi_ledger(sampling_diikuti, maturity, horizon_habis)
;
