---
name: copyfomo-tambah-trader
description: "CARA menambah trader ke alert copyfomo — SAYA yang melakukannya (bukan boss) lewat /root/fomo-bot.cjs di server; jangan pernah klik \"copy\""
metadata:
  node_type: memory
  type: feedback
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-10-05T01:14:47.889Z
---

Boss (5 Okt 2026): "ini jelas2 dari dulu kamu yang lakukan kenapa sekarang suruh saya?" — menambah trader ke alert copyfomo adalah TUGAS SAYA, jangan suruh boss.

Cara (server, sesi akun Telegram boss, skrip `/root/fomo-bot.cjs`: `baca [n]`, `kirim "teks"`, `klik <msgId> "label"`):
1. `node fomo-bot.cjs kirim "/start"` → `baca 2` → klik "find a trader" pada pesan menu.
2. `kirim "<handle Fomo>"` (mis. cryptojuggler3) → kartu trader (follower, avg size, wallet).
3. klik **"get alerts"** (BUKAN "🟢 copy" — itu copy-trade pakai uang). Wizard 4 langkah, samakan dengan trader lain: buys + sells → $250 → min mcap "no filter" → max mcap "no filter" → "start alerts". Bot sering lambat (BOT_RESPONSE_TIMEOUT): tunggu ±25 dtk, klik ulang, pastikan balasan "🔔 alerts on for <handle>".
4. Otomatis: `bash /root/tambah-alert.sh <handle>` (wizard di atas; trader yang sudah ber-alert → "save changes"). 5 Okt ditambah: cryptojuggler3, pointfarmcap, 0xdetweiler, MEADGod (Natan_benish & frogmanhaha sudah ada).
5. Cek `/alerts` (daftar alfabetis). Tidak pernah deposit/beli/tarik/copy.

**Why:** boss menganggap pengelolaan daftar trader copyfomo bagian kerja saya sejak awal (3 Sep 2026 sudah saya lakukan untuk theveeman dll.).
**How to apply:** bila boss minta trader dipantau/ditambah, langsung jalankan alur di atas lalu laporkan; daftar trader bot sendiri (kv dompet_pilihan, trader_inti) juga diurus. Lihat [[handle-blokir]], [[per-address-varian]].
