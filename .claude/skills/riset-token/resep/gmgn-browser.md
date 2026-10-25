# GMGN lewat browser login (same-origin, javascript_tool di tab gmgn.ai)
- Chain: `sol`, `bsc`, `base`, `robinhood`.
- Info token+dev (≤10 CA/permintaan, jeda 400 ms):
  `fetch('/api/v1/mutil_window_token_info',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chain,addresses})})`
  → `dev.creator_address`, `dev.creator_token_status` (creator_close = dev jual habis, creator_hold), `dev.cto_flag` (1 = diambil komunitas), `dev.twitter_create_token_count` (jumlah token yang memakai akun X itu — termasuk PENIRU), `creation_timestamp`, `liquidity`, `holder_count`, `price.price`×`total_supply` = MC.
- Token buatan dev: `GET /api/v1/dev_created_tokens/{chain}/{dev}`.
- Cari nama: `GET /vas/api/v1/search_v3?chain=&q=` → `data.coins`.
- Aktivitas wallet: `wallet_activity/{chain}` type buy/sell/transferIn/transferOut; trade token: `token_trades` (maker=).
- api.coingecko.com diblok CORS dari gmgn.ai → ambil CoinGecko lewat bash (curl), tempel CA ke JS.
