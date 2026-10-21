---
name: rhtrenches-api
description: rhtrenches.com (= robinhoodtrenches.com) — indeks langsung 147 wallet trader fomo.family di Robinhood: REST /api/tape,/api/traders,/api/trader/{handle},/api/radar,/api/closed,/api/flow,/api/tokens,/api/overview,/api/status + WebSocket /ws; jeda ~1 dtk; ada tx hash & wallet
metadata:
  type: reference
---

Diverifikasi 10 Sep 2026 dengan curl (aman). /api/status → {wallets:147, lag_seconds, latency median 1,0 s, provider QuickNode}. /api/tape?limit=N&stocks=true → trade {ts, tx, side, usd, amount, price, handle, wallet, token, symbol, mcap, liquidity, pair_created_at, new_position, payer, funding}. /api/traders → {address, handle, followers, net_pnl, win_rate, state, active}. /api/radar → token yang baru pertama kali dibeli trader. Chain: Robinhood saja (chain_id 4663). whobought.xyz = padanan untuk Solana ("who's buying what on Solana, live"; JS inline, field handle/wallet/token/side/usd) — belum dibedah.

**Why:** alert copyfomo tidak punya tx hash/wallet dan lebih lambat; sumber ini bisa memberi alamat resmi trader & sinyal lebih cepat. User: "gunakan ini juga untuk kebutuhanmu".
**How to apply:** kolektor pasif `src2/collectors/rhtrenches.ts` (cabang workflow wf_3ec0d961) → tabel rh_tape/rh_trader; cocokkan alamat vs fomoscan sebelum dipercaya; sopan (1 WS, polling cadangan 10 dtk). Terkait [[fomoscan-wallet-resmi]], [[kamis-10-sep-terpasang]].

**Update 10 Sep 2026 12:40 WIB:** kolektor `src2/collectors/rhtrenches.ts` hidup di server (`rhtrenches.aktif=true`, WS tersambung, tabel rh_tape/rh_trader, migrasi 040). Verifikasi: 29/29 alamat fomoscan IDENTIK dengan rhtrenches → bukti `verifikasi:"rhtrenches"` kini DIPERCAYA seperti fomoscan di `walletFomoTerpercaya`. `src2/alat/impor-rhtrenches.cjs --tulis` mengimpor 118 alamat trader baru → 150 handle Robinhood berbukti resmi. Latensi: copyfomo median 1,9 dtk setelah blok; rhtrenches ~1 dtk → unggul ≤1 dtk saja. Semua wallet fomo_wallet berbukti "onchain saja" (89) TIDAK cocok dengan rhtrenches → bukan wallet trader (pengikut/bot). Trader inti tanpa rhtrenches: aki11a, chubbi230, lp1111.
