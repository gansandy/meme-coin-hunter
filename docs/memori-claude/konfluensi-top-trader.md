---
name: konfluensi-top-trader
description: 5 Okt 2026 fitur 🤝 KONFLUENSI TOP TRADER (daftar ter-pin + kartu + tab dashboard) — butuh topik konfluensiTop dipasang boss & bot admin hak pin
metadata:
  type: project
---

Boss 5 Okt 2026: "daftar konfluensi jika ada top trader yang beli harus di pin di group … buatkan group 1 lagi di sinyal terbaru … ini penting".
Terpasang (commit c92bdbc/88ebdef): `belajar/konfluensiTop.ts`, job `konfluensi-top` 60 dtk (sudah di jobIzin server), top trader = kv
trader_inti ∪ `konfluensiTop.tambahan` (rodotfun, cryptojuggler3), ≥ 2 trader beli CA sama dalam 24 jam, semua chain (Ethereum dari teks alert).
Pesan daftar dikirim + PIN sekali lalu DIEDIT (kv konfluensi_top_pin), kartu hanya saat konfluensi baru / trader bertambah (kv konfluensi_top_status;
tick pertama tidak mengirim). API /api/v2/konfluensi-top; tab "🤝 Top Trader" di Sinyal terbaru; kartuLog jenis konfluensi_top.

**Why:** boss ingin satu tempat melihat siapa top trader membeli token yang sama.
**How to apply:** pin & kartu topik baru jalan setelah boss membuat topik lalu mengetik `/pasang@cuanlpbot konfluensitop` di dalamnya dan
@cuanlpbot admin dengan hak "Pin messages" (log "pin pesan gagal" = belum admin). Sebelum itu kartu jatuh ke chat utama. Lihat
[[copyfomo-tambah-trader]], [[handle-blokir]] (rodotfun & Rowdy tetap di handleBlokir, tetapi ikut dihitung di daftar ini).
