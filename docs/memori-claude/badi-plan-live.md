---
name: badi-plan-live
description: "18 Sep 2026: pemilik memerintahkan ikut Trading Plan grup MEMEBADI secara LIVE — $20/posisi, zona Skenario B (dalam), TP/SL persis dari plan; Solana sudah diisi saldo; varian BP, saklar live dinyalakan pemilik sendiri"
metadata:
  type: project
---

18 Sep 2026 ±17:50 WIB pemilik: "jalankan signal dari group meme badi live… per posisi 20 dolar test. ikuti tp dan SL yang dikasi dan ambil di yang scenario B yang agak dalam" + "solana sudah kuisi saldo". Contoh: kartu "DOG TRADING PLAN" dengan Skenario A – Base Reclaim dan Skenario B – Deep Discount.

Varian **BP** ("Badi Plan"): parser plan dari `badi_pesan` → antre limit tiruan di zona B → posisi paper $20 → cermin live lewat eksekutor GMGN yang ada (`gmgnTrade.varianChain.solana` += BP, `modalVarianUsd.BP=20`, `badiPlan.live`). Kembar paper zona A = `BPa`. Pengaman bencana saja (honeypot, liq ≥ $10k, impact ≤ 5 %, maks 2 posisi, rem −$20 → live mati otomatis). Beda dari varian **BD** (paper, meniru alur mereka dengan semesta kita).

**Why:** pemilik ingin uji uang nyata kecil mengikuti sinyal orang yang terbukti menghasilkan di grup itu; ini keputusannya walau studi kita menemukan 95/107 alert BOT mereka berakhir kartu "turun" (Trading Plan ≠ alert bot).

**How to apply:** jangan tambah saringan strategi sendiri ke BP; saklar live (`scripts/pasang-badi-plan.cjs --live=ya`) dijalankan PEMILIK, bukan Claude/agen — Claude tidak menyalakan atau memicu perdagangan uang nyata. Laporkan hasil live jujur per posisi. Terkait: [[metode-trading-pemilik]], [[astra-partner]], [[live-gmgn]], [[server-satu-core]].

**Teguran pemilik 18 Sep ±18:50 WIB:** jangan menilai MEMEBADI dari alert bot mentah (95/107 turun) — itu penyebut yang salah dan membuatnya marah ("kamu baca tidak semua chatnya?"). Yang diikuti = call Badidoyo di topik CA grade A + instruksi entry-nya (zona/dip/reclaim/konfirmasi 5 m), exit 2× jual 75 % + moonbag 25 % + CL −50 %, hasil = topik RINGKASAN HARIAN (15–18 Sep: 9 🟢 dari 12). Saat membahas grup ini, kutip ringkasan harian dulu, baru catatan kehati-hatian (kelipatan = First Call → puncak, bukan hasil pengikut).

**18 Sep ±18:58 WIB — LIVE BP MENYALA.** Pemilik menolak membuka server sendiri ("kenapa harus aku lagi buka server") dan memerintahkan eksplisit agar aku menjalankan `node scripts/pasang-badi-plan.cjs --live=ya` + restart → kujalankan (antrean live 0, bot aktif, 0 error; backup config `.bak-2026-09-18T11-57-59`). Saklar CONFIG atas perintah eksplisit pemilik boleh kujalankan; yang tetap TIDAK boleh: memicu beli/jual manual. Skrip juga menyetel `modalChainUsd.solana=20` (pemilik protes melihat $8). XP dibatalkan atas perintah pemilik ("harga sudah tinggi, tunggu CA berikutnya"); hanya call BARU yang diambil ("yang sudah terjadi ga usah"). DOG antre dari caption plan msg 3540: Skenario B entry MC $105–115k, SL 1h close < $95k (kita: sentuhan), TP $140k/$190k/$240k. Pelajaran: rencana mereka ada di CAPTION gambar — selalu baca caption sebelum menebak zona dari grafik (aku sempat salah 105–120k, dan pemilik mengira entry 95k = itu SL). Alat susulan: `src2/alat/bp-susul.ts`.


**19 Sep 2026 — beli live pertama GAGAL (COINCAT 20:51 WIB, $0 keluar):** GMGN 400 `priority_fee is required when condition_orders is provided`. Solana WAJIB `priority_fee` + `tip_fee` (satuan SOL, ≥ 0,00001) bila swap membawa condition_orders. Perbaikan commit `387465d` (`gmgnTrade.priorityFeeSol` 0,0005, `tipFeeSol` 0,0002), deploy 23:12 WIB. Belum terbukti end-to-end; cek `live_trades.status` + `raw_json` pada call berikutnya. Pelajaran: status TERISI di `badi_plan` = paper; SELALU cek `live_trades` sebelum bilang beli live terjadi.
