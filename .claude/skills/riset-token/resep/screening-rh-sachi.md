# Screening token tech Robinhood (tip Sachi @Sachifish_)
Kriteria: BELUM bonding (launchpad_status==0, mayoritas pons_v2), MC $10–15K, umur ≥5 jam, X ganti nama ≤2, web/teknologi jalan, CA tercantum di web/X dev, dev masih pegang (creator_hold) lebih baik.
1. Kumpulkan universe: `GET /api/v1/rank/robinhood/swaps/{1m,5m,1h,6h,24h}?orderby={swaps,volume,marketcap,open_timestamp}&direction=desc&limit=100` (jeda 300 ms) → dedupe (≈290 token). NB `launchpad_status` bisa string → pakai `==0`.
2. Field: market_cap, creation_timestamp, holder_count, volume, twitter_username, website, twitter_rename_count, twitter_create_token_count (>3 = akun X dipakai peniru/daur ulang), creator_token_status, history_highest_market_cap.
3. Shortlist → WebFetch web: produk apa, app/docs jalan?, CA di halaman = CA token?
4. Laporan: tabel CA lengkap + alasan; tandai dev jual (creator_close) sebagai minus.
5. Uji cepat endpoint (curl status /app /chat /swap /api) — API yang membalas validasi 400 berarti hidup.
