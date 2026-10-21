---
name: api-luar
description: 5 Okt 2026 API luar v1 untuk app lain boss — https://0xalpha.space/api/luar/v1, kunci via Telegram /apikey, docs/API-LUAR.md; bentuk jawaban wajib stabil
metadata:
  type: project
---

Boss 5 Okt 2026: "aku butuh api untuk appsku yang lain" (sinyal, beli wallet bagus, alert KOL, thesis KOL & konfluensi, cek CA).
Terpasang commit ed06d9c: `src2/dashboard/apiLuar.ts`, endpoint /sinyal, /beli-wallet, /alert-kol, /thesis-kol(/:ca), /konfluensi
(tingkat top|semua), /cek/:chain/:ca, /aliran (SSE ?key=). Kunci = `/apikey baru <nama>` di chat pribadi bot (config apiLuar.kunci hanya
sha256), batas 120/mnt + Cek CA baru 30/jam per kunci, CORS *, login Basic dashboard dilewati hanya untuk /api/luar. Uji: uji-api-luar.ts (27).
Diukur di server 5 Okt: semua endpoint 3–530 ms (beli-wallet paling berat). Field `logo` (5 Okt, commit 729de3b): URL gambar DexScreener CDN dari tabel token_logo, job logo-token (60 dtk, ≤ 3 permintaan, tanpa GMGN); null = belum/tidak ada gambar (cek ulang 6 jam).

**Why:** aplikasi lain boss bergantung pada bentuk jawaban ini.
**How to apply:** jangan ganti/hapus field /api/luar/v1 — hanya tambah; perubahan bentuk = v2 baru. Perbarui docs/API-LUAR.md setiap menambah
field/endpoint. /api/v2 tetap milik dashboard dan boleh berubah. Lihat [[konfluensi-top-trader]].
