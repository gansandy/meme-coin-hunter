# Rekonsiliasi paper vs riset (17 Sep 2026) — kenapa `positions` mencatat untung padahal risetnya rugi

**Masalah (hasil-h butir 8).** Tabel `positions` mencatat **+$3.551 atas 3.582 posisi tertutup** pada jendela 14 hari yang sama
ketika riset independen (SINTESIS, hasil-a…h, `lib-bt` dengan fee nyata) menyimpulkan bahwa **ikut alert KOL RUGI setelah biaya**.
Gerbang paper→live (`edgeTrader.ptSiapTick`) membaca `positions`, jadi bias ini bisa menyalakan uang nyata secara keliru.

**Cara ukur.** `src2/belajar/rekonPaper.ts` menilai ulang tiap posisi tertutup dengan aturan lib-bt, **tanpa mengubah tabel**:
masuk di **snapshot pertama ≥ opened_at + 45 dtk** (× 1+slip), rencana exit **milik posisi itu sendiri** (`sl_pct`, `tp_json`,
`trailing_pct`), jendela sampai `closed_at`, **SL diisi di min(level, harga)**, TP hanya terisi bila ada snapshot **benar-benar ≥
level**, fee `FEE_DEFAULT` per chain. Sebab dipisah berlapis — tiap lapis hanya mengubah SATU hal:
`paper → A (fill jujur, entri paper, fee paper) → B (fee lib) → H (entri snapshot)`.
Skrip: `BT_DB="<...>/bt-data.db" npx tsx src2/alat/bt-rekon-paper.ts --json docs/riset/rekon-paper.json` (typecheck lolos).

## Selisih dan sebabnya — 1.934 posisi yang bisa direkonsiliasi

| | paper | konservatif | selisih |
|---|---|---|---|
| 1.934 posisi tertutup ber-varian & ber-token | **+$6.977** (menang 54 %) | **−$3.709** (menang 34 %) | **$10.686** |

| sebab | $ | % | isi |
|---|---|---|---|
| **(a) harga masuk basi** | **+4.406** | 41 % | paper beli di harga token yang tersimpan saat alert diproses; entri jujur (snapshot +45 dtk) **median 1,085×**, p75 1,33×, p90 1,71× lebih mahal — **57 %** posisi ≥ 5 % lebih mahal, **37 %** ≥ 20 % |
| **(f) tanpa jalur snapshot** | **+2.522** | 24 % | 180 posisi (paper +$1.806) tidak bisa diverifikasi → untung tidak diakui, rugi tetap dihitung |
| **(b) TP terisi di level** | **+1.953** | 18 % | TP paper terisi di `max(target×0,98, …)` begitu candle/2 tik menyentuh, walau snapshot tidak pernah mencapai level |
| lain (thesis stop, rug, "sisa") | +949 | 9 % | keluar oleh aturan yang tidak dimiliki riset, pada harga tik yang lebih baik dari snapshot |
| **(c) SL & trailing** | +762 | 7 % | pemicu candle penutupan → penembusan dalam tidak terbaca; riset mengisi di harga terburuk |
| **(d) fee & biaya tetap** | +94 | 1 % | slippage dasar paper 1 % vs lib 1,5 %, fee/tetap per chain — **bukan** penyebab utama |
| (e) posisi "DIBATALKAN (data)" | +0 | 0 % | 14 posisi; mekanisme lama sudah menetralkannya |

**Per varian (paper → konservatif):** F +2.696 → **−659**; F4 +1.991 → **−536**; FF +303 → **−691**; F4S +595 → **−122**;
F4R +514 → **−138**; F4b +172 → −233; Fb +278 → −338; AB −112 → **−468**; WE +88 → +2; FW +159 → +30; RA −189 → −151.
Semua varian berbasis alert jadi **negatif** — sesuai kesimpulan riset. Sisa 1.520 posisi (varian lama K/W/FW) tidak punya baris
`tokens` di ekspor dan tak bisa dinilai ulang di sini; di paper mereka **−$3.296**, jadi total DB +$3.551.

## Yang diubah di gerbang

`statPaperPt` sekarang = `statPaperKonservatif` (`rekonPaper.ts`), dan `ptSiapTick` memakai **PnL konservatif** untuk syarat nyala
(≥ 8 tutup, PnL > 0, menang ≥ 35 %) **dan** untuk saklar mati (10 terakhir negatif). Angka paper mentah tetap dicetak di kartu/log
sebagai pembanding, plus jumlah posisi tak terverifikasi. Efek pada data ini: syarat nyala **tidak terpenuhi** untuk satu pun varian
berbasis alert (semua konservatifnya negatif) — gerbang tertutup sampai ada aturan masuk yang benar-benar untung.
Uji: `npx tsx src2/alat/uji-rekon-paper.ts` (TP di level vs snapshot lebih rendah, SL menembus, lantai ongkos $40 Solana 8,28 %
vs riset 8,54 %, entri basi, posisi tak terverifikasi, gerbang).
