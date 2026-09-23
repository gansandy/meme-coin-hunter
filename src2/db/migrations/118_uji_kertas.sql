-- UJI KERTAS GRUP EARLY (23 Sep 2026, pemilik): AWSnum Signals (Telegram, topik gmgn) & grup WhatsApp (admin noin/hiieell).
-- TERPISAH dari sinyal utama GanCrypto: tidak ada kartu, tidak ada posisi di tabel posisi, hanya simulasi dari harga.
-- Aturan exit: tanpa SL; jual 50 % di tpModalX (modal kembali), sisa 50 % di moonbagX; bila tidak tercapai dalam 7 hari,
-- sisa dinilai pada harga hari ke-7.

-- topik forum pesan grup (NULL = bukan forum / tidak diketahui). Diisi sesiPengguna untuk semua chat yang dicatat.
ALTER TABLE dm_pantau ADD COLUMN topik_id INTEGER;

CREATE TABLE IF NOT EXISTS uji_kertas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  grup TEXT NOT NULL,                 -- awsnum | wa_noin
  chain TEXT,
  ca TEXT NOT NULL,
  pengirim TEXT,
  pada INTEGER NOT NULL,              -- ms saat CA pertama kali muncul di grup
  harga_masuk REAL,                   -- harga GMGN saat diproses (≈ "langsung aped")
  mc_masuk REAL,
  lolos_filter INTEGER,               -- 1/0 = saringan pertama + 4 bendera Ponyin (filter early kita); NULL = tidak dinilai
  alasan_filter TEXT,
  tp_modal_x REAL NOT NULL,
  moonbag_x REAL NOT NULL,
  -- evaluasi bertahap (lilin 15 mnt sejak masuk)
  dinilai_sampai INTEGER,             -- ms: lilin sudah dibaca sampai sini
  puncak_x REAL,                      -- kelipatan puncak sejak masuk
  kena_tp_modal INTEGER DEFAULT 0,
  kena_moonbag INTEGER DEFAULT 0,
  harga_terakhir REAL,
  hasil_x REAL,                       -- nilai akhir per 1 modal (1 = impas); final bila selesai = 1
  selesai INTEGER DEFAULT 0,
  UNIQUE (grup, chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_uji_kertas_grup ON uji_kertas(grup, pada DESC);
