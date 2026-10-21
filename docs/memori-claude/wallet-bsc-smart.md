---
name: wallet-bsc-smart
description: "Cara & hasil pencarian wallet bagus non-bot di BSC (4 Sep 2026 malam) — 17 wallet lolos dari 133, disimpan di wallet_watch label \"smart-bsc inti|percobaan\"; Fomo/Moby tidak berguna untuk BSC"
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-04T11:30:21.290Z
---

Sumber yang bekerja untuk BSC: feed GMGN smartmoney & KOL (`/v1/user/smartmoney|kol?chain=bsc`,
bobot 1) + pembeli awal token BSC kita yang naik ≥3× (wallet_play). Fomo (leaderboard tanpa chain,
tape Solana) dan Moby (Solana) tidak berguna. Saringan per wallet (`wallet_stats` 30d, bobot 3):
> 30 tx/hari = bot; wajib ≥10 beli & ≥5 jual; realized ≥ $500; tanpa tag bot/sniper/bundler/rat;
kluster samaran = ≥3 token sama dimasuki dalam 90 dtk → simpan wallet utama saja.
Hasil 4 Sep: 133 dinilai → 89 bot, 9 samaran, 31 realized kecil → 17 lolos (8 inti ≤15 tx/hari,
9 percobaan) → wallet_watch chain bsc, label `smart-bsc …`, bahan varian W. Skrip di
/root/cari-wallet-bsc*.cjs (server); ulangi tiap beberapa hari agar daftar segar.

**Why:** user mau trade live di BSC dan minta wallet bagus "seperti di Robinhood", bukan bot atau
penipu bermulti-wallet. 2/3 "smart money" GMGN di BSC ternyata bot frekuensi tinggi.
**How to apply:** 0xe408… (realized $330k/30h, tag top_holder) curigai insider — pantau, jangan
ditiru buta. Wallet 'runner:%' BSC (termasuk alamat burn 0x…dead) sudah dinonaktifkan. Lihat
[[uji-varian-berjalan]], [[live-gmgn]].
