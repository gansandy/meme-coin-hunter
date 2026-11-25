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

**Terakhir diperbarui:** 21 Okt 2026 ±11.10 WIB · HEAD 51c1adf terpasang di server (REVISI.json sama). 21 Okt: perbaikan 🛡 penjaga (snapshot pertama = patokan, snapshot holder maks 30 token) — fitur lama menghasilkan penjaga palsu; database penjaga lintas token (aturan cryptoiz, memori penjaga-cryptoiz) DITUNDA sampai kuota reset 26 Okt. Riset copy trade 20–21 Okt ada di memori wallet-9lxwa-copy. Transkrip chat semua akun ada di `~/.claude/projects/C--Users-Sandy-Meme-Coin-Hunter/*.jsonl`.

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

## 8 Okt 2026

- **🧪² TEST TRADER INTI 2** (boss: "cari di fomo yang follower di atas 18 ribu, walletnya masukan ke test trader inti 2"). Commit 74b5def, terpasang.
  - 69 trader Fomo > 18rb follower (bukan inti, bukan Test 1, rodotfun dikecualikan) di kv `trader_uji2`.
  - Wallet resmi di kv `trader_uji2_wallet` dan `docs/test-trader-inti-2-wallet.{md,csv}`.
  - Job `trader-uji2`, jenis kartu `test_inti2`, tab "🧪² Test Inti 2". Topik `ujiInti2`: sampai boss `/pasang@cuanlpbot testinti2`, kartu masuk topik Test Inti.
  - Kartu butuh alert copyfomo. Skrip `/root/alert-uji2.sh` memasang alert untuk handle yang belum punya (log `/root/alert-uji2.log`).
- **Sumber wallet trader yang sah:** kartu @copyfomo_bot ("find a trader" → "wallet found"; skrip `/root/kartu-fomo.sh`). fomoscan.sh tidak lagi menampilkan wallet. Kolom `kol_fomo.wallet` (fomoscope) SALAH untuk Solana (sadcrissy, songz, orangie, Natan berbeda) — jangan dipakai.
- **Audit wallet (boss marah, "ngawur"):**
  - Jangan sebut wallet milik trader tanpa bukti fomoscan/kartu copyfomo/struk.
  - Jangan nilai PnL wallet dengan parser Helius sendiri (salah membaca rute WSOL).
  - Daftar wallet trader inti untuk GMGN (`docs/trader-inti-wallet-gmgn.*`) **jangan diganti** (perintah boss). 38 dari 104 alamat di sana hanya 1 kecocokan; ini sudah dilaporkan ke boss.
- Test Inti 1, audit (belum diubah, menunggu boss): NachSOL jelek (edge −$443); 5 calon tidak pernah beri alert (PoorGoat_, change, Juicycooks, Dxranteth, MEADGod).

## 9–13 Okt 2026 (semua terpasang; server 21aabe4 sejak 13 Okt 11:48)

- **Wallet trader inti:** semua 39 trader inti punya wallet Solana berbukti (kartu copyfomo / tape Fomo Robinhood); ResellCalendar EVM yang benar `0xf7c0d9` (bukan 0x8eaee4). `daftarInduk.ts` = daftar wallet induk (pilihan boss + trader inti ber-bukti, blokir per chain); watcher cepat dibatasi 100 wallet.
- **Gerbang beli tunggal** `gerbangBeli.ts`: Top Tier, Pilihan Boss, Konfluensi Top, Conviction lewat satu cek. **Blokir trader per chain** (`uji.handleBlokirChain`) bila rugi > $10K di chain itu (laporan untung-rugi GMGN; blokir rugi > $30K).
- **Konfluensi top:** tape RH dimatikan (satu tx dibagi 25 handle — YIELD/CLOUDPAD scam), CA kawanan Fomo dibuang, batas $450 dicabut; MC beli pertama = MC pertama yang diketahui.
- **Alarm HP (ntfy prioritas 5)** untuk kartu top tier / conviction / konfluensi top + tombol Buka di GMGN. Cek honeypot on-chain Robinhood (🚫 HONEYPOT?). Arc dimatikan (`telegram.arcAktif=false`).
- **Top Tier:** simbol dari Helius DAS → DexScreener → alert; beli degentape dibuang bila saldo semua wallet trader 0 (spam). `status-onchain`: saldo 0 = KELUAR walau tak ada alert jual. Conviction: trader inti ★ langsung lolos gerbang pembeli.
- **Dashboard:** KARTU HIDUP (status pegang/jual diperbarui di tempat via SSE), MC terkini di kartu (merah bila turun ≥ 30 %), login tidak peka huruf besar. Performa mengunci pair DexScreener saat sinyal. Phoenix menarik riwayat @sambelikanlabs tiap 60 dtk.
- **🏢 Kantor virtual** https://0xalpha.space/kantor.html (`/api/v2/kantor`): gambar kantor kosong dari boss + robot agen buatan kode, bergerak sesuai status (kerja/siaga/macet/libur). Versi akhir v5 (21aabe4).
- **Riset & jawaban 13 Okt (tanpa kode):** beli di detik 3–4 = pantau event pembuatan token (pump.fun / four.meme) lewat node + transaksi siap kirim; TP/SL trader di tangkapan layar boss ≈ jual 60 % di 1,4× + moonbag 40 %, pegang 41 dtk. **Backtest afeng BSC 3 hari: afeng sendiri −2,9 BNB (−4,4 %), 47 menang/62 kalah, median 0,93× → meniru afeng TIDAK layak** (jeda kita memperburuk).
- **14 Okt 01:1x (3971af5): rh_swap mati 13 Okt 21:19–01:1x** — watchdog abort membuat pencacah tick `jalan` tertahan di 2, tiap tick pulang diam tanpa log. Kini pencacah yatim direset sesudah 2 mnt (log "tick yatim"). Cek: `SELECT max(pada) FROM rh_swap`. GMGN openapi masih sering di-ban sementara (rate limit) — radar new pair & katalis memakai cadangan Gecko.

## 24 Okt 2026 — 🛡 dompet penjaga lintas token (terpasang b855e4a)

- Riset: 113 tweet `from:cryptoiz_IDN penjaga` dibaca ulang (X login di panel browser) → aturan + 51 CA di `docs/riset/penjaga-cryptoiz-tweets.md`.
  Holder & trader teratas GMGN 51 token disilangkan → 81 wallet di ≥ 4 token → dicek: beli saat ≤ 50 % ATH (lilin 1 jam) & sisa ≥ 50 %.
- 41 dompet di `src2/belajar/penjagaDompet.ts` (A 10, B 11, C 3, T trader dip 17); ubah tanpa deploy lewat kv `penjaga_dompet` [{w,tier}] (tier "X" = buang).
- Job `penjaga-dompet` (60 dtk, jobIzin server sudah ditambah): WebSocket Helius, kartu topik conviction 🛡🚨 ALARM KERUMUNAN (≥ 2 penjaga A/B/C beli
  mint sama ≤ 10 mnt) / 🛡🅰️ TIER A (≥ $200), maks 8/jam; beli tercatat kv `penjaga_dompet_beli`. `/penjaga <CA>` kini juga menghitung dompet penjaga
  yang masih pegang (saldo RPC, ±2 dtk); `/dompetpenjaga` = daftar + beli terakhir. Uji: `npx tsx src2/alat/uji-penjaga-dompet.ts`.
- 24 Okt sore (8747c00): job `penjaga-pindai` 15 mnt — isi dompet 41 penjaga (getTokenAccountsByOwner SPL+T22, 82 panggilan Helius) → papan `/tokendijaga`
  (token dipegang ≥ 2 penjaga A/B/C ≥ $100/dompet, MC $10K–20 jt, buang saham-x/rute liq ≥ 90 % MC); kartu 🛡🟢 TOKEN DIJAGA hanya bila token BARU capai ≥ 3 penjaga & ≥ $1K.
  Scan awal: Agency, www, CRAWL, CLAUDIA, PAID, pill, e/acc, SLOPCORE, JEANPHIL… (banyak = token cryptoiz sendiri → wajar, daftar ditemukan dari situ).
- 24 Okt 16:43 (2b7efc0): DEFINISI DIKOREKSI ke versi cryptoiz (turun ≥ 40 % sesudah beli & masih pegang ≥ 80 %) → 76 dompet tier S/A/C (S 5, A 16, C 55).
  Patokan papan dihapus (scan berikut = patokan baru, tanpa kartu).
- Belum: penjaga berganti wallet → riset ulang berkala (tambah CA baru dari tweet cryptoiz); tier holder $1K/$10K, MA50, bot MEV belum dibangun.

## 23 Okt 2026 — dashboard macet (terpasang 6d4dea2)

- Keluhan boss: web 0xalpha "kacau, banyak yang ga jalan, token ga keluar". Penyebab: `/api/v2/alpha` (tab Alpha) 71 dtk —
  `metaTema` mencari chain token dengan `lower(address)` tanpa chain (SCAN seluruh tabel tokens per alert fomomulti) + GROUP BY
  seluruh `dm_pantau`. Selama itu event loop beku → semua API dashboard & job bot ikut menunggu. Perbaikan: indeks chain, dm 3 hari,
  cache 60 dtk → 0,15 dtk. Cek ulang: `node /tmp/ujiapi.cjs "alpha?jam=24,utama"` di server (skrip uji API, kredensial dari config).
- Bukan penyebab: GMGN openapi di-ban rate limit ±80×/jam — sama sejak ≥17 Okt; penemuan memakai cadangan GeckoTerminal.

## 14–19 Okt 2026 (sesi 72395f4d — transkrip 440 MB; ringkasan lengkap ada di memori `wallet-9lxwa-copy.md`)

**Terpasang (kode):** ct-pencari / ct-kandidat (pencari wallet copy trade harian, kartu 🧪 KANDIDAT CT; b4b8ec3…80b8e9d) dan
🛡 penjaga harga (`/penjaga <CA>`, `/papanpenjaga`, migrasi 177; 9c95737, 7dd687f). Bot tetap MODE HANYA DATA.

**Riset tanpa kode (semua di browser GMGN boss, paper):**
- **Copy trade 9LXWa** `9LXWa7V3AE15VfBupcx5gDts2ix3Y9NzbcKZKjkkq6hV`: copy GMGN boss (`<WALLET_SOL_PEMILIK>`)
  mendarat di blok SAMA 16/69, +1 slot 30, +2 slot 20, tetapi harga tetap ±1,42× pemimpin. Penyebab: median 6 transaksi menyelip
  dalam blok dengan fee 5–30× boss (penyelip median 0,0005 SOL, P75 0,003; boss 0,000105). **Helius/bot sendiri tidak menolong**
  (tes 0,1 SOL dibatalkan). Pertanyaan ke Astra: `astra/permintaan/20261018-1900-antre-dalam-blok-9lxwa.md` — **cek balasan di astra/jawaban/**.
- **Pemimpin copy trade terbaik (uji v7: copier jual sesuai rasio pemimpin, posisi terbuka dinilai harga kini, harga copier = median
  pembeli ≥$20 non-bundler 0–3 dtk sesudah pemimpin, lolos bila untung di periode lama & 10 hari terakhir)** — sudah DIIMPOR ke tracker
  GMGN boss, grup **"copy trade"** 🧲, nama berakhiran _BSC/_SOL/_RH. Boss memakainya untuk **screening token**, bukan copy otomatis.
  - BSC: `0xe50042c497faa7a74f0fd24e66d82bba1f6c17a4` (statistik GMGN janggal), `0x224c6ca9aba87dda3340c10681f3673afadfe607` yihou88,
    `0xaa968cbf85c1ccc137323181b61979caf972ac76`, `0xa05ec35f7d1eba823cff2ed26aeaed419683742f` 0xyukaz, `0x5e1f51a982cdf19fc113deb66838eb0393bf7ec1`,
    `0x2c26f58bba087d83c43c19b4761042320c5beaf4` melo1000X, `0x01bc817163512578f7a3c7c11738f7bd6cd68f36`, `0x31af5d14994392788b28cfbba714f02de4b98a83`.
  - SOL: `8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6` CookerFlips, `2T5NgDDidkvhJQg8AHDi74uCFwgp25pYFMRZXBaCUNBH` untaxxable.
  - RH (19 Okt): `0x9f1914410af972a5c54e3707e64caae5c3b5b990` (EV +11 %, pegang 24 dtk), `0xf907877022b1e61232aca00661d6fb629b356d4c` panzonhl (+15 %).
    Hampir lolos: Beautrj `0x05c17ffad91bbd8e07bb896c15b792e073686183`, Cady_btc `0x7db1a182cddee6ea0483aead72efe945e11cc873`.
- **Token tech Robinhood** (tips Sachi: belum bonding, MC 10–15K, umur ≥5 jam, X ganti nama ≤2, web/teknologi jalan, CA dari dev):
  daftar CA yang sudah dicek ada di memori `wallet-9lxwa-copy.md`. Bukan saran investasi; boss yang memutuskan masuk.
  20 Okt: putaran 3 — UMBRA `0x4d3ace48b1590bc4c5dd46f05237c133be564eb3` terkuat (gateway x402 hidup, bisa bayar pakai token); COTTY, PLANE, VRAIL lengkap tapi umur <5 jam; FIDES klaim npm palsu. Token 18 Okt yang ditandai hindari (SCRAFT, SUPERCAP, POLIS) turun 49–72 %.
  20 Okt 01.30: putaran 4 — SHUNT `0x7e517e779b85895894becad80c9bb69b4cb1c4d6` (GitHub aktif 49 commit), WAGON `0x5804beee8368132d32ad4b8818ce86eba9c4bd37` (terminal trading Pons live), AESTRODOM `0x72c11afca4c6a30e01fadce6526cc35d857f4f20`; HASH klaim npm palsu.
- **Dihentikan atas perintah boss:** agen pencari copy trade v7 + cron-nya, alarm v11 9LXWa, perekam Early-X. `src2/belajar/early.ts`
  JANGAN diubah (filter X/LARP khusus token tech).

**Aturan baru boss:** alamat wallet/CA SELALU ditulis lengkap (WAJIB, termasuk ringkasan/peringkat). Panggil "boss".

**Cara kerja browser:** tab GMGN boss sudah login. API same-origin: `wallet_activity`, `token_trades` (`from`/`to` detik), rank wallets,
tracker (`following_wallets_v2`, Import JSON `[{address,name,emoji,groups}]` di tab Wallet; Import per chain = `/follow?chain=X`).
Detail endpoint di memori `gmgn-web-tracker-api.md`. CSP GMGN memblokir RPC Solana dari browser → kueri chain lewat server (Helius,
`config.fomoWallet.rpc.solana[0]`; transaksi 9LXWa = versi 1, pakai `maxSupportedTransactionVersion: 1`).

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

- **19 Okt:** tawaran kartu otomatis bila ≥2 wallet grup "copy trade" beli token sama dalam 10 mnt (belum dijawab boss).
- **20 Okt 00.05:** Astra sudah membalas (antre dalam blok); P0 getBlock selesai — premium per urutan pembeli: ke-1 ×1,19, ke-2 ×1,45, ke-3..7 ×1,47–1,56 (boss ke-7). Naik fee hanya hemat ±6 % (urutan 3–4), bukti korelasional (ρ −0,31). Hasil & pertanyaan lanjutan: `astra/permintaan/20261020-0005-hasil-p0-getblock-9lxwa.md` (artefak `astra/data/20261020-p0-getblock/`). Uji prospektif fee 0,001 SOL = uang nyata → menunggu izin boss.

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

## 26 Okt 2026 — 📳 alarm-wallet-rh (terpasang ec1476a; tick 3 dtk, 1 getLogs; tautan GMGN referral; hanya beli ≥ $5 = config alarmWalletRh.minUsd)
- Job `alarm-wallet-rh` (10 dtk, `src2/cepat/alarmWalletRh.ts`): eth_getLogs Transfer ke 5 wallet RH (config `alarmWalletRh.wallet`) + tx.from = wallet → ntfy topik `alarmHp.topik` ("RH BUY · label · simbol", tombol Buka di GMGN). Menangkap beli kurva Pons (rh_swap tidak). Kursor kv `alarm_wallet_rh_kursor`; RPC batas 30.000 blok/getLogs.
- Wallet: 0x0fc735ce54de29d20aedef289e9f0c1551de2608, 0xa8603745beb925370089ec2af4e220d239b17466, 0x0691aacf572a4b5ccf2bdf8e58e0c8f7fdb912f2, 0xb43d2bd7364fb4e222fec81dbd6df602e84323c8, 0x76caddc13621f215a4043cb193f61f1ec971847a (Sachi)., 0x2f2f3da70d420b6a68d3dca5b1d71ad0c108c185 (27 Okt). 0x7f7c73aad4d210ec65bccb341df090cd63d49aaa (30 Okt). 0x6e0950bb553820c294fe31dc2d6a6e68a56f5c3d (26 Nov, "RH good tech" — khusus radar RETRACE ≤+10–20%, dilarang copy langsung karena 9–11 bot 0-dtk). Daftar wallet server kini di config/config.json `alarmWalletRh.wallet`.
- Atas perintah boss alarm HP lama DIMATIKAN: server `alarmHp.jenis = []` (top tier/conviction/konfluensi tidak lagi ke ntfy). Kembalikan dengan jenis ["top_tier","conviction","konfluensi_top"]. Cadangan: `data/cadangan-9a7e323-awr/`.
- Uji: `npx tsx src2/alat/uji-alarm-wallet-rh.ts [--hidup]`; terbukti menangkap beli HARBOR 0xa860 (tx 0x8d21695c…828e).

## 27 Okt 2026 — 🔎 CEK RH di server Browser (100.110.122.97)
- `scripts/cek-rh/cekRh.mjs` → `/opt/cek-rh`, systemd `cek-rh` (user peramban, RAM ≤300 MB). Pantau beli ≥$5 dari 6 wallet RH (salinan daftar di skrip) → cek holder (1 eth_getLogs berfilter alamat, kontrak = pool, operator, sniper, perawan, transfer, pack), jejak dev 2 lompatan (deployer() Pons V2), pasar GeckoTerminal + DexScreener, web (fetch aman anti-SSRF) + umur domain RDAP → ntfy "🔎 CEK RH · SIMBOL · skor". Tanpa GMGN. Uji: `node /opt/cek-rh/cekRh.mjs --cek <CA>` (tanpa NTFY_TOPIK → cetak). Pasang ulang: `bash pasang.sh /root/cek-rh-src <topik>`.
- Uji 27 Okt: CONDUCTOR jaringan dev jual ±$1,15K; IGNITION ±$5,9K; ROA dev → pool 10,8 %. Token tua (IGNITION) ±4 mnt & ±190 MB.
- Atas arahan boss X tidak lagi dibaca di server ini: `pembaca-x.timer` & `pembaca-chrome` DIMATIKAN (disable). X dicek Claude dari laptop.
- Daftar wallet harus diubah di DUA tempat: bot `config.json alarmWalletRh.wallet` dan `KONFIG.wallet` di cekRh.mjs.
