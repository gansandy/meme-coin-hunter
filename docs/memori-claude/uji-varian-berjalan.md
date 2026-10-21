---
name: uji-varian-berjalan
description: "Status uji varian paper & live per 5 Sep 2026 — K/W/F/F4/F5 + varian b (trader baru) + FW (wallet Fomo di chain); 15 varian lama dibuang (arsip di server)"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-05T06:55:59.381Z
---

Per 5 Sep 2026 14:15 WIB varian uji yang JALAN (semua paper; live GMGN dimatikan user 5 Sep pagi,
sinyal W/F/F4/F5/FW dikirim ke akun Telegram kedua @globalsquad):
- **K** kucing/anjing, **W** bandarmology (bot/sniper/bundler/wash dikecualikan lintas chain,
  fresh_wallet tetap dipakai) — hanya BSC (`uji.chains`).
- **F** alert copyfomo TP+30%; **F4** = sinyal F dengan +43%/40%, +130%/30%, sisa trailing 35%,
  SL 35% (Robinhood + BSC); **F5** = BSC token dewasa (umur ≤ 7 hari, MC ≤ $20 jt).
- **Fb/F4b/F5b** = aturan sama untuk trader copyfomo BARU (di luar kv `trader_inti`) agar tidak
  mencemari angka F4; nilai lewat `/trader 24`, pangkas yang jelek.
- **FW** (dibangun 5 Sep 14:15, user: "jangan campur ke W"): wallet asli trader copyfomo
  ditemukan dari alert ↔ top trader GMGN (`fomo_wallet`), lalu dipantau langsung di chain
  (eth_getLogs RPC publik tiap 5 dtk) → posisi paper FW dengan exit F4; `/fomowallet`
  menunjukkan berapa detik FW mendahului alert copyfomo (terukur 98 dtk pada 1 sampel).
- **FF** (5 Sep 18:10, user: "ambil posisi dari sinyal yang lebih dulu masuk"): satu posisi per token
  dari yang lebih dulu — deteksi chain FW atau alert copyfomo lolos F4 (trader inti); sinyal kedua
  diabaikan. F4 & FW tetap jalan sebagai pembanding.
DIBUANG kode+data 4 Sep (user: "tidak efektif"): E, G, R, X, Y, Z, Q, V, N, F2, F3, W3, H, A/B/C;
arsip `/opt/memehunter/data/arsip/varian-dibuang-2026-09-04.json.gz`; user kemudian menyesal —
pemulihan bertahap (F2 tier wallet, Q genuine flow, V gelombang, S second wave, Z screener)
disepakati "nanti", belum dikerjakan. F/W/K tetap beku ([[fwk-beku]]).

**Why:** F-type satu-satunya yang konsisten profit (5 Sep pagi: F 34/36, F4 30/33 di Robinhood);
W BSC rugi karena wallet busuk; user ingin data BSC bersih dan kecepatan melebihi copyfomo.
**How to apply:** jangan menghidupkan kembali varian yang dibuang tanpa arahan user; eksperimen
baru = varian baru dengan kode baru (jangan ubah F/W/K). Nilai K/W/F BSC dari posisi setelah
4 Sep 17:50 (sebelumnya terdistorsi [[latensi-pantau-posisi]]). Lihat [[live-gmgn]],
[[wallet-bsc-smart]].

**12 Sep 2026 sore (user "ok k matikan di semua chain. FW matikan"):** `uji.kucingAnjing=false` (K mati semua chain; 14 hari K RH
kucing 275 posisi −$850, anjing 189 −$653, BSC kucing −$144, anjing −$131 — masuk hanya karena nama token) dan
`fomoWallet.bukaPosisiFw=false` (saklar baru commit 1cdc49b: varian FW tidak membuka posisi, tape fomo_wallet_tx TETAP direkam
karena dipakai memori wallet/walletKonfirmasi/runner konteks/watchlist — JANGAN matikan fomoWallet.aktif). W tetap jalan
(BSC +$126/210 posisi, RH −$138, Solana −$57; tiga posisi terbaik +$474, sisanya −$552).
Varian aktif kini: F4 (induk), F4R (live RH), F4b/Fb (uji trader baru), F4S/F4Sb (Solana paper), F5/F5b, FF, W, R (paper RH+BSC),
KP (KOLplus), T (rekam), F (beku). Live: Robinhood F4R saja.
