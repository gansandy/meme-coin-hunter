# Keterkaitan dompet di runner awsnum & noid — adakah sinyal SEBELUM call?

Riset 25 Sep 2026 ±02:35–02:50 WIB (baca-saja). Data mentah & ringkasan angka: `keterkaitan-awsnum-noid.json`.
Sumber: DB server `uji_kertas` (grup `awsnum`, `wa_noin`), `token_snapshots`, `dt_tape`, `cepat_deteksi`; GMGN web
(fetch same-origin, tab terpisah: `token_traders` top-100 profit, `token_holders` top-100, `mutil_window_token_info`
→ creator & `dev.fund_from`, `dev_created_tokens`, `token_candles` 5m; 200 request); Bitquery MCP 4 panggilan
(`trader_profile` 11 dompet, `solana_transfers_in` 3 dompet). Tabel `pump_pembeli` & `dompet_skor` masih **kosong** (0 baris).

## Ringkasan jujur (baca ini dulu)

1. **Tidak ditemukan dompet, funder, atau creator yang berulang membeli sebelum call di runner lebih sering dari
   kebetulan.** Dompet pra-call yang muncul di ≥ 2 dari 24 runner dan 0 dari 20 kontrol: 11 — harapan acak ≈ 15.
   Semua yang dicek di Bitquery adalah bot penyemprot (18–484 token berbeda per 24 jam, win rate 10–47 %).
2. **"Pembeli sebelum call" awsnum = peluncuran itu sendiri.** Call awsnum datang saat token berumur **median ±2–3 menit**
   (runner maupun non-runner). Yang membeli sebelum call adalah dev, dev_team/bundler, dan sniper peluncuran. Mereka
   ada di SEMUA token, runner ataupun bukan. Tidak ada jendela "insider tahu call" yang bisa dipisahkan dari
   aktivitas peluncuran biasa.
3. **noid (WA) mengikuti di belakang awsnum, bukan mendahului.** 10 dari 13 CA noid sudah dipanggil awsnum lebih
   dulu. Jedanya 2–235 menit (median ±17 mnt), dan MC saat noid memanggil biasanya lebih tinggi (mis. SI: awsnum $12K →
   noid $66K). Jadi untuk noid, **sinyal lebih awalnya adalah awsnum**, bukan dompet tertentu.
4. Ada dua **hipotesis lemah** (belum layak jadi aturan, sesuai "jangan tambah aturan dulu"):
   (a) creator yang sudah banyak meluncurkan token (≥ 10) lebih sering ada di runner: 12/24 vs 5/20 kontrol, p ≈ 0,08;
   (b) non-runner sering sudah memuncak SEBELUM call: puncak lilin 5m sebelum call pada 13/20 kontrol, dan tidak ada
   di runner. Kedua hipotesis ini perlu diuji pada semua ±450 call dengan data yang tidak bias.

## 1. Statistik per sumber (uji_kertas, 24 Sep 02:45 – 25 Sep 02:35 WIB, semua Solana)

| sumber | call | dinilai | runner ≥ 3× | ≥ 2× | ≥ 10× | median puncak | median MC call | MC runner |
|---|---|---|---|---|---|---|---|---|
| awsnum (@awsnumsignal, bot `awsgmgnsignalbot`) | 634 | 449 | **73 (16,3 %)** | 32,1 % | 3,8 % | 1,53× | $17,7K | $15,9K |
| wa_noin (admin noid; hiieell 0 CA) | 13 | 10 | 3 (30 %) | 30 % | 10 % | 1,49× | $27,6K | $15,9K |

- `puncak_x` diambil dari kolom uji_kertas (dihitung dari lilin 15m sejak harga masuk). Dicek silang dengan
  `token_snapshots` untuk 20 token yang punya snapshot: label ≥ 3× cocok 14/20. Yang tidak cocok berada di ambang, dan
  C@T (3,5× vs snapshot 2,6×) mungkin lonjakan satu lilin. Lonjakan satu snapshot disaring dengan maks(min(p[i],p[i+1])).
  Tidak ada runner yang dibuang karena data korup. Hanya 22 dari 647 CA yang ada di tabel `tokens`, jadi snapshot tidak
  bisa dipakai untuk semuanya.
- Filter early kita (awsnum): runner 14/84 lolos filter (16,7 %) vs 59/365 tidak lolos (16,2 %). **Filter tidak memisahkan runner.**
- Waktu call → puncak untuk 24 runner sampel (lilin 5m GMGN): **median ±42 menit**. Rentangnya 3 menit – 17 jam; 6 dari 24
  memuncak > 6 jam.
- Jeda noid setelah awsnum (menit, MC awsnum → MC noid): 2 ($10K→$16K helmet), 2, 8, 11, 16 ($12K→$66K SI), 18, 33
  ($28K→$129K OTC), 50, 51, 235.

## 2. Sampel GMGN: 24 runner vs 20 kontrol

Runner = 3 runner noid + 21 runner awsnum teratas (puncak 8,5×–55×). Kontrol = 6 non-runner noid + 14 non-runner awsnum
(puncak < 1,5×, diambil sistematis tiap ke-k menurut waktu). "Pra-call" = `start_holding_at` < call publik PERTAMA
(awsnum atau noid, mana yang lebih dulu), beli > $0, dari gabungan top-100 trader profit + top-100 holder (≤ 200 dompet/token).

| token | sumber | puncak | umur saat call | pembeli pra-call* | creator: token dibuat | catatan |
|---|---|---|---|---|---|---|
| SI (82ezhR) | aws→noid | 55× / 10× | 2 mnt | 7 | 16 | dev beli −2,2 mnt $1.053, jual +2 mnt (+$2,4K) |
| helmet (GCdiWu) | aws→noid | 8,4× / 5,2× | 1 mnt | 15 (12 bundler) | 1 | noid 2 mnt setelah awsnum |
| BCAT (2Ya9cD) | noid saja | 3,7× | 14 jam | 124 | 0 (didanai Bitget) | token lama; call = kebangkitan |
| JIRACHI (HMD6LV) | aws | 55× | 21 mnt | 35 | 1 | |
| NPC (7GUnr7) | aws | 54× | 1 mnt | 5 | 6 | dev beli −1,2 mnt $2.155, jual saat call |
| UNTXD (3tzkdx) | aws | 48× | 4 mnt | 8 | 1 | |
| DCAT (rSqnoL) | aws | 31× | 8 mnt | 10 | 1 | dev & 2 dev_team beli −7,8 mnt, jual sebelum call |
| RUNE (B4cqDd) | aws | 30× | 68 mnt | 20 | 1 | 14 pembeli pra-call masih pegang |
| GAYMF (74sHNX) | aws | 21× | 17 mnt | 17 | 10 | |
| BYX (GNAgBw) | aws | 15× | 2 mnt | 10 | 1 | |
| parafactual (CvUX4G) | aws | 15× | 1 mnt | 4 | **1.625** | creator sama dengan Rufo |
| NS (3prU6L) | aws | 14× | 1 mnt | 6 | 16 | |
| Rufo (6TcFqn) | aws | 14× | 1 mnt | 27 | **1.625** | creator sama dengan parafactual |
| FUNKOS (BDKC1A) | aws | 14× | 8 mnt | 36 | 1 | |
| Museify (A4nT9W) | aws | 13× | 10 mnt | 23 | 14 | |
| ROBUX (6MPGA9) | aws | 12× | 51 mnt | 37 | 1 | 29 pembeli pra-call masih pegang |
| ART (9H5iEz) | aws | 12× | 5 mnt | 37 | 1 | |
| Alpenglow (8Qp8iv) | aws | 11× | 19 mnt | 25 | 109 | |
| Computer (B2J1ab) | aws | 11× | 1 mnt | 21 | 128 | creator sama dengan echo (kontrol) |
| MrLeast (4avvsH) | aws | 9,7× | 5 mnt | 16 | 95 | |
| zen (DCborD) | aws | 9,6× | 2 mnt | 13 | 33 | |
| MrPedo (AirBM2) | aws | 9,5× | 1 mnt | 32 | 48 | |
| CUMINU (B4pLeA) | aws | 8,8× | 3 mnt | 52 | 32 | |
| PHILCATE (8quxcf) | aws | 8,5× | 1 mnt | 45 | 1 | |

*Jumlah pembeli pra-call **tidak bisa dibandingkan** antara runner dan kontrol (runner median ±20, kontrol median ±77).
Di runner, daftar top-100 profit/holder GMGN terisi orang yang masuk SETELAH call, sedangkan di token mati
yang tersisa hanya pembeli awal. Ini bias pengambilan sampel, bukan sinyal.

## 3. Keterkaitan

**(a) Dompet yang membeli sebelum call di ≥ 2 token.** Ada 206 dompet. Porsi slot pra-call yang berada di runner adalah
625/2.294 = 27 %. Kalau dompet itu acak, sebuah dompet yang muncul di 2 token akan "kebetulan" jatuh di 2 runner dengan
peluang ≈ 7 %, sehingga harapannya ≈ 15 dari 206. Yang teramati: **11** (10 dompet di 2 runner + 1 dompet di 3 runner, 0 kontrol).
Tidak ada pengayaan.

| dompet | runner pra-call (menit sebelum call, $beli) | kontrol | profil 24 jam (Bitquery) |
|---|---|---|---|
| GDuHcZ2G…3aye | JIRACHI −5 ($87), GAYMF −1 ($575, masih pegang), Museify −1 ($187) | 0 | tidak ada baris: dompet aplikasi fomo (penanda tangan relayer). Funder tunggal 7QmA5Y… |
| HqnzXPae…bigB | SI −2 ($679, masih pegang), NPC −1 ($1.361) | 0 | 23 token/hari, win 48 %, +$2,4K; tag GMGN dev_team/bundler/sniper; didanai 5tzFki… (hub mirip bursa, muncul di 44/44 token) |
| EA4MXkyF… | helmet −1, zen −1 | 0 | **115 token/hari**, win 24 %, −$846 |
| 6X9EX7SD… | BCAT −170, Museify −2 | 0 | **210 token/hari**, win 41 % |
| 5i8rFRKn… / AwfBEu6a… | BYX −1, ART −4 (keduanya $34/$25, pasangan bot) | 0 | **484 / 240 token/hari** |
| 38t6NhSC…, 7vKGb6T8…, 7aaiiCG9…, EuC9bwq7…, 2YKx17w7… | masing-masing 2 runner | 0 | 34 / 18 / 58 / 68 / 109 token/hari; win 10–44 %; tiga di antaranya rugi |

Pembanding: dompet serupa yang juga ada di kontrol misalnya FZU56d9i… (2 runner + 4 kontrol, selalu ±$147, 0–5 mnt
sebelum call), CAvvAFNR… (1 + 6), CCCCQCrL… (1 + 5), 88887QrR… (1 + 5). Semuanya **bot pembeli peluncuran**.

**(b) Creator sama / funder creator sama.** Hanya ada dua creator yang berulang di sampel: bwamJzzt… (parafactual & Rufo,
dua-duanya runner). Creator ini meluncurkan **1.625 token**, dan token lain di daftarnya ATH ±$3–4K, jadi 2 runner
dari 1.625 bukan pola. Satu lagi gVDXhoGb… (Computer = runner, echo = kontrol; 128 token). `dev.fund_from` GMGN
hanya terisi label bursa (Binance, Bybit, Gate.io, Kucoin, Bitget, HTX, Crypto.com, Coinbase) atau kosong. Tidak ada funder
creator non-bursa yang sama. Bitquery: funder terbesar creator SI (B48kNV…, hub yang muncul di 27 token) dan creator NPC
(Grr9Wn…, AwEPGT…) **tidak bertemu**.

**(c) Funder bersama di antara pembeli pra-call.** Ada 60 funder yang muncul di ≥ 10 dari 44 token. Itu hub bursa/aplikasi
(5tzFki…, iGdFcQ…, F7p3dF…, Axiom…) dan dibuang. Dari 143 funder sisa yang dipakai ≥ 2 token, hanya dua yang mendanai
**dompet berbeda** di 2 runner tanpa kontrol: 69SNcRC8… (helmet −1 mnt & GAYMF −15 mnt) dan 95HeCz… (BCAT −168 & JIRACHI
−12). Masing-masing hanya 2 dompet, jadi bukan klaster bundel. Funder multi-dompet terbesar (BY4Stc…, 6 dompet; FBvxne…,
5 dompet) tersebar di runner DAN kontrol, yang cocok dengan pola layanan/bot.

**(d) Penyebut.** Bot pembeli pra-call yang sama ada di token non-runner channel yang sama (lihat pembanding di (a)).
Di data kita sendiri:
- `dt_tape` (KOL terpantau): 239 dari 459 call punya beli terpantau sebelum call. Runner 17,6 % vs 15,5 % tanpa beli terpantau.
  Dari 27 handle yang beli pra-call ≥ 5 kali, **tidak ada yang signifikan** (terbaik: kevsznx 8/28, p = 0,08; cubicmanta 3/6,
  p = 0,06; tanpa koreksi 27 uji). WolfFrogs ikut beli pra-call di 80 dari 459 call (−4 mnt, 17 % runner = dasar).
  Artinya call awsnum sebagian adalah **gema** dari beli KOL/dompet GMGN.
- `cepat_deteksi` pra-call: 29 call, hanya 2 runner (6,9 %), di bawah dasar.

**(e) Admin/caller beli sendiri?**
- awsnum adalah bot sinyal otomatis GMGN. Pola "beli 1–10 mnt sebelum, jual ke lonjakan call" memang ada, tetapi
  pelakunya **dev/dev_team** token itu sendiri (SI, NPC, Computer, DCAT, NS, BYX, zen, PHILCATE: creator beli −1 s/d −8 mnt,
  jual −8 s/d +2 mnt). Pola itu juga muncul di kontrol (Meme, echo, SCAT, PAD, LENNY). Jadi ini perilaku peluncur, bukan
  bocoran caller.
- noid: jendela 10 mnt sebelum call noid di 9 CA. Hanya 5 dompet yang muncul di 2 CA, dan semuanya berpasangan dengan
  non-runner (SVDue, ascat). Tidak ada dompet yang konsisten beli sebelum noid lalu jual ke call. Karena noid biasanya
  memanggil setelah awsnum, pembeli di jendela itu kebanyakan pengikut awsnum (helmet: 37 pembeli, 34 jual ≤ 30 mnt).
  **Tidak ada bukti admin front-run**. Tetapi dompet admin tidak diketahui, jadi hal itu juga tidak bisa dibantah.

## 4. Kesimpulan

- Untuk awsnum, **tidak ada keterkaitan dompet yang memberi sinyal lebih awal dari call**. Call datang 1–3 menit setelah
  peluncuran. Pembeli sebelumnya adalah dev, bundler, dan sniper yang sama untuk semua token. Runner dan non-runner tidak bisa
  dibedakan dari siapa yang membeli sebelum call.
- Untuk noid, sinyal lebih awal yang nyata adalah **awsnum itu sendiri**: 10 dari 13 CA noid sudah lebih dulu ada di awsnum,
  dengan MC yang umumnya lebih rendah. Yang layak diamati (bukan aturan baru): "CA awsnum yang kemudian dipanggil noid".
  n = 10 terlalu kecil.
- Bila ingin lanjut, arah yang paling masuk akal (butuh izin pemilik, dan sesuai `jangan-tambah-aturan-dulu`):
  (1) uji "sudah memuncak sebelum call" dengan lilin 1m/1s untuk semua ±450 call;
  (2) uji rekam jejak creator (jumlah & ATH token sebelumnya) untuk semua call;
  (3) isi `pump_pembeli`/`dompet_skor` agar penyebut dompet terkumpul terus-menerus, bukan dari sampel top-100 GMGN yang bias.

## 5. Alat pemeriksa keterkaitan dompet/bundel

Diringkas dari situs/dokumen resmi. Tanda *(tv)* = tidak terverifikasi dari dokumen resmi.

| alat | yang dilihat | chain | biaya | API untuk bot? | cocok dini? |
|---|---|---|---|---|---|
| **GMGN** (web & OpenAPI) | `native_transfer.from_address` per trader/holder (funder), tag bundler/sniper/dev_team/fresh_wallet, `dev.creator_address`, `dev.fund_from`, `dev_created_tokens`, peta bubble | SOL, BSC, ETH, Base | web gratis (same-origin); OpenAPI kredit per panggilan | **ya**, sudah dipakai (`gmgnOpen.ts` dan riset browser) | **tinggi**: semua data riset ini berasal dari sini |
| **Helius** | `getFundedBy` (funder pertama), `getTransactionsForAddress`, websocket | SOL | paket yang sudah ada | **ya**, sudah terpasang | tinggi: funder pembeli awal secara real-time |
| **Bitquery** | first funder, transfer in/out, early buyers, profil trader, top trader per token | SOL, BSC, EVM, RH | kuota poin | ya (MCP; GraphQL/WebSocket) | tinggi untuk verifikasi; kuota membatasi pemakaian massal |
| **RugCheck** | graf insider/deployer `/tokens/{id}/insiders/graph` | SOL | gratis (Swagger publik) | ya, REST sederhana | tinggi: 1 panggilan/token, cocok untuk gerbang Cek CA |
| **Solana Tracker** | `first buyers` + PnL, skor risiko sniper/insider/**bundler** | SOL | berbayar | ya (SDK JS, WebSocket) | tinggi, tapi berbayar |
| **Solscan Pro** | `account/funded-by`, transfer | SOL | berbayar bertingkat (tv) | ya (REST) | sedang |
| **Bubblemaps** | peta klaster holder, Magic Nodes (perantara tersembunyi), Time Travel | multi (SOL, BSC, …) | web gratis; fitur premium dengan token $BMT | iframe publik; API atas permintaan email (tv) | rendah–sedang: visual, bukan polling |
| **Arkham** | entitas/label, arus dana | multi (kuat di EVM) | tier gratis + berbayar | ya (REST, key) | sedang: bagus untuk entitas dikenal, lemah untuk dompet baru |
| **Nansen** | label smart money, profiler | multi | $99/bln atau bayar per panggilan | ya | sedang |
| **Birdeye** | holder/trader, PnL dompet | multi | berbayar; Wallet API beta, 5 rps | ya | sedang |
| **Cielo** | pelacakan dompet real-time | multi | API di tier $199/bln | ya | tinggi hanya bila daftar dompet sudah ada |
| **Insightx, TrenchBot/TrenchRadar, bundle % Photon/Axiom** | bundel/klaster peluncuran | SOL | bot Telegram / UI (tv) | **tidak ada API resmi terdokumentasi** | tidak untuk otomatis |

**Rekomendasi integrasi** (setelah ada izin, dan hanya sebagai rekaman/penyebut, bukan saringan baru):
1. **GMGN `token_traders`/`token_holders` + `native_transfer`** sudah memberi funder, tag bundler, dan creator tanpa biaya
   tambahan. Simpan setiap call ke `pump_pembeli` (tabelnya sudah ada, masih kosong) agar penyebut terkumpul otomatis.
2. **Helius `getFundedBy`** untuk 20 pembeli pertama tiap call. Buang hub yang muncul di ≥ 10 token (daftar 60 hub
   dari riset ini ada di JSON).
3. **RugCheck insiders graph** (gratis) sebagai data pembanding bundel di Cek CA. Bubblemaps cukup dipakai manual untuk
   pemeriksaan visual.

## Batasan

- Sampel pendek: 1 hari awsnum dan 13 call noid. Ekspor WA 21–24 Sep (69 CA) tidak dianalisis dompetnya karena
  awsnum baru mulai 24 Sep, sehingga lintas-sumber tidak bisa dibandingkan.
- Daftar dompet GMGN terbatas top-100 profit + top-100 holder. Pembeli pra-call kecil yang sudah keluar impas tidak ikut
  terhitung. Bias ini dibahas di § 2.
- BSC tidak ada: semua call di kedua grup adalah Solana.
- Harga puncak menurut lilin (high) bisa lebih tinggi dari harga yang benar-benar bisa dijual.
