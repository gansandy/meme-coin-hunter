---
name: indeks-lower-event-loop
description: Query lower(kolom) tanpa indeks ekspresi memblokir event loop bot (runner-watch 5 mnt, dashboard mati) — migrasi 048; cek EXPLAIN sebelum menambah lookup per wallet
metadata:
  type: project
---

10 Sep 2026 malam: dashboard tidak bisa dibuka (semua rute timeout 20 dtk, node 90 % CPU, log "Terdeteksi jeda 327 dtk").
Sebab: `wallet_profil WHERE chain = ? AND lower(wallet) = ?` di konteksMasuk/walletKonfirmasi → PK tidak terpakai →
278 rb baris dipindai per wallet × ratusan wallet per token × 29 token per menit. Bot single-thread: job sinkron panjang
= Telegram, dashboard, dan job lain ikut berhenti.

**Why:** SQLite hanya memakai indeks ekspresi bila ekspresinya sama persis; wallet memory membesar (500 rb wallet_token,
278 rb profil) sehingga pindai penuh yang tadinya milidetik jadi menit.

**How to apply:** migrasi 048 menambah indeks ekspresi lower() untuk wallet_profil, wallet_token, fomo_wallet_tx, rh_tape,
kol_alert. Setiap lookup baru per wallet/per token di jalur job harus dicek `EXPLAIN QUERY PLAN` (tidak boleh SCAN)
dan job harus mencatat durasinya. Gejala pengenal: baris "jeda … dtk (sleep?)" padahal server tidak tidur (bandingkan
[[pc-tidur-bot-berhenti]]).
