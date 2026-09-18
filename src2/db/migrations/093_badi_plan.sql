-- VARIAN BP ("Badi Plan") -- MENGIKUTI CALL & RENCANA GRUP MEMEBADI (18 Sep 2026).
--
-- Perintah pemilik: "ikuti saran dia gunakan saldo yang ada per posisi 20 dolar test. ikuti tp dan SL
-- yang dikasi dan ambil di yang scenario B yang agak dalam" + koreksi lingkup malam harinya: satuan
-- sinyal BP adalah CALL PEMILIK GRUP di topik "CA grade A" beserta kalimat instruksinya, BUKAN kartu
-- bot "TRADING PLAN" dan BUKAN alert BADI ALPHA.
--
-- Dua tabel dipisah dengan sengaja:
--   badi_plan           -- satu baris per (pesan, CA, varian). SEMUA rencana yang pernah kita lihat,
--                          termasuk yang DITOLAK dan yang KEDALUWARSA -- ini penyebut kejujurannya.
--                          Rencana yang tidak bisa dibaca TIDAK PERNAH hilang: ia masuk sebagai
--                          DITOLAK + alasan, karena "tidak tahu" bukan "lolos".
--   badi_plan_peristiwa -- jejak ber-timestamp tiap keputusan (sentuh zona, gap, isi, tolak, batal),
--                          supaya keputusan bisa diputar ulang as-of tanpa menebak.
--
-- SATUAN LEVEL. Rencana mereka memakai MARKET CAP ("Semua level = MARKET CAP, bukan harga"), satu
-- rencana memakai harga mentah. Karena yang kita punya paling andal adalah HARGA, level MC diubah
-- menjadi harga SATU KALI saat pendaftaran memakai supply yang MEREKA sebut, lalu pemantau hanya
-- membandingkan harga. Level asli tetap disimpan (zona_bawah/zona_atas) supaya bisa diaudit.
--
-- PERINGATAN PENULIS MIGRASI (pelajaran 063): runSqlScript() memecah berkas pada ";" di akhir baris.
-- Potongan yang isinya HANYA komentar membuat better-sqlite3 melempar "no statements" dan BOT GAGAL
-- START. Jangan pernah menaruh ";" di akhir baris komentar, dan jangan menutup berkas dengan komentar.

CREATE TABLE IF NOT EXISTS badi_plan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pada_pesan INTEGER NOT NULL,       -- waktu ASLI pesan mereka
  pada_terima INTEGER NOT NULL,      -- saat proses kita menerimanya
  pada_antre INTEGER NOT NULL,       -- saat baris ini dibuat
  latensi_ms INTEGER,                -- pada_antre - pada_pesan (jeda pesan -> antre)
  msg_id INTEGER,
  kanal TEXT,
  pengirim TEXT,
  sumber TEXT NOT NULL,              -- call_grade_a | kartu_plan
  ca TEXT NOT NULL,
  chain TEXT NOT NULL,
  token_id INTEGER,
  ticker TEXT,
  varian TEXT NOT NULL,              -- BP (zona dalam, boleh live) | BPa (zona dangkal, paper saja)
  basis TEXT NOT NULL,               -- mc | harga
  supply REAL,                       -- pasokan untuk konversi MC -> harga
  sumber_supply TEXT,                -- teks_rencana | tokens.mcap/price | tidak diketahui
  skenario_kode TEXT,                -- label APA ADANYA dari mereka ("A", "B", "1", "flush")
  skenario_nama TEXT,
  -- JENIS, bukan huruf, yang menentukan mana yang "agak dalam": huruf mereka tidak konsisten antar rencana
  -- ($LCAT A = beli di support, B = breakout; gambar DOG A = Base Reclaim, B = Deep Discount).
  jenis_skenario TEXT,               -- support | breakout | lain
  konfirmasi_close REAL,             -- syarat MEREKA: "candle 15m close di atas $X" (satuan `basis`)
  sl_berbasis_close INTEGER NOT NULL DEFAULT 0,  -- 1 = stop mereka pakai CLOSE candle, bukan sentuhan
  konfluensi_fib TEXT,               -- LABEL saja: zona berimpit dengan fib 0,618/0,786 (tidak pernah mengubah keputusan)
  zona_bawah REAL NOT NULL,          -- satuan `basis`
  zona_atas REAL NOT NULL,
  zona_tunggal INTEGER NOT NULL DEFAULT 0,
  harga_bawah REAL NOT NULL,         -- hasil konversi, USD
  harga_atas REAL NOT NULL,
  sl_level REAL, sl_harga REAL,
  tp_json TEXT NOT NULL,             -- [{level, harga, porsiJual}]
  sumber_tp_sl TEXT NOT NULL,        -- plan | bawaan_grup  (kartu WAJIB menyebutkan yang kedua)
  invalidasi REAL,
  instruksi TEXT,                    -- kalimat pemilik apa adanya (dipangkas)
  status TEXT NOT NULL,              -- ANTRE | TERISI | BATAL | KEDALUWARSA | DITOLAK
  alasan TEXT,
  position_id INTEGER,
  harga_pemicu REAL,                 -- harga saat kita memutuskan masuk
  harga_isi REAL,                    -- harga isi NYATA dari bukaPosisiUji (bukan tengah zona)
  mc_isi REAL,
  pada_isi INTEGER,
  versi_aturan TEXT NOT NULL,
  versi_parser TEXT NOT NULL,
  UNIQUE (msg_id, ca, varian)
);

CREATE INDEX IF NOT EXISTS idx_badi_plan_status ON badi_plan(status, pada_antre);
CREATE INDEX IF NOT EXISTS idx_badi_plan_ca ON badi_plan(ca, status);
CREATE INDEX IF NOT EXISTS idx_badi_plan_token ON badi_plan(token_id, status);

CREATE TABLE IF NOT EXISTS badi_plan_peristiwa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL,
  pada INTEGER NOT NULL,
  jenis TEXT NOT NULL,               -- antre | sentuh_zona | gap_bawah | isi | tolak | batal | kedaluwarsa | ganti
  harga REAL,
  mc REAL,
  catatan TEXT
);

CREATE INDEX IF NOT EXISTS idx_badi_plan_peristiwa ON badi_plan_peristiwa(plan_id, pada)
