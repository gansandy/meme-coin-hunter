---
name: leakme
description: leak.me (Telegram @leakmealpha) — pos "N KOLs we track followed @proyek" = sinyal ATENSI sebelum alert beli (FLYBRAIN, INU muncul di sini dulu); terpasang 12 Sep 2026 sebagai sumber sinyal leakme (pemetaan simbol→CA, watchlist, kartu, saran, /leakme)
metadata:
  type: project
---

User 12 Sep 2026: "t.me/leakmealpha coba kamu pelajari dan gunakan". Channel "leak.me | Crypto KOL Tracker" (2,9k anggota, ±20 pos/hari)
memantau akun X para KOL; pos berlabel NEW PROJECT / LIVE CAMPAIGN / PRE-LAUNCH / WHO'S BUILDING / PRODUCT UPDATE / QUIET INTEREST,
format: "NEW PROJECT: @inuapple launched $INU today on Robinhood Chain. It trades as an INU/AAPL pool … 7 KOLs we track followed in the
last 24h." TANPA CA. Contoh yang lalu jadi runner: FLYBRAIN (5 KOL), INU (7 KOL), GAL (ATH 939k), EXAMCN.
Terpasang (commit c78e824, migrasi 050 `leakme_sinyal`): `src2/belajar/leakMe.ts` — parser `urutkanPesanLeakMe` (label, @handle X,
simbol dari $SYM / "X is trading now" / "launched X" / pair, chain dari kata kunci, n_kol), `petakanSimbol` (tokens DB umur ≤7 hari
likuiditas terbesar → DexScreener search), job `leakme` 60 dtk (kursor kv leakme_kursor_dm atas dm_pantau dari LIKE 'leakmealpha%',
ulang pemetaan ≤6 jam), lalu: catatSinyal sumber "leakme" (hasil 1/6/24 jam otomatis — perlu harga>0), kv `leakme_<tokenId>`,
pantauTokenManual → mikro_watch tier 1, kartu ke chat sinyal bila label ∈ labelKirim & n_kol ≥ 5 & mcap ≤ $2 jt (dedup 12 jam).
Agen saran: token leak.me ≥5 KOL jadi kandidat (+6 pra-skor). Tab Alpha: tabel "leak.me 24 jam". Telegram `/leakme [jam]`.
Channel sudah ada di akun Telegram bot (log "10/11 chat konfigurasi ditemukan") dan masuk `telegram.chatCatatSaja`.
**How to apply:** ini lapisan ATENSI, bukan pemicu beli — belum ada varian yang membuka posisi dari leak.me. Nilai dulu lewat buku
sinyal (`/leakme`, tab Alpha) ≥7 hari sebelum dipakai sebagai syarat/bonus entry. Pesan pertama belum ada saat deploy (0 di dm_pantau).
