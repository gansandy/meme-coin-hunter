---
name: live-gmgn
description: "Dagang live lewat GMGN OpenAPI (akun dagang baru user, 4 Sep 2026) — kunci terpasang & terverifikasi, setelan live F3/W3 di Robinhood, aturan rahasia, langkah uji"
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-04T06:43:10.317Z
---

Sejak 4 Sep 2026 siang: modul live GMGN terpasang (src2/dagang/gmgnTrade.ts, eksekutorLive.ts,
eksekutor.ts; migrasi 017). User sudah memasang kunci API akun dagang + wallet lewat
`scripts\pasang-gmgn-trade.cjs` (wallet EVM 0x3a69…7a1b; user/info & gas_price OK 4 Sep 13:40 WIB).
Dana: 0,018 ETH di Robinhood Chain (≈ $45). Setelan live: varian F3+W3 (F/W beku), chain
robinhood, $13/posisi × 3, gas tier low, batas rugi harian $20. Kunci tanda tangan Ed25519 di
server `/opt/memehunter/config/gmgn-signing.key` (600); IP whitelist 162.243.55.229.
Native EVM di GMGN = 0x000…000 (terverifikasi).

**Why:** user sejak awal ingin auto-trading tapi menolak menyimpan private key; GMGN memegang
wallet, kita hanya kirim order bertanda tangan. Fee platform GMGN tidak bisa diatur per order.
**How to apply:** saya TIDAK boleh menjalankan beli/jual live atau menyalakan saklar live —
user memicu lewat Telegram (/live_cek → /live_tes → /live_on). Bentuk respons swap/query_order
belum diverifikasi (gas_price sudah); lihat raw di tabel live_trades setelah order pertama, lalu
sesuaikan parser. Lihat [[fwk-beku]], [[uji-varian-berjalan]].

Pembaruan 4 Sep 17:50: user beli GMGN **Plus** (bobot 20/dtk, s.d. 4 Okt 2026) dan MEROTASI kunci
API (kunci lama sempat tertempel di chat → dibuang). Kunci data bot = kunci dagang (satu kuota);
skrip pasang-gmgn-trade.cjs kini menyamakan keduanya. Live: F4 saja @ Robinhood, $12 × 2, batas
rugi harian dimatikan untuk trial. Tes paper hanya F/W/K di BSC (`uji.chains`). Live hari ini
−$17,75 (POOLS uji, CRCL gas, MELI rug).

4 Sep 23:45: user MENGHENTIKAN live otomatis ("cara ambil posisimu kacau"; live hari itu −$29,91 dari
4 posisi) dan mengambil posisi MANUAL dari kartu sinyal W/F/F4 yang dikirim ke akun Telegram
keduanya (@globalsquad, `telegram.chatIdSinyal`, dipasang via /kode_sinyal → /pasang_sinyal).
Jangan menyalakan live kembali tanpa arahan user. Pelajaran mesin: tick glitch pool tipis membuat
TP paper khayalan (konfirmasi dua tick sejak 23:30); saldo live perlu dicek sebelum order.

**Jaring pengaman kedua (5 Sep 2026 22:45):** tiap beli live menempelkan order kondisi sisi server GMGN
(`condition_orders`, hold_amount): loss_stop 100% di SL+5 poin, profit_stop_trace 100% setelah +130%
drawdown 35%; id dicatat via `GET /v1/trade/strategy/orders?group_tag=STMix` (wajib group_tag), dibatalkan
saat bot menjual habis, `liveTick` menutup posisi bila server yang mengeksekusi. Config
`gmgnTrade.pengamanServer`. Belum teruji dengan beli sungguhan — uji dengan beli kecil saat live dinyalakan.

**Lantai setelah TP (7 Sep 2026):** `pasangSlDasar(lp, tahap)` di liveTick — setelah TP1 (sisa ≤ 65%) loss_stop GMGN
100% holding di harga beli −30% (semua chain; riset 69 posisi F4 on-chain: 0 moonbag turun < −30%, 15 posisi
ambruk > 30% tanpa TP2 → total $428 vs $379); setelah TP2 (sisa ≤ 35%) lantai +12% (BSC saja). Dipasang lewat beli
jangkar $2 dengan sell_ratio_type hold_amount (order kondisi hanya bisa ditempel ke swap); gagal → bot jaga lantai
tiap tick. Config pengamanServer.slDasarSetelahTp1Chains/slDasarTp1LantaiPct/slDasarSetelahTp2Chains/slDasarLantaiPct.
Juga: maksPosisiLive 3, maksBeliPerJam 5, alertFomoMcapMaksUsd $1 jt, pajakMaksPct 2, saringan terlambat 2,5×,
BSC launchpad/liq ≥ $100k, top-10 ≤ 35% (+15 poin → jual), volume DEX 5 mnt ≥ 30% alert.

**Update 8 Sep 2026 15:00 WIB — stop mandiri GMGN, jangkar $2 dihapus.** GMGN OpenAPI punya `POST /v1/trade/strategy/create`
(`order_type: limit_order`, `sub_order_type: stop_loss|take_profit|buy_low|buy_high`; `smart_trade/mix_trade` = STMix lama).
Field: chain, from_address, base_token, quote_token (native 0x0), check_price (teks, harga pemicu), slippage (angka),
gas_price (EVM, wajib BSC), amount_in (saldo token raw dari balanceOf). Daftar order: `strategy/orders` dengan
`group_tag: LimitOrder` (STMix hanya order swap). Uji RPG oleh user 14:35: order d43f7de7… status open/running, expire 3 hari.
Bot: lantai −30% setelah TP1 (semua chain) & +12% setelah TP2 (BSC) kini dipasang via endpoint ini, kv
`live_sl_dasar1_<lp>` = `order:<id>:<lantai>`; verifikasi tiap liveTick (jual sendiri bila harga ≤ lantai 2 tick / 10% di bawah);
`liveCepat` tiap 15 dtk membaca saldo token (RPC publik), saldo ≤ 70% jumlah beli = TP1 terisi → liveTick segera.
SL SEBELUM TP1 TETAP TIDAK ADA: data 69 posisi F4 — SL −30% dari harga masuk kejemput sebelum TP1 pada 27/69 (harga sinyal),
40/69 (+20%), 51/69 (+40%). Probe API beruntun (>15 req/menit) memicu larangan IP GMGN ~1 jam (8 Sep 11:0x–12:02) → jeda ≥6 dtk.
Cielo API: swap hanya Base & Solana, wallet kustodian, tanpa stop → tidak dipakai.
**Terbukti 8 Sep 15:02 WIB:** stop_loss API (order fd7a23ef, RPG $18, pemicu −3%) DIEKSEKUSI GMGN ≤20 dtk setelah harga
menembus pemicu; isi ≈3% di bawah pemicu (pasar bergerak cepat + slippage 10). Order API TIDAK tampil di aplikasi GMGN (tab
Limit kosong) → hanya bisa dilihat/dibatalkan lewat API; batal wajib `order_type: "limit_order"` (tanpa itu code 0 tapi tetap
running). query_order untuk order strategi → 500; daftar closed/history kosong → riwayat eksekusi hanya dari saldo on-chain.
Field `amount_in_percent` ada (belum dicoba). TODO Kamis: perintah Telegram /stop_gmgn untuk lihat & batalkan order API.

**9 Sep 2026 (dini hari):** live BSC memakai `gmgnTrade.varianChain = { bsc: ["F4","F5b"] }` (F dicabut lagi 9 Sep atas permintaan user agar tidak beli token yang sama 2×) (per chain, mengalahkan `varian`); Robinhood tetap F4 saja. `varianTunggu: ["F"]` = F ditunda 10 dtk, bila paper F4 token yang sama terbuka maka F4 yang dicerminkan (F beku, tanpa aturan perputaran bot). F5b = F5 (token BSC matang, umur >48 jam atau MC >$3 jt) dari trader di luar daftar inti; hanya ada di BSC.

**9 Sep 2026 — PENTING, jangan salah lagi:** bot TIDAK BISA tahu siapa yang menjual. GMGN mengeksekusi order syarat DARI wallet dagang yang sama (0x3a6942ff…) ke router yang sama, jadi `tx.from` identik dengan penjualan manual user di aplikasi GMGN. Sebelumnya semua penurunan saldo dilabeli "PENGAMAN_GMGN" — salah. CRUMBS #36 (9 Sep 02:31, −38%) ternyata user jual manual; tidak mungkin order GMGN karena tak ada loss_stop sebelum TP1. Label baru: `TP_GMGN` bila harga isi ≥ 0,8 × TP1 posisi, selain itu `JUAL_LUAR_BOT` ("kemungkinan penjualan manual").

**How to apply:** jangan pernah mengklaim "stop GMGN bekerja" dari baris live_trades saja; cek harga isi vs tangga TP. Riwayat live sebelum 9 Sep berlabel PENGAMAN_GMGN tidak dapat dipercaya soal siapa penjualnya.

**11 Sep 2026 — tinjauan TP/SL live (34 posisi 9–11 Sep) & moonbag.** Deploy a4f33f3: TP2 DIMATIKAN semua varian
(`strategi.tp2Aktif=false`), sisa 60 % trailing 50 % (paper `trailingMoonbagPct`; live pengamanServer 100/50),
lantai setelah TP1 = impas (`slDasarTp1LantaiPct 0`), batas mcap masuk live $1 jt (`gmgnTrade.mcapMaksMasukUsd`;
uji paper menyarankan $500k, user memilih $1 jt). Temuan: (1) TP1 GMGN (price_scale 43) terisi di +24…+36 % dari harga
isi kita — acuan GMGN = harga quote sebelum dampak beli + dampak jual; label rekonsiliasi kini `TP_GMGN` bila ≥ 50 % TP1,
`STOP_DASAR_GMGN` bila harga isi ±20 % dari lantai kv `live_sl_dasar1_`. (2) Lantai −30 % (7–10 Sep) menjual sisa 60 % di
−31…−42 % (FLYBRAIN, STEP, FEPE…) = keluhan user "SL di bawah harga beli padahal sudah TP1"; sejak +5 % isi −2…+5 %.
(3) `tanpaSl: true` masih aktif (uji 6 Sep) → live TIDAK punya SL sebelum TP1; 5 posisi (BITCAT, QUEST, 光源, BIFLY, BinanceTown)
habis 100 % di −45…−93 % 10 mnt–2 jam setelah paper SL — pola sama dengan CRUMBS = kemungkinan jual manual user; FLY/flysim kena
time stop 240 mnt di −50/−75 %. Trailing terbukti jalan (DIVIDEND 30 % @+52 % setelah puncak >130 %). "1 order strategi tercatat" =
GMGN menggabungkan semua condition_orders satu swap jadi satu strategi.
**How to apply:** kalau user mengeluh live rugi besar tanpa SL, tunjukkan `tanpaSl` — keputusan mengembalikan SL adalah milik user.

**11 Sep malam:** `tanpaSl` kembali **false** (loss_stop GMGN di SL rencana −50 %), trailing server 80/35, TP1 GMGN +80 % jual 50 % (isi nyata ≈ +65 % dari harga isi kita). Lihat [[tp2-bsc-100]].

**12 Sep 2026 pagi — LIVE MENGIKUTI F4R (user: "jalankan F4R saja dengan samakan aturan F4R ke live. F4 hentikan dulu").**
Commit aa5e8c2. Server: `gmgnTrade.varian=["F4R"]`, `varianChain={robinhood:["F4R"], bsc:["F4R"], solana:["F4S"]}` (F5b BSC dicabut).
`pengamanServer.hanyaCadanganVarian=["F4R"]`: untuk varian ini GMGN hanya loss_stop (SL rencana = f4r.lantaiKerasPct 50) + trailing bencana
(setelah +80 %, turun 51 %) TANPA TP; `cerminJualPaper` mencerminkan SEMUA jual paper F4R (TP+43 % jual 40 %, SL_LANTAI, SL_STRUKTUR,
STATE_DEAD/DISTRIBUSI, TSL, TIME_STOP) setelah jaring harga; `pasangSlDasar` dilewati (lantai sesudah TP1 = keputusan mesin runner).
F4 PAPER TETAP JALAN sebagai induk (F4R = kembar yang lahir dari posisi F4, entry sama) dan pembanding — hanya tidak dicerminkan live.
Bukti: 24 jam Robinhood 30 posisi identik F4R +$499 vs F4 +$222; 7 hari F4R +60 % (37 posisi). BSC F4R justru negatif (24j −$5, 7h −$12
vs F4 +$18/+$140) — dipasang juga sesuai perintah, user diberi tahu; satu kata mengembalikan BSC ke F4.
**How to apply:** F4R hanya lahir dari trader inti (`uji.f4r.ikutTraderBaru=false`) → live tidak lagi mengambil alert trader baru.
Kalau user mengeluh live tidak jual saat GMGN "seharusnya" TP: memang tidak ada order TP GMGN untuk F4R — bot yang menjual.
