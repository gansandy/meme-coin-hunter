-- Gas nyata per order live (dari report query_order GMGN: gas_usd) dan harga token saat isi.
-- Uji beli pertama 4 Sep 2026: gas $0,18 per swap di Robinhood. PnL live = keluar - masuk - gas.
ALTER TABLE live_trades ADD COLUMN gas_usd REAL;
ALTER TABLE live_trades ADD COLUMN price_usd REAL;
