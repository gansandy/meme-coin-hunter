-- 2 Okt 2026: wallet_stats API GMGN (period=30d) menghitung jual token yang dibeli di luar jendela / transfer masuk tanpa modal
-- → untung menggelembung (0x6d8ac7…: API +$1,29 jt, web GMGN 30D +$18,7 rb). Simpan hasil jual supaya gerbang bisa menolak
-- baris yang jual ≫ modal. Hanya ADD COLUMN.
ALTER TABLE dompet_pnl ADD COLUMN jual_usd REAL;
