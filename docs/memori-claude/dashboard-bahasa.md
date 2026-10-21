---
name: dashboard-bahasa
description: 5 Okt 2026 dashboard 3 bahasa (ID/EN/TR) — kamus public/i18n/<en|tr>.json + MutationObserver; teks UI baru WAJIB ditambah ke kedua kamus
metadata:
  type: project
---

Boss 5 Okt 2026: "tambah fitur bahasa english, turkey". Terpasang commit 096c2bb: pemilih ID/EN/TR di kepala (HP: di menu ⋯), localStorage "bahasa"
atau ?lang=. Sumber teks tetap Indonesia; `tb()` + MutationObserver menerjemahkan node teks & title/aria-label/placeholder/alt (utuh dulu, lalu
potongan kamus + glosarium satuan). Tidak diterjemahkan: pre.terminal (teks kartu Telegram), code/CA, .no-tr. Tanggal/angka pakai LOKAL.
Isi kartu/thesis dari server & KOL tetap bahasa asli (data).

**Why:** boss punya pengguna/rekan berbahasa Inggris & Turki.
**How to apply:** tiap menambah teks UI di index.html, tambahkan padanan ke src2/dashboard/public/i18n/en.json DAN tr.json (kunci = teks Indonesia
persis); uji dengan pratinjau ?lang=en|tr. Jangan pernah `replace` global "id-ID" lagi (pernah merusak definisi LOKAL). Lihat [[index-html-cek-sintaks]].
