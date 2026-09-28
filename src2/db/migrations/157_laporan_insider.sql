-- LAPORAN & PERLUASAN INSIDER (28 Sep 2026, perintah laptop P2, boss: "insider perlu ditambah pengecekan harus semakin banyak").
-- Hanya CREATE / ADD COLUMN (aturan migrasi server).

-- Pembeli pra-pump dari TAPE GRATIS (dt_tape, wb_tape, rh_tape, rh_swap, cepat_deteksi) per runner — sekali per runner.
ALTER TABLE pump_runner ADD COLUMN tape_dicek_pada INTEGER;
CREATE INDEX IF NOT EXISTS idx_pump_runner_tape ON pump_runner(tape_dicek_pada, t_pump_mulai);

-- Susulan: wallet INSIDER/ALPHA (atau pilihan boss) MENAMBAH / MENJUAL token yang sudah berkartu 🧬.
CREATE TABLE IF NOT EXISTS dompet_susul (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  wallet TEXT NOT NULL,
  ts INTEGER NOT NULL,                 -- ms, waktu transaksi menurut tape
  arah TEXT NOT NULL,                  -- BELI | JUAL
  usd REAL,
  sumber TEXT NOT NULL,                -- cepat | rh_tape | dt_tape | wb_tape
  kelas TEXT,                          -- kelas dompet saat terlihat (INSIDER/ALPHA/PILIHAN)
  mc REAL,                             -- MC saat transaksi (tape/snapshot) bila diketahui
  dikirim INTEGER NOT NULL DEFAULT 0,  -- 0 = antre, 1 = sudah di kartu susulan, 2 = dilewati (kedaluwarsa / batas kartu)
  dicatat_pada INTEGER NOT NULL,
  PRIMARY KEY (chain, ca, wallet, ts, arah)
);
CREATE INDEX IF NOT EXISTS idx_dompet_susul_antre ON dompet_susul(dikirim, dicatat_pada);

-- Paper BAYANGAN dompet_alpha: SEMUA sinyal dompet_sinyal dinilai $10/sinyal tanpa batas rekening (rekening grup habis
-- 27 Sep 13:46 → 44/59 baris uji_kertas "tidak_terisi — slot penuh", tak pernah dinilai). Aturan exit = aturan grup
-- (jalankanExit/nilaiHasil uji kertas), horizon 7 hari; lilin: token_snapshots dulu, cadangan GMGN 1 jam (hemat panggilan).
CREATE TABLE IF NOT EXISTS dompet_bayangan (
  chain TEXT NOT NULL,
  ca TEXT NOT NULL,
  pada INTEGER NOT NULL,               -- ms waktu sinyal
  harga_masuk REAL,                    -- uji_kertas dompet_alpha (GMGN saat sinyal) atau snapshot terdekat; NULL = tak ternilai
  sumber_masuk TEXT,                   -- uji_kertas | snapshot
  dinilai_sampai INTEGER,              -- ms: lilin sudah dibaca sampai sini
  puncak_x REAL,
  kena_tp INTEGER NOT NULL DEFAULT 0,
  kena_moon INTEGER NOT NULL DEFAULT 0,
  harga_terakhir REAL,
  selesai INTEGER NOT NULL DEFAULT 0,  -- 1 = keluar penuh (moonbag) atau horizon 7 hari lewat
  sumber_lilin TEXT,                   -- snapshot | gmgn
  PRIMARY KEY (chain, ca)
);
CREATE INDEX IF NOT EXISTS idx_dompet_bayangan_nilai ON dompet_bayangan(selesai, dinilai_sampai);
