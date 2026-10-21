---
name: kol-akumulatif
description: Varian KOLplus (kode KP, paper) terpasang 11 Sep malam — ikut beli pertama KOL akumulatif (quanterty, bluntz_capital), jual 50/30 % saat dia menambah, keluar bila dia jual; sumber channel @fomoleaderboardfeed + copyfomo + tape fomo; /kolplus
metadata:
  type: project
---

User (11 Sep 2026 malam): "carikan kol yang tidak banyak aped token tapi akumulatif… ikut beli di awal kemudian exit bertahap saat dia menambah".
Alat `src2/alat/kol-akumulatif.cjs` (DB saja: kol_fomo_events ∪ kol_alert, dedup 2 mnt; tambah = beli lagi ≥10 mnt setelah beli pertama;
simulasi ikut: jual 50 % di tambah #1, 30 % di tambah #2, sisa di jual pertama dia / harga kini; `--chain robinhood,bsc --maks-mcap`).
Hasil 14 hari (data nyata baru ±9 hari): di RH/BSC mcap ≤$1jt hanya 5 handle lolos (≤2 token/hari, ≥40 % token ditambah):
**quanterty** (11 token, tambah di 3,0× harga beli, ikut 3,88/$1, tanpa terbaik 2,51, menang 7/11), **bluntz_capital** (4 token, par 10× tambah,
ikut 1,85/1,14), degentodisciple (tambah hanya 1,16× → ikut ≈1,0), m0f0 & ventikohi negatif. Solana (mcap jutaan): brrrgrrrz, the__solstice,
doctor_angle — bukan chain live. Pola "tambah" hanya muncul di ±45 % token; sisanya ditahan sampai dia jual/rug → wajib SL.
**How to apply:** kalau user mau, bangun varian paper "AK": daftar handle akumulatif (diperbarui mingguan oleh alat ini), masuk saat beli pertama
(is_first_buy, mcap ≤ $500k), jual 50 % di tambah #1, 30 % di tambah #2, sisa trailing 51 %/lantai impas, SL −50 %, keluar bila dia jual.
Uji paper ≥7 hari dulu — sampel 4–11 token per handle terlalu kecil untuk live. Lihat [[spray-kol-produktif]], [[wallet-ss-pencarian]].

**Terpasang 11 Sep malam (commit d23e3b8) sebagai varian KOLplus** — user menolak nama "AK". `src2/belajar/kolPlus.ts`, config `kolplus.*`
(handles, chains robinhood/bsc, mcapMaksUsd 500k, minBeliUsd 500, slPct 50, porsiTambah1 0.5 & porsiTambah2 0.6 dari sisa, minUntungTambahPct 15,
timeStop 720 mnt, chatLeaderboardId -1004489332637). Sumber event: channel Telegram **@fomoleaderboardfeed** (user join; masuk `telegram.chatCatatSaja`;
format "$CME buy solo6666 (@solo666) / Bought / Position / Swaps / Market cap / Robinhood: 0x…" — Swaps 1 atau Position≈Bought = beli pertama),
kol_alert copyfomo (teks "since their first buy" = tambah), kol_fomo_events (is_first_buy). Kursor kv `kolplus_kursor_*` mulai dari sekarang.
Trailing dinyalakan (uji_posisi.trailingSetelahTp 99→0, lantai impas) sesudah jual bertahap pertama. `/kolplus`, `/kolplus tambah|hapus <handle>`
(kv kolplus_handles_tambahan). Uji parser `src2/alat/uji-kolplus.ts`. Paper saja; evaluasi ≥7 hari sebelum dipikirkan untuk live.
