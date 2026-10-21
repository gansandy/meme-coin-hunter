---
name: jobaman-abortsignal
description: jobAman (index.ts) meneruskan AbortSignal sebagai ARGUMEN PERTAMA tick — fungsi tick(nowMs = Date.now()) jadi rusak diam-diam (narasi & 𝕏 RISET X mati 26–27 Sep)
metadata:
  node_type: memory
  type: feedback
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-26T20:29:10.992Z
---

`registerJob(..., jobAman(modul, fn, gate))` memanggil `m[fn](signal)`. Tick yang parameter pertamanya `nowMs = Date.now()` menerima OBJEK AbortSignal → kueri SQLite gagal bind ("can only bind numbers…"), dibungkus try/catch → hanya WARN. Akibat 26–27 Sep: narasiMeledakTick tak pernah jalan (0 kartu narasi, 18 hasil riset X tak terkirim, 131 WARN/3 j); kawalManualTick & kawalArusTick juga kena. Diperbaiki commit a2d377b (`if (typeof nowMs !== "number") nowMs = Date.now()`).

**Why:** bug diam — fitur tampak terpasang tetapi tidak pernah bekerja; ketahuan hanya lewat ringkasan WARN.
**How to apply:** job baru lewat jobAman: parameter pertama `signal?: AbortSignal` (pola pemenangLamaTick) atau jaga `typeof`. Sesudah deploy fitur baru, cek log WARN berulang (`grep WARN | uniq -c`) dalam 1 jam.
