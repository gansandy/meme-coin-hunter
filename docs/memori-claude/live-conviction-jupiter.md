---
name: live-conviction-jupiter
description: "24 Sep — jalur live conviction Solana (varian \"CV\") + eksekutor Jupiter terpasang di server, SEMUA SAKLAR MATI; syarat & urutan nyala; pintu pusat mode hanya-data"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-24T12:25:19.382Z
---

Terpasang 24 Sep 19:11 (commit 77bd3d5):
- **Live conviction ("CV" di kode; ke pemilik tulis "live conviction", pemilik melarang singkatan).**
  - Kartu conviction Solana: masuk di harga kartu, jual SEMUA di 3×, tanpa stop, keluar hari ke-7.
  - $10/posisi, maks 5 terbuka, rem rugi total $30 mematikan saklar.
  - Kembar paper: ujiKertas `conv_kartu3x_semua`.
  - Dasar: backtest 104 kartu matang Solana +73 %/posisi; semua kartu +9,4 %. Stop, potong cepat, dan ikut jual KOL semuanya lebih buruk (docs/riset/skrip/konviksi-bt/HASIL*.md).
- **Pintu pusat beliLiveInti:** selama hanyaData.aktif, beli live DITOLAK untuk varian di luar `hanyaData.varianIzin`. Live conviction dinyalakan sendirian dengan varianIzin ["CV"], tanpa mematikan mode hanya-data.
- **Skrip nyala (JANGAN dijalankan tanpa perintah pemilik):** scratchpad hd-nyala-live-conviction.ts.
  - Isinya: varianIzin CV; jobIzin live/live-cepat/live-cv; gmgnTrade.aktif; cv.aktif; cv.mcapMaksMasukUsd 0 (backtest: kartu > $1 jt tetap +27 %).
  - Butuh restart saat live = 0.
- **Eksekutor Jupiter** (pemilik "saya ijinkan" & "saya izinkan deploy penuh"):
  - `gmgnTrade.cv.eksekutor` gmgn | jupiter | jupiter-simulasi; baku gmgn.
  - Kunci: file config/solana-kunci.json di server, chmod 600, DITARUH PEMILIK (wallet baru khusus bot, $30–50).
  - Urutan uji: jupiter-cek.ts pubkey/saldo/simulasi → jupiter-simulasi → $2 nyata → $10.
  - Tidak ada order TP di sisi server; bot yang menjual (job live-cv 30 dtk).

**Why:** pemilik ingin profit otomatis dan eksekusi termurah (GMGN ±3,6 %/putaran $10). Classifier Claude Code memblokir pembangunan/deploy kode transaksi sampai pemilik mengizinkan secara eksplisit di chat.
**How to apply:**
- Jangan pernah menyalakan live atau mengirim transaksi sendiri; pemilik yang memberi perintah per langkah.
- Evaluasi paper conv_kartu3x_semua dulu (26 Sep); saat itu ingatkan pemilik soal syarat (wallet, kunci, paper positif).
- Terkait [[mode-hanya-data]], [[profit-v1-progres]].
