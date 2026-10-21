---
name: pc-tidur-bot-berhenti
description: PC Windows user bisa suspend saat bot berjalan (jeda 39 menit 2 Sep 2026); siklus panjang di log belum tentu bug
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-02T14:15:15.504Z
---

Bot Meme Coin Hunter berjalan di laptop/PC Windows user yang bisa **tidur (suspend)**
saat tidak dipakai. Pada 2 Sep 2026 20:04–20:44 log mencatat "Terdeteksi jeda 2358 dtk
(sleep?) — jadwal di-resync" dan siklus penilaian tercatat 49 menit.

**Why:** Siklus yang sangat panjang atau proposal yang "kedaluwarsa tanpa jawaban"
bisa disebabkan PC tidur, bukan bug bot. Jangan buang waktu mencari kebocoran di kode
sebelum memeriksa baris "jeda … dtk (sleep?)" di log.

**How to apply:** Saat menganalisis durasi siklus / gap log, cek dulu pesan resync
tersebut. Kalau user mengeluh sinyal telat, ingatkan bahwa bot hanya menilai saat PC
terjaga (pengaturan daya adalah urusan user — jangan diubah sendiri).
