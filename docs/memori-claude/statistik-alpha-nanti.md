---
name: statistik-alpha-nanti
description: "Rencana user (5 Sep 2026 malam): statistik pemicu per posisi F — trader/wallet alpha mana yang memicu, backtest dari histori alert & harga, cari wallet yang layak jadi alpha; belum dibangun"
metadata:
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-05T16:27:43.426Z
---

User (5 Sep 2026 ~21:00 WIB): "nanti kita harus punya statistiknya — dari varian F ini wallet alpha
pemicunya siapa; cek dari history yang ada, backtest, cari wallet mana saja yang bisa dijadikan alpha."
Data yang SUDAH ada untuk itu: `kol_alert` (semua alert copyfomo: handle, token, ukuran, waktu, kelipatan),
`positions` + kv `varian_posisi_<id>` (pemicu trader dicari lewat alert ≤ 5 dtk sebelum buka — lihat
`ringkasTrader`), `fomo_wallet` (handle → wallet asli, bukti), `fomo_wallet_tx` (beli terverifikasi di
chain), `token_snapshots` (jalur harga/likuiditas), `sinyal` (label 1/6/24 jam), candle GMGN.
Kekurangan: pemicu belum disimpan eksplisit di posisi (kv `pemicu_posisi_<id>`: alert id, handle,
harga saat alert) dan harga sesudah alert belum dihitung sistematis (+5m/+30m/+1j/+4j/maks).
Rencana backtest: per trader & per wallet → return maju dari harga alert, win-rate aturan F4, skor alpha;
silangkan dengan top trader GMGN untuk wallet yang membeli SEBELUM alert (pemimpin, bukan pengikut).

**Why:** user ingin memangkas trader jelek dan menemukan alpha dari data, bukan tebakan.
**How to apply:** saat diminta, mulai dari menyimpan pemicu di posisi (murah) lalu alat backtest
`src2/alat/backtest-alpha.ts`; jangan mengubah aturan F/F4 saat menganalisis. Lihat
[[uji-varian-berjalan]], [[fw-verifikasi-beli]].

**Arahan user 6 Sep 2026 17:15 WIB (rencana):** untuk semua varian, nilai wallet SATU PER SATU setelah data
banyak; wallet yang terbukti profit (dari varian mana pun, termasuk BSC) dikumpulkan jadi satu varian baru
yang profitable "seperti F4". BSC wajib disiapkan: "season akan berganti ke BSC, kita harus siap sebelum itu";
user sedang mencari sumber pelacak wallet BSC profitable (riset web deep-research diluncurkan 6 Sep 17:20 WIB,
run wf_54203200-a0e). Prasyarat data: setiap posisi harus menyimpan pemicunya (handle/wallet & sumber) —
F/F4 via kol_alert ±20 dtk, FW via fomo_wallet_tx.posisi_id, W/K via kv poswatch_<pos>. Fakta jam sinyal
(3 hari, WIB): alert ≥$500 & posisi F4 ramai 00–06 dan 20–23 WIB (jam AS), sepi 12–19 WIB.
