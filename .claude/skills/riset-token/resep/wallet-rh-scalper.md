# Cari wallet RH tipe scalper (seperti 0x0fc735ce54de29d20aedef289e9f0c1551de2608)
1. Universe token: rank RH (resep screening) volume >$20K, MC <$5M, ambil 40.
2. `GET /vas/api/v1/token_traders/robinhood/{ca}?orderby=profit&direction=desc&limit=50` → kumpulkan wallet untung di ≥2–3 token. BUANG tag *bot* (sandwich_bot), awalan 0xd71212 (keluarga bot), 0x0000…, PoolManager 0x8366a39cc670b4001a1121b8f6a443a643e40951.
3. `wallet_stat` RH TIDAK berisi winrate/7d (semua 0) → hitung sendiri dari `wallet_activity/robinhood?type=buy&type=sell` 7 hari: per token (jual−beli), WR token tertutup, ROI, median beli.
4. GMGN 429 bila 20 wallet × 25 halaman beruntun → jalankan di latar dengan jeda ≥3 dtk antar wallet, ulang setelah 60 dtk.
5. Wajib cocokkan dengan halaman GMGN wallet & validasi 2 periode sebelum disarankan copy.
