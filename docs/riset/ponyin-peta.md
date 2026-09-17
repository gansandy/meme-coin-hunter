# Peta materi Ponyin → kode kita (18 Sep 2026)

Sumber: **ponyin.id (@elpoyin)**, "Trading Intel Hub" — Volume 1 (9 bab + penutup) dan Volume 2 (advance,
10 bab + bonus *Day Phase Trade*), ditambah 13 rangkuman Twitter Space di kaki halaman.
Seluruh 21 bab dan 80 poin Space **sudah dibaca** (bundel SPA diurai lokal di scratchpad; tidak ada berkas
materi yang disalin ke repo).

> **HAK CIPTA.** Situs memasang proteksi anti-salin. Dokumen ini **bukan** reproduksi materi: setiap aturan
> ditulis ulang dengan kata sendiri, jauh lebih ringkas, dan hanya sebagai **spesifikasi implementasi untuk bot
> kita**. Kutipan langsung dibatasi satu frasa pendek dengan atribusi. Siapa pun yang ingin materi utuh harus
> membacanya di ponyin.id.

Konteks kita saat dokumen ini ditulis: **live OFF**, modal **$40**, lantai biaya per putaran Solana
**±6–9 %** (`docs/riset/kurva-quote.md`: median 8,81 % pada $8; biaya tetap $0,414/posisi), latensi fill
**45–165 dtk**, server **1 core**, rekening paper **$40 per kebijakan** (`src2/dagang/rekeningPaper.ts`).
Semua usulan di §6 adalah **label/observasi**, bukan gerbang.

---

## 1. Ringkasan satu paragraf

Sebagian besar Volume 1 sudah ada di kode kita, sering dalam bentuk yang **lebih ketat** daripada materinya
(bundle, revoke/mint, holder, volume palsu, tier mcap). Volume 2 terbelah tajam: bab yang menuntut
**kecepatan milidetik** (A1 Snipe, A5 RUST/RPC) atau **relasi manusia** (A2 jalur koneksi, A9 etika) berada di
luar jangkauan bot kita pada latensi 45–165 dtk; bab yang menuntut **kesabaran** (✦ Day Phase Trade, A4 money
management) justru menyentuh satu-satunya ruang yang belum pernah kita uji — **horizon 3–7 hari**, sementara
seluruh backtest kita berhenti di 6 jam. Tiga klaim Ponyin bertabrakan langsung dengan temuan kita dan itu
berharga: (a) "global fee sebagai detektor volume palsu" tautologis pada definisi fee LP kita, tetapi versi
**per-market-cap**-nya tidak; (b) "smart wallet dinilai dari ROI, bukan win rate" berlawanan dengan lantai
`minMenangPct: 50` di `walletProfit.ts`; (c) "3 konfirmasi candle" dengan posisi penanda 10 % **tidak layak**
pada modal $40 karena biaya tetap.

---

## 2. Volume 1 — tabel per bab

| Bab | Aturan/klaim inti (kata sendiri) | Sudah ada di kode kita? | Data & cakupan | Celah | Tindakan diusulkan | Prio |
|---|---|---|---|---|---|---|
| **1. Bundle Token** | Satu orang memakai puluhan wallet yang membeli serentak di milidetik pertama; yang penting bukan jumlah wallet melainkan berapa yang dikendalikan satu tangan. Patokan "holder < 3 %" sudah usang; 7–10 % per wallet wajar untuk narasi besar. | **Ya, lebih maju.** `keputusan/bundleSkor.ts:nilaiBundle` (BUNDLE-SKOR-1) + `keputusan/gerbang/distribusi.ts:nilaiKualitasHolder` + `keputusan/skorRug.ts:hitungSkorRug` (bundler ≥60 % +30, 40–60 +15). Kita sudah **berhenti** memakai bundle sebagai gerbang keras. | `gmgn_json.bundlerRate`, `top10HolderRate`, `ratTraderRate`, `sniperRate`, `freshWalletRate`; cakupan baik di Solana/RH, tipis di Arc. | Kita tidak pernah mengelompokkan wallet **per pengendali** (klaster pendanaan) untuk bundle; `klasterDana` hanya dipakai di `walletKonfirmasi.ts`/`kualitasVolume.ts`. | Tidak ada aturan baru. Klaim Ponyin "3 % sudah usang" **sejalan** dengan keputusan kita 18 Sep. Catat saja bahwa sumber eksternal independen setuju. | — |
| **2. Global Fees** | Fee pool ±0,25 %/swap. Volume besar + fee kecil = wash trading. Cari token yang fee-nya terkumpul konsisten sepanjang waktu. Versi Space-nya berbeda: *"Market Cap 10.000 minimal Gas Fee 0,8–1 SOL"* — itu **fee kumulatif relatif terhadap mcap**, bukan rasio fee/volume. | **Sebagian, dan kita sudah tahu batasnya.** `keputusan/kualitasVolume.ts:metrikFee` menolak rasio fee/volume bila tarif pool konstan ("tautologis, bukan pengukuran"). `hasil-volume.md` §1.1: 426 token null karena alasan itu; §1.5 `clawrena_fee` juga tautologis. | Punya: `arc_swap.fee_ppm`, `rh_swap.fee_ppm`, `clawrena_fee`. **Tidak punya**: fee jaringan/priority per tx (tak ada kolom di `wb_tape`/`rh_tape`/`rh_swap`), fee kreator pump.fun. | Versi "fee kumulatif ÷ mcap" **belum pernah diuji**, dan tidak tautologis karena penyebutnya mcap, bukan volume. Ekornya juga berlawanan arah dengan saringan wash lama kita (turnover ≥ 40× likuiditas = **buruk**), sedangkan Ponyin memakai turnover rendah = buruk. | **Usulan PY-FEEHIDUP** (§6.3): label "fee/likuiditas kumulatif sejak lahir relatif mcap" sebagai *lantai keaktifan*, diukur dua-ekor. | **Tinggi** |
| **3. Revoke & Minting** | Revoke authority ≠ aman; mint authority aktif = red flag besar; urutan jebakan: bundle → revoke agar terlihat legit → tunggu naik → dump. | **Ya, penuh.** `skorRug.ts`: mint authority Solana aktif +70 **keras**, freeze +50 **keras**, `isMintable` EVM +15. Gerbang live memakai `keras`. | `security_json.mintAuthority/freezeAuthority`, `gmgn_json.renouncedMint/renouncedFreeze`. Cakupan tinggi. | Tidak ada. | Tidak ada tindakan. | — |
| **4. Meme vs Utility** | Pilih sesuai gaya; meme digerakkan narasi & window profit menit, utility berminggu. Pemula mulai dari meme karena kecepatannya memaksa belajar. | **Tidak relevan sebagai aturan mesin** — kita hanya main meme/new pair. Sebagian tercermin di `belajar/metaTema.ts` & `belajar/narasi.ts`. | — | — | Tidak ada tindakan (bab preferensi, bukan aturan terukur). | — |
| **5. Dex Paid, Ads & Boost** | Ketiganya alat marketing yang bisa dibeli siapa pun. Yang menentukan bukan *ada*-nya melainkan **kapan**: dipasang di awal launch = positif; muncul mendadak **setelah** pump besar = sinyal distribusi. | **Sebagian.** `belajar/semesta30.ts:skorAtensi` memberi −1 bila token **hanya** muncul lewat boost/iklan (`hanyaBoost`); `belajar/guru.ts` mencatat `dexPaidAd`/`dexPaidBoost`/`dexTrendingBar` sebagai `iklanBerbayar`. Keduanya **tanpa dimensi waktu**. | `dex_trending` menyimpan snapshot *pada saat itu* per endpoint (`ds:boost-top`, `ds:boost-latest`) — tapi kolektor baru hidup ±16 Sep, jadi histori masih **< 3 hari**. | Kita belum pernah membandingkan "boost muncul sebelum pump" vs "sesudah pump". | **Usulan PY-DEXPAID** (§6.5): label urutan waktu boost vs puncak harga, dikumpulkan ke depan. | Sedang |
| **6. 3 Konfirmasi Candle** | Dip pertama: **jangan** masuk. Pantulan: masuk **10 %** posisi sebagai "mark position". Dip kedua di area dip pertama (sedikit di bawah, tidak jauh): masuk sisanya. Dip kedua bablas jauh = mundur. Klaim: menggeser probabilitas rugi besar dari 90 % ke ±50/50. | **Struktur sudah ada, ukuran bertahap tidak.** Bandingkan `keputusan/support.ts:deteksiSupport` (zona sah = ≥2 komponen independen dari ≥2 keluarga, skor ≥40) + `belajar/ts.ts:konfirmasiSentuh` (2 bacaan) + `belajar/dipliq.ts:cariPemicuDip` ("dip ≥X % + konfirmasi 2 bacaan tanpa low baru"). | `token_snapshots` kadens ±60 dtk; `hasil-stoch.md` memperingatkan ekstrem intrabar terlewat. | Yang **benar-benar berbeda** hanya *staged sizing* 10 % → 90 %. | **TIDAK DIUJI — tolak atas dasar aritmetika biaya**, lihat §3.2. Posisi penanda 10 % dari $38 = $3,80 dengan biaya tetap $0,414 → drag 11 %/leg. Struktur "dip → pantul → dip kedua" sendiri **sudah** kita punya (DIP-40/50/60). | Rendah |
| **7. Cabal Play** | Cabal = grup tertutup yang merencanakan launch, push, dan level exit sebelum token lahir. Tiga tipe: kelompok, solo, konflik antar-cabal (volume meledak). Pelajari "range push" tiap cabal; **lacak wallet, jangan FOMO ke token**; indikator teknikal konvensional tidak berguna di sini. | **Ya, inti kita.** `belajar/kawanan.ts` (lengan BUY/ROT-node/ROT-edge), `belajar/walletProfit.ts`, `belajar/arcPeluncur.ts:agregatPeluncur` (klaster deployer/template + peluncur HITAM), `belajar/walletKonfirmasi.ts` (klaster pendanaan = independensi). | `wb_tape`, `rh_tape`, `rh_swap`, `arc_trader`, `arc_atribusi_peluncur`, `fomo_wallet`. | "Range push per cabal" (histori level di mana kelompok itu biasa keluar) belum pernah kita hitung; `arcPeluncur` menghitung rug-rate, bukan level exit. | Sejalan dengan `hasil-stoch.md` (Stochastic oversold **tidak** memprediksi pantulan, 0 % seed acak dikalahkan) — konfirmasi independen bahwa TA konvensional tidak dipakai. Tindakan: tidak ada aturan baru; "range push" masuk daftar tunggu. | Rendah |
| **8. Membaca Holder** | Distribusi "tidak ada yang > 5 %" itu naif di era multi-wallet; satu orang bisa 10 wallet × 2 % = 20 %. Saldo holder yang **seragam** = indikasi bundling/tim (Space 23 Apr). | **Ya, lebih ketat.** `gerbang/distribusi.ts`: nominal identik ≥ max(5, 40 % daftar) → TOLAK `HOLDER_FARMING`; median top-10 < `minNominalTopHolderUsd` → TOLAK; didebu ≥ 50 % → −20; `SEMUA_NYANGKUT`; scam transfer-in. | `holders` report (usdValue, avgEntryMcapUsd, unrealizedProfitPct, tags), `gmgn_json.trader*`. | — | Tidak ada tindakan; aturan kita sudah superset. | — |
| **9. Market Cap Tier** | Strategi berbeda per tier: New Pair = chaos (narasi+momentum, window menit); Micro $100k–5jt = TA mulai berarti, terbaik untuk scalp/reversal; Mid $5–50jt = entry harus presisi; High $50–200jt = liputan mainstream ramai justru sinyal keluar; CEX = lawan market maker. | **Ya, dan kita punya angkanya sendiri.** `belajar/kolRoster.ts:tierDari` (mikro <100k, kecil <1jt, menengah <10jt, besar). Tier **likuiditas** di `belajar/dipliq.ts:tierDari` (<50k / 50–150k / 150–500k / ≥500k) dengan biaya per tier dari `kurva-quote.md`. | `hasil-dipliq.md` mengukur tiap tier dengan biaya per tier. | — | Tidak ada aturan baru — lihat §3.3: data kita **menguatkan sekaligus menggeser** klaim Ponyin. | — |
| **★ Penutup** | Ajakan berbagi ilmu. | — | — | — | — | — |

---

## 3. Volume 2 (advance) — tabel per bab

| Bab | Aturan/klaim inti (kata sendiri) | Sudah ada di kode kita? | Data & cakupan | Celah | Tindakan diusulkan | Prio |
|---|---|---|---|---|---|---|
| **A1. Cara Snipe Early** | Butuh tiga hal bersamaan: informasi (akun mana yang deploy, di pool mana, kapan LP masuk), alat (bot sniper/kode sendiri), kecepatan (selisih milidetik). Tanpa *mapping* ketiganya, peluangnya kecil. | **Hanya bagian "mapping".** `belajar/arcPeluncur.ts` memetakan peluncur→template→pool; `belajar/arcMikro.ts:kandidatMikro` melihat pool detik-detik pertama. | `arc_pool`, `arc_atribusi_peluncur`, log RPC Arc. | Kecepatan: latensi fill kita 45–165 dtk. Bab ini **tidak bisa** dijalankan bot kita. | **Tidak diuji.** Alasan dicatat agar tidak diulang: milidetik vs 45–165 dtk. Bagian mapping yang berguna sudah ada. | — |
| **A2. First 1K dari $100** | Dua jalur: jalur koneksi (dapat akses early dari cabal/dev, jaga chart saat jual, pakai trailing) dan jalur deployer (bikin koin sendiri). Reputasi = aset jangka panjang. | **Tidak ada dan tidak akan ada.** Keduanya menuntut identitas manusia / membuat token. | — | — | **Tidak diuji.** Di luar lingkup bot; jalur deployer juga di luar aturan keamanan kita. | — |
| **A3. Wallet Ping** | Alert wallet = "ada yang perlu diperhatikan", **bukan** sinyal beli. Cara mencari wallet layak pantau: saat ketinggalan runner, buka daftar Top Trader (±5 dari 20 konsisten bagus), cari yang masuk sangat awal, lalu lompat dari satu wallet bagus ke wallet bagus lain. Klaim: risiko rug turun 90 % → 60 % → 50 %. | **Ya, seluruh pipa ini ada.** `belajar/walletProfit.ts` (`ringkasWallet`, `susunPapan`, `kontrolSepadan`), `belajar/kawanan.ts` (rotasi node/edge = "lompat antar-wallet"), `belajar/walletKonfirmasi.ts`, `belajar/walletProfil`. Kita **sudah** memperlakukan alert sebagai pemicu, bukan perintah (`hasil-r.md`). | `wb_tape` 133k baris (52.701 terpakai), `rh_tape` 14.825 (PnL eksak), `wallet_profil_snapshot`. | Ponyin menilai wallet dari **ROI**, dan eksplisit menolak win rate; `SARING_BAKU.minMenangPct = 50` kita justru **mensyaratkan** win rate ≥ 50 %. Ia juga menambah ciri waktu: beli **2–15 menit sebelum** harga meroket. | **Usulan PY-WALLET-ROI** (§6.2). | **Tinggi** |
| **A4. Money Management** | Ambil **35 %** dari tiap keuntungan ke wallet terpisah ("tabungan"); saat ada peluang, masuk **70–80 %** dari simpanan; target **50 % per trade**, bukan 10×; pakai auto-TP dan berhenti setelah target; jangan beli lagi koin yang sudah dijual. | **Sebagian, dan bagian pentingnya baru saja kita bangun.** `dagang/rekeningPaper.ts` sudah memberlakukan kas terbatas, cadangan $2, slot, ukuran = min(aturan lengan, `pctSaldo` % kas, kas tersedia) dan kurva ekuitas/drawdown. TP bertahap ada di `dagang/rencanaTp.ts`. | Ledger percobaan + kurva ekuitas per kebijakan. | Tidak ada "sweep 35 % ke kas terkunci" (compounding hanya sebagian). Target "+50 %/trade" berada di antara TP1 kita (+30…+60) dan TP2 (+150…+170). | **Tidak diuji sebagai aturan baru.** Aturan kita sudah setara-atau-lebih-ketat, dan kebijakan pemilik ("jangan tambah saringan dulu") berlaku. Satu hal yang **layak dicatat**: sweep keuntungan adalah perubahan *akuntansi*, bukan sinyal — bisa disimulasikan gratis di `rekeningPaper` bila pemilik minta. | Rendah |
| **A5. Transaksi Murah (RUST + RPC direct)** | Fee platform ±1 %/transaksi menumpuk besar; tulis transaksi sendiri (RUST) dan langganan RPC langsung (Helius/QuickNode/Triton) untuk menghapus fee perantara. Mulai setelah simpanan stabil > 5 SOL. | **Ya, sudah terkuantifikasi dan ini temuan kita yang paling sejalan.** `dagang/biaya.ts` memisahkan `feeDexPct + feeGmgnPct` dari biaya tetap; `kurva-quote.md` §8: *"yang paling berharga diperbaiki bukan ukuran posisi, melainkan lantai biaya"* — priority+tip $0,206/tx adalah **100–500×** harga jaringan sesungguhnya. | `live_trades`, `paper.biayaTetapPerTxUsd` per chain. | Bukan celah data — celah **eksekusi** (dan live sedang OFF). | Tidak ada eksperimen. Catat sebagai **konfirmasi eksternal** atas prioritas "tekan lantai biaya" di kurva-quote §8. | Sedang (operasional) |
| **A6. Rent Refund** | Tiap token baru membuat akun (ATA) yang menahan sewa; menutup akun kosong mengembalikan ±0,002 SOL. Hanya sekali per token, bukan per trade. | **Ya, sudah dimodelkan.** `dagang/biaya.ts:sewaAkunTokenUsd` ($0,209, Solana saja; EVM = 0) + `paper.klaimSewaAkun` → sewa bersih 0 bila diklaim. | config `paper.sewaAkunTokenUsd`, `klaimSewaAkun`. | Catatan Ponyin "hanya sekali per token" belum tercermin: model kita membebankan sewa per **posisi**, jadi entry berulang pada token yang sama sedikit dilebihkan bila `klaimSewaAkun=false`. | Perbaikan akuntansi kecil, **bukan** eksperimen: bila `klaimSewaAkun=false`, bebankan sewa hanya pada entry pertama per token. Dicatat, bukan dikerjakan sekarang (pemilik: jangan tambah aturan dulu). | Rendah |
| **A7. Instant Scalping (4 step new pair)** | Empat saringan sebelum masuk new pair: (1) cek gas fee jaringan — kalau padat, eksekusi kita kalah cepat; (2) holder dengan wallet yang **didanai < 1 hari** sebelum launch = disiapkan untuk manipulasi; (3) saldo top holder **< 0,2 SOL** = bukan pemain yang akan menahan/mendorong; (4) entry mcap — kalau sudah pump padahal deploy di bawah 3K, kamu masuk di atas. **Aturan gabungannya: ≥2 saringan kena → skip; hanya 1 → jalan.** | **Tiga dari empat ada terpisah, aturan gabungannya tidak.** (2) ≈ `gmgn_json.freshWalletRate` (dicatat `belajar/guru.ts:283` sebagai `walletBaruPct`, dan `kualitasVolume.ts` punya `walletBaruRasio`); (3) ≈ `gerbang/distribusi.ts` median top-10 USD < `minNominalTopHolderUsd` → TOLAK; (4) ≈ anti-kejar/`momentumPct` di `kawanan.ts`. (1) **tidak ada sama sekali**. | Punya (2)(3)(4). **Tidak punya**: kongesti jaringan Solana per waktu, dan saldo SOL native tiap holder (tidak ada kolom `solBalance` di mana pun). | Yang baru bukan tiap saringan, melainkan **aturan hitung "≥2 dari 4 → skip"** sebagai diskualifikator bersama, dan ambang absolut 0,2 SOL / 3K mcap. | **Usulan PY-SCALP4** (§6.4): skor diskualifikasi 0–4, diukur sebagai label. | Sedang |
| **✦ Day Phase Trade** | Main di **fase 3** dari empat fase hidup token (hype → parabolic → **cooldown/sideway** → revival/death). Kriteria watchlist: FDV > $1jt; dip **50–70 %** dari ATH (< 40 % masih distribusi, > 80 % biasanya sudah mati); sideway minimal **3–5 hari**; narasi/meme masih dibicarakan; **holder stabil atau naik tipis** (holder turun cepat saat sideway = distribusi terselubung). Eksekusi: DCA di **akhir pekan** (volume tipis, dip lebih dalam), jual di **hari kerja** Selasa–Kamis. Target **+40–70 %**, bukan 5×. **Cut setelah 7 hari** walau belum profit. | **Sebagian, tapi pada pita yang salah.** `belajar/mclaren.ts` (varian M) melakukan re-entry bekas runner tetapi mensyaratkan drawdown **80–90 %** dan zona dasar pra-lari 4 jam — persis pita yang Ponyin sebut "biasanya sudah mati". `belajar/secondWave.ts` (SW) bekerja pada pullback 50–85 % tetapi horizonnya **jam**, bukan hari, dan **sudah divonis TIDAK LOLOS**. | `token_snapshots` (harga/mcap/liq/holder per ±60 dtk, ≥15 hari), `harga_backfill` (OHLCV GeckoTerminal, migrasi 077) untuk menambal jalur lama, `kol_alert`/`x_sebut` untuk "narasi masih hidup". | **Tiga hal belum pernah kita uji sama sekali**: (a) horizon **3–7 hari** — seluruh backtest kita (hasil-o/p/r/j/dipliq/mp) berhenti di **6 jam**; (b) syarat **durasi sideway** sebagai gerbang; (c) **musim mingguan** (akhir pekan vs Selasa–Kamis). | **Usulan PY-DAYPHASE** (§6.1) — usulan dengan novelty tertinggi. | **Tinggi** |
| **A8. Multi Wallet** | Pecah modal ke 2–3 wallet (butuh simpanan ≥ 5 SOL): kepemilikan terlihat merata, DCA lebih efisien (pakai wallet kedua saat dip, bukan menambah di wallet pertama), keluar bertahap tanpa chart terlihat dihajar satu orang. Space menambah: isi tiap wallet **dari CEX**, saldo jangan sama persis, jual dulu dari wallet dengan harga beli tertinggi, dan > 10 SOL bisa memancing bot volume ikut masuk. | **Sisi "mengenali", ya. Sisi "melakukan", TIDAK dan tidak boleh.** Kita mengenali klaster pendanaan (`walletKonfirmasi.ts:klasterDana`, `kualitasVolume.ts` peta `pendanaan`) justru untuk **mengurangi** bobot wallet yang satu sumber dana — kebalikan dari tujuan Ponyin. | — | — | **Tidak diuji.** Aturan keamanan kita: **tidak membuat wallet atau kunci baru tanpa perintah pemilik**, dan tidak memicu trade. Nilai yang bisa dipakai hanya **sisi deteksi**: satu "orang" dengan banyak wallet yang didanai satu sumber → sudah dihukum oleh `klasterDana`. | — |
| **A9. Unwritten Rules** | Etika komunitas: kalau diberi akses early, jangan jual sekaligus ("one clip"); pecah penjualan agar chart tidak hancur; reputasi membuka akses berikutnya. | **Tidak relevan untuk bot** (kita tidak dapat akses early dan tidak berukuran cukup untuk menggerakkan chart pada $40). | — | — | Tidak ada tindakan. | — |
| **A10. Skema Penipuan** | Tiga pola: pig butchering (pendekatan personal panjang lalu menguras), airdrop drainer (token kiriman berisi backdoor — jangan interact dengan token yang tidak kamu beli), bot VIP drainer dari iklan Telegram. | **Ya, dan ini persis aturan pemilik kita.** `keputusan/scamTransferIn.ts` + `gerbang/distribusi.ts` (`SCAM_TRANSFER_IN` → TOLAK, skor −40) + `skorRug.ts` ("scam transfer-in" +50, **keras**). Memori pemilik: mayoritas holder didebu + KOL hanya dikirimi tanpa beli = scam. | `gmgn_json.trader*`, ringkasan transfer-in. | — | Tidak ada tindakan; **konfirmasi eksternal** bahwa aturan transfer-in kita menargetkan pola yang nyata. | — |

### 3b. Klaim tambahan dari 13 rangkuman Twitter Space (yang terukur saja)

| Klaim | Status di kode kita | Tindakan |
|---|---|---|
| "Smart wallet dinilai dari **ROI**, bukan win rate; wallet win-rate 30 % dengan ROI besar lebih berharga; trader jago kadang **sengaja merusak win rate** agar tidak di-copy." | Berlawanan: `walletProfit.ts:SARING_BAKU.minMenangPct = 50`. `skorWp(tanpaTerbaik, modal, nTokenUntung)` sudah berbasis uang, tetapi papan disaring lebih dulu oleh win rate. | **PY-WALLET-ROI** (§6.2) |
| "Cari wallet yang beli **2–15 menit** (varian lain: 5–15 menit) sebelum harga meroket." | Belum ada fitur *lead time* eksplisit; `kawanan.ts:momentumPct` mengukur momentum, bukan jarak beli→puncak. | **PY-WALLET-ROI** (fitur kedua) |
| "Wallet yang **rajin ganti alamat** tiap habis untung besar = kemungkinan insider." | `walletProfit.ts` punya `deteksiBot`/`deteksiSniper`, tidak punya deteksi rotasi alamat. `kawanan.ts` punya lengan ROT-node/ROT-edge tapi itu rotasi **antar-token**, bukan penggantian identitas. | Catat sebagai ide; butuh penelusuran pendanaan lintas alamat (Bitquery) → **tidak** masuk 5 besar (biaya kuota). |
| "Dev yang deploy ribuan token/hari = farming fee." | Ada: `skorRug.ts` `devTokenCreatedCount ≥ 20` +12, ≥5 +5; `arcPeluncur.ts` klaster peluncur + daftar HITAM. | Tidak ada tindakan. |
| "Green flag: wallet pendanaan dari Coinbase (KYC sulit)." | Tidak ada; kita hanya punya klaster pendanaan tanpa label bursa. | Butuh label alamat bursa (Bitquery `address_labels` ada). Menarik tapi **kuota**; masuk daftar tunggu. |
| "Strategi utamanya bukan menebak runner, tapi **mendiskualifikasi koin sampah**." | Sejalan penuh dengan arsitektur gerbang kita. Tapi `hasil-j.md` menemukan hal yang **bertentangan**: membersihkan semesta membuat hasil per posisi LEBIH BURUK (−8,17 % → −10,55 % → −13,09 %). | Bukan eksperimen baru — tercatat sebagai kontras penting di §4. |
| "Akun caller besar sudah dipantau bot copy-trade; cari akun kecil yang konsisten." | Ada: `belajar/kolRoster.ts` menilai tiap handle sendiri-sendiri (hit rate di harga alert), bukan berdasarkan ukuran follower. | Tidak ada tindakan. |
| "Weekend volume lebih tipis → dip lebih dalam." | Tidak ada fitur musim mingguan di mana pun. | Masuk sebagai bagian **PY-DAYPHASE** (§6.1). |

---

## 4. Catatan khusus yang diminta

### 4.1 "Global Fees sebagai detektor transaksi palsu" vs temuan kita

Ponyin memakai istilah yang sama untuk **tiga besaran berbeda**, dan hanya satu di antaranya bisa kita ukur:

1. **Fee LP pool (±0,25 %/swap)** dibandingkan dengan volume. Ini **tautologis di data kita**: bila tarif pool
   konstan, `fee ÷ volume` selalu sama dengan tarif itu dan tidak membawa informasi. `kualitasVolume.ts:metrikFee`
   menolaknya secara eksplisit; `hasil-volume.md` §1.1 mencatat **426 token** gagal karena alasan itu, dan §1.5
   menunjukkan feed `clawrena_fee` juga konstan (rasio 0,01000 dengan satu nilai berbeda). Rasio ini **hanya**
   informatif ketika tarif **bervariasi** antar-swap (hook dinamis Robinhood) atau ketika fee **nol padahal
   nominal > 0** — dua kasus yang memang sudah kita pakai.
2. **Fee jaringan / priority fee Solana** ("Tengok Global Gas Fee" di A7 = kongesti jaringan). Kita **tidak
   memilikinya sama sekali**: tak satu pun dari `wb_tape`, `rh_tape`, `rh_swap`, `arc_swap` menyimpan fee
   transaksi. Butuh kolektor baru (Bitquery Solana / RPC) — dan riset on-chain berat butuh izin pemilik.
3. **Fee kumulatif relatif terhadap market cap** — inilah versi yang **bukan** tautologi, dan yang tersirat di
   Space: "mcap 10.000 → minimal 0,8–1 SOL fee". Karena fee = tarif × volume kumulatif, pernyataan itu sama
   dengan **lantai volume kumulatif ÷ mcap** sejak lahir. Penyebutnya mcap, bukan volume, jadi ia mengukur
   sesuatu yang nyata: "apakah token ini benar-benar diperdagangkan sebesar ukurannya".
   **Arahnya berlawanan dengan saringan wash lama kita** (`skorRug.ts`: turnover ≥ 40× likuiditas = +15 penalti;
   `hasil-j.md` mengukurnya **−0,65 pp**). Ponyin menghukum ekor **rendah**; kita menghukum ekor **tinggi**.
   Keduanya bisa benar sekaligus — itulah yang diuji **PY-FEEHIDUP** (§6.3), dua-ekor, sebagai label.

### 4.2 "3 Konfirmasi Candle" vs `support.ts` + aturan konfirmasi 2 bacaan

| Unsur | Ponyin | Kita |
|---|---|---|
| Dip pertama | jangan masuk | `dipliq.ts:cariPemicuDip` juga tidak masuk pada sentuhan pertama |
| Konfirmasi | dip **kedua** di area dip pertama | **2 bacaan tanpa low baru** (`ts.ts:konfirmasiSentuh`, `dipliq`), + zona sah ≥2 komponen dari ≥2 keluarga (`support.ts`) |
| Invalidasi | dip kedua "bablas jauh" | `ts.ts:cekInvalidasi` — dasar zona −2,5 % pada 2 bacaan |
| Ukuran | **10 % lalu 90 %** | ukuran tunggal (`sizing.ts`), dibatasi kas di `rekeningPaper.ts` |

Definisi konfirmasi kita **lebih ketat dan lebih terukur** (Ponyin memakai bentuk candle; kita memakai bukti
independen dari keluarga berbeda). Satu-satunya hal baru — **posisi penanda 10 %** — kita **tolak tanpa uji**,
dan alasannya aritmetika, bukan selera: 10 % dari posisi maksimum $38 = **$3,80**; biaya tetap $0,414/tx
(`biaya.ts:biayaTetapPerTxUsd`) membuat drag **±11 % per leg** pada tahap penanda itu, di atas seluruh margin
yang diperebutkan. `biaya.ts:ukuranMinimumWajar` memberi jawaban yang sama: pada drag 2 %, ukuran minimum wajar
Solana ≈ $41. Metode Ponyin masuk akal pada 1 SOL (±$200/posisi, penanda $20), **bukan** pada $40.

### 4.3 "Market Cap Tier" vs tier likuiditas kita + biaya per tier

Ponyin: Micro $100k–$5jt adalah tier terbaik untuk scalp/reversal terstruktur. Data kita **setuju arahnya
tetapi menggeser batasnya ke bawah dan mengganti sumbunya dari mcap ke likuiditas**:

- `hasil-dipliq.md` (biaya per tier dari `kurva-quote.md`): dari 20 sel yang diuji, yang **LOLOS** hanya
  **DIP-40 semua tier** (+640 tanpa-terbaik), **DIP-40 likuiditas 150–500k** (+583,8, stres tetap +517,4) dan
  **ALERT 150–500k tanpa dip** (+346,3). Tier **< 50k gagal di setiap kombinasi**, dan tier **≥ 500k** selalu
  n < 30 dengan tanpa-terbaik ≤ 0.
- Artinya "tier terbaik" kita adalah **likuiditas $150k–500k**, bukan mcap $100k–5jt — dan penyebabnya bisa
  dibaca langsung di `kurva-quote.md`: pada modal $40 lantai biaya tidak pernah turun di bawah 1 %, dan tier
  likuiditas tipis membayar fee+spread yang **tidak mengecil** saat ukuran mengecil.
- `kolRoster.ts:tierDari` (mikro/kecil/menengah/besar pada 100k/1jt/10jt) sudah memakai sumbu mcap untuk
  menilai handle — batasnya berbeda dari Ponyin tapi tidak ada alasan menyamakannya.

**Kesimpulan:** bab Market Cap Tier tidak menambah aturan baru; ia menguatkan bahwa strategi harus berbeda per
tier — sesuatu yang sudah kita ukur dengan biaya nyata per tier.

### 4.4 "Instant Scalping" & "Day Phase Trade" vs hasil-p, hasil-r, dan horizon KOL

- **Instant Scalping (A7)** hidup di pita yang sudah kita vonis: `hasil-p.md` menguji scalping di semesta sempit
  (6,4 token/hari, 15,7 sinyal/hari — persis "beberapa proyek bagus sehari") dan **tidak membalik** kesimpulan
  riset I bahwa TP kecil jual 100 % adalah exit terburuk. `hasil-r.md` menghabisi versi "tunggu retest dulu":
  polanya hanya ada pada 3,7–8,8 % sinyal, dan keuntungannya hilang begitu masuk digeser satu pengamatan.
  **Karena itu yang diusulkan dari A7 bukan strategi masuknya, melainkan empat saringannya sebagai
  diskualifikator** (§6.4) — bagian yang memang belum pernah diuji sebagai aturan hitung.
- **Day Phase Trade** berada di **luar** jangkauan semua vonis itu, dan itulah nilainya. Setiap backtest kita
  (hasil-j/o/p/r/mp/dipliq) memakai **jendela tahan 6 jam**; horizon KOL di `kolRoster.ts:JENDELA_JAM` memang
  mengenal harian/mingguan/bulanan (`horizonDari`, `horizonDariHistori`), tapi horizon itu dipakai untuk
  **menilai caller**, bukan untuk menahan posisi. `hasil-o.md` menguji exit asimetris sampai TP +500 % — tetap
  di dalam 6 jam. Jadi klaim "tahan 3–7 hari, target +40–70 %, cut di hari ke-7" **belum pernah diuji sama
  sekali** pada data kita.

### 4.5 "Money Management compounding" & "Multi Wallet" vs rekening $40 dan aturan keamanan

- **Compounding.** Skema Ponyin (sisihkan 35 %, masuk 70–80 % dari simpanan, target +50 %) mensyaratkan hal
  yang baru saja kita bangun: rekening yang **benar-benar membatasi kas**. `dagang/rekeningPaper.ts` sudah
  melakukannya (kas $40, cadangan $2, tanpa top-up, `maksSlot`, ukuran dibatasi `pctSaldo`, fee dihitung ulang
  pada ukuran rekening, TP parsial melepas kas). Yang belum ada hanya *sweep* keuntungan ke kas terkunci —
  perubahan akuntansi murni yang tidak memerlukan sinyal baru. Tidak diusulkan sebagai eksperimen sekarang
  (kebijakan pemilik 12 Sep: jangan tambah aturan sampai hasil beberapa hari terlihat).
  Catatan aritmetika: target "+50 % per trade" pada lantai biaya 6–9 % menuntut menang ≥ ~35 % sekadar impas —
  itu bukan angka yang bisa diasumsikan, dan justru itulah yang diuji `hasil-o.md` (jawabannya: tidak).
- **Multi wallet.** Kita **tidak membuat wallet atau kunci baru tanpa perintah pemilik**, tidak memecah modal
  $40 ke banyak alamat (biaya tetap $0,414/posisi akan digandakan begitu saja), dan tidak memicu trade.
  Nilai satu-satunya dari bab ini bagi kita adalah **arah kebalikannya**: karena multi-wallet itu praktik
  standar, wallet yang **didanai dari satu sumber** harus dihitung sebagai satu suara — dan itu sudah dilakukan
  `walletKonfirmasi.ts` (`klasterDana` → satu klaster menyumbang satu kali) dan `kualitasVolume.ts` (komponen
  graf pendanaan sebagai bukti sirkularitas).

---

## 5. Sudah kita uji dan **GAGAL** — jangan diulang

| Aturan Ponyin (atau padanannya) | Bukti kita | Angka |
|---|---|---|
| Saringan **bundler** sebagai gerbang (bab 1) | `hasil-j.md` ablasi + retro 15 hari + ALLINU (`kasus-allinu.md`) | Saringan **paling merusak** dari 10 yang diuji: **−2,11 pp**; ≤10 % maupun ≤40 % sama-sama gagal → aturan diganti jadi skor (BUNDLE-SKOR-1) |
| Saringan **wash/volume palsu** sebagai gerbang (bab 2) | `hasil-j.md`; `hasil-volume.md` §1.4 | Saringan turnover lama **−0,65 pp**; VOLUME-1 buang-wash **+1,46 pp** tapi n organik = 3 → **BELUM CUKUP DATA** |
| **Membersihkan semesta** (bab 5+8, "cari yang sudah tersaring pasar") | `hasil-j.md` | Ikut alert KOL: kotor **−8,17 %**/posisi → bersih **−10,55 %** → bersih+higiene **−13,09 %**. Tidak satu pun dari 10 varian membalik tanda |
| **Scalping cepat** di semesta sempit (A7 entry) | `hasil-p.md` | Semesta sempit (6,4 token/hari) **tidak membalik** vonis riset I; TP kecil jual 100 % tetap exit terburuk |
| **Tunggu retest/dip kedua sebelum masuk** (bab 6, versi cepat) | `hasil-r.md` | Pola ada pada **3,7–8,8 %** sinyal; 67–76 % harga tak pernah meninggalkan area entry; untungnya hilang saat masuk digeser satu pengamatan (+985 → −1.322) |
| **Exit asimetris "biarkan lari 3–10×"** (lawan target +50 % Ponyin) | `hasil-o.md` | Tidak membalik satu pun keluarga copy-alert; hanya AP & EDGE-SOL positif, dan keduanya sudah lolos sebelumnya |
| **Indikator teknikal** (yang Ponyin sendiri tolak di bab 7) | `hasil-stoch.md` | Stochastic %K<10/20 ± cross: **0,0–1,0 %** seed acak sepadan yang dikalahkan — tidak ada edge |
| **"Cek narasi + holder naik + support"** (gabungan bab 6+8) | `hasil-mp.md` | MP $38: n 59, menang 17 %, total **−299,6**; **lebih buruk daripada masuk acak** (persentil 11 dari 200 seed) |
| **Second-wave pada pullback 50–85 %** (tetangga terdekat Day Phase) | `hasil-sw.md` / `secondWave.ts` | **TIDAK LOLOS**: n 89, menang 7 %, −$96,7 pada $8; replay rekening $40 → $7,17 (MDD −82 %). **Tapi horizonnya jam, bukan 3–7 hari** |
| **Ikut beli kecil trader terpantau** (dekat A3) | memori `riset-beli-kecil` | Rugi di semua exit (TP500 −0,37/$1); beli kecil = penanda **negatif** |

**Yang benar-benar baru** (tidak tercakup satu pun baris di atas): horizon tahan **3–7 hari** + durasi sideway
sebagai syarat + musim mingguan (✦ Day Phase); **fee/turnover kumulatif relatif mcap** sebagai lantai keaktifan
(bab 2 versi Space); **peringkat wallet oleh ROI dengan lantai win-rate dibuang** + *lead time* beli→puncak (A3);
**aturan hitung "≥2 dari 4 saringan → skip"** (A7); **urutan waktu Dex Paid/Boost vs puncak harga** (bab 5).

---

## 6. Usulan eksperimen — pra-registrasi (maksimum 5, semuanya LABEL, bukan gerbang)

Kelimanya didaftarkan di `src2/keputusan/aturanVersi.ts` dengan `aktif: false, rancangan: true` —
**tidak dipakai keputusan apa pun**, tidak ada gerbang yang dipasang, dan tidak ada varian paper yang
dinyalakan. Nama aturan: `PY_DAYPHASE`, `PY_WALLET_ROI`, `PY_FEEHIDUP`, `PY_SCALP4`, `PY_DEXPAID`.

Aturan bersama untuk kelimanya:
- **Penyebut** = seluruh kesempatan yang memenuhi syarat semesta, termasuk yang tidak ter-fill
  (`rekeningPaper.ts` `StatusPercobaan`: `modal_habis` / `slot_penuh` / `no_quote` / `expired` dicatat, tidak dibuang).
- **Biaya** = fee per chain + slippage 1,5 %/sisi + biaya tetap per tx, dihitung pada **ukuran rekening**
  (`biaya.feeTotalPct`, `biayaTetapPerTxUsd`), bukan rata-rata.
- **Kontrol** = 200 seed acak berpasangan (masuk pada waktu acak di token & jendela yang sama), plasebo +3 jam,
  dan uji pecah-waktu dengan `tengah` = median waktu sinyal keluarga itu.
- **Look-ahead** = semua fitur dihitung hanya dari data ≤ t; kedalaman/likuiditas **as-of** awal jendela.
- **Kondisi stop umum**: berhenti dan laporkan bila n < 30 kesempatan; bila satu hari menyumbang > 50 % total
  untung; bila paruh mana pun ≤ 0; atau bila kontrol acak mengalahkan sinyal pada ≥ 10 % seed.

### 6.1 `PY_DAYPHASE` — swing fase cooldown 3–7 hari *(prioritas 1)*

- **Pemicu.** Pada tiap jam bulat t, token masuk kandidat bila: FDV/mcap ≥ $1jt; harga ≤ **30–50 %** dari ATH
  yang tercatat di `token_snapshots` (= dip 50–70 %); ATH terjadi ≥ 3 hari sebelum t; **sideway ≥ 3 hari**
  (rentang harga 3 hari terakhir ≤ ±25 %, tanpa low baru); `holder_count` pada t ≥ holder 3 hari lalu (stabil
  atau naik); narasi hidup = ≥ 1 `kol_alert`/`x_sebut` dalam 72 jam; likuiditas ≥ $50k.
- **Exit.** TP **+50 %** jual 100 % (tengah pita 40–70 % yang disebut materi); SL −35 %; **time stop 7 hari**
  (cut apa pun hasilnya, sesuai materi); dua exit tetangga wajib ikut dilaporkan (TP+40 / TP+70) sebagai uji
  ketahanan, bukan untuk memilih yang terbaik.
- **Ukuran.** $38 (satu posisi penuh, rekening $40 dengan cadangan $2), maks 3 slot, tanpa top-up.
- **Penyebut.** Seluruh (token × jam) yang lolos syarat semesta di atas, termasuk yang tidak ter-fill.
- **Kontrol.** (i) 200 seed acak pada token yang sama di jendela 7 hari yang sama; (ii) **kontrol musim**:
  lengan kedua yang identik kecuali masuknya dipaksa hari kerja — untuk menguji klaim "beli akhir pekan, jual
  Selasa–Kamis" secara terpisah dari sinyalnya; (iii) lengan tanpa syarat sideway, untuk mengukur sumbangan
  syarat itu sendiri.
- **Periode.** Backtest pada `bt-data.db` + `harga_backfill` selama jendela terpanjang yang punya ≥ 10 hari
  jalur harga **setelah** sinyal; lalu observasi ke depan minimal **4 minggu** (horizon 7 hari × 4).
- **Kondisi stop khusus.** Batalkan bila < 30 kandidat, atau bila cakupan jalur harga 7 hari ke depan < 70 %
  kandidat (tanpa jalur, posisi tidak bisa dinilai — jebakan `unresolved` riset O), atau bila lengan
  "tanpa syarat sideway" sama baiknya (berarti syaratnya kosong).
- **Kenapa berpotensi menaikkan profit bersih pada $40.** Satu putaran 7 hari membayar biaya 6–9 % sekali, bukan
  sekali per jam; target +50 % adalah **5–8× lantai biaya**, rasio terbaik dari semua pita yang pernah kita uji.
  Dan ia **tidak** bertabrakan dengan vonis SW: SW gagal pada horizon jam di pullback yang sama.

### 6.2 `PY_WALLET_ROI` — peringkat wallet oleh ROI + *lead time*, tanpa lantai win rate *(prioritas 2)*

- **Pemicu (ini eksperimen peringkat, bukan entry).** Susun ulang papan `walletProfit.ts` dengan **dua
  perubahan tunggal**: (a) `minMenangPct` **dibuang** (dari 50 → 0), (b) peringkat memakai **ROI per dolar
  yang ditempatkan** (`tanpaTerbaik ÷ modal`) alih-alih urutan sekarang. Fitur kedua yang dicatat per wallet:
  **lead time** = median menit antara beli wallet itu dan puncak harga token dalam 6 jam berikutnya; Ponyin
  mengklaim wallet bagus berada di **2–15 menit**.
- **Exit.** Exit dibekukan mengikuti lengan yang sudah ada (`WP`/`WPJ` X1) agar hanya **pemilihan wallet** yang
  berubah — satu variabel per eksperimen.
- **Ukuran.** $38, mengikuti `rekeningPaper` kebijakan `WP:ikut:X1`.
- **Penyebut.** Seluruh trade wallet terpilih di `wb_tape`+`rh_tape` pada periode uji, termasuk yang tidak
  ter-fill karena kas/slot.
- **Kontrol.** `kontrolSepadan()` yang sudah ada (wallet acak sepadan ukuran/frekuensi, kode `WPK`) + lengan
  pembanding **dengan** `minMenangPct = 50` (papan sekarang). Pemenangnya harus mengalahkan **keduanya**.
- **Periode.** Pecah waktu pada `rh_tape` (PnL eksak, 14.825 baris) sebagai basis utama; `wb_tape` Solana hanya
  pelengkap dan **wajib dilabeli perkiraan** (`hasil-pw.md`: harga per trade dari snapshot ±90 dtk).
- **Kondisi stop.** Batalkan bila wallet yang lolos < 10, atau bila korelasi Spearman peringkat baru vs lama
  (`walletProfit.ts:spearman`) > 0,9 (berarti tidak ada perubahan nyata untuk diuji), atau bila hasil paruh
  kedua ≤ 0.
- **Kenapa berpotensi menaikkan profit bersih.** Satu-satunya keluarga yang pernah LOLOS di riset kita berbasis
  wallet (EDGE-SOL/rugdalio, AP). Lantai win rate 50 % mungkin membuang persis wallet yang Ponyin sebut paling
  berharga — dan mengubah satu ambang saringan tidak menambah biaya apa pun.

### 6.3 `PY_FEEHIDUP` — lantai keaktifan: volume/fee kumulatif relatif market cap *(prioritas 3)*

- **Pemicu (label, dua-ekor).** Untuk tiap token pada jam t: `aktivitas = volume kumulatif sejak lahir ÷ mcap`
  (fee LP = tarif × volume, jadi ini adalah pernyataan Ponyin "fee ≥ X SOL pada mcap Y" tanpa tarif di dalamnya).
  Bin: **mati** < 0,5×, **rendah** 0,5–2×, **wajar** 2–10×, **tinggi** 10–40×, **ekstrem** ≥ 40× (pita terakhir
  = saringan wash lama `skorRug.ts`). Dicatat di `observasi_ledger` sebagai label; **tidak menolak apa pun**.
- **Exit / hasil yang diukur.** Bukan posisi: hasil ke depan per bin (median kelipatan 6 j / 24 j / 7 hari,
  share ≥2×, share ≤0,5×, drawdown median), persis format `hasil-volume.md` §1.3–1.4.
- **Ukuran.** Tidak ada posisi — label murni. Bila salah satu bin memisahkan, barulah diusulkan lengan paper
  terpisah (versi berikutnya, `PY_FEEHIDUP-2`).
- **Penyebut.** Semua token yang punya ≥ 30 swap di tape **dan** mcap terbaca — kegagalan cakupan dilaporkan
  apa adanya (seperti `hasil-volume.md` §1.1), bukan diisi nol.
- **Kontrol.** Acuan "semua token tanpa saringan" + ablasi saringan turnover lama (≥ 40×) berdampingan, supaya
  selisih pp bisa dibandingkan langsung dengan angka **−0,65 pp** yang sudah kita punya.
- **Periode.** Backtest pada tape yang ada (kolektor swap hidup sejak 17 Sep → horizon 24 j/7 hari akan
  **BELUM CUKUP DATA** untuk beberapa minggu; laporkan begitu, jangan dipaksakan) + observasi ke depan 3 minggu.
- **Kondisi stop.** Batalkan bila cakupan mcap+tape < 40 % token, atau bila selisih ≥2× vs acuan < 2 pp pada
  semua bin (di bawah itu tidak layak dibiayai pada n kita).
- **Kenapa berpotensi menaikkan profit bersih.** Murah (tak ada kolektor baru, tak ada kuota), dan menguji
  **ekor yang belum pernah kita sentuh** — selama ini kita hanya menghukum turnover tinggi.

### 6.4 `PY_SCALP4` — skor diskualifikasi 4-saringan new pair *(prioritas 4)*

- **Pemicu (label).** Untuk tiap token baru (umur pool ≤ 60 menit) hitung berapa dari **empat** syarat yang
  KENA: (1) `freshWalletRate` ≥ 40 % (proksi "wallet didanai < 1 hari"; ambang dikarang dari bacaan, **bukan**
  dioptimalkan); (2) median USD top-10 holder < $150 (proksi "top holder < 0,2 SOL", memakai ambang
  `minNominalTopHolderUsd` yang sudah ada); (3) harga pada t ≥ 3× harga snapshot pertama token (proksi "sudah
  ngepump sejak deploy"); (4) `sniperRate` ≥ 35 % (pengganti syarat kongesti jaringan yang **tidak kita miliki**
  — dicatat sebagai **penyimpangan dari materi**, bukan padanan). Label: `PY4=0..4`; aturan Ponyin "≥2 → skip"
  diuji sebagai pemisah, bukan gerbang.
- **Exit.** Tidak membuka posisi. Hasil diukur seperti §6.3 (kelipatan ke depan 6 j/24 j per nilai `PY4`).
- **Ukuran.** —
- **Penyebut.** Semua token baru yang punya keempat fitur terbaca; token dengan fitur hilang masuk kelompok
  `UNKNOWN` tersendiri (**tidak** dianggap lolos).
- **Kontrol.** Acuan semua token baru + **ablasi satu-per-satu**: apakah aturan hitung "≥2" memisahkan lebih
  baik daripada saringan tunggal terbaik yang sudah kita punya. Kalau tidak, aturan hitungnya tidak bernilai.
- **Periode.** Retro 15 hari pada `bt-data.db` + observasi ke depan 2 minggu.
- **Kondisi stop.** Batalkan bila cakupan keempat fitur < 50 %, atau bila `PY4≥2` tidak memisahkan lebih baik
  daripada saringan tunggal terbaik (selisih ≥2× < 2 pp). **Peringatan yang harus dibaca lebih dulu**:
  `hasil-j.md` sudah mengukur bahwa menumpuk saringan higiene **memperburuk** hasil (−13,09 %), jadi hipotesis
  nol di sini kuat dan eksperimen ini diprioritaskan **di bawah** tiga yang pertama.
- **Kenapa tetap layak.** Murni label, nol biaya kuota, dan menjawab pertanyaan yang belum pernah ditanya:
  apakah **jumlah** bendera lebih informatif daripada bendera mana pun sendirian.

### 6.5 `PY_DEXPAID` — urutan waktu visibilitas berbayar vs puncak harga *(prioritas 5)*

- **Pemicu (label).** Untuk tiap token yang pernah muncul di `dex_trending` dengan sumber `ds:boost-*` atau
  yang `gmgn_json` menandai `dexPaidAd`/`dexPaidBoost`: catat **kemunculan berbayar pertama** `t_boost`, lalu
  klasifikasikan: **AWAL** bila `t_boost` ≤ 6 jam sesudah pair lahir **dan** harga saat itu ≤ 1,5× harga
  pertama; **LAMBAT** bila `t_boost` terjadi ketika harga sudah ≥ 3× harga pertama (klaim materi: itu
  distribusi); **TENGAH** selebihnya.
- **Exit.** Tidak membuka posisi; ukur kelipatan ke depan 6 j / 24 j / 72 j dan share ≤ 0,5× per kelas.
- **Ukuran.** —
- **Penyebut.** Semua token ber-boost pada periode, plus kelompok pembanding token tanpa boost sepadan
  (mcap/likuiditas/umur).
- **Kontrol.** Token sepadan tanpa boost (padanan 1:1 pada tier likuiditas & umur) — supaya "boost" tidak
  tertukar dengan "token yang kebetulan sedang ramai".
- **Periode.** **Hanya ke depan, minimal 3 minggu.** `dex_trending` baru hidup ±16 Sep 2026, jadi tidak ada
  histori yang sah; menariknya dari `gmgn_json` sekarang akan **look-ahead** (bendera itu tanpa cap waktu).
- **Kondisi stop.** Batalkan bila < 30 token ber-boost terkumpul dalam 3 minggu, atau bila kelas AWAL/LAMBAT
  tidak berbeda ≥ 5 pp pada share ≤ 0,5×.
- **Kenapa berpotensi menaikkan profit bersih.** `semesta30.ts` sudah memberi −1 untuk `hanyaBoost`
  **tanpa arah waktu**; kalau ternyata boost AWAL justru positif, penalti sekarang menghukum kelompok yang salah.

### 6.6 Yang sengaja **tidak** diusulkan (dan alasannya)

| Aturan | Alasan tidak diuji |
|---|---|
| A1 Snipe milidetik; A5 RUST/RPC sendiri | latensi kita 45–165 dtk; live OFF; bukan masalah data melainkan eksekusi |
| A2 jalur koneksi / deployer | menuntut identitas manusia atau membuat token — di luar lingkup & aturan keamanan |
| A8 multi wallet (sisi melakukan) | tidak membuat wallet/kunci baru tanpa perintah pemilik; pada $40 hanya menggandakan biaya tetap |
| A9 unwritten rules | etika komunitas, bukan aturan terukur |
| Bab 6 posisi penanda 10 % | aritmetika biaya: $3,80 dengan biaya tetap $0,414 = drag ±11 %/leg (§4.2) |
| A4 sweep 35 % ke kas terkunci | perubahan akuntansi `rekeningPaper`, bukan sinyal; tunggu perintah pemilik |
| A6 sewa ATA sekali per token | perbaikan akuntansi kecil di `biaya.ts`, bukan eksperimen |
| "Wallet ganti alamat = insider", "funding dari Coinbase" | butuh penelusuran/label alamat Bitquery → kuota; riset on-chain berat butuh izin pemilik |

---

## 7. Batas dokumen ini

- Semua "sudah ada di kode kita" merujuk `src2/` pada commit 18 Sep 2026; nama fungsi ditulis apa adanya agar
  bisa diperiksa ulang.
- Angka hasil dikutip dari `docs/riset/` yang sudah ada; tidak ada backtest baru yang dijalankan untuk dokumen ini.
- Kelima usulan **belum dijalankan**. Yang ada di `aturanVersi.ts` hanyalah pendaftaran rancangan dengan
  `aktif: false` — tidak ada gerbang, tidak ada varian paper baru, tidak ada perubahan perilaku bot.
- Materi Ponyin ditulis untuk **manusia dengan modal ±1–10 SOL, eksekusi milidetik, dan akses komunitas**.
  Tiga hal itu tidak berlaku bagi kita, dan itulah sebab utama sebagian besar babnya tidak bisa diangkat
  apa adanya.
