# Rencana: Runner Engine (state machine pasca-entry) + Pemicu Tweet (varian T)

Ditulis 7 Sep 2026 malam. Pembangunan mulai **Kamis 10 Sep 2026 11:00 WIB** (kuota pulih).
Sumber: PDF "Runner Detection: Absorption, Market Memory, dan State Machine" (Mage, x.com/magersih, Sep 2026)
dan permintaan user soal deteksi tweet Elon / Trump / CZ / He Yi.

Aturan tetap: F, W, K beku. F4 adalah pemandu live dan TIDAK diubah. Semua yang baru = varian baru, paper dulu.

---

## A. Runner Engine → varian **F4R** (paper)

Inti PDF: edge bukan menebak token yang naik, tapi mengenali *state* pasar sesudah masuk:
DISTRIBUTION (keluar) · ABSORPTION (tahan) · EXPANSION (runner). Drawdown bukan sinyal; yang diukur
adalah *apa yang terjadi selama turun*: berapa net sell yang dibutuhkan untuk menjatuhkan harga, apakah
likuiditas bertahan, apakah wallet berkualitas tetap ada, apakah pembeli baru datang.

Desain uji: **F4R memakai entry PERSIS F4** (alert trader inti, saringan sama, token sama), hanya EXIT yang
berbeda. Dengan begitu selisih hasil F4R vs F4 = edge exit murni, per token, head-to-head.

### A1. Yang sudah ada (dipakai ulang)
| Butuh | Sudah ada |
|---|---|
| Harga & candle 1m per posisi | `candle_cache_<pos>` (GeckoTerminal token=<alamat>, cadangan GMGN), harga pool on-chain (`penjagaHarga`) |
| Deret waktu token | `token_snapshots` (harga, mcap, liq, vol24h/1h, buys1h/sells1h, holders) |
| Pemegang teratas dari waktu ke waktu | `holder_snapshots` (alamat + nilai) |
| Rekam jejak wallet | `fomo_wallet`, `fomo_wallet_tx`, `wallet_stats`, `wallet_runner`, `wallet_pemenang` |
| Aliran swap on-chain | dekoder Uniswap V2/V3/V4 (Robinhood, BSC) lewat RPC publik |
| Kualitas holder | GMGN token info: smart money, KOL, top-10, bundle, sniper, dev |
| Pengaman | thesis stop (liq/volume mati), TP bertahap, trailing, lantai SL, last look on-chain |

### A2. Yang dibangun (urutan kerja)
1. **Pengumpul mikrostruktur per posisi terbuka, tiap 1 menit** (Robinhood + BSC dulu; Solana menyusul):
   dari log swap pool → `buy_usd`, `sell_usd`, `net_flow`, `pembeli_unik`, `pembeli_ulang`, `jumlah_tx`,
   `liq_usd` (reserves), `harga`. Tabel baru `mikro_posisi`. Hanya RPC publik, bukan Alchemy.
2. **Metrik turunan** (jendela 5 dan 15 menit):
   - *Price response* = Δharga / net flow. Net sell besar tapi harga turun sedikit = **absorption**.
   - *Downside efficiency* = Δharga per $ net sell; *volume efficiency* = Δharga per $ volume.
   - *Struktur*: swing low / higher-low dari candle 1m; *failed breakdown reclaim* (tembus support → diserap → rebut kembali).
   - *Rezim likuiditas*: tren liq 15 mnt + migrasi antar pool (daftar pair DexScreener per token).
   - *Wallet*: smart money count (GMGN) naik/turun; pembeli baru yang punya rekam jejak (`wallet_stats`);
     *rotasi holder* dari `holder_snapshots` (pemegang lama keluar, baru masuk, harga bertahan).
3. **Runner Score & state**, bobot awal dari PDF: Absorption 30 · Structure 20 · Liquidity regime 15 ·
   Smart-wallet persistence 15 · New-buyer quality 10 · Volume efficiency 10.
   State: 0–40 DEAD · 40–55 DISTRIBUTION RISK · 55–65 RECOVERY · 65–75 REACCUMULATION · 75–85 EXPANSION · 85+ RUNNER.
   Dicatat tiap menit (`runner_state`), Telegram hanya saat state berubah.
4. **Exit F4R**:
   - Sebelum TP1: SL *struktural* di bawah swing low bermakna terakhir, dengan lantai keras −50% dan thesis stop tetap.
   - Drawdown + state ABSORPTION → tahan. DISTRIBUTION → keluar tanpa menunggu SL.
   - TP1 +43% jual 40% tetap (agar sebanding dengan F4). Sesudah TP1: RUNNER/EXPANSION → sisa dipegang dengan
     TSL struktural (di bawah higher-low terakhir, bukan −35% dari puncak); REACCUMULATION → tahan; DISTRIBUTION → jual sisa.
   - Time stop 240 mnt tetap, kecuali state RUNNER.
5. **Backtest sebelum paper**: replay pada 69 posisi F4 on-chain (`data/riset-f4-tp-F4.json` sudah punya closes;
   aliran swap didekode ulang per pool lewat RPC publik Robinhood). Ukur: total PnL, max drawdown, konsentrasi
   profit (hasil tanpa 3 trade terbaik), false-positive rate. Ini caveat backtest di PDF: profit memecoin bergantung
   pada sedikit pemenang ekstrem.
6. **Paper F4R berdampingan F4 ≥ 3 hari**, laporan per token: F4 vs F4R.

Ambang di atas = titik awal untuk walk-forward, bukan hasil final; divalidasi per chain (Solana: kecepatan
wallet & 30 menit pertama; BSC: kedalaman likuiditas & rotasi holder; Robinhood: volume besar / likuiditas
dangkal = sensitivitas aliran tinggi).

---

## B. Pemicu tweet → token narasi baru → varian **T** (paper)

### B1. Penilaian jujur atas gambar "grok.terminal SLINK 100x"
- Angkanya saling bertentangan: chain ETH tapi hasil "+50 SOL"; "$10.395" di satu baris dan "49,5 ETH" di baris lain;
  "jual di $80M" padahal header MCAP $12,1M. "0,01 detik dari reply Musk ke order on-chain" mustahil: feed X
  tercepat pun berorde detik, blok Ethereum 12 detik. Ini materi promosi, bukan bukti.
- Yang nyata: kelas strateginya. Tweet tokoh → token narasi lahir/meledak → sebagian jadi runner besar.
  Ini persis lapisan **Attention → Catalyst** di corong trenching user. Kita bermain di detik, bukan milidetik:
  sasaran realistis masuk 10–60 detik setelah tweet pada **token yang benar**, bukan menjadi yang pertama.
- Catatan dari data kita sendiri: $SLINK ada di DB (Robinhood, 5 Sep 05:26 WIB), F4 #971 mengambilnya lewat
  alert Quanterty dan paper mencatat +$510 dengan puncak ≥ 29× dari harga masuk. Mengikuti trader yang benar
  sudah menangkap sebagian runner narasi tanpa perlu 0,01 detik.

### B2. Sumber tweet (biaya vs latensi)
| Sumber | Biaya | Latensi | Keputusan |
|---|---|---|---|
| X API Basic | $200/bln | polling dibatasi, ± tiap 1,5–3 mnt | terlalu lambat |
| X API Pro (filtered stream) | $5.000/bln | detik | terlalu mahal untuk uji |
| Channel Telegram repost tweet | gratis | belum diukur, biasanya 5–60 dtk | **mulai di sini**, ukur |
| Truth Social (Trump) | tanpa API resmi | via channel repost | sama |
| Grok / xAI API | per panggilan | bukan feed real-time | tidak dipakai; "dibuat dengan Grok" = kodenya yang ditulis Grok |

Latensi channel bisa diukur pasti: ID tweet (snowflake) memuat waktu buat dalam milidetik → selisih dengan
waktu pesan Telegram = latensi channel. Rekam beberapa channel, pilih yang tercepat.

### B3. Pipeline
1. **Rekam channel** lewat sesi Telegram (`telegram.chatCatatSaja`, sudah ada) → `dm_pantau`. Parser: penulis
   (elonmusk / realDonaldTrump / cz_binance / heyibinance), teks, URL/ID tweet, waktu.
2. **Ekstrak kata kunci**: cashtag `$XXX`, kata/nama unik, emoji; gambar menyusul (deskripsi via model vision).
3. **Pencocokan on-chain**, dua mode:
   - (a) cashtag/nama token yang sudah ada → cari simbol di 4 chain, hanya yang **lahir sebelum tweet**,
     pilih likuiditas terbesar (yang lahir sesudah tweet = tiruan; ingat dua $FTT beralamat …7777).
   - (b) kata kunci baru → pantau token **baru** (four.meme/flap, GeckoTerminal new, pool baru RPC) 0–15 menit
     setelah tweet yang namanya memuat kata kunci → cluster kandidat; pemimpin = liq terbesar + holder naik
     tercepat + bundle rendah + bukan honeypot + pajak ≤ 2%.
4. **Varian T paper**: satu entry per tweet per chain, $21,43, exit = F4 (nanti F4R). Catat latensi tweet→entry,
   jumlah kandidat, dan apakah pemimpin yang dipilih benar (dinilai 60 menit kemudian).
5. **Evaluasi 7 hari**: hit rate, median kelipatan, jumlah ≥ 10×, seberapa sering salah pilih pemimpin.

### B4. Yang dibutuhkan dari user
1. Daftar channel Telegram repost tweet Elon / Trump / CZ / He Yi yang dipercaya (bisa dikirim sekarang;
   perekaman jalan tanpa menunggu Kamis).
2. Persetujuan F4R sebagai varian baru (entry F4, exit state machine).
3. Chain prioritas varian T: Robinhood untuk narasi saham/Elon/Trump, BSC untuk CZ/He Yi, Solana menyusul.

---

## Urutan Kamis 10 Sep
1. Pagi: A1–A2 (pengumpul mikrostruktur + metrik) dan backtest A5 pada 69 posisi F4.
2. Siang: A3–A4 (score, state, exit) → F4R paper hidup.
3. Sore: B1–B3 parser tweet + pencocokan (data channel sudah terkumpul sejak sekarang) → T paper hidup.
4. Laporan pertama: Sabtu 12 Sep (F4 vs F4R per token; T: latensi & pilihan pemimpin).

---

## Status 8 Sep 2026 01:15 WIB — tahap A1 SUDAH JALAN (pasif)
- `src2/belajar/mikroPosisi.ts` + migrasi `021_mikro.sql` + job `mikro-posisi` (60 dtk) + config `mikro`.
- Tabel `mikro_token` (per token per menit: harga & sumbernya, liq, holders, beli/jual USD & jumlah tx, pembeli unik/baru/ulang,
  penjual unik, beli/jual terbesar, jumlah transfer, vault) dan `mikro_wallet` (per token per wallet: n_beli, usd_beli, n_jual,
  usd_jual, first_ts, last_ts).
- Sumber: event Transfer token via RPC publik (rpc() pantauWalletFomo). Vault = pair V2/V3, PoolManager V4, atau hub transfer
  (flap/four.meme pra-lulus terdeteksi sendiri, contoh 旺柴 → 0x238a…). Trader dilacak melewati router dalam tx yang sama.
- Cakupan: token dengan posisi paper terbuka + 60 menit sesudah tutup, Robinhood & BSC, maks 30 token.
- Tick pertama: 18 token, 337 transfer, 0 gagal, 21,6 dtk (Robinhood 1.800 blok ≈ 2 dtk per getLogs; BSC 240 blok ≈ 0,6 dtk).
- Uji manual: `npx tsx src2/alat/uji-mikro.ts <chain> <alamat> --menit 3` (tanpa tulis).
- Belum ada: metrik turunan (price response, downside efficiency), struktur HL, rotasi holder, skor/state, exit F4R (tahap A2–A6).

---

## Status 10 Sep 2026 siang — tahap A2–A5 DIBANGUN (F4R paper, belum dinyalakan)
- `src2/runner/metrik.ts` (murni): jendela 5 & 15 mnt — price response, downside efficiency (rasio terhadap mekanis AMM
  2×netSell/liq), volume efficiency, tren liq 15 mnt, pembeli baru/ulang, rotasi holder (`holder_snapshots`), struktur
  swing low bermakna (kedalaman ≥ 8%) / higher-low / breakdown / failed-breakdown reclaim dari harga per menit
  (`mikro_token.harga`, cadangan `token_snapshots`). Pemuat DB `muatDeretToken` (tanpa RPC).
- `src2/runner/skor.ts`: Runner Score bobot PDF (30/20/15/15/10/10); komponen tanpa data (smart wallet bila `gmgn_json`
  kosong) dikeluarkan dari penyebut, bukan ditebak. Skor dihaluskan rata-rata 3 mnt (tanpa penghalusan state berkedip tiap
  menit dan hasil backtest anjlok +$113 → +$71). State: DEAD <40 · DISTRIBUTION_RISK <55 · RECOVERY <65 · REACCUMULATION <75 ·
  EXPANSION <85 · RUNNER ≥85. Job `runner-state` 60 dtk → tabel `runner_state` (migrasi 022) per menit untuk posisi F4R
  terbuka (+ `uji.f4r.catatVarian`); `notifySinyal` hanya saat state berubah.
- `src2/runner/exitF4R.ts` (murni, dipakai bot & backtest): sebelum TP1 SL struktural di bawah swing low (buffer 3%), lantai
  keras −50% bila state terbaca / −35% bila data belum cukup; jebol swing low ditahan bila skor ≥ 65; DEAD → keluar;
  DISTRIBUTION_RISK → keluar saat rugi. TP1 +43% jual 40%. Sesudah TP1: RUNNER/EXPANSION → TSL struktural di bawah
  higher-low (ratchet), REACCUMULATION/RECOVERY → tahan (lantai −30% dari masuk; +12% bila data belum cukup),
  DISTRIBUTION_RISK/DEAD → jual sisa. Time stop 240 mnt kecuali RUNNER. Thesis stop umum (rug, turnover, volume mati,
  perputaran bot) tetap.
- Entry: `alertFomo.ts` membuka posisi kembar "F4R" tepat sesudah F4 terbuka (harga masuk = harga isi F4, tanpa panggilan
  jaringan); kunci `uji_F4R_<token>`, saklar `uji.f4r.aktif` (bawaan false). F4 tidak berubah.
- Backtest DB-only `src2/alat/backtest-f4r.ts` (36 posisi F4 8–10 Sep dengan data mikro, 2.922 menit): di deret harga yang
  SAMA, F4 sim +$64 (22/36 menang, maxDD −$43, tanpa 3 terbaik −$21) vs F4R +$113 (23/36, −$35, +$37); F4 nyata +$116
  (bot memakai tick 20 dtk + candle, jadi tidak sebanding langsung). Cakupan mikro hanya umur posisi F4 + 60 mnt.
- Uji lokal `src2/alat/uji-f4r.ts` (DB lokal, tanpa jaringan). Belum: paper F4R berdampingan F4 ≥ 3 hari (A6).

## Tambahan Kamis (disetujui user 8 Sep 2026 04:20 WIB): kandidat wallet mode pantau-saja
Tingkat wallet: DIPERCAYA (bukti fomoscan atau ≥2 bukti kuat) → memicu FW/FF · KANDIDAT (wallet tebakan, ≥1 bukti kuat) → dipantau
on-chain TANPA membuka posisi · DIBLOKIR (`fomoWallet.walletBlokir`).
1. `pantauWalletFomoTick`: tambahkan kandidat (≥1 bukti kuat) ke peta wallet dengan handle `KANDIDAT:<handle>`.
2. `bukaFW`: bila handle berawalan `KANDIDAT:` → catat tx (catatTxFomo) lalu return, tidak buka posisi, tidak notify.
3. `prosesAlertFomo` (jalur `tandaiAlertTxFomo`): beli kandidat yang disusul alert handle itu ≤5 mnt dengan ukuran 0,7–1,3× →
   `catatWalletFomo` dengan `verifikasi:"onchain"` (bukti kuat). Genap 2 → otomatis dipercaya + Telegram "wallet X terbukti milik Y".
4. Pukulan: kandidat membeli token dan alert handle-nya TIDAK muncul dalam 5 mnt → strike; 3 strike → dicoret (hapus baris).
5. Kandidat saat ini yang menjanjikan: 397397 BSC 0x6d163f4ab3… (2 dari 4 cocok), frankdegods 0xa490c29bc2… (4 dari 6 disusul, ukuran tak cocok).
Perkiraan 1 jam. Tidak menyentuh F/W/K.

### Status 10 Sep 2026 — DIBANGUN (cabang kandidat wallet, belum di-deploy)
- `src2/db/fomoWallet.ts`: `nilaiWallet` (dipercaya/kandidat/diblokir/lemah), `nilaiBukti` (bukti kuat = onchain, rasio 0,7–1,3,
  tx 0–3 mnt sebelum alert, **simbol bukti == simbol token di tabel `tokens`, dan bukan alamat di kv `ca_kuota_*`**),
  `walletFomoKandidat`/`pilihKandidat`, `cocokkanAlertKandidat` (butir 3), `nilaiKandidatTertunda` + `coretKandidat` (butir 4).
- Pencemaran nyata yang kini ditolak: 14 bukti "onchain" memakai CA token kuota (BABYBREW→BREW, 7Stock→4Stock 0xd270…, Lily→Max,
  TEST→Sue). Tidak ada wallet terpercaya yang berubah (belum ada wallet non-fomoscan dengan ≥2 bukti kuat).
- Strike hanya untuk beli ≥ `fomoWallet.minCatatUsd` ($250 = ambang alert copyfomo; 7 hari terakhir tidak ada alert < $250);
  ketiadaan alert dicek lewat CA **atau** simbol (copyfomo kadang mencantumkan CA kuota). Kandidat dua handle = satu wallet:
  strike per wallet. Baris dicoret tetap terblokir bila dipetakan ulang (kv `fw_kandidat_strike_*`).
- Config `fomoWallet.kandidat` {aktif, jendelaMenit 5, maksStrike 3, maksPerChain 20, umurMaksHari 14}; prioritas di bawah batas:
  handle tanpa alamat resmi fomoscan dulu, lalu terbaru. Snapshot DB 10 Sep 11:10 WIB: BSC 10 kandidat, Robinhood 26 (20 dipantau).
- Alat: `npx tsx src2/alat/kandidat-wallet.ts [--dump f.json] [--semua]` (daftar kandidat + bukti + strike + yang dicoret),
  `npx tsx src2/alat/uji-kandidat-wallet.ts` (simulasi lokal, 19 uji, tanpa jaringan).

## Tambahan kecil Kamis (8 Sep malam)
- Kartu "F4 lewat: <alasan>" dikirim ulang untuk alert trader inti bila penolakan terakhir > 6 jam, dan ikut ke chat sinyal
  (kasus Hound 8 Sep 20:20: ditolak diam-diam karena "trader sudah jual" + turnover 54×, token lalu naik ke MC $1,6 jt).
  Data 5 hari: beli ulang sesudah jual → 24% capai +43% (vs 40% beli biasa) → aturan dipertahankan, hanya pemberitahuannya.
- Perintah Telegram /stop_gmgn: lihat & batalkan order limit (stop) buatan API (tidak tampil di aplikasi GMGN).
- Kandidat wallet mode pantau-saja (sudah dicatat di atas).

---

## C. Arah besar dari user (8 Sep 2026 malam) — "mesin pencari token bagus"
1. **Agen pembaca grup alpha & narasi Telegram** (channel yang sudah direkam di `dm_pantau` + tambahan): baca, ringkas, tarik CA
   dan narasi, hitung berapa CA yang diposting tiap caller/influencer, nilai rekam jejak caller (berapa yang lari sesudah dipost).
   Model: **API NVIDIA** (nemotron, murah) dulu; Claude API hanya bila sudah terbukti menguntungkan.
2. **Buang Dewan AI** (4 model voting) — dinilai user tidak berguna. Ganti dengan agen pembaca di atas.
3. **Pemantau caller X**: akun caller crypto (Barat & China), tweet Elon/Trump/CZ/He Yi (lihat bagian B) → "narasi yang lahir".
4. **Sumber China wajib untuk BSC**: https://985monitor.xyz/ (FOMO 实盘榜单, leaderboard & wallet), https://wind.jokkimon.club/
   (听风 · 全平台风声, SPA 3 MB — perlu dibedah API-nya), https://robinhoodtrenches.com (dari t.co/5qJwbxGIgW; X menandainya
   "unsafe link" → buka hanya lewat curl/Browser terisolasi, jangan pasang apa pun).
5. **Dashboard**: buang bagian warisan v1 dan "fitur bayangan v1"; sisakan yang dipakai: posisi, varian, wallet, mikro, agen.
6. Sasaran: early, runner, alpha, plus "McLaren entry" (teknikal yang dipakai trader crypto — definisikan dulu bersama user).
7. **Solana live**: belum siap secara teknis — perlu pembaca saldo SPL (stop sesudah TP1), pembaca harga on-chain Solana, mikro
   Solana. Data paper F4S 2 hari: 13 posisi, 11 menang, +$50 (7 Sep sebagian tercemar bug candle; 8 Sep bersih +$39);
   F4Sb 17 posisi +$42; ±17 sinyal inti/hari. Keputusan: paper 1 minggu lagi (≥ 40 posisi), lalu live kecil ($10) bila tetap positif.
Urutan usulan sesudah A & B: (1) buang Dewan AI + dashboard warisan, (2) agen pembaca Telegram (NVIDIA), (3) bedah 985monitor /
听风 / robinhoodtrenches, (4) pemantau caller X, (5) Solana live.

---

## Status 10 Sep 2026 siang — bagian B DIBANGUN (varian T, paper), TIDUR sampai channel diisi
- Kode: `src2/belajar/tweetPemicu.ts` (parser repost, snowflake → waktu tweet → latensi channel, kata kunci, mode a/b,
  entry paper "T" dengan exit persis F4, penilaian pemimpin 60 mnt), migrasi `022_tweet_pemicu.sql` (tabel `tweet_pemicu`,
  `tweet_kandidat`), config `tweet`, kait di `sesiPengguna.ts` (chat di `tweet.chats` ikut dicatat seperti `chatCatatSaja`),
  job `tweet-pemicu` 30 dtk di `index.ts`. Uji: `npx tsx src2/alat/uji-tweet.ts` (parse saja) / `--db data/hunter.db` (readonly).
- Menyalakan: isi `tweet.chats` (username channel repost) → restart → pesan mulai terekam (latensi terukur) walau `tweet.aktif=false`;
  `tweet.aktif=true` baru membuka posisi paper T. Tidak pernah live (gmgnTrade.varianChain tidak memuat "T").
- Ukur latensi channel: `npx tsx src2/alat/uji-tweet.ts --db data/hunter.db --latensi` (median/p90 per chat dari `tweet_pemicu.latensi_ms`).
- Belum: gambar/vision, Truth Social (ID Mastodon → waktu = id >> 16, perkiraan, belum diverifikasi), F4R sebagai exit T.
