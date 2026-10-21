---
name: second-wave-hunter-pdf
description: "PDF \"mage-cli Solana Second Wave Hunter\" (user, 4 Sep 2026) — pipeline second-wave untuk runner lama dengan drawdown 50–85%; user: \"bisa diterapkan nanti\""
metadata: 
  node_type: memory
  type: reference
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-03T22:00:34.475Z
---

File: `C:\Users\Sandy\Downloads\mage-cli_Solana_Second_Wave_Hunter.pdf` (7 halaman; teks
diekstrak dengan pypdf, ringkasan di docs/ARSITEKTUR-V2.md bagian "RENCANA: Second-Wave Hunter").
Inti: universe MC $80k–3 jt, liq ≥ $25k, umur ≥ 24 jam → prior run terbukti → drawdown 50–85%
→ gerbang keamanan keras → struktur (HL/base/reclaim) → volume dry-up lalu kembali → holder &
SM flow → skor 6×(0–2) lolos ≥ 8 → entry base-dip/reclaim → invalidasi lantai base → TP1/TP2.
17 Sep 2026 — DIUJI SETIA & **TIDAK LOLOS**. Uji lama (backtest-gelombang2, F4R) tidak pernah menguji PDF ini:
semestanya token ber-alert KOL <1 jam (kategori yang PDF TOLAK), drawdown 70/80/90 %, exit persen-tetap.
Uji setia `src2/alat/bt-sw.ts` (Solana, 15 hari): 98 kandidat/98 token unik, n 89, menang 7 %, −$96,7 @$8
(−$300,8 @$38), replay $40 → $7,17 (MDD −82 %); 0/36 grid exit, 0/30 sensitivitas ±20 %, p acak-sesudah 0,385.
Varian paper `src2/belajar/secondWave.ts` (kode SW, config `sw`, job 60 dtk) dipasang **`aktif=false`**, hanya
pindai+kartu 🌊; TIDAK di `pt.varianGerbang`. Uji ulang ≥22 Sep. Rincian: docs/riset/RANCANGAN-SW.md & hasil-sw.md.
