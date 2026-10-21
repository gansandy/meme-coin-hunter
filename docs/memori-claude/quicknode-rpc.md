---
name: quicknode-rpc
description: "27 Sep — boss memberi RPC QuickNode BSC, Robinhood, Solana; terpasang di config server fomoWallet.rpc/wss (RH & BSC utama, Solana cadangan ke-2); rh-swap tetap RPC publik"
metadata:
  node_type: memory
  type: reference
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-26T19:24:48.141Z
---

27 Sep 2026 boss memberi endpoint QuickNode (URL berkunci; hanya di config server, jangan dicetak):
- BSC (…bsc.quiknode.pro/…): fomoWallet.rpc.bsc[0] + fomoWallet.wss.bsc → "FW: WebSocket bsc tersambung (33 wallet)".
- Robinhood (…robinhood-mainnet.quiknode.pro/…, chain 0x1237): fomoWallet.rpc.robinhood[0] + wss.robinhood (ganti Alchemy yang kuotanya pernah habis) → "WebSocket robinhood tersambung (169 wallet)".
- Solana (…solana-mainnet.quiknode.pro/…): fomoWallet.rpc.solana[1] (cadangan sesudah Helius); wss Solana tetap Helius.
Cadangan config: config.json.bak-75 / bak-78.

**Why:** RPC publik & Alchemy sering 429/kuota habis ([[alchemy-kuota-habis]]).
**How to apply:** rh-swap (collectors/rhSwap.ts) SENGAJA tetap RPC publik hardcode — getLogs terus-menerus akan menghabiskan kredit QuickNode gratis. Riset getLogs berat jangan pakai QuickNode tanpa izin boss.

CADANGAN (27 Sep, boss: "disimpan saja untuk persiapan jangan dipakai dulu. termasuk ARC"): QuickNode Base (chain 0x2105), Ethereum (0x1), ARC (0x13b2 = 5042 mainnet) — valid, disimpan di server /opt/memehunter/data/rpc-cadangan.json (chmod 600), TIDAK di config bot. Jangan pasang/pakai sampai boss menyuruh.

BERBAYAR (27 Sep 02:40, boss: "ini bayar.. jadi jangan langsung dihabiskan.. dihemat saja seperlunya"): paket flat 80 jt kredit/bulan, terpakai 6,13 jt saat itu. Commit 1218d65: util/kreditRpc.ts — hematUrut() QuickNode PALING AKHIR untuk HTTP (penjaga harga, RPC FW, RPC Solana); WS FW tetap QuickNode (push hemat); penghitung per jam di log "QuickNode … ≈ N kredit" + kv quicknode_<tgl>; evaluator harian memperingatkan bila > 2,5 jt/hari.

UKUR 27 Sep 03:27–04:27: robinhood ws 250, bsc ws 42, http 0 ≈ 5.840 kredit/jam ≈ 4 jt/bulan (perkiraan ×20/notifikasi) — jauh di bawah 80 jt; 6,13 jt awal bukan dari bot.
