---
name: index-html-cek-sintaks
description: 12 Sep 2026 — tabel leak.me menambah `const dl` ganda di muatAlpha → seluruh skrip inline index.html gagal parse, dashboard kosong 1,5 jam tanpa pesan; selalu cek sintaks skrip inline setelah mengedit index.html (kini ada di uji-dashboard)
metadata:
  type: feedback
---

Gejala: semua bagian dashboard kosong, tidak ada error di server, API sehat (utama 239 KB 1,3 dtk). Penyebab: SyntaxError di skrip
inline (deklarasi `const dl` dua kali dalam satu fungsi) → browser tidak menjalankan skrip sama sekali, jadi spanduk error pun tidak
muncul. Ketemu dengan `node --check` pada skrip yang diekstrak dari index.html.
**Why:** index.html adalah satu skrip inline besar; satu kesalahan sintaks mematikan semua tab, dan uji-dashboard hanya menguji API.
**How to apply:** setelah mengedit index.html, jalankan `npx tsx src2/alat/uji-dashboard.ts` (kini memuat cek parse via vm.Script) atau
ekstrak skrip lalu `node --check`. Nama variabel di fungsi besar seperti muatAlpha/muatUtama: pakai nama unik (dlk, dtm…), cek
`grep -n "const <nama> " index.html` dulu. Berkas statis bisa dideploy tanpa restart (fastifyStatic membaca disk), tapi versiUi tidak
berubah → user harus muat ulang manual (Ctrl+F5).
