---
name: spray-kol-produktif
description: "Penalti \"spray\" wallet memory jangan menghukum KOL produktif (frankdegods); user menganggap Frank legend"
metadata: 
  node_type: memory
  type: feedback
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-10T11:04:22.008Z
---

10 Sep 2026: profil wallet memory memberi frankdegods tier X hanya karena membeli ~14 token/hari (101 token/7 hari).
User protes: "FRANK DE GODS kok bisa kena pinalti? itu legend bagus". Data server: Frank 13 wallet Robinhood + 3 BSC
(fomo.family), hit runner 21/74 (28%) vs rata-rata ~21%, tapi ROI median 24 jam −19%.

**Why:** banyak beli bukan spray-and-pray bila hit rate-nya baik; yang harus dihukum adalah beli banyak DAN hasil jelek.
Sebelum ada hasil dinilai (n<5), penalti apa pun hanya menebak.

**How to apply:** `hitungSkorEdge` (src2/belajar/walletMemori.ts): faktor spray hanya bila n_dinilai ≥5 dan
hit_runner_susut <0,2; tier X hanya dari walletBlokir atau tag GMGN sniper/bundler/sandwich mayoritas, spray cuma catatan.
Skala hit runner juga relatif ke populasi: `walletMemori.hitRunnerAcuan` 0,32 (≈3× rata-rata 10,7 %) = 60 poin penuh; sebelumnya
60×hit mutlak membuat tier A mustahil (1 dari 277 rb). Hasil: Frank BSC tier A (9/14 runner), wallet utama RH tier B (22/81, ROI median −17 %).
Kalau user menyebut wallet/KOL tertentu "bagus", tunjukkan angka profilnya (n_dinilai, runner, roi) sebelum menyimpulkan.
Lihat [[mesin-runner-pra-entry]].
