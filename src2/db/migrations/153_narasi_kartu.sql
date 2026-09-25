-- NARASI MELEDAK (26 Sep 2026, perintah pemilik: "Trump post super intelligent → keluar Super Inu, banyak KOL bicara di X —
-- saatnya ambil momen. Narasi meledak masuk ke GROUP 'Narasi meledak' saja."). Modul src2/belajar/narasiMeledak.ts; uji
-- src2/alat/uji-narasi-xbuzz.ts. HANYA CREATE (tidak ada DROP/ALTER tabel lain).
--
-- Fakta pemicu: radar katalis melihat ±20 tiruan Solana simbol SI (mati di $4–15K), tetapi pemenang = token SI yang SUDAH ADA
-- dan besar (Solana stonkfun MC $5,9M holder 9,6K→12K; Robinhood Super Inu dibeli KOL di $880K). Radar katalis memilih pemimpin
-- hanya di antara token baru ≤ 6 jam. Tabel ini mencatat PEMIMPIN LINTAS CHAIN per narasi saat kartu + penilaian paper
-- (tanpa posisi/uang): $10, jual 50 % di 2×, sisa (moonbag) SL impas sesudah TP, harga dari lilin GMGN.
CREATE TABLE IF NOT EXISTS narasi_kartu (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  narasi TEXT NOT NULL,               -- simbol narasi ternormalisasi (normSimbol katalis), mis. 'SI'
  pada INTEGER NOT NULL,              -- ms kartu disusun
  jenis TEXT NOT NULL,                -- 'baru' | 'update_pemimpin' | 'update_kol'
  posisi INTEGER NOT NULL DEFAULT 0,  -- 1 = kartu ini membuka posisi paper (pemimpin baru); 0 = hanya kabar KOL baru
  pemicu_json TEXT,                   -- {kunci:[..], tokoh, nTokenJam, chains:[..], klasterId:[..]}
  chain TEXT,                         -- chain pemimpin
  ca TEXT,                            -- CA pemimpin (apa adanya)
  simbol TEXT,
  nama TEXT,
  mc_kartu REAL,                      -- MC pemimpin saat kartu (acuan penilaian)
  holder INTEGER,
  likuiditas REAL,
  lahir INTEGER,                      -- ms lahir pemimpin (null = tidak diketahui)
  kol_json TEXT,                      -- [{handle, mc}] KOL berbeda yang beli pemimpin 24 j
  kol_semua_json TEXT,                -- handle KOL (huruf kecil) di pemimpin + pesaing — dasar deteksi "KOL baru masuk"
  pesaing_json TEXT,                  -- 2 pesaing teratas [{chain, ca, simbol, mc, holder, likuiditas, nKol}]
  n_tiruan INTEGER NOT NULL DEFAULT 0,
  n_kandidat INTEGER NOT NULL DEFAULT 0,
  buzz_teks TEXT,                     -- baris 𝕏 buzz saat kartu
  terkirim INTEGER NOT NULL DEFAULT 0,-- 1 = dikirim ke grup Narasi meledak; 0 = grup belum dipasang (tersimpan saja)
  teks TEXT,
  -- ===== penilaian paper (diisi job narasi-meledak, lilin 1 m 60 mnt pertama + 15 m sampai 24 j) =====
  harga_masuk REAL,                   -- harga (USD) lilin pertama ≥ saat kartu
  x_1j REAL, x_6j REAL, x_24j REAL,   -- harga penutupan pada 1/6/24 j ÷ harga_masuk
  puncak_x REAL,                      -- puncak (high) ÷ harga_masuk dalam jendela yang sudah dinilai
  paper_usd REAL,                     -- nilai akhir $10 (terealisasi + sisa ditandai harga terakhir); PnL = paper_usd − 10
  paper_status TEXT,                  -- 'pegang' | 'tp' (50 % terjual di 2×) | 'tutup' (moonbag kena SL impas)
  dinilai_jam REAL,                   -- jam sesudah kartu yang sudah tercakup penilaian
  dinilai_pada INTEGER,
  final INTEGER NOT NULL DEFAULT 0    -- 1 = sudah dinilai sampai 24 j
);
CREATE INDEX IF NOT EXISTS idx_narasi_kartu_narasi ON narasi_kartu(narasi, pada DESC);
CREATE INDEX IF NOT EXISTS idx_narasi_kartu_nilai ON narasi_kartu(posisi, final, pada);
