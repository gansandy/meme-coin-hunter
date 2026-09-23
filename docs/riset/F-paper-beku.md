# Paper F Solana — aturan DIBEKUKAN 24 Sep 2026 ±04:40 WIB (arahan Astra, astra/jawaban/20260924-0410-…)

Hipotesis (eksplorasi data lama, BUKAN bukti): sinyal F = KOL copyfomo yang sudah ≥ `conviction.minBeliAveraging` beli dan
belum pernah jual membeli lagi di MC ≤ 50 % MC beli tertingginya. Backtest 3–23 Sep (per token, n22, biaya eksplisit $5):
jual semua 2×, tanpa SL, 7 hari → rata-rata +16 %, tanpa 2 terbaik +9 %; pembanding beli pertama KOL −26 %.
Aturan tetangga (1,5×, 72 j, 3×) ≈ 0 → hasil utama bisa hasil memilih; karena itu hanya uji prospektif yang dinilai.

## Arm (tidak boleh diubah selama periode)
| Arm | Sinyal | Masuk | Keluar | Rekening |
|---|---|---|---|---|
| `conv_f` | pemicu averaging Solana dengan beli KOL ke-4 atau lebih (= backtest nBeli > 3; kartu memakai ambang 3), TANPA saringan kartu, sinyal pertama per CA | harga GMGN saat sinyal diproses (±1–3 dtk sesudah alert) | jual SEMUA di 2× (high lilin 30 dtk 6 j pertama, lalu 15 mnt), tanpa SL, batas 7 hari (nilai = close hari ke-7) | $50 awal, $5/posisi, maks 10 aktif, berhenti buka bila ekuitas ≤ $25 |
| `conv_a` (pembanding) | beli PERTAMA KOL di token Solana, sampel deterministik 1/3 per CA (FNV-1a) | sama | sama | sama, terpisah |
Satu posisi per token, tanpa averaging; call KOL berikutnya hanya bukti tambahan.
Status: `aktif` / `tutup` / `tidak_terisi` (slot/batas rugi — tetap dicatat) / `unknown` (tanpa harga; bukan profit 0).
Biaya (nilai BERSIH): fee 2,25 %/leg (bot 1 % + pool 1,25 %, `feeTotalPct`) ×2 + biaya tetap $0,207/tx (`biayaTetapPerTxUsd`) ×2
→ `bersih = (x × 0,9775² × 5 − 0,414) / 5`. Belum dimodelkan: dampak harga pada $5 (≈0), tx gagal, TP tidak terisi di high lilin.

## Jadwal
1. **Penerimaan data 72 jam** (sampai 27 Sep 04:40 WIB): hentikan pembukaan baru bila CA/timestamp salah, harga masuk basi,
   baris ganda, atau posisi keluar tidak bisa direkonsiliasi. Periksa: jeda alert→catat, harga masuk vs lilin 30 dtk.
2. **Prospektif 14 hari** (27 Sep → 11 Okt) + **pematangan 7 hari** untuk sinyal terakhir (→ 18 Okt).
   Evaluasi HANYA di akhir; aturan tidak diubah karena hasil sementara. Sampel kurang = belum konklusif (bukan diperpanjang/lolos).
3. Laporan akhir: median, total rekening, drawdown, modal terikat, rugi terburuk, tanpa pemenang terbesar, coverage,
   semua tidak_terisi/unknown — `conv_f` vs `conv_a`. Tidak ada live dari hasil ini tanpa keputusan pemilik.

Reproduksi backtest: `scratchpad/btAll.cjs`, `btAll2.cjs` (disalin ke docs/riset/skrip/), data `kol_alert.json` 23 Sep + `lilin-conv-v2.json`.

Tambahan 24 Sep 05:20 (kolom bukti, aturan tidak berubah): tiap posisi conv_* mencatat quote Jupiter nyata $5 (lite-api, beli→jual segera):
`q_harga_masuk`, `q_roundtrip_pct`, `q_ms`, `q_gagal` (migrasi 122) — dasar menilai jalur eksekusi Jupiter (tanpa fee bot 1 %/leg).
