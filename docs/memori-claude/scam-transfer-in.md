---
name: scam-transfer-in
description: "Aturan user 10 Sep 2026 — mayoritas top holder \"didebu\" (dikirimi, bukan beli) DAN KOL/fomo hanya dikirimi tanpa satu pun membeli = pasti scam → TOLAK di semua jalur"
metadata: 
  node_type: memory
  type: feedback
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-10T14:12:54.468Z
---

User: "jika sebagian besar holder adalah tx in dan para fomo kol tidak beli hanya dikirim (transfer in) maka dipastikan itu
token scam". Operator menebar token ke wallet KOL/smart money supaya tampak dipegang orang besar.

**Why:** holder count & "ada KOL" bisa dipalsukan lewat transfer; yang tidak bisa dipalsukan adalah buy_tx_count.

**How to apply:** `src2/keputusan/scamTransferIn.ts` (murni): total top trader GMGN ≥5, didebu ≥50 %, ada ≥1 KOL (tag GMGN
kol/renowned/smart_degen atau wallet fomo terverifikasi) dan KOL beli = 0 → alasan scam. Dipakai: gerbang distribusi
(bendera SCAM_TRANSFER_IN, tolak, −40), hard filter runner (KeamananMasuk.scamTransferIn), saringan F4/F5 lewat cekPerilaku
(baca gmgn_json), Cek CA (cek ke-10 "holder beli sungguhan"). fakta.ts menyimpan traderKolCount/KolDidebu/KolBeli/
KolDidebuWallets ke gmgn_json. Didebu banyak TANPA KOL tetap hanya penalti lama (HOLDER_DIDEBU_BANYAK). Contoh nyata
saat dipasang: UBIK (Robinhood) 20/30 didebu, 4/4 KOL didebu; $Elon (Robinhood, 10 Sep) sempat KANDIDAT/ENTRY 75 di dashboard
padahal 19/30 didebu & 2 KOL (XbtPika, smol_intern) hanya dikirimi — jalur runner-watch tidak pernah menarik top trader.
Solusi: `topTraderRingkas.ts` menarik token_top_traders 1×/6 jam saat naik ke KANDIDAT/ENTRY (kv rw_tt_<id>) → gmgn_json;
scam → tidak ada kartu/posisi R. walletQ juga dikalibrasi (dikenal A10/B5/C1 hanya yang masih pegang; early hanya A/B). Lihat [[fw-verifikasi-beli]].
