# Playbook Arc — peluncuran chain baru (16 Sep 2026)

Disusun 15 Sep 2026 malam (Opus) untuk bot Meme Coin Hunter dan peninjauan Fable. Modal user: $50 USDC di wallet GMGN Arc.
Aturan dasar: **paper dulu, live bila terbukti**; semua angka di bawah bisa dikalibrasi dari data hari pertama.

## 1. Pelajaran dari peluncuran Robinhood Chain (1 Jul 2026)

| Tanggal | Kejadian | Pelajaran |
|---|---|---|
| 1 Jul | Mainnet publik; meme muncul minggu pertama | Meme datang sendiri walau chain dirancang untuk aset nyata |
| sebelum 1 Jul | Pool CASHCAT dibuat 19 Jun (masa pra-publik) | Token lore sudah ada sebelum publik — pembeli awal sudah di dalam |
| 7–8 Jul | CEO Vlad Tenev: chain "works great for memes too" → CASHCAT +1.700 % dalam 24 jam, $156 jt dalam seminggu | **Katalis = cuitan pendiri/CEO** + **nama lore chain** (CashCat = nama awal Robinhood) |
| 1–11 Jul | Noxa (launchpad pertama) mendominasi lalu berhenti menerima peluncuran (spam bot) | Launchpad pertama belum tentu pemenang |
| 13–15 Jul | Pons diluncurkan 12 hari setelah mainnet; token PONS mulai ±15 Jul | Pemenang launchpad datang **sesudah** hari pertama |
| 17 Jul | PONS dasar $0,0033 (2 hari sesudah listing) | Masuk launchpad token terbaik di **dasar pertama**, bukan saat listing |
| 27 Jul | PONS $0,066 (20×) | |
| awal Agu | Uniswap Pools.trade ambil separuh volume → PONS jatuh ke $0,016 | Persaingan launchpad = drawdown 75 % di tengah jalan |
| 3 Sep | PONS $0,598, mcap $430 jt; $1.000 di 17 Jul ≈ $181.000; 80 % pendapatan untuk buyback & burn | Model **buyback & burn** + dominasi fee = runner jangka minggu |
| Jul–Agu | Long.xyz: meme dipasangkan dengan saham tokenisasi (Artificial Inu/NVDA ATH $325 jt) | **Pasangan saham** = kategori runner khusus chain itu |
| 6 Agu | CASHCAT dibuka di aplikasi Robinhood → +90 % | Listing broker/CEX = gelombang kedua |
| Sep | Pendapatan meme chain turun 73 % dari puncak | Musim meme chain baru berumur beberapa minggu |

Data kita sendiri (Robinhood, dari 31 Agu): posisi masuk saat token > 1 hari rugi bersih; token < 10 mnt & 1–24 jam untung; statistik Dune
yang dibagikan user: 87,8 % profit terjadi ≤ 2 jam umur token, 93,7 % posisi berakhir merah.

## 2. Keadaan Arc sebelum peluncuran (terverifikasi 15 Sep)

- Private mainnet sudah ramai di GeckoTerminal: CRCL/USDC (saham Circle tokenisasi) vol 24 jam ±$220k; LONG/CRCL (Long.xyz versi Arc) +98 %;
  OK/CRCL +1.900 %; ARGUS (Arguspad) FDV $2,5 jt; TOLLY (TollyLabs) FDV $1,7 jt; ARCX10, BARC, PEGD, Coqui, ACAT (bonding curve, likuiditas
  tidak dilaporkan).
- **Kandidat token lore Arc** (sudah ada, banyak salinan!): ARCANINE ("meme pertama di Arc"; USDC pool liq $46k), Architects (program Arc House;
  FDV $664k), AROS "Circle Dog" (foto anjing Circle 2015; janji airdrop 1:1 dari Robinhood), SLJ "Supreme Leader Jeremy" (lelucon CEO Circle).
  Setiap nama punya 2–3 pool (USDC dan CRCL) — **salinan palsu adalah risiko nomor satu**.
- Launchpad: Arguspad, TollyLabs, Long.xyz Arc, Archemist, UBI.fun, Radian (port Pons V2: bonding curve USDC, lulus di 20k USDC ke pool V4
  terkunci, fee 1 %), SushiSwap launchpad (hari pertama), + ±15 lainnya.
- Infrastruktur: DexScreener belum mengindeks Arc; GeckoTerminal ya; GMGN mengenal Arc tapi quote untuk kunci kita 401; FOMO app mendukung Arc
  hari pertama; RPC mainnet publik belum ada (drpc/blockdaemon mainnet butuh otorisasi). Gas USDC ±$0,004 per swap.
- Tidak ada token native ARC → tidak ada "beli koin chain"; spekulasi mengalir ke launchpad token, lore meme, dan pasangan CRCL.

## 3. Pola masuk yang akan dipakai / diamati

| # | Pola | Dari pelajaran | Jalur bot | Status |
|---|---|---|---|---|
| A | **Ikut alert beli KOL copyfomo di Arc** (F4A): umur ≤ 6 jam, MC ≤ $500k, liq ≥ $10k atau (bonding curve) vol 24 jam ≥ $20k, harga ≤ 1,3× harga KOL | Edge terbukti di Solana/RH | Otomatis (paper) | Aktif |
| B | **Launchpad token pemenang** (ARGUS/TOLLY/LONG/ARCH/token Sushi): beli di **dasar pertama** sesudah volume launchpad terbukti ≥ 2 hari memimpin fee | PONS 17 Jul | Manual/kartu; bot mengukur volume per launchpad | Rencana |
| C | **Lore meme + katalis pendiri** (cuitan Jeremy Allaire/Circle/Arc): kartu saat akun resmi menyebut meme; pilih **CA dengan likuiditas USDC terbesar & tertua**, bukan salinan | CASHCAT 7–8 Jul | Kartu (tweet varian T mati → pakai kanal repost bila ada) | Rencana |
| D | **Graduation launchpad** (bonding curve → pool V4 terkunci, pembeli unik ≥ 20/15 mnt) | Token Pons yang lari | Varian GA | Belum dibangun |
| E | **Pasangan CRCL** (meme dipasangkan saham Circle, versi Long.xyz) | Artificial Inu/NVDA | F4A menangkap bila KOL beli | Otomatis lewat A |

Dilarang: beli token "resmi Arc/Circle" tanpa sumber resmi; beli di jam pertama tanpa KOL/volume (pool baru ±34/jam, 98 % mati); rata-rata turun;
masuk token > 24 jam tanpa katalis baru.

## 4. Skenario & respons

| Skenario | Tanda | Respons bot / PM |
|---|---|---|
| S1 Meme meledak hari 1 (seperti RH) | vol Arc > $5 jt/24 jam, banyak alert copyfomo `chain arc` | F4A jalan; arc-siap mengukur 15 posisi; ukuran tetap $8 |
| S2 Arc sepi (institusional, tanpa token native) | alert Arc < 10/hari, vol < $1 jt | Tetap paper; modal $50 tidak dipakai; fokus kembali Solana/RH |
| S3 GMGN quote Arc tetap 401 | /pm "quote belum" | Tidak bisa live lewat bot; user cek setelan API GMGN; opsi manual lewat aplikasi |
| S4 Bridge mahal/antre | biaya bridge > 5 % | Tunggu CCTP resmi; jangan bridge pihak ketiga |
| S5 GeckoTerminal 429 saat ramai | log `fetchTokensGecko batch gagal` beruntun | Harga posisi Arc basi → paper saja; kurangi pemakaian Gecko chain lain; isi RPC mainnet Arc begitu ada (pool on-chain) |
| S6 Salinan token lore / rug | banyak pool nama sama, likuiditas ditarik | F4A hanya CA yang dibeli KOL; skor rug; SL −30 |
| S7 Likuiditas pindah dari RH/Solana | volume RH turun, KOL pindah ke Arc | Rem per chain RH/Sol tetap; Arc live setelah syarat |
| S8 Launchpad pertama berhenti (kasus Noxa) | launchpad pause/eksploit | Jangan pegang token launchpad pertama lebih dari rencana; tunggu pemenang minggu 2 |
| S9 Katalis pendiri | cuitan Allaire/Circle soal meme | Kartu manual ke user; bot tidak mengejar > 1,3× |

## 5. Syarat live Arc (tidak berubah)
Quote GMGN Arc OK + ≥ 15 posisi paper F4A tutup + PnL per $8 > 0 + menang ≥ 50 % → kartu "ARC SIAP LIVE" → uji satu beli kecil (desimal USDC
18 native vs 6 ERC-20) → `gmgnTrade.chains += arc`. Ukuran $8, maks 4 posisi, rem $15/hari & $25/7 hari.

## 6. Tugas Fable (16–17 Sep)
1. Baca `/pm` & log `arc-siap`; hitung alert copyfomo Arc per jam dan pembagian launchpad.
2. Bangun varian GA (graduation) & kartu lore/katalis bila S1.
3. Isi `fomoWallet.rpc.arc` begitu RPC mainnet publik ada; uji `hargaPoolOnChain("arc", …)`.
4. Uji jalur eksekusi Arc (quote → swap $1) bila quote OK; putuskan live.

## Sumber
- [KuCoin: CASHCAT meme pertama Robinhood Chain $100 jt dalam seminggu](https://www.kucoin.com/news/flash/robinhood-s-new-chain-sees-first-meme-coin-cashcat-surge-to-100m-in-one-week)
- [CryptoTicker: Robinhood Chain memecoins explained](https://cryptoticker.io/en/robinhood-chain-memecoins-explained/)
- [CoinDesk: CASHCAT & TVL Robinhood Chain (5 Agu)](https://www.coindesk.com/markets/2026/08/05/cashcat-jumps-120-in-a-week-as-robinhood-chain-tvl-hits-usd774-million)
- [CoinDesk: aplikasi pembuat memecoin jadi penghasil fee teratas (3 Sep)](https://www.coindesk.com/tech/2026/09/03/a-memecoin-making-app-becomes-crypto-s-top-fee-generators-as-robinhood-chain-activity-explodes)
- [Yahoo Finance: Pons, meme coin Robinhood Chain](https://finance.yahoo.com/markets/crypto/articles/pons-robinhood-chain-meme-coin-204604745.html)
- [The Defiant: Pons ambil dua pertiga fee launchpad](https://thedefiant.io/news/blockchains/robinhood-chain-dex-volume-hits-usd1-49-billion-as-pons-takes-two-thirds-of-launchpad-fees)
- [AirdropAlert: perang launchpad Robinhood](https://airdropalert.com/blogs/robinhood-launchpads/)
- [KuCoin: meme berpasangan saham Robinhood](https://www.kucoin.com/blog/robinhood-stock-paired-meme-coins)
- [Decrypt: Robinhood Chain, meme & RWA](https://decrypt.co/376689/morning-minute-robinhood-chain-levels-up-as-memes-and-rwas-soar)
- [Arc blog: mainnet 16 Sep 2026](https://www.arc.io/blog/arc-mainnet-goes-live-on-september-16-2026)
- [The Defiant: Circle menargetkan 16 Sep](https://thedefiant.io/converge/blockchains/circle-targets-sept-16-for-arc-public-mainnet-launch)
- [AirdropAlert: peluncuran mainnet Arc](https://airdropalert.com/blogs/arc-mainnet-launch/)
- [BeInCrypto: Arc mainnet & trader meme](https://beincrypto.com/circle-arc-mainnet-meme-coin-traders/)
- [CoinEdition: Arc vs Robinhood Chain](https://coinedition.com/crypto-live-news/arc-vs-robinhood-chain-can-circles-network-capture-meme-momentum/)
- [UniswapX playbook chain Arc](https://github.com/Uniswap/UniswapX/blob/main/playbook/chains/arc.md)
- [Docs Arc: connect to Arc](https://docs.arc.io/arc/references/connect-to-arc)
- [Radian (port Pons V2 untuk Arc)](https://github.com/adrianhihi/radian)
- GeckoTerminal API `networks/arc` (dicek langsung 15 Sep).
