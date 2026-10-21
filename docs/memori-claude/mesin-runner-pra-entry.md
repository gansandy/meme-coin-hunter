---
name: mesin-runner-pra-entry
description: Runner State Machine PRE-ENTRY terpasang di server 10 Sep 2026 malam (pindai-saja): watchlist mikro, Entry Score, WATCH→SETUP→KANDIDAT→ENTRY, wallet memory, thesis KOL, dashboard Cek CA & Watchlist Runner; varian R mati; backtest ENTRY masih negatif
metadata:
  type: project
---

Rencana penuh: `C:\Users\Sandy\.claude\plans\cari-yang-bisa-ini-cheeky-flamingo.md` (isi lama soal $20 sudah diganti). Keputusan user: Robinhood dulu (BSC, Solana menyusul); R paper dulu, kartu ke chat sinyal + dashboard; RPC publik dulu (biaya $0; opsi ≈$49/bln Alchemy Growth/QuickNode bila 429 mengganggu).

Tahap 0 (komit 516c961): migrasi 043 (mikro_watch, runner_state_token, runner_kandidat, runner_baseline), 046 (wallet_token, wallet_profil, trader_validasi), 047 (thesis_kol, caller_post); config `runnerWatch`, `walletMemori`, `thesisKol`, `mikro.maksRpcPerMenit/alamatPerGetLogs/maksKejarMenit`; stub kontrak `src2/belajar/walletKonfirmasi.ts` & `thesisKol.ts`; job terjaga di index.ts (runner-watchlist, runner-watch, runner-baseline, mikro-bersih, wallet-memori, trader-validasi, thesis-kol) dengan impor dinamis yang mengabaikan modul yang belum ada; posisi.ts & skor.ts: kode "R" memakai exit F4R.

Pembangunan paralel (worktree, Agent): A1 watchlist mikro (mikroPosisi multi-alamat, cache blok, pagu RPC), A2–A4 inti runner (skorMasuk/akselerasi/baseline/runnerWatch/backtest), B1–B3 wallet memory + kualitasWalletToken + validasi trader, B4 thesis KOL. C dashboard Cek CA + Watchlist Runner setelah keempatnya digabung. Deploy: pindai-saja ≥7 hari sebelum posisi R.

**Status 10 Sep 2026 ±19:30 WIB (semua digabung ke main, terpasang di server, 4× restart tanpa order live):**
- Mode pindai-saja: `runnerWatch {pindai true, aktif false, chains ["robinhood"], maksPerChain 30}`, `mikro.maksToken 45`. Tick mikro Robinhood 31 token ≈ 59 RPC/42 dtk (pagu 60/mnt) → naikkan maksToken 45→60→120 pelan sambil cek "tertinggal"/429.
- Watchlist terisi (RH 30: T0 5, T1 8, T2 10, T3 7; BSC 1), runner-watch menilai tiap menit, banyak SETUP, belum ada KANDIDAT/ENTRY/kartu.
- Wallet memory: 500 rb wallet_token, 278 rb profil; tier A 249 / B 879 / X 7.130 setelah kalibrasi [[spray-kol-produktif]] (hitRunnerAcuan 0,32). Backfill alat harus pakai transaksi `.immediate()` (SQLITE_BUSY_SNAPSHOT bila tidak).
- Thesis KOL: 979 thesis copyfomo, conviction hidup (rem 24 jam per handle×CA).
- Dashboard: tab **Utama** di depan (permintaan user 10 Sep malam: "info paling berguna di halaman utama, kesehatan ke halaman sendiri"): cek CA, kartu state, call berpotensi dengan kolom inti PDF (net buy, liq 15m, struktur, komponen, wallet Q, thesis/conviction), sinyal 24 jam, early dinilai, alert KOL 2 jam, thesis 6 jam (`/api/v2/utama`). Tab Cek CA (#cek=<chain>:<ca>), Watchlist Runner, Wallet Memory; rute /api/v2/cek, pantau, runner/kandidat, wallet/profil, thesis, trader/validasi; Telegram /walletq /pantau /thesis.
- Gelombang 2 (thesis→watchlist, jalur EARLY 5–30 mnt, komponen tekanan tersembunyi, timing ENTRY): backtest 409 token tetap negatif (precision 5→6 %, PnL +$17→−$64, DD −$172→−$64, entri 80→32). Skor membedakan runner (AUC 0,85) tetapi TIMING entry belum; kerugian terbesar dari exit STATE_DISTRIBUSI 5–17 mnt (masalah exit F4R). Jangan nyalakan `runnerWatch.aktif` sebelum pindai ≥7 hari + recall-watchlist.
- Catatan kalibrasi: `kualitasWalletToken` memberi Q 79–100 hampir ke semua token (early 654 wallet, repeat 394 pada CYBERBEER) → belum diskriminatif; perlu dikalibrasi (early relatif umur token, repeat = menambah saja).

**Why:** user ingin bot menemukan token yang AKAN runner (PDF Mage), bukan hanya mengikuti trader; wallet & thesis = confirmation layer.
**How to apply:** jangan ubah F/W/K/F4; migrasi 048–049 cadangan; kartu hanya KANDIDAT & ENTRY; jangan menyimpulkan dari backtest 193 token bermikro (bias sinyal F). Terkait [[kamis-10-sep-terpasang]], [[rencana-kamis-runner-tweet]], [[rhtrenches-api]].

**12 Sep 2026 pagi — evaluasi entry PDF (runner-watch) vs copyfomo, 7 hari Robinhood:** sinyal ENTRY 32 token → puncak ≥1,43× dalam 24 jam
hanya 38 % (KANDIDAT 41 %), ≥2× 12 %, dan 38 % sempat −50 %. Pembanding alert copyfomo semua trader: 74 % / 54 % / 38 %.
Kesimpulan: mesin runner BAGUS sebagai EXIT (F4R) tapi sebagai ENTRY masih kalah jauh dari alert KOL. Kolom hasil_1j/6j/24j di
tabel `sinyal` untuk sumber runner-watch KOSONG (pelabel tidak jalan untuk sumber ini) → nilai lewat mikro_token/token_snapshots.
User minta BSC pakai "strategy alpha + entry PDF": karena entry PDF belum terbukti, BSC live DIJEDA (`gmgnTrade.chains=["robinhood"]`)
dan varian R paper dinyalakan (`runnerWatch.aktif=true`, chains robinhood+bsc) untuk kumpulkan posisi nyata; alpha (narasi/meta)
tetap lewat agen saran & kartu runner-watch. Temuan lain: wallet live EVM hampir kosong (RH 0,0013 ETH ≈ $3, BSC 0,0027 BNB ≈ $2) —
11 beli live ditolak "saldo tidak cukup" dalam 4 hari; user harus isi. F4R paper 7 hari per mcap masuk: RH <300k +95 % (25 posisi),
300–500k −15 %, 500k–1jt −7 %; BSC semua ≈ negatif → batas mcap live $500k dipertahankan (bahkan 300k lebih kuat).
