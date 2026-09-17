# Inventaris kemampuan aktual — sumber data, alat, dan batasnya (untuk Astra)

**Dibuat:** 17 September 2026, agen pelaksana (Opus), atas permintaan Astra di
`astra/jawaban/20260917-1600-tanggapan-probe.md`.

**Sumber kebenaran:** `src2/config.ts` (skema zod — nilai baku disalin, **isi `config/config.json` tidak**),
`src2/index.ts` (daftar job & intervalnya), `src2/util/http.ts` (rate limiter per host),
`src2/db/migrations/*.sql` (64 migrasi), `docs/riset/*.md`, `docs/*.md`, memori proyek.

**Tanpa rahasia.** Tidak ada kunci API, token, string sesi, password, alamat/kredensial VPS di dokumen ini.
Bila Astra butuh nilai konfigurasi tertentu, minta — saya salin angkanya, bukan berkasnya.

---

## 0. Cara membaca status

| Label | Arti |
|---|---|
| **TERSEDIA** | Terpasang & jalan, tetapi belum ada bukti hasilnya berguna untuk keputusan dagang |
| **DIUJI BEKERJA** | Sudah dipakai menghasilkan angka yang masuk ke `docs/riset/*.md` atau keputusan operasional |
| **PERLU AKSES** | Butuh kunci/langganan/izin pemilik yang belum ada, atau kuota habis |
| **HANYA IDE** | Disebut/direncanakan, belum ada kode yang jalan |

**Peringatan penting untuk Astra:** semua yang ada di sini adalah alat **milik bot/sesi Claude**. Astra
**tidak** otomatis terhubung ke satu pun. Bitquery MCP khususnya hanya callable di sesi Claude, bukan di sesi
Astra. Kalau Astra butuh hasil query, minta — saya jalankan dan kirim hasil tersanitasi lewat kanal ini.

---

## 1. Sumber sinyal (atensi & alert)

### 1.1 copyfomo — alert beli KOL via Telegram — **DIUJI BEKERJA** ⭐ sumber utama

| | |
|---|---|
| Jalur | DM dari `@copyfomo_bot` dibaca lewat **sesi akun pengguna** (MTProto/GramJS, `src2/telegram/sesiPengguna.ts`) → tabel `dm_pantau` → parser → `kol_alert` |
| Isi | handle caller, arah (beli/jual), chain, CA, `size_usd`, harga transaksi, `mcap_usd`, `umur_menit`, `perilaku_json` |
| Cakupan chain | solana, robinhood, bsc, base, **arc** (parser `⛓ chain arc` ditambah 15 Sep) |
| Volume | **7.792 alert / 15 hari** di dataset ekspor |
| Delay | **median 3 dtk (Solana, n 285) / 2 dtk (Robinhood, n 969)** sesudah `blockTime` — diukur di `hasil-m.md`. Bot membuka posisi paper median **0 dtk** sesudah alert. Total jalur ±3–5 dtk. |
| Biaya | Gratis (tidak ada deposit ke copyfomo — keputusan eksplisit) |
| Rate limit | Tidak ada; push |
| **Data yang hilang** | **Tidak pernah memberi tx hash atau alamat wallet** (dicek 8 Sep). Hanya alert beli **≥ $250** (ambang copyfomo) → beli kecil trader tidak terlihat. 4,8 % alert memuat CA token kuota (BABYBREW/BREW), ditolak otomatis. |
| Bukti/skrip | `src2/alat/validasi-alert.ts`, `src2/alat/bt-m.ts`, `docs/riset/hasil-a.md` |
| Vonis riset | Ikut alert KOL umum **RUGI** setelah fee (14 hari: Solana −$1.218/1.703 alert; RH −$2.585/2.464 pada $8). Hanya **@rugdalio Solana** lolos. |

### 1.2 Grup alpha fomomulti (Cielo) — **DIUJI BEKERJA** ⭐ kandidat terkuat (AP)

| | |
|---|---|
| Jalur | Channel Telegram `fomomulti` (Solana), `fomomultievm`, `fomomultirobinhood`, `topfomoalerts` → `dm_pantau` → `caller_post` |
| Varian | **AP** = masuk pada **post pertama** sebuah token di grup, ≤60 dtk, hanya token yang **sudah ada** di tabel `tokens` sebelum post |
| Hasil | n 115–129 token unik, menang 33 %, +1.066 total / +887 tanpa terbaik (data lama). Bootstrap P(total ≤ 0) = **0,009** |
| **Cakupan waktu** | **`caller_post` hanya 6,28 hari (10–16 Sep)** — tiap paruh waktu ≈ 3,1 hari. Ini batas terberatnya. |
| Delay | Edge meluruh cepat: 20 dtk +947 → 45 dtk +887 → 60 dtk +713 (paruh 2 −33) → 120 dtk +357 |
| Biaya | Gratis |
| **Data yang hilang** | **Tidak ada harga referensi** di post → riset R bagian F (desain Astra) tidak bisa menyertakan AP. 22/137 sinyal tanpa snapshot dibuang diam-diam. |
| Bukti/skrip | `src2/alat/bt-b.ts`, `src2/alat/bt-bantah-ap.ts`, `src2/alat/uji-ap.ts`, `docs/riset/bantah-ap.md` |
| Status setelah fidelitas paper | 21 posisi tutup: paper **+$62,86** vs **konservatif −$131,13** (menang 3/21). Gerbang paper→live **tetap tertutup**. |

### 1.3 whobought.xyz (`wb_tape`) — **DIUJI BEKERJA** (sebagai pengukur), kolektor MATI default

| | |
|---|---|
| Jalur | `GET /api/v2/wallets/feed` (JSON, ±4 KB/tarikan) → tabel `wb_tape`; `src2/collectors/whobought.ts` |
| Isi | `ts_ms`, wallet, handle, `token_address`, side, usd, `amountNative` |
| Chain | solana, bsc, robinhood (**robinhood belum didukung API**, UI "soon" → dilewati) |
| Interval | `pollDetik: 20` (config); delay observasi terukur **14 dtk** |
| Ketepatan waktu | **`ts_ms` = blockTime persis** (149/149 sampel dicek lawan RPC publik, beda 0 dtk) → boleh dibaca sebagai waktu on-chain |
| Filter server | `minUsd: 100`, `sources: FOMO` |
| Biaya / rate limit | Gratis; tanpa header rate-limit, kita batasi sendiri |
| **Data yang hilang** | **Tidak memberi harga token Solana** — hanya `amountNative` (SOL) + usd, tanpa jumlah token. Ini mematikan riset R untuk Solana. Data padat baru sejak 14 Sep (2,6 hari). |
| Status config | `whobought.aktif = false` baku |
| Bukti/skrip | `src2/alat/uji-whobought.ts`, `docs/WHOBOUGHT.md`, `src2/alat/bt-d.ts` |
| Vonis | Riset D: **0 kandidat**. Jeda tape→alert median 0 dtk → tape dan alert peristiwa yang sama. |

### 1.4 rhtrenches.com (`rh_tape`) — **DIUJI BEKERJA**, kolektor MATI default

| | |
|---|---|
| Jalur | WebSocket + fallback polling `/api/tape`; `src2/collectors/rhtrenches.ts` |
| Isi | `ts_ms`, wallet, handle, token, side, **`price`**, usd, mcap → `rh_tape`; profil trader → `rh_trader` |
| Cakupan | 147 wallet trader Fomo di Robinhood, real-time, **dengan tx hash & wallet** |
| Delay | 2 dtk (WS) |
| Rate limit kita | `rhtrenches.com`: capacity 1, 0,1 req/dtk (sangat konservatif — situs perorangan) |
| Biaya | Gratis |
| **Nilai unik** | **Satu-satunya sumber harga per-trade resolusi detik yang kita punya** (`rh_tape.price`, 448 sinyal KOL-RH). Dipakai di riset R. |
| Status config | `rhtrenches.aktif = false` baku; `pollDetik: 10`, `simpanTraderJam: 6` |
| Bukti/skrip | `src2/alat/uji-rhtrenches.ts`, `src2/alat/impor-rhtrenches.cjs` |

### 1.5 fomoscan.sh → `fomo_wallet` — **DIUJI BEKERJA**

| | |
|---|---|
| Jalur | Halaman publik `https://fomoscan.sh/<handle>` (tanpa login, tanpa skrip pihak ketiga) |
| Isi | Alamat resmi trader Fomo. EVM = satu alamat untuk Robinhood/BSC/Base; SOL terpisah |
| Verifikasi | On-chain 8 Sep: Binkieee 6/6 alert cocok, inyourwalls 7/7, picadura 4/5, frankdegods 3/6 (banyak wallet) |
| Hasil | **32 handle** diimpor ke `fomo_wallet` (bukti `verifikasi:"fomoscan"`); kini 417 RH / 114 BSC baris |
| **Data yang hilang** | chubbi230, loganlim_x, lp1111 halaman kosong. Alamat SOL belum diverifikasi. |
| Aturan kepercayaan | `walletFomoTerpercaya`: bukti fomoscan **ATAU** ≥2 bukti on-chain terpisah (ukuran 0,7–1,3× alert, 0–3 mnt sebelum alert). Satu kebetulan tidak cukup. |
| Bukti/skrip | `src2/alat/impor-fomoscan.cjs`, `scratchpad/cek-fomo-wallet.cjs` |
| Temuan | Handle kuat on-chain tapi **tidak diliput copyfomo**: fibs 26 token ≥1,8× **73 %**, songz 67 %, fmpumpguy 60 %. Pembanding inti di harga alert 54 %. |
| Catatan | API resmi `prod-api.fomo.family/v2/users/<handle>` butuh login (431) → **tidak dipakai**. Alat pihak ketiga lain (fomoguard, fomosignal, fomotags) = ekstensi browser → **jangan dipasang** (keputusan keamanan). |

### 1.6 leakmealpha — **TERSEDIA**

Channel Telegram KOL-follow di X = sinyal atensi sebelum alert beli. Terpasang 12 Sep (pemetaan simbol→CA,
watchlist, kartu, saran, `/leakme`). Config: `leakMe.minKol: 5`, `mcapMaksUsd: $2 jt`, `umurMaksHari: 7`,
interval 60 dtk. **Nilainya belum dinilai ≥7 hari.**

### 1.7 Sumber China (985monitor / WindVane / Trenches) — **TERSEDIA**, MATI default

`src2/collectors/monitor985.ts` → tabel `sumber_china`. Leaderboard + feed fomo.family via 985monitor,
trader beralamat via rhtrenches. Rate limit kita 0,1 req/dtk. Job `sumber-china`, `sumberChina.aktif = false`.
`docs/SUMBER-CHINA.md`. **Tidak memicu posisi.** WindVane (`wind.jokkimon.club`) diminta pemilik 8 Sep tapi
**hanya ide** — tidak ada kolektornya.

### 1.8 X / Twitter lewat RSS Nitter (`x_sebut`) — **TERSEDIA** (baru 17 Sep), MATI default

| | |
|---|---|
| Jalur | RSS instance Nitter — **gratis, tanpa kunci**. Instance baku: `nitter.netbub.com`, `nitter.meowing.monster`, `xcancel.com` |
| Config | `xSebut.aktif = false`, interval 5 mnt, maks **30 handle**, jeda 2 dtk antar permintaan, timeout 12 dtk, tweet >24 jam tidak disimpan |
| Handle | kosong → diambil dari kv `trader_inti`, lalu daftar lolos `edge_trader_*` |
| **Risiko** | **Instance Nitter mati/berpindah tanpa peringatan.** Ini kelemahan utama jalur ini. Sindikasi resmi X hidup tetapi isinya cache berhari-hari → tidak terpakai. |
| Bukti | `docs/riset/sumber-x-gratis.md` (riset jalur gratis), `docs/riset/x-scan-2026-09-17.md`, `src2/alat/uji-x-sebut.ts` |
| Temuan pertama | **0 tweet pernah masuk sistem sebelum 17 Sep.** 36 token/24 jam disebut ≥2 handle. Minara +24.034 % & FAZE +2.433 % **terlewat** → yang bocor adalah **seleksi**, bukan penemuan. |

---

## 2. Data pasar & keamanan

### 2.1 GMGN — **DIUJI BEKERJA** (data), **PERLU AKSES** (dagang Arc)

| | |
|---|---|
| Endpoint data | `/v1/token/info`, `/v1/token/security`, `/v1/market/rank`, `/v1/market/token_kline`, `/v1/market/token_signal`, `/v1/market/token_top_holders`, `/v1/market/token_top_traders`, `/v1/user/wallet_stats`, `/v1/user/info`, `/v1/trenches` |
| Endpoint dagang | `/v1/trade/quote`, `/v1/trade/swap`, `/v1/trade/query_order`, `/v1/trade/gas_price`, `/v1/trade/strategy/{create,cancel,orders}` |
| Chain | sol, bsc, base, robinhood, **arc** |
| **Rate limit** | Sistem **bobot**, bukan permintaan. Paket gratis = bobot 5/dtk; endpoint berat (`top_traders`) bobot 5. Akun pemilik naik ke **PLUS** (bobot 20/dtk) 4 Sep → limiter kita **2 req/dtk** (capacity 3). Pernah kena **ban IP** karena polling status order tiap 3 dtk. |
| Praktik aman | ≥1,2–1,5 dtk antar panggilan berat; data ditahan selama order live (`util/jalurLive.ts`); hormati `reset_at`; circuit breaker `isHostBanned` |
| Biaya | Paket PLUS dibayar pemilik |
| **Data yang hilang** | Token info/security **Arc kosong**. `gmgn.ai` (web feed, bukan OpenAPI) diblokir Cloudflare → diganti `/v1/market/rank`. |
| Status Arc | Quote Arc **sempat 401 `40101601`**, kini **OK** (16 Sep). Jalur eksekusi live Arc (desimal USDC 6 vs 18, saldo native, rekonsiliasi) **belum diuji** — wajib satu beli kecil manual-terkontrol sebelum `chains += arc`. |
| Peringatan | "FOMO smart wallets hide internal trades" (dari daftar alat yang pemilik kirim) — belum diverifikasi sendiri. |
| Bukti/skrip | `src2/collectors/gmgnOpen.ts`, `gmgnRank.ts`, `src2/alat/uji-strategi-gmgn.ts`, `uji-stop-gmgn.ts`, `uji-quote-jual.ts` |

### 2.2 GoPlus Security — **DIUJI BEKERJA**, cakupan sempit

| | |
|---|---|
| Chain | **hanya bsc (56) & base (8453)** + jalur Solana terpisah. **Tidak ada Robinhood, tidak ada Arc.** |
| Rate limit kita | capacity 2, 0,5 req/dtk (≈30/menit) |
| Biaya | Gratis |
| **Konsekuensi** | Syarat "wajib lolos audit kontrak" untuk Robinhood **hanya bisa dipenuhi lewat GMGN**. |
| Berkas | `src2/collectors/goplus.ts` |

### 2.3 DexScreener — **DIUJI BEKERJA**, dengan cacat yang diketahui

| | |
|---|---|
| Rate limit kita | capacity 5, **4 req/dtk** (≈240/menit; batas resmi 300) — jalur tercepat yang kita punya |
| Pakai | Harga/likuiditas/volume per pair; pemantau posisi 20 dtk; **trending + boosts** halaman depan → kolektor `dex_trending` |
| **Cacat terbukti** | Umpan harga bisa **rusak/basi**. Kasus ROI: DexScreener menunjukkan **19× terlalu tinggi** sementara crash nyata −97 %. Karena itu ada `penjagaHarga`: **last look** ke pool on-chain/GMGN sebelum SL/TP/masuk. |
| **Data yang hilang** | **Belum mengindeks Arc** (per 15 Sep). Tidak punya daftar top traders. |
| Biaya | Gratis |

### 2.4 GeckoTerminal — **DIUJI BEKERJA**, rapuh

| | |
|---|---|
| Rate limit kita | capacity 1, **0,25 req/dtk (≈15/menit)**. Batas resmi 30/menit, tetapi praktik jauh lebih ketat: di 0,33 masih **32× HTTP 429 dalam 2 menit** walau konsumen tunggal. Dari server tercatat **±450 × 429/jam**. |
| Chain | solana, bsc, base, **arc** (`networks/arc`). **Tidak ada robinhood.** |
| Pakai | OHLCV (candle), `tokens/multi`, `top_pools` — **satu-satunya sumber harga Arc** sebelum DexScreener mengindeks |
| **Cacat** | `reserve` 0 untuk bonding curve → likuiditas tidak diketahui (null), bukan nol. `top_pools` terbatas → kadang memilih pool tempat token = quote (LONG/CRCL). |
| Biaya | Gratis |

### 2.5 Birdeye — **TERSEDIA**, jarang dipakai

capacity 1, 0,8 req/dtk (free tier ±1 rps). `src2/collectors/birdeye.ts`.

---

## 3. RPC & jalur cepat

### 3.1 Helius (Solana) + WebSocket — **DIUJI BEKERJA** (pengukur bayangan)

| | |
|---|---|
| Pakai | `logsSubscribe` per wallet KOL Solana (satu soket, **maks 50 wallet**), `getTransaction` **≤2/dtk** |
| Modul | `src2/cepat/pantauWalletCepat.ts`, migrasi **059** tabel `cepat_deteksi`, job `cepat-wallet` 60 dtk |
| Sifat | **PENGUKUR BAYANGAN** — tidak membuka posisi, tidak mengirim kartu. Hanya satu baris di laporan PM. |
| Pertanyaan yang dijawabnya | Berapa % beli KOL yang copyfomo **lewatkan**, dan berapa detik yang dihemat. Ambang go/no-go sudah ditulis **di muka** di `hasil-m.md` §5. Jawaban dalam 3–5 hari. |
| Biaya | Kunci Helius milik pemilik (dipasang 8 Sep) |
| Bukti/skrip | `src2/alat/uji-cepat.ts` |

### 3.2 RPC Arc mainnet — **DIUJI BEKERJA**, batas keras

| | |
|---|---|
| Endpoint | `https://rpc.mainnet.arc.io` — **satu-satunya yang mendukung `eth_getLogs`** |
| Batas | **≤5.000 blok per permintaan, ≤2.000 hasil**; rate limit ketat. Kode kita memotong 5.000 blok dan membelah dua saat kena "max results". Jeda serial **400–420 ms**. |
| Cadangan | `arc.drpc.org` — **tanpa `getLogs`** (hanya panggilan lain) |
| Chain id | mainnet 5042, blok ±0,5 dtk, basefee tetap 20 gwei → swap ≈ **$0,004** |
| Kejanggalan yang sudah menggigit | (a) USDC native 18 desimal (`eth_getBalance`) = ERC-20 `0x3600…0000` **6 desimal** — satu saldo, jangan dicampur. (b) `int128` di ABI di-sign-extend ke 32 byte; membaca tanda di bit 127 membuat **setiap** swap terbaca "jual $1,16e71". |
| Beban nyata | `arcSwap`: 4 permintaan/tick (blockNumber + 3 getLogs) = ±0,07 req/dtk pada interval 60 dtk |
| Bukti/skrip | `src2/belajar/arcRadar.ts`, `arcSwap.ts`, `src2/alat/ambil-arc-swap.ts` (riset N: ±880 permintaan untuk 6,7 jam data) |

### 3.3 RPC Robinhood & BSC — **TERSEDIA** (cadangan publik), Alchemy **PERLU AKSES**

| | |
|---|---|
| Robinhood publik | `rpc.mainnet.chain.robinhood.com` (chainId 4663) — **hanya satu**, 429 bila burst. **US-IP only** |
| BSC publik | 48.club, NodeReal, bloXroute, drpc |
| Alchemy | **Kuota bulanan HABIS 6 Sep** karena riset `eth_getLogs` saya (ribuan panggilan rentang 5.000 blok). Semua jalur (`penjagaHarga.ethCall`, `pantauWalletFomo.rpcUrls`, `eksekutorLive.rpcEvm`) kini memakai daftar `[Alchemy…, RPC publik…]`. WSS Alchemy mati → watcher memakai polling. |
| **Aturan** | Riset on-chain berat lewat Alchemy **butuh izin pemilik**; batasi ≤ beberapa ratus panggilan; pakai cache (`data/cache-candle/`). |

---

## 4. Alat di sisi Claude (bukan bot)

### 4.1 Bitquery MCP — **DIUJI BEKERJA**, tetapi **hanya di sesi Claude**

| | |
|---|---|
| Status | Connector sesi Claude (disambungkan pemilik 15 Sep). Alat berawalan `mcp__b7972bd5-…`, deferred (muat via ToolSearch). |
| **Astra tidak punya akses ini.** | Astra sendiri melaporkan alatnya tidak callable di sesinya. |
| Robinhood (`robinhood_`) | address_profile, address_flow_summary, transfers_in/out, trace_next_hop/dominant_path, flow_edges, tx_transfers, tx_events, transactions, find_calls/events, **token_holders**, transfers_raw_sql. **Tanpa label alamat.** |
| Solana (`solana_`) | address_profile, flow_summary, transfers_in/out, trace_next_hop, flow_edges, tx_transfers, signatures, find_instructions, raw_sql. **TIDAK ada token_holders, transactions, tx_events.** |
| Non-chain | `early_buyers`, `profitable_traders_by_token`, `accumulating_traders_by_token`, `top_traders_by_network`, `trader_profile/positions/activity`, `trending_tokens`, `new_tokens`, `pool_recent_trades` (**jalur harga per detik**), `token_ohlcv`, `token_dex_venues` |
| Kuota | Berbasis **poin**. Free credits **sudah habis**. Panggilan kecil per kasus boleh; **riset massal minta izin pemilik dulu**. |
| Kegunaan terbukti | Audit posisi (siapa jual duluan, dump dev/sniper), verifikasi wallet trader, mencari pembeli awal runner, jalur harga per detik untuk kasus SL/TP telat. |
| Catatan | Token saham tokenisasi di Robinhood memakai ticker asli → **selalu pakai alamat kontrak**. |

### 4.2 NVIDIA NIM (LLM gratis) — **DIUJI BEKERJA** untuk narasi, **DIBUANG** untuk keputusan

| | |
|---|---|
| Model | `nvidia/nemotron-3-super-120b-a12b` (utama), `nvidia/nemotron-3.5-lightning-30b-a3b` (cadangan) |
| Dipakai untuk | `pembacaAlpha` (baca grup alpha/narasi Telegram → `narasi_pesan` + rekam jejak caller), `saranAlpha` (saran ENTRY/PANTAU/HINDARI tiap 30 mnt, `/saran`, tab Alpha) |
| **Tidak lagi dipakai untuk** | "Dewan AI" memveto trade — **dibuang atas perintah pemilik 8 Sep** ("buang dewa AI ga berguna itu") |
| Biaya | Gratis (1 miliar token) |
| Batas | Katalog model NVIDIA sering berubah (404 model pensiun); ada verifikasi `/v1/models` tiap 6 jam + daftar cadangan 9 model + retry 503/429 |

### 4.3 Claude API — **HANYA IDE**

Pemilik 8 Sep: *"dari data2 itu nanti baru gunakan API nvidia, begitu menguntungkan baru gunakan claude api.
karena api claude mahal untuk saat ini."* Belum dipakai sama sekali.

### 4.4 Connector yang **TIDAK** tersedia

`mcp.blockscout.com`, `api.dune.com/mcp/v1`, `mcp.crypto.com` — disebut di artikel yang pemilik tempelkan
14 Sep. **Belum disambungkan.** `whale_ai_net` & `fomomultirobinhood` **tidak ada di akun Telegram pemilik**.

---

## 5. Antarmuka: dashboard & bot Telegram

### 5.1 Bot Telegram — **DIUJI BEKERJA**

Perintah yang ada (`src2/telegram/bot.ts`):

`/pm` `/edge` `/semesta` `/hasil` `/trader` `/rug` `/hijau` `/saran` `/narasi` `/thesis` `/caller`
`/leakme` `/kolplus` `/walletemas` `/wallethebat` `/walletq` `/fomowallet` `/fw_banding` `/cek` `/pantau`
`/wallet` `/sinyal` `/posisi` `/posisi_batal` `/laporan` `/status` `/backtest` `/uji_tutup`
`/live_on` `/live_off` `/live_cek` `/live_tes` `/live_jual` `/live_jual_semua` `/live_konfirmasi`
`/stop_gmgn` `/stop_darurat` `/jeda` `/lanjut` `/mode_auto` `/mode_semi` `/reset_paper`
`/pasang_sinyal` `/kode_sinyal` `/pasang_arc` `/cabut_arc` `/izinkan` `/cabut` `/mulai` `/start`

Tiga tujuan pesan: chat utama (laporan), **penerima sinyal** (`/pasang_sinyal` — tempat pemilik **trading
manual**), grup ARC (`/pasang_arc`).

**Penting:** kartu ke penerima sinyal **ditradingkan sungguhan oleh manusia**. Karena itu varian dengan vonis
rugi (SC) punya `kirimSinyal = false`.

### 5.2 Dashboard web — **TERSEDIA**

Fastify, port baku 8787 (BAYANGAN 8788), basic auth, host binding, rahasia diredaksi dari `/api/v2/config`.
Tab: Kesehatan, Keputusan, Early Call, Proposal & Posisi, Alpha, Periksa/Cek CA.
**Jebakan yang sudah menggigit:** `const` ganda di skrip inline `index.html` = dashboard kosong tanpa pesan
error → **selalu** `uji-dashboard` / `node --check` setelah mengedit.

---

## 6. Mesin paper

### 6.1 Varian yang aktif sekarang

| Kode | Apa | Chain | Status |
|---|---|---|---|
| **PT** | Per-trader terbukti — hanya trader yang lolos mesin edge (`edgeTrader.ts`, uji ulang tiap 6 jam dengan fee nyata & pecah-waktu), exit dari hasil ujinya | solana, robinhood | Paper; **satu-satunya yang pernah mendekati live** |
| **AP** | Post pertama grup alpha fomomulti | solana | Paper |
| **MK** | Kapitulasi / "McLaren entry" — token ber-atensi bertahan yang jatuh ≥40 % dari tinggi 6 jam lalu memantul | multi | Paper (17 Sep) |
| **F4 / F4R / F4S / F4A** | Keluarga alert copyfomo (R = Robinhood dengan runner state machine, S = exit alternatif, A = Arc) | multi | Paper, "cara lama" |
| **RA / AW** | Arc radar runner / Arc wallet terpantau beli | arc | Paper |
| **AS** | Arc Sniper — pool V4/USDC baru dua sisi, USDC nyata $5–20k, fee ≤1 %, tanpa hook, sebelum swap pertama. Exit **DIBEKUKAN** SL40/TP+200/hard 5 mnt | arc | Paper/bayangan, **sengaja tidak di `pt.varianGerbang`** |
| **SC** | Scalping berputar di Semesta 30, kembar SC40/SC8 | multi | Paper, **vonis rugi** (`hasil-p.md`), `kirimSinyal=false` |

### 6.2 Fidelitas paper — **DIUJI BEKERJA** (diperbaiki 17 Sep, commit `f9fe87e`)

Ini penting untuk Astra karena mengubah semua angka lama.

**Sebelum perbaikan:** 1.934 posisi tertutup mencatat **+$6.977**. Dinilai ulang dengan aturan `lib-bt`:
**−$3.709**. Selisih **$10.686**; menang 54 % → 34 %. Rinciannya:

| Sebab | Selisih |
|---|---|
| Harga masuk paper basi (entri jujur median **1,085× lebih mahal**, 37 % posisi ≥20 %) | +$4.406 |
| Posisi tanpa jalur snapshot (180 posisi) | +$2.522 |
| TP terisi **di level** (padahal bacaan tidak pernah sampai) | +$1.953 |
| Alasan tutup lain | +$949 |
| SL/trailing | +$762 |
| Fee | +$94 |

**Yang sekarang berlaku:**
- `bukaPosisiUji` mengambil **harga segar** sebelum membuka (`hargaSegarUntukMasuk`: pool on-chain EVM/Arc,
  DexScreener tanpa cache untuk Solana; **GMGN tidak dipakai**), masuk di `max(segar, DB)`, bacaan menyimpang
  >3× dibuang, gagal dalam 4 dtk → tetap dibuka tapi ditandai `tanpaSegar`.
- `fillTpPaper`: TP hanya terisi bila ada bacaan **benar-benar ≥ level**, dan isi tidak pernah lebih baik dari level.
- `fillSlPaper`: SL/trailing terisi di `min(level, bacaan TERBURUK sejak isi terakhir)`.
- Token ber-atensi (≥3 handle alert beli tersebar ≥2 hari) dipotret **7 hari**, maks 60 token.
- `rekonPaper.ts` (`pnlKonservatifPosisi`, `statPaperKonservatif`): posisi tak terverifikasi = `min(paper, 0)`.
- **Gerbang live memakai PnL konservatif** untuk nyala DAN mati. Paper mentah hanya dilaporkan di kartu.

**Aturan untuk Astra: jangan percaya angka PnL paper mentah apa pun. Pakai kolom konservatif.**

### 6.3 Resolusi pengamatan — batas ukur terpenting

| Data | Resolusi |
|---|---|
| `token_snapshots` (umum) | **±60–70 dtk** |
| `token_snapshots` (saat berposisi / token panas) | **20 dtk** harga, 45 dtk candle |
| `mikro_token` | per menit (harga, liq, holders, beli_usd, jual_usd, n_beli, n_jual) |
| `rh_tape.price` | per trade (detik) — **satu-satunya** |
| `wb_tape` | per trade tapi **tanpa harga token** |

**Konsekuensi yang sudah terbukti (`hasil-m.md`):** 85 % titik masuk pada jeda 20 dtk memakai **snapshot yang
sama** dengan jeda 45 dtk → **semua klaim jeda <60 dtk adalah indikasi, bukan bukti.** Termasuk klaim
"AP hidup di 45 dtk, mati di 120".

---

## 7. Gerbang live & rem

### 7.1 Gerbang paper → live otomatis — **DIUJI BEKERJA** (dan saat ini **TERTUTUP**)

`edgeTrader.ptSiapTick`, config `pt.siapLive`:

| Syarat | Nilai |
|---|---|
| Varian yang ikut | `pt.varianGerbang = ["PT", "AP", "MK"]` |
| Posisi tutup minimum | **≥8** |
| PnL | **konservatif > 0** |
| Menang | **≥35 %** |
| Tambahan untuk PT | ≥1 trader lolos mesin edge |
| SL maksimum yang boleh dipilih mesin edge | **35 %** (`pt.slMaksPct`) |

**Live MATI sampai gerbang terbuka — tidak ada pengecualian manual.** Setelah rekonsiliasi paper 17 Sep,
**tidak ada varian berbasis alert yang memenuhi syarat** → gerbang menutup sendiri.

### 7.2 Gerbang live v2 (saringan tambahan sebelum beli) — **TERSEDIA**, `aktif: false`

Setiap penolakan dicatat ke `gerbang_bayangan` (posisi paper tetap jalan → hasil "seandainya dibeli" terukur).
Dikalibrasi dari **105 posisi live nyata**: MC alert <$100k **+$216** (61 % menang), $100–300k −$27; beli
trader $1–3k **+$112**, ≥$3k **−$123**; harga >1,4× harga trader **rugi bersih**.

Parameter: `ukuranTraderMinUsd 450`, `kelipatanBeliLanjutanMaks 1,5`, `skorRugMaks 55`,
`mcapMaksChainUsd {solana 500k, robinhood 500k, bsc 250k}`, `liqMinChainUsd {solana 15k, robinhood 10k, bsc 10k}`,
`umurMaksJamChain {solana 24, robinhood 24}`, daftar hijau/merah per chain.

### 7.3 Rem — **TERSEDIA**

| Rem | Nilai baku |
|---|---|
| Maks posisi live per chain | 4 (solana/robinhood/bsc) |
| Maks beli per jam per chain | 4 |
| Maks beli per token per hari | 1 |
| Rugi harian per chain | **$12** → beli chain itu berhenti sampai besok |
| Rugi 7 hari per chain | **$24** → chain dikeluarkan dari `chains`, **kembali paper, perlu dinyalakan manusia** |
| Sizing live | 25 % saldo wallet, min $6 |
| `/stop_darurat`, `/stop_gmgn` | Manual |

Hanya posisi yang **dibuka sesudah** `remSejakMs` yang dihitung (riwayat lama tidak memicu rem).

---

## 8. Backtest: `lib-bt.ts`

### 8.1 Apa yang ada — **DIUJI BEKERJA**

`src2/alat/lib-bt.ts`: `loadAlerts`, `loadJalur`, `indeksMasuk`, `simulasi`/`simulasiLengkap`,
`ujiKeluarga(titik, {modal, jeda, kini, hari})`, `evaluasi`, `GRID_EXIT`, `ringkasEv`.
Contoh: `src2/alat/bt-contoh.ts`. Jalankan: `BT_DB=<path> npx tsx src2/alat/bt-<keluarga>.ts`.

**Model biaya (nyata, bukan perkiraan):**
- Solana: pool 1,25 % + GMGN 1 % per sisi + slippage 1,5 %/sisi + tetap ≈ **$0,21/tx** → **±9 % per putaran
  pada $40**. Robinhood mirip.
- Arc: fee pool (0,05–60 %, **dinamis**) + gas **$0,004**. **Jangan memindahkan angka fixed fee Solana ke Arc.**
- Pada $8: biaya tetap ≈ **10 %/posisi**.

**Aturan lolos `evaluasi`:** tanpa-posisi-terbaik > 0 · dua paruh waktu > 0 (n ≥8 tiap paruh) · ≥3/4 exit
tetangga > 0 · satu hari ≤60 % untung · n ≥30 · masuk = snapshot pertama ≥ sinyal + 45 dtk · SL diisi di harga
terburuk · posisi berjalur data putus dibuang · kontrol acak = masuk acak **60 mnt SESUDAH** sinyal.

### 8.2 Cacat yang sedang diperbaiki (riset S) — **kritis untuk Astra**

Lima probe Astra, **semua diterima**, ditugaskan ke pelaksana riset S:

1. **Jual mundur sebelum gap** → kebijakan unresolved: PnL terverifikasi / unresolved / stres −100 % dilaporkan
   terpisah.
2. **`indeksMasuk` menuntut ≥3 snapshot** → ledger **semua** sinyal (masuk / tanpa_quote / data_hilang /
   unresolved) dengan denominator = semua sinyal.
3. **Tanpa TTL entry** → TTL 120 dtk.
4. **Cache rentang** → presisi + ukur dampaknya.
5. **Fee TP 100 %** → TP 100 % berhenti menagih fee.

Ditambah: mesin replay **satu rekening $40** (`src2/alat/lib-portofolio.ts` — sizing produksi 25 % saldo,
min $6, 1 posisi/chain, cadangan gas, `skipped_capital`, MDD dari kurva ekuitas), probe Astra di-port jadi
uji regresi `src2/alat/uji-lib-bt.ts`, kebijakan sama diterapkan ke `rekonPaper.ts`.

**SAMPAI `hasil-s.md` KELUAR, SEMUA ANGKA LOLOS A–R DIANGGAP BELUM SAH.**

### 8.3 Cacat lain yang ditemukan agen riset (lib sengaja dibekukan, belum dikerjakan)

- `nToken` (token unik) belum ada di `Evaluasi` → `n` menipu (rugdalio 58 posisi / **10 token**, 71 % untung
  dari satu token ALLINU).
- Uji ulang pada jeda **120 dtk wajib** — satu-satunya uji yang membunuh mayoritas kandidat palsu.
- `hariTerbesarPct` dihitung terhadap jumlah hari untung, seharusnya terhadap **NET**.
- `tengah` dihitung `kini − hari/2`, bukan dari rentang titik sebenarnya.
- `jendelaJam` diam-diam menetapkan lama tahan maksimum; belum dilaporkan.
- `GRID_EXIT` berisi **36** exit (dokumentasi bilang 24); `sl: null` tanpa `slStruktur` = **SL −30 % tersembunyi**;
  `tanpaFee` sebenarnya tanpa fee **dan** tanpa slippage; `tetanggaDari` dinilai pakai `total`, bukan `tanpaTerbaik`.

### 8.4 Dua bug lain yang berdampak di luar backtest

1. **`hargaPada` mengambil snapshot TERBARU dalam toleransi ±90 dtk, bukan TERDEKAT** → harga saat trade bisa
   terambil **90 dtk SESUDAH** trade (look-ahead kecil yang menguntungkan sinyal pendeteksi pucuk). Sebelum
   diperbaiki: kerumunan Dumb terlihat 45,6 % vs basis 17 %; sesudah: 19,7 % vs 16,0 % dan **kalah acak**.
   **Curigai pola "cari harga terdekat dalam toleransi" di alat lain.**
2. **`runSqlScript` memecah migrasi pada `;` di akhir baris** — termasuk `;` di akhir baris **komentar** →
   bot gagal start (kejadian nyata, bot mati 9 menit). Sudah diperbaiki; **larangan baru: jangan ada `;` di
   akhir baris komentar migrasi.**

---

## 9. Dataset backtest 15 hari (`bt-data.db`)

| | |
|---|---|
| Lokasi | Scratchpad sesi (di luar repo). Minta path ke saya bila perlu. |
| Rentang | Ekspor 15 hari dari server (16–17 Sep 2026). **KINI = 2026-09-16 17:42 UTC** — jangan pakai `Date.now()`, pakai `MAX(pada)` di `kol_alert`. |
| Sifat | **HANYA BACA** |

**Tabel:**

| Tabel | Isi | Cakupan waktu nyata |
|---|---|---|
| `kol_alert` | pada, handle, arah, chain, ca, size_usd, harga, mcap_usd, umur_menit, perilaku_json | **15 hari**, 7.792 alert |
| `tokens` | id, chain, address, pair_created_at, first_seen_at, … | 15 hari |
| `token_snapshots` | token_id, ts, price_usd, mcap_usd, liquidity_usd, vol24h_usd, holder_count | **±60–70 dtk** untuk token ber-alert |
| `mikro_token` | per menit: harga, liq_usd, holders, beli_usd, jual_usd, n_beli, n_jual | token panas saja |
| `wb_tape` | ts_ms, wallet, handle, token_address, side, usd (Solana) | **padat baru sejak 14 Sep (2,6 hari)** |
| `rh_tape` | ts_ms, wallet, handle, token, side, usd, **price**, mcap (Robinhood) | 15 hari |
| `caller_post` | posting grup alpha | **hanya 6,28 hari (10–16 Sep)** ⚠ |
| `fomo_wallet` | wallet ↔ handle | — |
| `positions` + kv `varian_posisi_*` | posisi paper kita | 15 hari |
| kv `trader_inti` | daftar trader inti | — |
| `arc_pool` (**`fee_ppm`!**), `arc_pool_5m`, `arc_trader` | Arc | **jalur harga hanya 1 j 50 mnt** ⚠ |
| `skor_rug` | skor rug per token | — |

**Bias data yang berlaku untuk semua klaim di repo ini** (dari `SINTESIS.md`):

1. **Liputan jalur harga tidak penuh** — hanya **63–80 %** alert punya snapshot; titik tanpa snapshot dibuang
   diam-diam oleh `indeksMasuk`, padahal di live posisi tetap dibuka.
2. **Jendela sumber ≠ jendela uji** — memakai `hari = 14` untuk `caller_post` (6,3 hari) membuat seluruh sampel
   jatuh di paruh 2 → **uji pecah-waktu jadi palsu**.
3. **Exit "data putus" & "akhir data" adalah aturan pengukuran, bukan aturan dagang.** Di E3 menyumbang
   **+$2.345 dari +$3.066**. Pada jendela 24 jam bisa **138–943 %** dari net → "+$10.474 untuk semua alert KOL
   Solana dengan trailing 70 %" sebetulnya **−$3.950**.
4. **`n` = jumlah posisi, bukan token unik.**
5. **Konfluensi KOL = sinyal negatif**, bukan konfirmasi.
6. **Fee mendominasi edge tipis.**

---

## 10. Kolektor baru (17 Sep) — semua PENGUMPUL MURNI

Tidak satu pun membuka posisi. Ditulis supaya Astra tahu data apa yang akan tersedia dalam beberapa hari.

| Job | Interval | Tabel | Isi | Status |
|---|---|---|---|---|
| `dex-trending` | **15 mnt** | `dex_trending` (mig. 057) | Halaman depan DexScreener + trending Gecko, 5 chain, ≤20 cek keamanan/tick, simpan 120 hari | **TERSEDIA**, aktif; baru ±1 hari data |
| `wallet-fitur` | **10 mnt** | `wallet_trade_fitur`, `wallet_skor` (mig. 062) | Fitur tiap beli dari tape yang **sudah** masuk + `token_snapshots` + zona support; skor Dumb/Smart walk-forward. Tanpa API baru. ≤300/tick | **TERSEDIA**, aktif; go/no-go **7 hari** (`RANCANGAN-DUMB-MONEY.md` §9) |
| `arc-swap` | **60 dtk** | `arc_swap` (mig. 064) | Initialize + ModifyLiquidity + Swap V4 Arc mentah, ≤2.400 blok/tick, jeda RPC 400 ms, simpan 120 jam | **TERSEDIA**; riset N butuh **≥72 jam** |
| `cepat-wallet` | **60 dtk** | `cepat_deteksi` (mig. 059) | WS Helius `logsSubscribe` ≤50 wallet KOL Solana; mengisi `waktu_alert`/`harga_alert`/`harga_45s` | **TERSEDIA**; jawaban 3–5 hari |
| `x-sebut` | **5 mnt** | `x_sebut` (mig. 061) | RSS Nitter ≤30 handle, tweet ≤24 jam, simpan 60 hari | **TERSEDIA**, `aktif: false` — direktur yang menyalakan |
| `semesta30` | **10 mnt** | `semesta30` (mig. 060) + kv `semesta30_terkini` | ≤30 token yang benar-benar diperhatikan pasar. Skor atensi 24 j dari sumber yang **sudah ada**; saringan keras umur ≤48 j, liq ≥$15k, MC $30k–$10 jt, skor rug ≤55, bukan honeypot/copycat, pajak ≤5 %, fee pool Arc ≤3 % | **DIUJI BEKERJA**: produksi 531 kandidat → 30 anggota, 5 masuk/5 keluar per tick |
| `skor-rug` | 5 mnt | `skor_rug` (mig. 052) | Skor rug token baru + label 24 jam | **TERSEDIA** |
| `absorpsi` | config | — | Kartu saat harga tertahan padahal jual banyak; snapshot per menit token ber-alert 24 jam | **TERSEDIA**, belum dibacktest sebagai pemicu |
| `arc-mikro` | **45 dtk** | — | Kartu Arc: MC ≤$8k, umur <40 mnt, tidak rug, ada wallet kelas A/B. Anti-rug terukur: fee >3 % / tak diketahui, 0 jual sukses (honeypot), liq <$300, holder non-pool >30 %, deployer ≥3 token/7 hari. Kelas wallet server: **44 A, 108 B**. Rem 12 kartu/jam, 3 pool/tick ≈ 0,6 RPC/dtk | **TERSEDIA** (17 Sep) |
| `arc-radar` | 60 dtk | `arc_pool`, `arc_pool_5m` (mig. 055/056) | Semua swap V4 + V3 + V2, ember 5 mnt, backfill 48 jam, kartu RUNNER/RAMAI/eskalasi | **DIUJI BEKERJA** |

**Rapor pembanding Semesta 30 sudah hidup:** populasi alert KOL 7 hari = ≥1,5× **23 %**, ≥2× **14 %**,
≥3× **8 %**, median puncak **1,14×** (`/semesta hasil`).

---

## 11. Yang TIDAK kita punya — daftar jujur

Ini bagian yang paling berguna untuk Astra merancang eksperimen.

| Tidak ada | Akibat | Status |
|---|---|---|
| **Perekam harga pool per 5 dtk selama 120 dtk sesudah tiap alert** | Pertanyaan retest/latensi <60 dtk **tidak bisa dijawab**. Snapshot kita 60 dtk; bucket 10/30 dtk hanya terukur pada 8–11 % sinyal | **HANYA IDE** — prasyarat riset R lanjutan |
| **Harga token Solana per trade** | `wb_tape` hanya `amountNative` + usd | Tidak ada sumber gratis yang ditemukan |
| **Kedalaman quote beli/jual per ukuran (quote curve)** | Tidak bisa menghitung dampak harga $4/$8/$12/$20/$40 secara empiris | **HANYA IDE** (riset V ditugaskan) |
| **Tape per-swap Arc per wallet** | `arc_trader` **agregat per jendela**, bukan per-swap → riset Q tidak bisa menguji Arc | Perlu kolektor baru |
| **GoPlus untuk Robinhood & Arc** | Audit kontrak RH hanya lewat GMGN; Arc tidak ada sama sekali | **PERLU AKSES** (tidak ada penyedia) |
| **Token info/security GMGN untuk Arc** | Kosong | **PERLU AKSES** |
| **DexScreener untuk Arc** | Belum mengindeks | Menunggu |
| **Deteksi "bot menjaga range" dari bentuk candle per detik** | Pemilik bisa melihatnya dengan mata; sistem hanya punya proksi statistik | **HANYA IDE**, permintaan terbuka sejak 8 Sep |
| **Label alamat Bitquery untuk Robinhood** | Tidak tersedia di chain itu | — |
| **`token_holders` Bitquery untuk Solana** | Tidak tersedia | — |
| **Alchemy** | Kuota bulanan habis 6 Sep | **PERLU AKSES** |
| **Bitquery free credits** | Habis | **PERLU AKSES** |
| **WindVane (`wind.jokkimon.club`)** | Diminta pemilik 8 Sep | **HANYA IDE** |
| **Varian GA (graduation launchpad Arc)** | Direncanakan 15 Sep | **HANYA IDE** |
| **Jalur eksekusi live Arc** | Desimal USDC 6 vs 18, saldo native, rekonsiliasi — belum diuji | **PERLU** satu beli kecil manual-terkontrol sebelum `chains += arc` |
| **FW terpilih** (whitelist fibs dkk) | Disetujui pemilik 12 Sep | **HANYA IDE** |
| **Klan Fomo** | Skrip `klan-fomo.cjs` ada, tidak pernah masuk riset formal | **HANYA IDE** |
| **Sapu runner ke belakang** (GMGN top trader + Helius) untuk wallet "SS" | Diminta 11 Sep | **HANYA IDE** |
| Connector Blockscout / Dune / crypto.com | Disebut di artikel pemilik | **HANYA IDE** |

---

## 12. Aturan kuota & keamanan yang mengikat

Astra perlu tahu ini sebelum mengusulkan eksperimen yang mahal.

1. **Riset on-chain berat butuh izin pemilik.** Riset `eth_getLogs` saya menghabiskan jatah bulanan Alchemy
   dalam satu hari (6 Sep). Batasi ≤ beberapa ratus panggilan; pakai cache.
2. **Bitquery berbasis poin, free credits habis.** Panggilan kecil per kasus boleh; riset massal minta izin.
3. **GMGN memakai bobot, bukan hitungan permintaan.** Pernah kena ban IP. Kunci data & kunci dagang berbagi
   jatah per IP.
4. **GeckoTerminal 429 sangat sering** (±450/jam dari server) walau kita di 15 req/menit.
5. **Kuota model Fable milik pemilik terbatas** — ia berkali-kali mengingatkan ("fable sisa 5 persen ini",
   16 Sep). Pekerjaan berat diserahkan ke agen Opus.
6. **Saya tidak boleh:** membuat akun, memasukkan password/OTP, memasang ekstensi browser (fomoguard,
   fomosignal, fomotags), atau memicu trade sungguhan. Eksekusi live dilakukan bot dengan pagar
   (gerbang + rem), atau manual oleh pemilik.
7. **Satu instance bot saja** (satu token Telegram, satu kunci GMGN). Jangan menjalankan bot di laptop
   bersamaan dengan server.
8. **Wajib setelah mengedit `index.html`:** `uji-dashboard` / `node --check`.
9. **Wajib untuk penulis migrasi:** jangan ada `;` di akhir baris komentar.

---

## 13. Ringkasan satu halaman

**Yang benar-benar terbukti bekerja sebagai sumber:** copyfomo (alert KOL, 3 dtk), grup alpha fomomulti
(`caller_post`, 6,3 hari), `rh_tape` (harga per detik Robinhood), `wb_tape` (waktu = blockTime), fomoscan
(alamat wallet terverifikasi), GMGN (data + dagang), DexScreener (harga cepat, tapi bisa rusak),
GeckoTerminal (satu-satunya harga Arc), RPC Arc (`getLogs`, batas keras), Helius WS (pengukur).

**Yang terbukti tidak memberi edge:** ikut alert KOL umum, konfluensi KOL, tape wallet, struktur on-chain
sesudah atensi, exit asimetris, scalping (dua definisi), skor Dumb/Smart per wallet, menunggu retest.

**Yang masih hidup:** AP (post pertama grup alpha) — menunggu simulator S. Sel Arc pool-lahir (riset N) —
menunggu ≥72 jam data + audit 30 pool. Retest bagian F (desain Astra) — positif per pemicu tetapi informasi
tidak bertahan 60 dtk; RT paper saja.

**Hambatan terbesar, urut:**
1. Simulator belum jujur → semua angka A–R belum sah (riset S sedang berjalan).
2. Resolusi harga 60 dtk → semua klaim sub-menit adalah indikasi, bukan bukti.
3. `caller_post` 6,3 hari & `arc_pool_5m` 1,8 jam → uji pecah-waktu untuk dua kandidat terkuat rapuh.
4. Lantai biaya ±9 %/putaran pada $40 → edge tipis apa pun mati di ongkos.
5. Narasi/thesis — hipotesis utama pemilik — **belum pernah diuji sama sekali** karena X baru masuk 17 Sep.
