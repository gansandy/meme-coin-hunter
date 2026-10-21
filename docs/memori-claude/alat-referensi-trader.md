---
name: alat-referensi-trader
description: Daftar alat/situs yang dipakai trader profit (mage @magersih dkk) — referensi sumber data per address; status dipakai/belum
metadata:
  type: reference
---

Dikumpulkan 23 Sep 2026 dari postingan yang dikirim pemilik:
- **arctools.fun/trade** — alat dagang/terminal chain Arc. Pemilik: "disimpan saja tapi ga usah fokus arc untuk saat ini". JANGAN dibangun sekarang.
- **degentape.com** — tape publik trade wallet yang dilacak, semua chain termasuk Solana (trader, follower, CA, tx). Calon perekam beli per wallet Solana. Belum dibangun.
- **Phanes bot** (Telegram, dipasang di GRUP) — siapa pun yang mem-paste CA di grup dicatat Phanes sebagai caller; bot membalas status CA (MC, top holder, top wallet, dll.) dan kartu "TOKEN [154x] ├ caller └ MC awal → ATH (umur)". Bisa diurai buku call bila pemilik masuk grup yang memakainya (penjelasan pemilik 23 Sep).
- **degentape.com API publik** (dipelajari 23 Sep): `GET /api/tape?chains=solana,robinhood&limit=300&window=30d&before=<id>`, WebSocket `/ws`; baris Solana: kolom `wallet` = alamat EVM akun Fomo, alamat Solana asli di kolom `solana`. Perekam sedang dibangun.
- **BeBot / basedbot.app (@dotmage)** — kartu scan "MC saat scan → kini, xN, durasi".
- **rhtrenches.com** (Robinhood, sudah direkam), **circletrenches.com** (Arc, tidak dipakai), **copyfomo** (sudah), **covetrade** (eksekusi, dipakai mage).

**How to apply:** saat membangun sumber data per address, cek daftar ini dulu; Arc tetap di luar fokus sampai pemilik bilang. Terkait [[mode-hanya-data]].
