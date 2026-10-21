---
name: backup-db-server
description: "25 Sep: backup DB harian dulu jalan 20:15 WIB & diulang tanpa henti (DB 11 GB) → bot beku 15–50 dtk; kini 03:15 WIB satu langkah + cek disk"
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-25T13:59:54.637Z
---

Cron server `scripts/backup-db.cjs` tertulis "15 20" (maksudnya 03:15 WIB) tetapi zona server kini Asia/Jakarta → jalan 20:15 WIB,
jam ramai. `db.backup` bawaan better-sqlite3 menyalin 100 halaman/langkah dan MENGULANG dari awal tiap bot menulis → 24 Sep 2,5 jam,
25 Sep macet 40 mnt di 8,4/11,2 GB; IO pressure 70 %, semua kueri bot "SQL LAMBAT" 15–50 dtk. Diperbaiki 25 Sep (a9d1e06):
cron `15 3 * * *` + `nice -n 19 ionice -c2 -n7`, backup satu langkah (`progress: () => 0x7fffffff`), retensi dijalankan
sebelum mulai, batal bila disk < 1,4× DB + WAL + 2 GB. Crontab lama: /root/crontab.bak-20260925.

**Why:** DB 11,2 GB + WAL 1,5 GB, disk 48 GB (backup gz ±3,3 GB × 4) — salinan .db sementara bisa memenuhi disk = bot mati.
**How to apply:** "SQL LAMBAT" serentak di banyak kueri sederhana (MAX(pada) dll.) = cek proses lain dulu (`ps --sort=-pcpu`,
/proc/pressure/io), bukan kueri. Cek /var/log/memehunter-backup.log pagi 26 Sep bahwa backup satu langkah selesai.
Terkait [[server-satu-core]], [[server-log-cpu-satu-core]].
