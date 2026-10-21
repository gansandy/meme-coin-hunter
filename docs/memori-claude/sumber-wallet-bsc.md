---
name: sumber-wallet-bsc
description: "Riset web 6 Sep 2026 (deep-research, 20 sumber, 20 klaim terverifikasi): sumber API untuk daftar wallet profitable BSC — GMGN OpenAPI (wallet_stats winrate, wallet_profits batch 100, token_top_traders, feed smartmoney/kol; sudah kita pakai), Nansen API (pnl-leaderboard 5 kredit, pnl-summary win_rate 1 kredit; Free 10 kredit/hari, Pro $49–69), Cielo API (PnL hanya Builder $89), Moralis Universal top-traders 0x38 (tanpa winrate), Bitquery four.meme (PnL kasar); DexScreener API TIDAK punya top traders"
metadata:
  type: reference
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
---

Hasil deep-research 6 Sep 2026 (run wf_54203200-a0e; laporan lengkap di scratchpad tasks/w310ft23r.output):
- **GMGN** (docs.gmgn.ai, repo GMGNAI/gmgn-skills): chain bsc resmi. Endpoint wallet: GET /v1/user/wallet_stats
  (realized/unrealized, winrate, token_num, pnl_gt_5x_num, tags), /v1/user/wallet_activity, POST /v1/user/wallet_profits
  (batch ≤100 wallet), feed /v1/user/smartmoney & /v1/user/kol (maker tags smart_degen/kol/top_followed), per token
  /v1/market/token_top_traders & token_top_holders (order_by profit, tag sniper|rat_trader|bundler|dev, is_suspicious).
  Rate limit leaky-bucket 20 (stats/profits bobot 3, top_traders bobot 5 ≈ 4 req/dtk), 429 → ban ±5 mnt, alamat EVM
  harus lowercase. Dashboard gmgn.ai/rank?chain=bsc: PnL & win rate 1D/7D/30D per wallet (bukan API).
- **Nansen API** (docs.nansen.ai): chain 'bnb'. POST /api/v1/tgm/pnl-leaderboard (5 kredit; 150 bila premium_labels),
  /api/v1/profiler/address/pnl-summary (win_rate, 1 kredit, cache ~1 jam), /profiler/address/pnl (per token). Smart Money
  ±5.000 wallet lintas label (perlu filter label). Free 100 kredit + 10/hari; Pro $49 (tahunan)/$69 per bulan = 2.000 kredit.
- **Cielo** (developer.cielo.finance): /api/v1/feed gratis (5.000 kredit), tetapi PnL/winrate per wallet
  (/{wallet}/pnl/total-stats, 20 kredit) hanya Builder $89/bln; Discovery dashboard hanya Pro $59/Whale $199; tidak bisa
  mengecualikan transfer/airdrop; jeda ±4 jam. api-info.cielo.finance BUKAN API publik (ditolak).
- **Moralis** Universal PnL: GET /v1/chains/0x38/tokens/{token}/top-traders (sortBy realizedPnl/totalPnl, filter
  minTradeCount/minVolumeUsd) — tanpa win-rate; belum diuji live di BSC.
- **Bitquery**: GraphQL + WebSocket (WS mulai paket Pro $79), contoh "Top Traders by PnL" four.meme = USD jual − USD
  beli (tanpa cost-basis); Kafka hanya Enterprise.
- **DexScreener API**: tidak ada endpoint top traders/wallet/PnL sama sekali (hanya pairs/tokens/search 300 rpm).
- Peringatan semua penyedia: PnL bisa menggelembung (transfer/airdrop dihitung beli harga 0; contoh GMGN "Karl"
  +$164K dengan volume $41K); wajib saring tag sniper/bundler/rat/wash & verifikasi struk on-chain (lihat
  [[fw-verifikasi-beli]]). Tidak ada klaim terverifikasi soal Arkham, DeBank, Bubblemaps, leaderboard four.meme,
  Binance Alpha (bukan berarti tidak berguna). Binance Skills Hub punya "binance-wallet-tracker" (chain 56) — belum dicek.
- Resep otomatis yang bisa langsung dibangun: DexScreener/feed GMGN → token runner BSC → GMGN token_top_traders
  (buang tag jelek) → verifikasi agregat via wallet_profits/wallet_stats (winrate, token_num) → verifikasi beli on-chain
  → daftar kandidat; ini perluasan dari [[wallet-bsc-smart]] (17 wallet, 4 Sep).
