---
name: audit-live-14sep
description: "14 Sep 2026 live RH rugi −$80 (12 posisi); dipasang atas perintah user: blokir picadura di Robinhood, anti-kejar 1,3× harga beli trader; SL & moonbag tanpa SL TIDAK diubah (user menolak)"
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-14T09:38:29.085Z
---

**Audit 14 Sep 2026 (live Robinhood, sejak 00:00 WIB):** 12 posisi, 3 untung, −$80,41. picadura 6 posisi −$60,47; lima posisi dibeli
1,39–1,66× harga beli trader (−$43); VLAD/TWIN/DARWIN dijual stop cadangan GMGN −50 % di −54…−59 % (label log salah "JUAL_LUAR_BOT").
Wallet RH tersisa ±0,0114 ETH ≈ $29; SOL masih 0 (kiriman $70 belum masuk). Live RH sejak 12 Sep: 34 posisi −$49,73.
Simulasi exit (jalur per menit, biaya 3 %): SEMUA aturan TP rugi pada entry live → masalah utama entry. TP1 +60 % terbaik di grid (TP2 150).

**Keputusan user (jawaban 1–4):**
1. ok → `uji.handleBlokirChain {robinhood: ["picadura"]}` (default kode; alertFomo mengabaikan alert handle itu di chain itu, alert tetap disimpan). Solana tetap diikuti.
2. ya → `gmgnTrade.antiKejarTraderKali 1.3`: di `eksekutorLive` setelah anti-kejar lama, quote > 1,3× harga beli trader → lewat.
   Harga trader dari `harga_sinyal_<pos>.trader`; F4R kembar kini menyalin trader dari F4 (`bukaF4RKembar`), posisi lama fallback `uji_posisi.kembarF4`.
   Dasar: 91 posisi live tutup — ≤1,2× +$161, 1,2–1,4× +$37, >1,4× −$27.
3. no → SL live −30 % TIDAK dipasang (lantai F4R & loss_stop GMGN tetap).
4. no → moonbag tanpa SL tetap (bukan trailing 40); TP1 tetap +43 % (user bertanya "TP1 di berapa?", data menyarankan +60 %, belum diputuskan).
TP2 150 (lihat [[f4r-tp2-moonbag]]). Terkait [[alert-min-450-vlad]], [[jangan-tambah-aturan-dulu]] (user sendiri yang meminta perubahan ini).
