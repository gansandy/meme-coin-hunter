# Riset W — bisakah pool V4 Arc dideteksi ≤ 3 detik? (uji kelayakan, hanya-baca)

Diukur 2026-09-17 ±15:25–15:32 WIB dari laptop. Tidak ada transaksi dikirim, tidak ada kode bot diubah.
Jawaban singkat: **ya — WebSocket tanpa kunci tersedia di 5 endpoint Arc mainnet, dan latensi deteksinya di bawah 1 detik.**
Jendela sel inti ternyata jauh lebih lapang dari dugaan: **8–9 detik, hampir seragam.**

## 1. Endpoint × metode × latensi × rate limit

| endpoint | protokol | `newHeads` | `logs` PoolManager | latensi deteksi | rate limit terlihat |
|---|---|---|---|---|---|
| `wss://rpc.mainnet.arc.io` | WSS | ✅ 715 head / 6 mnt (0,508 dtk/blok) | ✅ 538 event (198 Init + 340 ModLiq) | log tiba **bersama** head: p50 **0 ms**, p95 **8 ms**; head p50 −544 ms\* | tidak ada penolakan |
| `wss://arc.drpc.org` | WSS | ⚠️ 545 head lalu **stream mati** (close 1006) | ⚠️ 381 event (putus lebih awal) | log vs head p50 **0 ms**, p95 **17 ms**; ±95 ms lebih lambat dari arc.io | tidak ada penolakan, tapi koneksi putus ~4,6 mnt |
| `wss://rpc.quicknode.mainnet.arc.io` | WSS | ✅ subscribe OK, 22 head/12 dtk | belum diuji panjang | — | tidak ada penolakan |
| `wss://rpc.blockdaemon.mainnet.arc.io/websocket` | WSS | ✅ subscribe OK, 22 head/12 dtk | belum diuji panjang | — | tidak ada penolakan |
| `wss://rpc.drpc.mainnet.arc.io` | WSS | ✅ subscribe OK, 23 head/12 dtk | belum diuji panjang | — | tidak ada penolakan |
| `wss://ws.arc.drpc.org` | — | ❌ non-101 (tidak ada) | — | — | — |
| `https://arc.drpc.org` poll `eth_getLogs` 1 dtk | HTTP | 590 blok terlihat / 5 mnt | 521 event | **+723 ms (p50) / +2026 ms (p95)** relatif WSS | **69 dari 795 permintaan kena HTTP 429 (8,7 %)**; RTT p50 52 ms / p95 295 ms |
| job `arc-swap` poll 60 dtk (Riset N) | HTTP | — | — | **69 dtk (p50) / 150 dtk (p95)** | — |

\* Timestamp blok Arc hanya beresolusi **1 detik** padahal blok datang tiap 0,5 dtk, jadi (waktu terima − timestamp blok) tidak bisa dibaca sebagai latensi absolut — angkanya negatif karena timestamp dibulatkan ke depan. Sebaran yang terukur (maks − min = 1251 ms) hampir persis selebar kuantisasi 1000 ms, jadi **jitter nyata ≈ 250 ms dan pengiriman pasti < 1 dtk**. Perbandingan poll-vs-WSS di tabel bebas dari masalah ini karena memakai acuan yang sama.

Catatan operasional: `arc.drpc.org` berhenti mengirim ~85 dtk sebelum jendela ukur habis (close 1006) **tanpa pesan error** — head terakhir 21299524 sementara arc.io sudah di 21299695. Satu stream tanpa detak jantung = mata buta yang tidak terasa.

## 2. Jendela nyata (dari `scratchpad/arc-lahir.db`, 3.397 pool USDC, blok 21238273–21293145)

Temuan pertama: **Initialize dan ModifyLiquidity berada di blok yang sama pada 3.366 dari 3.397 pool (99,1 %) — dan 147 dari 147 pool sel inti**; pada contoh log langsung keduanya bahkan satu `transactionHash`. Jadi tidak ada gunanya menunggu ModifyLiquidity terpisah.

Selisih blok "likuiditas masuk → swap pertama" (× 0,5 dtk), dan % pool yang **belum di-swap** pada +t:

| sel | n | p50 | p90 | swap di blok yang sama | +1 dtk | +2 dtk | +3 dtk | +5 dtk | +10 dtk | +60 dtk |
|---|---|---|---|---|---|---|---|---|---|---|
| **tanpa hook + $5–20k** (sel inti) | 147 | **8,5 dtk** | 8,5 dtk | 0 % | **100 %** | **100 %** | **100 %** | **99,3 %** | 0 % | 0 % |
| tanpa hook (semua) | 874 | 62,5 dtk | 685 dtk | 0,8 % | 93,5 % | 92,3 % | 92,1 % | 91,2 % | 73,5 % | 50,7 % |
| dua sisi (semua) | 829 | 62,5 dtk | 669 dtk | 0,4 % | 93,8 % | 93,6 % | 93,2 % | 92,2 % | 73,7 % | 51,9 % |
| semua pool USDC | 3.394 | 0 dtk | 291 dtk | **50,8 %** | 47,2 % | 39,2 % | 36,6 % | 35,2 % | 30,0 % | 19,7 % |

Sel inti bukan sebaran melainkan **template**: 147 pool, jarak swap pertama hanya 16 blok (29 pool), 17 blok (115 pool), 18 blok (2 pool), satu pencilan 10 blok. Artinya jendelanya 8–9 dtk, bukan 2,5–10 dtk seperti dugaan Riset N — dan satu-satunya kasus di bawah 8 dtk adalah pencilan 5 dtk itu.

## 3. % kesempatan tercapai per metode (sel inti, n = 147)

| metode | latensi deteksi | pool masih belum di-swap saat terdeteksi | sisa waktu untuk kirim tx |
|---|---|---|---|
| **WSS `logs`** | ≲ 0,25 dtk | **100 %** | ~8,3 dtk |
| poll 1 dtk (drpc) | 0,7 dtk p50 / 2,7 dtk p95 | **100 %** (p50 & p95) | 5,8–7,8 dtk |
| poll 60 dtk (sekarang) | 69 dtk p50 / 150 dtk p95 | **0 %** | — |

Ini cocok dengan Riset N: dengan poll 60 dtk, 35 kandidat ditolak karena "sudah ada swap" dan **0** lolos saringan AS. Deteksi bukan lagi penghalang; yang belum pernah diukur adalah susun → tanda tangan → broadcast → masuk blok (Riset N §4), dan itu sekarang **satu-satunya** yang tersisa dari anggaran 8,3 dtk.

## 4. Rekomendasi arsitektur

1. Sumber utama `wss://rpc.mainnet.arc.io`; cadangan `wss://rpc.quicknode.mainnet.arc.io` — keduanya tanpa kunci, tanpa rate limit terlihat.
2. Satu langganan saja: `eth_subscribe("logs", {address: PoolManager, topics: [[Initialize, ModifyLiquidity]]})` — ±1,8 event/dtk, ringan.
3. **Tanpa `eth_getLogs` susulan**: Initialize + ModifyLiquidity satu blok (99,1 %) dan payload-nya sudah memuat `sqrtPriceX96`, `fee`, `hooks`, tick bawah/atas dan `liquidityDelta` — cukup untuk seluruh gerbang sel inti.
4. Jalankan dua koneksi ke dua penyedia sekaligus dan dedup per `transactionHash`; biayanya nol dan menutup kasus satu stream mati.
5. Wajib detak jantung: `newHeads` di soket yang sama, reconnect bila > 3 dtk tanpa head — dRPC mati diam-diam setelah 4,6 mnt dengan close 1006.
6. Poll 60 dtk dipensiunkan untuk jalur sniper (0 % kesempatan); poll 1 dtk hanya cadangan darurat, sadar 8,7 % permintaan kena 429 di dRPC gratis.
7. Anggaran waktu yang dijanjikan ke eksekutor: **8,3 dtk**; jangan tulis satu baris pun jalur eksekusi sebelum waktu kirim-tx Arc diukur sungguhan.
8. Jangan perluas cakupan ke luar sel inti: 50,8 % dari SELURUH pool USDC di-swap pada blok yang sama dengan likuiditasnya — tidak terkejar oleh listener apa pun.

## Sumber

- https://docs.arc.io/arc/references/connect-to-arc — daftar resmi endpoint Arc mainnet (chain ID 5042) & WSS.
- https://drpc.org/docs/howitworks/ratelimiting — aturan rate limit node publik dRPC.
- https://www.quicknode.com/chains/arc — halaman Arc QuickNode.
- Pengukuran sendiri: skrip di scratchpad (`w/ukur.cjs`, `w/poll.cjs`, `w/ws-cek.cjs`, `w/jendela.cjs`), data mentah `docs/riset/hasil-w-wss-arc.json`.
