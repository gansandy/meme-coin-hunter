-- LEDGER KEPUTUSAN MANUAL PEMILIK (18 Sep 2026, sesudah exit $ARGUS).
--
-- Permintaan Astra: proses MANUAL pemilik harus bisa dibandingkan dengan proses OTOMATIS bot pada dasar yang
-- sama — alasan masuk & keluar ditulis apa adanya, sumber sinyal disebut, dan ukuran yang TIDAK kita ketahui
-- ditandai UNKNOWN, bukan dikarang. Baris di sini BUKAN posisi paper dan BUKAN posisi live: ia adalah catatan
-- keputusan manusia, dipakai untuk menjawab pertanyaan aturan exit ("keluar di resistance vs menahan").
--
-- Aturan pengisian (dibekukan sebelum hasil diketahui):
--   1. `ukuran_usd` NULL + `ukuran_status='UNKNOWN'` bila pemilik tidak memberi ukuran/fill. PnL dolar TIDAK
--      pernah dihitung dari ukuran yang dikarang — hanya `hasil_pct` dari harga.
--   2. Harga yang tidak dilaporkan pemilik diberi `keluar_harga_status='perkiraan'` (mis. harga pool pada mcap
--      target) atau 'UNKNOWN'. Sumber angka selalu ditulis di `catatan`.
--   3. `puncak_pasca_masuk` = maksimum harga TERVERIFIKASI (pool utama) sesudah waktu masuk. Kolom ini yang
--      membuat klaim "target tercapai" bisa diuji, bukan diterima begitu saja.
--   4. Kolom pelacakan `harga_1j/6j/24j/72j` diisi job/cron SESUDAHNYA (scripts/lacak-pasca-exit.cjs) dan tidak
--      pernah menimpa kolom keputusan. Satu baris = satu kasus; satu kasus BUKAN kesimpulan.
CREATE TABLE IF NOT EXISTS keputusan_manual (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kunci TEXT NOT NULL UNIQUE,            -- symbol|chain|ca|masuk_utc → idempoten, satu keputusan satu baris
  dicatat_pada INTEGER NOT NULL,         -- ms, saat baris ditulis
  symbol TEXT,
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  pool TEXT,
  -- ── masuk ──
  masuk_pada INTEGER NOT NULL,           -- ms UTC
  masuk_wib TEXT NOT NULL,               -- teks WIB apa adanya (pembaca manusia)
  masuk_utc TEXT NOT NULL,
  masuk_harga REAL,
  masuk_mcap REAL,
  masuk_harga_status TEXT NOT NULL DEFAULT 'dilaporkan',  -- dilaporkan | perkiraan | UNKNOWN
  alasan_masuk TEXT NOT NULL,
  -- ── keluar ──
  keluar_pada INTEGER,                   -- ms UTC; NULL = masih hidup
  keluar_wib TEXT,
  keluar_utc TEXT,
  keluar_harga REAL,
  keluar_mcap REAL,
  keluar_harga_status TEXT,              -- dilaporkan | perkiraan | UNKNOWN
  alasan_keluar TEXT,
  -- ── ukuran & hasil ──
  ukuran_usd REAL,                       -- NULL bila tidak diketahui — JANGAN diisi tebakan
  ukuran_status TEXT NOT NULL DEFAULT 'UNKNOWN',
  hasil_pct REAL,                        -- (keluar − masuk) / masuk × 100, HANYA dari harga
  hasil_status TEXT,                     -- terverifikasi | perkiraan | UNKNOWN
  -- ── verifikasi klaim ──
  puncak_pasca_masuk REAL,               -- harga maksimum terverifikasi sesudah masuk (pool utama)
  puncak_pasca_masuk_pada INTEGER,
  puncak_pct REAL,                       -- puncak vs harga masuk, %
  -- ── sumber & proses ──
  sumber_sinyal TEXT,                    -- kartu kita / handle / "pemilik sendiri"
  proses TEXT NOT NULL DEFAULT 'manual', -- manual | otomatis (untuk pembanding bot)
  -- ── pelacakan pasca-exit (diisi belakangan) ──
  lacak_aktif INTEGER NOT NULL DEFAULT 0,
  lacak_anchor INTEGER,                  -- ms, titik nol pelacakan (waktu exit / laporan exit)
  harga_1j REAL, harga_1j_pada INTEGER,
  harga_6j REAL, harga_6j_pada INTEGER,
  harga_24j REAL, harga_24j_pada INTEGER,
  harga_72j REAL, harga_72j_pada INTEGER,
  catatan TEXT
);
CREATE INDEX IF NOT EXISTS idx_kepman_pada ON keputusan_manual(masuk_pada DESC);
CREATE INDEX IF NOT EXISTS idx_kepman_lacak ON keputusan_manual(lacak_aktif, lacak_anchor);

-- Kartu yang BENAR-BENAR kita kirim untuk keputusan itu, dengan waktunya. Dipakai untuk mengukur apakah kartu
-- kita mendahului, menyertai, atau menyusul keputusan pemilik (bukan untuk mengklaim jasa atas hasilnya).
CREATE TABLE IF NOT EXISTS keputusan_manual_kartu (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  keputusan_id INTEGER NOT NULL REFERENCES keputusan_manual(id),
  pada INTEGER NOT NULL,                 -- ms UTC saat kartu dikirim
  wib TEXT NOT NULL,
  judul TEXT NOT NULL,
  tujuan TEXT,                           -- sinyal | arc | keduanya
  msg_id TEXT,                           -- id pesan Telegram bila tercatat
  relasi TEXT,                           -- sebelum-masuk | sesudah-masuk | sesudah-keluar
  catatan TEXT,
  UNIQUE (keputusan_id, pada, judul)
);
CREATE INDEX IF NOT EXISTS idx_kepman_kartu ON keputusan_manual_kartu(keputusan_id, pada);
