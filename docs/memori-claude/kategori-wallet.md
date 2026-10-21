---
name: kategori-wallet
description: 2 Okt — boss membagi wallet jadi 🌱 Early buyer / 🔁 Repeat winner / 💎 Conviction; aturan data & label di kv dompet_pilihan
metadata:
  type: feedback
---
Boss (2 Okt 2026): wallet dibagi menjadi tiga.
- **🌱 Early buyers:** masuk sebelum momentum besar. Aturan saya: peran AWAL/PRA_PUMP/DINI di pump_pembeli pada ≥2 runner.
- **🔁 Repeat winners:** sering menemukan setup yang berhasil. Aturan: token hijau ≥ merah dan tetap untung tanpa token terbaik (data halaman GMGN).
- **💎 Conviction wallets:** akumulasi dan hold lebih lama. Aturan: akum ≥2 token dan pegang median ≥24 jam (gaya-paus.cjs Helius); DAEd… dan panic ditetapkan boss.

Label disimpan di kv dompet_pilihan (field kategori + nama; label = "emoji nama") dan muncul di kartu ⭐.
Boss juga menegaskan: trader utama = trader_inti F4 + screenshot mage; conviction = 2 trader HEBAT, bukan 2 trader bodoh.

**Why:** tiap tipe dipakai beda — early untuk masuk awal, repeat untuk keyakinan setup, conviction untuk hold.
**How to apply:** setiap wallet baru diberi kategori dengan aturan di atas sebelum dimasukkan; lihat [[cara-nilai-wallet-boss]], [[paus-swing-daed]].

**3 Okt (alur boss: entry di koin tepat → cek CA → tambah conviction → exit di profit):**
- /cek <CA> sekarang memuat blok "⭐ Wallet bagus di dalam" (src2/belajar/dompetDiToken.ts). Isinya roster kv dompet_pilihan (31) + kv dompet_roster (80 wallet trading 150 teratas leaderboard Fomo) dicocokkan dengan top trader/holder GMGN: MC masuk, beli, untung, status, conviction, EXIT.
- Alamat kol_fomo.wallet BUKAN wallet trading (buy 0); wallet trading ada di fomo_wallet (hits).
- Cielo (app.cielo.finance/profile/<w>) memberi copy_trade_score (edge/consistency/copyability/risk) + pola aktivitas. Data didapat dari panggilan tRPC aplikasi; fetch langsung kena 403.
- GMGN profit_stat/30d punya pnl_detail (sebaran <−50 %, −50–0, 0–2×, 2–5×, >5×, winrate) + avg_holding_period.

**3 Okt 05:50 — grup wallet boss (yang dia track di GMGN, semua Solana) → kv dompet_pilihan field grupBoss:**
🐋💎 Good Whale (DAEd…, DNfuF1…), ⚡ Scalper (rikz_ 9LXWa7…, Fk4aTU…, J485Yz…, 6G5Ksz…, VJSDW6…, GpkMfG…; minUsd 1000), 🤝 Pendukung (CNudZY…, AcKpsk…, Gx16Fz…, 5FnE3q…, AfyRm7…, 2He82R…, CPZfoA…), 🐋⚡ Whale Scalp (panic 8k1BPp…, oznek 9PLvx6…; minUsd 1000).
⛔ Danger/rugger: kv dompet_bahaya (97K6nsF…) — kode deploy lama TIDAK membacanya; kode baru wajib memberi peringatan ⛔ di /cek & kartu bila wallet ini ada di token.

**3 Okt 23:50 — boss: "Saya ga pernah pilih itu" (kartu 🏆 cented "pilihan boss").** kv dompet_pilihan berisi 17 wallet boss (field grupBoss) + 27 wallet RISET SAYA 2 Okt (cented, paus-*, ELnXKG, rob02643673_rob, …). Sejak 9f11fa8: hanya baris ber-grupBoss (atau config dompetPilihan.wallets) = "pilihan boss" dengan pengecualian; sisanya sumber "riset" (label "riset bot"), harus vonis UNTUNG per chain. Jangan pernah menulis "pilihan boss" untuk wallet yang bukan dari boss.
