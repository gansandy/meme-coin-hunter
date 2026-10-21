---
name: jobizin-server
description: 25 Sep — job baru TIDAK jalan di MODE HANYA DATA bila namanya tidak ditambahkan ke hanyaData.jobIzin di config SERVER (default di config.ts tidak berlaku untuk config tersimpan); nadir mati 00:37–01:xx karena ini
metadata:
  type: feedback
---

**Kejadian:** job `nadir` dideploy 00:37 25 Sep, tapi tidak pernah jalan. Log: "N job TIDAK didaftarkan: … nadir"; tabel nadir_status 0 baris.
**Penyebab:** agen hanya menambah "nadir" ke daftar DEFAULT hanyaData.jobIzin di src2/config.ts. Config server (config/config.json) sudah menyimpan daftar sendiri, jadi default tidak berlaku.

**Why:** MODE HANYA DATA aktif sejak 23 Sep. setIzinJob membaca config server saat start.
**How to apply:** setiap job baru (registerJob) wajib:
1. ditambahkan lewat skrip hd di server: `c.hanyaData.jobIzin.push(nama)` + saveConfig, lalu restart;
2. dicek sesudah deploy: `grep "TIDAK didaftarkan" data/logs/service.log | tail -1` tidak memuat namanya, dan tabelnya mulai terisi.

Contoh yang benar: hd18 (tangga-kol), hd19 (katalis), hd24 (nadir, arus-dompet). Terkait [[mode-hanya-data]], [[migrasi-pra-uji]].
