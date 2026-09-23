# Paper F Solana — aturan DIBEKUKAN 24 Sep 2026 ±03:45 WIB (arahan Astra, astra/jawaban/20260924-0410-…)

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
1. **Penerimaan data 72 jam** (sampai 27 Sep 03:45 WIB): hentikan pembukaan baru bila CA/timestamp salah, harga masuk basi,
   baris ganda, atau posisi keluar tidak bisa direkonsiliasi. Periksa: jeda alert→catat, harga masuk vs lilin 30 dtk.
2. **Prospektif 14 hari** (27 Sep → 11 Okt) + **pematangan 7 hari** untuk sinyal terakhir (→ 18 Okt).
   Evaluasi HANYA di akhir; aturan tidak diubah karena hasil sementara. Sampel kurang = belum konklusif (bukan diperpanjang/lolos).
3. Laporan akhir: median, total rekening, drawdown, modal terikat, rugi terburuk, tanpa pemenang terbesar, coverage,
   semua tidak_terisi/unknown — `conv_f` vs `conv_a`. Tidak ada live dari hasil ini tanpa keputusan pemilik.

Reproduksi backtest: `scratchpad/btAll.cjs`, `btAll2.cjs` (disalin ke docs/riset/skrip/), data `kol_alert.json` 23 Sep + `lilin-conv-v2.json`.

Tambahan 24 Sep 03:50 (kolom bukti, aturan tidak berubah): tiap posisi conv_* mencatat quote Jupiter nyata $5 (lite-api, beli→jual segera):
`q_harga_masuk`, `q_roundtrip_pct`, `q_ms`, `q_gagal` (migrasi 122) — dasar menilai jalur eksekusi Jupiter (tanpa fee bot 1 %/leg).

## Analisis sekunder DIDAFTARKAN SEBELUM data prospektif (24 Sep ±03:55 WIB)
Validasi independen (wallet_activity GMGN, 30 hari, 86 wallet KOL; definisi F sama; masuk t+2 mnt; 2×/7 hari; biaya $5):
F n83 → avg −33 %, median −75 %, menang 31 %. Per MC saat sinyal: <$20k n38 −50 % · $20–50k n23 −10 % · $50–200k n19 −34 %
· ≥ $200k n3 +28 %. Sinyal F copyfomo hampir semua ≥ $200k (n18: +30 %, 12 menang; $50–200k n4: −46 %).
→ Pada evaluasi akhir `conv_f` WAJIB dilaporkan juga terpisah untuk `mc_masuk ≥ $200k` vs `< $200k` (hipotesis: efek F hanya ada
di token yang sudah besar; averaging di token mikro = menangkap token mati). Aturan arm tidak diubah.

## Validasi independen (24 Sep ±04:00 WIB) — klaim profit F DITARIK
Wallet on-chain KOL copyfomo (38 wallet, 60 hari, aset rute dibuang): F ≥ $200k n34 avg −4 %; **sebelum 3 Sep (di luar sampel) n16 −21 %**;
sesudah n18 +12 %. Pembanding A −35…−43 %. F = ±30 poin lebih baik dari A, tetapi tidak untung bersih. Arm paper tetap berjalan beku.
Rincian: astra/permintaan/20260924-0430-validasi-F-dan-multihop.md.
Pembanding lain (60 hari on-chain KOL copyfomo, biaya Jupiter, 2×/7 hari): KOL ke-2 ≤24 j n213 −13 %; KOL ke-3 n71 −25 %;
beli pertama ≥ $2k n379 −16 % (TP 1,5×: −5…−10 %). F satu-satunya pola KOL di sekitar impas/positif (n61 +6 %).
