# Uji copy buy-only + TP sendiri (EVM/RH)
1. Header GMGN wallet dulu (7D PnL, WR, Tracked).
2. Beli pertama per token 14 hari: `wallet_activity/robinhood?type=buy` (jeda 800 ms).
3. Harga penyalin: `token_trades/robinhood/{ca}?limit=100&from=t0&to=t0+3` → e1 = harga beli tertinggi pembeli lain ≤t0+1, e3 ≤t0+3 (×1,01). Hitung median premi & jumlah penyalin.
4. Lilin: `token_candles/robinhood/{ca}?resolution=1m&from=ms&to=ms&limit=1000` (limit 1500 = invalid argument!). Lewati menit pertama (konservatif).
5. Grid TP{20..200}×SL{0,20,30,50}, fee jual ×0,98, SL ×0,97, sisa dinilai close terakhir ≤24 j. Lolos hanya bila EV>0 di DUA minggu dengan harga e1 (bukan harga pemimpin).
