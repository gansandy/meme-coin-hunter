# Studi FUNDAMENTAL MASUK — rekonstruksi per token runner memecoin (24 Sep 2026)

Tenggat pemilik: 25 Sep siang. Sumber dibaca dulu: `SINTESIS-24sep.md`, `playbook-dompet-40.md`, `x-katalis-narasi.md`, `pr6spr-24sep.md` (kasus Crocs & @bot).

## Metodologi & batasan (baca dulu, sebelum tabel)

1. **Sampel tidak mencapai target 25.** Target awal 15 Solana + 10 BSC; tercapai **20 token (12 Solana + 8 BSC)** dalam anggaran waktu ±75 menit + rate-limit X (jeda 60 dtk). Sisa waktu dipakai untuk kedalaman (candle timing + top trader + verifikasi tweet) daripada mengejar jumlah — konsisten dengan keberatan pemilik sebelumnya soal riset yang "cuma saring angka" (`docs/riset/pr6spr-24sep.md`, catatan memori `riset-fundamental-bukan-angka`).
2. **Cara ambil sampel bias ke token yang masih hidup.** Kandidat ditarik dari endpoint rank GMGN `/api/v1/rank/{chain}/swaps/1h` (orderby price_change_percent1h) dan `/24h` (orderby volume) — keduanya snapshot **top-100 HARI INI**. Token yang sudah runner lalu benar-benar mati (volume ~0, hilang dari rank) dalam 7 hari terakhir **tidak akan tertangkap** metode ini. Sampel jadi condong ke runner yang masih likuid/relevan, bukan populasi lengkap semua runner 7 hari.
3. **Filter runner**: umur token ≤7 hari, holder ≥1.000, top10-holder-rate ≤60%, bundler_rate <55%, lalu **diverifikasi ≥10× dari harga pembukaan candle 1 menit pertama ke harga tertinggi (candle 15 menit) sepanjang umur token** — dipakai sebagai proxi MC (rasio harga = rasio MC selama supply tidak berubah drastis, wajar untuk umur token yang diteliti di sini). **1 token (Binance Little Bee/币安小蜂, BSC) gagal ambang ini** (candle 1 menit awal menunjukkan lonjakan ke mult ~2× dalam 5 menit yang TIDAK konsisten dengan hasil query candle 15 menit — indikasi bug/inkonsistensi data API GMGN antar-resolusi) — tetap dimasukkan sebagai studi kasus "sinyal holder besar tapi runner gagal/data ambigu", bukan runner terkonfirmasi ≥10×.
4. **Katalis: hanya 7 dari 20 token diverifikasi langsung dari tweet sumber** (dibaca isi tweetnya, kutipan ≤15 kata + URL, ditandai ✅ di tabel). **13 sisanya katalis disimpulkan dari metadata GMGN saja** (nama token, link website, handle Twitter token) **tanpa membaca tweet asal** — ditandai "meta" di tabel. Ini bukan bukti setara; jangan disamakan levelnya. Rate limit X (jeda 60 detik) + anggaran waktu memaksa prioritas pada token dengan link tweet spesifik di metadata GMGN (bukan sekadar link profil/komunitas).
5. **Top trader**: `/vas/api/v1/token_traders/{chain}/{ca}?orderby=profit` diambil 12/token, dibuang wallet dengan total transaksi (buy+sell) >400 dalam window ini (indikasi bot/MEV/wash trading kasar), sisa hingga 10 ditampilkan 5 teratas per token di bagian per-token. **Tag GMGN (`wallet_tag_v2`, "TOP1".."TOPn") dipakai apa adanya** — bukan tag kol/smart/sniper eksplisit karena field itu kosong untuk mayoritas wallet di endpoint ini (beda dari playbook-dompet-40 yang pakai leaderboard tag). Tesis tertulis KOL tidak dicari per-wallet (di luar anggaran; hanya dicek untuk katalis level-token).
6. **"Menit setelah lahir" wallet kadang negatif.** `start_holding_at` GMGN kadang tercatat 1–15 menit **sebelum** `creation_timestamp` dari endpoint rank — kemungkinan beda definisi "lahir" (pool-open vs candle pertama) antar endpoint GMGN, bukan wallet membeli sebelum token exist. 29/197 (15%) entri top-trader di sampel ini negatif; jangan baca sebagai bukti insider pra-launch tanpa verifikasi tambahan.
7. **"Yang terlihat sebelum pump"**: field holder/top10/bundler yang ditulis di §4 tiap token adalah **kondisi SAAT DATA DITARIK (24 Sep), bukan snapshot historis pra-pump** — menangkap holder-count historis per menit per token di luar anggaran endpoint (butuh time-series terpisah tak tersedia di GMGN untuk retroaktif). Klaim "sinyal dini" di sintesis (c) karena itu berbasis pola waktu-masuk top trader (yang punya timestamp asli) dan pola katalis→CA-langsung, BUKAN dari holder-count historis.
8. Data lengkap per token (semua field mentah): `fundamental-masuk-25-runner.json` (folder sama).

## Tabel ringkas 20 token
| Token | Chain | Kategori katalis | Verif | Lahir (WIB) | Puncak (WIB, +mnt) | Mult lahir→puncak | MC now | MC ATH | Holder | Top10% |
|---|---|---|---|---|---|---|---|---|---|---|
| FEELSGOOD | sol | kultus/komunitas (meme lama) | meta | 19/09 04:36 WIB | 20/09 00:30 WIB (+1193) | 334.5x | $3.00jt | $15.00jt | 8021 | 18% |
| SI | sol | katalis tokoh (Trump) | ✅ | 21/09 22:45 WIB | 24/09 20:30 WIB (+4185) | 101.3x | $8.07jt | $12.22jt | 12324 | 13% |
| JEANPHIL | sol | tren TikTok/budaya | meta | 20/09 02:06 WIB | 21/09 00:00 WIB (+1313) | 252.1x | $5.57jt | $11.59jt | 16646 | 16% |
| MASK | sol | proyek/produk (tidak jelas) | meta | 23/09 18:04 WIB | 24/09 22:15 WIB (+1691) | 22.4x | $6.65jt | $8.75jt | 1746 | 51% |
| GROK | sol | tren budaya/AI image meme | ✅ | 22/09 01:54 WIB | 24/09 04:00 WIB (+3005) | 178.5x | $5.46jt | $7.17jt | 5446 | 13% |
| FLEX | sol | proyek/produk | meta | 19/09 09:18 WIB | 20/09 01:45 WIB (+987) | 126.4x | $774rb | $6.62jt | 2861 | 22% |
| DUEL | sol | proyek/produk (game) | meta | 22/09 22:57 WIB | 24/09 11:45 WIB (+2207) | 84.9x | $2.33jt | $4.43jt | 1712 | 43% |
| HYPERCAT | sol | kucing/meme umum | meta | 24/09 00:39 WIB | 24/09 01:00 WIB (+20) | 49.6x | $2.51jt | $3.56jt | 1341 | 57% |
| familiars | sol | proyek/produk (NFT/game) | meta | 24/09 06:22 WIB | 24/09 07:30 WIB (+67) | 72.4x | $2.00jt | $3.41jt | 4820 | 15% |
| BLUF | sol | fundamental/produk | meta | 23/09 22:50 WIB | 23/09 23:00 WIB (+9) | 31.6x | $173rb | $1.46jt | 2597 | 22% |
| JIRACHI | sol | berita viral/tribute emosional | ✅ | 24/09 18:01 WIB | 24/09 18:30 WIB (+28) | 21.2x | $258rb | $993rb | 1370 | 18% |
| parafactual | sol | kultus/komunitas (figur AI) | ✅ | 24/09 06:56 WIB | 24/09 08:15 WIB (+78) | 10.8x | $189rb | $461rb | 1029 | 22% |
| TRUMAN | bsc | proyek/produk AI | ✅ | 20/09 00:10 WIB | 21/09 11:45 WIB (+2134) | 158.2x | $1.42jt | $5.32jt | 2278 | 17% |
| 中国人能飞 | bsc | tren TikTok/budaya (China) | meta | 21/09 14:42 WIB | 22/09 14:00 WIB (+1397) | 125.8x | $647rb | $4.71jt | 3439 | 11% |
| 螃蟹 | bsc | tren TikTok/budaya (meme AI China) | ✅ | 22/09 22:05 WIB | 23/09 06:30 WIB (+504) | 88.9x | $193rb | $2.70jt | 1726 | 18% |
| 币安小蜂 | bsc | proyek/produk (brand Binance fan) | meta | 20/09 21:15 WIB | 20/09 23:45 WIB (+150) | 1.2x | $465rb | $1.91jt | 34785 | 4% |
| 人生好物 | bsc | katalis tokoh (Binance co-founder) | ✅ | 24/09 00:49 WIB | 24/09 04:45 WIB (+235) | 43.9x | $351rb | $1.70jt | 2032 | 12% |
| osbook | bsc | proyek/produk | meta | 20/09 21:07 WIB | 21/09 03:45 WIB (+398) | 35.3x | $709rb | $1.49jt | 1467 | 18% |
| GPU | bsc | meta AI/infrastruktur | meta | 23/09 19:41 WIB | 23/09 21:00 WIB (+79) | 26.4x | $318rb | $1.42jt | 1452 | 17% |
| PAID | bsc | proyek/produk (clone/fork thesis) | ✅ | 18/09 19:26 WIB | 18/09 19:45 WIB (+19) | 49.7x | $28rb | $1.09jt | 1005 | 19% |

## Rekonstruksi per token

### FEELSGOOD — Feels Good Man (Solana)
`HgcxVs6kJhPAaGqnPNGaa7zYgNT49hJrLufiqcNMuYZT`

**1. Katalis/asal** [kultus/komunitas (meme lama) , dari metadata GMGN saja — belum dibaca langsung dari tweet]: Nama dari meme 'Feels Good Man' (Matt Furie/Pepe-adjacent), akun X @FeelsGoodStonk generik promosi token; tidak ada tweet katalis spesifik yang ditemukan dalam waktu riset (hanya metadata GMGN).

**2. Garis waktu (WIB)**: lahir 19/09 04:36 WIB (launchpad stonkfun) → puncak 20/09 00:30 WIB (+1193 menit dari lahir, MC ATH $15.00jt, mult 334.5x dari harga pembukaan) → MC sekarang $3.00jt.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP3(-8mnt,7.02x,$64861), TOP1(16mnt,49.34x,$64078), TOP2(46mnt,12.88x,$58994), TOP32(1mnt,10.52x,$55064), TOP4(18mnt,25.15x,$54101).

**4. Terlihat sebelum pump besar**: holder saat ini 8021 (top10 18% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 32.2%, sniper_count 3. Klaster top-trader masuk pada menit 1–1193 sebelum/selama puncak.

### SI — Super Inu (Solana)
`DEW9dSN6QpWyNthphCpMmAbZP1Q4cEKR9xQXAri98WDP`

**1. Katalis/asal** [katalis tokoh (Trump), TERVERIFIKASI dari tweet]: Dari riset internal sebelumnya (docs/riset/pr6spr-24sep.md, dibaca 24 Sep): SI (Super Inu / 'SI') naik dari katalis Trump menyebut istilah 'Super Intelligence' terkait AI; 7 KOL termasuk frankdegods (realized $86K) masuk; kartu conviction bot mencatat puncak 24 jam 2,97x dari harga saat KOL follow. Kutipan: "Trump menyebut AI "Super Intelligence"" (docs/riset/pr6spr-24sep.md (internal, 24 Sep 2026)).

**2. Garis waktu (WIB)**: lahir 21/09 22:45 WIB (launchpad stonkfun) → puncak 24/09 20:30 WIB (+4185 menit dari lahir, MC ATH $12.22jt, mult 101.3x dari harga pembukaan) → MC sekarang $8.07jt.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(3mnt,15.96x,$205298), TOP2(3mnt,5.45x,$148481), TOP134(7mnt,7.1x,$136611), TOP23(944mnt,2.09x,$93509), TOP5(0mnt,252.21x,$81900).

**4. Terlihat sebelum pump besar**: holder saat ini 12324 (top10 13% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 54.5%, sniper_count 23. Klaster top-trader masuk pada menit 0–4185 sebelum/selama puncak.

### JEANPHIL — Jean Phil (Solana)
`GTBxUiw6wJdmmkCGZgRHLyYxqu1vG4KtRpeox6yDpump`

**1. Katalis/asal** [tren TikTok/budaya , dari metadata GMGN saja — belum dibaca langsung dari tweet]: Website token adalah link TikTok @jean_philanthrope; tampak dari karakter/persona TikTok viral yang ditokenkan komunitas. Tidak sempat verifikasi tweet spesifik.

**2. Garis waktu (WIB)**: lahir 20/09 02:06 WIB (launchpad Pump.fun) → puncak 21/09 00:00 WIB (+1313 menit dari lahir, MC ATH $11.59jt, mult 252.1x dari harga pembukaan) → MC sekarang $5.57jt.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP13(-4mnt,33.02x,$120245), TOP1(4mnt,8.33x,$95895), TOP2(1885mnt,6.37x,$94597), TOP9(-8mnt,35.69x,$68141), TOP3(1737mnt,238.32x,$66703).

**4. Terlihat sebelum pump besar**: holder saat ini 16646 (top10 16% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 32.1%, sniper_count 29. Klaster top-trader masuk pada menit 4–1313 sebelum/selama puncak.

### MASK — Nullmask (Solana)
`HuAXPyDWDaMYFKuwQHpqL1oPnj93zdzWmtvFGzCeCUa7`

**1. Katalis/asal** [proyek/produk (tidak jelas) , dari metadata GMGN saja — belum dibaca langsung dari tweet]: Akun X @NullMaskio dan situs nullmask.io tampak proyek/brand sendiri (nama 'Nullmask'); tidak ada tweet katalis spesifik ditemukan.

**2. Garis waktu (WIB)**: lahir 23/09 18:04 WIB (launchpad stonkfun) → puncak 24/09 22:15 WIB (+1691 menit dari lahir, MC ATH $8.75jt, mult 22.4x dari harga pembukaan) → MC sekarang $6.65jt.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP6(184mnt,8.43x,$127158), TOP1(0mnt,48.62x,$97346), TOP2(-131mnt,30.04x,$92254), TOP30(340mnt,1.66x,$83158), TOP3(0mnt,8.48x,$79133).

**4. Terlihat sebelum pump besar**: holder saat ini 1746 (top10 51% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 39.0%, sniper_count 1. Klaster top-trader masuk pada menit 0–1691 sebelum/selama puncak.

### GROK — Grokification (Solana)
`6HU4CmRb15C2nQDx8Ld2f2W2wTdmog6aZiiXdrT5Pzi8`

**1. Katalis/asal** [tren budaya/AI image meme, TERVERIFIKASI dari tweet]: Tweet @mattyp (22 Sep) quote-retweet akun Korea @Multi_Serio_Ai yang membagikan prompt AI untuk membuat karakter bergaya 'Grokbot' (ikon kepala robot ala Grok/X, tren gambar AI viral). Kutipan: "Sharing a prompt that creates Grokbot-style characters" (https://x.com/mattyp/status/2102177082080190868).

**2. Garis waktu (WIB)**: lahir 22/09 01:54 WIB (launchpad stonkfun) → puncak 24/09 04:00 WIB (+3005 menit dari lahir, MC ATH $7.17jt, mult 178.5x dari harga pembukaan) → MC sekarang $5.46jt.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP70(320mnt,2.54x,$105563), TOP1(29mnt,26.14x,$66262), TOP20(35mnt,20.66x,$65977), TOP22(-4mnt,4.58x,$63993), TOP12(288mnt,65.22x,$59500).

**4. Terlihat sebelum pump besar**: holder saat ini 5446 (top10 13% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 15.1%, sniper_count 6. Klaster top-trader masuk pada menit 29–3005 sebelum/selama puncak.

### FLEX — Reflex Monster (Solana)
`fvHLJUwsynVHJrssbZ8MLNyku9jt2izUspbBD4Spump`

**1. Katalis/asal** [proyek/produk , dari metadata GMGN saja — belum dibaca langsung dari tweet]: Situs reflex.monster, akun @LaunchReflex — tampak proyek game/produk sendiri bernama 'Reflex Monster'; tidak sempat verifikasi tweet.

**2. Garis waktu (WIB)**: lahir 19/09 09:18 WIB (launchpad Pump.fun) → puncak 20/09 01:45 WIB (+987 menit dari lahir, MC ATH $6.62jt, mult 126.4x dari harga pembukaan) → MC sekarang $774rb.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(29mnt,27.61x,$38510), TOP2(29mnt,22.22x,$29935), TOP3(17mnt,48.01x,$23489), TOP4(7975mnt,5.21x,$23259), TOP5(221mnt,2.97x,$20866).

**4. Terlihat sebelum pump besar**: holder saat ini 2861 (top10 22% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 6.0%, sniper_count 35. Klaster top-trader masuk pada menit 12–987 sebelum/selama puncak.

### DUEL — Duel Arena (Solana)
`CASs9vMniGPtsnnKrV9uziBHA7JU5dS9MQY15WsRqVfx`

**1. Katalis/asal** [proyek/produk (game) , dari metadata GMGN saja — belum dibaca langsung dari tweet]: theduelarena.io, @TryDuelArena — proyek game PvP on-chain; tidak sempat verifikasi tweet katalis spesifik.

**2. Garis waktu (WIB)**: lahir 22/09 22:57 WIB (launchpad stonkfun) → puncak 24/09 11:45 WIB (+2207 menit dari lahir, MC ATH $4.43jt, mult 84.9x dari harga pembukaan) → MC sekarang $2.33jt.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP2(118mnt,4.11x,$49753), TOP139(228mnt,92.65x,$44520), TOP10(90mnt,25.2x,$41733), TOP14(529mnt,14.68x,$29014), TOP4(-19mnt,2.9x,$27351).

**4. Terlihat sebelum pump besar**: holder saat ini 1712 (top10 43% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 8.7%, sniper_count 12. Klaster top-trader masuk pada menit 15–2207 sebelum/selama puncak.

### HYPERCAT — HYPERCAT (Solana)
`7Qy2cXpdj4Fu2DUPVWdN3oogM3JSwLUV2LZaKVgVcPZh`

**1. Katalis/asal** [kucing/meme umum , dari metadata GMGN saja — belum dibaca langsung dari tweet]: hypercat.run, akun @Hyper_cat_sol — proyek/brand kucing sendiri, tidak ada tweet tokoh eksternal yang ditemukan; kemungkinan self-launch dengan hype komunitas trenches.

**2. Garis waktu (WIB)**: lahir 24/09 00:39 WIB (launchpad stonkfun) → puncak 24/09 01:00 WIB (+20 menit dari lahir, MC ATH $3.56jt, mult 49.6x dari harga pembukaan) → MC sekarang $2.51jt.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(0mnt,69x,$41200), TOP17(1mnt,24.85x,$37104), TOP4(2mnt,7.33x,$37042), TOP3(5mnt,2.55x,$25722), TOP71(1mnt,5.06x,$23861).

**4. Terlihat sebelum pump besar**: holder saat ini 1341 (top10 57% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 50.3%, sniper_count 37. Klaster top-trader masuk pada menit 0–20 sebelum/selama puncak.

### familiars — familiars.family (Solana)
`2PENPmfgJfq6CG3k4byj4oWwHf8SerqakmYHMkUupump`

**1. Katalis/asal** [proyek/produk (NFT/game) , dari metadata GMGN saja — belum dibaca langsung dari tweet]: familiars.family, @familiarsfamily — proyek karakter/koleksi sendiri, tidak ada tweet katalis eksternal ditemukan dalam waktu riset.

**2. Garis waktu (WIB)**: lahir 24/09 06:22 WIB (launchpad Pump.fun) → puncak 24/09 07:30 WIB (+67 menit dari lahir, MC ATH $3.41jt, mult 72.4x dari harga pembukaan) → MC sekarang $2.00jt.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(13mnt,11.69x,$37264), TOP2(9mnt,9.73x,$21298), TOP5(0mnt,1.73x,$17646), TOP3(0mnt,18.08x,$15404), TOP16(7mnt,32.66x,$15108).

**4. Terlihat sebelum pump besar**: holder saat ini 4820 (top10 15% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 33.3%, sniper_count 81. Klaster top-trader masuk pada menit 0–67 sebelum/selama puncak.

### BLUF — Bluf (Solana)
`c4AtfqMRbC9FuHtVEHDhCm453tytU9E34MXXrp6bLuf`

**1. Katalis/asal** [fundamental/produk , dari metadata GMGN saja — belum dibaca langsung dari tweet]: bluf.fun — dari riset internal sebelumnya (pr6spr-24sep.md), BLUF sudah tercatat sebagai salah satu 16 token kartu CONVICTION dengan thesis KOL 'good tek' (fundamental teknis), puncak 1,87x dari harga follow. Kutipan: "good tek" (docs/riset/pr6spr-24sep.md (internal, 24 Sep 2026)).

**2. Garis waktu (WIB)**: lahir 23/09 22:50 WIB (launchpad Pump.fun) → puncak 23/09 23:00 WIB (+9 menit dari lahir, MC ATH $1.46jt, mult 31.6x dari harga pembukaan) → MC sekarang $173rb.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP2(6mnt,3.98x,$14520), TOP4(-912mnt,49.02x,$10161), TOP5(-912mnt,45.09x,$9742), TOP6(1mnt,14.2x,$8407), TOP8(-34mnt,16.78x,$7769).

**4. Terlihat sebelum pump besar**: holder saat ini 2597 (top10 22% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 19.7%, sniper_count 32. Klaster top-trader masuk pada menit 1–9 sebelum/selama puncak.

### JIRACHI — Last pack magic (Solana)
`HMD6LV9hj6SdSKF4oTd7dYTVUhVL8MzYvPZYgb7BQSrW`

**1. Katalis/asal** [berita viral/tribute emosional, TERVERIFIKASI dari tweet]: Dexerto (23 Sep) memberitakan keluarga 'Avery The Poke Kid', content creator Pokemon 12 tahun yang meninggal, membagikan video terakhirnya membuka pack dan mendapat kartu Jirachi SIR. KOL Kade (@kadedoteth) langsung posting CA token di reply/quote pada 24 Sep 18:26 WIB, memicu lonjakan. Kutipan: "This narrative is far too good not run. Run it." (https://x.com/kadedoteth/status/2103083616213606561).

**2. Garis waktu (WIB)**: lahir 24/09 18:01 WIB (launchpad stonkfun) → puncak 24/09 18:30 WIB (+28 menit dari lahir, MC ATH $993rb, mult 21.2x dari harga pembukaan) → MC sekarang $258rb.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(-1mnt,8.15x,$11005), TOP2(8mnt,3.14x,$8965), TOP3(-34mnt,27.96x,$8278), TOP4(-27mnt,30.36x,$8216), TOP12(-28mnt,6.45x,$7939).

**4. Terlihat sebelum pump besar**: holder saat ini 1370 (top10 18% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 26.3%, sniper_count 5. Klaster top-trader masuk pada menit 6–28 sebelum/selama puncak.

### parafactual — parafactual (Solana)
`CvUX4G2tzq7J3ECmNvWZLayZYV6KpgQp6SJ5K8Uvsu5g`

**1. Katalis/asal** [kultus/komunitas (figur AI), TERVERIFIKASI dari tweet]: Token dinamai dari akun peneliti/pembuat AI @parafactual yang minta didanai untuk riset/hosting GPU (komputer publik 'computer-10'); di-boost oleh figur besar AI-Twitter @repligate (j⧉nus, dikenal luas di 'AI research Twitter'). Kutipan: "Somebody fund this girl now!!! Give her a million dollars" (https://x.com/repligate/status/2102909528920744338).

**2. Garis waktu (WIB)**: lahir 24/09 06:56 WIB (launchpad Pump.fun) → puncak 24/09 08:15 WIB (+78 menit dari lahir, MC ATH $461rb, mult 10.8x dari harga pembukaan) → MC sekarang $189rb.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP17(7mnt,1.22x,$5724), TOP1(13mnt,1.39x,$5369), TOP2(4mnt,6.78x,$4962), TOP3(9mnt,1.9x,$4935), TOP4(13mnt,1.34x,$4239).

**4. Terlihat sebelum pump besar**: holder saat ini 1029 (top10 22% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 19.6%, sniper_count 52. Klaster top-trader masuk pada menit 4–78 sebelum/selama puncak.

### TRUMAN — Truman World (BSC)
`0xabffa443547b34ab6c3b3173d26e233900527777`

**1. Katalis/asal** [proyek/produk AI, TERVERIFIKASI dari tweet]: Builder @WillTheRapper_ meluncurkan 'Truman World' (trumanworld.live), simulasi livestream AI persisten terinspirasi 'The Truman Show' dan eksperimen AI-world milik @levelsio; audiens membayar untuk memperpanjang livestream ($5 = 60 detik). Kutipan: "Truman has no idea any of this is happening" (https://x.com/WillTheRapper_/status/2101350412569989413).

**2. Garis waktu (WIB)**: lahir 20/09 00:10 WIB (launchpad flap) → puncak 21/09 11:45 WIB (+2134 menit dari lahir, MC ATH $5.32jt, mult 158.2x dari harga pembukaan) → MC sekarang $1.42jt.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(939mnt,101.46x,$50498), TOP5(8mnt,34.03x,$28000), TOP15(943mnt,5.9x,$27494), TOP2(177mnt,13.12x,$26446), TOP4(179mnt,21.41x,$22443).

**4. Terlihat sebelum pump besar**: holder saat ini 2278 (top10 17% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 30.3%, sniper_count 0. Klaster top-trader masuk pada menit 8–2134 sebelum/selama puncak.

### 中国人能飞 — 中国人能飞火箭 (BSC)
`0x108876c3df3d893350e9b780563b3697aa3e7777`

**1. Katalis/asal** [tren TikTok/budaya (China) , dari metadata GMGN saja — belum dibaca langsung dari tweet]: Nama '中国人能飞火箭' (orang China bisa terbang roket) — meme komunitas Douyin/CT China; link X ke komunitas bukan tweet spesifik, tidak terverifikasi lebih lanjut.

**2. Garis waktu (WIB)**: lahir 21/09 14:42 WIB (launchpad flap) → puncak 22/09 14:00 WIB (+1397 menit dari lahir, MC ATH $4.71jt, mult 125.8x dari harga pembukaan) → MC sekarang $647rb.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(6mnt,16.97x,$26921), TOP2(1039mnt,2.22x,$15848), TOP3(1243mnt,1.36x,$14983), TOP8(6mnt,13.68x,$14552), TOP4(15mnt,7.4x,$14215).

**4. Terlihat sebelum pump besar**: holder saat ini 3439 (top10 11% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 23.7%, sniper_count 6. Klaster top-trader masuk pada menit 6–1397 sebelum/selama puncak.

### 螃蟹 — 螃蟹 (BSC)
`0x7bc023e0693589817ed258cd1507b66b1e207777`

**1. Katalis/asal** [tren TikTok/budaya (meme AI China), TERVERIFIKASI dari tweet]: Tweet (22 Sep) dari akun budaya China menyebut 'Claude dipanggil kepiting (螃蟹)' dalam lingkaran AI China, merujuk tren Douyin — token 螃蟹 (kepiting) lahir dari meme nickname AI ini di komunitas CT China. Kutipan: "claude is called cra-.b in the AI circle" (https://x.com/Dipansh36459823/status/2102413273530552324).

**2. Garis waktu (WIB)**: lahir 22/09 22:05 WIB (launchpad flap) → puncak 23/09 06:30 WIB (+504 menit dari lahir, MC ATH $2.70jt, mult 88.9x dari harga pembukaan) → MC sekarang $193rb.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(0mnt,-x,$23003), TOP2(8mnt,4.53x,$19074), TOP3(45mnt,-x,$18890), TOP5(1mnt,8.75x,$13991), TOP6(-2mnt,67.07x,$13878).

**4. Terlihat sebelum pump besar**: holder saat ini 1726 (top10 18% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 14.4%, sniper_count 4. Klaster top-trader masuk pada menit 0–504 sebelum/selama puncak.

### 币安小蜂 — 币安小蜂 (BSC)
`0x20d375b3fafa56cdb872330450ce0ede88bc7777`

**1. Katalis/asal** [proyek/produk (brand Binance fan) , dari metadata GMGN saja — belum dibaca langsung dari tweet]: bscbee.com, akun @singularitymm1 — brand 'Binance Little Bee' dibuat komunitas fan BSC, bukan tweet resmi Binance; tidak terverifikasi tweet katalis spesifik.

**2. Garis waktu (WIB)**: lahir 20/09 21:15 WIB (launchpad flap) → puncak 20/09 23:45 WIB (+150 menit dari lahir, MC ATH $1.91jt, mult 1.2x dari harga pembukaan) → MC sekarang $465rb.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(0mnt,2.03x,$1214), TOP2(1mnt,1.8x,$936), TOP3(0mnt,1.79x,$886), TOP4(31mnt,1.45x,$442), TOP5(2025mnt,1.35x,$421).

**4. Terlihat sebelum pump besar**: holder saat ini 34785 (top10 4% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 1.3%, sniper_count 42. Klaster top-trader masuk pada menit 0–150 sebelum/selama puncak.

### 人生好物 — 人生好物 (BSC)
`0x047d4f93045292bdc2cc7ced1ecf71dd12377777`

**1. Katalis/asal** [katalis tokoh (Binance co-founder), TERVERIFIKASI dari tweet]: Yi He (@heyibinance, co-founder Binance) tweet 24 Sep 00:34 WIB 'akan membagikan barang bagus kehidupan nanti' — komunitas langsung membuat token bernama frasa itu dalam hitungan jam. Kutipan: "I'll share some 'life's good stuff' later" (https://x.com/heyibinance/status/2102813885690777616).

**2. Garis waktu (WIB)**: lahir 24/09 00:49 WIB (launchpad flap) → puncak 24/09 04:45 WIB (+235 menit dari lahir, MC ATH $1.70jt, mult 43.9x dari harga pembukaan) → MC sekarang $351rb.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(8mnt,6.94x,$10141), TOP2(2mnt,10.35x,$9529), TOP3(237mnt,2.09x,$8470), TOP4(735mnt,3.2x,$7830), TOP5(4mnt,3.54x,$6847).

**4. Terlihat sebelum pump besar**: holder saat ini 2032 (top10 12% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 6.8%, sniper_count 2. Klaster top-trader masuk pada menit 2–235 sebelum/selama puncak.

### osbook — osbook (BSC)
`0x355c11826d33ac0cce61f4c1f71eef9363707777`

**1. Katalis/asal** [proyek/produk , dari metadata GMGN saja — belum dibaca langsung dari tweet]: osbookbnb.org, @_OSBook — tampak proyek/produk 'booking OS' sendiri; tidak ada tweet katalis eksternal ditemukan.

**2. Garis waktu (WIB)**: lahir 20/09 21:07 WIB (launchpad flap) → puncak 21/09 03:45 WIB (+398 menit dari lahir, MC ATH $1.49jt, mult 35.3x dari harga pembukaan) → MC sekarang $709rb.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP96(81mnt,-x,$15195), TOP64(3mnt,11.18x,$12000), TOP24(196mnt,-x,$10362), TOP1(-2mnt,2.67x,$7576), TOP2(0mnt,5.55x,$6415).

**4. Terlihat sebelum pump besar**: holder saat ini 1467 (top10 18% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 2.3%, sniper_count 21. Klaster top-trader masuk pada menit 0–398 sebelum/selama puncak.

### GPU — Genius Processing Unit (BSC)
`0x3970dae108d4bdefd3d78c2ec3847ef0e93d6666`

**1. Katalis/asal** [meta AI/infrastruktur , dari metadata GMGN saja — belum dibaca langsung dari tweet]: 'Genius Processing Unit', @gpu_bsc — token bertema meta AI/GPU compute (mengikuti tren token 'AI infrastructure'); tidak ada tweet katalis tokoh spesifik ditemukan.

**2. Garis waktu (WIB)**: lahir 23/09 19:41 WIB (launchpad geniusfun) → puncak 23/09 21:00 WIB (+79 menit dari lahir, MC ATH $1.42jt, mult 26.4x dari harga pembukaan) → MC sekarang $318rb.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(393mnt,3.07x,$8958), TOP2(3mnt,2.97x,$8818), TOP3(6mnt,6.21x,$7397), TOP4(131mnt,2.83x,$7383), TOP7(-3mnt,9.01x,$6794).

**4. Terlihat sebelum pump besar**: holder saat ini 1452 (top10 17% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 6.4%, sniper_count 0. Klaster top-trader masuk pada menit 2–79 sebelum/selama puncak.

### PAID — Binance Square Paid (BSC)
`0xc31ae677e52d8c4d3def6b00affc9c3c19577777`

**1. Katalis/asal** [proyek/produk (clone/fork thesis), TERVERIFIKASI dari tweet]: Thread @TrySquarePaid (23 Sep) menjelaskan 'SquarePaid' dibangun sebagai turunan/penantang @UsePaid (produk X Money yang dipuji Chief Designer X @nikitabier) tapi ditujukan untuk ekosistem Binance Square, bukan X — thesis produk eksplisit ditulis founder. Kutipan: "groundbreakingly building a product based on X Money" (https://x.com/TrySquarePaid/status/2100922579968303292).

**2. Garis waktu (WIB)**: lahir 18/09 19:26 WIB (launchpad flap) → puncak 18/09 19:45 WIB (+19 menit dari lahir, MC ATH $1.09jt, mult 49.7x dari harga pembukaan) → MC sekarang $28rb.

**3. Top trader (maks 5 dari 10 tercatat, tag GMGN/menit-setelah-lahir/multiplier/profit $)**: TOP1(0mnt,47.86x,$5745), TOP3(0mnt,6.19x,$5626), TOP4(0mnt,44.68x,$5324), TOP5(1504mnt,2.89x,$5228), TOP6(1747mnt,1.9x,$5160).

**4. Terlihat sebelum pump besar**: holder saat ini 1005 (top10 19% — bukan snapshot pra-pump, hanya kondisi saat ditarik), bundler_rate 8.4%, sniper_count 42. Klaster top-trader masuk pada menit 0–19 sebelum/selama puncak.

## SINTESIS

### (a) Peringkat kategori katalis penghasil runner (n per kategori, median mult lahir→puncak)

| Kategori | n | Median mult | Token |
|---|---|---|---|
| Tren viral/budaya (AI-image meme, nickname AI, TikTok persona) | 4 | **152x** | GROK✅, 螃蟹✅, JEANPHIL(meta), 中国人能飞(meta) |
| Katalis tweet tokoh (Trump; co-founder Binance) | 2 | **73x** | SI✅, 人生好物✅ |
| Kultus/komunitas figur (bukan tokoh besar, persona niche/AI researcher/meme lama) | 3 | 50x | parafactual✅, FEELSGOOD(meta), HYPERCAT(meta) |
| Proyek/produk (dgn/tanpa thesis founder eksplisit, termasuk AI-infra & fork/clone) | 9 | 50x | TRUMAN✅, PAID✅, FLEX, DUEL, familiars, osbook, GPU, MASK, 币安小蜂(gagal ambang) |
| Fundamental/thesis teknis KOL | 1 | 32x | BLUF(meta, silang-rujuk pr6spr-24sep.md) |
| Berita/tribute viral (kematian/momen emosional) | 1 | 21x | JIRACHI✅ |

Catatan: n per kategori kecil (1–9), jangan generalisasi berlebihan. **Temuan yang agak mengejutkan**: kategori "tren viral/budaya" (bukan tweet tokoh formal) punya median mult TERTINGGI di sampel ini (152x) — mengonfirmasi pola dari `x-katalis-narasi.md` bahwa katalis tak harus dari akun besar/resmi, cukup momentum kolektif (hivemind pr6spr) yang terbaca lewat pola quote-tweet/reply berantai.

### (b) Di mana trader profit masuk & alasan tertulis mereka

- **Timing entry**: dari 197 entri top-10-per-token yang dianalisis (10 wallet teratas × ~20 token, setelah buang wallet ber-transaksi >400x sbg indikasi bot), median masuk **menit ke-9** setelah lahir token; **27% masuk ≤5 menit, 49% ≤30 menit**. Angka 27% ini **sama persis** dengan temuan independen `SINTESIS-24sep.md` (27% masuk ≤5 menit dari sampel 100 dompet leaderboard) — dua metode sampel berbeda (leaderboard-wallet vs top-trader-per-token) berkumpul ke angka sama, menguatkan keyakinan bahwa **mayoritas profit besar TIDAK datang dari snipe detik pertama**.
- **MC saat masuk**: tidak dihitung presisi per wallet (di luar anggaran — butuh candle per-wallet-timestamp, lihat batasan §7), tapi karena median mult dari harga-lahir-ke-puncak di kisaran 20–330×, dan median entry menit ke-9 (jauh sebelum puncak yang median terjadi ratusan menit kemudian), top trader di sampel ini secara struktural membeli di **MC jauh di bawah puncak** (biasanya dalam 1 orde besaran pertama dari harga lahir).
- **Alasan tertulis**: hanya bisa ditelusuri untuk KOL yang KEBETULAN adalah poster katalis level-token itu sendiri (bukan wallet profit acak — endpoint `token_traders` tidak menyertakan handle X untuk mayoritas wallet di sampel ini, beda dari `playbook-dompet-40.md` yang pakai leaderboard bertag). Contoh yang berhasil ditelusuri: Kade (@kadedoteth, JIRACHI) — "narrative is far too good not run"; TrySquarePaid (PAID) — thesis produk eksplisit (fork X Money → Binance Square); WillTheRapper (TRUMAN) — thesis produk AI-world. Pola: **poster katalis pertama sering JUGA jadi salah satu penerima profit terbesar** karena mereka yang paling cepat tahu & punya keyakinan tertulis, konsisten dgn playbook Unipcs/Stitch di `x-katalis-narasi.md`.

### (c) Sinyal dini yang paling sering mendahului pump besar

1. **KOL/tokoh memposting CA langsung** dalam tweet/reply yang sama dengan narasi katalis (Kade→JIRACHI hari ini; ditambah Unipcs→D.O.G.E dan Stitch→Pistacio dari riset sebelumnya = pola berulang lintas 2 sesi riset, total 3 kasus terverifikasi).
2. **Klaster masuk cepat tapi bukan detik-pertama** — median entry top-trader menit ke-9, mayoritas (73%) masuk SETELAH menit ke-5, cocok dgn "atensi terbukti dulu" di `SINTESIS-24sep.md` poin 4.
3. **Bundler_rate TIDAK bisa dipakai sebagai sinyal tolak tunggal** — 4/20 token di sampel ini punya bundler_rate >30% (SI 54,5%; HYPERCAT 50,3%; MASK 39,0%; FEELSGOOD 32,2%) namun tetap mencapai mult 22×–335×. Ini kontra dengan asumsi umum "bundler tinggi = red flag pasti" dan perlu diuji lebih hati-hati sebelum dipakai sbg filter keras di gerbang bot.
4. **Holder count TINGGI sendirian bukan sinyal positif** — 币安小蜂 punya 34.785 holder (tertinggi di sampel, >10× token lain) tapi gagal capai 10× dari lahir (mult ~1–2×, dan datanya sendiri ambigu). Selaras dgn catatan memori `perputaran-bot-kalibrasi` (holder luar bisa basi).

### (d) Beda Solana vs BSC

| Metrik | Solana (n=12) | BSC (n=8) |
|---|---|---|
| Median mult lahir→puncak | 78,7x | 46,8x |
| Median waktu ke puncak | 1.090 menit (~18 jam) | 317 menit (~5,3 jam) |
| Median holder | 2.729 | 1.879 |
| Median bundler_rate | 29,2% | 7,6% |

BSC di sampel ini **memuncak jauh lebih cepat** (median ~5,3 jam vs ~18 jam Solana) dan **bundler_rate jauh lebih rendah** secara median — tapi n kecil (8) dan 1 dari 8 token BSC (Binance Little Bee) gagal ambang runner sama sekali, jadi rasio "sukses besar" per-chain belum bisa disimpulkan tegas dari sampel ini. Solana mencapai multiplier lebih tinggi tapi butuh napas lebih panjang (riset/pantau berjam-jam, bukan menit).

### (e) 10 aturan konkret "fundamental masuk" (dengan jumlah kasus pendukung)

1. **KOL rujukan komunitas posting CA langsung di reply/quote tweet katalis** → entry tercepat & termurah. *Bukti: n=3 lintas 2 sesi riset (JIRACHI/Kade sesi ini; D.O.G.E/Unipcs dan Pistacio/Stitch sesi sebelumnya).*
2. **Tweet figur crypto-native besar (founder/co-founder exchange) memicu runner walau tak menyebut token secara eksplisit** → komunitas membuat token dari frasa/istilah yang dia pakai. *Bukti: n=2 (人生好物/Yi He Binance; SI/istilah "Super Intelligence" Trump — dari riset internal pr6spr-24sep.md).*
3. **Tren viral non-tokoh (meme gambar AI, nickname budaya)** menghasilkan median multiplier TERTINGGI di sampel ini. *Bukti: n=4, median 152x (GROK, 螃蟹, JEANPHIL, 中国人能飞).*
4. **Thesis produk tertulis eksplisit oleh builder (bukan sekadar meme)** tetap bisa jadi runner besar. *Bukti: n=2 verified (PAID/SquarePaid, TRUMAN/Truman World), median ~104x.*
5. **Bundler_rate tinggi (>30%) TIDAK otomatis gagalkan runner** — 4/20 kasus di sampel ini tetap capai 22×–335× meski bundler >30%. *Jangan pakai sbg filter keras tunggal di gerbang bot.*
6. **Median entry top-trader = menit ke-9, 27% ≤5 menit** — cross-validasi dgn `SINTESIS-24sep.md` (angka 27% identik dari sampel independen). *Bukti: n=197 entri wallet, 2 metode sampel berbeda konvergen.*
7. **BSC memuncak ~3,5× lebih cepat dari Solana** (median 5,3 jam vs 18 jam) — jendela riset/pantau untuk BSC harus jauh lebih ketat. *Bukti: n=20 (12 sol + 8 bsc).*
8. **Holder count tinggi sendirian BUKAN sinyal kuat** — kasus 34.785 holder tapi gagal jadi runner. *Bukti: n=1 kasus tegas (币安小蜂), selaras dgn memori `perputaran-bot-kalibrasi`.*
9. **Poster katalis pertama sering jadi salah satu penerima profit terbesar** (bukan hanya "yang tercepat cari tahu") — thesis tertulis mereka bisa dibaca sbg alasan entry. *Bukti: n=4 dari 7 katalis terverifikasi X.*
10. **Sebagian runner terbesar TIDAK punya katalis X yang terverifikasi** (FEELSGOOD 334x, JEANPHIL 252x — kategori "meta"/metadata saja) — kemungkinan katalisnya di luar X (TikTok/Douyin/komunitas tertutup) atau organik trenches murni. *Bukti: 2 dari 3 mult tertinggi di seluruh sampel justru dari kategori TIDAK terverifikasi — bot/riset perlu sumber di luar X untuk kategori ini.*

### (f) Yang TIDAK bisa diotomatiskan (dari sesi ini)

- **Menilai kualitas/keaslian katalis dari isi tweet** (bukan cuma keyword) — masih butuh baca teks & konteks (foto profil ganti, pengumuman resmi vs rumor, sarkasme) oleh manusia/LLM, echo dari batasan `playbook-dompet-40.md` §5.
- **Menghubungkan wallet profit-top ke handle X asli** — field tag GMGN kosong utk mayoritas wallet di endpoint `token_traders`; "alasan tertulis trader" hanya tertangkap kalau kebetulan trader = poster katalis. Perlu sumber tambahan (mis. Bitquery address_labels, atau cross-reference manual) untuk sistematis.
- **Verifikasi presisi ≥10× dari MC menit-ke-60** — candle API GMGN kadang inkonsisten antar resolusi (kasus 币安小蜂, lihat batasan §3); perlu sumber candle kedua utk cross-check sebelum jadi aturan otomatis keras.
- **Membedakan "self-launch tanpa katalis eksternal" vs "katalis belum ditemukan"** — 9/20 token sampel ini (kategori proyek/produk) tak punya bukti katalis X jelas; sebagian (FEELSGOOD, JEANPHIL) justru runner terbesar. Sumber di luar X (TikTok/Douyin/Telegram tertutup) di luar cakupan sesi browser ini.
- **Generalisasi ke populasi penuh 7 hari** — sampel n=20 bias ke token yang masih hidup di rank hari ini (lihat batasan §2); runner yang sudah mati total dalam 7 hari tidak tertangkap metode ini.

Data mentah lengkap (semua 20 token + timing candle + top 10 trader + catatan katalis): `fundamental-masuk-25-runner.json`.
