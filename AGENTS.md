# AGENTS.md — pegangan untuk Codex (dan agen lain) di proyek Meme Coin Hunter

Ditulis Claude, 21 Okt 2026, saat pemilik ("boss") pindah sementara ke Codex karena kuota Claude habis.
Baca berurutan: file ini → `docs/SERAH-TERIMA.md` → `docs/memori-claude/MEMORY.md` (indeks 139 catatan; salinan memori Claude).

## Siapa & cara bicara
- Pemilik dipanggil **"boss"**, bahasa Indonesia santai. Jawab singkat, pakai tabel, angka nyata.
- **Tulis alamat wallet/CA LENGKAP** (bisa dicopy), jangan disingkat.
- Tujuan utama boss saat ini: **profit nyata dari copy trade GMGN** (cukup untuk bayar langganan AI). Bukan nasihat keuangan — selalu sebut itu.

## Aturan keras (jangan dilanggar)
1. Bot di server **MODE HANYA DATA**: tidak ada live trading / uang nyata tanpa perintah eksplisit boss.
2. Jangan mengetik kata sandi, kunci privat, atau mengubah setelan GMGN boss (boleh BACA dialog copy trade, tutup tanpa Confirm). **DILARANG keras membuka/login `x.com` lewat browser otomasi** (risiko ban/suspend akun X atau akun alt di IP yang sama).
3. **GMGN hanya untuk sinyal**; fitur non-sinyal jangan menambah beban GMGN, jangan ubah rate limit.
4. Sebut wallet trader hanya bila terbukti (struk/transaksi), jangan karang.
5. Setiap hasil uji copy trade **wajib**: harga masuk realistis (memperhitungkan penyalin lain di detik yang sama), dan **untung di dua periode terpisah** (minggu lalu & minggu ini). Setelan yang hanya bagus di satu periode = overfit (Claude pernah salah klaim "kalah beruntun maks 3×" karena ini).
6. Bandingkan hasil dengan halaman GMGN di browser sebelum melapor ("datamu sering salah").
7. Deploy: jangan setengah jalan; perbarui `docs/SERAH-TERIMA.md`, commit, push.

## Server bot
- SSH: `ssh -i ~/.ssh/claude_key -o BatchMode=yes root@100.79.160.47` (Tailscale). Folder `/opt/memehunter`, service `memecoinhunter`, log `data/logs/service.log`, DB `data/hunter.db` (20 GB; query lewat node + better-sqlite3 DI DALAM folder bot, `sqlite3` tidak terpasang).
- Server 1 core: jangan jalankan riset berat di server.
- Deploy kode: lihat `docs/SERAH-TERIMA.md` (git archive file yang berubah → scp → backup lama di `data/cadangan-<commit>` → ekstrak → `tsx` tes → tulis `data/REVISI.json` → `systemctl restart memecoinhunter`). Terpasang kini: **ec1476a**.
- Uji unit cepat: `npx tsx src2/alat/uji-*.ts`. Typecheck: `npx tsc --noEmit -p .`.

## Riset copy trade (cara Claude bekerja)
- Riset dilakukan di **browser yang sudah login GMGN** memakai API same-origin GMGN (wallet_activity, token_trades, token_candles 1s/1m, token_info, rank). Pustaka simulasi: `docs/alat-riset/gmgn-copytrade-lib.js` (fungsi `__fetchW`, `__s2` simulator TP/SL/ikut-jual, `__met`, `__evalW` validasi 2 periode). Model entry: max(close 1 dtk di detik pemimpin, harga tertinggi pembeli lain di [t0,t0+1]) ×1,01; fee jual ×0,98; SL ×0,97; posisi terbuka dinilai harga terakhir ≤24 jam. Divalidasi vs fill nyata boss (model ×1,52 vs nyata ×1,50).
- Codex tidak punya browser login GMGN: minta boss membuka GMGN di browser yang bisa Codex kendalikan, atau minta boss menjalankan skrip di konsol DevTools.

## Status copy trade boss (21 Okt) — wallet boss `<WALLET_SOL_PEMILIK>`
Copy aktif di GMGN: DYAn (running), 9caHw (running), 2AbrPY (running), Scalper=9LXWa (paused), BQVz… (paused).
Ukuran beli 0,16 SOL (≈ $17).

| Pemimpin | Setelan disarankan (data 14 hari, untung kedua minggu) | Catatan |
|---|---|---|
| `2AbrPYyjq474h36gY3W47h5hNsrhRba28o7CCm2sxMxz` | Max MC 50K, Token Created ≥5 m, SL −50, TP1 +100 % jual 30 %, tanpa TP2, Copy Sells ON → +$486/14 hr (+$141/+$345) | Paling kokoh: 68 % setelan untung kedua minggu |
| `DYAn4XpAkN5mhiXkRB7dGq4Jadnx6XYgu8L5b3WGhbrt` | MC 5–13K, beli pemimpin 0,4–5 SOL, Token Created 0,1667–1440 m, SL −40, TP1 +44 % jual 40 % → TP2 +200 % jual semua, Copy Sells ON → +$135/14 hr (+$14/+$122), kalah beruntun maks 6 | Token <10 dtk 7/7 kalah; premium entry ×1,5 karena penyalin besar |
| `9caHwVjJZU3kSKgdjpMgGJCdfm2BUd6zTDdB2UkS69kZ` | MC 5–100K, SL −30, TP +30 % jual semua, Copy Sells ON → +$171 (+$12/+$159), bt 4 | Minggu lalu hampir impas |
| `71XJbC9wvyS7KKBRhbnwi3BV4fRTdZVC6MqN3sNqcB4P` | MC <20K, SL −50, TP1 +200 % jual 30 % → TP2 +300 % semua, ON → +$225 (+$109/+$117), bt 4, kokoh 25 % | Kandidat baru terkuat; saldo dia kecil, kadang diam |
| `Be24Gbf5KisDk1LcWWZsBn8dvB816By7YzYF5zWZnRR6` | MC <100K, tanpa SL, TP +50 % jual semua, ON → +$200 (+$103/+$97) dalam 5 hari, kokoh 37 % | Premium ×1,56, ±40 entry/hari |
Ditolak (tidak lolos dua periode): BF6GFz…, Dr4iS4…, EXxKLB…, C2ZZT…, 9onwB5… (lemah), RH 0x0fc735…/0xa860… (premium RH: telat 1 dtk = ×1,54). RH yang layak kecil: Sachi `0x76caddc13621f215a4043cb193f61f1ec971847a` (SL −15, TP +20 % jual 50 %, ON).
Rincian lengkap: `docs/memori-claude/wallet-9lxwa-copy.md`.

## Pekerjaan tertunda
1. Cek hasil nyata copy boss vs simulasi setelah 1–2 hari (GMGN WalletCopy → Realized per pemimpin).
2. Pencarian pemimpin 21 Okt belum selesai: 6 kandidat baru dari runner belum dinilai — `2VR13Sh1zxPjP2ufj94CkzigTT9kokBV2Ffu1PqVegRf`, `4ceopHPgw9wATNvAMnDdekQoLtRxs4ELvq4FAdMA8UQq`, `2kN7bb7sVKn4iBWDMpo8aAVyyQxAVpZATQ7RRkmoy6Mm`, `EATPTzw34a9LEcFjPVWuSBhkJcTWTQW8z4aXoLYYM9zj`, `2fnEtPBPAUs5W7fzGaHx5t2ddAXT6btfohFsoKmqjaLS`, `JDFDma1TMb1tWNFY1pruwCsHBybMdzwxveythZB2dcaG`.
3. 🛡 Penjaga harga: perbaikan dasar terpasang (51c1adf); berikutnya database wallet penjaga lintas token sesuai aturan @cryptoiz_IDN (`docs/memori-claude/penjaga-cryptoiz.md`): ≥10 penjaga, rotasi wallet, fase kritis, MA50 → tier holder → penjaga. Sumber snapshot sebaiknya RPC Solana gratis, bukan GMGN.
4. Agen scalper DEX (token MC besar/volume/trending + teknikal) — DITUNDA oleh boss.

## Agen riset token & loop belajar mandiri (WAJIB)
- **Single source of truth riset:** setiap riset atas pertanyaan boss baca lalu perbarui `.claude/skills/riset-token/` (resep, temuan, koreksi, alat), commit + push.
- **Skill Antigravity (`.agents/skills/`):** tersedia `riset-token`, `copytrade-riset`, dan `self-learning` yang otomatis ditemukan Antigravity.
- **Loop belajar mandiri ala Hermes:** setiap selesai tugas non-sepele atau koreksi dari boss, wajib (1) catat koreksi ke `koreksi.md` / `AGENTS.md`, (2) jadikan pola kerja berulang (≥2×) sebagai skill baru di `.agents/skills/<nama>/SKILL.md`, (3) simpan fakta berbukti ke `temuan.md`, dan (4) perbarui `docs/SERAH-TERIMA.md` bila ada deploy atau keputusan baru.
