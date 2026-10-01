-- GERBANG UNTUNG NYATA DOMPET (2 Okt 2026, boss: "kacau berarti semua penilaianmu ini … makanya ngaco ga bisa profit").
-- Kelas ALPHA/INSIDER dari dompet_skor = "membeli token yang lalu naik", BUKAN untung: 9 dari 10 ALPHA teratas rugi atau impas
-- 30 hari di GMGN (corleonefnf −$71 rb, spidercrypto0x −$73 rb). Tabel ini menyimpan untung terealisasi 30 hari GMGN per dompet;
-- dompet ALPHA/INSIDER/pembeli-dasar hanya dipakai sinyal bila lolos gerbang. Hanya CREATE.
CREATE TABLE IF NOT EXISTS dompet_pnl (
  chain TEXT NOT NULL,
  wallet TEXT NOT NULL,
  pnl30_usd REAL,                      -- realized_profit 30 hari (GMGN wallet_stats)
  modal_usd REAL,                      -- bought_cost 30 hari
  rasio REAL,                          -- realized_profit_pnl (untung / modal)
  winrate REAL,                        -- persen
  gagal TEXT,                          -- alasan bila GMGN tidak memberi data
  dicek_pada INTEGER NOT NULL,
  PRIMARY KEY (chain, wallet)
);
