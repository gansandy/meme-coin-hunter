# Studi: Bagaimana Dompet Profit Besar Benar-Benar Trading Memecoin Solana

Sumber: gmgn.ai (fetch same-origin, browser read-only), 24 Sep 2026. Data mentah: `dompet-pemenang.json`.

## Batasan data (baca dulu)

- **K2 (Kitty II) dan CUMROCKET/CUMMIES yang diminta sebagai contoh ternyata TIDAK cocok** untuk analisis ini: saat dicek endpoint `token_traders` hanya mencatat 9 dan 7 trader dengan profit terbesar $15 dan $14 — token nyaris tanpa volume atau sudah mati saat pengecekan (holder 28–29). Keduanya dilaporkan di JSON tapi dikeluarkan dari analisis agregat.
- Sebagai gantinya dipakai **5 runner nyata** dari `/rank/sol/swaps/24h` (naik ≥900% 24 jam, holder 1.200–4.900, likuiditas real $50K–$270K): **familiars, goon, NPC, HYPERCAT, MASK**.
- Leaderboard 7d GMGN sudah menyediakan bucket distribusi PnL per wallet (`pnl_gt_5x_num_7d` dst) — dipakai langsung, tidak semua 15 wallet dicek satu-satu lewat `wallet_activity`/`wallet_stat` (hanya 3 dicek manual untuk verifikasi; 2 di antaranya field periodiknya kosong di endpoint itu, hanya `all_pnl`/`realized_profit` all-time yang terisi).
- Semua angka "profit" per trader adalah **realized_profit** dari GMGN, bukan hasil audit independen — GMGN sendiri bisa salah kategori sniper/bundler.
- Window waktu singkat (~30 menit), jadi ini snapshot bukan studi longitudinal.

## A. Top trader per token runner (20 teratas × 5 token = 100 baris, ringkasan)

| Metrik | Nilai |
|---|---|
| Median masuk setelah launch | **34 menit** |
| % masuk ≤5 menit (sniper cepat) | 27% |
| % masuk ≤30 menit | 48% |
| Median ukuran beli | **$1.796** |
| Median jumlah tx beli (DCA) | 6 |
| % dengan >3x tx beli (DCA nyata) | 63% |
| Median jumlah tx jual | 15,5 |
| % jual dalam >3 transaksi (bertahap) | 89% |
| % masih pegang sisa (jual <90% posisi) | 37% |
| Median multiplier (harga jual rata² vs beli rata²) | 7,64× |

Tag paling sering muncul di 100 baris: `bundler` (51), `axiom` (40), `fresh_wallet` (21), `fomo` (21), `padre` (19), `gmgn` (17), `paper_hands` (16), `sniper` (4).

**Bot (bundler/sniper) vs manusia** (dipisah via `maker_token_tags`):

| | n | Median profit | Median masuk | Median beli | Median multiplier |
|---|---|---|---|---|---|
| Bot (bundler/sniper) | 51 | $12.408 | 16 menit | $1.021 | **12,3×** |
| Manusia (non-bundler) | 49 | $13.566 | 39 menit | $2.463 | 5,9× |

Bot masuk lebih cepat dan modal lebih kecil, tapi multiplier jual jauh lebih tinggi (keluar di titik puncak, sering 1 kali tembak besar). Manusia masuk agak lebih telat, modal lebih besar, multiplier lebih rendah tapi profit dolar median tetap sebanding — kemungkinan karena ukuran posisi lebih besar menutupi multiplier lebih kecil.

Contoh ekstrem per token (lihat JSON untuk daftar lengkap):
- **HYPERCAT** TOP1: masuk menit 0, beli $597, mult 69×, profit $44.773 — sniper murni (tag bundler+sniper).
- **MASK** TOP1–TOP5: 5 dompet `fresh_wallet`, entry menit 1–473, profit $53K–$99K, sebagian besar jual >90% posisi dalam puluhan transaksi kecil (sellTx 36–217) — pola scalp keluar bertahap, bukan sekali jual.
- **familiars** TOP1: hanya 2x beli, 4x jual, profit $37K, mult 11,7× — masuk 14 menit setelah launch, bukan sniper detik pertama.

## B. Leaderboard 7 hari (10 KOL + 8 smart_degen, 18 wallet)

| Grup | Median winrate 7d | Median pnl% 7d | Median jumlah token 7d | Median hold |
|---|---|---|---|---|
| KOL (10) | 40% | 18% | 1.024 token | ~1 jam |
| Smart degen (8) | 38% | 27% | 407 token | ~52 menit |

Pola distribusi (contoh CookerFlips, KOL top): dari 1.035 token yang disentuh 7 hari, hanya **4 token >5×** dan **7 token 2×–5×**, sisanya 847 "menang kecil" (<2×), 150 rugi kecil, 27 rugi besar. Winrate 70% — tapi winrate tinggi ini didominasi kemenangan tipis; profit dolar besar ($136K) kemungkinan besar berasal dari segelintir token di ekor kanan (4+7 dari 1.035 = <1,1% token).

Pola serupa di **BprdjjAzFLoS…** (smart_degen): 15 token >5× dari 686 (2,2%) tapi tetap menyumbang realized $54K.

**louz514** (KOL) anomali: pnl 7d +335% dari cuma 24 token (gt5x=1, 2-5x=0, <2x=11, rugi kecil 7, rugi besar 5) — winrate hanya 25% tapi 1 token >5× menutup semua kerugian. Cek `wallet_stat` all-time-nya malah **negatif** (-$134.798 realized all-time) — indikasi wallet ini baru "hidup" minggu ini, bukan trader konsisten profit jangka panjang.

**Overlap nyata**: wallet `BeEN5iWBiEfJsNthuQnQKkKVWg9YkygcQHebNGoVUzik` — masuk leaderboard smart_degen 7d (winrate 27%, 15 token >5× dari 287) DAN muncul sebagai TOP12 di token HYPERCAT (profit $11.355, mult 28,7×, tag bundler). Ini mengonfirmasi smart-money leaderboard memang menangkap wallet yang benar-benar profit di runner nyata, bukan cuma metrik kosong.

Rata² tx 7 hari sangat tinggi untuk sebagian besar KOL (500–7.489 tx/minggu) — ini bukan trader yang riset satu-satu, tapi menjalankan strategi semi-otomatis/bot-assisted menyapu banyak token sekaligus dan membiarkan hukum angka besar bekerja (menang kecil banyak, sesekali kena token besar).

## C. Kesimpulan

1. **Pola masuk**: bukan detik pertama. Median entry top trader di runner nyata adalah **34 menit setelah launch**, hanya 27% yang masuk ≤5 menit. Sniper murni (tag `sniper`) hanya 4 dari 100 baris top-trader. Sebagian besar top-profit justru masuk di menit 5–150 saat token sudah menunjukkan traksi (harga naik, volume masuk), bukan menembak di blok pertama.
2. **Pola ukuran**: median beli $1.8K, tapi variasinya lebar ($100–$57K). 63% melakukan >3x transaksi beli (DCA/nambah saat harga naik atau retest), bukan all-in sekali beli.
3. **Pola keluar**: **mayoritas jual bertahap** (89% dengan >3 transaksi jual), bukan jual sekaligus di satu titik. 37% masih menyisakan sebagian posisi (moonbag) saat data diambil. Tidak terlihat pola "ambil modal tepat di 2× lalu let it ride" yang seragam — variasinya besar per wallet, dari scalp cepat (bot, mult tinggi 12–180×, keluar cepat) sampai hold berjam-jam dengan puluhan kali jual kecil (fresh_wallet manusia, mult 1,4–43×).
4. **Sumber profit — SEDIKIT menang besar, bukan banyak menang kecil**: di level leaderboard 7d, winrate rata² KOL/smart-money hanya 25–70%, dan token yang menghasilkan >5× cuma 0–2% dari total token yang disentuh. Tapi karena volume token yang disapu sangat besar (ratusan–ribuan per minggu) dan taruhan (ukuran posisi) kemungkinan tidak seragam, profit dolar total ($28K–$146K/minggu) tampak didominasi oleh segelintir runner besar, sementara mayoritas trade kecil-kecil menutup ongkos dan kerugian. ***catatan penting***: GMGN tidak memberi breakdown profit-per-dolar per bucket (hanya jumlah token per bucket), jadi klaim "profit dari 2 token terbesar" di poin C tugas tidak bisa dihitung persis — hanya bisa disimpulkan secara proporsional dari jumlah token ekstrem vs total.
5. **Bot vs manusia**: bot (bundler/sniper) mendominasi populasi top-trader (51%), masuk lebih cepat (median 16 vs 39 menit), modal lebih kecil, tapi multiplier keluar jauh lebih tinggi (12,3× vs 5,9×) — konsisten dengan strategi "modal kecil, banyak tembakan, ambil untung besar di token yang jalan, buang cepat yang tidak jalan."

## Batasan tambahan

- Tidak ada verifikasi independen bahwa dompet "TOP1" bukan wallet dev/insider (creator token tidak dicek satu-satu terhadap alamat top trader).
- `wallet_activity`/`wallet_stat` per-address hanya diuji ke 3 dompet (bukan 15) karena endpoint tersebut ternyata mengembalikan field 7d kosong untuk beberapa akun (hanya all-time terisi) — leaderboard 7d langsung dipakai sebagai sumber utama untuk bagian B.
- Tidak memasukkan token dari 24h-swap-rank yang dicurigai wash-trading berat (mis. token dengan holder <300 walau change% tinggi, contoh: NERD, BLUF, GOWF — sengaja dilewati).
