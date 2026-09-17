# RANCANGAN KLAN (Riset KE) — pra-registrasi (17 Sep 2026, ditulis SEBELUM hasil dilihat)

Perintah pemilik (17 Sep 2026), apa adanya:

> "perhatikan clan elit global di fomo, pelajari di sana apa yang mereka aped. dari setiap user yang ada, apa
> token yang dibeli mereka bersama-sama, token baru yang sebagian besar mereka ambil, atau ada token baru yang
> dibeli oleh address mereka. ini team kumpulan orang-orang yang tradingnya profit. perhatikan address mereka,
> posisi mereka, bagaimana mereka trading. apa yang bisa diambil dari data ini supaya kita bisa ikut entry di
> posisi bagus. mungkin juga mereka ada side wallet yang perlu dideteksi kalau side wallet keluar."

Premis pemilik — "ini tim kumpulan orang yang tradingnya profit" — **diperlakukan sebagai hipotesis, bukan
fakta**. PnL klan yang ditampilkan fomo.family adalah angka yang mereka publikasikan sendiri, dan seluruh
riset A–S sudah berulang kali menunjukkan bahwa "trader yang terlihat untung di papan peringkat" tidak sama
dengan "mengikutinya untung" (hasil-u: Solana top-20 −$298/131 kesempatan, RH top-20 −$917/641). Karena itu
riset ini **tidak** mengasumsikan klan itu bagus; ia menguji apakah **serempaknya** mereka membeli membawa
informasi melebihi alert tunggal.

**Hipotesis H1 (KONFLUENSI KLAN).** Ketika ≥ k anggota **berbeda** dari satu klan membeli token yang sama
(umur ≤ 48 j) dalam jendela W menit, harga sesudah anggota ke-k naik lebih sering/lebih jauh daripada
(a) alert KOL tunggal dan (b) momen acak pada token yang sama.

**Hipotesis nol yang ingin dibunuh.** Tidak ada (k × W × exit × modal) yang sekaligus (a) lolos `evaluasi`
`lib-bt` apa adanya, (b) mengalahkan kontrol acak-sesudah paired 200 seed, (c) mengalahkan baseline alert
tunggal, dan (d) tetap positif di skenario stres (unresolved −100 %).

**Hipotesis H2 (SIDE WALLET).** Wallet yang berkaitan dengan alamat anggota (pendanaan atau co-buy berulang)
menjual **lebih dulu** daripada wallet utama, sehingga "side wallet keluar" adalah pendahulu distribusi.
Nol: jalur harga 30/60 mnt sesudah side wallet keluar tidak berbeda dari jalur harga sesudah momen acak.

Pelajaran yang membentuk rancangan ini: **hasil-s** (ikut alert tunggal rugi sesudah biaya nyata),
**hasil-pw** (yang memisahkan pemenang adalah exit bertahap, bukan momen masuk), **hasil-dipliq** (sel yang
terlihat menang ternyata konsentrasi 1 token), **hasil-stampede** (kawanan vs sekadar volume),
**kurva-quote.md** (biaya putaran ditentukan likuiditas pool), **riset-beli-kecil** (subset konfluensi yang
dipilih sesudah melihat hasil = look-ahead).

---

## 0. Batas data — ditulis di muka supaya hasil tidak dibaca berlebihan

| sumber | isi | batas keras |
|---|---|---|
| `sumber_china` jenis=`alliance` | nama klan (`aliansi`), `aliansiPnl`, handle anggota — cermin fomo.family lewat 985monitor | **cermin, bukan API resmi.** Keanggotaan hanya terlihat sejauh 985monitor menangkapnya; anggota yang tidak pernah muncul di feed tidak ada di sini. Tidak ada stempel waktu gabung/keluar klan → keanggotaan diperlakukan **statis** (risiko look-ahead: seseorang bisa masuk klan *sesudah* trade bagusnya). Ini ditulis sebagai batas, bukan disembunyikan. |
| `kol_fomo_events` + `sumber_china` jenis=`event` | beli/jual per handle per token, `mcap_usd` saat event, `payload_json.currentSizeUsd` = posisi tersisa | event = apa yang fomo **siarkan**, bukan seluruh trade orang itu. Beli yang tidak disiarkan tidak terlihat. `currentSizeUsd` adalah nilai saat event terakhir, **bisa basi**. |
| `fomo_wallet` | handle → alamat (bukti fomoscan; EVM satu alamat untuk robinhood/bsc/base, SOL terpisah) | tidak semua anggota punya alamat; yang kosong diambil dari fomoscan (≤ 40 handle, jeda ≥ 2 dtk) dan ditandai `verifikasi:"fomoscan"` — **bukti tingkat cermin**, bukan on-chain, kecuali dikonfirmasi 3–5 alert. |
| `rh_tape` / `wb_tape` | tape Robinhood 147 wallet / Solana | **bukan seluruh chain**; co-buy hanya terlihat bila wallet lawan kebetulan ada di tape. Nol co-buy ≠ tidak ada side wallet. |
| `token_snapshots` | harga ±60 dtk | hanya token yang pernah masuk semesta kita → seluruh angka PnL **bersyarat pada token yang kebetulan dipantau**. Bias seleksi dilaporkan, tidak disembunyikan. |
| RPC EVM / Helius | transfer untuk deteksi pendanaan | Bitquery & Alchemy **kuota habis**; Helius ≤ 1.500 req. Karena itu jejak pendanaan dibatasi: ≤ 20 alamat × jendela 30 hari × chunk aman, dan **Solana hanya sampel** (`getSignaturesForAddress` terbatas). Cakupan yang tidak tercapai ditulis sebagai lubang. |

### 0.1 Rencana bila klan "elit global" tidak ada

Nama klan dicari case-insensitive terhadap `elit`/`elite`/`global`. Bila tidak ada yang cocok, laporan
**wajib** memuat daftar seluruh nama klan + PnL + jumlah anggota, lalu memakai klan ber-PnL tertinggi
sebagai **proksi** dengan tanda `PROKSI — bukan klan yang pemilik maksud` di setiap tabel. Bila
`sumber_china` jenis=`alliance` kosong sama sekali, riset dihentikan pada bagian deskriptif dan dilaporkan
sebagai kekurangan data — **tidak** diganti diam-diam dengan sekumpulan KOL pilihan sendiri (itu akan jadi
klan yang saya karang, dan hasilnya pasti terlihat bagus karena saya yang memilih).

## 1. Definisi sinyal (dikunci sekarang)

**Beli anggota.** Event `type='buy'` dari handle yang terdaftar sebagai anggota klan, pada token dengan CA
diketahui. Beli berulang oleh handle yang sama dihitung **satu** (satu orang = satu suara).

**KONFLUENSI KLAN(k, W).** Pada waktu `t` sebuah token `B` memicu bila:
1. jumlah **handle anggota berbeda** yang membeli `B` dalam `[t − W, t]` mencapai tepat `k` (pemicu = beli
   anggota **ke-k**, jadi `t` = waktu beli anggota ke-k);
2. umur `B` ≤ **48 jam** (`tokens.pair_created_at`, jatuh ke `first_seen_at`; tidak diketahui → dibuang);
3. satu pemicu per token (yang pertama saja) — mencegah satu token menyumbang banyak trade.

Grid dikunci: `k ∈ {2, 3, 4}` × `W ∈ {15, 60, 180}` menit = 9 sel sinyal.

**Entry.** Snapshot tersedia pertama sesudah `t + 45 dtk`, **TTL 120 dtk** (`lib-bt.pilihMasuk`). Tidak ada
quote dalam TTL → `tanpa_quote`, masuk penyebut, tidak jadi posisi.

**TOKEN BARU MAYORITAS (deskriptif).** Token umur < 6 j yang diambil ≥ 50 % anggota. Untuk tiap token itu
dicek apakah ada anggota/alamat anggota yang membeli **≤ 60 dtk sesudah lahir** atau merupakan deployer —
kalau ya, ditandai **orang dalam (peluncuran sendiri)**, dan sinyalnya dilaporkan **terpisah**, karena
mengikuti peluncuran orang dalam adalah permainan yang sama sekali berbeda dari mengikuti konfluensi.

## 2. Exit — DIBEKUKAN sebelum hasil

| kode | aturan |
|---|---|
| E1 (PW) | TP1 **+50 %** jual 50 % · **trailing 30 %** sisa · SL **−30 %** · time-stop **KERAS 60 mnt** |
| E2 (PW panjang) | sama, time-stop **KERAS 6 jam (360 mnt)** |
| E3 (ikut klan) | E1 + keluar penuh saat **anggota pertama yang membeli** menjual (event `sell` handle itu) |

`timeStopMode: "keras"` ditulis eksplisit. Exit tetangga untuk uji `evaluasi` dari `tetanggaDari()` apa
adanya. Ukuran **$8** dan **$38**; replay satu rekening **$40** (`lib-portofolio.ts`) untuk sel terbaik.
Biaya: `FEE_DEFAULT` per chain; Solana per tier likuiditas dari `docs/riset/kurva-quote.md` bila tier diketahui.

## 3. Kontrol (dikunci)

1. **(i) acak-sesudah paired, 200 seed** — token, exit, biaya identik; waktu masuk acak seragam di
   `[pemicu, pemicu + 6 jam]`. Menguji apakah **momen konfluensi** lebih baik dari momen sembarang.
2. **(ii) baseline alert tunggal** — masuk pada tiap beli anggota **pertama** (k = 1) atas token yang sama,
   exit sama. Menguji apakah menunggu anggota ke-k menambah apa pun di atas "ikut satu orang".
3. **(iii) kontrol bukan-klan** — `k` handle berbeda dari kumpulan KOL **di luar** klan membeli token yang
   sama dalam W. Menguji apakah yang bekerja adalah **klannya** atau sekadar "beberapa KOL serempak".

Ketiganya wajib; sel yang hanya mengalahkan (i) **tidak** dinyatakan lolos.

## 4. Vonis — aturan lolos TIDAK diubah

`evaluasi` `lib-bt` apa adanya (n ≥ 30 · tanpa-terbaik > 0 · kedua paruh tanpa-terbaik > 0 dengan n ≥ 8 ·
≥ 3/4 exit tetangga > 0 · tidak ada satu hari > 60 % untung), **dan** `lolosStres`, **dan** mengalahkan
ketiga kontrol. Wajib dilaporkan di tiap sel: sinyal/hari, token unik, dan **konsentrasi** (berapa % net
dari satu token — pelajaran DIPLIQ). Sel dengan n < 30 dilaporkan sebagai **deskriptif saja**, tidak pernah
sebagai temuan — dengan 9 sel × 3 exit × 2 modal = 54 sel, beban banyak-perbandingan besar dan ditulis
di vonis.

## 5. Side wallet — definisi dikunci

Untuk tiap alamat anggota `A`, kandidat side wallet `S` dinilai dari dua bukti:

* **(a) pendanaan** — ada transfer native/token `A → S` atau `S → A` dalam 30 hari (EVM: `eth_getLogs`
  Transfer topic dengan `A` di topic1/topic2, chunk blok aman; Solana: Helius `getSignaturesForAddress`,
  **sampel** karena kuota). Bukti kuat, skor **3**.
* **(b) co-buy** — `S` membeli token yang sama dalam **±60 dtk** dari `A` pada **≥ 3 token berbeda**
  (dari `rh_tape`/`wb_tape`). Skor **1 per token bersama di atas 3**, maksimum 3.

`skorKeterkaitan = a + b`; kandidat dilaporkan dengan bukti mentah (tx hash / daftar token), **tanpa**
mengklaim identitas. Wallet yang berkaitan dengan **banyak** alamat anggota sekaligus (> 3) ditandai
**infrastruktur bersama** (bursa/router/bot MEV), bukan side wallet — ini penyaring wajib, karena tanpa itu
setiap CEX hot wallet akan lolos.

**Kejadian "side wallet keluar".** `S` menjual ≥ 50 % posisinya (direkonstruksi Σbeli − Σjual di dalam tape)
sementara `A` **masih pegang** (belum ada event sell / `currentSizeUsd` > 0). Untuk tiap kejadian dicatat
harga pada +30 dan +60 menit relatif harga saat `S` keluar, dibandingkan **momen acak** pada token yang sama
(200 seed). Bila n < 10 kejadian, hasil ditulis **"belum bernilai, n terlalu kecil"** — tidak dipoles.

## 6. Bagian deskriptif (BUKAN uji — tidak boleh dibaca sebagai bukti)

**(a) Profil anggota**: handle, alamat EVM/SOL + status verifikasi, n beli 14 hari, hit ≥ 1,8×/24 j **di
harga alert**, ukuran median, chain favorit, jam aktif (UTC & WIB), gaya masuk/keluar memakai definisi
`bt-pw.ts` (`sniper-lahir` / `breakout-puncak` / `pullback-ringan` / `dip-dalam`; `kilat` / `hari-sama` /
`pegang-lama`).

**(b) Beli bersama per token**: urutan anggota, jeda antar anggota, mcap saat tiap anggota masuk, % anggota
ikut, jalur harga sesudah anggota ke-k.

**(c) Posisi sekarang**: token yang masih dipegang ≥ 2 anggota (`currentSizeUsd` > 0) dan mcap kini ≤ 3×
mcap masuk median, dengan CA penuh. Ini **daftar pantau untuk pemilik**, bukan sinyal beli — ditulis
eksplisit di tabel, karena "masih dipegang" adalah informasi yang bisa basi berjam-jam.

## 7. Prospektif — apa yang dipasang apa pun hasilnya

`src2/belajar/klanElit.ts`, job 5 menit, **paper saja** lewat `bukaPosisiUji` (varian **KE**; TIDAK
dimasukkan `pt.varianGerbang`, jadi tidak pernah menyentuh live). Kartu `👑 KLAN ELIT` ke `notifySinyal`
(CA penuh, anggota yang beli + urutan + mcap, % anggota, posisi sekarang, side wallet terdeteksi) dan
`👑 KLAN KELUAR` saat anggota/side wallet menjual. Parameter `k` & `W` diambil dari sel terbaik yang
**lolos**; bila tidak ada yang lolos dipakai `k = 3`, `W = 60` dan kartu **wajib** membawa tanda
"belum lolos uji — pantau saja". `/klan` Telegram menampilkan profil + posisi sekarang.
Config `klanElit { aktif, namaKlan, k, jendelaMenit, umurMaksJam: 48, … }`, default `aktif: false` bila
tidak ada sel yang lolos.

## 8. Yang TIDAK dilakukan

Tidak menyalakan live, tidak menyentuh `pt.varianGerbang`, tidak mengubah varian F/W/K (dibekukan pemilik),
tidak mengubah `lib-bt.ts`. Tidak ada riset on-chain berat tanpa izin (kuota). Kunci API tidak dicetak.
Restart produksi hanya saat `live_trades` MENUNGGU/DIKIRIM = 0.

Keluaran: `src2/alat/bt-klan.ts` → `docs/riset/hasil-klan.md` + `hasil-klan.json`.
