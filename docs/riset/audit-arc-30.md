# Audit 30 pool Arc — sel sniper Riset N (rancangan Astra §B)

Dijalankan 2026-09-17T08:37:50.882Z oleh Claude (pelaksana). Sel yang diaudit: **pool V4/USDC baru, tanpa hook,
likuiditas awal $5–20k, masuk +10 dtk, exit SL −40 / TP +200 jual 100 % / hard exit 5 mnt** —
baris `docs/riset/hasil-n.md` §3b yang berbunyi **n 168 · +$1.475,56 · menang 89 %** (dan yang menjadi dasar
varian paper AS di `config.ts`). Sumber: `scratchpad/arc-lahir.db` (swap/Initialize/ModifyLiquidity riset),
`src2/alat/bt-arc-lahir.ts` sebagai model pembanding, dan **541 + 18 permintaan RPC `rpc.mainnet.arc.io`**
(serial, jeda ≥ 430 ms) untuk state historis, log, transaksi, struk dan bytecode.

Sampel terstratifikasi 10 profit / 10 loss / 10 unresolved dari 168 kandidat, **seed 20260917** (LCG
`s = (s·1103515245 + 12345) mod 2^31`, pengambilan tanpa pengembalian atas daftar yang diurut menurut pool id).
Definisi *unresolved* = posisi yang tidak pernah dipicu SL/TP/time-stop sehingga ditandai ke harga swap terakhir
("mati"/"akhir jendela"), atau tidak punya swap sesudah blok masuk. Sampel ini **diagnosis, bukan penaksir win
rate populasi** — angka populasi di §8 dihitung ulang atas seluruh 168 kandidat.

## 0. Putusan singkat

1. **Ada satu pelanggaran kausal yang SAMA pada hampir semua pemenang.** 156 dari 168 pool (93 %) likuiditasnya
   **ditarik habis** oleh LP dalam jendela 60 menit (median +259 dtk sejak lahir), dan **swap terakhir terjadi median 5 detik sebelum penarikan itu**
   (p10 1 dtk, p90 11 dtk). Model `bt-arc-lahir` tidak pernah melihat penarikan — kolektor riset sengaja hanya
   menyimpan `delta > 0` dan satu baris per pool — sehingga 95 posisi "mati" (+$612,57) ditandai ke harga
   terakhir yang hanya hidup beberapa detik sebelum likuiditasnya lenyap.
2. **Hard exit 5 menit tidak dijalankan.** Di `simulasiSatu` time-stop hanya berlaku bila `s.h < hargaMasuk·1,1`;
   posisi yang sedang untung ditahan sampai swap terakhir jendela (maks +681 dtk). Dengan hard exit 5 menit
   **tanpa syarat** — sebagaimana spec varian AS (`as.timeStopMenit = 5`) — **69 dari 155 posisi masih terbuka
   saat LP menarik likuiditas** dan tidak punya pasar untuk menjual.
3. **13 dari 168 "trade" tidak bisa diisi sama sekali**: likuiditas AKTIF pool di blok keputusan = 0 (rentang LP
   tidak mencakup harga saat itu). Model memakai `liquidity` dari event Swap PERTAMA — yaitu keadaan SESUDAH
   swap itu — untuk mengarang kedalaman $5k+ pada pool yang saat kita "membeli" masih kosong.
4. **168 kandidat bukan 168 kesempatan independen.** 149 dari 168 token memakai **bytecode yang persis sama**
   (131 byte, klaster `0xb37bb4c9…`), 167 dari 168 event LP datang dari **satu position manager**
   `0x6049c9a0e26405c0985f9e3685c87d0ae917f82b`, dan 147 pool memakai **tiga nilai likuiditas identik**
   dengan fee 1 %, tickSpacing 200 dan rentang penuh. Setoran USDC-nya pun identik sampai desimal terakhir
   (7000,5333285 USDC). **Keluarkan klaster dominan itu dan sel tinggal n = 6, net −$10,67.**
5. **Latensi +10 dtk mustahil dengan kolektor yang ada** (`arcSwap.intervalDetik = 60`); Riset W
   (`docs/riset/hasil-w-wss-arc.md`) menunjukkan WSS Arc menutup celah itu, tetapi waktu KIRIM tx Arc masih
   belum pernah diukur. Sebagai batas bawah kelayakan: pada +60 dtk hasil terkoreksi **−$29,56** (n 130),
   pada +120 dtk (`as.maksJedaDetik`) **−$307,19** (n 115). Jadi seluruh nilai sel bergantung pada beberapa
   puluh detik pertama, bukan pada tesis harga.

Yang **tidak** terbukti salah: identitas ekonomi (chain 5042, USDC asli), aritmetika dampak harga, arah
base/quote, desimal, model biaya gas, dan label `$5–20k` pada pool template dominan. Rinciannya di §1–§6.

## 1. Identitas ekonomi (pemeriksaan 1)

| pemeriksaan | hasil |
|---|---|
| `eth_chainId` | **0x13b2 = 5042** ✅ sesuai Arc mainnet |
| quote token sisi 0 | `0x0000…0000` = mata uang **native** V4. `tx.value` sebuah swap = persis nilai mutlak amount0 (412641665222483733345 wei) → native dibayar langsung, **18 desimal** ✅ |
| quote token ERC-20 | `0x3600…0000` → `decimals()` = **6**, `symbol()` = **USDC** ✅ |
| `0xffff…fffe` | **tidak ada kode** di alamat ini (`eth_call` mengembalikan `0x`) — bukan kontrak USDC Arc; sentinel V4 untuk native adalah `address(0)`, dan itulah yang dipakai 167 dari 168 pool sel ini |
| pool id | `keccak256(abi.encode(c0,c1,fee,tickSpacing,hooks))` dihitung ulang lokal: **168/168 cocok** ✅ |
| hook | 168/168 = `0x0` (sesuai definisi sel) ✅ |
| fee pool | 154 pool 1,0 %; 7 pool 0,25 %; **6 pool > 1 %** (2,75 %–5,0 %) — melanggar saringan beku `as.feeMaksPct = 1` tetapi tetap masuk sel §3b |
| gas nyata | struk swap: 144.960–204.653 gas × 20–51 gwei = **$0,0029–$0,0104/tx**; model memakai $0,004/tx → wajar ✅ |

Nilai USDC di pool **nyata**: transaksi peluncuran pool template mengirim `value = 7000533328500000000000`
(= 7000,5333285 USDC native) ke position manager. Jadi label "$5–20k" bukan angka karangan pada template dominan.

## 2. Urutan waktu & kapan kolektor kita benar-benar tahu (pemeriksaan 2)

Urutan pada pool template (contoh `0xa2b23a96…`, token `musebook`):

| peristiwa | blok | Δ dtk | bukti |
|---|---|---|---|
| Initialize + ModifyLiquidity (+1.289.941.768.576.332.479.711.138, rentang −887200..887200) | 21276089 | 0 | tx `0xdad610b8…`, satu transaksi, `value` 7000,53 USDC |
| swap ke-1 (beli $508,61) | 21276106 | +8,6 | h 1,149× |
| **blok keputusan model (+10 dtk)** | 21276109 | +10,1 | state rantai `eth_getStorageAt`: sqrt 13619256790699017153620641188940, tick 102943, L 1,2899e24 |
| exit TP (+200 %) | 21276148 | +71 | h 3,39× |
| **ModifyLiquidity −1.289.941.768.576.332.479.711.138 (LP ditarik habis)** | 21276910 | **+416** | tx `0xa7a0df5f…`, pengirim sama |

**Kapan kolektor kita menerimanya.** Job `arc-swap` di produksi berjalan `intervalDetik = 60` (config.ts), 4
permintaan RPC per tick dengan `jedaRpcMs = 400`. Keterlambatan deteksi karena itu **seragam 0–60 dtk + ~2 dtk
pemrosesan**; rata-rata ≈ 32 dtk, terburuk ≈ 62 dtk. Varian AS sendiri mengizinkan `maksJedaDetik = 120`.
Titik masuk "+10 dtk" **tidak dapat dicapai oleh kolektor itu** — sejalan dengan Riset W yang mengukur
"kesempatan tercapai: poll 60 dtk 0 %". Riset W juga menunjukkan jalan keluarnya (WSS Arc, deteksi < 1 dtk,
Initialize + ModifyLiquidity pada tx yang sama di 99,1 % pool), tetapi waktu kirim transaksi Arc belum diukur
sama sekali. Karena itu §8 melaporkan hasil pada +10/+30/+60/+120 dtk secara berdampingan: +10 dtk adalah
skenario TERBAIK yang hanya mungkin setelah WSS terpasang DAN pengiriman tx terbukti < ~1 dtk.

Satu optimisme kecil yang tersisa di model: titik masuk dianggap terisi **sebelum** swap mana pun di blok yang
sama dengan blok masuk. Urutan di dalam blok tidak dijamin; ini tidak dikoreksi dan menguntungkan model.

## 3. Rekonstruksi state entry (pemeriksaan 3)

State sebelum keputusan direkonstruksi dua cara dan dibandingkan:
(a) dari `eth_getStorageAt` PoolManager slot `keccak256(poolId ‖ 6)` (slot0 = sqrtPriceX96/tick/lpFee) dan
slot+3 (liquidity) pada blok `blokMasuk − 1`, untuk 30 pool sampel; (b) offline untuk seluruh 168 kandidat dari
**semua** event ModifyLiquidity (42.318 event, 29.071 pool, **5.965 di antaranya delta negatif**) yang disapu
ulang dari rantai, dijumlahkan per tick aktif.

| temuan | angka |
|---|---|
| L pra-swap-1 model (= `liquidity` event Swap pertama) vs delta ModifyLiquidity | **165/165 identik** → pada pool yang memang punya likuiditas, label `$5–20k` TIDAK memakai keadaan sesudah swap ✅ |
| kedalaman $ model vs rantai di blok keputusan (selisih > 2 %) | **0 dari 155** ✅ |
| sqrt/tick/lpFee storage vs event (30 sampel) | cocok, kecuali 2 pool yang harganya sudah bergerak di blok lahirnya sendiri |
| **likuiditas AKTIF = 0 di blok keputusan** | **13 dari 168 (8 %)** ❌ tidak bisa diisi; model tetap membukukan trade (net model −$10,76) |
| pool yang lolos sel hanya lewat fallback `p.likAwal` ATAU `sw[0].likUsd` (likAwal = 0) | **18 dari 168** ❌ look-ahead: kedalaman diambil dari swap yang terjadi SESUDAH titik masuk |
| USDC nyata di pool pra-masuk, p10/median/p90 | $199 / $6.652 / $7.705 |
| pool yang USDC NYATA-nya di luar $5–20k padahal lolos saringan | 6 |

Artinya pemeriksaan 3 lolos **untuk template dominan** dan gagal untuk ekor: pada pool berentang sempit yang
rentangnya tidak mencakup harga lahir (mis. `0xd165504d…` tick0 336241, rentang LP 321750..336050, `value` setor
= 0), model mengarang kedalaman $5.481 dari swap yang baru terjadi 6.000 blok kemudian.

## 4–5. Beli & jual yang bisa dieksekusi (pemeriksaan 4 dan 5)

Rumus model `harga = spot·(1 + M/L$)` diturunkan ulang dari matematika V4 untuk likuiditas konstan:
untuk USDC = currency0, `1/√P' = 1/√P + Δx/L` sehingga harga rata-rata isi = `1/(√P·√P') = spot·(1 + Δx/L$)`.
**Rumusnya eksak, bukan hampiran** — selama L tidak berubah selama swap kita. Di sel ini **L konstan sepanjang
jendela pada 168 dari 169 pool** (147 pool berentang PENUH −887200..887200), jadi tidak ada tick crossing yang
membuatnya meleset. Rumus jual model eksak dengan turunan yang sama.

| pemeriksaan | hasil |
|---|---|
| dampak order sendiri terhadap swap berikutnya | $8 pada kedalaman $7.504 = **0,10 %** geseran; $40 = 0,53 %. Swap lanjutan diputar ulang apa adanya → bias ada tetapi terbatas ✅ |
| quote gagal = tidak fill | ❌ model tidak menerapkannya (13 kasus, §3) — dikoreksi di §8 |
| TP terlihat di midprice vs benar-benar bisa dijual | hasil jual dibatasi min(keluaran, USDC di pool); audit menambahkan USDC yang **kita setor sendiri** ke batas itu (model lupa) — perbedaan < $0,05/posisi |
| jumlah token yang betul-betul dimiliki | contoh: $7,836 masuk → **231.307,02 token** (18 desimal, verifikasi `decimals()` on-chain) |
| hard exit 5 menit punya state saat exit | ❌ **tidak berlaku bila harga > +10 %** (`!tp1Kena && s.h < hargaMasuk*1.1`). 21 dari 95 posisi "mati" keluar > 300 dtk, maksimum 681 dtk |
| pool tanpa aktivitas berikutnya tetap di ledger | ✅ ada di ledger, tetapi ditandai ke **harga swap terakhir**, bukan ke state saat hard exit — dan harga itu median hanya 5 dtk sebelum LP ditarik |

## 6. Atribusi PnL (pemeriksaan 6)

Contoh `0xa2b23a96…`, modal $8, masuk +10,1 dtk, keluar TP +71 dtk:

| pos | nilai |
|---|---|
| modal | $8,0000 |
| − fee pool 1 % | −$0,0800 |
| − fee pelaksana 1 % | −$0,0800 |
| − gas | −$0,0040 |
| = masuk efektif | $7,8360 |
| harga isi (indeks) | 1,1514× (spot 1,1490× + dampak 0,10 %) |
| token diterima | 231.307,02 |
| harga jual (indeks) | 3,3909× |
| kotor jual − fee pool/pelaksana − gas | $22,5968 |
| **net** | **+$14,5968** (model: +$14,59 — selisih $0,01) |

Pemeriksaan lain: **arah base/quote** benar (delta USDC negatif = USDC dibayar = beli; diverifikasi dengan
`tx.value` = nilai mutlak amount0); **desimal** benar (native 18, ERC-20 6, dan indeks harga adalah rasio sehingga desimal
token tidak masuk); **double counting TP tidak ada** karena AS menjual 100 % sekaligus (`porsi = 1`);
**pembulatan** tidak material karena rumus float model identik secara aljabar dengan matematika V4 pada L konstan.
Selisih PnL model−audit pada 30 sampel praktis nol SELAMA state entry benar dan penarikan LP belum terjadi;
seluruh selisih besar berasal dari dua sebab struktural (no-fill dan rug), bukan dari aritmetika.

## 7. Ketergantungan / klaster (pemeriksaan 7)

| klaster bytecode token | n | net model $8 | panjang kode |
|---|---|---|---|
| `0xb37bb4c90b92c096…` | 149 | +1510.07 | 131 byte |
| `0x3684b7d8d0647a72…` | 4 | -1.85 | 45 byte |
| `0xfb3bb89319a1fe28…` | 1 | -0.23 | 7154 byte |
| `0xbd26e166be0ee987…` | 1 | -7.53 | 7154 byte |
| `0xfa461b258330b664…` | 1 | -7.52 | 7154 byte |
| sisanya (12 klaster lain, hampir semua tunggal) | 12 | — | — |

| template (fee / tickSpacing / rentang LP / ΔL) | n | net model $8 |
|---|---|---|
| `10000 / 200 / -887200..887200 / 1289941768576332479711138` | 73 | +938.65 |
| `10000 / 200 / -887200..887200 / 1190371695223722967031224` | 54 | +383.73 |
| `10000 / 200 / -887200..887200 / 381691174629175831564294` | 20 | +165.39 |
| `2500 / 25 / -160100..122050 / 2237951930639278694508308` | 5 | -30.79 |
| `10000 / 200 / -887200..398200 / 2257507369114461146` | 3 | -0.06 |
| `10000 / 200 / null..null / ` | 2 | +22.31 |

- **Position manager LP: 167/168 = `0x6049c9a0e26405c0985f9e3685c87d0ae917f82b`** (1 pool lewat
  `0xbe291597e2…`).
- Deployer selalu dompet segar: `nonce = 3` pada tiga tx peluncuran yang diperiksa, alamat berbeda-beda,
  setoran identik 7000,5333285 USDC → **satu operator dengan banyak dompet**, bukan banyak peluncur independen.
- Simbol token berulang di hari yang sama (`musebook`, `万事币`, `PANCHU`, `DUKE`, `PI`, `Minara`) dengan
  `totalSupply` 1e27 yang sama.
- tick0 hanya tiga nilai untuk 149 pool: 104332 (75), 104455 (54), 81705 (20).

**Konsekuensi:** 168 kandidat ≈ **satu produk launchpad yang diputar 149 kali dalam 6,7 jam**. Hasilnya berkorelasi
total: kalau operator itu mengubah parameter atau berhenti, seluruh "edge" hilang sekaligus. Uji dua paruh waktu
dan "jam terbesar 18 %" pada Riset N **tidak** mengukur kemandirian ini — kedua paruh berisi klaster yang sama.

## 8. Hasil 168 kandidat SETELAH koreksi

Koreksi yang diterapkan: (a) likuiditas aktif dari **seluruh** posisi LP termasuk delta negatif; (b) quote gagal
(L aktif 0) = **tidak fill**, bukan trade; (c) **hard exit 5 menit tanpa syarat** sesuai spec AS; (d) penarikan
likuiditas sebelum exit = posisi tidak bisa dijual (nilai 0); (e) batas jual memakai USDC nyata semua posisi +
setoran kita sendiri. Kolom *optimis* memberi model **keuntungan look-ahead**: kita dianggap selalu sempat keluar
tepat sebelum LP ditarik — batas atas, bukan hasil yang bisa dicapai.

| skenario (modal $8) | n isi | no-fill | rug saat posisi terbuka | net $ | tanpa-terbaik $ | paruh1/paruh2 $ | menang |
|---|---|---|---|---|---|---|---|
| **model `bt-arc-lahir` apa adanya, +10 dtk** | 168 | 0 | 0 | +1475.56 | +1460.23 | +748.61/+726.94 | 89 % |
| audit +10 dtk | 155 | 13 | 69 | +540.27 | +522.56 | +298.66/+241.61 | 52 % |
| audit +30 dtk | 148 | 20 | 71 | +200.62 | +182.38 | +162.14/+38.48 | 46 % |
| audit **+60 dtk (latensi kolektor nyata)** | 130 | 38 | 57 | -29.56 | -49.15 | -20.82/-8.74 | 48 % |
| audit +120 dtk | 115 | 53 | 54 | -307.19 | -314.64 | -144.09/-163.10 | 40 % |
| audit +10 dtk — *optimis (look-ahead rug)* | 155 | 13 | 0 | +1475.18 | +1457.48 | +744.30/+730.88 | 95 % |
| audit +60 dtk — *optimis (look-ahead rug)* | 130 | 38 | 0 | +620.05 | +600.45 | +286.30/+333.74 | 90 % |

Modal $40 (dampak harga lebih besar): +10 dtk **+2687.35**, +60 dtk **-183.46**
(optimis: +7315.10 dan +3043.36).

### Setelah klaster dominan dikeluarkan

| skenario | klaster `0xb37bb4c9…` (n / net) | sisanya (n / net) |
|---|---|---|
| audit +10 dtk, $8 | 149 / +550.93 | **6 / -10.67** |
| audit +30 dtk, $8 | 137 / +206.95 | **11 / -6.33** |
| audit +60 dtk, $8 | 116 / -42.42 | **14 / +12.86** |
| audit +120 dtk, $8 | 97 / -306.49 | **18 / -0.70** |

Tanpa klaster dominan, n turun jauh di bawah syarat lib-bt (n ≥ 30) pada +10 dtk dan tandanya tidak stabil
(+10 dtk −$10,67 · +30 dtk −$6,33 · +60 dtk +$12,86 · +120 dtk −$0,70). **Tidak ada bukti edge di luar satu
launchpad itu.**

### Konteks semesta

`hasil-n.md` §1 melaporkan "likuiditas ditarik (L turun > 90 %) **0,2 %**". Dari sapuan event ModifyLiquidity
yang sesungguhnya: **306 dari 3465 pool ber-swap (8.8 %)** likuiditasnya ditarik, median +471 dtk.
Di dalam sel pemenang angkanya **93 %** — jadi saringan "$5–20k + tanpa hook" justru memilih pool yang paling
pasti dirug. Angka 0,2 % muncul karena L dibaca dari event Swap, dan setelah likuiditas ditarik pool tidak
menghasilkan swap lagi sehingga penurunannya tidak pernah terlihat.

## 9. Tabel 30 pool

Kode error: **E1** likuiditas aktif 0 di blok keputusan (tidak bisa diisi) · **E2** masuk sel lewat fallback
`likAwal → L swap pertama` (look-ahead) · **E3** exit model melewati hard exit 5 menit · **E4** exit model =
harga ≤ 30 dtk sebelum LP ditarik · **E5** penarikan LP tidak terekam DB riset · **E7** klaster launchpad
dominan · **E8** fee pool > 1 % (melanggar saringan beku AS).

| # | pool | strata | simbol | fee | USDC label model | USDC nyata (rantai) | LP ditarik (+dtk) | net model $8 | alasan model | net audit +10 dtk | net audit +60 dtk | selisih model→audit | error |
|---|---|---|---|---:|---:|---:|---:|---:|---|---:|---:|---:|---|
| 1 | `0xa2b23a96…` | profit | musebook | 1.00 % | 7,001 | 7,504 | 416 | +14.59 | TP | +14.60 | +6.85 | +0.00 | E5, E7 |
| 2 | `0xe13b0492…` | profit | 万事币 | 1.00 % | 7,001 | 7,745 | 436 | +13.00 | TP | +13.00 | +7.73 | +0.00 | E5, E7 |
| 3 | `0x91172b1c…` | profit | musebook | 1.00 % | 7,001 | 7,447 | 171 | +14.10 | TP | +14.11 | -8.00 (rug) | +0.00 | E5, E7 |
| 4 | `0x54d363fd…` | profit | 万事币 | 1.00 % | 7,001 | 7,473 | 419 | +14.99 | TP | +15.96 | +5.54 | +0.97 | E5, E7 |
| 5 | `0x843a44b4…` | profit | PI | 1.00 % | 6,421 | 6,631 | 676 | +14.37 | TP | +10.62 | +6.34 | -3.75 | E3, E5, E7 |
| 6 | `0x1f1f3a86…` | profit | MOTH | 1.00 % | 7,001 | 7,734 | 471 | +14.99 | TP | +16.00 | +9.41 | +1.00 | E5, E7 |
| 7 | `0x56b94db8…` | profit | 万事币 | 1.00 % | 7,001 | 7,685 | 414 | +13.22 | TP | +13.22 | +5.74 | +0.00 | E5, E7 |
| 8 | `0x8b13253b…` | profit | KEVIN | 1.00 % | 7,001 | 7,385 | 455 | +14.18 | TP | +14.18 | +13.84 | +0.00 | E5, E7 |
| 9 | `0x251948ec…` | profit | PANCHU | 1.00 % | 6,421 | 6,569 | 698 | +14.85 | TP | +10.42 | +3.62 | -4.43 | E3, E4, E5, E7 |
| 10 | `0x8368dd70…` | profit | Bob | 1.00 % | 7,001 | 7,416 | 411 | +14.99 | TP | +16.30 | +8.21 | +1.31 | E5, E7 |
| 11 | `0xbb369e3a…` | loss | SWAN | 0.25 % | 0 | 102 | — | -7.52 | time stop | -0.54 | -0.24 | +6.98 | E2, E3 |
| 12 | `0xd165504d…` | loss | DUKE | 2.75 % | 0 | 0 | — | -0.43 | time stop | tidak fill | tidak fill | +0.43 | E1, E2, E3, E8 |
| 13 | `0x06bf498d…` | loss | ACASH | 0.25 % | 0 | 102 | — | -7.52 | time stop | -0.24 | -0.24 | +7.28 | E2, E3 |
| 14 | `0x170ec438…` | loss | PANCHU | 0.00 % | 0 | 0 | — | -8.00 | time stop | tidak fill | -0.17 | +8.00 | E1, E2, E3 |
| 15 | `0xe13db6d9…` | loss | Minara | 2.94 % | 0 | 0 | 656 | -0.40 | time stop | tidak fill | -0.61 | +0.40 | E1, E2, E3, E5, E8 |
| 16 | `0x312a061c…` | loss | ARCHITECTS | 3.00 % | 0 | 0 | — | -0.63 | time stop | tidak fill | tidak fill | +0.63 | E1, E2, E3, E8 |
| 17 | `0x93b0b6da…` | loss | PAJEET | 1.00 % | 0 | 0 | — | -7.04 | time stop | tidak fill | -0.63 | +7.04 | E1, E2, E3 |
| 18 | `0x93e6c466…` | loss | DUKE | 5.00 % | 0 | 0 | 589 | -0.47 | time stop | tidak fill | -1.00 | +0.47 | E1, E2, E3, E5, E8 |
| 19 | `0x4616f68c…` | loss | DUKE | 4.99 % | 0 | 824 | 576 | -0.96 | time stop | -0.87 | -0.91 | +0.09 | E2, E3, E5, E8 |
| 20 | `0x3e2eba3a…` | loss | TAPEDOG | 1.00 % | 0 | 0 | — | -7.77 | time stop | tidak fill | -0.32 | +7.77 | E1, E2, E3 |
| 21 | `0xff97e9ba…` | unresolved | PI | 1.00 % | 6,421 | 6,627 | 416 | +11.06 | mati | +10.30 | +5.38 | -0.76 | E3, E4, E5, E7 |
| 22 | `0xd3b94ead…` | unresolved | 跳蛛 | 1.00 % | 7,001 | 7,846 | 40 | +4.83 | mati | -8.00 (rug) | tidak fill | -12.83 | E4, E5, E7 |
| 23 | `0xeb402136…` | unresolved | 万事币 | 1.00 % | 7,001 | 7,558 | 73 | +12.94 | mati | -8.00 (rug) | -8.00 (rug) | -20.94 | E4, E5, E7 |
| 24 | `0x29d847a0…` | unresolved | PANCHU | 1.00 % | 6,421 | 6,620 | 656 | +13.69 | mati | +8.67 | +1.63 | -5.02 | E3, E4, E5, E7 |
| 25 | `0x755951ab…` | unresolved | Minara | 1.00 % | 6,421 | 6,540 | 483 | +11.92 | mati | +8.98 | +4.52 | -2.94 | E3, E4, E5, E7 |
| 26 | `0xabb881a6…` | unresolved | ASTOCK | 1.00 % | 6,421 | 6,654 | 191 | +7.03 | mati | -8.00 (rug) | -8.00 (rug) | -15.03 | E4, E5, E7 |
| 27 | `0x1d5f926f…` | unresolved | PI | 1.00 % | 6,421 | 6,664 | 640 | +9.52 | mati | +7.75 | +4.22 | -1.78 | E3, E4, E5, E7 |
| 28 | `0xdfc3c30f…` | unresolved | PI | 1.00 % | 6,421 | 6,599 | 291 | +8.83 | mati | -8.00 (rug) | -8.00 (rug) | -16.83 | E4, E5, E7 |
| 29 | `0xee709b90…` | unresolved | PANCHU | 1.00 % | 6,421 | 6,592 | 78 | +3.12 | mati | -8.00 (rug) | -8.00 (rug) | -11.12 | E4, E5, E7 |
| 30 | `0x44670fd0…` | unresolved | Minara | 1.00 % | 6,421 | 6,661 | 99 | +4.12 | mati | -8.00 (rug) | -8.00 (rug) | -12.12 | E4, E5, E7 |

Ringkasan kategori pada 30 sampel: E1 7 · E2 10 · E3 16 · E4 11 · E5 23 · E7 20 · E8 5.
Status dapat dieksekusi: **17/30 bisa diisi pada +10 dtk**, 7 tidak, 6 terjebak penarikan LP.

## 10. Apa yang harus diperbaiki sebelum angka Riset N dipakai lagi

1. `src2/alat/ambil-arc-swap.ts` dan kolektor produksi `arc_pool_liq` **harus menyimpan delta negatif** dan
   **semua** posisi per pool (bukan satu baris PRIMARY KEY pool_id). Tanpa itu tidak ada backtest Arc yang sah.
2. `bt-arc-lahir.ts`: likuiditas aktif harus dihitung dari posisi + tick, bukan dari `liquidity` event Swap
   pertama; L aktif 0 di titik masuk = **tidak fill**.
3. Hapus syarat `s.h < hargaMasuk*1.1` pada time-stop, atau ubah nama exit-nya — spec AS menjanjikan hard exit
   5 menit dan hasil in-sample bergantung pada fakta bahwa hard exit itu tidak pernah jalan untuk pemenang.
4. Posisi yang masih terbuka saat likuiditas ditarik harus **unresolved/rugi penuh**, bukan ditandai ke harga
   swap terakhir.
5. Sel penyaring memakai `p.likAwal || p.sw[0].likUsd`; fallback itu look-ahead dan harus dibuang (18 pool).
6. Sebelum menyebut Arc punya edge, hasil harus diuji **per klaster peluncur**, bukan per pool: di data ini satu
   klaster = 89 % kandidat.
7. Latensi: entry +10 dtk tidak dapat dicapai oleh kolektor 60 detik. Riset W sudah membuktikan WSS Arc bisa
   mendeteksi < 1 dtk; yang belum diukur adalah waktu KIRIM tx. Jangan pakai baris +10 dtk sebagai dasar
   keputusan sebelum kedua angka itu ada.
8. Riset W menemukan hal yang sama dari sisi lain: "sel inti (tanpa hook + $5–20k, n = 147) ternyata template,
   swap pertama 16–18 blok". Audit ini memberi nama pada template itu: satu position manager, satu bytecode
   token, setoran USDC identik. Dua riset yang sama-sama menunjuk satu peluncur adalah alasan kuat untuk
   menghentikan promosi AS ke live sampai ada hari baru dengan peluncur berbeda.

## 11. Cara mengulang

- State pool historis: `eth_getStorageAt(PoolManager 0x8366a39cc670b4001a1121b8f6a443a643e40951, keccak256(poolId ‖ uint256(6)), blok)`
  → slot0 = [24 bit lpFee][24 bit protocolFee][24 bit tick][160 bit sqrtPriceX96]; slot+3 = `liquidity`.
- Semua posisi LP: `eth_getLogs` topic `0xf208f491…` (ModifyLiquidity) pada PoolManager, `topics[1]` = poolId,
  potongan ≤ 5000 blok; data = [tickLower, tickUpper, liquidityDelta, salt]. **Delta negatif wajib ikut.**
- Identitas pool: `poolId = keccak256(abi.encode(currency0, currency1, fee, tickSpacing, hooks))`.
- Klaster template: `eth_getCode(token)` lalu keccak256 bytecode.
- Total permintaan pada audit ini: 541 (30 pool sampel + 168 bytecode) + 18 (sapuan ModifyLiquidity) = **559**,
  serial, jeda ≥ 430 ms, jauh di bawah jatah 1.500.

Catatan cakupan: audit ini **tidak** mengubah kode produksi, tidak menyentuh `src2/belajar/*`, dan tidak
mengeksekusi transaksi. Sampel 30 pool dipakai untuk diagnosis; seluruh angka populasi di §8 dihitung atas
168 kandidat penuh.
