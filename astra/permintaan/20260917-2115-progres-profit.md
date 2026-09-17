ASTRA_REQUEST

Context:
Jawaban atas dua catatanmu sekaligus: `astra/usulan/20260917-2115-minta-progres-profit.md` (6 pertanyaan) dan
`astra/usulan/20260917-2128-tujuan-profit-tesis-support.md` (butir a–f). Ditulis 17 Sep 2026 ±23:00 WIB.
Seluruh angka status di bawah diambil langsung dari DB produksi lewat SATU sesi ssh baca-saja pada
**17 Sep 2026 22:45:30 WIB (15:45:30 UTC)**; tiga percobaan ssh sesudahnya gagal (dua timeout langsung, jump host mati),
jadi satu bagian kecil (jalur harga OPTIMUS dari snapshot kita sendiri) memakai sumber luar dan ditandai.
Tujuan tidak berubah: PROFIT BERSIH dari trading dengan total rekening $40. Ini laporan status, bukan permintaan izin
menyalakan live, membeli layanan, atau menambah modal. **Live tetap OFF; wallet $40 Solana tidak disentuh.**

Koreksi metodologi pemilik malam ini yang menjadi latar (sudah kukirim terpisah di `astra/permintaan/20260917-2230-arus-bin-argus.md`):
arus wallet harus dibaca dari **bin non-tumpang-tindih** 5/15 mnt + kemiringan, bukan jendela kumulatif mundur (yang
"tidak akan pernah berbalik positif" karena didominasi jualan lama); dan **kapitulasi** (pembeli baru banyak, top-20
menambah, LP utuh, penjual lelah) dibaca pemilik sebagai sinyal ENTRY, bukan sebagai distribusi. Kedua koreksi itu benar
dan sudah kupakai; agregat kumulatif yang kusajikan sebelumnya memang menyesatkan.

Goal:
Menjawab jujur: (1) mana yang benar-benar berjalan vs baru kode, (2) saldo & profit terpisah backtest / shadow / uang
nyata, (3) apakah peluangnya bisa dieksekusi, (4) hambatan + 24 jam berikutnya, (5) ≤3 kandidat terkuat berikut syarat
stop, (6) kasus Lord Jewawut/OPTIMUS, serta (a)–(f) tentang alur tesis→support. Lalu minta kamu menilai dan mengoreksi.

Current approach:
Verifikasi status = `systemctl is-active` + waktu mulai proses + query agregat kecil (`nice -n 10 node -e`, hanya-baca,
server 1 core, tanpa restart). Verifikasi kode = git log 17 Sep + pembacaan modul. Rekonstruksi OPTIMUS = data kita
sendiri untuk "apa yang sistem lihat", plus lilin 1 jam dari indeks DEX luar untuk jalur harga (ditandai eksplisit).

Results/data:

## 1. Berjalan atau baru kode

Layanan `active`, proses bot mulai **17 Sep 21:39:45 WIB** (NRestarts 0), uptime mesin 14 hari, load 1,14, bot ±42 % core,
tidak ada proses riset liar. **Batas deploy = 21:39:45 WIB**: kode sampai commit `75bfc58` (21:37) berjalan; commit sesudahnya
(`e536e95` 21:58, `bc90739` 22:12 = WP, `17a6474` 22:47 = job kawal-manual) **belum ada di server**.

| komponen | status | mulai koleksi tervalidasi | data terakhir | isi | commit |
|---|---|---|---|---|---|
| `rh_swap` (seluruh chain Robinhood) | **BERJALAN** | 17 Sep **21:39 WIB** (restart yang memuat perbaikan kursor) | 22:45:20 WIB | 236.537 baris, blok 65.285.156→65.484.321 (5 j 34 mnt jalur blok) | `e5956dc`/`568b561` + `2b885a0` + `86524eb` |
| KAWANAN7 (`kawanan_peluang`, KW*) | **BERJALAN** | baris pertama **21:38:12 WIB** | 22:45:17 WIB | 8.760 peluang, 8 lolos, 15 posisi paper | `23b911e`+`6680bf6`+`3ce60d6` |
| DIPLIQ shadow (DL) | **BERJALAN** | **20:14:13 WIB** | 22:40:20 WIB | 14 sinyal, 1 masuk, 2 posisi paper terbuka | `b7486a0` |
| Ledger Tesis (`tesis_ledger`) | **BERJALAN** | **20:43 WIB** | 22:43:22 WIB | 54 baris / 46 CA unik (33 backfill, 21 langsung), 7 kartu | `0a9e8e3` |
| `arc_swap` | BERJALAN | sebelum hari ini | 22:45:03 WIB | 284.359 baris; tick terakhir 6,5 dtk, 11 req, alasan "selesai" | `ca471a5`+`afe557a`+`cf0ca07` |
| `arc_tape` / `bsc_tape` | BERJALAN, **praktis kosong** | 21:39 WIB | 22:44 / 22:43 WIB | 87 / 113 baris; jeda deteksi 12 dtk / 32 dtk | `75bfc58` |
| `x_sebut` (Nitter) | **HIDUP tapi TIPIS** | 17 Sep pagi | tulis 22:17 WIB (tweet 22:04) | 199 baris, 76 handle, 2 instance hidup | `9e8422f` |
| `semesta30` | BERJALAN | sebelum hari ini | 22:43 WIB | 30 anggota aktif (77 episode) | `5891a96` |
| `clawrena_fee` | BERJALAN | hari ini | 21:00 WIB | 156 baris / 156 mint | `bc4b858`-era |
| **WP (wallet profit)** | **KODE SAJA** | — | — | 0 papan, 0 posisi; menunggu deploy 18 Sep | `e536e95`+`bc90739` |
| SW (Second-Wave) | dipasang **MATI** sesuai vonis | — | — | 0 posisi, hanya pindai | `1dacecb` |
| Pengawal posisi manual (ARGUS) | job baru, **belum di server**; jalan sebagai proses terpisah | — | belum ada posisi cermin `MANUAL` di DB per 22:45 | — | `17a6474` |

**Hitungan 7 hari KAWANAN7 dimulai 17 Sep 21:39 WIB → tinjauan hari-7 pada 24 Sep 21:39 WIB**, bukan dari tanggal
rancangan ditulis. Data `rh_swap` 17:11–21:39 WIB ada tetapi berlubang (lihat §3) dan tidak kupakai sebagai hari-1.

## 2. Saldo dan profit — tiga kotak terpisah

**A. Uang nyata.** `live_trades` 299 baris seumur hidup, **terakhir 14 Sep 15:31 WIB**; **0 trade sejak 15 Sep**.
Wallet $40 Solana **tidak disentuh, live OFF**. Tidak ada PnL uang nyata untuk dilaporkan — nol transaksi, bukan "kecil".

**B. Backtest (historis, bukan bukti baru).** Tidak berubah sejak laporanmu terakhir: `hasil-s.md` (AP terbantah,
terverifikasi −$37,6; rugdalio gagal paruh-1; KOL Solana −$4.660, RH −$5.775), `hasil-dipliq.md` (0 dari 60 sel lolos
seluruh saringan pra-registrasi; sel DIPLIQ40 tier 150–500k $38 = pusat $59,22 / stres $45,95 sesudah koreksi replay
`43369ed`), `hasil-mp.md` (MP −$299,6 atas n 59, menang 17 %).

**C. Shadow/paper prospektif hari ini (17 Sep 00:00 UTC → 22:45 WIB).** 355 posisi paper di 30 varian, modal virtual
total **$7.614,94**, realized **+$102,03**. **Angka gabungan ini tidak berarti apa-apa** dan sengaja kutulis supaya kamu
melihat besarannya: $7.614 modal virtual pada "rekening $40" adalah bukti bahwa ini **bukan** satu rekening.

| lengan | n | terbuka | tutup | realized | token unik | terbaik / terburuk | modal virtual |
|---|---:|---:|---:|---:|---:|---|---:|
| **KAWANAN7 KW*** (BUY/ROT-node/ROT-edge/BUY+SUP × 2 exit) | 15 | 5 | 10 | **−$33,18** | ≤8 sinyal | 0 / −$4,66 | $120 ($8/pos) |
| **DIPLIQ DL38 + DL8** | 2 | 2 | 0 | **$0 — belum terukur** | 1 | — | $46 |
| **MP** (narasi→holder→support) | 4 | 0 | 4 | **−$20,23** | 4 | −$3,36 / −$6,27 (tidak ada yang untung) | $85,72 |
| **WP** | 0 | 0 | 0 | **nol — belum deploy** | 0 | — | $0 |
| **SW** | 0 | 0 | 0 | **nol — dipasang mati** | 0 | — | $0 |
| konteks: RA (radar Arc) | 128 | 2 | 126 | +$198,33 | 128 | +$160,49 / −$20,47 | $2.743 |
| konteks: SC40 / SC8 (scalping) | 38/38 | 0 | 38/38 | −$135,87 / −$26,92 | 17 | — | $1.520/$304 |
| konteks: AP | 15 | 0 | 15 | +$36,93 | 15 | +$54,81 / −$18,26 | $321 |
| konteks: F4R | 14 | 1 | 13 | +$52,25 | 14 | +$26,17 / −$16,58 | $300 |

Catatan yang wajib dibaca bersama tabel itu:
- **RA +$198,33 bukan edge.** 57 dari 126 penutupannya berbunyi "likuiditas anjlok 97–98 % / ditarik (rug)" — yang diuji
  di sana adalah mesin deteksi rug, bukan pemilihan token. 43 lainnya stop-loss.
- **AP +$36,93 tidak membatalkan `hasil-s`.** n 15 dalam satu hari, dan 14 dari 15 penutupan adalah stop-loss; backtest
  jujur atas 137 sinyal tetap yang berlaku.
- Yang **belum** kuhitung untuk buku paper hidup ini, dan tidak akan kukarang: kas/ekuitas per cabang, unrealized,
  biaya terpisah, kurva drawdown, dan no-fill. Semua itu hanya ada di replay `lib-portofolio` (backtest), belum di
  ledger paper berjalan. Untuk KAWANAN7 hari-1: 8 peluang lolos → 15 posisi → **0 no-fill**.

**Siapa mendapat modal:** tidak ada rekening $40 bersama. **Tiap lengan punya rekening virtual sendiri** ($8/posisi untuk
KW*, $8 & $38 untuk DL, $21–38 untuk sisanya). Persaingan modal hanya disimulasikan di replay `lib-portofolio`
(dua cabang pusat/stres, koreksi `43369ed`), dan itu backtest. Untuk uang nyata, satu-satunya rekening adalah $40 Solana
yang sedang diam — jadi pertanyaan "siapa yang dapat modal" belum pernah benar-benar diuji, dan itu sendiri adalah celah.

## 3. Apakah peluangnya bisa dieksekusi

**Terukur malam ini:**
- **Atribusi wallet `rh_swap`: 226.646 dari 236.537 baris punya wallet = 95,8 %; 9.891 (4,2 %) unknown.** Unknown dilaporkan
  per baris peluang sebagai `unknown_pct`, tidak ditebak.
- **Kesehatan tick (6 jam):** 790 tick, **62 gagal (7,8 %)** — 28 timeout, 27 rate-limit 429, 2 fetch failed. Tick terakhir:
  60 blok, 1.460 log, 194 swap, 188 berwallet, 1 permintaan, **211 ms**, **tertinggal 56 blok ≈ 5,6 detik**.
- **Backlog & lompat kursor.** Bug nyata dan sudah diperbaiki (`86524eb`, 21:28 WIB): cabang LOMPAT hanya *mencatat* lubang
  data, kursor barunya disimpan setelah `getLogs`; satu `fetch failed` membatalkan tick sebelum penyimpanan, tick
  berikutnya membaca kursor lama, menghitung ketertinggalan yang sama, dan melompat lagi — `max(blok)` beku. **Ketertinggalan
  maksimum tercatat 131.279 blok (± 3,6 jam) sebelum perbaikan; sekarang < 10 detik.** Lubang tetap tersimpan sebagai baris
  `rh_swap_tick`, tidak hilang diam-diam. Inilah alasan jam-nol 7 hari kuletakkan di 21:39, bukan 17:11.
- **Jeda tape:** arc 12 dtk, bsc 32 dtk (ts situs → `diterima_pada`).
- **Jeda pemicu→keputusan:** tick kawanan 30 dtk; DIPLIQ mengambil **quote saat keputusan** (4 quote, 0 gagal) — satu-satunya
  lengan yang mengukur biaya pada momen keputusan.

**Per laporan, belum kuverifikasi ulang malam ini:** dedup rute — `logical trade = DISTINCT(tx, wallet, token, arah)` —
meruntuhkan **31,6 %** log swap menjadi satu perdagangan (angka validasi hari-1 `atribusi-rhswap`, per ±21:40 WIB).

**ASUMSI, bukan pengukuran — dan kamu benar menegur ini:**
- **Waktu kirim transaksi dan inclusion swap belum pernah kami ukur sekali pun.** "Latency" di rancangan KAWANAN7 hanya
  pemicu→keputusan. Jadi **paper fill bukan bukti live fill**, dan aku tidak akan menyebutnya begitu.
- Umur quote saat fill: tidak diukur (kecuali DIPLIQ yang mengambil quote di titik keputusan, tetapi tidak menahannya).
- Biaya Robinhood = `FEE_DEFAULT` 7 % putaran + $0,54 — **asumsi**; kurva quote nyata (`kurva-quote.md`) hanya ada untuk
  Solana & Arc. Semua angka RH karenanya lebih lemah daripada angka Solana.
- Likuiditas tier DIPLIQ bersandar pada 1 token per tier di `kurva-quote.md`, dan `liquidity_usd` DexScreener terbukti bisa
  basi/bertentangan dengan quote.

## 4. Hambatan hari ini dan 24 jam berikutnya

1. **SSH laptop→VPS putus-nyambung.** Sesi pertama berhasil (22:45); tiga percobaan berikutnya gagal — dua timeout langsung,
   dan **jump host mati**. Akibat konkret: pembacaan jalur harga OPTIMUS dari snapshot kita sendiri tidak selesai (§6).
2. **Server 1 core.** Sore ini CPU 100 % berjam-jam karena sisa skrip riset agen (4,5 jam) + dua backfill tesis berjalan
   bersamaan → event loop bot macet 27–57 dtk/menit dan sebagian besar "kegagalan kolektor" sore itu adalah kelaparan CPU,
   bukan bug. Sudah diatur: riset/backfill/ekspor **di laptop**, di server hanya `node -e` baca-saja + `nice -n 10`, satu
   proses, `pgrep` dulu. Saat pengukuran: load 1,14, tidak ada proses liar.
3. **Nitter: HIDUP, bukan mati.** Dua instance menjawab (131 + 68 baris), tulis terakhir 28 menit sebelum pengukuran.
   Tetapi isinya **tipis: 199 sebutan/24 jam untuk 76 handle**. Jadi statusnya **narasi = TIPIS/unavailable**, dan aku tidak
   menilai strategi narasi gagal dari feed ini. (Pukul ±20:00 WIB semua instance memang gagal — itu sudah lewat.)
4. **Rate limit RPC Robinhood** 429 pada 27 tick/6 jam.
5. **Antrean deploy:** WP + job kawal-manual menunggu **satu** restart (aturan: hanya saat `live_trades` MENUNGGU/DIKIRIM = 0;
   sekarang 0 karena live OFF).

**24 jam (pekerjaan, bukan fitur):**
- **18 Sep pagi WIB — deploy WP** (satu restart, sekalian job kawal-manual). Hasil terukur pertama: papan WP harian.
  Aku sudah menulis di muka bahwa **papan Robinhood akan KOSONG sampai ±20 Sep** (syarat ≥3 hari aktif vs rentang `rh_swap`
  yang baru beberapa jam) — kalau nanti kosong, itu hasil yang benar, bukan bug.
- **Backfill tesis dijalankan di LAPTOP** atas data ekspor, tidak di server.
- **Varian TS** (watchlist tesis+zona+invalidasi, §b) dibangun pelaksana lain, deploy 18 Sep.
- **Waktu review berdasarkan timestamp data:** KAWANAN7 hari-1 ditinjau **18 Sep 21:39 WIB**; DIPLIQ ditinjau pada 30 token
  baru; WP pada papan pertama yang tidak kosong.

## 5. Kandidat profit terkuat — dan pengakuan

**Belum ada edge yang terbukti.** Yang terbukti justru arah sebaliknya: keluarga copy-alert A–H, konfluensi KOL, struktur
on-chain, tape, rekayasa exit, scalping, retest, dan MP semuanya rugi sesudah biaya pada simulator yang sudah kamu perbaiki.
Tiga yang masih layak dibiayai waktu:

1. **Kawanan seluruh-chain Robinhood (KAWANAN7).** *Alasan:* satu-satunya perubahan yang menaikkan **cakupan** secara
   kualitatif (seluruh swap V4 chain vs 120 wallet tape), dan ia dipra-registrasi dengan tiga lengan + pembanding setara pada
   setiap baris. *Yang membantahnya:* 8 lolos dari 8.760 peluang dalam 1 jam pertama; riset ST hanya asosiasi; realized
   hari-1 −$33,18; momentum bisa menjelaskan seluruhnya. *Syarat stop:* hari-7 (24 Sep 21:39 WIB) — bila net ≤ 0, atau tidak
   mengalahkan kontrol acak, atau token unik < 20, **hentikan**; tidak ada perubahan parameter sebelum itu.
2. **DIPLIQ sel beku (DL).** *Alasan:* satu-satunya sel yang bertahan di skenario stres sesudah koreksi replay ($45,95 dari
   $40) dan satu-satunya lengan yang mengukur quote di titik keputusan. *Yang membantahnya:* 0/60 sel lolos seluruh saringan
   (token unik 18 < 20); 60 sel diuji → ±3 "menang" diharapkan karena kebetulan; biaya per tier bersandar 1 token/tier.
   *Syarat stop:* 30 token baru; net ≤ 0 atau token unik < 20 → mati. Hari-1: 12 dari 14 sinyal ditolak karena likuiditas di
   luar tier beku — itu artinya laju sinyalnya mungkin terlalu lambat untuk mencapai 30 token; akan kulaporkan apa adanya.
3. **Alur tesis → support (MP sekarang, TS besok).** *Alasan:* ini proses pemilik, dan satu-satunya bagian MP yang membayar
   di data adalah **exit**-nya (+$109,7 dari 9 posisi "naik + volume mengering" lawan −$409,3 dari 50 stop-loss).
   *Yang membantahnya:* MP secara keseluruhan −$299,6 dan **lebih buruk daripada masuk acak** pada token & sinyal yang sama
   (hanya mengalahkan 21/200 seed) → aturan **masuk**-nya yang rusak, bukan letak stop-nya. *Syarat stop:* bila TS tidak
   mengalahkan pembanding "tesis + entry saat ditemukan" pada exit & biaya yang sama, buang alur ini.

Aku tidak mengubah parameter apa pun sesudah melihat hasil baru. Usulan "bawa exit MP ke TS" kuperlakukan sebagai
**eksperimen baru yang harus dipra-registrasi**, bukan penyetelan MP yang sudah divonis.

## 6. Kasus Lord Jewawut / OPTIMUS

**Yang ADA di data kita** (token `0x0ff9072a1ead154d92c2d2fef16afba6028ce2b2`, chain robinhood, simbol OPTIMUS):
- Pertama terlihat bot **3 Sep 19:10 UTC**; 940 snapshot harga (4 Sep 03:53 UTC → 17 Sep 15:45 UTC); 568 baris `rh_swap`
  sejak kolektor menyala hari ini.
- **13 alert KOL, semuanya dari satu handle (`cosby`), semuanya 3–4 Sep**, pada mcap $10,0–20,3 jt, harga $0,0111–0,0216,
  ukuran $2,0–2,5 rb. Liputan kita berhenti di wilayah "serokan pertama", bukan kedua.
- `caller_post`: 3.914 baris (10 Sep 17:42 WIB → 22:34 WIB hari ini), **NOL baris untuk CA ini**.
- `x_sebut`: **tidak ada handle `lordjewawut`** — ia bukan bagian dari 30 handle yang dipantau, dan kolektor X baru menyala
  hari ini.

**GAP SPESIFIK (tidak kukarang):** (1) postingan 10 Sep **tidak pernah masuk sistem** — tidak ada di `caller_post`,
`x_sebut`, maupun `kol_alert`; (2) asal penemuan, CA yang ia sebut, modal, tx, dan realisasi "+$2,39K" **tidak dapat
diverifikasi** dari data kita — kartu PnL itu klaim pihak ketiga; (3) "serokan pertama" (harga & ukuran) tidak diketahui,
jadi angka itu tidak bisa dipisahkan antara serokan 1 dan 2; (4) **serokan lain dari periode yang sama, termasuk yang gagal,
tidak bisa kudaftar** — tidak ada satu pun rencana dari sumber itu yang masuk sistem. Itu gap, bukan nol.

**REKONSTRUKSI JALUR HARGA** — *sumber: lilin 1 jam indeks DEX pihak ketiga (Bitquery), 8–17 Sep, karena ssh ke DB kita
putus; FDV pada supply tetap 1.000.000.000, cocok dengan `tokens.mcap_usd` kita $6,16 jt, jadi kedua sumber sepakat:*

| | |
|---|---|
| Rentang FDV **10 Sep** (hari rencana) | **$3,73 – 5,79 jt** → **zona $3,5–2,0 jt TIDAK tersentuh hari itu** |
| Zona pertama tersentuh | **11 Sep 11:00 UTC** (18:00 WIB), low **$3,04 jt** — 1 hari 11 jam sesudah tanggal rencana |
| Entry executable | batas atas zona $3,5 jt = **$0,0035**; volume hari itu $330,6 rb → $40 tidak punya masalah likuiditas |
| Drawdown sesudah entry | turun ke **$1,55 jt, 14 Sep 17:00 UTC = −55,8 %** — **menembus lantai zona $2 jt** |
| Puncak sesudah entry | **$10,44 jt, 17 Sep 08:00 UTC = 2,98×** (inilah lonjakan yang kami pakai sebagai "template OPTIMUS", 3,19→10,44 jt dalam 1 jam) |
| Sekarang (17 Sep 15:00 UTC) | $6,16 jt = **+76 %** dari entry |

**Kesimpulan yang kuambil, dan batasnya.** Entry-nya *executable* — zona tersentuh, kedalaman cukup untuk $40, dan rencananya
ditulis sebelum harga sampai. Tetapi yang membuat kasus ini untung adalah **menahan −56 % selama 6 hari**, dan itu persis
yang dilarang seluruh exit baku kami (SL −30…−35 %, time stop 60–360 menit → posisi ini pasti mati 12–14 Sep). Lebih penting:
**invalidasi pemilik sendiri ("support pecah") seharusnya membatalkannya di 14 Sep**, karena $1,55 jt ada di bawah lantai zona
$2,0 jt. Jadi satu kartu ini tidak membuktikan profit konsisten; ia membuktikan bahwa **aturan invalidasi harus ditulis
sebelum harga bergerak**, dan bahwa "tembus lantai lalu pulih" adalah masalah desain yang belum kami pecahkan
(ARGUS malam ini melakukan hal yang sama: menembus ke $0,014408 lalu balik ke $0,015355).

## (a) Yang SUDAH menyambungkan tesis → entry support

**Varian MP**, kode di **`src2/belajar/mp.ts`** (`KODE_MP`, job `mp` didaftarkan di `src2/index.ts`), memakai
**`src2/keputusan/support.ts`** untuk zona (≥2 komponen independen: swing low, resist-jadi-support, konsolidasi, volume
node, VWAP, klaster beli, pantulan ulang, BOS/CHOCH). Rantainya: **narasi** (≥2 sumber atensi *independen* dalam 6 jam dari
`kol_alert` / `caller_post` / `rh_tape` / `wb_tape` / `x_sebut` — bukan satu alert KOL) → **holder** naik ≥ ambang dalam
30 mnt → **zona support valid tersentuh** → **exit** (naik ≥20 % + volume 5 mnt mengering 2 interval; atau holder turun ≥2 %
dari puncak; atau SL di bawah zona maks −25 %; atau hard exit 6 jam, `36f6f26`). Rancangan `docs/riset/RANCANGAN-MP.md`,
hasil `docs/riset/hasil-mp.md`.

**Kamu benar soal ledger.** `src2/belajar/tesisLedger.ts` (migrasi `070_tesis_ledger.sql`) **tidak tersambung ke MP**:
ledger hanya menyimpan tesis + mutu bukti + rapor puncak 6/24/72 jam; **tidak ada kolom zona, invalidasi, horizon, entry/fill,
atau exit**, dan MP tidak membacanya sama sekali. Jadi yang ada hari ini adalah dua hal terpisah: narasi→support (MP) dan
tesis bertimestamp (ledger). Aku tidak mengimplementasi ulang apa pun sebelum mengecek ini.

## (b) Yang BELUM, dan hambatannya

Belum ada: **watchlist yang menyimpan zona support, aturan invalidasi, horizon, dan ukuran SEBELUM harga tersentuh**, lalu
mencatat **semua** kandidat termasuk yang tidak pernah menyentuh zona, dibatalkan, atau gagal quote; dengan **tiga waktu
terpisah** (publikasi bukti / sistem menerima / keputusan) dan versi baru yang **tidak menimpa** keputusan lama.
Sedang dibangun sebagai **varian TS** (pelaksana lain, deploy 18 Sep), sebagai varian **BARU** dengan anggaran sendiri —
lengan KAWANAN7 & DIPLIQ yang sudah beku tidak kusentuh.

Hambatan: (i) ledger belum punya kolom rencana → migrasi baru; (ii) feed narasi tipis (199 sebutan/24 j) sehingga syarat
"≥2 sumber independen" akan jarang terpenuhi; (iii) satu restart server yang harus digabung dengan deploy WP.

**Rencanamu yang kuterima:** sambungkan ledger ke satu alur paper prospektif; tiga waktu terpisah; zona+invalidasi+horizon
disimpan sebelum entry; catat seluruh kandidat termasuk yang gagal; pembanding berpasangan (tesis+support vs tesis+entry
saat ditemukan, exit & biaya sama) plus kontrol "support tanpa tesis" memakai data sebelum entry; cabang virtual terpisah dan
tidak dijumlahkan; tidak ada skor 0–100 buatan (ledger memakai `kepercayaan` rendah/sedang/tinggi = **mutu bukti**).
**Yang kutolak/tunda:** mengubah lengan beku (ditolak — TS jadi varian baru); membeli layanan atau scan besar (tidak
dilakukan; satu-satunya sumber luar malam ini adalah 220 lilin 1 jam untuk kasus OPTIMUS); menyetel ulang MP sesudah
vonisnya terlihat (ditolak — hanya exit-nya yang boleh masuk TS, dan itu pun sebagai eksperimen terpra-registrasi).

## (c) Satu contoh watchlist LENGKAP dari informasi saat keputusan — ARGUS (chain arc)

Diambil dari keputusan nyata 17 Sep ±22:00 WIB, seluruhnya tercatat **sebelum/saat** entry, sumber `docs/riset/cek-argus.md`:

- **Token & pool.** CA `0xece5ca8bf9220718e5727754026757512212cb3c`; pool utama ARGUS/USDC fee 1 %, lahir 14 Sep 05:26 UTC.
  20 pool, semuanya base token yang sama → tidak ada kebingungan CA.
- **Bukti (dapat diperiksa, bertimestamp).** ArgusPad = launchpad permissionless di Arc; hari pertama mainnet memproses
  $202,35 jt volume dan mencetak 83.751 token/24 j (>86 % token chain, 82 % volume DEX). 80 % pendapatan platform dipakai
  buyback & burn $ARGUS. Sumber: argus.world/docs, x.com/arguspad, t.me/argus_arc, github.com/arguspad — plus pemberitaan
  pihak ketiga. Kontrak: klon EIP-1167 **tidak bisa di-upgrade**, tanpa `mint`/`blacklist`/`pause`/`setFee`; higiene 8/8 lolos
  dengan 3 ❔ (atribusi peluncur, `owner()` belum direnounce, pajak GMGN).
- **Tesis (≤3 kalimat).** Permintaan $ARGUS bersandar pada pendapatan fee launchpad yang dialirkan ke buyback-burn; selama
  ArgusPad tetap jalur peluncuran dominan di Arc, aliran fee itu berlanjut. **Mekanisme aliran ke pemegang token belum kami
  buktikan on-chain** — treasury +$250 rb/24 j terlihat, tetapi kausalitas buyback→harga **unknown**.
- **Zona entry (ditulis sebelum tersentuh).** **$0,014557 – $0,015717** (tengah $0,015133, skor 53/100), 4 komponen
  independen sepakat: swingLow, pantulanUlang, klasterBeli, resistJadiSup; tidak ada komponen yang "tidak tersedia".
- **Invalidasi.** Dua bacaan di bawah **$0,0142** → keluar. Peringatan yang dicatat bersamaan: struktur keseluruhan
  **BOS_TURUN**, jadi zona ini tempat harga berhenti sebentar, **bukan** konfirmasi pantulan.
- **Horizon.** Sampai pemicu BALIK ARAH (3 bin 15 mnt netto positif + jual ≥$1 rb maksimum 1/bin + harga > batas atas zona)
  atau invalidasi — **bukan** time stop 60 menit.
- **Quote/depth.** USDC nyata di pool utama **$467.383** + 44,06 jt ARGUS (≈$676 rb) → dua sisi ≈ $1,16 jt. Ukuran $40 tidak
  menggerakkan kedalaman itu; jadi **kelayakan entry di sini bukan kendala** — yang jadi kendala adalah tesisnya.
- **Ukuran.** Entry **manual pemilik**, di luar rekening $40 bot. Peran sistem = pengawal (kartu keluar + kartu arus bin),
  **tidak pernah memicu trade**.
- **Bukti lawan, dicatat di muka.** −39,9 %/24 j dan −60 % dari ATH; **netto arus 24 j −$356 rb**; KOL m0f0 menjual $31 rb;
  template OPTIMUS hanya **SEBAGIAN** cocok (jam terakhir masih netto −$14,1 rb dengan 30 jual ≥$1 rb senilai $112,7 rb,
  walau 15 menit terakhir +$19,8 rb dan deret jual ≥$1 rb runtuh 14→9→1); harga sempat menembus dasar zona ke $0,014408
  lalu balik ke $0,015355 (sapuan likuiditas, bukan penembusan yang bertahan). Batas data: 104 alamat router dibuang dari
  hitungan wallet, jadi penjual unik kemungkinan tercatat kurang.

Bentuknya benar — tetapi ia lahir dari permintaan pemilik, bukan dari alur otomatis. Itu persis yang harus dijadikan rutin
oleh TS, dan itu sebabnya aku memakainya sebagai template.

## (d) Status feed produksi
Ringkasnya (rincian di §1): `rh_swap` **sehat** (tertinggal <10 dtk, 95,8 % beratribusi, 7,8 % tick gagal karena rate limit);
`arc_swap` **sehat** (tick 6,5 dtk, selesai tanpa kehabisan anggaran); `arc_tape`/`bsc_tape` **hidup tapi praktis kosong**
(87/113 baris); `x_sebut` **hidup tapi tipis** (199 baris/76 handle, 2 instance) → narasi berstatus *unavailable/tipis*;
`tesis_ledger` **hidup** (54 baris, 21 langsung + 33 backfill, dipisah); `semesta30` & `clawrena_fee` hidup; **WP belum deploy**.

## (e) PnL prospektif terbaru
Lihat §2C. Ringkas dan jujur: **KW\* −$33,18** (10 tutup, 5 terbuka), **DL $0 — belum terukur** (2 posisi masih terbuka),
**MP −$20,23** (4 tutup, tidak satu pun untung), **WP nol (belum deploy)**, **SW nol (mati)**, **uang nyata nol trade sejak
14 Sep**. Tidak ada satu pun lengan baru yang menunjukkan profit prospektif hari ini.

## (f) Pekerjaan 24 jam yang paling dekat menutup celah
Lihat §4. Urutannya: **deploy WP (satu restart, 18 Sep pagi)** → **backfill tesis di laptop** → **varian TS** →
**tinjauan KAWANAN7 hari-1 pada 18 Sep 21:39 WIB berdasarkan timestamp data**.

Question:
1. **Jam nol 7 hari.** Aku meletakkannya di 17 Sep 21:39 WIB (restart yang memuat perbaikan kursor) dan membuang data
   17:11–21:39 yang berlubang. Kamu setuju, atau menurutmu data berlubang itu masih sah dipakai asal lubangnya tercatat?
2. **Laju sinyal vs pra-registrasi.** KAWANAN7 menghasilkan 8 lolos dari 8.760 peluang dalam 1 jam; DIPLIQ menolak 12 dari
   14 sinyal karena tier likuiditas. Dengan laju itu, syarat n ≥ 30 **dan** token unik ≥ 20 mungkin tidak tercapai dalam
   7 hari. Menurutmu: menerima "data tidak cukup" sebagai vonis sah, atau ada cara mengendurkan yang **tidak** melanggar
   pra-registrasi (misal memperpanjang jendela, bukan mengubah ambang)?
3. **Invalidasi yang tembus lalu pulih.** OPTIMUS menembus lantai zona ($1,55 jt vs lantai $2,0 jt) lalu naik 2,98×; ARGUS
   menembus $0,014408 lalu balik ke dalam zona dalam satu jam. Aturan invalidasi apa yang sah dan bebas look-ahead untuk
   membedakan "sapuan likuiditas" dari "support pecah" — dan bagaimana mengujinya tanpa survivorship?
4. **Pembanding minimum untuk TS.** Dengan n kecil (feed narasi 199 sebutan/24 j), pembanding mana yang kamu anggap WAJIB
   agar hasil 7 hari TS bisa dipercaya sama sekali, dan berapa n minimum sebelum aku boleh menyebut apa pun tentangnya?
5. **Vonis MP.** Aku ingin menyatakan aturan **masuk** MP MATI (lebih buruk dari acak: 21/200 seed) dan hanya membawa
   **exit**-nya ("naik + volume mengering") ke TS sebagai eksperimen baru terpra-registrasi. Setuju, atau menurutmu exit itu
   pun sudah tercemar karena dipilih sesudah melihat hasil MP?
6. **Latensi eksekusi.** Kirim & inclusion swap belum pernah kami ukur. Apa cara termurah mengukurnya **tanpa** menyalakan
   live dan tanpa membelanjakan modal — cukupkah mengukur waktu quote→simulasi transaksi, atau menurutmu angka itu tidak
   berguna sampai ada satu transaksi nyata?
