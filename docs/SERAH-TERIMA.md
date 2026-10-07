# SERAH TERIMA — Meme Coin Hunter (dokumen hidup)

> **Untuk Claude di akun mana pun:** boss berganti akun Claude bolak-balik. Percakapan tidak ikut pindah, tetapi repo ini, memori lokal
> (`~/.claude/projects/C--Users-Sandy-Meme-Coin-Hunter/memory/`), kunci SSH, dan scratchpad ada di laptop yang sama.
>
> **Cara mulai:**
> 1. Baca dokumen ini sampai habis, lalu `MEMORY.md`.
> 2. `git log --oneline -15`.
> 3. Cek server (perintah di bawah).
>
> **Aturan dokumen:**
> - Perbarui dokumen ini setiap kali ada deploy atau keputusan boss, lalu commit + push.
> - Jangan menunggu boss bilang mau pindah akun.
> - Jangan tinggalkan deploy setengah jalan.

**Terakhir diperbarui:** 7 Okt 2026 ±21.30 WIB · HEAD 59bbe38 (terpasang & di-push)

## Siapa & cara kerja

- **Pemilik:** dipanggil **boss**. Balas dalam bahasa Indonesia.
- **Agenda tunggal:** profit nyata. "Putuskan sendiri": kerjakan tanpa bertanya; minta izin hanya untuk uang nyata atau live, dan hal terlarang.
- **Astra** = reviewer/desainer lewat berkas lokal `astra/` (tidak di-push).
- **Bot sekarang MODE HANYA DATA.** Semua varian paper/live mati, `live_trades` = 0. **Jangan nyalakan apa pun tanpa perintah boss.**

## Server

- **Server:** `root@100.79.160.47` (Tailscale).
  - SSH: `ssh -i ~/.ssh/claude_key -o BatchMode=yes -o ConnectTimeout=25 root@100.79.160.47`. Kalau ditolak, pastikan `-i ~/.ssh/claude_key`.
  - Lokasi: `/opt/memehunter`, systemd `memecoinhunter`, log `data/logs/service.log`, config `config/config.json` (BUKAN `data/config.json`).
  - **1 core:** riset berat di laptop; di server pakai `nice`.
- **Deploy kode** (perlu restart):
  1. `git archive HEAD src2 config/config.default.json -o mch-deploy.tar`.
  2. scp tar + skrip `pasangNNN.sh` (pola di scratchpad, `pasang117.sh` sebagai templat).
  3. Skrip mengecek live=0, ekstrak, menulis `data/REVISI.json`, lalu restart.
  4. Cek `systemctl is-active` dan `NRestarts=0`.
- **Deploy HTML / kamus saja:** `git archive HEAD src2/dashboard/public/index.html src2/dashboard/public/i18n` lalu tar di server, tanpa restart. Halaman yang terbuka memuat ulang sendiri.
- **Job baru:** WAJIB ditambah ke `hanyaData.jobIzin` di `config/config.json` server (cadangkan dulu), lalu restart. Log "TIDAK didaftarkan" = lupa.
- **Migrasi baru:** hanya tabel/kolom baru, tanpa FK/DROP. Pra-uji di server pakai pemisah yang sama dengan `runSqlScript` (CRLF dari git archive!).
- **Dashboard publik:** https://0xalpha.space, login Basic (jangan pakai kata sandinya). Uji sintaks: `npx tsx src2/alat/uji-dashboard.ts --tanpa-jaringan`. Pratinjau lokal (data tiruan): `npx tsx src2/alat/pratinjau-dashboard.ts --port 8790`.

## Dikerjakan 5 Okt 2026 (semua terpasang)

| Fitur | Inti | Commit |
|---|---|---|
| 🤝 Konfluensi Top Trader | ≥ 2 top trader (★ inti + `konfluensiTop.tambahan`: rodotfun, cryptojuggler3) beli CA sama 24 j → kartu + daftar TER-PIN di topik `konfluensiTop`, tab "🤝 Top Trader" | c92bdbc |
| API luar v1 | `/api/luar/v1/*` hanya baca, kunci `/apikey` (sha256 di config), 120/mnt, CORS, SSE `/aliran`. Docs: `docs/API-LUAR.md`. **Kontrak stabil: field jangan diganti/dihapus** | ed06d9c |
| 📈 Performa sinyal | tab **Performa**, TOP 10 24 j, tonggak 2×–100×, puncak = 2 bacaan berturut. **DexScreener SAJA** (isi balik GMGN dihapus atas perintah boss). Data mulai 5 Okt ±09.20 | f5aca8c, 2346d8d |
| 🌐 Bahasa EN/TR | pemilih ID/EN/TR (HP: menu ⋯), `?lang=`, kamus `src2/dashboard/public/i18n/{en,tr}.json`. **Teks UI baru wajib masuk kedua kamus** | 096c2bb |
| 🧭 Tab Fundamental | Sinyal terbaru + API `jenis=fundamental` | d13b22f |
| 🖼 Logo token | job `logo-token` (DexScreener, tanpa GMGN) → tabel `token_logo`; field `logo` di semua item API luar + avatar logo di web. CDN hanya terima 64/128/256/800 px | 729de3b, f94234d |
| Lain | label "Pemimpin narasi bangkit"; copyfomo +cryptojuggler3, pointfarmcap, 0xdetweiler, MEADGod (`bash /root/tambah-alert.sh <handle>`, JANGAN klik copy) | — |

## 6 Okt 2026

- **Early hampir mati (bug):** 921 dari 938 calon ditolak "umur tak terbaca" karena info GMGN gagal/di-ban → dianggap tua. Kini umur cadangan dari DexScreener (pair pertama), tak terbaca = tunda & cek ulang. Commit eab5bc1.
- **Boss: token yang dibeli trader inti ★ boleh masuk Early** tanpa wallet bagus (kartu ⚠, saklar `early.dompet.lolosTraderInti`).
- Catatan: early memanggil 4 endpoint GMGN per calon (±900 calon/hari dari degentape) — penyumbang besar blokir GMGN; belum diubah.

## 7 Okt 2026

- **🧪 TEST TRADER INTI** (boss): calon trader inti dari Fomo (kv `trader_uji`, bawaan config `traderUji.handle`: Pasterniq, The__Solstice, NachSOL, Samisa_btc, pointfarmcap, justtesting, PoorGoat_, change, Juicycooks, wrld_sol, Dxranteth, 0xdetweiler, MEADGod, cryptojuggler3) → kartu 🧪 + PENDUKUNG (★ inti, 🧪 calon, ⭐ wallet bagus) di topik `ujiInti` (boss perlu `/pasang@cuanlpbot testinti` di topiknya) + tab Test Inti; diukur di Performa (jenis test_inti). Naik jadi trader inti bila ≥ 15 sinyal, ≥ 30 % ≥ 2×, bukan karena 1–2 pemenang. Commit 59bbe38.
- Trader inti +kadunabull, +resellcalendar, +pr6spr (38→39). Dashboard: kata sandi diganti boss (jangan dicatat di sini); lencana "Sinyal aktif"; wallet kotte tier-1 didengar via WebSocket QuickNode (`cepat.walletTambahan`, cepat.wss.solana = QuickNode; pantau kredit — penghitung belum mencakup Solana).
- Aturan GMGN: hanya satu panggilan percobaan Trenches dilakukan; filter awsnum terdokumentasi di percakapan (volume ≥ $1rb, net buy ≥ $2rb, txns ≥ 100, buy/sell ≥ 10, progress ≥ 10 %, MC ≥ $5rb, top10 ≤ 40 %, sniper ≤ 10 %, holder ≥ 50, umur ≤ ±15 mnt, pump.fun/LaunchLab).

## Integrasi 0xAlpha (webapp boss, proyek `C:\Users\Sandy\Meme Trading`, sesi "0xTrade meme coin fund")

- **Arah:** PULL. Backend 0xAlpha mengambil dari API bot; bot TIDAK mengirim ke ingest HMAC mereka.
- **Kunci:** `0xalpha-web` sudah ditulis ke `Meme Trading/backend/.env` (`MCH_API_URL`, `MCH_API_KEY`). Jangan ditampilkan di chat.
- **Jawaban 4 pertanyaan mereka:** `Meme Trading/docs/JAWABAN-BOT-SINYAL.md`. Pesan antar-sesi sering kedaluwarsa menunggu persetujuan, jadi **tulis ke berkas di proyek tujuan**.
- **Arahan boss untuk akun Free di 0xAlpha:**
  - alert KOL tanpa nama KOL (token, MC masuk, besar beli, kapan);
  - thesis hanya token + thesis;
  - lengkap = bayar.

## Aturan penting yang lahir hari ini

- **GMGN hanya untuk sinyal.** Fitur non-sinyal (performa, statistik, logo, backfill) pakai DexScreener / DB sendiri. Jangan ubah rate limit (`util/http.ts`).
- **Menambah trader copyfomo adalah tugas Claude**, jangan suruh boss.
- **rodotfun & Rowdy** tetap di `uji.handleBlokir`, tetapi ikut dihitung di daftar konfluensi top trader.

## Menunggu / tawaran terbuka

- **Boss:**
  - buat topik 🤝 di grup Telegram, ketik `/pasang@cuanlpbot konfluensitop` di dalamnya;
  - jadikan @cuanlpbot admin dengan hak **Pin messages**.
- **Tawaran yang belum dijawab:**
  - kartu 🚀 tonggak ke Telegram (`performaSinyal.topikTonggak`);
  - cadangan logo Solana dari metadata on-chain (tanpa GMGN);
  - halaman docs API sebagai web;
  - backfill Phoenix;
  - panel track record Phoenix.
- **Dari 4 Okt:**
  - holdout Astra fundamental (`--buta`);
  - tutup port 8787 publik **butuh izin boss**.

## Cek cepat sesudah pindah akun

```bash
ssh -i ~/.ssh/claude_key -o BatchMode=yes root@100.79.160.47 'cd /opt/memehunter && systemctl is-active memecoinhunter && cat data/REVISI.json && tail -c 3000 data/logs/service.log | grep -a -E "WARN|ERROR" | tail -5'
```

- Bandingkan `REVISI.json` dengan `git log -1`.
- Tidak ada tugas terjadwal memecoin yang aktif. Tugas yang aktif di laptop milik proyek Wow, jangan disentuh.
