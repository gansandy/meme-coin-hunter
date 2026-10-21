---
name: gmgn-token-info-fakta
description: "Fakta field GMGN OpenAPI token/info & top traders/holders (dicek 23 Sep 2026) — mcap tidak dikirim, fee dalam SOL, umur dari creation_timestamp"
metadata:
  node_type: memory
  type: reference
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-23T03:39:06.426Z
---

GMGN OpenAPI `/v1/token/info` (dicek 23 Sep 2026 pada token pump.fun baru):
- TIDAK ada `market_cap` → hitung `price × circulating_supply` (web GMGN menampilkan MC, API tidak).
- `open_timestamp` = 0 untuk token bonding; umur pakai `creation_timestamp` (atau `pool.creation_timestamp`).
- `total_fee` / `trade_fee` dalam satuan NATIVE (SOL), bukan USD.

`token_top_traders` / `token_holders` per wallet: `start_holding_at`, `end_holding_at`, `last_active_timestamp`,
`realized_profit`, `history_bought_cost`, `native_balance` (lamport), `amount_percentage` (pecahan), `addr_type` (2 = pool),
`exchange` (nama pool), `native_transfer.name` = sumber dana pertama ("Binance", "Kraken", "OKX", Coinbase…).
Dipakai di src2/belajar/bukuCallWallet.ts (migrasi 113/114). Terkait [[mode-hanya-data]].
