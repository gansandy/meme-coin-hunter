# Sumber China untuk BSC — riset aman (10 Sep 2026)

Riset tiga situs pemantau trader fomo.family yang populer di komunitas China, dikerjakan **hanya dengan curl**
terisolasi: tidak ada JavaScript situs yang dijalankan, tidak ada yang diunduh/dipasang, tidak ada login, tidak ada
data yang dimasukkan. Bundle JS diambil dengan curl lalu di-grep untuk pola endpoint. Setiap endpoint JSON dicoba
**satu kali** (GET) untuk memastikan bentuk respons.

| Situs | Isi | Bisa dibaca tanpa login? | Nilai untuk BSC | Dipakai kolektor |
|---|---|---|---|---|
| 985monitor.xyz | Agregator alert X/TG/fomo.family/pump + papan PnL fomo.family + feed event beli/jual (cermin 听风) | **Ya** (file JSON statis + sebagian `/api/*`) | Feed event BSC dengan `txHash`; papan PnL (handle saja) | Ya |
| wind.jokkimon.club (听风) | SPA React "semua platform, detik ke telinga": feed fomo.family, tesis, chase | **Tidak** — semua `/api/fomo/*` & `/api/chase/*` = 401 `login_required` (OAuth Telegram/Google) | Feednya dicerminkan publik oleh 985monitor (`feedType: wind_*`) | Tidak (lewat 985) |
| robinhoodtrenches.com → rhtrenches.com | Tape baca-saja beli/jual trader fomo.family di **Robinhood chain** + PnL per trader + **alamat wallet** | **Ya** (`/api/*`, `wss /ws`) | Tidak ada data BSC, tetapi 147 pasangan handle→alamat EVM = **kandidat wallet BSC** (alamat fomo.family sama di semua chain EVM) | Ya |

Kesimpulan singkat: **tidak ada satu pun yang memberi "wallet leaderboard BSC" langsung.** Yang paling berguna:
(1) feed event 985monitor — beli BSC trader fomo.family lengkap dengan `txHash`, lebih lengkap dan lebih cepat daripada
alert copyfomo (tanpa ambang $250); (2) daftar trader rhtrenches — 147 handle→alamat, 29 di antaranya sudah ada di
`fomo_wallet` produksi dengan handle **persis sama, 0 konflik**, 118 sisanya kandidat baru (termasuk `loganlim_x`,
128 alert BSC / $1,86 jt dalam 7 hari, yang wallet BSC-nya belum ditemukan FW).

---

## 1. 985monitor.xyz

**Apa isinya.** Halaman `/` = terminal feed multi-sumber (X, Binance Square, Truth Social, berita, TG, fomo.family,
pump.fun, OKX board, flap). `/fomo/` = "FOMO 实盘榜单": papan PnL fomo.family 24h/7d/30d/all, aliansi, "yang sama-sama
diikuti". `/wallet/` = "链上钱包控制台": konsol wallet pengguna sendiri (menempelkan alamat, tracker per alamat via
`POST /wallet-nft-api/tracker/bsc`, bahkan jalur **trade** `/wallet-nft-api/trade/bsc|base|okx`) — **bukan leaderboard,
jangan dipakai**. Penulis @Unipioneer; ada channel TG `xuecall`. Di balik Cloudflare (CGK edge), `Cache-Control:
no-store`. Bundle `app.js` 1,15 MB tanpa minifikasi (mudah dibaca).

**Endpoint publik yang ditemukan** (semua GET, tanpa header khusus, tanpa token; diuji 10 Sep 2026 04:27 UTC):

| Endpoint | Ukuran | Isi | Catatan |
|---|---|---|---|
| `GET /fomo-leaderboards.json?t=<ms>` | 120 KB | `{updatedAt, boards:{24h,7d,30d,all:[{rank,uid,handle,name,avatar,followers,numTrades,volume,pnl}×30]}, commonFollowing:[10], alliances:[15 × {rank,id,name,pnl,memberCount,members:[{uid,handle,followers,pnl,role}]}]}` | **Tanpa wallet.** `updatedAt` = 7 Sep 15:26 UTC saat diuji (basi ±2,5 hari) |
| `GET /fomo-events.json?t=<ms>` | 914 KB | `{ok, updatedAt, count:800, windWs:1, events:[…]}` — 800 event terakhir (±1,5 jam) | Sumber utama. Lihat contoh di bawah |
| `GET /fomo-watch-status.json` | 62 KB | daftar handle fomo.family yang dipantau + status | — |
| `GET /api/fomo-watch/catalog` | 377 KB | 1.435 profil fomo.family `{handle,name,userId,followers,desc,pnl,…}` | tanpa wallet |
| `GET /api/fomo-watch/profile?handle=<h>` | 11 KB | `{profile, wallets:{evm:[],sol:[]}, profitSnapshot:{items:[{tokenAddress,networkId,profitUsd,…}]}}` | field `wallets` ada tetapi **kosong** untuk handle yang dicoba |
| `GET /api/crowd-entry-alerts?scope=all&minutes=5&people=3&minUsd=10&mode=buy` | 4–35 KB | "集中建仓" = beberapa orang beli token yang sama dalam N menit; `groups[{token,chain,members[{account,platform,name,usd,tx}]}]` | Saat diuji **hanya Solana** (pump.fun + fomo) |
| `GET /api/monitor-health`, `/api/site-config`, `/api/alerts` | kecil | kesehatan kolektor mereka, konfigurasi, banner | — |
| `POST /api/events-stream-ticket` → SSE | — | tiket baca-saja untuk stream event langsung (perlu identitas pengguna `X-User-Id`/`X-User-Token`) | **Tidak dicoba** (POST/identitas) |
| `/x-badges.json` (1 MB), `/frontrun-labels.json`, `/tg-events.json`, `/fac-events.json`, `/flap-alpha-events.json` | — | label akun X, event TG/flap | tidak relevan BSC |

Tidak ada header rate limit; file statis dilayani Cloudflare. Kolektor kita menarik 2 file per 10 menit (bucket
`985monitor.xyz` 1 permintaan / 10 dtk di `util/http.ts`).

**Contoh event (dipangkas)** — beli BSC:

```json
{"key":"fomo::wind::fh::0x1789…8588","eventType":"FOMO_BUY","feedType":"wind_fh","handle":"maxwin",
 "followers":9327,"side":"BUY","usd":14,"amount":2339.87,"tokenAddress":"0xf40592daacb3e5abf358789f5688c0b4f64d7777",
 "networkId":56,"chainName":"BNB","symbol":"FLORK","marketCap":5982648,"priceUsd":0.00598,"vol24h":3700554,
 "pairCreatedAt":1787951621000,"ts":1789014353000,"receivedAt":1789014364172,"via":"听风","windLane":"fh",
 "windLatencyMs":615,"windStatus":"success","txHash":"0xf6e17ee5…d708","txUrl":"https://bscscan.com/tx/…",
 "chainConfirmed":true,"windPos":{"seq":"add","pct":null,"closed":false}}
```

Distribusi 800 event saat diuji: Robinhood 269 (34 %), Solana 357, **BSC 158 (20 %)**, Base 8, Hyperliquid 4.
Jenis: `FOMO_BUY` 387, `FOMO_SELL` 325, `FOMO_THESIS` 72 (tesis/narasi trader, teks bebas), `FOMO_TRANSFER_IN` 2,
`FOMO_CASH`/`FOMO_REFUND` 14. `feedType` `wind_fh/oc/ws/x/th` = jalur di 听风; `chain_buy/chain_transfer_in` =
deteksi on-chain 985 sendiri. Semua 67 beli BSC punya `txHash`. Latensi: `windLatencyMs` median 1,5 dtk;
`receivedAt − ts` median 15 dtk, p90 35 dtk (lebih cepat dari alert copyfomo yang biasanya 1–3 menit).

**Kualitas untuk BSC.** Wallet leaderboard: **tidak** (hanya handle/uid). CA call: **ya** — beli/jual/tesis per trader
per CA, semua ukuran (copyfomo hanya ≥$250). Narasi: **ya** — `FOMO_THESIS` berisi tesis trader (contoh `navi9000x`
tentang `memestock` & kontes meme Binance). Contoh 1,5 jam pertama: `搞钱小狗` 15 beli / 5 trader / $7,5 k;
`VP` 13 / 4 / $7,1 k; `4Stock` 9 beli 1 trader $44,8 k.

**Risiko / apa yang dimuat.** Service worker (`/sw.js`), `localStorage` (preferensi), heartbeat online
(`/api/online/beat` tiap 15 dtk lewat `<img>`), `navigator.sendBeacon` (laporan error klien), akses `window.ethereum`/
`window.solana`/Phantom/MetaMask untuk fitur login-wallet (opsional, tidak dipanggil tanpa klik). Tidak ada Google
Analytics/Sentry/fingerprint. **`/wallet/` adalah konsol dagang** — jangan pernah menempelkan alamat/kunci di sana.
Bagi kolektor kita tidak ada risiko: hanya membaca dua file JSON.

## 2. wind.jokkimon.club (听风 · 全平台风声，秒级入耳)

**Apa isinya.** SPA React 3,8 MB (13 `<script>` inline, `/static/support.js`, `/static/adapter.js`), PWA. Sumber asli
feed fomo.family (jalur `fh/oc/ws/x/th`) yang dicerminkan 985monitor; menu "vane" (风向标): trending, ranks, home,
daily; "chase" (追单): akun, token_trades, suggest; tesis; push TG/Bark. Penulis @JokkiBTC (channel `jokkicall`).
CSP ketat (`connect-src 'self'`, `frame-src oauth.telegram.org`), `x-wind-front: nginx` di balik Cloudflare.

**Endpoint yang ditemukan** (pola `this.vaneFetch('/api/…')` dan `fetch('/api/…')`):
`/api/fomo/ranks`, `/api/fomo/trending?limit=50`, `/api/fomo/home`, `/api/fomo/daily?date=YYYY-MM-DD`,
`/api/fomo/ca?ca=`, `/api/fomo/ca_theses`, `/api/fomo/translate`, `/api/chase/accounts_index`, `/api/chase/account?key=`,
`/api/chase/token_trades?ca=&limit=20`, `/api/chase/search?q=`, `/api/chase/suggest`, `/api/chase/post?seq=`,
`/api/thesis`, `/api/profile?handle=`, `/api/me`, `/api/status/me`, `/api/settings`, `/api/tgpush/*`, `/api/pro_movers/cfg`,
`/api/client/log`, `/api/auth/google/start`, widget `telegram-login`.

**Hasil uji (1 GET tiap endpoint):** `/api/fomo/ranks`, `trending`, `home`, `daily`, `chase/accounts_index` → **401
`{"detail":{"error":"login_required"}}`**; `/api/me` → `{"user":null}`; `/api/status/me` → `{"ann":[]}`. Transport
feed langsung tidak terlihat di bundle (kemungkinan dimuat setelah login). Tidak ditemukan literal `wss://`.

**Kualitas untuk BSC:** tidak bisa dinilai tanpa login; isi feednya sudah tersedia di 985monitor (`via: "听风"`).
**Risiko:** login OAuth Telegram/Google (kita tidak login), `navigator.sendBeacon` + `wtClientBeacon` (telemetri
klien, dengan redaksi token), akses `window.ethereum`/`window.solana` (fitur wallet), `Notification.requestPermission`,
konstruktor fungsi dinamis di `support.js` (mesin template runtime — kode dari string). Tidak ada tracker pihak
ketiga. **Keputusan: jangan buat akun** — tidak ada data yang tidak bisa didapat dari 985monitor.

## 3. robinhoodtrenches.com → rhtrenches.com

**Apa isinya.** 301 ke `https://rhtrenches.com/` (server Caddy, bukan Cloudflare). "Unofficial, read-only public
tape of buys and sells by top fomo.family traders on robinhood chain"; menyatakan tidak pernah meminta wallet/kunci/
login. Penulis @Degenerate_DeFi. Satu `app.js` 51 KB tanpa minifikasi; hanya font Google sebagai pihak ketiga;
`localStorage` 2× (preferensi); **tidak ada tracker, beacon, akses wallet, eval**. Label "unsafe link" dari X kemungkinan
karena domain baru + kata "robinhood" (merek) + redirect lintas domain — dari sisi konten tidak ditemukan yang berbahaya.
Tetap: hanya baca JSON, jangan klik tautan keluar dari situs itu.

**Endpoint** (`GET /api<path>?window=1h|24h|7d|30d|all&stocks=true|false`, cache 2–20 dtk, tanpa token):

| Endpoint | Isi (dipangkas) |
|---|---|
| `/api/status` | `{"chain":"robinhood","chain_id":4663,"wallets":147,"trades":54506,"lag_seconds":0.1,"provider":"QuickNode","viewers":479,…}` |
| `/api/traders?window=7d&stocks=false` (84 KB) | `[{"address":"0x0a6e…119e","handle":"unipcs","followers":514576,"volume":187853,"fills":26,"buys":26,"sells":0,"realized_pnl":-3.06,"unrealized_pnl":104877,"net_pnl":104874,"win_rate":0,"state":"draining","active":true},…]` — 147 baris, semua beralamat |
| `/api/tape?limit=400&stocks=true` | fill per tx: `{"id","ts","tx","side","usd","amount","price","wallet","handle","token","symbol","mark","liquidity","mcap","pair_url","funding":"self","payer":"<alamat Solana>","flags":[]}` |
| `/api/tokens`, `/api/flow`, `/api/radar?minutes=120`, `/api/closed`, `/api/overview` | agregat per token (pembeli, usd_in/out, `honeypot`, `drained`), urutan lead→followers dengan `lag_seconds`, token segar, posisi tertutup dengan PnL |
| `/api/labels?stocks=true` | `{"<fill id>":["not a real buy (planted)","few sellers",…]}` — penanda beli palsu/planted/airdrop |
| `wss://rhtrenches.com/ws` | pesan `{type:"fills"|"labels"|"hello"}`; klien mengirim `p` tiap 20 dtk; fallback polling `/api/tape` tiap 5 dtk |

**Kualitas untuk BSC:** tidak ada data BSC. Nilainya adalah **peta handle → alamat EVM** (fomo.family memakai satu
smart-account EVM untuk Base/BSC/Robinhood; dibuktikan: `unipcs` 0x0a6e…119e di rhtrenches = `fomo_wallet` base;
29/29 wallet rhtrenches yang sudah ada di `fomo_wallet` produksi cocok handle-nya). Juga label `planted`/`honeypot`/
`drained` yang bisa dibandingkan dengan `fw-verifikasi-beli` kita.

---

## 4. Kolektor pasif `src2/collectors/monitor985.ts`

Tabel baru `sumber_china` (migrasi `022_sumber_china.sql`):
`(id, sumber, jenis, chain, handle, wallet, ca, skor, peringkat, kunci UNIQUE, json_mentah, pada, dicatat)`.

| sumber | jenis | chain | handle | wallet | ca | skor | peringkat | kunci |
|---|---|---|---|---|---|---|---|---|
| 985monitor | leaderboard | NULL | ✓ | — | — | pnl USD | rank | `985:lb:<papan>:<handle>:<updatedAt>` |
| 985monitor | alliance | NULL | ✓ | — | — | pnl anggota | rank aliansi | `985:al:<id>:<handle>:<updatedAt>` |
| 985monitor | event | bsc/robinhood (config) | ✓ | — | token | usd | — | `985:ev:<key sumber>` |
| rhtrenches | trader | robinhood | ✓ | ✓ | — | net_pnl | urutan papan | `rh:trader:<wallet>:<jendela>:<hari>` (1 potret/hari) |

Job `sumber-china` di `src2/index.ts` (interval `sumberChina.intervalMenit`), hanya jalan bila `sumberChina.aktif`.
Tiap putaran maksimal 3 GET (leaderboard 120 KB, events 0,9 MB, traders 84 KB); `INSERT OR IGNORE` → tidak ada
duplikat. Tidak ada RPC, tidak ada keputusan beli/jual, tidak ada notifikasi.

**Config (`config/config.json`, semua opsional — default di zod):**

```json
"sumberChina": { "aktif": false, "intervalMenit": 10, "chains": ["bsc", "robinhood"],
                 "leaderboard": true, "events": true, "rhtrenches": true, "jendelaRh": "7d", "maksEventPerTick": 800 }
```

**Menyalakan di server:** set `sumberChina.aktif: true` lalu restart bot (migrasi 022 otomatis). Mematikan salah satu
umpan: `leaderboard/events/rhtrenches: false`. Menambah Solana/Base: tambah ke `chains` (hanya event; volume Solana
±45 % feed).

**Uji lokal (bukan di server):** `npx tsx src2/alat/uji-sumber-china.ts` (3 GET, tulis ke `data/hunter.db` lokal),
`--tanpa-tarik` untuk hanya membaca. Hasil 10 Sep 2026 11:38 WIB: 11,4 dtk, baris baru
`{"leaderboard":397,"events":427,"trader":147,"gagal":[]}` — event bsc 150, robinhood 277.

## 5. Menghubungkan ke FW / wallet_watch — hanya sebagai KANDIDAT

Aturan yang berlaku (memori `fomoscan-wallet-resmi`, `fw-verifikasi-beli`): wallet FW hanya dipercaya bila
fomoscan-terverifikasi atau ≥2 bukti struk beli on-chain yang cocok dengan alert. Sumber China **tidak** memenuhi itu,
jadi tidak ada yang otomatis masuk `fomo_wallet`/`wallet_watch`. Yang disediakan:

1. `daftarKandidatWallet(minFills)` di `monitor985.ts` — potret terbaru trader rhtrenches (handle, wallet, net_pnl,
   fills, followers) + daftar `chain:handle` yang sudah ada di `fomo_wallet` untuk wallet itu. Dicetak oleh skrip uji.
   Di produksi ini akan menunjukkan 29 wallet yang sudah dikenal dan ±118 kandidat baru.
2. **Cara memasukkan kandidat (manual/semi-otomatis, usulan):** untuk kandidat dengan handle yang juga muncul di
   `kol_alert` chain bsc (mis. `loganlim_x`, `change`, `ResellCalendar`), tunggu alert copyfomo BSC berikutnya untuk
   handle itu, lalu `walletFomoTrader` memeriksa **hanya alamat kandidat** (bukan seluruh blok): ada struk beli token
   alert dari alamat itu 0–3 menit sebelum alert → `catatWalletFomo(handle,'bsc',wallet,{…,verifikasi:'onchain',
   tags:['kandidat:rhtrenches']})`. Dua bukti begitu = lolos `walletFomoTerpercaya` seperti biasa. Ini menghemat
   `eth_getLogs` (pencarian jadi terarah) — belum diimplementasikan, menunggu keputusan koordinator.
3. **Feed event 985 sebagai bukti tambahan:** event `buy` BSC punya `txHash`. Satu `eth_getTransactionByHash` per
   tx (bukan `getLogs`) memberi `from`/`to` → cocokkan dengan kandidat. Volume ±45 beli BSC/jam → ±45 panggilan
   RPC/jam bila semua diperiksa; **belum diimplementasikan** karena aturan hemat RPC; bila disetujui, batasi ke
   handle yang belum punya wallet BSC di `fomo_wallet`.
4. Jangan memasukkan kandidat ke `wallet_watch` (gaya AUTO) tanpa langkah 2 — `wallet_watch` BSC memicu varian
   paper; kandidat rhtrenches dengan `net_pnl` negatif besar (`change` −$495 k, `loganlim_x` −$381 k di 7d) justru
   bukti bahwa "followers besar ≠ wallet bagus".
5. Leaderboard 985 (`jenis=leaderboard/alliance`) hanya untuk riset narasi/aliansi (mis. aliansi "Fantom Troupe":
   unipcs, rowdy — rowdy sudah diblokir 8 Sep); tidak ada wallet.

## 6. Risiko & batasan

- Situs perorangan tanpa SLA/rate limit tertulis; bentuk JSON bisa berubah kapan saja → kolektor menelan error per
  umpan dan mencatat `gagal[]`, tidak menghentikan job lain.
- `fomo-leaderboards.json` diperbarui jarang (2,5 hari basi saat diuji); `fomo-events.json` hanya ±1,5 jam terakhir →
  interval 10 menit cukup, jangan lebih lambat dari 60 menit bila ingin lengkap.
- Feed 985 = cermin 听风 = data fomo.family; kesalahan hulu (mis. `pendingChain`, `windStatus`) ikut terbawa. Selalu
  anggap `usd` dan `marketCap` indikatif.
- rhtrenches: tape berlabel `planted`/`gifted`/`airdropped` — jangan menghitung `fills` mentah sebagai aktivitas beli
  asli tanpa melihat `/api/labels`.
- Tidak ada yang dipakai untuk keputusan dagang. F/W/K/F4 tidak disentuh.
