# circletrenches.com (Arc) & bsctrenches.com (BSC) — riset pasif

Tanggal: 17 Sep 2026. Hanya-baca: tanpa login, tanpa connect wallet, tanpa unduhan berkas.
Situs sendiri menyatakan: "unofficial · read-only · not affiliated with Circle, Arc or fomo.family ·
this site never asks for a wallet, keys, a login or money · public on-chain data only".

## Ringkas

Keduanya **kembar persis rhtrenches.com** (penulis sama, @Degenerate_DeFi; stack Caddy + FastAPI +
QuickNode). Satu basis kode, tiga chain:

| situs | chain | chain_id | explorer | wallet terlacak | sumber | lag |
|---|---|---|---|---|---|---|
| rhtrenches.com | robinhood | 4663 | — | 147 | websocket | ~1 dtk |
| circletrenches.com | arc | 5042 | explorer.arc.io (blockscout) | 147 | websocket | 0,5 dtk (median blok→tape 1,2 dtk) |
| bsctrenches.com | bsc | 56 | bscscan | 147 | websocket | 0,5 dtk (median 1,0 dtk) |

`window.CHAIN` di HTML memberi seluruh konfigurasi chain; profil trader menunjuk
`https://fomo.family/profile/{handle}`.

**Temuan penting:** 147 alamat & 147 handle di circletrenches dan bsctrenches **identik** (irisan
147/147). Jadi wallet EVM seorang KOL fomo.family sama di Arc dan BSC — satu pemetaan
handle→alamat berlaku untuk kedua chain (dan kemungkinan Robinhood).

## Isi halaman (sama di kedua situs)

- **LIVE TAPE** — tiap buy/sell wallet terlacak saat mendarat. Kolom: time, side, token, size usd,
  price, mcap (DexScreener), tokens, trader (handle), followers, fomo profile, dexscreener, ca, tx.
  Filter: handle/token, min/max $, min mcap, buys/sells, mode "clean" (sembunyikan label peringatan:
  planted, gifted, airdropped, transferred, honeypot, drained, spam).
- **CLOSED TRADES** — satu baris per posisi flat→long→flat: paid in, got out, made, return, held, fills.
- **TRADERS (leaderboard)** — handle, followers, fills, volume, p/l realisasi, p/l bag terbuka, total
  p/l, win rate, closed, best/worst, **alamat EVM**, tautan explorer.
- Tab: **TOKENS BEING BOUGHT**, **WHO FOLLOWED WHO** (siapa mengikuti siapa), **FRESH POOLS** (radar).
- Tidak ada launchpad, tidak ada tombol trade, tidak ada login/connect wallet di mana pun.

## Endpoint (dari `/app.js`)

WebSocket: `wss://<host>/ws` (satu koneksi; pola sama seperti kolektor rhtrenches kita: hello/fills/labels, ping "p" tiap 20 dtk).

REST, semua `GET /api/<path>?<query>` tanpa kunci/auth:
`/status`, `/tape?limit=&stocks=`, `/closed?limit=`, `/traders`, `/tokens?limit=`, `/flow?limit=`,
`/radar?minutes=&limit=`, `/labels`, `/overview`. Jendela waktu dipakai halaman: 1h/24h/7d/30d/all.
Tidak ada header rate-limit; `robots.txt` 404 (backend FastAPI). HEAD tidak dilayani. Port 443 kadang
lambat/timeout dari laptop — perlu retry (2–3 percobaan), bukan blokir.

## Uji permintaan (jeda >= 2 dtk antar permintaan)

`GET https://circletrenches.com/api/status`
```json
{"ok": true, "chain": "arc", "chain_id": 5042, "wallets": 147, "source": "websocket",
 "lag_seconds": 0.5, "last_block": 21340934, "trades": 1319, "first_ts": 1789515095,
 "latency": {"n": 34, "median": 1.2, "p90": 1.6}, "viewers": 103, "provider": "Quicknode"}
```
(bsctrenches: `chain_id 56`, `trades 16961`, `first_ts 1788144096`, median 1,0 dtk — jadi Arc baru
mulai ~16 Sep, BSC sudah berjalan ~2 minggu.)

`GET /api/tape?limit=2` → array baris; skema **persis `rh_tape`** kita (migrasi 040):
`id, ts, tx, side, usd, amount, price, new_position, is_stock, block, priced, quote_token, two_sided,
funding, payer, handle, display_name, followers, wallet, token, symbol, name, mark, liquidity,
pair_url, mcap, buys24, sells24, pair_created_at, flags` — plus dua kolom yang belum ada di kita:
`priced` ("cash_leg" vs perkiraan dari price feed) dan `two_sided`.

Contoh (Arc, disamarkan seperlunya): side buy, usd 12,29, handle `frankdegods`, symbol `creo`,
mcap 134k, `funding: "stranger"`, `flags: ["not a real buy (planted)"]` — yakni situs **menandai
sendiri transfer/plant yang bukan beli sungguhan**. Contoh BSC: usd 4055, handle `Binkieee`, symbol
`ELON`, `flags: ["not a real buy (spoofed)"]`.

`GET /api/traders?limit=…` → 147 baris: `address, handle, display_name, followers, profile_url,
volume, fills, buys, sells, last_ts, realized_pnl, closed_trades, wins, best_trade, worst_trade,
open_bags, open_cost, open_value, unrealized_pnl, net_pnl, win_rate, state, active`.

`GET /api/radar?minutes=120&limit=2` → pool segar dengan `buyers, usd_in, liquidity, pool_age,
age_at_first_buy, fresh, first_buyer{handle, followers, ts}`.

## Dibanding yang kita punya untuk Arc

Kita punya: `arc_swap` (semua swap seluruh-chain via RPC), `arc_trader` (676 baris, 336 wallet hasil
agregasi sendiri), `arcKelasWallet`, `arcPeluncur`/gerbang peluncur, `arcMikro`, `arcSniper`, radar.

BARU (tidak kita punya sama sekali):
- **Identitas handle→wallet EVM untuk Arc** (147 pasang). Irisan 147 alamat itu dengan `arc_trader`
  kita = **0** — jadi kelas A/B & Elit Global kita saat ini buta terhadap wallet KOL fomo di Arc.
  Karena alamat sama dengan BSC, satu tarikan menambal dua chain.
- **Label bot/insider per fill**: planted, gifted, airdropped, transferred, honeypot, drained, spam,
  spoofed — persis aturan "scam transfer-in" kita, tapi sudah dihitungkan orang lain.
- `funding` / `payer` (siapa mendanai wallet) dan tab "who followed who".
- P/L per trader terhitung (realized/unrealized/win rate) tanpa kita hitung sendiri.

DUPLIKAT: aliran swap mentah, pool segar/radar, mcap & likuiditas DexScreener, umur pool — semua
sudah ada dari `arc_swap` + Gecko/DexScreener, dan milik kita lebih luas (seluruh chain, bukan 147
wallet).

## Dibanding yang kita punya untuk BSC

`fomo_wallet` (fomoscan) + 17 wallet smart BSC + paper F4R BSC (live BSC dijeda). bsctrenches memberi
tape real-time 147 wallet KOL BSC dengan handle + P/L terhitung + label scam, jauh lebih murah
daripada verifikasi struk on-chain kita sendiri (memori `fw-verifikasi-beli.md`). Yang tidak
diberikannya: pembeli kecil non-KOL, wallet smart hasil saringan kita sendiri, dan kejujuran P/L-nya
tidak diaudit.

## Rekomendasi (<= 6 baris)

1. **Pakai, terbatas pada identitas dulu**: tarik `/api/traders` sekali (147 handle→alamat) untuk Arc
   dan BSC, masukkan ke `fomo_wallet` sebagai sumber `trenches` — ini menghidupkan kelas A/B & Elit
   Global di Arc, yang sekarang 0 %.
2. Jangan duplikasi tape mentah: `arc_swap` sudah menutup seluruh chain; nilai tambah situs ini ada di
   handle, `funding/payer`, dan label planted/spoofed.
3. Bila identitas terbukti berguna >= 3 hari, baru bangun kolektor `arc_tape` (salinan
   `collectors/rhtrenches.ts`: WS `wss://circletrenches.com/ws`, cadangan `GET /api/tape?limit=60`,
   `/api/traders` tiap N jam) ke tabel `arc_tape`/`arc_tape_trader`, chain `arc` — beban ~1 koneksi WS.
4. Hormati memori `jangan-tambah-aturan-dulu.md`: tidak ada saringan/kartu baru sampai hasil terlihat.
5. Perlakukan label & P/L situs sebagai data pihak ketiga, bukan kebenaran: verifikasi silang dengan
   `arc_swap` sebelum dipakai sebagai gerbang.
6. Tidak butuh kunci API, tidak ada rate limit terpasang — tetap jaga sopan santun (WS tunggal,
   polling >= 30 dtk).

## Sumber

- https://circletrenches.com/ (HTML, `window.CHAIN`, `/app.js?v=20a4b1cf4d`)
- https://circletrenches.com/api/status, /api/tape, /api/traders, /api/radar
- https://bsctrenches.com/ (HTML, `window.CHAIN`)
- https://bsctrenches.com/api/status, /api/tape, /api/traders
- Pembanding internal: `src2/collectors/rhtrenches.ts`, `src2/db/migrations/040_*`, `054_arc_trader.sql`,
  `src2/belajar/arcTrader.ts`, `src2/belajar/arcKelasWallet.ts`
