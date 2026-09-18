# Cek CA atas permintaan pemilik — ARGUS (chain arc)

**17 Sep 2026, ±15:00 UTC (22:00 WIB).** Pemilik: *"cek ARGUS, itu potensi seperti PONS katanya."* Lalu, saat
riset berjalan: *"cek ARGUS sekarang, saya mau entry karena sudah di 15M di support"* — urutan dibalik, kartu
ringkas dikirim lebih dulu, laporan lengkap menyusul (dokumen ini).

**"Potensi seperti PONS" adalah klaim orang lain yang diteruskan pemilik — bukan temuan data kita.** Bagian 4
menguji klaim itu terhadap data sendiri dan menyebut mana yang mirip dan mana yang tidak.

## 1. Aturan keputusan — DITULIS SEBELUM MENILAI

Sama dengan `docs/riset/cek-ca-0xd366.md`. KIRIM kartu hanya bila **semua** syarat terpenuhi:

1. bukan peluncur hitam (`nilaiPeluncurPool` ≠ `hitam`);
2. likuiditas dua sisi ≥ $2.000 USDC nyata;
3. fee pool ≤ 1 %;
4. ada jual (sell) yang sukses;
5. holder puncak (non-LP) ≤ 30 %;
6. umur pool ≥ 30 menit;
7. bukan copycat;
8. kontrak tanpa pajak / blacklist / mint.

Bila sebagian ❔ (tidak terukur), kirim hanya bila **tidak ada ❌**, dan setiap ❔ wajib disebut di kartu.

## 2. Identitas

| Hal | Nilai |
|---|---|
| CA | `0xece5ca8bf9220718e5727754026757512212cb3c` (chain **arc**) |
| Nama/simbol | Argus / **ARGUS**, CoinGecko `argus-2`, GeckoTerminal *verified*, skor 93 |
| Proyek | **ArgusPad — launchpad token permissionless di Arc (L1 Circle)**. Setiap token yang diluncurkan langsung membuka pool Uniswap v4 dengan tax hook; pajak beli/jual dikunci saat launch (0–10 %), bagi hasil dibayar dalam USDC. 10 % pajak ke Argus, 90 % diatur kreator (USDC ke kreator / buyback-burn / dividen holder / tambah likuiditas). **80 % pendapatan platform dipakai buyback & burn $ARGUS.** |
| Sumber | https://argus.world · https://argus.world/docs · https://x.com/arguspad · t.me/argus_arc · https://github.com/arguspad/argus-world |
| Skala platform | Hari pertama Arc mainnet: ArgusPad memproses **$202,35 jt** volume dan mencetak **83.751 token dalam 24 jam (> 86 % dari semua token di chain)**; launchpad menyumbang 82 % volume DEX hari pertama Arc. (Sumber: KuCoin news, CryptoRank, gncrypto.news) |
| Umur token | kontrak ± 13 hari saat alert pertama (≈ 3 Sep 2026) |
| Pool utama | `0x6a3bacaa6493734c1ac221ebf42cf530a96c1e02` — **ARGUS/USDC 1 %**, lahir **14 Sep 05:26 UTC** (umur ± 3 hari 9 jam) |
| Pool lain | 20 pool ARGUS/USDC di GeckoTerminal, **semuanya base token yang sama** → tidak ada kebingungan CA |

### Angka pasar (17 Sep ±14:50 UTC)

| | |
|---|---|
| Harga | $0,01534 (bar 1 mnt terakhir) · $0,01502 (snapshot bot) |
| Supply | `totalSupply` = **1.000.000.000** (18 desimal, dibaca RPC) |
| FDV | **≈ $15,3 jt** (GeckoTerminal $14,8 jt; snapshot bot $14,90 jt) |
| **USDC nyata di pool utama** | **$467.383** (`balanceOf(USDC, pool)`) + 44,06 jt ARGUS (≈ $676 rb) → dua sisi ≈ **$1,16 jt** |
| Likuiditas semua pool | ≈ $1,58 jt (GeckoTerminal `reserve_in_usd` dijumlah) |
| Volume 24 j | $11,9 jt pool utama · $17,3 jt semua pool (snapshot bot) |
| Transaksi 24 j | 14.341 beli / 8.019 jual · **5.591 pembeli & 3.716 penjual unik** |
| Perubahan 24 j | **−39,9 %** · puncak 24 j $0,02351 · low 24 j $0,01441 |
| ATH tercatat kita | **$0,03748** (16 Sep ±09:40 UTC, mcap ± $35,8 jt) → harga kini **−60 % dari ATH** |
| Holder | **15.801** · top-10 = **28,6 %** · 11–30 = 26,2 % · sisa 34,4 % |
| Fee pool | 1,00 % (pool utama); pool lain 0,25 % – 4 % |

### Kontrak (RPC `eth_getCode` + pemindaian selector)

* Token adalah **klon EIP-1167 (45 byte)** → implementasi tetap `0x122c82cfca7a3a2227285cc21f4522e8f551db3a` (11.166 byte).
  Klon 1167 **tidak bisa di-upgrade** (target dipatri di bytecode); slot EIP-1967 = 0 → bukan proxy upgradeable.
* Selector pada implementasi: **tidak ada** `mint`, `blacklist`, `setBlacklist`, `pause`, `setFee`, `setTaxes`,
  `setMaxTx`, `upgradeTo`. Yang ada hanya `owner()` → `0x7d613c6316ede9d257f3bf512777cb4ea4a6bee4` (belum direnounce,
  tetapi tanpa fungsi berbahaya yang bisa dipanggil pemilik pada token ini).
* GMGN (lewat gerbang keamanan bot) melaporkan pajak beli 1 % / jual 0,99 % — angka itu **sama dengan fee pool 1 %**,
  jadi kemungkinan besar fee pool yang terbaca sebagai pajak, bukan pajak transfer di kontrak. ❔ tidak dipastikan.

### Copycat (ada, bukan ARGUS-nya)

`0xa852e5b864ab6740e6cf3d830d353906a891f42d` "ARGUS" (arc) · `0xd4305fea81206659e1e12c8013a885225e9b6829`
"Argus Strategy"/ARGSTR (arc) · `0x3fd818afb5aa92ad7ff35da7b7eaad6b04bb7122` "Shargus" (arc) ·
`0xb2000000000000000000000b3a5fea45eed11f01` "ARGUS" (base, likuiditas $3).

## 3. Data kita sendiri

* **Radar Arc** melihat pool ARGUS pertama **15 Sep 23:19 UTC**; `arc_pool` memuat 34 pool token ini; `arc_pool_5m`
  punya **3.932 ember 5 menit** (16 Sep 22:25 → 17 Sep 14:55 UTC).
* **`tokens` id 4368696** masuk **16 Sep 08:14 UTC**, 919 snapshot sampai sekarang. Status: **REJECTED**, skor 62 —
  `keputusan` id 265269 **TOLAK @keamanan**: *"Likuiditas tidak terkunci/di-burn dan bukan token launchpad — LP bisa
  ditarik dev"*, ditambah `syaratPasar` TAHAN karena **MCAP $29,8 jt > batas $2 jt**.
  ⚠️ Catatan jujur: dokumentasi Argus mengklaim likuiditas token yang diluncurkan lewat ArgusPad "locked forever from
  the first block" — tetapi itu berlaku untuk token yang **diluncurkan lewat** ArgusPad; ARGUS sendiri berdagang di pool
  bergaya v3 (alamat 40-hex, bukan poolId v4 dengan hook), jadi klaim kunci LP **tidak** otomatis berlaku untuk ARGUS. ❔
* **`sinyal`/`kol_alert`: 13 alert, semuanya dari SATU handle — `m0f0`.**

  | waktu UTC | arah | size | harga | mcap |
  |---|---|---|---|---|
  | 16 Sep 08:14 | beli | $555 | $0,0162 | $15,53 jt |
  | 16 Sep 08:29 | beli | $7.100 | $0,0357 | $34,26 jt |
  | 16 Sep 08:39 | beli | $4.000 | $0,0292 | $27,95 jt |
  | 16 Sep 09:40–11:03 | beli ×7 | ± $12,4 rb | $0,0128–$0,0314 | $12,2–30,1 jt |
  | **17 Sep 10:52** | **JUAL** | **$12.100** | $0,0207 | $19,66 jt |
  | **17 Sep 11:17** | **JUAL** | **$10.100** | $0,0191 | $18,13 jt |
  | **17 Sep 11:57** | **JUAL** | **$8.800** | $0,0185 | $17,62 jt |

  Total beli ± $24 rb, total jual **$31 rb** → satu-satunya KOL yang pernah alert token ini **sudah berbalik
  mendistribusi**, dan jual terakhir hanya ± 3 jam sebelum pemilik bertanya.
* **`arc_tape` (tape trenches Arc, baru — 63 baris): tidak ada satu pun baris ARGUS.** Handle yang aktif di tape jam-jam
  ini: songz, staticc, Scrooge, frankdegods, kyle, XbtPika — pada DUKE, USDUC, RAC, creo, MDOG. ❔ jendela tape terlalu
  pendek untuk menyimpulkan "Elit Global tidak menyentuh ARGUS", tapi **tidak ada bukti mereka membeli**.
* **`wallet_terpantau_trade`: kosong** untuk ARGUS. **`x_sebut`: tidak ada sebutan** ARGUS. **`saran_alpha`,
  `proposals`, `runner_kandidat`, `mikro_watch`: kosong** (sebelum langkah di bagian 6).
* **Bot tidak pernah mengirim kartu apa pun untuk ARGUS** (ditolak gerbang, mcap jauh di atas plafon $2 jt).

### Support (modul `src2/keputusan/support.ts`, 1.000 bar 1 menit GeckoTerminal + 300 swap terakhir)

* **1 zona valid: $0,014557 – $0,015717** (tengah $0,015133, skor 53/100).
* 4 komponen **independen** sepakat: `swingLow` · `pantulanUlang` · `klasterBeli` · `resistJadiSup`.
  Tidak ada komponen yang "tidak tersedia" — volume & tape lengkap.
* **Harga sekarang DI DALAM zona** (+1,37 % dari tengah). Jadi klaim pemilik "sudah di 15M di support" **benar secara
  struktur**.
* ⚠️ Tetapi struktur keseluruhan = **BOS_TURUN** (break of structure ke bawah). Zona support di dalam tren turun =
  tempat harga *berhenti sebentar*, bukan konfirmasi pantulan. Harga −34,8 % dari puncak 24 j dan −60 % dari ATH.
* **Arus 27 menit terakhir** (300 swap terakhir pool utama): beli $84,8 rb vs jual $86,2 rb → **netto −$1,4 rb**;
  148 pembeli unik vs 73 penjual unik (pembeli lebih banyak tapi tiketnya lebih kecil).

## 4. Perbandingan dengan PONS (Robinhood) — jujur

PONS di data kita = `tokens` id 70506, `0x39dbed3a2bd333467115de45665cc57f813c4571`, chain robinhood.

| | PONS | ARGUS |
|---|---|---|
| Lahir (pair) | ± 13 Jul 2026 | 14 Sep 2026 (pool utama); kontrak ± 3 Sep |
| Pertama masuk DB kita | 31 Agu 2026, **mcap sudah $325,6 jt** | 16 Sep 2026, mcap $15,5 jt |
| Alert KOL pertama di data kita | 3 Sep 2026 — dan itu **JUAL** (AvgJoesCrypto, $0,594, mcap $417 jt) | 16 Sep 2026 — beli m0f0, $0,0162, mcap $15,5 jt |
| Jumlah alert | **528 alert, banyak handle**, 3–17 Sep | **13 alert, satu handle** |
| Rentang mcap di jendela kita | $325,6 jt → **$783,0 jt** (2,87×) | $12,2 jt → $35,8 jt → kembali $14,9 jt |
| Sekarang | $0,6398 · mcap $439,7 jt · liq $6,4 jt · **96.059 holder** | $0,0150 · FDV $14,9 jt · liq $1,16 jt · **15.801 holder** |

**Kronologi PONS yang membuatnya runner besar TIDAK ADA di data kita.** Kita baru melihat PONS setelah ia bernilai
$325 jt; fase "lahir → runner" terjadi sebelum liputan kita. Jadi kita **tidak bisa** membuktikan "berapa × dalam
berapa hari" dari data sendiri — yang bisa dibuktikan hanya 2,87× di dalam jendela 31 Agu – 17 Sep, pada kapitalisasi
ratusan juta dolar.

**Yang mirip:** keduanya **token platform/launchpad dari sebuah chain baru**, bukan meme murni — PONS di Robinhood
Chain, ARGUS/ArgusPad di Arc. Keduanya punya pangsa pasar nyata di chain-nya (ArgusPad: 86 % token baru & $202 jt
volume hari pertama Arc). Keduanya punya likuiditas dalam & ribuan holder, bukan pool $5 rb.

**Yang tidak mirip:**

1. **Skala.** PONS tidak pernah kita lihat di bawah $325 jt; ARGUS $15 jt. Membandingkan "potensi ×" di dua titik
   siklus yang berbeda adalah apel vs jeruk.
2. **Distribusi.** PONS 96 rb holder dan liputan KOL luas (528 alert, banyak handle). ARGUS 15,8 rb holder dan
   **satu** handle yang alert — yang kini menjual.
3. **Posisi kompetitif.** PONS adalah launchpad *chain* Robinhood. Di Arc, ArgusPad **bersaing** — DefiLlama chain Arc
   memuat 16 protokol pada 17 Sep, termasuk SolonPad, Lunya Launchpad dan arcpad.meme (lihat `cek-ca-0xd366.md`).
   Dominasi 86 % di hari pertama belum tentu bertahan.
4. **Arah sekarang.** PONS di jendela kita menanjak. ARGUS sudah −60 % dari ATH-nya dalam 30 jam, netto arus negatif,
   dan satu-satunya KOL alert sedang keluar.

**Kesimpulan atas klaim:** analoginya **masuk akal secara struktur naratif** (token launchpad chain baru) dan itu
sebabnya klaim itu beredar. Tetapi **tidak ada satu pun bukti di data kita** bahwa ARGUS sedang mengulang jalur PONS;
bukti terkuat yang kita punya justru berlawanan arah (distribusi m0f0, BOS turun, netto arus negatif).

## 5. Hasil 8 syarat

| # | Syarat | Hasil | Bukti |
|---|---|---|---|
| 1 | peluncur bukan hitam | ✅ (❔) | `arc_pool` untuk pool utama: `deployer`, `kode_hash`, `pm_liq` NULL (pool v3 di luar jangkauan gerbang v4) → status "belum", bukan "hitam" |
| 2 | likuiditas dua sisi ≥ $2 rb | ✅ | `balanceOf` di pool utama: **$467.383 USDC nyata** + 44,06 jt ARGUS |
| 3 | fee ≤ 1 % | ✅ | pool utama 1,00 % (pas di batas) |
| 4 | ada jual sukses | ✅ | 8.019 jual / 24 j, 3.716 penjual unik |
| 5 | holder puncak ≤ 30 % | ✅ | GeckoTerminal: top-**10** gabungan 28,6 % → top-1 jauh di bawah 30 %; 15.801 holder |
| 6 | umur ≥ 30 mnt | ✅ | pool utama ± 3 hari 9 jam; kontrak ± 14 hari |
| 7 | bukan copycat | ✅ | CA ini yang dirujuk argus.world/GitHub arguspad, GT *verified*; tiruan justru ada (bagian 2) |
| 8 | kontrak bersih | ✅ (❔) | klon EIP-1167 non-upgradeable; implementasi tanpa mint/blacklist/pause/pajak/upgradeTo; ❔ `owner()` belum direnounce; ❔ laporan pajak 1 %/0,99 % GMGN diduga fee pool |

**Hasil: 8/8 ✅, dengan 3 ❔ (atribusi peluncur, `owner()`, pajak GMGN) dan 0 ❌ → kartu DIKIRIM.**
Yang **tidak** ikut dinilai oleh 8 syarat, tapi wajib disebut: harga −60 % dari ATH, struktur BOS_TURUN, netto arus
27 mnt negatif, dan distribusi m0f0.

## 6. Yang dilakukan

1. **Kartu ringkas `🔎 CEK CA (permintaan pemilik) — ARGUS`** dikirim **dari server** (`/opt/memehunter`) lewat
   `src2/alat/kirim-telegram.ts --chat=sinyal,arc`, `nice -n 10`, tanpa restart apa pun:
   **sinyal (5732034395) msg 69051 · grup ARC (−5406925387) msg 69052.**
   Isi: CA penuh, FDV & USDC nyata, umur, 8 syarat, status peluncur, zona support + komponen + jarak, low/puncak 24 j,
   drawdown, arus terakhir, catatan ❔ tape, dan kalimat *"Info, bukan rekomendasi; keputusan di tangan pemilik."*
2. **Watchlist 24 jam**: `mikro_watch` token_id 4368696 tier 1, prioritas 100, `state_pra='WATCH'`, sumber
   `cek-ca-pemilik`; `kv` `runner_4368696` = `{"pada":…,"skor":60,"tier":1}` — persis bentuk `pantauTokenManual()`.
3. **Ledger Tesis**: `tesis_ledger` **id 40** — jenis `pendapatan-fee/buyback`, kepercayaan `sedang`, 3 sumber
   independen (pemilik "potensi seperti PONS" · argus.world/GitHub · `kol_alert` m0f0 termasuk jual-jualnya),
   `mcap_saat` $14,90 jt, `harga_saat` $0,01502.

## 7. Catatan untuk pembaca berikutnya

* **SSH ke 162.243.55.229 putus-nyambung**: jalur langsung gagal 2× lalu berhasil; jump host 143.198.87.76 **mati
  total** (semua percobaan timeout) — sama seperti pada `cek-ca-0xd366.md`. Repo produksi ada di **`/opt/memehunter`**
  (bukan `/root/...`), sesuai `WorkingDirectory` unit systemd `memecoinhunter`.
* **DB laptop basi**: `fomo_wallet` kosong, tidak ada `arc_tape`/`tesis_ledger`, `arc_swap` hanya 1.222 baris.
  Semua angka "data kita" di dokumen ini dari DB **server**.
* `arc_swap` server juga hampir tidak memuat ARGUS (pool utama bergaya v3, indexer hanya mengikuti v4), sehingga
  jalur harga & tape untuk perhitungan support diambil dari GeckoTerminal OHLCV 1 menit + endpoint `trades`.
  Kalau pola ini berulang untuk token besar Arc, `arcSwap` perlu jalur v3.
* `kv` di server memakai kolom `key`/`value` (bukan `k`/`v`) — catat untuk skrip manual berikutnya.
* Token ini **bukan** tanggung jawab bot: tidak ada posisi paper/live dibuka, tidak ada jalur eksekusi tersentuh.

## 8. Arus wallet (permintaan pemilik: *"bagaimana pergerakan wallet-nya, apa bagus?"*) — 17 Sep ±15:30 UTC

**Sumber angka.** `arc_swap` produksi **tidak bisa dipakai**: pool utama `0x6a3bacaa…1e02` bergaya v3 dan indexer
hanya mengikuti PoolManager v4 — 44 pool ARGUS di `arc_pool` semuanya pool kecil (volume terbesar $128 rb, data baru
mulai 17 Sep 08:21 UTC), sedangkan pool utama menyumbang $11,5 jt volume 24 j. Jadi seluruh angka di bawah diambil
**langsung dari RPC** `rpc.mainnet.arc.io`: `eth_getLogs` event `Swap` v3 pool utama, 26 jam terakhir (blok
21.163.000-an → 21.347.844, 42 permintaan, chunk 5.000, serial jeda 430 ms) = **27.578 swap**. token0 = USDC
(`0x3600…`, 6 desimal), token1 = ARGUS. Harga & likuiditas pembanding dari GeckoTerminal.

### 8.1 Arus USD per jendela (SEMUA swap, termasuk yang lewat router)

| Jendela | Beli | Jual | **Netto** | Median beli | Median jual | Beli ≥$1k | Jual ≥$1k | tx beli/jual |
|---|---|---|---|---|---|---|---|---|
| 1 j | $177,9k | $218,0k | **−$40,1k** | $86 | $180 | 26 ($82,5k) | 44 ($180,9k) | 605 / 221 |
| 3 j | $348,1k | $449,9k | **−$101,8k** | $67 | $81 | 62 ($179,0k) | 93 ($363,0k) | 1.187 / 682 |
| 6 j | $884,6k | $942,8k | **−$58,3k** | $91 | $97 | 167 ($533,9k) | 191 ($719,7k) | 2.601 / 1.463 |
| 24 j | $5.602k | $5.957k | **−$355,5k** | $75 | $98 | 1.109 ($3.767k) | 1.240 ($4.898k) | 13.636 / 7.509 |

**Netto negatif di keempat jendela**, dan di setiap jendela **uang bertiket besar lebih banyak keluar daripada
masuk** (24 j: jual ≥$1k $4,90 jt vs beli ≥$1k $3,77 jt). Harga bergerak sesuai: −7,3 % (1 j), −14,1 % (6 j),
−45,6 % (24 j).

### 8.2 Wallet: baru vs lama, besar vs kecil

Identitas wallet diambil dari `topics[2]` (recipient) event Swap. **227 alamat muncul sebagai `sender` = router**;
recipient yang juga router (sweep agregator) dibuang → **16.051 dari 27.578 swap (58 %) bisa dikaitkan ke wallet
nyata**; sisanya anonim. Angka wallet di bawah berlaku untuk subset 58 % itu — **bukan sensus**.

| Jendela | Pembeli unik | Penjual unik | Wallet baru* | Wallet lama |
|---|---|---|---|---|
| 1 j | 167 | 16 | 52 | 125 |
| 3 j | 352 | 57 | 169 | 221 |
| 6 j | 651 | 112 | 394 | 328 |
| 24 j | **3.218** | **501** | **3.136** | 357 |

\* "baru" = sentuhan pertama ke pool ARGUS **di dalam jendela 26 jam yang dipindai**; wallet yang membeli sebelum
16 Sep 13:30 UTC lalu diam akan salah terhitung sebagai baru. ❔

* **Top-20 wallet netto 24 j** (total netto +$1,15 jt): dalam **3 jam terakhir 10 MENAMBAH** (+$108,3k), **1
  mengurangi** (−$3,3k), 9 diam. Netto terbesar **`0x7d613c63…`** +$250,2k — itu **`owner()` kontrak ARGUS**
  (lihat bagian 2), jadi ini kemungkinan besar **buyback treasury ArgusPad**, bukan pembeli pasar; ia menambah
  **+$20,3k dalam 3 jam terakhir**. Berikutnya `0xb32222…` +$164,8k (tetapi juga menjual $73,4k dalam 6 jam).
* **Top-10 penjual 6 j = $511,8k**: **4 pemegang lama / 6 pembeli baru (<12 j) yang cut-loss**. Penjual terbesar
  **`0xb92fe9…` $293,2k — pemegang lama**, yaitu 57 % dari seluruh jual top-10 = **satu wallet mendistribusi**.
* **Pembeli ≥$2k dalam 3 jam yang belum menjual sama sekali: 23 wallet, total $173,3k** (terbesar `0xb08d29d8`
  $24,9k, `0x7d613c63` $20,3k = treasury, `0x5107a9bc` $18,3k).
* Arus per jam 6 j terakhir (wallet nyata): −6 j +$101,0k · −5 j +$45,4k · −4 j −$38,5k · −3 j +$27,0k ·
  −2 j −$15,9k · −1 j +$15,4k → tidak ada satu jam pun dengan akumulasi besar yang bertahan.

### 8.3 Likuiditas, holder, KOL

* **Likuiditas pool utama $1,1075 jt** (GeckoTerminal) vs ±$1,16 jt yang dicatat bagian 2 beberapa jam sebelumnya →
  turun ±5 %, sejalan dengan harga; **tidak terlihat penarikan LP mendadak**. `arc_pool_liq` **tidak** memuat pool
  ini (alasan sama: v3, bukan v4). ❔
* **Holder count 24 j lalu tidak terukur** — `token_snapshots` id 4368696 baru dimulai 16 Sep 08:14 dan kueri
  holder tidak berhasil dijalankan dalam jendela waktu permintaan ini (SSH putus-nyambung). Angka holder terakhir
  yang sah tetap **15.801** dari bagian 2. ❔
* **`arc_tape` (trenches, 147 wallet KOL fomo.family) tidak punya satu pun fill ARGUS** (0 baris untuk CA maupun
  simbol) → **tidak ada wallet handle inti/Elit Global yang terlihat beli atau jual ARGUS 24 jam terakhir**;
  satu-satunya jejak KOL tetap **13 alert `m0f0`** dari bagian 3.

### 8.4 Vonis data (bukan saran)

**DISTRIBUSI condong — campuran, dengan satu penyangga buatan.**

* Pola: **ribuan pembeli baru bertiket kecil menyerap penjual besar**. 3.136 dari 3.493 wallet 24 j adalah wallet
  baru, median beli $75–91, sementara jual ≥$1k ($4,90 jt) melampaui beli ≥$1k ($3,77 jt).
* Penyangga: **buyback treasury `0x7d613c63` (+$250k/24 j, +$20k/3 j)** dan 10 dari 20 wallet netto terbesar yang
  menambah dalam 3 jam. Ini nyata, tetapi buyback treasury **bukan permintaan pasar** — ia dibiayai fee platform.

**Tiga angka paling menentukan:** (1) **netto −$355,5k / 24 j** dengan harga −45,6 %; (2) **jual ≥$1k $4,90 jt vs
beli ≥$1k $3,77 jt**; (3) **satu pemegang lama menjual $293,2k dalam 6 jam** = 57 % jual top-10.

**Kartu `📊 ARGUS ARUS WALLET` dikirim** dari server (`--chat=sinyal,arc`, `nice -n 10`, tanpa restart):
**sinyal msg 69191 · grup ARC msg 69192**, dengan kalimat *"Info, bukan rekomendasi; keputusan pemilik."*

## 9. Pembanding: OPTIMUS yang tiba-tiba naik (permintaan pemilik)

**OPTIMUS bukan token Arc.** Di Arc semua "OPTIMUS" adalah debu ($1,6 rb – $10 rb FDV, 24 j ±−2 %). Yang naik
adalah **OPTIMUS di chain `robinhood`, CA `0x0ff9072a1ead154d92c2d2fef16afba6028ce2b2`** (`tokens` id 338923,
chain robinhood), pool utama v4 **OPTIMUS/TSLA `0xa177…663a`** (likuiditas $250 rb, volume 24 j $1,09 jt).

**Waktu lonjakan (OHLCV 1 jam GeckoTerminal): 17 Sep 08:00 UTC** — O $0,00320 → H $0,01040 (**3,25× dalam satu
jam**), volume jam itu $537 rb vs $8,7 rb jam sebelumnya. Kini $0,00809 (+211 % / 24 j).

**Sumber rekonstruksi.** `rh_swap` produksi hanya punya **376 baris** OPTIMUS, mulai 17 Sep 10:11 dan berlubang →
**tidak cukup** untuk jendela pra-lonjakan. Karena itu dipakai **log `Transfer` token dari RPC RH** (dijalankan di
server, `nice -n 10`, 51 permintaan, chunk 20.000 blok, jeda 250 ms): **14.335 log / 21 jam → 4.461 event beli-jual**
terklasifikasi (hub PoolManager `0x8366a39c…`; pembeli = penerima transfer terakhir dalam tx, penjual = pengirim
pertama). USD = jumlah token × harga penutupan jam itu. ❔ pendekatan harga per jam, bukan harga per swap.

### 9.1 Per jam, 12 jam sebelum lonjakan

| Jam UTC | Beli | Jual | Netto | Pembeli | Penjual | Beli ≥$1k | Jual ≥$1k |
|---|---|---|---|---|---|---|---|
| 20:00 | $2,1k | $3,8k | −$1,6k | 8 | 4 | 1 | 1 |
| 23:00 | $366 | $1,7k | −$1,3k | 5 | 4 | 0 | 1 |
| 02:00 | $23 | $2,1k | −$2,1k | 3 | 2 | 0 | 1 |
| 03:00 | $494 | $3,8k | −$3,3k | 8 | 5 | 0 | 2 |
| 05:00 | $5,5k | $1,8k | +$3,6k | 14 | 5 | 1 | 1 |
| 06:00 | $1,2k | $2,3k | −$1,1k | 8 | 6 | 1 | 1 |
| **07:00** | **$9,8k** | **$1,1k** | **+$8,7k** | 13 | 8 | **6** | **0** |
| **08:00 (lonjakan)** | $370,4k | $319,6k | +$50,8k | 696 | 443 | 65 | 80 |

* Seluruh 12 jam pra-lonjakan hanya **+$5,6k netto** pada likuiditas $250 rb — **tidak ada akumulasi besar yang
  terlihat jauh sebelumnya**.
* **Tanda muncul 1–3 jam sebelum naik**, dan bentuknya adalah **penjual besar mengering**:
  jual ≥$1k **5 (6–3 j) → 2 (3–0 j) → 0 (jam terakhir)**, sementara beli ≥$1k melonjak ke **6** di jam terakhir.
* **Pembeli unik naik**: 16 (12–9 j) → 24 (9–6 j) → 22 (6–3 j) → **32 (3–0 j)**.
* **Top-20 wallet netto pra-lonjakan** (total hanya +$24,0k): **13 MENAMBAH dalam 3 jam terakhir, 0 mengurangi**,
  7 diam. Tidak ada satu paus pun — netto terbesar $3,1k.
* **Holder 3.251 → 3.613 (+11 % / 24 j)** (`token_snapshots` id 338923).

### 9.2 Berdampingan — OPTIMUS (−3 j sebelum naik) vs ARGUS (sekarang)

| Metrik | OPTIMUS 3 j sebelum lonjakan | ARGUS 3 j terakhir |
|---|---|---|
| Netto USD | **+$8,7k pada jam terakhir**, +$5,6k / 12 j (+3,5 % likuiditas) | **−$101,8k** (−9,2 % likuiditas) |
| Jual ≥$1k vs beli ≥$1k | **2 vs 7** (jam terakhir **0 vs 6**) | **93 vs 62** (1 j terakhir **44 vs 26**) |
| Penjual besar | **mengering ke nol** | penjual terbesar $293k / 6 j, masih aktif |
| Pembeli unik | naik 16 → 32 (2×) | 352 (3 j), tetapi median beli $67 |
| Top-20 netto menambah / mengurangi | **13 / 0** | 10 / 1 (penambah #1 = treasury buyback) |
| Holder 24 j | +11 % (3.251 → 3.613) | **tidak terukur** — `token_snapshots` id 4368696 membeku di 10.095 ❔ |
| Harga 6 j / 24 j | +27 % / +211 % | −14 % / −45,6 % |

### 9.3 Vonis data

**Pola pra-lonjakan OPTIMUS TIDAK sedang terlihat di ARGUS.** Yang mendahului OPTIMUS adalah **penjual bertiket
besar berhenti total (jual ≥$1k = 0) sambil netto berbalik positif pada likuiditas kecil ($250 rb)**. Di ARGUS,
tiket jual besar masih **1,5×** tiket beli besar dan netto negatif di keempat jendela. Satu unsur yang mirip —
wallet besar menambah (10/20 vs 13/20) — melemah karena penambah terbesar ARGUS adalah **treasury buyback**,
bukan permintaan pasar.

**Pemicu yang layak dipantau di ARGUS bila ingin meniru OPTIMUS:** jumlah **jual ≥$1k per jam turun ke 0–2**
**dan** netto 1 jam berbalik positif. Sekarang: 44 jual ≥$1k dalam 1 jam.

**Kartu `📊 ARGUS vs OPTIMUS` dikirim** dari server (`--chat=sinyal,arc`, `nice -n 10`): **sinyal msg 69239 ·
grup ARC msg 69240**.

### 9.4 Catatan alat (untuk perbaikan berikutnya)

* `arc_swap` buta terhadap pool v3 Arc (pool utama ARGUS) — sudah dicatat di bagian 7, terbukti lagi di sini.
* `rh_swap` hanya mengumpulkan sepotong: 376 baris untuk token yang berdagang $1,35 jt / 24 j.
* `token_snapshots.holder_count` untuk ARGUS **membeku di 10.095** di semua jendela 1–24 j → tren holder tidak bisa
  dijawab dari DB; angka GMGN 15.801 di bagian 2 dan 10.095 di snapshot juga tidak konsisten. Perlu diperiksa.
* RPC `rpc.mainnet.chain.robinhood.com` **tidak bisa dijangkau dari laptop** (connect timeout), bisa dari server.

## 10. Arus per jendela waktu — "apakah penjual mulai lelah?" (17 Sep ±15:39 UTC / 22:39 WIB)

Pemilik **sudah entry** dan meminta bukti per jendela waktu: *"cek dalam 6–10 jam itu di setiap jamnya berapa yang
jual dan berapa yang beli; dalam 15 menit / 5 menit terakhir apakah lebih banyak yang nahan dan beli = mau balik
arah."*

**Sumber.** Cara yang sama dengan bagian 8 — `arc_swap` tetap buta terhadap pool v3, jadi angka diambil **langsung
dari RPC** `rpc.mainnet.arc.io`: `eth_getLogs` event `Swap` v3 pool utama `0x6a3bacaa…1e02`, blok
**21.277.992 → 21.350.208** (10 jam, 0,5068 dtk/blok), chunk 5.000, serial jeda 430 ms, **18 permintaan → 6.529
swap**; ditambah 3 permintaan untuk detail wallet 1 jam terakhir = **21 permintaan** (pagu 40). Dijalankan dari
**laptop** (RPC Arc bisa dijangkau dari laptop; server hanya dipakai untuk mengirim kartu). token0 = USDC (6 des),
token1 = ARGUS (18 des); beli = USDC masuk pool. Harga per swap = |USDC| / |ARGUS| dalam swap itu sendiri.

### 10.1 Per jam, 10 jam terakhir (WIB, label = jam penutup)

| Jam (WIB) | Beli | Jual | **Netto** | Pembeli unik | Penjual unik | Jual ≥$1k | Beli ≥$1k | Harga akhir |
|---|---|---|---|---|---|---|---|---|
| 13:38 | $174,4k | $128,8k | **+$45,6k** | 191 | 27 | 44 ($92k) | 26 ($125k) | $0,01950 |
| 14:38 | $104,4k | $178,5k | −$74,1k | 134 | 23 | 30 ($149k) | 20 ($51k) | $0,01704 |
| 15:38 | $57,6k | $86,6k | −$28,9k | 127 | 27 | 19 ($62k) | 10 ($22k) | $0,01651 |
| 16:38 | $193,9k | $101,7k | **+$92,2k** | 176 | 29 | 25 ($68k) | 39 ($129k) | $0,01910 |
| 17:38 | $199,7k | $160,1k | **+$39,7k** | 172 | 26 | 38 ($102k) | 34 ($119k) | $0,01980 |
| 18:38 | $174,9k | $202,1k | −$27,1k | 145 | 22 | 32 ($161k) | 36 ($111k) | $0,01894 |
| 19:38 | $70,9k | $145,9k | −$75,0k | 96 | 24 | 29 ($122k) | 14 ($42k) | $0,01710 |
| 20:38 | $113,7k | $81,9k | **+$31,8k** | 126 | 32 | 15 ($58k) | 26 ($78k) | $0,01797 |
| 21:38 | $120,8k | $194,2k | −$73,4k | 146 | 18 | 44 ($160k) | 17 ($61k) | $0,01582 |
| **22:38** | $129,3k | $143,3k | **−$14,1k** | **145** | **12** | **30 ($112,7k)** | 25 ($54k) | **$0,01535** |

**Total 10 jam:** beli **$1.363,1k** · jual **$1.437,8k** · **netto −$74,7k** · 4.246 tx beli / 2.283 tx jual ·
jual ≥$1k **312 ($1.094,0k)** vs beli ≥$1k **251 ($806,5k)**. Uang bertiket besar **masih lebih banyak keluar**
(−$287k selisih), sama seperti gambaran 24 jam di bagian 8, tetapi netto total 10 jam jauh lebih kecil
(−$74,7k vs −$355,5k / 24 j) → **tekanan jual melambat, belum berbalik.**

### 10.2 Per 15 menit, 2 jam terakhir

| Jam (WIB) | Beli | Jual | **Netto** | Pembeli unik | Penjual unik | Jual ≥$1k |
|---|---|---|---|---|---|---|
| 20:38–20:53 | $15,6k | $27,9k | −$12,3k | 29 | 3 | 5 |
| 20:53–21:08 | $7,9k | $40,0k | −$32,2k | 32 | 13 | 12 |
| 21:08–21:23 | $36,8k | $68,6k | −$31,8k | 55 | 6 | 17 |
| 21:23–21:38 | $60,6k | $57,8k | +$2,8k | 65 | 6 | 10 |
| 21:38–21:53 | $25,2k | $28,6k | −$3,4k | 49 | 6 | 6 |
| 21:53–22:08 | $39,7k | $71,7k | −$32,0k | 49 | 7 | 14 |
| 22:08–22:23 | $39,8k | $38,3k | +$1,5k | 45 | 5 | 9 |
| **22:23–22:38** | $24,5k | **$4,7k** | **+$19,8k** | 35 | 5 | **1** |

### 10.3 Per 5 menit, 30 menit terakhir

| Jam (WIB) | Beli | Jual | **Netto** | Pembeli unik | Penjual unik | Harga akhir |
|---|---|---|---|---|---|---|
| 22:08–22:13 | $19,3k | $9,0k | +$10,3k | 20 | 3 | $0,014745 |
| 22:13–22:18 | $9,0k | $13,6k | −$4,6k | 18 | 2 | $0,014901 |
| 22:18–22:23 | $11,5k | $15,7k | −$4,2k | 12 | 3 | $0,014771 |
| **22:23–22:28** | $14,1k | $2,9k | **+$11,2k** | 17 | 2 | $0,015104 |
| **22:28–22:33** | $4,9k | $0,3k | **+$4,7k** | 15 | 3 | $0,014940 |
| **22:33–22:38** | $5,5k | $1,6k | **+$4,0k** | 9 | 3 | $0,015355 |

### 10.4 Tren yang diminta

* **Deret jual ≥$1k per jam:** 44 · 30 · 19 · 25 · 38 · 32 · 29 · 15 · 44 · **30** → **tidak mengering di skala jam**.
  Jam terakhir masih **$112,7k** dalam 30 tiket besar.
* **Deret jual ≥$1k per 15 menit:** 5 · 12 · 17 · 10 · 6 · 14 · 9 · **1** → **mengering tajam di ember terakhir**.
* **Netto 15 menit terakhir: +$19,8k (positif)**, dan **tiga ember 5 menit terakhir semuanya positif**
  (+$11,2k · +$4,7k · +$4,0k = +$19,8k / 15 mnt).
* **Rasio pembeli:penjual unik jam terakhir 145:12 = 12,1×** vs rata-rata 10 jam 146:24 = **6,1×** → **±2×**.
  Perhatikan arah penyebabnya: **pembeli unik datar (~145), penjual unik yang menyusut** (32 → 18 → 12).
* **Penjual dominan `0xb92fe925…`** (netto −$365,5k dalam 10 jam; di bagian 8 ia menjual $293k/6 j):
  **$52,7k dalam 1 jam terakhir, tetapi hanya $1,4k dalam 15 menit terakhir.**
* **Treasury/owner `0x7d613c63…`** (+$20,3k / 10 j) **tidak trade sama sekali dalam 1 jam terakhir** — penyangga
  buyback yang disorot bagian 8.4 sedang **diam**, jadi kenaikan 15 menit terakhir **bukan** buyback treasury.
* **Top-20 wallet netto 10 jam:** dalam 1 jam terakhir **6 menambah / 1 mengurangi**, 13 diam. Yang mengurangi
  justru penambah terbesar `0xb3222228…` (−$6,1k).
* **Harga vs zona support $0,014557–0,015717:** min 1 jam **$0,014408** — **sempat tembus ke bawah dasar zona** —
  lalu balik ke **$0,015355**, di dalam zona dan sedikit di atas tengah ($0,015133). Bentuknya **sapuan likuiditas
  di bawah support lalu recovery**, bukan penembusan yang bertahan.

### 10.5 Vonis data

**Pola pra-balik arah SEBAGIAN terlihat.** Empat syarat template OPTIMUS (bagian 9.3):

| Syarat OPTIMUS | ARGUS sekarang | Nilai |
|---|---|---|
| Jual besar 5 → 2 → 0 | per 15 mnt 14 → 9 → **1**; per jam masih **30 ($112,7k)** | **SEBAGIAN** |
| Netto jam terakhir positif | jam terakhir **−$14,1k**; 15 mnt terakhir **+$19,8k** | **SEBAGIAN** |
| Pembeli unik 2× | rasio pembeli:penjual **12,1× vs 6,1×** (karena penjual menyusut) | **YA (lemah)** |
| Top-20 menambah | **6 tambah / 1 kurang** dalam 1 jam | **YA (lemah)** |

Satu kalimat: **pola pra-balik arah SEBAGIAN — netto 15 menit terakhir +$19,8k dengan jual ≥$1k runtuh 14→9→1 dan
penjual dominan berhenti ($52,7k/jam → $1,4k/15 mnt), tetapi jam terakhir masih netto −$14,1k dengan 30 jual ≥$1k
senilai $112,7k, jadi belum seperti OPTIMUS yang berbalik saat jual besar benar-benar nol.** *Info, bukan
rekomendasi.*

❔ **Batas data:** penjual unik kemungkinan tercatat kurang — jual lewat agregator mendarat di alamat router
(104 alamat router terdeteksi sebagai `sender` dan dibuang dari hitungan wallet; 1.085 dari 1.143 pembeli dan 180
dari 257 penjual bisa dikaitkan ke wallet nyata). Rasio pembeli:penjual tetap berlaku karena penyaringan yang sama
dipakai di semua ember.

**Kartu `📊 ARGUS ARUS PER JAM` dikirim** dari server (`kirim-telegram.ts --chat=sinyal,arc`, `nice -n 10`, satu
sesi SSH, tanpa restart): **sinyal msg 69296 · grup ARC msg 69297**.

Catatan operasional: SSH ke 162.243.55.229 **tetap putus-nyambung** (3 dari 5 percobaan timeout); kunci yang dipakai
`~/.ssh/claude_key`, `scp` berhasil lebih dulu lalu `ssh` berhasil pada percobaan berikutnya.

## 11. PENUTUP — pemilik keluar, pengawal dihentikan (18 Sep 2026 ±14:15 WIB)

Pemilik melapor: *"ARGUS tercapai 20M dan exit, sekarang turun lagi."* **Ukuran posisi dan harga fill tidak
pernah diberikan, jadi tidak ada PnL dolar di dokumen ini — hanya persen harga, dan yang tidak terukur ditulis
UNKNOWN.**

### 11.1 Kronologi masuk → keluar (WIB)

| Waktu | Peristiwa | Harga / mcap |
|---|---|---|
| 17 Sep 22:00 | kartu `🔎 CEK CA (permintaan pemilik) — ARGUS` (msg 69051/69052) | $0,01502 · $14,9 jt |
| 17 Sep 22:30 | kartu `📊 ARGUS ARUS WALLET` (69191/69192) — netto −$355,5k/24 j, distribusi | |
| 17 Sep ±22:35 | kartu `📊 ARGUS vs OPTIMUS` (69239/69240) — pola pra-lonjakan OPTIMUS **tidak** terlihat | |
| **17 Sep ±22:38** | **PEMILIK ENTRY** (keputusannya sendiri). Alasan: zona support $0,014557–0,015717, fase kandidat absorpsi, bin arus 15 mnt berbalik (+$19,8k, jual ≥$1k 14→9→1). **Target keluar mcap $20 jt ditetapkan SEBELUM entry.** | **$0,01535 · ±$15,35 jt** |
| 17 Sep 22:39 | kartu `📊 ARGUS ARUS PER JAM` (69296/69297) — "pola pra-balik arah SEBAGIAN" | |
| 17 Sep 22:45:52 | cermin paper **MANUAL #4740** dibuka $40 — **SIMULASI**, harga pool saat pengawal mulai, bukan harga pemilik | $0,016434 |
| 17 Sep 22:5x → 18 Sep 07:41 | pengawal `kawal-argus` mengirim **46 kartu**: 25 distribusi · 11 binNetto · 9 binRasio · 1 ratchet | |
| **18 Sep 00:56:47** | cermin #4740 **ditutup bot sendiri**: `THESIS_STOP — Volume mati: 1 jam 47.127 tinggal 17 % dari saat masuk`, jual $0,0170566, realized **+$0,67 paper** | |
| **18 Sep 01:00** | **PUNCAK harga sesudah entry** (OHLCV 15 mnt pool utama) | **$0,0180043 · $18,00 jt (+17,3 %)** |
| 18 Sep 07:41 | kartu terakhir pengawal; sesudah itu log diam, baris galat terakhir `TypeError: fetch failed` | $0,014985 |
| **18 Sep ±14:15** | **pemilik melapor EXIT** di target resistance $20 jt (harga & ukuran fill UNKNOWN) | — |
| 18 Sep 14:26 | pengawal dihentikan & ditandai tutup (bagian 11.3) | | 
| 18 Sep 14:37 | harga saat laporan exit diproses | **$0,012423 · $12,42 jt (−19,1 % vs entry)** |
| 18 Sep ±14:55 | kartu `✅ ARGUS — POSISI DITUTUP PEMILIK` (msg **72194** sinyal / **72195** grup ARC) | |

### 11.2 Klaim "tercapai 20M" diuji — jujur

**Pool utama `0x6a3bacaa…1e02` tidak pernah menyentuh $0,02 (mcap $20 jt) SESUDAH entry.** Maksimum
terverifikasi adalah **$0,0180043 (mcap $18,00 jt, +17,3 %)** pada 18 Sep 01:00 WIB. Lintasan terakhir ≥ $0,02
terjadi **17 Sep 16:00–18:00 WIB — sebelum entry** (candle 1 jam: H $0,021288 pukul 17:00 WIB). GeckoTerminal
level token memberi gambaran yang sama (harga $0,012575, FDV $11,85 jt saat penutupan ini ditulis).

Karena itu **`hasil_pct` di ledger = UNKNOWN, bukan +30 %**: batas atas yang bisa kami buktikan adalah **+17,3 %**,
dan harga/ukuran fill pemilik tidak kami ketahui. Kemungkinan yang tidak bisa kami pisahkan dari sini: fill di
umpan lain (GMGN/DexScreener — umpan itu pernah 19× terlalu tinggi pada kasus ROI), atau angka mcap $20 jt dibaca
dari sumber dengan supply berbeda. **Kartu penutup meminta pemilik mengirim harga & ukuran fill supaya baris
ledger bisa dikoreksi.** Yang tidak perlu diperdebatkan: harga kini −19,1 % di bawah entry, jadi **keluar lebih
baik daripada menahan sampai jam ini**.

### 11.3 Yang dikerjakan saat penutupan

1. **Pengawal berhenti.** Proses `kawal-argus` (pid 616049) tidak ada lagi di `pgrep`/`ps`; kartu terakhirnya
   07:41 WIB, jadi ia sudah diam ±6,7 jam sebelum perintah berhenti dijalankan 14:26 WIB. Jejak OOM di `dmesg`
   adalah pid **558621** (17 Sep 17:31), bukan pid pengawal.
2. **Config + DB ditandai tutup** (`scripts/tutup-kawal-manual.cjs`): `kawalManual.posisi[0].status="ditutup"`,
   `tutup_pada`, dan karena semua posisi tutup → `kawalManual.aktif=false`; backup `backup/config-<stempel>.json`
   mode 600, isi config tidak pernah dicetak. **Penjaga yang sebenarnya adalah kunci kv
   `kawal_manual_tutup_<ca>`**: skema zod membuang kunci yang tidak dikenal, jadi `status` di config saja tidak
   akan terlihat kode — `daftarPosisi()` kini menyaring CA yang punya kunci itu, sehingga job `kawal-manual`
   tidak membuka kembali pengawasan (dan cermin paper) pada deploy berikutnya.
3. **Cermin paper tidak perlu ditutup ulang**: #4740 sudah ditutup bot 18 Sep 00:56 WIB (THESIS_STOP, +$0,67).
   Riwayatnya dibiarkan apa adanya; `scripts/tutup-cermin-manual.cjs` tersedia untuk kasus berikutnya.
4. **Ledger `keputusan_manual` #1** (migrasi `085_keputusan_manual.sql`, diisi
   `scripts/catat-keputusan-manual.cjs`): alasan masuk & keluar, sumber sinyal, ukuran UNKNOWN,
   `puncak_pasca_masuk` + `puncak_pct` sebagai penguji klaim, dan **50 baris kartu** di
   `keputusan_manual_kartu` (3 sebelum entry, 47 sesudah) — 46 di antaranya kartu pengawal yang dipanen dari log
   oleh `scripts/kartu-dari-log.cjs` (tanggal disusun dari urutan jam karena log hanya menyimpan jam).
5. **Pelacakan 72 jam berjalan**: cron `*/10` menjalankan `scripts/lacak-pasca-exit.cjs` (salinan server di
   `/opt/memehunter/tmp-claude/`, karena `/opt/memehunter` **bukan** checkout git) yang mengisi
   `harga_1j/6j/24j/72j` dari `slot0` pool (cadangan GeckoTerminal) pada +1/+6/+24/+72 jam sesudah exit. Itu
   menjawab "keluar di resistance vs menahan" **untuk satu kasus** — satu baris data, bukan aturan.

### 11.4 Yang BELUM boleh disimpulkan

Satu keputusan tidak membuat aturan exit. Yang layak dicatat sebagai hipotesis untuk baris-baris berikutnya:
(a) target keluar yang ditulis **sebelum** entry membuat exit tidak bergantung pada perasaan saat harga bergerak;
(b) entry di zona support **di dalam BOS_TURUN** memberi pantulan +17,3 % lalu kembali turun ke −19,1 % dalam
16 jam — persis bentuk "tempat harga berhenti sebentar" yang ditulis di bagian 3, bukan pembalikan; (c) kartu
pengawal terbanyak adalah **distribusi** (25 dari 46), dan arah harga mengikutinya. Ketiganya menunggu baris
kedua, ketiga, dan seterusnya di `keputusan_manual` sebelum boleh menjadi aturan.

## 12. KOREKSI PEMILIK, KLAIM @lordjewawut, DAN "DIP PERTAMA" (18 Sep 2026 ±15:30 WIB)

Pemilik mengoreksi bagian 11: **exit-nya di sekitar mcap $17,5 jt, bukan $20 jt.** Ia juga menyebut
**@lordjewawut ikut mengambil ARGUS — entry ≈$15 jt, exit ≈$20 jt** — dan menduga aturannya **berlaku untuk
penurunan PERTAMA**, bukan penurunan kedua (yang sedang berlangsung sekarang).

Semua angka di bawah memakai **pool utama v3 `0x6a3bacaa…1e02`, supply 1.000.000.000 → mcap = harga × 1e9**.

### 12.1 Koreksi exit pemilik: $17,5 jt — **TERVERIFIKASI ADA JENDELANYA**

| Pertanyaan | Jawaban data |
|---|---|
| Sesudah entry (17 Sep 22:38 WIB, $0,01535), apakah mcap pernah ≥ **$17,5 jt**? | **YA — satu jendela tunggal, 18 Sep 00:52 → 01:55 WIB** (40 snapshot berturut-turut) |
| Puncaknya berapa? | **$0,0180043 = $18,00 jt, 18 Sep 01:12 WIB** (+17,3 % dari harga masuk) |
| Sumber independen setuju? | **Tiga setuju:** `token_snapshots` 18,00 jt @01:12 · OHLCV 15 mnt GeckoTerminal 18,00 jt @01:00 (bagian 11.2) · OHLCV 1 mnt GeckoTerminal 17,95 jt @01:35 |
| Apakah mcap pernah ≥ **$20 jt** sesudah entry? | **TIDAK. Nol snapshot, nol bar.** Bagian 11.2 tetap berlaku |

**Konsekuensi untuk ledger:** exit ≈$17,5 jt **bisa terjadi di data kita**, jadi baris `keputusan_manual` #1
tidak lagi UNKNOWN penuh: `keluar_harga = 0,0175` (`keluar_harga_status = DIREKONSTRUKSI`), **`hasil_pct =
+14,0 %`** dari $0,01535 (`hasil_status = PERKIRAAN`). Rentang yang konsisten dengan koreksi pemilik adalah
**+14,0 % … +17,3 %** ($17,5 jt sampai puncak $18,00 jt).

**Yang tetap tidak diketahui, dan jangan dikarang:** pemilik melapor exit **±14:15 WIB**, ±12,5 jam SESUDAH
jendela $17,5 jt menutup (pukul 01:55 WIB harga sudah turun lagi). Waktu LAPOR ≠ waktu FILL. Ukuran posisi
tetap UNKNOWN, jadi tidak ada PnL dolar. Angka +14,0 % adalah **rekonstruksi dari jendela harga**, bukan struk.

### 12.2 Klaim @lordjewawut "entry 15 → exit 20": **COCOK DENGAN JENDELA 17 Sep**

Rencana tangganya (16 Sep 20:17:48 WIB): *"gamble gembel with size $ARGUS @Arguspad 25M - 20M - 15M"*.
Kapan tiap anak tangga benar-benar tersentuh (kunjungan TURUN pertama, bar 5 mnt pool v3):

| Anak tangga | Tersentuh pertama kali | Low bar |
|---|---|---|
| 25 jt | 17 Sep **00:30 WIB** | 24,78 jt |
| 20 jt | 17 Sep **03:50 WIB** | 19,69 jt |
| **15 jt** | 17 Sep **09:45 WIB** | **14,36 jt** |

Sesudah anak tangga 15 jt itu, mcap kembali **≥ $20 jt dua kali**: **17 Sep 16:55–17:15 WIB** (high 20,33 jt)
dan **17 Sep 17:35–18:25 WIB** (high **21,09 jt**).

> **Vonis: urutan 15 → 20 bukan hanya mungkin, jendelanya jelas — 17 Sep 09:45 WIB → 16:55 WIB, jeda ±7 jam
> 10 menit, +41,6 % dari low 14,36 jt (+35,5 % bila entry tepat di 15,00 jt).** Klaim pemilik tentang Jewawut
> **konsisten dengan data harga kita**, tanpa perlu sumber mcap lain.

Catatan penting yang mengubah tafsirnya: **Jewawut keluar SEBELUM pemilik masuk.** Jendela ≥$20 jt terakhir
tutup 17 Sep 18:25 WIB; pemilik masuk 22:38 WIB di 15,35 jt. Mereka **tidak berada di trade yang sama**.

**Sumber mcap yang bisa berbeda (kenapa angka orang lain bisa tidak sama):**
* **FDV agregator vs harga × supply.** Pada 18 Sep ±14:37 WIB GeckoTerminal tingkat token menulis FDV **$11,85 jt**
  sementara harga pool × 1e9 = **$12,58 jt** — selisih ±6 %. Di ambang 20 jt, selisih sebesar itu = ±$1,2 jt.
* **Pool lain.** `arc_pool` memuat **banyak baris pool untuk alamat token yang sama**; harga yang dibaca dari
  pool lain (atau dari copycat di bagian 2.4) tidak sama dengan pool utama v3.
* **Kami memakai harga pool v3.** Bila Jewawut membaca 20M dari GMGN/DexScreener, angkanya bisa lebih tinggi
  maupun lebih rendah — umpan itu pernah 19× terlalu tinggi pada kasus ROI (memori `live-roi-pelajaran`).

### 12.3 Posting Jewawut yang ditemukan (RSS Nitter, 18 Sep ±14:58 WIB)

Instance hidup: **`nitter.meowing.monster` (hanya dari SERVER)**. Dari laptop **tidak ada satu pun** dari 20
instance yang menjawab RSS; `nitter.privacyredirect.com` memasang pemeriksa bot (tidak dilewati, tidak boleh);
`nitter.netbub.com` menyajikan halaman sampah anti-scraper; `xcancel.com` menjawab HTTP 451. Diambil: timeline,
`with_replies`, dan `search/rss` `(from:lordjewawut) (ARGUS OR arguspad)` — jeda 3 dtk per permintaan.
**42 posting unik**, 28 di antaranya baru → `x_sebut` dengan `sumber = nitter-argus`, semua ditandai backfill.

| Waktu UTC | WIB | Kelas | Kutipan (≤200 karakter) |
|---|---|---|---|
| 16 Sep 13:17:48 | **16 Sep 20:17:48** | **plan** | "gamble gembel with size $ARGUS @Arguspad 25M - 20M - 15M 0xece5ca8bf9220718e5727754026757512212cb3c" |
| 16 Sep 14:01:23 | 16 Sep 21:01:23 | komentar (thread ARGUS) | "R to @petsreid\_: kalo suhu sudah bersabda, ane siap jadi kaya raya wkwk" |
| 16 Sep 14:08:22 | 16 Sep 21:08:22 | komentar (thread ARGUS) | "kebetulan saya ngga kena rug bang glow" |
| 16 Sep 14:14:05 | 16 Sep 21:14:05 | komentar (thread ARGUS) | "R to @0xOs13: menurut ane,semua token bisa jadi oke kalo posisi entrynya pas" |
| **18 Sep 05:23:46** | **18 Sep 12:23:46** | **exit** | **"R to @CParlindun45763: udah exit di 20M"** |
| **18 Sep 05:28:29** | **18 Sep 12:28:29** | **exit / retrospektif** | "namanya juga gamble, kalo cuan ya exit wkwk" — **kutipan-diri atas posting rencana ARGUS 16 Sep** |
| 18 Sep 05:31:49 | 18 Sep 12:31:49 | retrospektif (ukuran) | "R to @Avocadozai: entry awal selalu $100 , setelah itu baru 🚀🚀" |
| 18 Sep 05:34:47 | 18 Sep 12:34:47 | retrospektif | "R to @ratelritel: sama2, itu cm kebetulan aja.. mgkn next time bisa rug wkwk" |

Dua baris exit masuk `kol_call` (`id` 101 & 102, `jenis = exit`, `backfill = 1`, **tidak memicu kartu**).

**GAP yang wajib dibaca bersama tabel ini:**
1. **Halaman status Nitter untuk ketiga thread ARGUS menjawab `error-panel`** (dicoba 4×, dua host). Jadi
   **pertanyaan induk di balik "udah exit di 20M" tidak terlihat** dan **balasan orang lain pada thread ARGUS
   tidak bisa dipanen**. Atribusi "20M itu ARGUS" bersandar pada satu hal: **5 menit kemudian ia mengutip
   postingan ARGUS-nya sendiri dengan "kalo cuan ya exit"**. Kuat, tetapi bukan bukti langsung.
2. **Postingnya retrospektif.** Saat ia menulis "udah exit di 20M" (18 Sep 12:23 WIB) mcap sudah **13,2 jt**;
   jendela ≥20 jt terakhir tutup **±18 jam sebelumnya**. Tidak ada kontradiksi — tapi **fill-nya sendiri tetap
   tak terverifikasi**: ia tidak pernah menyebut wallet (sama seperti seluruh §5 `rekam-jejak-jewawut.md`).
3. Zona 25M-20M-15M yang ikut terbawa di teks RSS baris 18 Sep **adalah kutipan tweet lama**, bukan rencana
   baru — kolom zona baris itu sengaja dikosongkan (batas arsip yang sama dicatat di rekam jejak).

### 12.4 Hipotesis "dip pertama" — definisi ditulis lebih dulu

Alat: **`src2/alat/uji-dip-pertama.ts`** (definisi lengkap ada di kepala berkas, ditulis sebelum angka dibaca).
Ringkasnya, tanpa look-ahead:

* **ATH lokal** = bar tertinggi di antara 12 bar kiri & kanan, **baru boleh dibaca pada bar ke-(i+12)**.
* **Dip PERTAMA** = kejadian pertama sesudah ATH itu yang (a) turun ≥ **25 %** dari ATH, (b) berada di **zona
  support valid yang sudah tersedia saat itu** (`deteksiSupport` + `zonaBawahPada` — zona yang buktinya baru
  sah sesudah reversal tidak dipakai mundur), dan (c) **dikonfirmasi 2 bacaan berturut-turut** di zona.
* **Pantulan gagal** = harga kembali jatuh di bawah dasar dip pertama. **Dip KEDUA** = sentuhan zona berikutnya
  sesudah kegagalan itu.
* **Hasil** = kenaikan maksimum dalam 6 jam dan 24 jam; hit = ≥ +20 % / ≥ +50 %. **Baseline** = entry pada grid
  tiap 2 jam di token yang sama, horizon & ambang identik.

### 12.5 Kronologi dip ARGUS

**(a) Sumber pool v3 bar 5 menit + volume (mode ketat, zona VALID):**

| Peristiwa | Waktu WIB | Mcap | Catatan |
|---|---|---|---|
| ATH lokal | 17 Sep 01:40 | 28,21 jt | sah dibaca 02:40 |
| **DIP PERTAMA** | **17 Sep 07:15** | **19,02 jt** | −29,2 % dari ATH · skor zona 35 · **pantulan +21,8 % dalam 6 j** (puncak 23,17 jt @08:10) |
| **DIP KEDUA** | **17 Sep 09:55** | **16,88 jt** | −37,2 % · skor zona 26 · +14,7 % / 6 j · +24,3 % / 24 j |
| entry pemilik | 17 Sep 22:38 | 15,35 jt | **sesudah dip kedua** — kaki ketiga; atau, terhadap ATH baru 20,99 jt (17 Sep 17:45), ini dip PERTAMA episode berikutnya (−26,9 %) |

**(b) Jendela sejak entry pemilik (OHLCV 1 mnt GeckoTerminal, 1.000 bar, 17 Sep 21:54 → 18 Sep 15:29 WIB):**

| Peristiwa | Waktu WIB | Mcap | Catatan |
|---|---|---|---|
| ATH lokal | 18 Sep 01:35 | 17,95 jt | inilah puncak yang menopang koreksi "$17,5 jt" di 12.1 |
| **DIP PERTAMA** | **18 Sep 09:10** | **13,36 jt** | −25,6 % · **pantulan hanya +5,3 % dalam 6 j → GAGAL** |
| **DIP KEDUA = SEKARANG** | **18 Sep 14:55** | **11,18 jt** | −37,7 % dari ATH · harga 15:29 WIB **11,57 jt** |

> **Pembacaan pemilik benar untuk ARGUS:** yang sedang berlangsung memang **dip KEDUA**, dan **dip pertamanya
> (18 Sep 09:10) sudah gagal memantul** (+5,3 % vs +21,8 % pada dip pertama 17 Sep).
> **Zona support valid terdekat sekarang: $0,01078–0,01185 = mcap 10,78–11,85 jt, skor 76** (bar 1 mnt;
> komponen swingLow + pantulanUlang + volumeNode + vwapJangkar + bosChoch + emaDinamis) — **harga sekarang ada
> DI DALAM zona itu**, bukan di atasnya.

❔ **Batas data:** `arc_pool_5m` untuk pool ini **kosong 17 Sep 22:35 → 18 Sep 15:00 WIB** (±16,5 jam;
indexer arc mati, sejalan dengan `TypeError: fetch failed` di log pengawal). Lubang itu ditambal oleh
`token_snapshots` (sampai 09:40 WIB) dan OHLCV GeckoTerminal — bukan oleh tebakan.

### 12.6 Uji lintas token — apakah aturan itu berdiri di luar ARGUS?

**Mode KETAT: n = 0 dari 978 token → BELUM CUKUP DATA, bukan hipotesis terbantah.** Sebabnya struktural dan
sudah diverifikasi: `token_snapshots` tidak menyimpan **volume per bar** maupun **tape wallet**, sedangkan
`support.ts` hanya menyebut zona "valid" bila ada ≥ 2 komponen dari ≥ 2 **keluarga** berbeda. Tanpa volume &
tape, satu-satunya keluarga yang bisa terbentuk adalah `struktur` → **zona valid mustahil**, jadi nol entri.
(ARGUS bisa diuji ketat justru karena `arc_pool_5m` menyimpan `vol_usd` per bar.)

**Mode LONGGAR** (zona skor ≥ 30 yang sudah terkonfirmasi meski belum `valid`; anti-look-ahead tetap berlaku
lewat `tsKonfirmasi`) — dataset **15 hari, 30 Agt → 18 Sep, 978 token** (312 dilewat: < 200 bar):

| Kelompok | Horizon | n | ≥ +20 % | ≥ +50 % | median |
|---|---|---|---|---|---|
| **Dip PERTAMA** | 6 j | 1.510 | **687 = 45,5 %** | 317 = 21,0 % | +16,9 % |
| Dip KEDUA | 6 j | 971 | 379 = 39,0 % | 180 = 18,5 % | +13,0 % |
| Baseline (grid 2 j) | 6 j | 22.166 | 6.074 = 27,4 % | 2.807 = 12,7 % | +4,6 % |
| **Dip PERTAMA** | 24 j | 933 | **574 = 61,5 %** | 363 = 38,9 % | +33,0 % |
| Dip KEDUA | 24 j | 621 | 361 = 58,1 % | 233 = 37,5 % | +28,4 % |
| Baseline | 24 j | 15.857 | 6.758 = 42,6 % | 3.908 = 24,6 % | +13,0 % |

**Uji beda proporsi (z):**

| Perbandingan | 6 j ≥+20 % | 24 j ≥+20 % | 6 j ≥+50 % | 24 j ≥+50 % |
|---|---|---|---|---|
| dip 1 vs dip 2 | **3,19** | 1,34 | 1,52 | 0,56 |
| dip 1 vs baseline | **15,07** | **11,31** | — | — |
| dip 2 vs baseline | **7,89** | **7,65** | — | — |

**Konsentrasi rendah** (jadi ini bukan satu-dua token yang menyetir): hit ≥+20 % tersebar di **377 token unik**
(dip 1, 6 j) dan **247** (dip 2, 6 j); **5 token teratas hanya 5,2–8,9 % dari seluruh hit**; chain campur
(solana · robinhood · bsc · base · arc).

**Vonis jujur:**
1. **Arah aturan pemilik benar di SEMUA sel** — dip pertama ≥ dip kedua ≥ baseline, 6 j maupun 24 j, +20 %
   maupun +50 %. Tidak ada satu pun sel yang membaliknya.
2. **Tetapi besarnya kecil dan hanya 1 dari 4 sel yang signifikan** (6 j ≥+20 %, z = 3,19). Pada 24 jam dan
   pada ambang +50 % selisih dip 1 vs dip 2 ada **di dalam derau** (z = 0,56–1,52).
3. **Yang benar-benar kuat bukan "pertama vs kedua", melainkan "dip di support vs entry acak"** (z = 7,6–15,1
   untuk KEDUA dip). Kalau hanya satu kalimat yang boleh dipakai, itulah kalimatnya.
4. **Seluruh tabel 12.6 memakai support LONGGAR** — lebih lemah daripada yang dipakai bot saat live. Angkanya
   **batas atas kasar**, bukan aturan siap pakai. Sesuai catatan "jangan tambah aturan dulu": **tidak ada
   saringan, varian, atau exit baru yang dipasang dari temuan ini.**
5. Yang akan membuat uji ini sahih: **volume per bar di `token_snapshots`** (atau dataset bar+tape multi-hari
   seperti `arc_pool_5m` tetapi dengan retensi lebih panjang). Sampai itu ada, mode ketat tetap n = 0.

### 12.7 Yang dikerjakan (18 Sep 2026)

1. **`x_sebut`**: 42 posting Jewawut diurai dengan parser kita sendiri (`uraiRssNitter`), **28 baris baru** masuk
   dengan `sumber = nitter-argus`, semuanya backfill, **nol kartu dipicu**.
2. **`kol_call` #101 & #102**: dua posting exit 18 Sep, `jenis = exit`, `backfill = 1`, zona sengaja dikosongkan
   pada baris kutipan-diri.
3. **`keputusan_manual` #1 dikoreksi**: `keluar_harga = 0,0175` · `keluar_mcap = 17.500.000` ·
   `keluar_harga_status = DIREKONSTRUKSI (jendela 18 Sep 00:52-01:55 WIB, pool v3)` · **`hasil_pct = +14,01`** ·
   `hasil_status = PERKIRAAN`. Catatan lama tidak dihapus — koreksi ditambahkan di bawahnya.
4. **Alat baru `src2/alat/uji-dip-pertama.ts`** (definisi ditulis sebelum angka; mode ketat & LONGGAR terpisah).
5. **Kartu `🔎 ARGUS — KOREKSI & DIP PERTAMA`** dikirim dari server (`kirim-telegram.ts --chat=sinyal,arc`,
   `nice`, satu sesi SSH, **tanpa restart**): **sinyal msg 72356 · grup ARC msg 72357**.
6. **Tidak ada** saringan, varian, exit, atau perubahan config yang dipasang dari temuan ini.
