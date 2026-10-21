---
name: server-typecheck-file-nyasar
description: tsc di server gagal karena dua file nyasar yang tidak ada di repo lokal; bot tetap jalan (tsx tanpa build)
metadata:
  type: project
---

Di server /opt/memehunter, `npx tsc --noEmit -p tsconfig.json` gagal (7 Sep 2026) karena dua file yang TIDAK ada di repo lokal:
`src2/sesiPengguna.ts` (salinan nyasar; yang benar `src2/telegram/sesiPengguna.ts`) dan `src2/alat/riset-beli-kecil.ts` (skrip riset).
Service = `npm start` → `tsx src2/index.ts`, tanpa build, jadi galat ini tidak menghalangi bot.

**Why:** supaya deploy berikutnya tidak salah mengira patch yang rusak; typecheck yang sahih adalah di laptop.
**How to apply:** typecheck lokal sebelum scp; di server cukup pastikan galat hanya di dua file itu, atau hapus keduanya setelah dicek tidak diimpor. Lihat [[bot-jalan-di-server]].
