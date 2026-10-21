---
name: server-log-cpu-satu-core
description: Log bot produksi ada di data/logs/service.log (bukan journalctl); server 1 vCPU/2 GB — proses riset liar atau backfill ganda membekukan event loop bot dan membuat semua job timeout
metadata:
  type: project
---

Server produksi 162.243.55.229: **1 vCPU, 2 GB RAM, tanpa swap**. Log aplikasi TIDAK ada di journalctl;
pino menulis ke `/opt/memehunter/data/logs/service.log` (pretty, stdout npm) dan `data/logs/hunter-YYYY-MM-DD.log` (JSON).

17 Sep 2026 20:02–21:40 WIB job arc-swap "tidak pernah selesai": penyebabnya bukan kode, melainkan CPU jenuh —
proses `node -` sisa skrip riset agen lain (4,5 jam, 54 % CPU) + dua backfill-tesis dari sesi direktur. Event loop bot
senyap 27–57 dtk tiap menit dan 7–8 menit setelah tiap restart ("Terdeteksi jeda 4xx dtk (sleep?)" di server = CPU
starvation, bukan sleep). Setelah proses liar dihentikan: tick arc-swap 5–13 dtk, load 0,4.

**Why:** RPC dan config sehat, tetapi AbortSignal/timeout hanya berjalan saat event loop bebas; di 1 core semua job
runImmediately berebut saat startup.

**How to apply:**
- Cek dulu `uptime`/`top` dan `pgrep -af "node -|tsx src2/alat"` sebelum mencari bug di job yang "macet".
- Jeda senyap di log: `awk` atas cap waktu `[HH:MM:SS]` service.log; baris "(sleep?)" di server = stall, lihat [[pc-tidur-bot-berhenti]].
- Profil CPU tanpa restart: `node src2/alat/profil-cpu.mjs <pid> 50` (inspector lewat SIGUSR1).
- Jangan jalankan riset/backfill berat di server bersamaan dengan bot; koordinasikan dengan sesi lain (ListAgents).
- SSH lewat jump host 143.198.87.76 sering "Connection closed by UNKNOWN port 65535"; ulangi 3–6 kali dalam loop.
- Penanda tick arc-swap: kv `arc_swap_tick` (selalu ditulis, berisi alasan/durasi/req) — [[arc-launch]].
