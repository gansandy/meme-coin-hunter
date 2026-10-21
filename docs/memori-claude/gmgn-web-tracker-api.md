---
name: gmgn-web-tracker-api
description: "Cara baca/hapus wallet di GMGN tracker boss lewat browser (token tgInfo, unfollow_wallet); audit 13 Okt"
metadata:
  node_type: memory
  type: reference
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-10-12T22:45:05.984Z
---

GMGN web (browser pane, boss login): token = JWT di localStorage `tgInfo` → header `authorization: Bearer`. Query string ambil dari
entri performance `following_wallets_v2`. Daftar: GET `/api/v1/follow/following_wallets_v2?…&network=<sol|bsc|robinhood>&limit=100`.
Hapus: POST `/api/v1/follow/unfollow_wallet?…` body `{chain, wallet_addresses:[…], remark_addresses:[]}` (EVM: kirim per chain bsc/robinhood/base).
Tambah dengan nama/emoji/grup: tombol Import → textarea JSON `[{address,name,emoji,groups}]` → Confirm.

13 Okt audit: dihapus ResellCalendar 0x8eaee4 (label GMGN X, 0 trade) & 0xavast 0xee190b (tanpa bukti, dipakai 3 handle lain);
ditambah ResellCalendar 0xf7c0d9 (trenches+struk). Meragukan (wallet sama dicocokkan ke 2 handle): unipcs 0x56764d, picadura 0x397ddb,
corleonefnf 0x24e7a8 — dibiarkan. Lihat [[wallet-wajib-terverifikasi]].

Ganti nama: POST `/api/v1/remark_wallet_v2?…` body `{chain, remark_addresses:[[addr, nama, ""]], operation_type:"name"}` (Import TIDAK menimpa nama lama).
13 Okt: wallet trader yang diblokir penuh dihapus dari GMGN (Solana 16, EVM unipcs/fartmansacks/corleonefnf/theveeman); EVM yang diblokir
satu chain diberi nama `★nama ⛔RH` / `⛔BSC`. Blokir sinyal = config uji.handleBlokirChain (rugi GMGN > $30K per chain, picadura hanya BSC).

18 Okt: grup "copy trade" (emoji 🧲) dibuat lewat Import (groups:["copy trade"] membuat grup otomatis; Import per chain = chain URL /follow?chain=X, tab Wallet → Import → Confirm). Isi: 8 BSC (*_BSC) + 2 SOL (*_SOL) pemimpin copy trade v7b; RH belum ada.
