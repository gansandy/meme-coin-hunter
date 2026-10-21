---
name: bitquery-mcp
description: 15 Sep 2026 user menyambungkan Bitquery MCP (custom connector) di sesi Claude; kemampuan per chain untuk Robinhood & Solana dan batasnya
metadata: 
  node_type: memory
  type: reference
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-14T19:32:30.911Z
---

User menyambungkan **Bitquery MCP** (15 Sep 2026) dan mengizinkan saya memakainya ("kamu bisa gunakan itu juga"). Alat berawalan
`mcp__b7972bd5-…__` (deferred, muat lewat ToolSearch). Diverifikasi dengan `chain_capabilities`:
- **Robinhood** (`robinhood_`): address_profile, address_flow_summary, transfers_in/out, trace_next_hop/dominant_path, flow_edges,
  tx_transfers, tx_events, transactions, find_calls/events, token_holders, transfers_raw_sql. Tanpa label alamat. Swap/harga/OHLCV/
  top trader lewat alat NON-prefiks dengan blockchain=robinhood: find_tokens, token_price, token_ohlcv, token_dex_venues,
  pool_recent_trades, top_traders_by_token. Token saham tokenisasi memakai ticker asli → selalu pakai alamat kontrak.
- **Solana** (`solana_`): address_profile, flow_summary, transfers_in/out, trace_next_hop, flow_edges, tx_transfers, signatures,
  find_instructions, raw_sql. TIDAK ada token_holders, transactions, tx_events.
- Non-chain: early_buyers, profitable_traders_by_token, accumulating_traders_by_token, top_traders_by_network, trader_profile/
  positions/activity, trending_tokens, new_tokens, labels (bukan RH), polymarket_*.
**How to apply:** berguna untuk audit posisi (siapa jual duluan, dump dev/sniper), memverifikasi wallet trader, mencari pembeli awal
runner, jalur harga per detik (pool_recent_trades) untuk kasus SL/TP telat. Kuota Bitquery berbasis poin — panggilan kecil per kasus
boleh; riset massal (banyak token/raw SQL besar) minta izin dulu seperti [[alchemy-kuota-habis]]. Ini alat sesi Claude, bukan bot server.

**25 Sep ±04:00:** kredit Bitquery MCP HABIS (riset dompet noid: ±25 panggilan pool_recent_trades/trader_profile). Pelajaran: agen WAJIB menyimpan daftar alamat kandidat ke JSON — 31 kandidat noid hilang karena hanya ditulis sebagai prosa, lalu tidak bisa diambil ulang.
