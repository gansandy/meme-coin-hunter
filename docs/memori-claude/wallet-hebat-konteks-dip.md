---
name: wallet-hebat-konteks-dip
description: 12 Sep 2026 sore — FW terpilih (FWT) untuk wallet KOL kuat on-chain, evaluator wallet hebat (hit rate + early) harian, bonus walletQ, dan temuan setup user "KOL masuk saat harga ≥30 % di bawah puncak 6 jam → 71 % ≥2×" (konteksDip di kartu F4)
metadata:
  type: project
---

**Permintaan user 12 Sep sore:** beli kecil wallet hebat = sinyal kecil (masuk penilaian); bikin FW terpilih; daftar wallet hebat harus
bertambah; penilaian harus diukur dari sisi EARLY; setup "turun → banyak jual tapi diserap banyak address → flat → KOL masuk saat harga
rendah" (PDF Mage absorpsi/reakumulasi) harus jadi sinyal entry.
**Terpasang (commit 5e8e430, 2a4578d; migrasi 051):**
- FWT (`fomoWallet.fwTerpilih.handles` = fibs, songz, fmpumpguy, ineedtowin, DipWheeler; minBeliUsd 100; hanya beli pertama; slot 6) — paper.
- `src2/belajar/walletHebat.ts`: job `wallet-hebat` (cek tiap 30 mnt, hitung tiap 24 jam, 14 hari) → tabel `wallet_hebat`, kv
  `wallet_hebat_daftar` (≥8 beli & ≥60 % ≥1,8×), laporan Telegram kandidat baru (bukan inti/FWT, early ≤0,6) 1×/7 hari/handle; `/wallethebat`.
- walletKonfirmasi: `walletHebat` set → +8 per wallet hebat yang ikut beli (maks 16) di komponen dikenal.
- `src2/belajar/konteksAlert.ts` `konteksDip(tokenId, harga)`: drawdown vs puncak 6 jam (token_snapshots), absorpsi (mikro 60 mnt), flat 45 mnt,
  holder; kelas dip/dip-tengah/dekat-puncak/tanpa-riwayat; dicatat kv `konteks_posisi_<id>` & baris "📉 Konteks" di kartu F4.
**Bukti setup (14 hari, 713 alert inti RH+BSC, 270 punya riwayat 6 jam):** dip ≥30 % → 79 % ≥1,8×, 71 % ≥2×, 40 % ≥3×, rata 4,4×;
turun 10–30 % → 63/59 %; dekat puncak ≤10 % → 52/47 %; tanpa riwayat 53/47 %. Absorpsi+flat penuh hanya 2–3 sampel (butuh mikro).
**How to apply:** langkah berikut yang masuk akal = prioritas/bonus entry untuk alert kelas "dip" (dan live). Belum diterapkan sebagai
saringan — kumpulkan dulu lewat kv konteks_posisi. Evaluasi trader/wallet: pakai hit rate di harga alert/beli + early, bukan PnL paper.
