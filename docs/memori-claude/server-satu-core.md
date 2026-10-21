---
name: server-satu-core
description: "VPS bot = 1 core/2 GB — skrip riset/backfill di server mencekik bot (event loop macet, semua job timeout); 17 Sep malam CPU 100 % oleh `node -` liar 4,5 jam + backfill ganda; aturan operasional"
metadata: 
  node_type: memory
  type: feedback
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-17T14:44:44.428Z
---

17 Sep 2026 malam: server 162.243.55.229 (1 core, 2 GB) CPU 100 % berjam-jam — bot utama saja ±45–50 % core; ditambah `node -` sisa skrip
riset agen (4,5 jam, 54 %) + dua proses `jalankan-backfill-tesis.ts` → event loop bot macet 27–57 dtk/menit, "Terdeteksi jeda 475 dtk (sleep?)",
job arc-swap/fetchNewPools/rh-swap gagal timeout. Setelah proses liar dihentikan, arc-swap selesai tick 9–13 dtk. Kesalahan kolektor sore itu
sebagian besar = kelaparan CPU, bukan bug kode (walau bug kursor rh_swap 86524eb & pembelah getLogs arc-swap ca471a5 juga nyata).

**Insiden 18 Sep 02:42–08:45 WIB (WAL beku):** satu `node -e` riset yatim (readonly, nice 10, 12,5 jam) membuka snapshot baca → SQLite tidak bisa checkpoint → `hunter.db-wal` tumbuh 8,3 GB, bot berhenti MENULIS (rh_swap/kawanan 0 baris) walau `is-active` & 0 error. Obat: kill proses, `wal_checkpoint(TRUNCATE)` (busy 0 → WAL 0), `journal_size_limit=512 MB`, cron penjaga tiap 10 mnt membunuh `^node -e` berumur >30 mnt (`crontab -l | grep penjaga-node-e`). Gejala pembeda: `is-active` ok tapi max(blok) tabel kolektor beku + `-wal` > DB.

**Why:** riset berat (`node -e`/tsx panjang, backfill LLM, ekspor) yang dijalankan agen di server tidak terlihat oleh agen lain dan tidak mati
saat ssh putus (atau justru mati setengah jalan) — server produksi bukan mesin riset.

**How to apply:** (1) Riset/backfill/ekspor dijalankan di LAPTOP atas data yang diekspor; di server hanya `node -e` baca-saja singkat. (2) Skrip
yang terpaksa di server: `nice -n 10`, `nohup … > log`, satu proses, dan `ps`/`pgrep` dulu untuk memastikan tidak ganda; kill sisa proses
sesudahnya. (3) Restart bot ≈ 1 menit pemanasan (semua job runImmediately berebut core) → gabungkan beberapa deploy ke SATU restart, hanya saat
`live_trades` MENUNGGU/DIKIRIM = 0, dan koordinasikan lewat satu sesi bila ada sesi Claude lain aktif. (4) Jalur ssh laptop→VPS/jump host
143.198.87.76 putus-nyambung: gabungkan semua langkah dalam SATU sesi ssh, jangan `| tail` pada ssh (menelan exit code), maks 3–4 percobaan
berjarak ≥2–3 mnt, jangan loop rapat (memicu sshd jenuh). (5) `sqlite3` CLI tidak ada di server — pakai `node -e` + better-sqlite3.
Terkait: [[bot-jalan-di-server]], [[ssh-server-tanpa-sleep-panjang]], [[alchemy-kuota-habis]].
