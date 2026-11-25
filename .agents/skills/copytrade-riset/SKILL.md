---
name: copytrade-riset
description: Prosedur riset, simulasi, dan audit pemimpin copy trade GMGN (Solana, BSC, Robinhood) dengan simulator copytrade-replay-v2, validasi dua periode kalender terpisah, dan verifikasi UI GMGN.
---

# Riset & Evaluasi Copy Trade GMGN

Agenda utama boss: **profit nyata dari copy trade GMGN** (wallet boss: `<WALLET_SOL_PEMILIK>`). *(Bukan nasihat keuangan.)*

## Aturan Validasi Wajib (Anti-Overfit)
1. **Gunakan `docs/alat-riset/copytrade-replay-v2.cjs`** sebagai mesin replay utama (sudah memperbaiki 8 celah `gmgn-copytrade-lib.js`: memisahkan transfer keluar dari jual, menyamakan horizon candle & event, memodelkan fee tetap per eksekusi, memisahkan cash flow vs posisi terbuka).
2. **Dua periode kalender eksplisit (beku):** Jangan pisah pakai median entry; bekukan batas tanggal Minggu 1 (lama) dan Minggu 2 (terbaru). Setelan yang hanya untung di satu periode = **DITOLAK (overfit)**.
3. **Entry realistis:** Perhitungkan penyalin lain di detik yang sama (`[t0, t0+1]`), slippage, fee beli/jual, dan priority/tip per eksekusi. Kalibrasikan dengan fill nyata boss.
4. **Cocokkan dengan UI GMGN sebelum melapor:** Baca header 7D Realized PnL, Win Rate, Total PnL, Unrealized, dan red flags (`Didn't buy`, `Sold > Bought`, `Buy/Sell in 5s`) langsung dari halaman wallet GMGN.
5. **Transparansi sampel:** Catat jumlah token yang gagal diambil / ditolak dan alasannya; jangan diam-diam membuang token rugi.

## Alur Kerja Standar
1. Baca status terakhir di `AGENTS.md` dan `docs/alat-riset/20261021-serah-terima-review.md`.
2. **Pembagian peran browser (penting):**
   - Subagent `browser` Antigravity **hanya untuk membaca/verifikasi UI** GMGN & X (tidak mendukung `page.evaluate()` / JS fetch massal).
   - Untuk menarik data mentah 14 hari + candle same-origin GMGN, minta boss menjalankan skrip siap pakai `docs/alat-riset/tarik-wallet-rh-konsol.js` di DevTools Console tab GMGN yang sudah login (auto-download JSON ke `Downloads`), lalu jalankan evaluasi offline memakai `docs/alat-riset/uji-broke-v2.cjs` (`copytrade-replay-v2.cjs`).
3. Jalankan uji unit offline bila mengubah simulator: `node docs/alat-riset/copytrade-replay-v2.test.cjs`.
4. Laporkan dalam tabel ke boss: alamat wallet **lengkap**, hasil Minggu 1 vs Minggu 2, max losing streak, jumlah entry/hari, dan status kecocokan dengan UI GMGN.
5. Perbarui temuan di `AGENTS.md` / `.claude/skills/riset-token/temuan.md` setelah selesai.
