# Meme Coin Hunter v2 — Arsitektur

Penulisan ulang penuh (keputusan user, 2 Sep 2026). Yang **dipertahankan** hanya
**database** (22.000 token, snapshot, guru, rekam jejak wallet) dan **pengetahuan
yang sudah terbukti** di modul daun: nama field GMGN yang benar, batas rate per
host, model biaya hasil riset. Sisanya dibangun ulang di `src2/`.

## Kenapa ditulis ulang

Sistem lama memutuskan "ambil / tidak" di **28 titik di 3 file**, ditambah gerbang
biaya, sizing, dan Dewan AI di file lain. Tidak ada satu tempat yang bisa menjawab
"kenapa token ini tidak diambil?". Akibatnya:

- Sinyal mati 1,5 hari tanpa ketahuan — tidak ada ukuran kesehatan.
- Empat bug berjenis sama dalam satu hari: data KOL kosong → dianggap 0; fee pool
  kosong → ditahan; launchpad tak diketahui → LP dianggap bahaya; candle gagal →
  ambang naik. Semuanya **"tidak tahu" diperlakukan sebagai "buruk"**.
- Pengambil kandidat menilai 5 dari 1.153 token yang layak.

## Prinsip

1. **Satu pipa keputusan.** Semua gerbang di `keputusan/gerbang/`, dijalankan
   berurutan oleh `keputusan/pipa.ts`. Tidak ada `setTokenStatus("REJECTED")`
   di tempat lain.
2. **Tidak tahu ≠ buruk.** Tiap fakta membawa asal & waktu; yang tidak tersedia
   bernilai `TIDAK_TAHU` dan gerbang harus menyatakan secara eksplisit apakah
   ia *butuh* fakta itu. Kalau butuh dan tidak ada → hasil `TIDAK_TAHU`, dijadwalkan
   ulang — bukan TOLAK.
3. **Jejak disimpan.** Tiap penilaian menulis baris `keputusan` lengkap. Dashboard
   dan Telegram hanya *menampilkan* jejak itu, tidak menghitung ulang.
4. **Kesehatan terukur.** Tiap siklus menulis corong ke `kesehatan`.
5. **Skor hanya untuk yang diketahui.** Komponen skor tanpa data dikeluarkan dari
   penyebut, bukan dinilai nol.
6. **Bayangan dulu.** v2 menilai token yang sama dengan sistem lama, mencatat
   keputusannya sendiri, tidak mengubah status/posisi. Ditukar setelah dibandingkan.

## Urutan gerbang (nalar user)

```
kandidat (SQL) → fakta (rakit dari semua sumber, dengan asal & waktu)
  1. eksekusi     biaya pulang-pergi wajar? bisa keluar?           (biaya)
  2. keamanan     honeypot, mint/freeze, LP (launchpad dari source/alamat)
  3. distribusi   holder debu, semua-nyangkut, top-10, bundle/rat/sniper
  4. aliran       volume nyata (sisir?), holder baru vs volume, beku+volume,
                  konvergensi smart wallet, turnover
  5. struktur     support, tangga, anti-kejar, arah
  6. perhatian    narasi — HANYA konfirmasi, tidak bisa meloloskan
  7. risikoImbalan skor ≥ ambang persona, rencana entry & sizing layak
  → Dewan AI (opsional) → proposal
```

## Pohon `src2/`

```
index.ts            bootstrap, jadwal, mode BAYANGAN/AKTIF
config.ts           skema zod (sama dengan lama; config.json dipakai bersama)
db/                 database.ts (runner migrasi), migrations/ (001–007), repos/
util/               http (limiter per host), logger, time            ← dipindah utuh
collectors/         dexscreener, geckoterminal, gmgnOpen, gmgnRank,   ← dipindah utuh
                    gmgn, goplus, birdeye, rpcScanner, news, types
fakta/              rakit TokenFakta dari kolektor, dengan provenance
keputusan/          jenis, gerbang/*, skor, persona, pipa, kandidat
mesin/              penemuan, penilaian (antrean + anggaran host), pengamatan,
                    sapuanRug, kesehatan
dagang/             biaya, strategi (ladder), sizing, eksekutorPaper, portofolio,
                    posisi (SL/TP/trailing/thesis stop)
belajar/            guru, walletrep, walletScout, narasi, dewanAi
telegram/           bot, pesan
dashboard/          server + public/index.html (FE baru: jejak keputusan)
```

## Status (3 Sep 2026, 04:04 WIB) — BOT BERJALAN DI SERVER

- **Produksi = server 162.243.55.229** (DigitalOcean NY, Ubuntu 24.04, 2 GB), layanan
  systemd `memecoinhunter`, kode di `/opt/memehunter`, log `data/logs/service.log`.
  DB dipindah utuh (108 MB, cadangan konsisten via backup API). Telegram long-polling
  dari server. **Bot laptop DIMATIKAN** — jangan jalankan `npm start` / `start.bat` di
  laptop selama server hidup (satu token Telegram, satu kunci GMGN).
- Dashboard: http://162.243.55.229:8787 dengan login HTTP Basic (pengguna `sandy`,
  password di `config.json` server). Cadangan: `scripts/buka-dashboard-server.bat`
  (terowongan SSH → http://127.0.0.1:8790).
- Perawatan: `systemctl status|restart memecoinhunter`, `tail -f
  /opt/memehunter/data/logs/service.log`. Kirim kode baru: tar tanpa node_modules/data/
  config → scp → `tar -xzf` di `/opt/memehunter` → `systemctl restart memecoinhunter`.
- Kembali ke laptop bila perlu: `systemctl disable --now memecoinhunter` di server,
  salin `data/hunter.db` balik, lalu `npm start` di laptop.
- **Job beku & event loop (18 Sep 2026).** Server 1 core + better-sqlite3 yang SINKRON = satu kueri
  berat menghentikan SELURUH bot (timer, timeout kolektor, semuanya). Tiga alat untuk melihatnya:
  `/jobs` di Telegram (umur tick, p50/p95, `hang`, gagal beruntun, lag event loop, 5 SQL terlambat),
  kv `job_stat_<nama>` & `job_stat_loop`, dan baris log `SQL LAMBAT <ms> ms` (ambang
  `HUNTER_SQL_LAMBAT_MS`, baku 400). Watchdog scheduler melepas tick yang melewati batasnya
  (rh-swap 20 dtk, arc-swap 75 dtk, job cepat 10× interval, analitik 15 mnt) dan meng-abort-nya,
  jadi satu tick menggantung tidak bisa lagi membekukan job selamanya.
- Arahan user 3 Sep 04:10: **semua di server, laptop tidak dipakai lagi.** `scripts/start.bat`
  di laptop kini meminta konfirmasi "YA" sebelum menjalankan bot. Di server: logrotate
  harian (7 hari, `/etc/logrotate.d/memecoinhunter`), cadangan DB konsisten harian 03:15
  WIB ke `/root/backup/hunter-YYYYMMDD.db` (simpan 7 hari, `/root/backup/cadangkan.sh`).

## Status (2 Sep 2026)

- **v2 AKTIF sejak 2 Sep 2026 ~04:28 UTC.** `npm start` = v2 (`src2/index.ts`), mode
  bawaan AKTIF, port 8787. Sistem lama tetap ada sebagai `npm run start:lama`
  (jangan dijalankan bersamaan: keduanya long-polling satu bot Telegram).
- Bayangan dilakukan ~1 jam (4 siklus, 3 restart perbaikan): tidak ada token dinilai
  ulang sebelum jatuh tempo, nol penolakan LP pada launchpad, distribusi hanya
  menolak yang terbukti. Perbandingan penuh terhambat kuota API yang dibagi dua.
- Penghalang terakhir saat ini: **candle GeckoTerminal** (429). Token skor 82–90
  ($GS, $911) lolos semua gerbang lain dan tertahan hanya oleh chart. Limiter
  diturunkan (Gecko 0,25/s, GMGN OpenAPI 0,35/s, paralel 3).
- Pilihan yang masih di tangan user: aturan Robinhood "wajib lolos audit kontrak"
  hanya bisa dipenuhi lewat GMGN (GoPlus tidak mendukung chain ini).
- **Bug terbesar yang ditemukan saat penukaran ada di lapisan HTTP, bukan gerbang:**
  ban GMGN (`RATE_LIMIT_BANNED`, jendela 25–30 dtk) dilempar ke dalam loop
  percobaan-ulang, jadi tiap percobaan menabrak ban dan memperpanjangnya — ban
  bergulir tanpa akhir, `token_info` null untuk semua token, kredit rug 0/8.
  Perbaikan di `util/http.ts` (v2 dan lama): ban = berhenti total tanpa coba
  ulang, cek ban di tiap percobaan setelah antre bucket. Hasil: 1 ban / 2,5 menit,
  kelengkapan token_info 0% → 43%, kredit rug 4/8.
- Lanjutannya: token ditunda (bukan dinilai buta) selama jendela ban GMGN; jadwal
  coba-lagi dibatasi 10 menit (3→6→10); penemuan Gecko ditipiskan (2 chain/siklus,
  trending tiap siklus ke-3) agar jatah tersisa untuk candle.

## Dari rumus RH-FOMO user (2 Sep 2026, sore)

| Rumus user | Implementasi v2 |
|---|---|
| bobot 25/20/15/15/10/10/5 | persona `RH_FOMO` (`keputusan/persona.ts`), diverifikasi persis |
| `score >= 0.75` | `ambangSkor: 75` khusus persona RH-FOMO (Seimbang tetap 65); skala skor **0–100** |
| penalti bundle/deployer/insider/LP/wash/sniper/clustering | bendera di gerbang keamanan/distribusi/aliran (lihat `jenis.ts`) |
| extreme price/volume divergence | `DIVERGENSI_HARGA_VOLUME` (aliran): volume 1/3 candle terakhir ≥3× tapi harga <5% |
| trigger, bukan polling | `keputusan/kandidat.ts` — pemicu: volume +25/60%, likuiditas +15%, holder +10%, smart money bertambah; yang bergerak dinilai lebih dulu |
| "menyerupai fase awal runner X" | `belajar/guru.ts::kemiripanGuru` → bendera `MIRIP_GURU` (≥70%), +5 skor |
| "kalau tidak ada volume, kabur" | thesis stop #4 di `dagang/posisi.ts`: vol 1 jam <20% dari saat masuk setelah ≥30 menit |
| call smart money dari Fomo | **teruskan alert copyfomo/Cielo ke @cuanlpbot** → `belajar/callSmartMoney.ts`: CA masuk antrean penuh prioritas tertinggi, bendera `CALL_SMART_MONEY`, +8 konvergensi. Bot tidak bisa membaca pesan bot lain; MTProto (api_id/hash) belum dipakai. |

## Lajur EARLY CALL & sumber call (2 Sep 2026, malam)

- **Timeframe adaptif** (`fakta/fakta.ts::pilihTimeframe`): umur <2 jam → candle 1m,
  <8 jam → 5m, selebihnya 15m. Token 30 menit kini punya 30 candle, bukan 2.
- **Lajur EARLY** (`jenis.ts::Lajur`, `config.earlyCall`): token ≤60 menit dengan bukti
  wallet pintar (smart money ≥5, KOL ≥2, atau call). Gerbang sama, aturan beda:
  syarat pasar longgar & umur minimum dilepas; struktur boleh buta tanpa TIDAK_TAHU;
  distribusi lebih ketat (bundle ≤30% — dari data: token muda ber-wallet-pintar median
  4%, p75 27%, HeeHaw 27%; 20% menolak $GS skor 72 dgn 18 smart money; top-10 ≤30%);
  persona diganti syarat "wallet
  pintar masuk"; ambang skor 70 tanpa penalti candle; posisi 50%, TP +30% jual semua,
  time stop 90 menit bila belum +10% (`dagang/posisi.ts` aturan #5). Proposalnya
  diawali "⚡ EARLY CALL (risiko tinggi)". Tab dashboard: **⚡ Early Call**.
  Batas biaya pulang-pergi early 12% (`earlyCall.batasBiayaPct`): posisi setengah
  di pool muda membuat biaya tetap jadi porsi besar — $CAT9 skor 80 tertahan di
  10,0% vs batas normal 10%; dengan TP +30%, BEP ~13% masih ekspektasi positif.
  Lajur early dijalankan **di awal siklus** (sebelum lajur normal): dijalankan di
  akhir, ia selalu menabrak jendela ban GMGN yang dipicu lajur normal (8 evaluasi →
  7 ditunda). Empat kandidat/siklus, yang paling banyak wallet pintarnya dulu; call
  = prioritas mutlak. Filter lajur di API dilakukan di SQL (`daftarKeputusanLajur`).
- **Sumber call otomatis** (bot tidak bisa membaca DM bot lain):
  - grup: undang @cuanlpbot, matikan privacy mode (BotFather /setprivacy → Disable),
    pemilik ketik `/izinkan` di grup (`/cabut` untuk berhenti) — semua CA di grup
    jadi call smart money (`telegram/bot.ts`).
  - channel yang bot-nya dijadikan admin: post channel dibaca otomatis.
  - channel publik tanpa akses: `config.telegram.channelPublik: ["nama"]` → dipantau
    lewat t.me/s/ tiap 2 menit (`belajar/pantauChannel.ts`), tanpa login.
  - DM bot copyfomo/Cielo: teruskan (forward) pesannya ke @cuanlpbot.
  - Belum dibangun: MTProto (api_id/hash) untuk membaca DM/grup privat sebagai akun user.

## Dewan AI sebagai penghalang terakhir (2 Sep 2026, malam)

Begitu biaya early dilonggarkan, dua token early ($MICROWAVE skor 80 — 45 smart
money, 12 KOL; $BUCKAZOIDS skor 75) **lolos semua 9 gerbang** lalu diveto Dewan AI
0/3 dan 0/4. Alasan model: "token baru tanpa chart/support", "MCAP di atas band
favorit", "banyak flag risiko" (benderanya ADA_KOL / TRADER_CONVICTION — positif).
HeeHaw (call user, 198 smart money) diveto 0/4 karena label skor lama "301% dari
MCAP (indikasi wash trading)" — padahal 51.358 beli / 367 jual dan gerbang aliran
tidak mendeteksi sisir. Dewan mengulang aturan yang sengaja dilonggarkan, bukan
mencari bukti scam. Perbaikan di `belajar/dewanAi.ts`:

- Dossier baru: konteks strategi & lajur (early = ikut smart money, chart tipis
  diterima), **hasil gerbang** ditampilkan (sebelumnya model tidak pernah melihat
  nalar sistem), bendera dipisah POSITIF / RISIKO / INFORMASI, komponen skor
  disebut informasi, dan instruksi "TOLAK hanya dengan menunjuk fakta konkret".
- Label skor "indikasi wash trading" dihapus; `BUTA_TEKNIKAL` dan `ADA_*`
  positif tidak lagi kena penalti lunak −4 (`ADA_WALLET_SERING_RUG` kini kena).
- Pembaca jawaban tahan banting: JSON berkurung seimbang, `reasoning_content`,
  JSON rusak (model menyalin `"SETUJU" atau "TOLAK"` dari contoh), kata kunci di
  ujung; `max_tokens` 4096. Minimal **dua model menjawab** — satu suara SETUJU
  sendirian → TIDAK_TAHU dan dicoba lagi, bukan lolos.
- Uji A/B pada keputusan tersimpan: $MICROWAVE 0/3 → 1/3 (dua model menolak
  karena "1 wallet sering rug" — fakta konkret, ini memang tugas dewan),
  $BUCKAZOIDS 0/4 → 2/2 SETUJU, HeeHaw 0/4 → 1/2 (penolak mengutip label wash
  lama). Dashboard kini menampilkan suara & alasan tiap model di gerbang Dewan AI.

## Lajur early terlambat: batas MCAP (2 Sep 2026, malam)

Setelah Dewan diperbaiki, pertanyaannya berbalik: apakah token yang diveto itu memang
layak? Diukur dari 16 keputusan lajur early malam ini (semua hasil), harga sesudahnya:

| MCAP saat keputusan | Contoh | Sesudahnya |
|---|---|---|
| ≥ $150k | $MICROWAVE 195k, $ROBINCOIN 196k, $pippo 218k, 绊倒体 189k | **−43%, −72%, −71%, −50%** dalam 7–30 menit |
| $50–150k | $pippo 87k, $JERK 45k | −57%, −24% |
| < $50k | $MEMORYMAN 12k, $$1 34k, $Astracat 28k, $MEME 14k | **+107%, +16%**, −55%, −56% |

Skor tinggi (80–84) justru menandai puncak: komponen holder (20/20) dan konvergensi
(20/20) mengukur "seberapa besar sudah", bukan "seberapa awal". $IOO lolos syarat early
pada umur 12 menit dengan **$790k MCAP** dan 1.155 holder — itu bukan early, itu
exit liquidity. Prinsip user: "analisa pada saat marketcap masih kecil".

Perbaikan: `earlyCall.mcapMaksUsd` (bawaan **$100k**) — disaring gratis di
`kandidat.ts::kandidatEarly` (tanpa jatah GMGN) dan ditahan di gerbang syarat pasar
dengan alasan "sudah lari, bukan early lagi". Sampel kecil (16), tapi searah dengan
riset di rencana (60% token jatuh < 0,2× dalam 20 menit pasca-migrasi). Kalibrasi ulang
setelah data lajur early cukup: yang dicari adalah token < $100k yang wallet pintarnya
*masih* masuk, bukan yang sudah penuh.

Dewan AI juga mendapat: model yang gagal dibaca 3× berturut diistirahatkan dan diganti
cadangan (nemotron-3.5-lightning mengulang dossier sampai kehabisan token), pesan
sistem "jawab hanya JSON", dan fallback kata kunci hanya menerima pernyataan
"keputusan: TOLAK/SETUJU" (kata yang muncul dalam penalaran pernah salah dibaca).

## Lima proposal pertama v2 (2 Sep 2026, 19:43–20:04) — dan apa yang diajarkannya

Semua lajur early, semua SEMI_AUTO dan kedaluwarsa tanpa jawaban user. Harga ~1 jam
kemudian (TP early +30% jual semua, SL −35%, time stop 90 menit):

| # | Token | Skor | Dewan | MCAP | Umur | Sesudahnya | Nasib posisi paper |
|---|---|---|---|---|---|---|---|
| 30 | $ROBINCOIN | 82 | 2/2 | $57k | 31 m | −7% | time stop, rugi kecil |
| 31 | $GPRO | 75 | 3/3 | $24k | **6 m** | **−83%** | SL |
| 32 | $JERK | 88 | 2/2 | $34k | 54 m | **+32%** | TP kena |
| 33 | $ATOMS | 87 | 2/2 | $62k | 33 m | −22% | time stop |
| 34 | $SKINNYCOIN | 79 | 3/3 | $28k | **8 m** | **−77%** | SL |

Satu menang, empat kalah — bersih kira-kira −$10 pada posisi $10,72. Dua pelajaran:

1. **Umur < 15 menit = jendela sniper/rug.** Dari 8 token early yang dinilai < 15
   menit malam ini, 7 turun 50–83% ($GPRO, $SKINNYCOIN, $pippo, 绊倒体, $IOO,
   $ROBINCOIN awal). Riset: 85% sniper keluar < 5 menit, rug median ~14 menit.
   → `earlyCall.umurMinMenit` bawaan **15** (saring gratis di kandidat + gerbang).
2. **Dewan AI tidak prediktif pada sampel ini.** 11 sidang: 5 diloloskan → 1
   pemenang; 6 diveto → 3 pemenang ($Guy +46%, $KITSU +55%, **$WOJAK +268%**), 1
   veto benar ($IOO −51%), 2 datar. Alasan veto yang "konkret" (☠️ 1 wallet sering
   rug, 🚩 banyak pemegang tidak pernah membeli) justru ada pada pemenang, dan token
   yang 3/3 SETUJU tanpa bendera ($GPRO, $SKINNYCOIN) mati. Model terbesar
   (nemotron-3-ultra) timeout 9 dari 11 sidang. Perubahan teknis: tanpa coba-ulang
   saat timeout (sidang maks 75 dtk), model 404 masuk daftar istirahat dan tidak
   dihidupkan lagi oleh verifikasi ulang. **Keputusan kebijakan (Dewan tetap memveto
   lajur early, atau hanya memberi catatan?) ada di tangan user** — sampel 11 masih
   kecil, tapi arahnya jelas: Dewan menolak pemenang lebih sering daripada menolak
   pecundang.

Catatan lain: siklus #5 tercatat 49 menit karena **PC tidur 39 menit** (20:04 → 20:44,
"Terdeteksi jeda 2358 dtk — jadwal di-resync") — bot tidak bisa menilai saat laptop
suspend. `fetchOhlcv` untuk Robinhood memanggil `networks/undefined` (404, 22×) — kini
dijaga; Robinhood memang tanpa candle GeckoTerminal.

## Jalur harga 27 token early (2 Sep 2026, 19:00–22:00) — keadaan jujur lajur early

Diukur dari `token_snapshots` sesudah keputusan early pertama tiap token (218 snapshot):

- **15 dari 27 menyentuh −35% (SL) dalam 90 menit.** Termasuk 犇 yang turun −37%
  lalu naik +435%: pada token seumur ini, −35% masih di dalam derau.
- **8 dari 27 mencapai +30%**; 6 di antaranya lanjut ke ≥ +60% ($WOJAK +391%, 犇
  +435%, $JERK +287%, $KITSU +155%, $pippo +92%, 农米良品 +84%). TP early "+30% jual
  semua" memotong pemenang tepat saat mereka mulai lari — tapi simulasi trailing
  stop belum bisa dipercaya dengan 2–26 snapshot per token.
- Perkiraan kasar EV per trade dengan aturan sekarang: 0,3 × 30% − 0,55 × 35% − 8%
  biaya ≈ **−18%**. Bahkan dengan pemenang dibiarkan lari, 55% kena SL tetap membuat
  lajur ini negatif. Masalah intinya **waktu masuk**: lajur early masuk saat terdeteksi
  (puncak lokal), tanpa menunggu koreksi seperti lajur normal.
- Dewan AI, 12 sidang early: yang diveto memuat 4 pemenang besar; yang diloloskan 3
  pemenang dari 11. Bukan penyaring — dan menambah 75 dtk per token.

Proposal #36 $ASMR disetujui user 21:37 (20 menit setelah proposal, harga sudah −7%),
posisi paper #12 dibuka $10,72, SL kena 21:52: **−$3,80**. Rantai proposal → Telegram
→ Setuju → beli → SL bekerja utuh.

Pilihan yang belum diputuskan (butuh user): (a) Dewan AI hanya catatan di lajur early;
(b) TP early +30% jual 50% + sisanya trailing, agar pemenang 2–4× membayar
kekalahan kecil (prinsip dokumen strategi user); (c) lajur early menunggu koreksi
pertama (entry di pullback, bukan saat terdeteksi) — ini yang menyerang akar masalah.
Perbaikan kecil yang sudah masuk: tombol Telegram dijawab dulu sebelum diproses
(sebelumnya "query is too old" walau posisi terbuka).

## Thesis stop salah ukur (3 Sep 2026, dini hari)

Dua posisi yang user setujui lewat Telegram ditutup bot 22–40 detik setelah dibuka:
$PLATY (23:20, −$0,79) dan $BEAVER (01:56, −$1,72), alasan "Likuiditas turun 55% dari
puncak". Puncak yang dipakai `getMaxSnapshotLiquidity` adalah puncak **sepanjang hidup
token** — spike $31k jam 23:03, padahal saat masuk likuiditasnya $14k dan gerbang sudah
menilai kondisi itu. Perbaikan di `dagang/posisi.ts`: puncak = maks(likuiditas saat
masuk [kv `liq_masuk_<pos>`], puncak snapshot **sejak `opened_at`**). Ambang thesis stop
turnover disamakan dengan gerbang aliran (40×, dulu 25× — posisi bisa dibuka lalu
langsung ditutup). $TGIO (posisi #14) kena TP +30% dalam 4 menit: +$3,24.

## Pindah ke server: temuan uji dari 162.243.55.229 (3 Sep 2026)

Server DigitalOcean New York, Ubuntu 24.04, 1 vCPU / 2 GB. Dari IP server:
GeckoTerminal, DexScreener, NVIDIA NIM, Telegram, dan **RPC Robinhood** (US IP) semua
bisa; **`gmgn.ai` web = 403 Cloudflare** (blokir IP datacenter). Feed web itu
(`gmgnRank.ts`, `rank/<chain>/swaps/1h?orderby=open_timestamp`) adalah sumber **29 dari
30 proposal v2** dan 239 dari 244 kandidat early; token Robinhood (launchpad pons_v2,
longxyz, o1_rwa — bonding curve, tak terlihat scanner PoolCreated V2/V3) hampir hanya
datang dari sana. Pindah tanpa pengganti = lajur early buta.

Pengganti: OpenAPI resmi (`openapi.gmgn.ai`, X-APIKEY, jalan dari server) punya
`GET /v1/market/rank?chain=&interval=&order_by=creation_timestamp&direction=desc`
(daftar order_by sah dari pesan 400: default, swaps, marketcap, liquidity, volume,
holder_count, smart_degen_count, renowned_count, price, change1m/5m/1h,
creation_timestamp) — setara feed web — dan `POST /v1/market/token_signal`
(body `{chain, groups:[{signal_type:[12=smart degen buy, 13=platform call]}]}`) =
feed "smart money masuk" yang selama ini diminta user. Sumber: repo GMGNAI/gmgn-skills
(`src/client/OpenApiClient.ts`). Catatan limit: paket gratis mudah kena
`RATE_LIMIT_BANNED` per IP dan per akun — hanya SATU instance boleh memakai kunci.

## Sisa dump bukan early: $BEAVER #57 (3 Sep 2026)

User menunjukkan chart $BEAVER (0x6e40…1e18): MCAP $288k pada 01:45 → $87k pada 01:51
(−70% dalam 6 menit). Proposal #57 dibuat 01:54 **sesudah** dump, lolos syarat early
karena hanya umur (51 mnt) & MCAP ($87k ≤ $100k) yang dilihat — token Robinhood tanpa
chart, bot buta soal "sudah jatuh dari puncak". Diukur pada 31 proposal v2:

| MCAP saat proposal vs puncak sebelumnya | n | median hasil | naik > 0 |
|---|---|---|---|
| < 50% (sisa dump: $BEAVER 30%, $ROBINCOIN 33%, $GPRO 30%, $PLATY 22%) | 9 | **−57%** | 2 |
| ≥ 50% | 22 | −37% | 5 (semua pemenang besar: $SEND +362%, $JERK +183%) |

Perbaikan: `earlyCall.minRasioDariPuncak` (bawaan 0,5). Puncak dari feed resmi
(`history_highest_market_cap`, disimpan ke `gmgn_json.historyHighestMcap`), cadangan
puncak snapshot sendiri (`getMaxSnapshotMcap`, mcap < 1e9 untuk membuang data rusak
seperti $CATGIRL 395 M). Disaring gratis di kandidat, ditahan di gerbang syarat pasar
dengan bukti `puncakMcapUsd` & `rasioDariPuncak`. Thesis stop yang menutup posisi
#15 dalam 40 detik memang salah alat (mengukur puncak sebelum entry); perlindungan
dari kasus ini dipindah ke tempat yang benar: jangan diproposal.

## Feed pair terbaru pindah ke OpenAPI resmi (3 Sep 2026)

`gmgnRank.ts::fetchGmgnNewPairs` kini memakai `GET /v1/market/rank?chain=&interval=1h
&order_by=creation_timestamp&direction=desc&limit=30` (X-APIKEY, limiter host
openapi.gmgn.ai) dengan pemetaan yang sama; feed web gmgn.ai jadi cadangan bila kunci
tidak ada / OpenAPI gagal. Diuji: 30 pair per chain (robinhood, solana) lengkap
smart/KOL/bundler/rug/launchpad. Umur token launchpad yang belum lulus kurva diambil
dari `creation_timestamp`. Ini yang membuat bot bisa berjalan di server datacenter.

Server 162.243.55.229 (DigitalOcean NY, 2 GB): Node 22.23, kode di `/opt/memehunter`,
`npm install` + typecheck bersih, `config/config.json` (600), unit systemd
`memecoinhunter` dibuat **tanpa diaktifkan** — satu instance saja yang boleh memakai
token Telegram & kunci GMGN. Pindah = matikan bot laptop → salin `data/hunter.db`
terakhir → `systemctl enable --now memecoinhunter`.

## Candle Robinhood dari GMGN kline (3 Sep 2026)

Pertanyaan user: "kenapa early call kebanyakan tidak bisa baca candle, kan ada candle
menitan?" Jawab: candle dibaca dari GeckoTerminal, yang tidak mengenal Robinhood Chain
(peta chain: solana/bsc/base saja) — hampir semua kandidat early adalah Robinhood, jadi
otomatis `BUTA_TEKNIKAL`. OpenAPI resmi GMGN punya `GET /v1/market/token_kline`
(chain, address = alamat TOKEN bukan pool, resolution 30s/1m/5m/15m/1h/4h/1d, `from`/`to`
**milidetik** — dalam detik hasilnya kosong; respons `data.list[{time(ms), open, high,
low, close, volume, amount}]`). Diuji: 18 candle 1m untuk token Robinhood aktif.
Implementasi: `gmgnOpen.ts::fetchKlineOpen`; `fakta.ts::candleDenganUlang` → Gecko bila
chain didukung (`geckoMendukung`), lalu GMGN kline; `asalCandle.sumber` mencatat
`gmgn:kline:1m`; pemantauan posisi (`posisi.ts`, candle 1m untuk sentuhan SL/TP) memakai
cadangan yang sama. Biaya: bobot 2 per panggilan pada kuota OpenAPI, cache 45 dtk (1m) /
5 mnt (5m/15m). Verifikasi lewat `/api/v2/periksa/:id` pada token Robinhood umur 25 menit:
`asalCandle = gmgn:kline:1m`, gerbang struktur membaca "NETRAL, 2 support, harga 38% di
atas base" — bukan lagi "masuk buta". Ini juga membuka anti-kejar & support untuk lajur
early, yang sebelumnya mustahil karena tanpa chart.

Data KOL/smart money (pertanyaan user 3 Sep): seluruhnya dari GMGN (`renowned_count`,
`smart_degen_count`, `wallet_tags_stat`, tag holder/trader). Fomo tidak punya API dan
DM bot lain tidak bisa dibaca; jalur Fomo tetap manual (forward / grup `/izinkan` /
channel publik). Kandidat otomatis pengganti: `POST /v1/market/token_signal` GMGN
(tipe 12 smart money beli, 13 platform call) — belum dipasang.

## Dashboard tanpa login = hanya 127.0.0.1 (3 Sep 2026)

Pertanyaan user: "kenapa yang di server tidak pakai IP server?" Dashboard tidak punya
login, dan `/api/v2/config` ternyata mengirim token bot Telegram, api_hash, kunci NVIDIA,
GMGN, Birdeye; ada pula POST yang menyetujui proposal dan memicu penilaian. Karena itu
dashboard hanya mendengarkan di 127.0.0.1 dan diakses lewat terowongan SSH
(`scripts/buka-dashboard-server.bat` → http://127.0.0.1:8790). Rahasia kini disembunyikan
dari `/api/v2/config` apa pun cara aksesnya. User kemudian memutuskan **dashboard dibuka
di IP server**: ditambahkan login HTTP Basic (`dashboard.pengguna` / `dashboard.kataSandi`,
perbandingan waktu-tetap) dan `dashboard.host`; host selain 127.0.0.1 ditolak bila
password kosong. Di server: host 0.0.0.0, pengguna `sandy`, password 14 karakter acak
(hanya di `config.json` server, chmod 600). Tanpa HTTPS — password lewat jaringan apa
adanya; jangan dibuka dari Wi-Fi publik. Laptop tetap 127.0.0.1 tanpa login.

## Tiga keputusan user, 3 Sep 2026 dini hari

1. **Smart money bersih — UJI COBA, tidak mengubah keputusan.** Label smart money
   GMGN berbasis profit; sniper/bundler/sandwich bot yang untung ikut terhitung. Tag
   perilaku per wallet (`tags`, `maker_token_tags`, `is_suspicious`, `start_holding_at`)
   kini disimpan (`gmgnOpen.ts::tagWallet`, `HolderInfo`/`TraderStat`). Gerbang
   distribusi mencatat `walletSmartTag`, `walletBotTag`, `smartJugaBot`, `smartBersih`,
   `tagTerbanyak` dan bendera informasi `SMART_MONEY_BOT_DOMINAN` (bot ≥ 3 dan lebih
   banyak dari smart bersih). Setelah cukup data: bandingkan hasil token ber-bendera vs
   tidak, lalu putuskan apakah syarat early memakai angka bersih. Alasan user:
   "terkadang ini membantu untuk ambil profit 100%".
2. **Dewan AI di lajur early = catatan saja.** `dewanAi.vetoLajurEarly` (bawaan false):
   sidang tetap jalan dan suaranya tercatat; bila menolak, bendera `DEWAN_TIDAK_SETUJU`
   (informasi) — untuk mengukur apakah dewan benar. Lajur normal tetap memveto.
3. **Feed sinyal GMGN — UJI COBA.** `belajar/sinyalGmgn.ts` tiap 3 menit
   (`config.sinyalGmgn`): `POST /v1/market/token_signal` jenis 12 (smart money beli) &
   13 (call platform), maks 5/chain, sinyal > 30 menit diabaikan, dedupe kv
   `sinyal_gmgn_<id>`. Token masuk kv `call_smart_<id>` dengan `sumber: "gmgn-signal"`
   → prioritas antrean seperti call user, tetapi bendera `SINYAL_GMGN` (tanpa bonus
   skor) agar hasilnya terpisah dari `CALL_SMART_MONEY`. Uji pertama 03:47: 4 sinyal
   segar masuk (134 riwayat lama diabaikan).

Kuota OpenAPI adalah pembatas utama (token_info hilang 48% → 60% setelah sinyal &
kline ditambah). Penghematan: trenches (bobot 3/chain, selalu kosong) dilewati setelah
3× kosong berturut (dicoba lagi tiap siklus ke-10), sinyal dipoll tiap 5 menit. Tag
wallet yang terlihat di data nyata: top_holder, fresh_wallet, sniper, rat_trader,
sandwich_bot, paper_hands, transfer_in, creator, dev_team, bluechip_owner, axiom —
belum terlihat tag "smart_degen" di level wallet, jadi `smartBersih` cenderung 0 dan
yang informatif adalah `walletBotTag` vs hasil.

## Riwayat posisi di dashboard (3 Sep 2026, 04:30)

User: "aku pilih setuju di Telegram untuk berbagai signal tapi tidak menemukan history
apa pun di dashboard". Setuju-nya tercatat (posisi #12–#15 dibuka lalu ditutup), tapi tab
"Proposal & Posisi" v2 hanya menggambar `pos.terbuka` — `pos.ditutup` yang dikirim API
tidak pernah dirender, jadi tiap posisi yang selesai "hilang". Ditambahkan bagian
**Riwayat posisi**: kartu (jumlah ditutup, menang/kalah, PnL bersih, imbal hasil modal
terpakai) dan tabel per posisi (proposal #, PnL & %, modal masuk, lama dipegang, alasan
keluar, waktu buka/tutup). Posisi yang tidak pernah terisi (qty 0) disembunyikan kecuali RUG.
Angka saat itu: 14 posisi tertutup, 2 menang / 12 kalah, PnL bersih −$129 (sebagian besar
dari posisi $100 sistem lama; posisi v2 $10,72: +3,24 / −3,80 / −0,79 / −1,72).

## AUTO "beli di support" semalam (3 Sep 2026, 05:10–12:00 WIB)

User: "buat auto aped dengan membeli di support selama beberapa jam, aku mau tidur".
PAPER tetap. `umum.modeEksekusi=AUTO` di server + `autoAped.hanyaSupport=true`
(`mesin/penilaian.ts`): proposal dieksekusi otomatis hanya bila **semua rung-nya limit di
support** (`targetPrice !== null`); rencana dengan rung market (beli saat terdeteksi)
tetap PENDING dengan catatan "⏸ Tidak otomatis". Pengembalian otomatis ke SEMI_AUTO
jam 12:00 WIB lewat cron `/root/kembali-semi.sh` (ubah config, restart, hapus jadwal
sendiri). Hasilnya dibaca di tab Proposal & Posisi → Riwayat posisi.

## Uji A/B lajur early: TP +30% vs TP +100%/70% + moonbag 4× (3 Sep 2026, 05:20)

Arahan user: "yang early coba test 2 posisi: (1) TP 100% jual 70%, sisanya moonbag ×4;
(2) caramu TP 30% — lihat mana lebih efektif". Implementasi `dagang/posisi.ts::
activateProposal`: proposal early (kv `early_proposal_<id>`) dengan `ujiEarly.aktif`
dibuka sebagai DUA posisi paper pada token & harga masuk yang sama: **B** = rencana
asli (TP +30% jual semua), **A** = tps `[{+100%, 70%}, {+300%, 100%}]`, tanpa trailing.
Setelah TP parsial mana pun, SL sisa dinaikkan ke lantai profit (`kunciProfitMinPct`)
agar moonbag tidak berubah jadi rugi. Butuh 2 slot posisi; bila tinggal 1, hanya B.
Varian disimpan di kv `varian_posisi_<id>`, tampil sebagai lencana "uji A/B" di
dashboard, dan kartu Riwayat menampilkan PnL per varian. Ukuran tiap posisi tetap
$10,72 (early), jadi satu proposal early memakai $21,44.

Tambahan user: **C = "langsung aped jika MCAP < $10k"** (`ujiEarly.apedUnderMcapUsd`):
entry market seketika (rung "APE"), exit seperti A. Hanya dibuka bila MCAP token saat
aktivasi < ambang; jadi proposal early < $10k membuka A+B+C ($32,16), selebihnya A+B.
Agar uji berjalan saat user tidur, `ujiEarly.autoSaatUji=true`: dalam mode AUTO proposal
early dibuka otomatis walau rencananya beli market (lajur normal tetap hanya di support).
`strategi.maxPosisiTerbuka` di server dinaikkan 5 → 15 untuk menampung 2–3 posisi per
token uji. Perbandingan: kartu "Uji A/B/C" di Riwayat posisi (PnL & menang per varian).

## Reset paper "mulai dari 0" (3 Sep 2026, 05:29 WIB)

Arahan user: "mulai dari 0 saja sekarang jangan dari minus, kita mau test". Reset
non-destruktif: kv `paper_cash_usd` → `paper.saldoAwalUsd` ($1000; sebelumnya $860,54),
`paper_vault_usd` → 0, `riwayat_sejak` → sekarang. Posisi lama tetap di tabel
`positions`, tetapi `/api/v2/posisi` hanya mengembalikan yang dibuka ≥ `riwayat_sejak`,
sehingga kartu Riwayat (menang/kalah, PnL, uji A/B/C) mulai dari nol. Tersedia
`dagang/portofolio.ts::resetPortfolio()` dan perintah Telegram `/reset_paper` (ditolak
bila masih ada posisi terbuka). Riwayat menampilkan baris "Garis nol: … sejak reset".

## Bug simulasi: TP terpicu candle sebelum pengisian (3 Sep 2026, 05:34)

Pasangan uji pertama $MU: posisi #19 (B) rung support terisi @4,54e-5 lalu **pada tick
yang sama** TP +30% terjual @5,72e-5 (+$2,38); posisi #20 (A) terisi 14 detik kemudian
di harga yang sama lalu SL −36% (−$3,73). Penyebab: `processPosition` memakai high/low
dari 5 candle 1 menit terakhir — termasuk candle **sebelum** pengisian — untuk memicu
TP/SL. Perbaikan: kv `isi_terakhir_<pos>` dicatat pada tiap pengisian (limit maupun
market); hanya candle yang dibuka ≥ waktu itu yang dipakai; sebelum ada candle baru,
hanya harga kini. Pasangan #19/#20 harus dianggap cacat dalam perbandingan A/B.

## Hasil uji A/B early semalam (3 Sep 2026, 05:32–12:06 WIB, 20 pasangan)

| | A (TP +100%/70% + moonbag 4×) | B (TP +30% jual semua) |
|---|---|---|
| Total PnL (modal $214) | **−$21,33 (−9,9%)** | **+$2,38 (+1,1%)** |
| Posisi untung | 6/20 | 12/20 |
| Menang per pasangan | 4 | 9 (7 seri) |

Pola: pada token early yang naik +30% lalu berbalik ($MU, $APES, $CATAMINE, $42069,
$USEDCAR), B mengunci +$2–4 sementara A menunggu +100% dan berakhir SL −35%. Saat token
memang menembus +100% ($ABTC), A menang telak (+$14,63 vs +$2,86), tetapi itu 1 dari 20.
Moonbag A setelah TP1 rata-rata tersentuh SL BEP+12% (tercatat "Stop-loss" dengan PnL
positif: $ASSTITS +6,97, $GOLDEN +6,38, $EMERGE +6,40, $FATCAT +6,40). Varian C tidak
pernah terbentuk: tidak ada proposal early dengan MCAP < $10k saat aktivasi (syarat
early sendiri butuh smart money ≥ 5, jarang terpenuhi di bawah $10k). Pasangan #69 $MU
cacat (bug candle sebelum pengisian, sudah diperbaiki 05:44). Bot kembali SEMI_AUTO
12:00 WIB sesuai jadwal.

## Varian C dengan syarat sendiri: MCAP < $10k & smart money ≥ 3 (3 Sep 2026, 12:15)

Semalam C tidak pernah terbentuk (syarat early ≥ 5 smart money jarang terpenuhi di
bawah $10k). Arahan user: "varian C coba smart money ≥ 3". `ujiEarly.minSmartMoneyC=3`:
kandidat early (`kandidat.ts`) dan gerbang persona menerima token MCAP < $10k dengan
smart ≥ 3; bila lolos hanya lewat syarat ini, persona menandai `hanyaSyaratC`, penilaian
menulis kv `early_hanya_c_<proposal>`, dan aktivasi membuka **C saja** (market, exit
seperti A) tanpa A/B. Token < $10k yang juga memenuhi syarat early biasa tetap A+B+C.
Gerbang lain (keamanan, distribusi, aliran, sisa dump, umur 15–60 mnt) tetap berlaku.
Catatan: sejak 12:00 bot SEMI_AUTO — posisi C hanya terbuka bila disetujui atau bila
user mengaktifkan /mode_auto lagi. Pengukuran 12:25: dari 291 token umur 15–60 mnt,
34 memenuhi early biasa dan 29 memenuhi syarat C — tetapi contohnya ber-MCAP ~$3k dan
likuiditas ~$6k (masih di kurva launchpad), di bawah lantai early ($5k / $8k). Jalur C
diberi lantai sendiri: `ujiEarly.mcapMinC` $2k dan `likuiditasMinC` $4k (gerbang syarat
pasar, bukti `jalurC`). Gerbang holder ≥ 40 tetap berlaku.

## KOL Fomo: wallet yang banyak diikuti + alert saat mereka beli (3 Sep 2026, siang)

Arahan user: kumpulkan KOL/wallet bagus di fomo.family (tanpa API) sebagai acuan & bahan
copy-trade. Temuan: fomo.family = SPA butuh login (Privy); robots.txt melarang crawl
/profile, /u, /token; bundel JS publik tidak membuka host API. Jalan yang dipakai:
**fomoscope.xyz** (reseller independen, OpenAPI di `/openapi.json`, gratis per IP 30
req/mnt): `/traders?metric=followers` (leaderboard pengikut: PoorGoat_ 496k, unipcs
444k, DumbCrayonEater 434k, …), `/events` (tape beli/jual/thesis, `since=` ISO,
payload: tokenAddress, networkId 1399811149=Solana, ticker, marketCap, isFirstBuy,
userHandle), `/traders/{id}/positions`, `/convergence`, `/stats` & `/health`
(kesegaran: tape bisa tertinggal berjam-jam — 3 Sep 13:50 lastEvent 9,5 jam lalu,
status "degraded"; leaderboard/posisi 15–30 mnt). Tape yang terlihat: Solana saja.

Implementasi `belajar/kolFomo.ts` + migrasi 008 (`kol_fomo`, `kol_fomo_events`):
leaderboard tiap jam → tabel KOL + top-80 (≥10k pengikut) jadi `wallet_watch`
("fomo:<handle> (Nk pengikut)") → gerbang distribusi menandai WALLET_PANTAUAN_PEGANG;
tape tiap 3 mnt → semua event disimpan; beli oleh KOL ≥50k pengikut & ≥$500 → kv
`call_smart_<token>` (sumber "fomo", prioritas antrean) + alert Telegram 🐋, dedupe 6 jam.
Dashboard tab **🐋 KOL Fomo** (`/api/v2/kol`, `/api/v2/kol/beli`): pembelian terbaru
(MC saat beli vs kini) & daftar KOL. Config `kolFomo` (apiKey fsk_ bila berlangganan).
Tick pertama (14:00) menyimpan 200 event dan mengirim 14 alert berumur ~9 jam (backlog
tape) → ditambah `kolFomo.maksUmurAlertMenit` (30): pembelian lebih tua tetap disimpan,
tidak jadi alert/call. Pembelian KOL yang terlihat: frankdegods (218k) $CTO $10k di MC
$6,2 jt, The__Solstice, Rowdy, RuneCrypto_ — token besar, jadi masuk lajur normal.

@copyfomo_bot = bot copy-trading (setor dana → meniru trader pilihan; tombol find a
trader / leaderboard / my copies), alert lewat DM, tidak bekerja di grup. Satu-satunya
jalur sah: **sesi akun user yang dibuat user sendiri**. Dibangun 3 Sep 14:10:
`scripts/buat-sesi-telegram.cjs` (GramJS `telegram` 2.26; user memasukkan nomor +
OTP + 2FA sendiri → StringSession) → `telegram.sesiPengguna` di config server →
`telegram/sesiPengguna.ts` masuk sebagai akun user, HANYA membaca DM dari
`telegram.dmPantau` (bawaan copyfomo_bot), simpan mentah ke `dm_pantau` (migrasi 009),
CA → `catatCallSmartMoney` (+ nama caller) + notifikasi 📨. Tidak pernah mengirim
pesan/menekan tombol atas nama user. Cabut: Telegram → Devices → "MemeCoinHunter".
Peringatan ke user: jangan setor dana ke copyfomo hanya untuk alert.
User memilih "jalankan dari Telegram saja" (bukan webhook Helius) → pembaca diperluas:
`telegram.chatPantau` = username channel/grup yang diikuti akun user; pesan di sana
dibaca lewat sesi yang sama (nama dicatat "channel/pengirim"). DM copyfomo pertama
tertangkap 15:41 (balasan /start), 15:46 ("📊 top traders" — daftar di tombol, tanpa CA).
Sesi dipasang user sendiri 3 Sep 14:26 lewat `scripts/pasang-sesi-telegram.cjs`
(login di laptop → string dikirim ke config server via SSH, tidak lewat chat): log
"Sesi pengguna Telegram aktif sebagai SOLnBASE — membaca DM dari: @copyfomo_bot".

## Bandarmology memecoin — menghubungkan KOL/wallet dengan riset token (3 Sep 2026, 16:00)

User membagikan metode seorang trader ("tracking smart wallet: kalau ada play, kulitin
wallet PnL terbesar & aliran dananya; kategorikan terafiliasi grup/cabal atau solo smart
wallet; pelajari cara mereka main; masuk sopan, antri di support, jangan grasa-grusu —
sering diusir kalau masuk terlalu early; eksekusi harus cepat lewat GMGN") dan minta KOL
copyfomo dkk dihubungkan dengan sistem agar riset token & profit bertambah. Pemetaan:

| Metode trader | Di bot |
|---|---|
| Kulitin wallet PnL terbesar tiap play | **`wallet_play`** (migrasi 010): tiap penilaian penuh mencatat top trader per token — MC saat pertama terlihat, profit, realized, masih pegang, tag, `pegang_sejak`. Upsert per wallet+token. |
| Kategorikan cabal vs solo smart wallet | Berikutnya, dari `wallet_play`: wallet yang co-muncul awal di ≥3 token yang sama → kelompok; profitabel & tidak berkelompok → solo smart (butuh data beberapa hari). |
| Pelajari cara main mereka | `wallet_stats` (win/rug), `walletScout` gaya HOLDER/FLIPPER, `wallet_play.pegang_sejak` & `mcap_first_seen` → profil MC masuk & lama pegang per wallet. |
| Follow big money & smart money | KOL Fomo (114) + DM copyfomo → `wallet_watch` & call smart money; gerbang distribusi menandai `WALLET_PANTAUAN_PEGANG`, `ADA_WALLET_JAGO`, skor konvergensi. |
| Masuk sopan, antri di support | Lajur normal: ladder di support + anti-kejar; lajur early kini punya candle → anti-kejar aktif; usulan uji berikutnya: early "beli di support pertama". |
| Eksekusi cepat (GMGN) | Proposal Telegram memuat CA + tautan chart GMGN (tinggal ketuk). |

Ditambahkan 3 Sep 16:10 dari kerangka "trenching biar tidak kegocek meta FOMO":
- **Tesis eksplisit** di tiap proposal (`penilaian.ts` → blok "🧠 TESIS" di Telegram):
  *Kenapa* (perhatian/aliran/struktur/holder), *Batal bila* (likuiditas −50% sejak
  masuk, volume mati, holder beku + volume, SL/support jebol, time stop early), *Ukuran*.
- **Penyerapan penjual** (`aliran.ts`): dip ≥3% dalam ≤2 candle; terserap bila close
  kembali ke level pra-dip dalam ≤5 candle. ≥70% terserap (≥2 dip) → `PENYERAPAN_SEHAT`
  (positif); ≤30% → `PENYERAPAN_LEMAH` (penalti lunak). Bukti: jumlahDip, dipTerserap,
  dipTerdalamPct, penyerapanPct.
- **Ukuran mengikuti bukti** (`config.skalaBukti`, `risikoImbalan.ts`): skor ≥85 → 100%,
  75–84 → 75%, <75 → 50% ukuran; tercatat `porsiBukti` & baris "UKURAN" di tesis.

Pelonggaran jalur C (disetujui user 3 Sep 16:20, `ujiEarly.holderMinC` 20 &
`ujiEarly.skorMinC` 50): varian C tidak pernah terpicu sejak dipasang karena token
< $10k hampir tidak punya 40 holder / skor 70. Definisi syarat C disatukan di
`keputusan/jalurC.ts`; distribusi & risikoImbalan memakai lantai C bila terpenuhi
(bukti `jalurC`, `minHolder`). Lajur early biasa & NORMAL tidak berubah.

Thesis stop diukur SEJAK TERISI (3 Sep 16:35, kasus QUBY: order support terisi 48 menit
setelah proposal, ditutup 23 detik kemudian oleh jendela holder-beku yang seluruhnya
terjadi sebelum terisi). kv `isi_pertama_<pos>` dicatat pada pengisian pertama;
`waktuMasukPosisi()` menjadi titik nol untuk puncak likuiditas, likuiditas saat masuk,
holder beku (`deteksiDistribusi(id, sejak)`), volume mati, dan time stop early.

## Lapisan intel sendiri ala HOOD, semua chain (4 Sep 2026 dini hari)

User: "bisa diterapkan di BSC? perlu sumber seperti hoodvantis? bisa buat sendiri?" → ya,
bahannya sudah ada (snapshot 174 rb baris / 40 rb token sejak 30 Ags; BSC 15 rb snapshot
per hari; wallet_play + wallet_stats 3.400 wallet BSC). Yang dibangun:
- **`belajar/runner.ts`** (tiap 3 mnt): skor RUNNER 0–100 dari snapshot kita — volSpike
  (volume 1 jam vs baseline per jam token itu sendiri; token < 24 jam memakai selisih
  vol24h yang tepat, token lebih tua kolom `vol1h_usd` snapshot dari migrasi 013), priceMove
  (√ kenaikan 1 jam), imbalance beli/jual 1 jam, holderGrowth (+15%/jam → 1), dikali cred
  (turnover ≥60× → 0, ≥30× → 0,5) dan liqFloor. Skor ≥70 → alert 🚀, antrean call sumber
  "runner" (bendera `SINYAL_RUNNER`), **uji varian R** (posisi paper langsung, exit seperti H).
  kv `runner_<token>` menyimpan skor ≥40 (bahan dashboard/gerbang berikutnya).
- **`belajar/walletRunner.ts`** (tiap jam): runner terbukti = token naik ≥2,5× dari harga
  pertama terlihat dalam 7 hari dengan likuiditas puncak ≥ $10k (kv `runner_terbukti_<id>`);
  pembeli awal dari `wallet_play` (masuk di MC ≤ 50% puncak atau ≤ 90 mnt sejak pertama
  terlihat, bukan bot/sniper/mencurigakan); wallet dengan ≥2 hit → tabel `wallet_runner`
  + `wallet_watch` label "runner: N hit (…)" → otomatis dipakai gerbang & uji W.
- Snapshot kini menyimpan `vol1h_usd`, `buys1h`, `sells1h` (migrasi 013).
Belum: indeks duplikat sosial lintas token & skor legit (langkah 3), snapshot 1 menit
untuk token panas.

## RENCANA: Second-Wave Hunter (PDF mage-cli, dibagikan user 4 Sep 2026 05:05 — "bisa diterapkan nanti")

Pipeline deterministik untuk runner LAMA yang sudah terbukti lalu reset: universe (Solana, MC
$80k–3 jt, liq ≥ $25k, umur ≥ 24 jam) → bukti ekspansi sebelumnya (harga/MC/volume/likuiditas)
→ kualitas pullback (drawdown 50–85% dari puncak = zona berburu; >85% = bangkai) → gerbang
keamanan keras (honeypot, pajak >5%, mint/freeze, konsentrasi ekstrem, bundle/sniper, transfer
spam, tanpa beli DEX, chart mati) → struktur (higher lows, base/kompresi, reclaim support,
absorpsi berulang di lantai yang sama) → tape volume (run → ekspansi → pullback → dry-up →
base → beli kembali → reclaim) → aliran holder/smart money (holder datar/naik saat pullback,
wallet profitable beli dip, SM bertambah) → likuiditas stabil → skor 6 dimensi 0–2 (prior run,
drawdown, struktur, volume, SM flow, safety), lolos ≥ 8/12, maks 5–8 kandidat, "prefer zero
results" → entry base-dip ATAU reclaim → invalidasi eksplisit (jebol lantai base, lower low
dengan sell volume, likuiditas kolaps, SM distribusi) → TP1 resistance terdekat, TP2 puncak
runner sebelumnya; scale out, jangan "married".
Beda dari varian V (gelombang kedua): V bekerja pada callout ≤24 jam (gelombang pertama baru
lewat); Second-Wave Hunter untuk token ≥24 jam dengan drawdown 50–85% dan base berhari-hari.
Bahan kita cukup: snapshot sejak 30 Ags (puncak/drawdown), snapshot 1 mnt token panas
(struktur/base), GoPlus/GMGN (safety), wallet_play (dip-buyer berkualitas), buku sinyal.
Belum dibangun — menunggu arahan user; kalau dibangun: varian "S", entry reclaim/base-dip,
TP1/TP2 dari level riil, SL = jebol lantai base.

## "MC = context, bukan thesis" — reason to enter / reason to exit (tulisan yang dibagikan user 4 Sep 2026 05:00)

Inti: MC hanya state variable; yang dibeli adalah setup; tiap entry butuh reason-to-enter DAN
reason-to-exit; holding time = konsekuensi tesis; edge = entry quality × thesis × liquidity ×
attention trajectory × exit quality; "entry < $5k" = search regime, bukan strategi.
Yang sudah ada: tesis eksplisit di proposal (MENGAPA/PEMBATAL/UKURAN), thesis stop, time stop,
catatan alasan di tiap posisi uji, band MC per persona (context). Ditambahkan:
- **"Did expected behavior happen?"** — posisi uji varian baru (X/Y/Z/Q/N/F2; F/W/K beku)
  menyimpan holder saat masuk; setelah 60 mnt bila holder tidak naik ≥2%, harga ≤ masuk, dan
  jual > beli 1 jam → keluar "Perilaku yang diharapkan tidak terjadi" (momentum failure).
- **Check dev** untuk X/Y/Z: dev/tim pegang ≤30%, bundle ≤40%, sniper ≤40% (GMGN); keterangan
  ikut di alasan posisi.
Belum: "catalyst" & attention trajectory dari X (butuh kunci), pola deployer lintas token
(ada devTokenCreatedCount/HOOD creatorTokens sebagai info).

## Konfluensi trader → alert 🧲 + varian N (kerangka "cari runner lebih awal lewat smart money"
## dan bot konfluensi yang dibagikan user 4 Sep 2026 04:50)

Kerangka: cari trader (leaderboard 7D/30D, graduated, gainers) → pilih yang konsisten 7D/30D,
early entry, tidak all-in → follow 5–15 → notif → token: early buyers/trader diikuti/smart money
bareng → konfirmasi (liq, konsentrasi, chart, social, thesis, on-chain) → KONVERGENSI? → entry
kecil → monitor → exit sesuai rencana. "Sinyal terkuat = 2–3+ trader bagus masuk bersamaan,
entry masih awal, token sehat"; jangan 1 trader → 1 token → all-in.
- `alertFomo.ts`: tiap pembelian menghitung konfluensi (trader terpantau berbeda yang beli CA
  sama dalam 2 jam, rentang menit, MC saat pertama → kini, berapa yang sudah jual, rekam jejak
  tiap trader dari jual sebelumnya "jual N×, terbaik X×, rata Y×", tanda ★ core / ☆ experimental)
  → alert 🧲 KONFLUENSI (dikirim ulang bila jumlah trader bertambah) + sinyal "fomo-konfluensi".
- **Uji varian N**: ≥2 trader, harga ≤ 2× rata-rata entri mereka & MC ≤ 2× MC pertama (masih
  awal), liq ≥ $20k & top-10 < 40% (sehat), belum ada yang jual → entry KECIL (½ ukuran),
  exit aturan B, time stop 4 jam. Config `uji.konfluensi`.
- Mesin wallet Fomo kini mensyaratkan konsisten: PnL Fomo 7 hari DAN 30 hari positif.
Belum: "early entry bukan telat" & "tidak all-in" per trader (butuh riwayat posisi per trader
dari Fomo — hanya sebagian lewat alert "since their first buy").

## Mesin wallet Fomo + checklist perilaku → varian F2 (kerangka user 4 Sep 2026 04:40)

Kerangka: 999 wallet Fomo → saringan historis (PnL, trade, volume) → efisiensi (PnL/trade,
PnL/volume) → sampel minimum → CORE 10–15 / EXPERIMENTAL 10–30 → live monitoring → entry/
exit/size; per pembelian: early? ukuran? likuiditas? menambah vs distribusi? konfirmasi wallet
lain? struktur pasar setuju? → ALERT.
- `belajar/walletFomo.ts` (tiap 6 jam, migrasi 016 `wallet_kualitas`): kandidat = kol_fomo
  (leaderboard Fomo via fomoscope, ±115 wallet Solana) + wallet_watch berlabel fomo/lintas-bsc;
  statistik GMGN wallet_stats 30 hari; saringan: ≥20 trade, ≤150 tx/hari (bot), realized > 0 &
  pnl30 > 0, ≥ $20/trade, ≥5% dari modal; skor = ln(1+realized)×rasio×√trade; 15 core, 30
  experimental, sisanya tolak. Config `walletFomo`.
- `alertFomo.ts` `cekPerilaku()` untuk tiap pembelian: 6 cek → skor 0–6, disimpan
  `kol_alert.perilaku_json`, ikut teks notifikasi. **Uji varian F2**: tier core/experimental,
  skor ≥4, bukan distribusi, likuiditas cukup → beli market, exit aturan B (sama dengan F, agar
  selisih F vs F2 = mutu wallet + checklist). F asli tidak disentuh.
Belum: alert copyfomo baru menyala untuk 36 trader — core/experimental di luar 36 itu belum
mengirim alert (perlu wizard "get alerts" untuk handle tambahan).

## Varian Z — screener "satu tab" (dibagikan user 4 Sep 2026 04:30)

Filter: umur ≤48 jam, likuiditas >$30k, ≥300 pembelian 24 jam, top-10 holder <40% (harus
diketahui — dari GMGN `top10HolderRate` atau GoPlus). Saat pertama lolos → beli market, exit
seperti W (TP 40/50, 100/30, moonbag 4×, SL 30%, time stop 12 jam). Saat dipasang: 312 token
memenuhi tiga syarat pertama, 216 punya data top-10, 182 lolos <40%. Kandidat `ujiVarian`
diperluas ke 48 jam (varian lain membatasi umur sendiri). Prioritas slot: X → W → Y → Z → K → E.

## Daftar wallet HOOD dibuang dari W (arahan user 4 Sep 2026 04:20)

Pemeriksaan riwayat GMGN 30 hari: 4 dari 9 wallet "pintar" HOOD = bot noise (16–42 rb tx/30
hari, realized minus, label HOOD sendiri TokenNoiseTx/PairNoiseTx), 5 sisanya riwayat kosong
(0 tx) atau rugi. "Hit rate 100%" HOOD = runner/token yang mereka lacak, sampel 2 token.
Semua 9 dinonaktifkan di wallet_watch; sinkron wallet HOOD tiap jam dimatikan
(`hoodIntel.walletKePantauan=false`). W kini = 82 wallet Solana (Fomo KOL + riset) + 11
"lintas-bsc" di BSC + tag GMGN smart/renowned/kol per token. Aturan baru: wallet dari sumber
mana pun dicek riwayat GMGN 30 hari (beli/jual, realized) sebelum masuk daftar.

## Wallet Robinhood dicek di BSC → daftar W untuk BSC (arahan user 4 Sep 2026 03:50)

"Wallet di Robinhood untuk W bisa jadi daftar untuk BSC, cek transaksinya di BSC, kalau
bagus jadikan daftar." Skrip `scripts/cek-lintas-bsc.ts` (sekali jalan, GMGN wallet_stats
chain bsc, 2,5 dtk/wallet, hasil /root/lintas-bsc.json): 136 alamat EVM (9 HOOD, 66 runner,
38 pemenang, semua Robinhood) → 43 aktif di BSC (≥5 beli 30 hari) → 12 lolos saringan
(≥5 beli, ≥3 jual, bukan bot ≤600 tx, realized ≥ $500, PnL 30 hari ≥ 0). Catatan: GMGN
tidak mengembalikan winrate untuk BSC (null), jadi saringan memakai realized profit; 4 wallet
HOOD ternyata bot (42 rb tx/30 hari) dibuang. Ke-12 masuk `wallet_watch` chain bsc dengan
label "lintas-bsc …" → dipakai W di BSC (perluasan W KHUSUS BSC atas permintaan user; W di
Solana/Robinhood tidak berubah), 5 di antaranya juga masuk `wallet_runner` bsc (Y).

## BUG HARGA BASI pada posisi uji (ditemukan 4 Sep 2026 03:15)

`bukaPosisiUji` mengisi beli market pada `token.price_usd` dari baris DB yang bisa basi
berjam-jam (token yang lama tidak disegarkan): BAWSAQ terisi 400× di bawah harga nyata,
BEAVER 27×, CATAMINE 20× → PnL semu $1.449, hampir semuanya di varian F (F "18 posisi 15
menang +$1.397" adalah artefak). Perbaikan: `bukaPosisiUji` kini async, menarik harga
DexScreener saat membuka, dan MENOLAK membuka bila harga >3 menit. Data: 15 posisi dengan
snapshot terakhir >10 mnt sebelum isi atau harga masuk menyimpang >50% dibatalkan
(`scripts` sekali jalan `batalkan-posisi-basi.cjs`: PnL semu dikembalikan dari kas, alasan
"DIBATALKAN (data)"). Aturan: hasil uji hanya sah bila harga isi segar.
Catatan 03:40: skrip pembatalan pertama terlalu luas (79 posisi, termasuk order limit support
yang sah terisi di bawah harga) → `pulihkan-posisi.cjs` memulihkan 24 posisi dengan snapshot
≤15 mnt & harga masuk 0,5–1,5× snapshot, PnL dihitung ulang dari `trades` (Σ jual − Σ beli +
Σ fee beli). Tetap dibatalkan 55 (semua H, 13 F, 9 W, 9 K, 5 E, 4 Q, 2 X, 2 A/B, 2 lain).

## Gelombang kedua — varian V (kerangka user 4 Sep 2026 02:40)

Callout → attention abnormal → initial pump (JANGAN CHASE) → pullback −35% → konfirmasi
on-chain (holder bertahan, volume hidup, likuiditas sehat, aliran jual mereda, wallet
berkualitas masih pegang) → absorpsi (rentang sempit, beli ≥ jual) → second FOMO (callout baru
atau holder +3%) → reclaim (tembus puncak lokal konsolidasi + volume ≥1,3× rata-rata) → ENTRY.
`belajar/gelombangKedua.ts` (tiap menit) = mesin fase per token di kv `gelombang_<id>`; sumber
callout = buku sinyal (fomo-alert, hood:*, gmgn-signal, runner, telegram). Batal bila jatuh
≥70% dari puncak, konsolidasi >12 jam, atau konfirmasi on-chain gagal ≥2 hal. Tiap tahap
dicatat ke buku sinyal (`gelombang:pullback|konfirmasi|reclaim`) agar terukur. Exit: SL di bawah
dasar struktur (20–35%, `slStrukturalPrice` = dasar × 0,97), TP +40%/50%, +100%/30%, moonbag
3×, trailing 30%, time stop 24 jam. Config `gelombang`, `uji.gelombang`.
Belum: "dev/top wallet tidak dump" (butuh riwayat top-10 per waktu — hanya snapshot saat evaluasi).

## Genuine flow vs crowd flow — tesis Robinhood (4 Sep 2026 02:20)

Tesis user (10 poin): wallet pindah chain, second buy > first buy (re-accumulation score
35/20/20/15/10), jeda social→on-chain, FOMO sebagai crowding, graduation, ΔLiq/ΔMC, buyer
diversity bersih dari funding cluster, funding source, LP flow, NFT; filter awal MC $100k–5 jt,
liq >$30k, ≥2 qualified wallet, repeat buy; skor 25/20/15/15/10/10/5; entry T2–T4.
Dibangun (`belajar/genuineFlow.ts`, tiap 3 mnt, semua chain):
- wallet berkualitas = wallet_watch + wallet_runner + wallet_pemenang + tag GMGN smart/renowned/
  kol + **wallet migrasi** (≥2 permainan untung di Base/BSC, pertama muncul di RH ≤7 hari);
- re-akumulasi dari wallet_play (buy_tx ≥2, masih_hold, lama hold, buy_tx ≥3, tekanan jual);
- ekspansi likuiditas ΔLiq/ΔMC 1 jam dari snapshot; diversitas = 1 − bundler − rat − ½ fresh
  (proksi funding cluster); efisiensi volume; lag sosial netral (X belum), copyfomo ramai =
  crowded; narasi netral. Skor ≥60 + filter awal → sinyal "genuine-flow" + **uji varian Q**
  (exit seperti W). kv `genuine_<id>` untuk skor ≥40.
- `terlambat()` ditambah aturan crowding: ≥4 trader copyfomo beli dalam 2 jam & harga ≥1,5×.
- Forensik HOOD menyimpan `progress` curve; curve 40–95% + smart degen ≥2 → sinyal
  "hood:pra-graduasi" (diukur dulu, belum varian).
Belum ada data: funding graph/entity cluster (poin 7–8), X (poin 3, butuh kunci).
Poin 9 (LP flow per penyedia) dan 10 (NFT) DICORET oleh user 4 Sep 2026 02:35 — tidak dikerjakan.

## Buku sinyal, fase token, "sudah terlambat?" (kerangka user 4 Sep 2026 02:00)

Kerangka user: RAW SIGNAL (onchain/social/ecosystem) → CHANGE DETECTOR → EARLY WATCHLIST →
QUALITY FILTER → CONVICTION → ENTRY; tiga pertanyaan: apa yang berubah sekarang, apakah
bermutu, apakah sudah terlambat; simpan SEMUA sinyal → market memory. Implementasi:
- **Tabel `sinyal`** (migrasi 015) — satu baris per sinyal dari sumber mana pun: runner,
  hood:<kind>, fomo-alert, gmgn-signal, telegram, proposal (lolos gerbang), uji:<kode> /
  posisi (dieksekusi); menyimpan harga/MC/liq/umur saat sinyal, fase, dan bendera terlambat.
  Ditulis dari `catatSinyal()` di callSmartMoney, hoodIntel, runner, alertFomo, penilaian,
  dan `bukaPosisi` (semua pembukaan posisi).
- **Fase per token** (kv `fase_<id>`): tenang → tidak_biasa (sinyal pertama) → akselerasi (≥2
  sumber berbeda dalam 2 jam atau runner ≥70) → terkonfirmasi (proposal) → dieksekusi.
- **Terlambat?** (`terlambat()`): harga ≥2,5× sejak sinyal pertama atau sinyal pertama >6 jam
  lalu → bendera `TERLAMBAT` (info, tanpa penalti dulu — diukur) & bukti fase di gerbang
  perhatian.
- **Label hasil** (`labelSinyalTick`, tiap jam): hasil 1/6/24 jam, puncak & dasar 6 jam dari
  snapshot → `/api/v2/sinyal/papan` (per sumber: % ≥+30%, % ≥2×, % ≤−35%, median 6 jam, %
  terlambat) dan `/api/v2/sinyal/terbaru`. Ini dasar "pola ini pernah muncul sebelum X terbang".
Belum: deteksi akselerasi per narasi/kategori (berapa token satu meta jadi tidak_biasa per jam)
dan sinyal ekosistem di luar Robinhood.

## F, W, K DIBEKUKAN (arahan user 4 Sep 2026 01:30)

"F W K jangan sampai terganggu, jangan ada yang berubah, hasilnya cukup bagus" (F 7/7 +$123,
W +$31, K −$4 saat itu). Definisi terkunci versi 3 Sep 23:04. Yang sempat berubah dan
dikembalikan: wallet turunan runner (74, label "runner:") ikut memperluas W sejak 00:25 →
kini dikecualikan dari W (juga "pemenang:"). Slot uji dinaikkan (uji 24, total 40) agar X/R/E
tidak merebut giliran F/W/K. Eksperimen baru = varian baru, bukan mengubah ketiganya.

## Satu sumber wallet = satu varian (4 Sep 2026 01:45)

User: "sebaiknya datanya dibedakan yang X agar ketahuan bagus yang mana." Aturan: tiap sumber
wallet punya varian sendiri dengan exit yang sama, sehingga selisih hasil = mutu sumbernya:
- **W** = wallet_watch versi 3 Sep 23:04 (Fomo KOL 80, HOOD 9, riset 1) + tag GMGN
  smart/renowned/kol, ≥2 wallet dalam 60 mnt — BEKU.
- **Y** (baru) = tabel `wallet_runner` (pembeli awal ≥2 token ≥2,5× dalam 7 hari), ≥1 wallet,
  exit persis W.
- **X** = tabel `wallet_pemenang` (pembeli awal pair ≥21× dalam 3 hari), ≥1 wallet, exit
  TP 40/50, 100/30, moonbag 5× & 15×.
Wallet runner/pemenang tidak masuk W. Prioritas slot uji: X → W → Y → K → E.

## Strategi X — wallet pemenang pair ≥2000% terbaru (4 Sep 2026 dini hari)

User: "wallet sortir pemenang di pair terbaru terdekat yang naik kencang sampai di atas 2000%
… wallet yang segala sisi memang pemenang dan holder … mirip bandarmology tapi dari pemenang
coin naik kencang yang waktunya terdekat." `belajar/walletPemenang.ts` (tiap 30 mnt): pemenang =
token dalam `wallet_play` yang naik ≥ `walletPemenang.kaliMin` (21× = +2000%) dari harga
pertama terlihat dalam `hariKeBelakang` (3) hari, likuiditas puncak ≥ $10k (12 token saat
dipasang); wallet pemenang = pembeli awal (MC masuk ≤ 20% MC puncak atau ≤ 60 mnt), untung
(profit/realized > 0 atau masih hold), bukan bot/sniper/mencurigakan/didebu, wallet_stats rug
≤ menang → tabel `wallet_pemenang` (dibersihkan tiap sinkron agar tetap "terdekat") +
wallet_watch label "pemenang: …". Uji **varian X** (`ujiVarian.ts`): ≥1 wallet pemenang masuk
token ≤24 jam (liq ≥ $3k, MC ≥ $5k) dalam 60 mnt → beli market; exit +40% jual 50%, +100%
jual 30%, sisa 10% moonbag 5×, 10% moonbag 15× (porsi TP bertahap 0,5 → 0,6 → 0,5 → 1 dari
sisa), SL 30%, SL sisa → BEP setelah TP pertama, time stop 12 jam bila < +10%.

## Uji varian langsung K/E/W/G (3 Sep 2026 malam)

Arahan user: "coba semua cara agar trading menghasilkan keuntungan dan di-test, jalankan
segera untuk yang early, sebanyak mungkin tipe, bersamaan". `dagang/ujiVarian.ts` (tick
90 dtk) membuka posisi paper LANGSUNG tanpa gerbang penuh pada token ≤24 jam yang
memenuhi syarat sederhana; sekali per token per varian (kv `uji_<kode>_<token>`), time
stop per varian (kv `uji_posisi_<pos>`), lencana varian di dashboard, cap `uji.maksPosisiUji`.
- **K** meta kucing/anjing (`categoriesFor` cat/dog), umur 10 mnt–12 jam, liq ≥ $5k, MCAP
  $8k–500k → exit aturan B (TP +30% semua, SL 35%, time stop 4 jam) — mengukur meta saja.
- **E** early banget: MCAP < $7k, umur 5–90 mnt, liq ≥ $1,5k, ada KOL / smart money /
  wallet dikenal → modal 50%, SL 50% (token sekecil ini berayun >35%), TP +60%/50%,
  +200%/30%, moonbag, time stop 60 mnt bila < +20% (HOOD: 47% rug ≤60 mnt di lane ini).
- **W** bandarmology: ≥2 wallet dikenal (wallet_watch Fomo/HOOD/riset atau tag GMGN
  smart/renowned/kol/fomo, bukan bot/sniper) masuk token yang sama dalam 60 mnt
  (`wallet_play.first_seen`) → exit seperti H.
- **G** proposal yang lahir dari sinyal GMGN (smart money beli / call platform) dibuka
  otomatis (mode AUTO) sebagai beli market dengan exit aturan B, time stop 4 jam.
**Alert copyfomo (3 Sep 23:15 → hidup).** Kartu trader di @copyfomo_bot punya tombol
"🔔 get alerts" terpisah dari "copy" ("live alerts, straight from the chain, no funds move").
Lewat sesi Telegram user (skrip `/root/fomo-bot*.cjs` di server, navigasi hanya lewat tombol
yang ada karena Telegram menolak data callback lain) dinyalakan untuk 36 trader: PnL 7 hari
> $1 jt + KOL besar (unipcs, DumbCrayonEater, ether_monk, frankdegods, Quanterty, …);
filter: beli+jual, ≥ $250, tanpa batas MC. Format alert & pemrosesan di `belajar/alertFomo.ts`:
tabel `kol_alert` (migrasi 012) untuk riset "siapa masuk apa"; beli → antrean call
(`sumber fomo-alert`, oleh = handle, size/MC); jual → peringatan bila kita pegang token itu
(kv `kol_jual_<token>`); **uji varian F**: beli ≥ $500 pada token MC ≤ $3 jt & umur ≤ 48 jam
→ posisi paper langsung, exit aturan B, time stop 4 jam. Copy/deposit tidak pernah disentuh.
Tape fomoscope tetap tertinggal (event terakhir 11:44); wallet KOL Fomo (80) dipakai di W.

## SL & TP memakai harga penutupan candle, bukan wick (3 Sep 2026 malam)

Telaah "SL kena, lalu apa?" (21 posisi SL/rug sejak garis nol): 12 SL benar (terus turun /
rug, BIT naik 4× dulu lalu rug ke 0,07×), 6 naik lagi ≥ +30% setelah SL (GOLDEN 2,1×,
USEDCAR 2,9×, APES 1,8×, FATCAT 1,5×, PKG 1,4×), 3 SL dalam ≤5 menit (MU, PKG menit 2 lalu
1,40× di menit 3, PSYOPCAT) = wick candle 1 menit pada pool tipis. `dagang/posisi.ts`:
SL kini dipicu oleh `min(close candle sejak isi, harga kini)` dan TP oleh `max(close, harga
kini)`; wick (low/high) hanya untuk mengisi order limit di support. SL tetap 35% normal /
30% early & H — lebar SL belum diubah (data terlalu kecil).

## HOOD INTEL — hood.vantis.sh (3 Sep 2026 malam)

Dashboard intelijen chain Robinhood dengan API JSON internal tanpa kunci (nginx menolak
UA curl, menjawab UA browser; Cloudflare di depan). `belajar/hoodIntel.ts`, config
`hoodIntel`, migrasi `011_hood.sql` (tabel `hood_alerts` untuk mengukur edge call mereka).
- `hoodTick` (3 mnt): `/api/runners` (skor RUNNER ≥70 & legit ≥30 → antrean call sumber
  "hood", bendera `SINYAL_HOOD`, alert 🚀), `/api/coils` (intel saja), `/api/smart-feed`
  (smart-buy skor ≥50 & ≥2 runner & ≥$100, whale-buy ≥$2000 → antrean + alert 🧠/🐋),
  `/api/alerts` (semua disimpan; kol-converge/coil-breakout/launch-momentum/runner →
  antrean; honeypot-flag → peringatan, menyebut posisi terbuka bila ada).
- `sinkronForensikHood` (15 mnt): `/api/forensics` → kv `hood_forensik_<addr>`: honeypot/
  open-source/renounced/pajak/top-10 (cadangan keamanan Robinhood di `fakta.ts`, sumber
  `hood:forensics` — GoPlus tidak mendukung RH), duplikat X/website/gambar, ganti nama,
  dev serial, dev/insider/sniper hold, bot rate → ikut bahan narasi (`narasiSosial.ts`).
- `sinkronWalletHood` (60 mnt): `/api/wallets` (runners_hit ≥2, skor ≥50) → `wallet_watch`
  label "hood: …" — dipakai gerbang aliran/distribusi seperti wallet KOL Fomo.
- Intel per token (runner/coil/mindshare/legit/holders/chg) di kv `hood_intel_<addr>`.
- `keamananHoodToken(addr)` (saat dibutuhkan, cache 30 mnt): `/api/token/<addr>` blok
  `ave_security` (honeypot sumber GMGN, mint, open-source, LP, pajak) + top-10/holder →
  cadangan keamanan Robinhood utama (`asalKeamanan.sumber = hood:ave`); forensik hanya
  mencakup token launchpad (3 dari 68 token HOOD), jadi jadi cadangan kedua.
- Runner HOOD banyak yang sudah tua (SNOP skor 95 umur 167 jam, COAT 390 jam) dan tertahan
  `syaratPasar` "umur > 96 jam". Keputusan user 3 Sep malam: jendela buruan dilonggarkan
  untuk token yang sedang bersinyal HOOD (`hoodIntel.umurMaksJamSinyal` 720 jam; bukti
  `jendelaHoodJam`). Syarat lain (likuiditas, volume 1 jam, MCAP) tidak berubah.
- Belum dipakai: `/api/token/<addr>` (snaps 400 titik, ohlcv sering kosong), `/api/graph`,
  `/api/builders` (identitas X pembuat + reputasi), `/api/events` (SSE).

Bug antrean call yang terbongkar saat HOOD masuk (3 Sep 19:00): `kandidat.ts` mengambil
10 call TERTUA tiap siklus tanpa memutar — QuantBabes/CTO dinilai 5× dalam 20 menit walau
sudah TOLAK, sementara 100+ call lain (GMGN, HOOD) tidak pernah dinilai. Kini
(`daftarCallSmartMoneyDetail`): call yang sudah dijadwalkan ulang (tunda) dilewati, yang
sudah REJECTED/RUGGED setelah call-nya dilewati, yang belum dinilai sejak call didahulukan.

### Cara HOOD memberi sinyal (dipelajari 3 Sep 2026 malam dari teks alasan alert mereka)

HOOD menerbitkan peluang historisnya sendiri di tiap alert — inilah yang dipakai:
- **runner**: "1h ▲108% on $25.6k 24h volume · flow credibility 100%" → *Odds 36% touch 2x,
  peak median 1.42x, 24h hold median 0.98x (n=1.412)*. "3rd+ signals measured no added lift".
- **kol lane** (kol-buy / kol-converge): wallet bertag GMGN yang lolos "stats gate" (win %,
  PnL 30 hari); "2 tracked wallets bought inside 30 minutes — the lane's strongest shape" →
  *32% hit 2x, 6% hit 10x, 25% rug ≤60m (n=594)*.
- **launch-momentum**: "first-hour tape in the top 7% of launches: buys > sells at 23m old" →
  *41% hit 2x, 7% hit 10x, tapi 47% rug ≤60m*; "churn shape (vol1/liq ≥2): 45% round-trip".
- **alpha** (sangat early, ≤1 jam, tier C/D): "website + X present (12.1x lift)", "First hour:
  255 buyers · 24% fresh wallets · bot-heavy" → *tier C 14% hit 3x, 6% hit 10x, 47% rug ≤60m*.
- **trader-buy** (KOL bernama, X-verified, registry FOMO): *"measured no edge here (3
  independent tests; these wallets 0/6)"* — sejalan dengan kehati-hatian kita pada copyfomo.
- **coil-breakout**: "5d sideways band broken upward"; sinyal ke-2 setelah 7 hari: "no lift".
- Aturan keluar mereka: *"every fixed hold lost in backtest (24h median 0.98x); take profit
  on the way up"*. Ini cocok dengan hasil uji kita (B TP+30% > A TP+100%).

Uji **varian H** (`hoodIntel.autoUji`, mode AUTO): proposal dari sinyal HOOD jenis
kol-converge/runner/coil-breakout/launch-momentum dengan sinyal ke ≤2 dibuka otomatis sebagai
posisi market; TP +40% jual 50%, +100% jual 30%, sisa moonbag 4× (SL→BEP), SL -30%, time
stop 12 jam bila belum naik 10%. kv `hood_proposal_<id>`, `hood_posisi_<pos>`, varian "H"
di dashboard. alpha/trader-buy/smart-buy/whale-buy tetap masuk antrean penilaian tapi tidak
otomatis. Ukuran edge kita sendiri (tabel `hood_alerts` + riwayat harga HOOD) baru berarti
setelah beberapa hari data.

## Dewan AI belakangan + pembaca narasi (3 Sep 2026 sore)

Ukuran 4 hari: 155 sidang, 0 veto dari 17 lajur normal, posisi yang Dewan setujui vs
tolak sama-sama ~37% menang (PnL −$14,5 vs −$14,9), median tunggu 72 dtk (p90 109),
10× model diistirahatkan. Keputusan user: Dewan keluar dari jalur keputusan
(`dewanAi.diJalurKeputusan=false`; gerbang dewanAi langsung LOLOS `bukti.latar`) dan
menjadi PEMBACA NARASI belakangan:
- `belajar/narasiSosial.ts` — bahan sosial: profil DexScreener (website/X/Telegram), teks
  website (judul, deskripsi, 1500 karakter), jejak akun X dari GMGN (ganti nama, dev
  serial, post dihapus), dan X lewat twitterapi.io bila `narasiSosial.xApiKey` ada (cuitan
  terakhir akun token + pencarian alamat/$SIMBOL: akun unik, % duplikat/spam). Cache 15 mnt.
- `belajar/dewanLatar.ts` — antrean satu-per-satu; sesudah proposal terkirim, dossier +
  bahan narasi (dibungkus `<<<BAHAN … BAHAN>>>` sebagai DATA, bukan perintah) → Dewan
  menjawab `keputusan` + `narasi{kelas ASLI|IKUT_IKUTAN|TIDAK_JELAS|BERBAU_SCAM, meta, alasan}`.
  Hasil: kv `dewan_proposal_<id>` (ikut di `/api/v2/proposals.dewan`) dan pesan Telegram
  yang MEMBALAS pesan proposal (`sendMessage(text, kb, replyTo)`). Bila BERBAU_SCAM dan
  posisi sudah terbuka → peringatan, tetap hanya catatan.
- Kunci X dipasang user sendiri: `node scripts\\pasang-kunci-x.cjs` (SSH ke config server).

## Mode bayangan

- Menjalankan penemuan (upsert token idempoten — aman berbagi DB), **tidak** menulis
  snapshot/status/proposal/posisi.
- Menulis `keputusan` dengan `mode='BAYANGAN'`.
- Dashboard v2 di port 8788 menampilkan perbandingan: keputusan lama vs v2 per token.
- Tukar: `HUNTER_MODE=AKTIF`, port 8787, bot lama dimatikan.

## DAGANG LIVE via GMGN OpenAPI (4 Sep 2026 siang — keputusan user "mulai besok pakai sedikit uang")

Modul: `src2/dagang/gmgnTrade.ts` (klien bertanda tangan), `src2/dagang/eksekutorLive.ts` (cermin),
`src2/dagang/eksekutor.ts` (pembungkus paper+live yang dipakai `posisi.ts`), `src2/db/live.ts` +
migrasi `017_live.sql` (tabel `live_positions`, `live_trades`), skrip `scripts/pasang-gmgn-trade.cjs`.

Cara kerja:
- Paper tetap jalan persis seperti sekarang untuk SEMUA varian. Live = CERMIN: pengisian PERTAMA
  posisi paper dari varian whitelist (`gmgnTrade.varian`, bawaan `["F"]`) di chain whitelist
  (`gmgnTrade.chains`, bawaan `["robinhood"]`) dibeli live dengan ukuran tetap
  `gmgnTrade.modalPerPosisiUsd` (bawaan $10). Setiap jual paper (TP/SL/thesis/rug/manual/darurat)
  dicerminkan sebagai jual live dengan persen saldo yang sama (`input_amount_bps`).
- Auth GMGN: header `X-APIKEY` (kunci API akun DAGANG, terpisah dari kunci data
  `sumberData.gmgnApiKey`), query `timestamp`+`client_id`, header `X-Signature` = Ed25519 atas
  `${subPath}:${query terurut}:${body}:${timestamp}` — diverifikasi identik dengan gmgn-cli 1.6.0.
  Kunci tanda tangan = kunci PERMINTAAN di `config/gmgn-signing.key` (server, chmod 600); kunci
  publiknya diunggah user ke gmgn.ai/ai. Kunci wallet TIDAK pernah ada di sisi kita. Swap butuh
  whitelist IP server (162.243.55.229).
- Endpoint: `POST /v1/trade/swap` (beli: native→token `input_amount` wei/lamport; jual:
  token→native `input_amount_bps`), `GET /v1/trade/query_order` (poll tiap `pollDetik` sampai
  `pollMaksDetik`), `GET /v1/trade/gas_price` (EVM), `GET /v1/trade/quote` (hanya /live_cek),
  `GET /v1/user/info`. Bentuk respons belum baku → parser toleran (`ambil`), mentah disimpan di
  `live_trades.raw_json`; status `TIDAK_PASTI` direkonsiliasi job `live` (60 dtk).
- Alamat "mata uang chain" EVM di GMGN belum pasti (0x000… atau 0xeee…): dicoba otomatis saat
  quote/swap, yang diterima disimpan di kv `live_native_<chain>`.
- Pengaman: saklar `gmgnTrade.aktif` hanya lewat `/live_on` (tombol konfirmasi) dan `/live_off`;
  maks posisi live, maks beli/jam, batas rugi harian (→ jeda beli sampai besok WIB), honeypot /
  pajak jual >15%, likuiditas minimal, jeda 5 mnt bila API ban / 30 mnt bila 401-403; mode
  `konfirmasi` (setiap beli minta tombol, 3 menit); `/live_jual_semua`; job `live` menjual susulan
  bila paper sudah tutup tapi live masih bersisa (maks 3×).
- Perintah Telegram: `/live`, `/live_cek [CA]`, `/live_tes <chain> <CA> <usd>` (uji manual,
  tombol konfirmasi), `/live_on`, `/live_off`, `/live_konfirmasi`, `/live_jual <id|CA> <persen>`,
  `/live_jual_semua`. Dashboard: `/api/v2/live`.
- Yang belum diverifikasi sampai kunci akun dagang terpasang: nama field respons swap/query_order,
  format gas_price, alamat native EVM, dukungan `is_anti_mev` di Robinhood (dimatikan untuk RH/Base).
  Langkah uji: `/live_cek <CA>` → `/live_tes robinhood <CA> 3` → `/live_jual <id> 100` → `/live_on`.

## Varian F3 & W3 untuk LIVE (4 Sep 2026 siang, arahan user "jalankan F dan W")

F dan W paper tetap BEKU. Untuk live, user memilih exit yang saya sarankan dari replay TP
(F: 50/150/5×; W/N: TP1 +75–100%) "diturunkan sekitar 10% dari tertingginya":
- **F3** (`belajar/alertFomo.ts`, saklar `uji.alertFomoLadder`): syarat persis F; TP +45% jual 40%,
  +135% jual 30% (0,5 dari sisa), sisa 30% moonbag sampai 4,5× (+350%); SL 35%; time stop 240 mnt.
- **W3** (`dagang/ujiVarian.ts`, saklar `uji.bandarmologiTp`): syarat persis W; TP +90% jual 50%,
  +200% jual 30% (0,6 dari sisa), sisa 20% sampai 4×; SL 30%; time stop 720 mnt.
Live (`gmgnTrade`): varian `["F3","W3"]`, chain `["robinhood"]` (dana 0,018 ETH ≈ $45 → 3 bagian
$13, sisa ≈ $6 untuk gas), gas tier low (`gasTingkat: "rendah"`; RH low ≈ 1,46 gwei, waktu ±6 dtk
sama dengan average), maks 3 beli/jam, batas rugi harian $20. Fee platform GMGN tidak bisa diatur
per order lewat API (tidak ada parameter fee di /v1/trade/swap); yang bisa ditekan hanya gas &
slippage. Verifikasi 4 Sep: /v1/user/info OK (wallet 0x3a69…7a1b terdaftar di 7 chain),
/v1/trade/gas_price OK, native EVM = 0x000…000. Saklar live dinyalakan user lewat /live_on.

### Uji beli live pertama (4 Sep 2026 14:17 WIB) — bentuk respons terverifikasi
- Swap $3 POOLS di Robinhood: percobaan 1 kena 429 "IP is temporarily banned" (paket gratis, jatah
  per IP), jalur prioritas menahan data GMGN & mengulang 30 dtk kemudian → sukses.
- `query_order` → `data.{status:"confirmed", hash, order_id, report:{input_amount, output_amount,
  input/output_token_decimals, price, price_usd, gas_native, gas_usd, height}}`; `ambil()` kini
  membaca `report`. Gas nyata $0,18 per swap (bukan $0,75–1,5 seperti perkiraan) → migrasi 018:
  `live_trades.gas_usd`, `price_usd`; PnL live = keluar − masuk − Σ gas.
- Semua varian uji selain F, W, F3, W3 dimatikan di config server (arahan user) agar jatah GMGN
  tersisa untuk order live; `strategi.intervalCandleDetik` tetap 45 (user menolak 90).
- Uji jual 14:21: swap `submitted` (hash ada), tetapi poll `query_order` tiap 3 dtk memicu
  RATE_LIMIT_BANNED berulang → hasil TIDAK_PASTI, posisi ditutup "nilai jual tidak diketahui"
  padahal saldo on-chain 0 (terjual). Perbaikan: jeda poll pertama 6 dtk, `pollDetik` 10, tunggu
  `reset_at` saat 429; job `live` melengkapi nilai jual belakangan (`terapkanHasilJual`) dan
  memakai saldo ERC-20 via RPC publik (`saldoTokenEvm`, tanpa jatah GMGN) sebagai bukti.
- Beli W3 $UPTOOMUCH 14:20:12 terputus oleh restart deploy saat menunggu 429 (tak pernah terkirim,
  saldo on-chain 0) → status GAGAL_TERPUTUS; job `live` kini memulihkan/menandai kasus seperti ini.
  PELAJARAN: jangan restart layanan saat ada order live "DIKIRIM/MENUNGGU" (< 3 menit).

## LATENSI PANTAUAN POSISI — temuan 4 Sep 2026 14:40 (mempengaruhi SEMUA hasil paper)

Pertanyaan user "hasil tes F dan W 6 jam terakhir" membuka anomali: F #589 $MEME untung $335 dari
modal $21 padahal F jual semua di +30%. Snapshot harga menunjukkan target +30% disentuh 10:16:22,
tetapi jual baru terlaksana 10:41 (17,6×). Pengukuran 12 jual TP terakhir: terlambat 3–73 menit
(median ±15 mnt); umur `candle_pada_` median 353 dtk, maks 399 dtk. Penyebab: `monitorTick`
menarik candle (GeckoTerminal ≥4 dtk, GMGN ≥3 dtk) dan top-traders DI DALAM loop per posisi →
satu putaran 24–50 posisi memakan 6–10 menit, walau interval 20 dtk. Efek: di pasar naik, PnL
paper MENGGELEMBUNG (jual telat di harga lebih tinggi); di pasar turun, SL telat = rugi lebih
besar. Hasil F +$782/6 jam dan +$1.281 total, W +$169 — sebagian artefak ini, bukan aturan varian.
Perbaikan (engine, bukan aturan varian; F/W tetap beku): candle & penjaga wallet dipindah ke loop
latar `latarCandle` (round-robin, ≥intervalCandleDetik/posisi, cache kv `candle_cache_<pos>`);
`processPosition` hanya membaca cache + harga batch DexScreener → putaran pantauan < 10 dtk
(peringatan log "Pantauan posisi lambat" bila lebih). Live mencerminkan jual paper, jadi latensi
ini juga mengenai live — alasan perbaikan dipasang sebelum sinyal F3/W3 berikutnya.
- Perintah `/uji_tutup` (4 Sep 14:50): menutup semua posisi uji paper lama selain varian
  `gmgnTrade.varian` dan posisi proposal utama (tombol konfirmasi; `posisi.tutupSemuaUji`).
  Dipicu user, bukan skrip — penutupan massal adalah keputusan user.

## Varian F4 — moonbag trailing (arahan user 4 Sep 2026 15:00)

Replay 58 posisi F terhadap snapshot per menit 24 jam (2 artefak harga basi BAWSAQ/BEAVER
dibuang): puncak ≥2× 71%, ≥3× 53%, ≥5× 29%, ≥10× 19%, ≥20× 10%. Per $1 modal (kotor, eksekusi
sempurna): F +30% 1,28 · F3 45/135/4,5× 1,77 · F3 dengan moonbag trailing 35% 2,02 · TP1 lalu 60%
trailing 2,44. Target tetap 4,5× memotong 1 dari 5 token yang menyentuh 10×.
**F4** (`belajar/alertFomo.ts`, saklar `uji.alertFomoTrailing`): sinyal persis F; +43% jual 40%,
+130% jual 30% (0,5 dari sisa), sisa 30% trailing 35% dari puncak, lantai BEP+12%, SL 35%, time
stop 240 mnt. Engine: kv `uji_posisi_<pos>.trailingSetelahTp` — trailing baru aktif setelah N TP
selesai (`posisi.ts`). F3 DIMATIKAN (user: "nanti limit"); live kini `varian: ["F4","W3"]`.
Peringatan jujur yang disampaikan: angka kotor tanpa fee/slippage; trailing 35% di pool tipis bisa
terisi lebih rendah; kalah pada token yang sentuh 4,5× lalu runtuh.
- 15:10: laju data GMGN dikembalikan 0,25 → 0,35/dtk (user: jangan perlambat penemuan/penilaian).
  Interval penemuan 3 mnt, penilaian 60 dtk, feed sinyal GMGN 5 mnt, pantau 20 dtk, candle 45 dtk
  TIDAK pernah diubah hari ini.
- 14:59 beli live pertama dari sinyal (W3 $HOODLIFE $13) ditolak GMGN `GEvmValueLossTooHigh`
  (HTTP 400, kode 40003712): pengaman GMGN saat nilai keluar quote jauh di bawah nilai masuk. Token
  itu vol 1 jam $1,5 jt pada liq $40k (harga berayun keras); quote 3 menit kemudian normal (keluar
  ≈$12–13 untuk $13). Perbaikan: `kirimSwap` mengulang maks 2× dengan jeda 8 dtk untuk error ini,
  lalu menyerah (paper tetap jalan tanpa cermin live). Jual POOLS uji dilengkapi job `live`:
  keluar 0,001156 ETH ≈ $2,90 untuk masuk $3 (rugi ≈ $0,10 + gas).

## Beli live kedua: F4 $CRCL masuk-keluar 47 detik (4 Sep 2026 15:01–15:03) — user: "jelas-jelas rusak kok masih masuk"

Alert Rowdy BELI $CRCL: checklist 3/6, "sudah jual 1× di token ini", 11× sejak beli pertama, MC
$2,1 jt; F4 (= syarat F) tetap masuk; thesis stop "turnover 49×" 9 dtk kemudian. Live: beli $13
(gas $1,75, rute 3 hop dyorswap v3 → uniswap v4) → jual $11,34 (gas $1,19) → PnL −$4,60; gas 23%
dari posisi (POOLS 1 hop hanya $0,18). Perbaikan:
- Pintu masuk dibuat konsisten dengan pintu keluar: F4 menolak bila trader sudah jual di token
  itu, ≥2,5× sejak beli pertama (terlambat), turnover 24 jam ≥ 40× likuiditas, likuiditas < $10k
  (pesan "⚪ F4 lewat …"); W3 menolak turnover ≥ 40×; cermin live menolak turnover ≥ 40×.
- Thesis stop turnover diukur terhadap saat masuk (kv `turnover_masuk_<pos>`): stop bila ≥ 40×
  DAN ≥ 1,5× turnover saat masuk.
- Pra-cek quote sebelum swap live (`gmgnTrade.maksHopRute` 3, `maksRugiQuotePct` 12): rute ≥ 3
  hop atau nilai keluar quote < 88% nilai masuk → tidak dibeli live (pesan "⚪ LIVE lewat …").
- `GEvmValueLossTooHigh` diulang 2× jeda 8 dtk lalu menyerah.
Catatan gas: gas Robinhood bervariasi $0,18–1,75 per swap tergantung rute; pada posisi $13 rute
berbelit tidak layak — karena itu dibatasi hop, bukan diperbesar modal.
- 15:50: quote GMGN memuat `tx.gas_limit`, `amount_in_usd`, `amount_out_usd` → pra-cek live kini
  memakai taksiran gas = gas_limit × harga gas × 0,6 (`gmgnTrade.maksGasPct` 8% dari posisi; TAMC
  limit 2,3 jt ≈ $5 → lewat) dan rugi nilai dari angka USD GMGN sendiri. Label pesan F4/W3 diganti
  "🎯 Sinyal … (pemandu live)" karena user mengira itu tes terpisah: posisi paper F4/W3 adalah otak
  yang menghitung TP/SL/trailing, live hanya mencerminkan jualnya.

## Harga beku pada token tanpa pair DexScreener (4 Sep 2026 15:58, user: "turun 70% kok ga close")

W3 #739 $UPTOOMUCH (0x96e7…, sumber gmgn:pons_v2) tidak punya `pair_address`: DexScreener tidak
mengenalnya, `fetchPairsForTokens` diam-diam tidak mengembalikan apa pun → `price_usd` beku sejak
14:19 (posisi dibuka 14:20 memakai harga itu), bot mengira −1% padahal −70%; SL tak pernah terpicu.
`latarCandle` pun melewati token tanpa pair (candle hanya diambil bila pair ada). Perbaikan:
- `latarCandle` mengambil candle GMGN per ALAMAT token walau tanpa pair; bila harga token lebih tua
  dari 90 dtk, close candle terakhir dijadikan harga (`repos.setTokenPrice`) — SL/TP/thesis memakai
  harga hidup dengan granularitas 45 dtk untuk token seperti ini.
- `bukaPosisiUji`: bila DexScreener tidak punya pair, coba candle GMGN; tanpa sumber harga hidup
  (< 3 mnt) posisi TIDAK dibuka (pesan "⚪ <kode> lewat …: tidak ada sumber harga hidup").
Tidak ada uang live di posisi itu (beli live-nya terputus restart 14:20).

## Bobot rate limit GMGN (tabel paket, 4 Sep 2026 16:15)

Paket gratis = bobot 5/detik; Plus $29/bln (promo, normal $60) = bobot 20/detik. Bobot: market
trending 1, kline 2, trenches 3, hot-searches 3, signal 3; order get 1, quote 2, swap 5,
multi-swap 5, strategy list 1 / cancel 2 / create 5, gas-price 1. Penjelasan 429 saat order walau
data ditahan: gas (1) + quote (2) + swap (5) = 8 dalam 1–2 detik > 5. Perbaikan: jeda 1,1 dtk antar
langkah di `beliLive`/`jualLive` (tiap detik ≤ 5). Rencana bila user beli Plus: kunci data bot
dialihkan ke kunci berbayar (satu kuota), tes BSC/varian dinyalakan lagi.

## Paket Plus & tes hanya BSC (4 Sep 2026 17:15–17:50)

- User beli GMGN Plus (bobot 20/detik, sampai 4 Okt 2026). Kunci data bot = kunci dagang (satu
  kuota); laju data `openapi.gmgn.ai` 0,35 → 2/detik (capacity 3). Setelah itu hanya 1 rate-limit
  GMGN (17:12, lonjakan restart); 56 "fetchOhlcv gagal" dalam 30 mnt adalah GeckoTerminal (gratis)
  → `latarCandle` kini menelan kegagalan Gecko dan jatuh ke kline GMGN.
- User 17:45: "jalankan F, W, dan kucing (K) saja, lainnya dibuang dulu, tes hanya BSC" →
  `uji.chains` (baru; bawaan semua chain) diisi `["bsc"]` di server; varian uji lain dimatikan;
  F4 tetap di Robinhood sebagai pemandu live (ikut `gmgnTrade.chains`, bukan `uji.chains`).
- Batas rugi harian dinonaktifkan untuk trial (`maksRugiHarianUsd` 1000), live F4 saja, $12 × 2.
- MELI (W3 live 15:44–15:52): rug, −$10,15 — harga beku 8 mnt karena tanpa pair DexScreener,
  perbaikan harga cadangan datang 15:58 (terlambat untuk MELI). Live hari ini −$17,75 (3 posisi).

## Varian dibuang (arahan user 4 Sep 2026 18:00: "tidak efektif")

Dihapus kode & datanya: E, G, R, X, Y, Z, Q, V, N, F2, F3, W3, H, A/B/C. Data diarsipkan dulu di
`data/arsip/varian-dibuang-2026-09-04.json.gz` (606 posisi, 1.316 trade, 606 order, 4.428 kv,
tabel wallet_runner/wallet_pemenang/wallet_kualitas/hood_alerts) lalu dihapus dari DB (tabelnya
dibiarkan kosong, tanpa DROP). Modul dihapus: belajar/runner.ts, walletRunner.ts, walletPemenang.ts,
walletFomo.ts, genuineFlow.ts, gelombangKedua.ts; job index.ts: runner, wallet-runner, wallet-fomo,
gelombang-kedua, genuine-flow, wallet-pemenang, hood-intel, hood-wallet (hood-forensik TETAP:
keamanan Robinhood). `activateProposal` kini polos (tanpa cabang G/H/A/B/C); penilaian tanpa
otomatis uji; ujiVarian hanya K & W; alertFomo hanya F & F4 (+ alert 🧲 konfluensi tanpa posisi N);
config: blok runner/walletRunner/walletFomo/gelombang/genuineFlow/walletPemenang dan toggle uji
varian itu dihapus; `ujiEarly.aktif` tetap (saklar jalur C gerbang). Field hoodIntel autoUji/tp/sl
masih ada karena dipakai hoodIntel.ts (dorman). Yang jalan: paper K/W/F di BSC (`uji.chains`),
F4 di Robinhood sebagai pemandu live, live F4 $12 × 2, gas maks 15%.

## Cakupan tes BSC (4 Sep 2026 18:15, user: "bsc pastikan dicek, saya mau trade di bsc")

Bahan sinyal BSC 24 jam: alert copyfomo BELI 29 dari 8 trader (Robinhood 226 dari 23) — F di BSC
tipis, dibatasi basis trader copyfomo (leaderboard 128 trader tanpa info chain; tape fomoscope
hanya Solana); token bernama kucing/anjing 137 (bahan K); konvergensi ≥2 wallet dikenal 35 token,
aktivitas wallet bertag smart/renowned/kol 126 baris/63 token (bahan W); 12 wallet lintas-BSC
hampir tidak aktif (2 baris/24 jam). Perintah baru `/hasil <chain> [jam]`
(`dagang/ringkasUji.ts`) agar user memeriksa hasil per varian sendiri; menandai jendela yang
memuat posisi sebelum 14:45 (terdistorsi latensi). Live BSC belum: butuh BNB di wallet GMGN,
lalu `gmgnTrade.chains` ditambah "bsc" (anti-MEV sudah aktif untuk bsc di eksekutorLive).

## Wallet bagus BSC (arahan user 4 Sep 2026 18:25: "cari wallet bagus bukan bot di BSC")

Sumber: feed GMGN `/v1/user/smartmoney` & `/v1/user/kol` chain bsc (bobot 1; 100 trade masing-
masing → wallet unik), pembeli awal token BSC kita yang naik ≥3× (7 hari, wallet_play), dan
"pemenang nyata" (realized ≥ $1k pada ≥2 token BSC di data kita — hanya 2). Fomo tidak berguna
untuk BSC (leaderboard tanpa chain, tape Solana); Moby fokus Solana. Penilaian per wallet dengan
`/v1/user/wallet_stats` 30d (bobot 3): bot bila > 30 tx/hari, wajib ≥10 beli & ≥5 jual
(pernah mencairkan), realized ≥ $500, tanpa tag bot/sniper/bundler/rat; KLUSTER SAMARAN = ≥3 token
sama dimasuki dalam 90 dtk → hanya wallet utama (realized tertinggi) yang disimpan. Hasil: 133
dinilai → 89 bot, 9 samaran, 31 realized kecil → **17 lolos** (7 inti ≤15 tx/hari & realized ≥$1k,
10 percobaan), disimpan/di-relabel di wallet_watch chain bsc `smart-bsc inti|percobaan (...)`,
aktif → bahan varian W di BSC. Skrip: /root/cari-wallet-bsc*.cjs, nilai-wallet-bsc2.cjs;
hasil /root/bsc-wallet-lolos.json. Catatan: "smart money" GMGN di BSC 2/3-nya bot frekuensi tinggi;
0xe408… (realized $330k/30h, tag top_holder) perlu dicurigai insider — ikut dipantau, bukan ditiru buta.

## Job `wallet-smart` (4 Sep 2026 19:20, user: "wallet segitu terlalu sedikit, harus ditambah")

`belajar/walletSmart.ts`, tiap `walletSmart.intervalMenit` (120) untuk `walletSmart.chains` (bsc):
kandidat dari feed GMGN smartmoney & KOL (200 trade), top trader token yang naik ≥3× dalam 3 hari
(maks 12 token/jalan, sekali per token), pemenang nyata data kita; saring `wallet_stats` 30d
(bot > 30 tx/hari, ≥10 beli & ≥5 jual, realized ≥ $500, tanpa tag buruk), kluster samaran (≥3 token
sama dalam 90 dtk → wallet utama saja), tier inti (≤15 tx/hari & realized ≥ $1k) / percobaan →
`wallet_watch` label `smart-<chain> …`, dinilai ulang ≥7 hari (kv `smart_dinilai_*`). Ringkasan ke
Telegram bila ada wallet baru. Bobot GMGN per jalan ≈ 2 + 12×5 + 100×3 = 362 (Plus 20/detik, aman).
Live 4 Sep 18:22 & 19:13: dua sinyal F4 (18932, VenusCoin) dilewati pra-cek — 18932 taksiran gas
≈18% pada gas 1,46 gwei (batas 15%), VenusCoin rute 3 hop (gas hanya 6%) → aturan hop dihapus
(`maksHopRute` 9), cukup taksiran gas; alasan "LIVE lewat" kini juga ditulis ke log.
- 19:45 (user: "wallet pemenang dari narasi/proyek bagus harus dianalisa … asal bukan scam/bot;
  fokus BSC"): sumber `pemenang-proyek` di walletSmart — proyek bagus = puncak MCAP ≥ $500k, masih
  ≥ 40% puncak (bukan pump-dump), liq ≥ $30k, holder ≥ 300, umur ≥ 12 jam (maks 10 proyek/jalan,
  sekali per token); top trader untung terealisasi ≥ $1k yang masuk ≤ 6 jam sejak pair dibuat =
  pemenang; menang di ≥2 proyek → prioritas penilaian & tier inti; narasi proyek (categoriesFor)
  dicatat di label ("menang di $CZ (bnb, +$12k)"). Perintah `/wallet <chain>` menampilkan daftar.
  Live: 1 posisi × $20, gas maks 25% (user: "gapapa gas agak mahal, kita mau test").

## Tick harga glitch = TP khayalan (4 Sep 2026 23:20) & saldo live

Audit W di BSC 17:50–23:15: 4 "kemenangan" (218 +$122, Stonks +$274, bMEME +$77, 扶桑 +$78 = $551)
terjual 5–15× hanya 5–120 dtk setelah beli; candle GMGN & snapshot tidak pernah menyentuh harga itu
(Stonks bahkan liq −$5, pair sampah). Satu tick DexScreener dari pool tipis (gmgn:flap / sinyal GMGN)
memicu semua rung TP sekaligus di harga khayalan. Tanpa 4 itu: W 14 posisi 4 menang −$53, K −$13,5,
F +$8, proposal −$1,3 → BSC bersih ≈ −$60. Perbaikan engine (`posisi.ts`): KONFIRMASI DUA TICK —
TP/SL/rug-harga dari tick mentah hanya bila tick sebelumnya (≤90 dtk) juga memenuhi atau candle
penutupan mengonfirmasi; harga jual TP = tick terendah dari dua tick. Perintah `/posisi_batal <id…>`
(repos.batalkanPosisi) untuk mengeluarkan posisi glitch dari statistik (825 833 839 842).
Live: Magatard F4 $20 → SL −56% (−$12,16; jual live di harga nyata setelah dump cepat); RETIRE &
CHROME gagal `GEvmInsufficientFunds` (saldo $18 < $20) → `beliLive` kini cek saldo via RPC, sisakan
$2,5 gas, kecilkan ukuran, lewati < $8. Live 4 Sep total −$29,91 (4 posisi).

## Jalur sinyal ke akun kedua & live dimatikan (4 Sep 2026 23:45, user: "aku manual dulu")

User menilai eksekusi otomatis kacau (live 4 Sep −$29,91) dan mengambil posisi manual dulu. Live
otomatis dimatikan (`gmgnTrade.aktif=false`). Kartu sinyal varian `telegram.varianSinyal` (W, F, F4)
dikirim ke chat kedua `telegram.chatIdSinyal` (akun @globalsquad) lewat `events.notifySinyal`:
pembukaan (CA, harga masuk, MCAP, liq, umur, holder, rencana TP/SL, alasan, tautan GMGN, #id),
TP tercapai, dan penutupan (alasan + PnL paper). Pemasangan: `/kode_sinyal` di chat utama → kode
6 digit 10 menit → dari akun kedua kirim `/pasang_sinyal <kode>` (`sendMessageKe`, teks polos).
Chat kedua tidak bisa menjalankan perintah. W hanya BSC (`uji.chains`), F & F4 mengikuti alert
copyfomo (F semua chain uji = BSC, F4 Robinhood).

## Trader copyfomo baru diuji terpisah: Fb / F4b (5 Sep 2026 13:15)

User: trader tambahan (halaman belakang leaderboard, pengikut lebih sedikit) harus diuji dulu agar
tidak mengganggu F4 yang sudah bagus. kv `trader_inti` = 29 handle yang alert pertamanya < 5 Sep
12:55 WIB (batch penambahan). Alert dari handle di luar itu → varian **Fb**/**F4b** (aturan persis
F/F4; `belajar/alertFomo.ts` sufiksTrader), statistik terpisah di `/hasil`, TIDAK masuk kartu sinyal
(`telegram.varianSinyal` tetap W/F/F4) maupun live (`gmgnTrade.varian`). Perintah `/trader [jam]`
(`dagang/ringkasUji.ts ringkasTrader`): papan skor per handle (★ inti / ☆ baru) — dasar mencabut
alert trader yang jelek. Penambahan alert: `/root/fomo-alert2.cjs` (bot copyfomo kini mengirim
pesan baru tiap navigasi → selalu baca pesan terakhir; leaderboard dijalani `lb:<hal>:7d`).

## Varian F5 — alert copyfomo BSC token matang (5 Sep 2026 13:35, user: "kita butuh BSC")

Diagnosis: 24 alert BELI BSC/12 jam dari 7 trader, hanya 2 lolos F (20 umur > 48 jam, 15 MCAP >
$3 jt) — trader yang sama di BSC membeli token matang. **F5** (`belajar/alertFomo.ts`, saklar
`uji.alertFomoBsc`): chain bsc, alert di LUAR batas F (umur > 48 jam atau MC > $3 jt) tetapi umur ≤
`alertFomoBscUmurMaksJam` (168) & MC ≤ `alertFomoBscMcapMaksUsd` ($20 jt); saringan F4 (belum jual,
< 2,5×, turnover < 40×, liq ≥ $10k); exit F4 (+43%/40%, +130%/30%, trailing 35% setelah 2 TP), time
stop 12 jam. Paper saja; kartu sinyal ikut (`varianSinyal` W/F/F4/F5); trader baru → F5b.
`uji.maksPosisiUji` 30 → 40 (varian bertambah). Kuota GMGN: paper hanya memakai kline (bobot 2)
per posisi/45 dtk + token info saat buka; 40 posisi ≈ 2 bobot/dtk dari 20.

## Varian FW — wallet trader Fomo dipantau langsung di chain (5 Sep 2026 14:15)

User: alert copyfomo bagus tapi telat (ukur: FartmanSacks $ROBINVAULT tx 12:19:49, alert 12:21:27 =
98 dtk); ingin lebih cepat & tidak dicampur ke W ("W bercampur wallet busuk").
- `belajar/walletFomoTrader.ts` (5 mnt): alert BELI PERTAMA copyfomo (≥ $500, EVM) dicocokkan ke top
  trader GMGN token itu (start_holding_at ±15 mnt, buy_volume_cur 0,5–2× ukuran alert, tanpa tag
  bot/sniper/bundler/wash/rat; dua kandidat sama pas = ambigu, lewati) → tabel `fomo_wallet`
  (handle, chain, wallet, hits, bukti). Terpercaya: hits ≥ 2 token berbeda, atau 1 bukti rasio
  0,85–1,15 & ≤ 3 mnt.
- `belajar/pantauWalletFomo.ts` (5 dtk): `eth_getLogs` Transfer dengan topik `to` = wallet
  terpercaya (RPC publik Robinhood/BSC, tanpa jatah GMGN), maks 40 blok/tick; abaikan WBNB/stable/
  perantara; verifikasi `tx.from` = wallet (beli aktif); harga & data token DexScreener; saringan
  umur ≤ 7 hari, MCAP ≤ $20 jt, liq ≥ $10k, turnover < 40×, beli ≥ $500 → posisi paper **FW**
  (exit F4, time stop 4 jam RH / 12 jam BSC). Tabel `fomo_wallet_tx` mencatat waktu deteksi;
  alert copyfomo yang datang belakangan untuk handle+token sama mengisi `alert_pada` → keunggulan
  detik (`/fomowallet`). Migrasi 019. Config `fomoWallet`. Kartu sinyal: "FW" ditambahkan ke
  `telegram.varianSinyal`.

### Koreksi aturan FW setelah verifikasi on-chain (5 Sep 2026 14:45)
Verifikasi 8 kandidat lewat RPC Robinhood (pencarian biner blok ↔ waktu, eth_getLogs ±25 mnt):
`start_holding_at` GMGN = waktu blok persis (selisih 0 dtk). Kandidat aturan lama (rasio 0,5–2×,
±15 mnt) ternyata **pengikut**: beli 37–840 dtk SETELAH alert. Trader asli beli 2–132 dtk SEBELUM
alert dan hampir selalu lewat relayer aplikasi Fomo (tx.from ≠ wallet, `buy_volume_cur` GMGN = 0,
tag `fomo`). Aturan baru: dt = alert − tx ∈ [−2 dtk, 3 mnt]; rasio hanya penguat bila volume ada;
tanpa rasio → kandidat paling awal (dua kandidat berselisih < 3 dtk = ambigu); terpercaya = hits ≥ 2
ATAU 1 bukti dengan tag `fomo`. Pemantau chain menerima transfer masuk apa pun ≥ minBeliUsd (bukan
hanya swap dari wallet sendiri). Alert yang datang setelah deteksi FW menambah bukti; alert yang
datang SEBELUM deteksi (≥ 30 dtk) = strike pengikut, 2 strike → wallet tidak dipantau.
RPC: BSC dataseed/publicnode/defibit menolak eth_getLogs tanpa filter address ("limit exceeded") →
`bsc.drpc.org` dipakai lebih dulu; Robinhood hanya `rpc.mainnet.chain.robinhood.com` (kena "Too Many
Requests" bila burst; watcher 3 dtk/150 blok aman). Blockscout Robinhood (robinhoodchain.blockscout.com)
memblokir klien non-browser (403) dari server maupun laptop.
Keunggulan waktu terukur: alert copyfomo tertinggal 2–132 dtk dari blok (median ≈ 20 dtk); FW hanya
lebih cepat sebesar itu dikurangi ≈ 3–6 dtk (tick + RPC).

### FW: transfer masuk ≠ beli — verifikasi struk transaksi (5 Sep 2026 16:00)
User: "penerima token belum tentu dia beli; kalau dikirimi token scam terus kita ikutan beli, hancur."
Bedah 23 deteksi pertama: 20 airdrop massal (Multicall3 0xca11bde0, 100+ penerima, token bernama saham
palsu) dan alokasi peluncuran ($TANUKI/$QUOTA: pabrik 0x7ed598bc mencetak 28,6% suplai ke kontrak
0x267444d0 lalu likuiditas V4 — bukan beli), 0 pembelian. Kandidat "volume 0 + tag fomo" ternyata
kontrak/alokasi, bukan trader → aturan penemuan kembali ke volume beli GMGN > 0, rasio 0,5–2×, dt
0–3 mnt SEBELUM alert, lalu tx-nya dicari di chain (blokPada biner + eth_getLogs address+topik) dan
diverifikasi. `verifikasiBeli` (belajar/pantauWalletFomo.ts): status tx ok; ada event Swap V2/V3/V4;
token masuk bersih ke wallet dari pool/router swap; penerima token dalam tx ≤ maksPenerima (3);
DIBAYAR wallet itu sendiri (tx.from = wallet, atau UserOperationEvent 4337 sender = wallet, atau
token quote tepercaya keluar dari wallet). Ukuran = ETH value + quote keluar. Contoh beli asli
FartmanSacks $ROBINVAULT: from = wallet, value 4 ETH → router 0x65050a9b (fee 1% ke 0xe5e702641e) →
V4 PoolManager 0x8366a39c → token ke wallet; alert copyfomo 98 dtk kemudian. Migrasi 020 (payer,
verifikasi, harga_efektif). Harga masuk paper FW = max(DexScreener, harga efektif trader ×
(1 + ΔX/X)) — studi 20 kasus: candle 1 mnt saat trader beli median +45%, +1 mnt tinggi +109%, +2 mnt
+198% → kecepatan menentukan; pengikut copyfomo (60–100 dtk kemudian) beli ~2× harga.
RPC: Robinhood hanya endpoint publik (dibatasi, 429 saat burst, TANPA WebSocket; penyedia berbayar:
Alchemy `robinhood-mainnet.g.alchemy.com/v2/<key>`, QuickNode, dRPC, Dwellir — override lewat
`fomoWallet.rpc.robinhood`). BSC: drpc HTTP (batas publik 120k CU/mnt ≈ 100 req/dtk, minimum
50k CU/mnt ≈ 40 req/dtk) + WebSocket publicnode `wss://bsc-rpc.publicnode.com` (uji: 40 event/120 ms;
`fomoWallet.wss`). Beban watcher ≈ 0,7 req/dtk per chain (2 panggilan / 3 dtk + struk saat ada
transfer). Blockscout Robinhood memblokir klien non-browser (403).

### FW: latensi terukur (5 Sep 2026 16:50)
Robinhood RPC publik: tiap panggilan ≈ 35–40 ms; rantai verifikasi (tx + struk + decimals + DexScreener)
≈ 200 ms; waktu blok RH ≈ 0,1 dtk. Scheduler umum berdetak 5 dtk → pemantau FW dipindah ke putaran
sendiri (`mulaiPantauWalletFomo`, tick 2 dtk); kursor tertinggal 1–2 dtk (≈ 14 blok). BSC: WebSocket
publicnode (deteksi ≈ waktu blok 0,45 dtk) + polling 48.club/NodeReal 17–28 ms. Jeda setelah 429 RPC
diturunkan 30 → 3 dtk (pencocokan wallet memakai RPC RH yang sama; pencarian biner diberi jeda 300 ms).
Total deteksi → posisi paper ≈ 0,5–2,5 dtk setelah blok trader, vs alert copyfomo 2–132 dtk (median ≈ 20).
Batch "get alerts" copyfomo dihentikan atas permintaan user (FloodWait Telegram 1900 dtk; 36 trader aktif).

### Uji pembanding FW vs alert copyfomo — hasil cek mundur 14 jam (5 Sep 2026 17:40 WIB)
`/fw_banding [jam]` (DB) dan `npx tsx src2/alat/banding-fw.ts <jam>` (chain; JANGAN sering — skrip ini
membuat RPC publik Robinhood memblokir IP server sementara: balasan HTML "<!DOCTYPE", 429).
107 alert dari 6 trader (8 wallet): tx beli ditemukan 29, semua lolos verifikasi, 18 ukurannya 70–140%
dari ukuran alert. **Alert copyfomo datang median +8 dtk setelah blok beli** (min −46, maks +176):
wallet aplikasi Robinhood FartmanSacks 0x7f6e4e… +1…+8 dtk (ukuran 97–101% = identifikasi tepat);
frankdegods 0x01b883… +3…+14 dtk; Binkieee $LIGER +42; Quanterty BSC +35; FartmanSacks EOA 0xd85a5a…
$SLINK +64. Alert ulang untuk beli yang sama datang +18…+176 dtk. ~40% alert tidak cocok dengan wallet
mana pun yang kita kenal (frankdegods/Binkieee/ogle punya wallet lain). Kesimpulan: keunggulan waktu FW
biasanya hanya beberapa detik (median ≈ 8 − 1,5), kadang 30–100 dtk; cakupan wallet = kelemahan utama.
Tinjauan silang (3 agen) menemukan & memperbaiki: pemasangan alert↔deteksi harus terdekat, sekali pakai,
hanya yang lolos verifikasi, per wallet (bukan per handle); guard timestamp blok 0; keunggulan per kasus.

## Varian FF — "sinyal pertama yang datang" (5 Sep 2026 18:10 WIB)
User: "paper ambil posisi dari sinyal yang lebih dulu masuk; kalau fomo duluan ya fomo, kalau sistemmu
duluan ya itu; sinyal kedua untuk token yang sama diabaikan." `belajar/firstSignal.ts` → `bukaPosisiFF`:
satu posisi per token (kv `uji_FF_<tokenId>`), dipanggil dari (a) `pantauWalletFomo.bukaFW` setelah
beli terverifikasi & saringan FW lolos (jalur "FW", hanya trader inti bila kv `trader_inti` terisi;
harga masuk = perkiraan harga pool sesudah beli trader), dan (b) blok F4 di `alertFomo.ts` untuk alert
trader inti yang lolos saringan F4 (jalur "alert"). Sinyal kedua dicatat di kv `ff_kedua_<tokenId>`
(siapa kalah cepat, berapa detik) untuk laporan. Exit persis F4; time stop 4 jam RH / 12 jam BSC.
F4 dan FW tidak diubah (pembanding). "FF" ditambahkan ke `telegram.varianSinyal`.
RPC berkunci (Alchemy dst.) dipasang user lewat `scripts/pasang-rpc-fw.cjs` (chain, URL HTTPS, WSS
opsional) → `fomoWallet.rpc[chain]` (RPC publik tetap cadangan) & `fomoWallet.wss[chain]`; kunci tidak
lewat chat.
Tinjauan silang FF (3 agen, 5 Sep 18:30) → diperbaiki: kunci per token dilepas dengan `kvDel` bila
pembukaan gagal/melempar (kvSet "" tidak melepas: kvGet mengembalikan ""); `ff_asal` ditulis hanya
setelah posisi ada; pemanggil F4/F5/FW tidak menunggu FF (fire-and-forget) agar waktu masuk pembanding
tidak bergeser; jalur alert BSC lewat blok F5 ikut memanggil FF; saklar `uji.firstSignal`; "slot penuh"
hanya ke log. Catatan reviewer yang diterima apa adanya: FF menambah satu slot candle per token kembar
(beban pantau), dan asal-sinyal (`ff_asal`/`ff_kedua`) belum punya konsumen laporan (ambil via SQL).

## Penjaga harga — umpan DexScreener rusak tidak boleh memicu jual (5 Sep 2026 19:15 WIB)
Kasus $SAYSLOP (posisi FW #1078, dibatalkan): DexScreener melaporkan 5e-24 (dari 0,0018) sementara
likuiditas tetap $1,7 jt; pemantau mengira rug −100% dan menjual 44 dtk kemudian. User: "tidak boleh
terjadi saat live". Tiga lapis:
1. `repos.saringLonjakanHarga` (di dalam `upsertToken`, jadi semua jalur upsert): harga baru yang
   melonjak > 3× dari harga ≤ 10 mnt sebelumnya ditahan (kv `harga_ragu_<id>`), harga lama
   dipertahankan; diterima sendiri bila bertahan ≥ 3 pembacaan selama ≥ 90 dtk.
2. `posisi.monitorTick` 1b: token posisi terbuka yang ragu dicek ke candle 1 mnt GMGN (tanpa cache):
   setuju dengan harga baru → dipakai; setuju dengan harga lama → DexScreener ditolak 3 mnt (notif
   sekali/30 mnt), diperiksa lagi; tidak setuju keduanya → pakai harga GMGN.
3. `processPosition`: rug-by-price (−90%) hanya bila likuiditas juga turun < 60% dari saat masuk —
   harga hancur dengan likuiditas utuh = umpan rusak, bukan rug.
Biaya: gerakan nyata > 3× dalam 20 dtk dieksekusi paling lambat 1–2 mnt kemudian (konfirmasi GMGN);
FW menolak buka posisi bila harga beli trader vs DexScreener berbeda > 10×.
Revisi v2 setelah tinjauan silang pertama (5 Sep 19:45): penerimaan otomatis setelah 90 dtk HANYA untuk
token tanpa posisi terbuka; token berposisi hanya lolos lewat KOROBORASI LIKUIDITAS (turun: liq < 0,6×;
naik: liq > 1,3× — pool produk-konstan, likuiditas ≈ akar rasio harga) atau konfirmasi candle GMGN
(`dagang/penjagaHarga.ts`, hanya candle yang tumpang tindih periode ragu; penolakan GMGN lengket —
`ditolakOleh`, dicek ulang tiap 3 mnt, tidak pernah diterima sendiri). `bukaPosisiUji`/FW menolak
membuka token yang masih ragu (last_updated_at ikut naik saat harga ditahan, jadi uji kesegaran saja
tidak cukup). Isi paper untuk RUG/THESIS_STOP saat ragu turun = min(harga lama, harga ditahan) agar
rugi pembanding tidak dikecilkan. Penyelesai dibatasi 8 dtk per tick pantau.
Revisi v3 (5 Sep 20:20, user: "kalau memang naik 3× harus langsung, jangan nunggu 2 menit"): penyelesai
mencari kebenaran DALAM TICK YANG SAMA, berurutan: (1) harga transaksi terakhir GMGN tanpa cache,
(2) candle 1 mnt GMGN tanpa cache, (3) harga pool LANGSUNG DARI CHAIN (`hargaPoolOnChain`: V2 getReserves,
V3 slot0, Uniswap V4 extsload slot keccak256(poolId‖6) di PoolManager — keccak256 mandiri
`util/keccak.ts` dengan uji vektor; quote ETH asli/stable/saham tokenized (harga quote dari GMGN)).
Uji 5 Sep 20:25: CRIME/CHROME/BAWSAQ Robinhood (V4) harga chain 0,91–0,99× harga DB, 190–430 ms.
Pump nyata biasanya sudah diterima lapisan DB lewat koroborasi likuiditas tanpa menunggu sumber apa pun.
Revisi v3 (5 Sep 20:50, tinjauan silang kedua): pertahanan dipindah ke TITIK KONSUMSI — `lastLook`
(`dagang/penjagaHarga.ts`) sesaat sebelum SL, tiap TP, SISA, rug-harga, dan HARGA MASUK `bukaPosisiUji`
(semua varian, termasuk pemandu live F4): harga pemicu vs harga independen tercepat (pool on-chain →
harga transaksi terakhir GMGN → candle; cache 5 dtk); bertentangan > 2× → eksekusi dibatalkan tick
ini, harga independen dipakai, DexScreener ditandai ragu, kunci uji token dilepas. Rug likuiditas juga
dua tick (tick sebelumnya < 0,3× puncak). Koroborasi likuiditas harus sebanding (akar rasio harga,
toleransi 3×). Token berposisi dijaga tanpa peduli umur baris (restart > 10 mnt). Penolakan sumber
tetap mengadopsi harga sumber bila bergeser > 15%. THESIS_STOP diisi di harga tepercaya.
Revisi v4 (5 Sep 21:40, tinjauan silang ketiga): pantau posisi membaca DexScreener TANPA cache (cache
20 dtk membuat "dua tick" membaca payload yang sama); thesis stop berbasis likuiditas (turnover, liq
< 0,5× puncak) dan status RUGGED juga dua tick; semua thesis/time stop lewat lastLook; puncak
likuiditas = nilai tertinggi KEDUA sejak masuk, maks 5× likuiditas masuk; puncak trailing hanya dari
candle/tick terkonfirmasi; lastLook berarah (SL: nyata ≤ SL·1,05; TP: nyata ≥ target·0,95; SISA:
nilai nyata < $1; rug harga: nyata < 0,2× masuk) dan isi TP di harga nyata; harga masuk memakai harga
pool on-chain bila DexScreener tertinggal > 2× (bukan menolak); ethCall membedakan revert vs gangguan
RPC dan decimals/meta pool tidak di-cache saat gagal; pool on-chain yang beda > 10× dari DB & GMGN
dibuang; jaring terakhir di cermin live (`cerminJualPaper`): jual live SL/TP/RUG/THESIS/SISA batal bila
harga DB bertentangan > 2× dengan sumber independen. Belum ditangani: pair_address mengikuti pilihan
DexScreener (pool on-chain membaca pool yang sama) — dipagari oleh pembanding GMGN.
Revisi v4.1 (5 Sep 22:10): bug pembaca V4 untuk token = currency1 dengan quote 6 desimal (USDG): eksponen
harus 10^(dT−dQ) di kedua cabang ($pons terbaca 6,7e-29). Pencilan pool > 10× dari DB kini hanya dipakai
bila GMGN membenarkan; GMGN ≈ DB atau tak menjawab → pool dibuang (tidak pernah ditulis ke DB).
Uji 22:10: 8 pool RH/BSC (V4, V2/V3, flap.sh) terbaca 0,92–1,07× DexScreener. Bukti kerja: $金铲铲 W —
DexScreener 0,0000169 vs pool 0,0000045 → masuk di harga pool; 20 mnt kemudian DexScreener ikut 0,0000045.

## Jaring pengaman kedua: order kondisi di server GMGN (5 Sep 2026 22:45 WIB)
User: "pasang lah jaringan pengaman kedua". Tiap beli live (`eksekutorLive.beliLiveInti`) menempelkan
`condition_orders` ke swap GMGN (`sell_ratio_type: hold_amount`): `loss_stop` 100% pada SL rencana +
`gmgnTrade.pengamanServer.slTambahanPct` (35 → 40%: bot yang hidup bertindak dulu di 35%) dan
`profit_stop_trace` 100% setelah +maks(TP terakhir, trailingSetelahPct 130) dengan drawdown 35%.
TP bertahap tetap bot (kehilangan sebagian profit tidak menghancurkan modal). Setelah beli, id order
strategi dicari lewat `GET /v1/trade/strategy/orders?group_tag=STMix` (wajib group_tag) dan disimpan di
kv `gmgn_pengaman_<lp>`; saat posisi live selesai dijual bot → `POST /v1/trade/strategy/cancel`;
`liveTick` memeriksa order yang sudah mengeksekusi di server → cocokkan saldo on-chain → tutup posisi
live (PnL dari `order_statistic` bila ada). Spesifikasi dari gmgn-cli 1.6.0 (`StrategyConditionOrder`,
bobot create 5/list 1/cancel 2). Belum teruji dengan beli sungguhan (live mati) — uji pertama: beli
kecil lewat perintah uji live, lalu periksa order muncul di GMGN.

## Live F4 pertama: $Ponsan — pelajaran & perbaikan (6 Sep 2026 00:40 WIB)
Alert 17:16:33Z → paper F4 masuk di harga DexScreener 0,000424; beli live $20 terisi 0,000829 (+96%,
token terbang sejak alert). 17:17:35Z harga dip ke ≈0,0005 (−40% dari beli live) → order cadangan GMGN
(loss_stop −40%) menjual 100% ≈ $12,6 (−$7,4). Token lalu naik ke 0,00166; paper F4 mencetak +$15 dan dua
jual live TP gagal "GEvmInsufficientTokenBalance". Perbaikan:
1. `bukaPosisiUji`: harga masuk paper = harga pool on-chain saat itu (semua varian); kv
   `harga_sinyal_<pos>` {sinyal DexScreener, masuk, sumber}.
2. Anti-kejar live (`gmgnTrade.antiKejarPct` 40): quote `token_out_usd_price` > sinyal × 1,4 → beli live
   dilewati ("sudah terbang"); lebih rendah dari sinyal tetap dibeli.
3. Exit live dipegang GMGN penuh, relatif harga beli LIVE: profit_stop tiap TP rencana (hold_amount),
   profit_stop_trace sisa setelah TP terakhir (drawdown 35), loss_stop di SL rencana. Cermin bot
   melewati SL/TP/SISA bila order pengaman tercatat; thesis stop/rug/manual tetap (cek saldo dulu).
4. Rekonsiliasi on-chain (`rekonsiliasiPosisiLive`, tiap liveTick & sebelum jual): saldo token < dibeli ×
   sisa → cari tx keluar token dari wallet, nilai = selisih saldo native sebelum/sesudah blok tx →
   catat trade SELL "PENGAMAN_GMGN", perbarui sisa/usd_out, tutup posisi bila saldo 0 (GMGN tidak
   menampilkan order tertutup: `strategy/orders` hanya yang open).
Alat: `src2/alat/backtest-sl.ts` (SL35 vs tanpa SL, candle 1 mnt GMGN).

### Live tanpa SL: paper Stop-loss tidak lagi "disusul" (6 Sep 2026, $ROI live #8)
Kasus: $ROI ambruk −97% nyata 4 menit setelah beli live (dump ±25% supply ke pool ROI/SPY);
DexScreener tertinggal 19× terlalu tinggi; paper SL 19:47Z; liveTick langkah 2 ("SUSUL paper CLOSED",
paper tutup >3 mnt) menjual live 100% di dasar → $0,57, PnL −$20,63; token lalu naik 6×.
Selama `gmgnTrade.pengamanServer.tanpaSl` aktif, paper yang tutup karena "Stop-loss" tidak lagi
memicu SUSUL (itu SL yang telat 3 menit). Live tetap dipegang order TP/trailing GMGN; bot menjual hanya
lewat `alasanJagaLiveTanpaSl`: umur live ≥ `timeStopMenit` rencana (kv `uji_posisi_<pos>`, bawaan
240 mnt / BSC 720) atau likuiditas DexScreener < 20% dari saat masuk live (kv `live_liq_masuk_<lp>`,
dua bacaan tick 60 dtk). Paper tutup karena TP selesai/thesis/rug/waktu/manual tetap disusul seperti
semula. Catatan: blok Robinhood ≈ 0,1 dtk.

### Anti-kejar live: acuan = harga beli trader bila lebih tinggi dari DexScreener (6 Sep 2026)
$WARCAT/$DUST: DexScreener saat sinyal masih harga sebelum beli trader (tertinggal 30–80%) → live
dilewati "+78%/+99%" padahal dari harga beli trader hanya +24%/+42%. `bukaPosisiUji` menerima
`hargaTrader` (copyfomo, dipasok alertFomo untuk F4/F5; diterima bila 0,2–5× DexScreener) dan menulis
kv `harga_sinyal_<pos>` = {sinyal: max(DexScreener, trader), dex, trader, masuk, sumber}. Pesan
"LIVE lewat" menyebut acuannya. Batas `antiKejarPct` 40 tidak berubah.
