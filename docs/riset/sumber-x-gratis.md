# Sumber X/Twitter pihak ketiga yang GRATIS (riset kelayakan, 17 Sep 2026)

Perintah user: *"coba cari 3rd party X yang free"* — supaya bot bisa memakai X sebagai sumber sinyal tanpa X API
resmi (tidak ada tier gratis lagi; baca tweet lewat API resmi ± $5 per 1.000 tweet, paket mulai $100+/bulan).

**Aturan yang dipakai saat riset:** tidak membuat akun, tidak memasukkan email/kata sandi/kunci API/OTP di mana
pun, tidak menerima ToS atas nama user. Yang **diuji nyata dengan curl** hanya endpoint **tanpa kunci**
(1–3 permintaan per sumber, jeda ≥ 2 detik, maksimum 5 permintaan per host). Sumber berbayar/berpendaftaran
hanya **dicatat** (harga & batas), tidak dicoba.

Uji dijalankan dari **dua tempat**: laptop user (Indonesia) dan server produksi 162.243.55.229 (AS) — hasilnya
berbeda jauh untuk beberapa host, jadi kolom "hidup?" menyebut keduanya.

---

## 1. Tabel kandidat (hasil uji nyata)

| # | Nama / endpoint | Kunci? | Gratis? | Hidup? (status HTTP, 17 Sep 2026) | Data yang didapat | CA / $ticker? | Latensi | Batas rate terlihat | Risiko ToS/ban | Cocok untuk bot? |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **Nitter RSS** `https://nitter.netbub.com/<handle>/rss` | tidak | ya | **200** dari laptop *dan* server, 25,6 KB | **timeline 20 pos terakhir** satu handle, lengkap pubDate + URL tweet (id snowflake) + isi HTML | ya — teks mentah, CA & $ticker apa adanya | 1,7 dtk (laptop), 0,07 dtk (server, cache CF) | tak tertulis; tanpa header limit. Kita batasi sendiri ≥ 2 dtk/permintaan | **sedang–tinggi**: X Corp kirim *cease & desist* 24 Agu 2026, repo Nitter diarsipkan 11 Sep 2026; instance bisa hilang kapan saja. Halaman status meminta "jangan dipakai scraping" → pakai sangat pelan | **YA — pilihan utama** (dengan rotasi instance + baku mati) |
| 2 | **Nitter pencarian RSS** `https://nitter.netbub.com/search/rss?f=tweets&q=<kata>` | tidak | ya | **200**, 19,8 KB (uji `$BONK`) dan 200, 22,7 KB (uji CA `DezXAZ…B263`) | **pencarian kata kunci global**, 19 pos, penulis di `<dc:creator>` | **ya** — hasil uji `$BONK` memuat CA `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` di 3 dari 4 pos teratas | 1,2 dtk | sda | sda | **ya** — jalur "cari CA/ticker" (belum dipasang; parser sudah siap) |
| 3 | Nitter `nitter.click` | tidak | ya | 200 (85 KB) **tetapi `/rss` mengembalikan HTML**, bukan RSS | hanya HTML timeline | butuh parser HTML | 0,57 dtk | — | sda | cadangan jauh (perlu parser HTML) |
| 4 | Nitter `nitter.meowing.monster` | tidak | ya | 200 tapi hanya 4,3 KB (halaman error/limit), bukan RSS | — | — | 0,3 dtk | — | sda | cadangan (masuk daftar rotasi) |
| 5 | Nitter `xcancel.com` | tidak | ya | **451** (server, "unavailable for legal reasons"), timeout dari laptop | — | — | — | — | tinggi (diblokir hukum) | cadangan rotasi saja |
| 6 | Nitter `lightbrd.com` (tujuan redirect `twiiit.com`) | tidak | ya | **403** (server), timeout (laptop) | — | — | — | — | — | tidak |
| 7 | Nitter `nitter.miningtcup.me` | tidak | ya | **401** | — | — | — | — | — | tidak |
| 8 | Nitter `shitter.thepixora.com` | tidak | ya | **502** | — | — | — | — | — | tidak |
| 9 | Nitter `nitter.jaydenha.uk` | tidak | ya | timeout (laptop) | — | — | — | — | — | tidak |
| 10 | **Sindikasi X** `https://syndication.twitter.com/srv/timeline-profile/screen-name/<handle>` | tidak | ya | **200**, 381–410 KB | HTML dengan `__NEXT_DATA__` → **100 tweet JSON penuh** (`full_text`, `created_at`, `entities`, `user`, jumlah like/RT) | ya (teks penuh) | 1,3–2,1 dtk | tidak terlihat | rendah (endpoint embed resmi X) | **cadangan saja** — isinya **cache non-kronologis**: `elonmusk` pos terbaru tertinggal **2 hari**, `bluntz_capital` tertinggal **11 bulan**, rentang 2018–2026 tercampur. Tidak bisa dipakai sinyal cepat |
| 11 | `https://cdn.syndication.twimg.com/timeline/profile?screen_name=…` | tidak | ya | **mati** (HTTP 000, timeout 21 dtk) | — | — | — | — | — | tidak |
| 12 | **oEmbed** `https://publish.twitter.com/oembed?url=…` (301 → `publish.x.com`) | tidak | ya | **200** (798 B) dengan `-L` | **satu tweet** (butuh id): teks + nama penulis dalam HTML blockquote | teks saja | 1,1 dtk | tidak terlihat | rendah (resmi) | pelengkap — verifikasi/perkaya tweet yang id-nya sudah diketahui |
| 13 | **FixTweet** `https://api.fxtwitter.com/<handle>/status/<id>` | tidak | ya | **200** (7,8 KB) | **satu tweet** JSON rapi: `text`, `author`, `likes`, `views`, `created_timestamp`, `quote` | teks penuh | 0,65 dtk | tidak terlihat | rendah–sedang (pihak ketiga, sukarela) | pelengkap — sama seperti oEmbed tapi JSON; **tidak bisa timeline** |
| 14 | RSSHub publik `https://rsshub.app/twitter/user/<handle>` | ya (instance publik butuh auth/kunci) | instance publik dibatasi | **302** ke halaman Cloudflare | — | — | 1,7 dtk | — | — | tidak (self-host butuh cookie akun X) |
| 15 | RSS-Bridge publik `https://rss-bridge.org/bridge01/?bridge=TwitterBridge…` | tidak | ya | tidak terjangkau dari laptop (HTTP 000); bridge Twitter publik umumnya sudah dimatikan | — | — | — | — | — | tidak |
| 16 | `bird.makeup` (jembatan ActivityPub) | tidak | ya | **404** untuk `/elonmusk/rss` dari server | — | — | 0,07 dtk | — | — | tidak (butuh jalur `/users/<h>/outbox`, tidak terjangkau dari laptop) |

### Sumber yang BUTUH KUNCI / PENDAFTARAN (dicatat saja, tidak dicoba)

| Nama | Harga | Batas gratis | Catatan |
|---|---|---|---|
| **twitterapi.io** | $0,15 / 1.000 tweet; $0,18 / 1.000 profil (pay-as-you-go, kredit tidak kedaluwarsa) | kredit awal gratis saat daftar, tanpa kartu | paling murah & lengkap (timeline, pencarian, follower). **Cadangan berbayar yang direkomendasikan bila Nitter mati** — ± $0,30/bulan untuk 30 handle × 20 pos × tiap 5 menit? (hitung ulang sebelum dipakai: 30 handle × 288 tick × 20 pos ≈ 173k tweet/hari ≈ $26/hari → perlu interval jauh lebih jarang atau hanya handle inti) |
| **socialdata.tools** | $0,20 / 1.000 tweet | kredit percobaan | setara twitterapi.io, sedikit lebih mahal |
| **LunarCrush API** | tier gratis "Hobby" ada | **hanya endpoint data pasar**; social/creator/AI (sebutan X) hanya di paket berbayar | tidak berguna untuk sinyal sosial di tier gratis |
| **Apify twitter-scraper / RapidAPI (twitter241, twitter-api45) / ScrapingDog / Tweetbinder** | mulai $0,20–$0,40 / 1.000 hasil, langganan bulanan | kredit percobaan kecil | butuh akun + kartu; tidak dicoba |
| **X API resmi** | ± $5 / 1.000 tweet baca; paket $100+/bulan | **tidak ada tier gratis baca** di 2026 | patokan harga yang ingin dihindari user |

### Perpustakaan open-source (tidak dipakai — butuh akun X sungguhan)

| Nama | Butuh akun/cookie X? | Risiko | Kesimpulan |
|---|---|---|---|
| `twscrape`, `twikit`, `agent-twitter-client` | **ya** — login/cookie akun sungguhan | akun bisa dikunci/diblokir permanen | **jangan** — user melarang pemakaian akun; tidak ada akun X bot |
| `snscrape` | tidak | sudah rusak sejak X mematikan guest token | mati |
| `the-convocation/twitter-scraper` | ya (guest token sering ditolak) | sda | tidak |
| **self-host Nitter** | **ya** — butuh session token akun X sungguhan sejak 2024 | akun terbakar + C&D dari X Corp | tidak, kecuali user menyediakan akun sekali pakai |

### Jalur tak langsung yang sudah ada di ekosistem (tanpa X sama sekali)

* **Telegram repost tweet** — sudah dipakai bot: `tweet_pemicu` (varian T, migrasi 022) membaca channel repost
  tweet lewat sesi Telegram user. Latensinya sudah tercatat di kolom `latensi_ms`.
* **leak.me** (`leakme_sinyal`, migrasi 050) — memantau *follow* KOL di X lewat channel Telegram; lapisan atensi.
* **DexScreener / GMGN / GeckoTerminal** — field sosial (`twitter` handle, `websites`, `socials`) sudah ikut
  terambil di `collectors/dexscreener.ts`; berguna untuk *memverifikasi* akun X token, bukan untuk membaca pos.
* `fomoscope`/`fomoapi` — **404** (catatan memori sebelumnya, tidak diuji ulang).
* `rhtrenches.com` & `whobought.xyz` — tape transaksi wallet, **tidak punya feed X**.

---

## 2. Rekomendasi

1. **Pilihan utama — RSS Nitter (tanpa kunci, gratis).** `nitter.netbub.com` terbukti melayani RSS timeline
   **dan** RSS pencarian, segar (pos terbaru berumur 42 menit saat diuji; pencarian 16 menit), dari laptop maupun
   server. Wajib: rotasi instance, jeda ≥ 2 detik, instance gagal 3× diistirahatkan 30 menit, dan modul harus
   tahan ketika **semua** instance mati (karena C&D X Corp, itu skenario yang realistis).
2. **Cadangan — sindikasi X (`syndication.twitter.com`, tanpa kunci)** untuk mengisi riwayat/profil, *bukan*
   sinyal: datanya cache dan bisa tertinggal berhari-hari sampai berbulan-bulan. Ditambah **fxtwitter/oEmbed**
   untuk memperkaya tweet yang id-nya sudah diketahui (mis. dari channel repost Telegram).
3. **Bila Nitter benar-benar mati** dan direktur tetap mau X: **twitterapi.io** ($0,15/1.000 tweet, kredit awal
   gratis) — tetapi pendaftaran & kunci API **harus dilakukan user sendiri**; saya tidak boleh mendaftar.

---

## 3. Yang sudah dibangun (17 Sep 2026)

| Berkas | Isi |
|---|---|
| `src2/db/migrations/061_x_sebut.sql` | tabel `x_sebut` (handle, tweet_id, waktu, teks ≤ 280, ticker_json, ca_json, chain, sumber, url) + `UNIQUE(handle, tweet_id)` |
| `src2/belajar/xSebut.ts` | pengumpul: `ekstrakSebut` (Solana base58 32–44 dengan syarat campuran angka+besar+kecil, EVM `0x`+40 hex, `$TICKER` dengan daftar bukan-simbol), `uraiRssNitter`, `uraiSindikasi`, `simpanSebut`, `daftarHandle`, `xSebutTick` |
| `src2/config.ts` → `xSebut` | `{ aktif: false, intervalMenit: 5, handle: [], instance: [netbub, meowing.monster, xcancel], maksHandle: 30, jedaDetik: 2, timeoutDetik: 12, umurMaksJam: 24, simpanHari: 60 }` |
| `src2/index.ts` | job `x-sebut` tiap `intervalMenit`, gerbang `getConfig().xSebut.aktif` |
| `src2/alat/uji-x-sebut.ts` | 30 uji parser sintetis, **tanpa jaringan & tanpa DB** (`npx tsx src2/alat/uji-x-sebut.ts`) |

**BAKU MATI.** `xSebut.aktif = false` di repo dan di server. Direktur yang menyalakan setelah melihat hasil uji
ini. Modul ini **pengumpul murni**: tidak membuka posisi, tidak mengirim kartu, tidak menyentuh live — sejalan
dengan catatan "jangan tambah aturan/saringan baru dulu".

Daftar handle diambil berurutan: `config.xSebut.handle` → `kv trader_inti` → `lolos` dari `kv edge_trader_*`
(lihat `src2/belajar/edgeTrader.ts`), dipotong di `maksHandle` (baku 30) → ± 30 permintaan per 5 menit.

### Cara `semesta30` nanti membaca `x_sebut` (belum disambung — berkas itu milik agen lain)

```sql
-- sebutan X 6 jam terakhir yang membawa CA, dengan jumlah handle berbeda yang menyebutnya
SELECT j.value AS ca, x.chain, COUNT(DISTINCT x.handle) AS n_handle, MIN(x.waktu) AS pertama
FROM x_sebut x, json_each(x.ca_json) j
WHERE x.waktu > :sejak
GROUP BY j.value, x.chain
ORDER BY n_handle DESC, pertama ASC;
```

* Untuk sebutan **tanpa CA** (hanya `$TICKER`), pakai `json_each(x.ticker_json)` lalu petakan simbol → token
  dengan `petakanSimbol()` di `src2/belajar/leakMe.ts` (DB dulu, baru DexScreener) — jangan buat parser baru.
* `x_sebut.waktu` adalah waktu tweet, `pada` waktu bot menuliskannya → `pada - waktu` = latensi pengumpul,
  cukup untuk membuktikan apakah sebutan X mendahului `kol_alert.pada` sebelum aturan apa pun ditambahkan.

---

## 4. Sumber (URL yang dibaca/diuji)

Diuji dengan curl:

- `https://syndication.twitter.com/srv/timeline-profile/screen-name/elonmusk` dan `.../bluntz_capital`
- `https://cdn.syndication.twimg.com/timeline/profile?screen_name=elonmusk`
- `https://publish.twitter.com/oembed?url=…` → `https://publish.x.com/oembed?url=…`
- `https://api.fxtwitter.com/elonmusk/status/2100447103927353423`
- `https://nitter.netbub.com/elonmusk/rss`, `https://nitter.netbub.com/search/rss?f=tweets&q=%24BONK`,
  `https://nitter.netbub.com/search/rss?f=tweets&q=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`
- `https://nitter.click/elonmusk/rss`, `https://nitter.meowing.monster/elonmusk/rss`,
  `https://nitter.miningtcup.me/elonmusk/rss`, `https://shitter.thepixora.com/elonmusk/rss`,
  `https://nitter.jaydenha.uk/bluntz_capital/rss`, `https://xcancel.com/elonmusk/rss`,
  `https://lightbrd.com/elonmusk/rss`, `https://twiiit.com/elonmusk/rss`
- `https://bird.makeup/users/elonmusk/outbox?page=true`, `https://rsshub.app/twitter/user/elonmusk`,
  `https://rss-bridge.org/bridge01/?action=display&bridge=TwitterBridge&context=By+username&u=elonmusk`

Dibaca (dokumentasi/daftar):

- https://status.d420.de/ — Nitter Instance Health (daftar instance + kolom RSS)
- https://github.com/zedeus/nitter/wiki/Instances
- https://www.privacyguides.org/news/2026/09/07/alternate-x-com-frontend-nitter-announces-it-will-be-continue-despite-the-cease-and-desist/
- https://en.wikipedia.org/wiki/Nitter
- https://twitterapi.io/ dan https://twitterapi.io/blog/twitterapi-vs-socialdata-tools
- https://www.socialcrawl.dev/blog/best-twitter-x-data-apis-2026
- https://lunarcrush.com/en/developers dan https://lunarcrush.com/pricing/
- https://dev.to/altimis/how-to-scrape-twitterx-without-an-api-key-in-python-2026-guide-dji
- https://api.sorsa.io/blog/is-twitter-api-free
