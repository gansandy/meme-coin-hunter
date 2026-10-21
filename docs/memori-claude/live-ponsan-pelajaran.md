---
name: live-ponsan-pelajaran
description: "Live F4 pertama 6 Sep 2026 ($Ponsan): paper masuk harga DexScreener basi, live terisi +96% lebih tinggi, SL server GMGN −40% jual di dip lalu token 2× — perbaikan: harga masuk = pool on-chain, anti-kejar 40%, exit live oleh GMGN, rekonsiliasi saldo; backtest: tanpa SL tidak lebih baik"
metadata:
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-05T17:42:05.793Z
---

6 Sep 2026 00:16 WIB, live F4 pertama setelah jaring pengaman: $Ponsan. Paper masuk 0,000424 (DexScreener
saat alert), live terisi 0,000829 (+96%: token terbang detik-detik setelah alert). 61 dtk kemudian dip −40%
dari beli live → loss_stop GMGN menjual 100% (−$8,26 termasuk gas); token lalu 2×; paper +$15; dua jual
TP live gagal "GEvmInsufficientTokenBalance". Perbaikan terpasang 00:45:
- `bukaPosisiUji`: harga masuk paper = harga pool on-chain saat itu (semua varian); kv `harga_sinyal_<pos>`.
- `gmgnTrade.antiKejarPct` 40: quote > sinyal×1,4 → beli live dilewati (lebih rendah tetap dibeli; user).
- Exit live dipegang GMGN penuh relatif harga beli live (TP tiap tier hold_amount, trailing sisa, SL rencana);
  cermin bot melewati SL/TP/SISA bila order pengaman tercatat; thesis/rug/manual tetap, cek saldo dulu.
- `rekonsiliasiPosisiLive`: saldo token < dibeli×sisa → cari tx keluar, nilai = selisih saldo native per
  blok → trade "PENGAMAN_GMGN", tutup posisi bila 0 (GMGN tidak menampilkan order tertutup).
Backtest `src2/alat/backtest-sl.ts` (candle 1 mnt GMGN per potongan 240 mnt, 48 jam, exit F4):
F4 57 posisi: SL35 +$1298 (58% menang) ≈ SL50 +$1300 > tanpa SL 240 mnt +$1282 (rugi>50% 11 vs 8) >
tanpa SL 720 mnt +$961. F 106 posisi: SL35 +$4424 > tanpa SL +$4346 > 720 mnt +$3497. Kesimpulan: SL 35
dipertahankan; menahan lebih lama merugikan. (Bias: harga masuk paper lama optimis; berlaku sama semua.)

**Why:** user: "tokennya naik kencang tapi malah kena SL" → penyebabnya harga masuk paper tidak nyata +
SL server relatif harga live; user minta anti-kejar & backtest tanpa SL.
**How to apply:** jangan kembalikan harga masuk paper ke DexScreener; jangan cerminkan SL/TP live dari
paper bila order GMGN ada; nilai FW/F4 live dari tabel live_positions (usd_out nyata), bukan paper.
Lihat [[live-gmgn]], [[penjaga-harga]].
