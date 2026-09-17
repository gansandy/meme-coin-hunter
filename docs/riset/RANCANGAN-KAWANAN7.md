# RANCANGAN KAWANAN7 — pra-registrasi uji prospektif 7 hari

**Ditulis 17 September 2026, SEBELUM satu pun hasil dilihat.** Jalur utama pilihan direktur sesuai partner Astra
`astra/jawaban/20260917-1745-banting-setir.md` §A. Latar: `docs/riset/hasil-stampede.md`, `RANCANGAN-STAMPEDE.md`.

Modul: `src2/belajar/kawanan.ts` (job `kawanan`, 30 dtk) · tabel `kawanan_peluang` (migrasi `068_kawanan.sql`) ·
sumber `rh_swap` (migrasi 066, kolektor `src2/collectors/rhSwap.ts`, job `rh-swap` 2 dtk) ·
validasi hari 1: `src2/alat/atribusi-rhswap.ts` · uji sintetis: `src2/alat/uji-kawanan.ts`.

> **Status: EKSPERIMEN, BELUM TERBUKTI.** Semua posisi PAPER. Varian `KW*` **tidak** ada di `pt.varianGerbang`,
> jadi tidak ada jalur otomatis apa pun dari uji ini ke uang sungguhan. Tidak ada live yang dinyalakan.

---

## 1. Kenapa uji ini, dan apa yang BELUM dibuktikan

Riset ST menemukan asosiasi awal: pada sampel yang tercakup, kerumunan pembeli mendahului harga
(22–36 % pemicu mencapai +50 % dalam 60 mnt vs 9–14 % pada momen acak di token yang sama, jeda median 4–10 menit).
Tetapi sampelnya hanya **120 wallet** `rh_tape`, sehingga "kawanan rotasi ≥ 5 wallet" cuma terjadi **sekali dalam
6,5 hari** — itu bukan uji kuat, dan **rotasi belum terbukti menambah apa pun di atas jumlah pembeli biasa**.

Yang berubah sekarang adalah CAKUPAN, bukan hipotesis: `rh_swap` merekam **seluruh** swap V4 chain Robinhood.

Yang uji ini **tidak** akan buktikan, dan tidak boleh diklaim: kausalitas. Data observasional dengan pembanding
dan kontrol hanya mengurangi penjelasan momentum/seleksi; ia tidak membuktikan dolar hasil jual A membiayai B.
ROT-* di sini adalah **rotasi perilaku**, bukan pelacakan saldo.

## 2. Semesta launchpad — DIBEKUKAN

Token **T** masuk semesta bila T diperdagangkan di PoolManager V4 chain Robinhood (yaitu muncul di `rh_swap`) **dan**

* launchpad T dikenal lewat intel HOOD (`hood_intel_<addr>.launchpad` ≠ null) — "launchpad Robinhood yang dikenal"; **atau**
* umur pool T ≤ **24 jam**.

Umur diambil dari `tokens.pair_created_at`; bila kosong, dari swap **pertama** yang pernah kita lihat di `rh_swap`.
Bila swap pertama itu jatuh pada tepi retensi 72 jam, umur **tersensor → `null` (tidak diketahui)** — bukan "tua",
bukan "muda", dan baris peluang tetap ditulis dengan alasan itu. Alamat quote/infrastruktur (PoolManager, WETH,
USDG, alamat nol/bakar, `0x00000000…`) **selalu** di luar semesta. Pool rug/delist **tidak dihapus** dari ledger.

## 3. Atribusi trader & logical trade (hari 1)

* Kunci raw log = `(chain, txHash, logIndex)`; pada tabel satu-chain ini `PRIMARY KEY (blok, log_index)` setara.
* **Logical trade** = `DISTINCT (tx, wallet, token, arah)`, waktunya = log pertama. Satu rute multi-hop atau
  satu multicall = **satu** beli. Multicall yang menyentuh dua token berbeda tetap dua logical trade (dua aset).
* `wallet` = ujung kaki Transfer (penerima token), bukan `topics[2]` event Swap (itu router, sama untuk ribuan orang).
  Penerima ≠ pengirim adalah hal normal (smart account, relay, fee transfer); `atribusi-rhswap.ts` melaporkan
  **persentase** wallet-kita = `tx.from` dan contoh yang berbeda, alih-alih mengklaim keduanya identik.
* **Unknown** (swap tanpa wallet/token/arah) disimpan terpisah di `rh_swap` dan dilaporkan sebagai `unknown_pct`
  pada setiap baris peluang. Missing-data **bukan** gagal.
* Dicatat: `pada` (block time) **dan** `diterima` (received_at, kolom baru migrasi 068), backlog blok per tick,
  blok hilang antar tick, tick yang mundur/tumpang tindih (indikasi reorg), beban RPC.
* Wallet dengan ≥ `walletSibukMinSwapJam` (200) swap/jam diperlakukan sebagai MM/bot/infrastruktur dan
  **dikeluarkan** dari hitungan kawanan (dicatat, bukan disembunyikan).

**Gerbang mutu hari 1:** ≥ 200 tx unik dalam sampel. Bila atribusi wallet < 50 % volume, uji tetap jalan tetapi
seluruh laporan wajib membawa angka cakupan itu di headline.

## 4. Empat lengan sinyal — DIBEKUKAN

Jendela dihitung **MUNDUR** dari momen keputusan (`kini − 8 mnt … kini`). Anggota yang datang **sesudah** entry
tidak pernah ikut dihitung — ini kebocoran look-ahead yang paling mudah terjadi, dan diuji di `uji-kawanan.ts` §3.

| lengan | definisi | N awal |
|---|---|---:|
| **BUY** | pembeli unik menuju token B dalam jendela | 5 |
| **ROT-node** | pembeli B yang menjual token **lain** ≤ 10 mnt sebelum membeli (rotasi per wallet) | 5 |
| **ROT-edge** | wallet berbeda yang pindah dari sumber **A yang SAMA** ke B (sisi A→B) | 5 |
| **BUY+SUP** | sinyal BUY memilih token; **entry teknikal** saat harga menyentuh zona support valid | 5 |

N = 5, jendela 8 menit, sell→buy ≤ 10 menit adalah **titik awal eksplorasi**, bukan ambang yang terbukti optimal.
Satu penjualan A yang diikuti pembelian B *dan* C tidak menggandakan nilai ke semua tujuan (diuji §2).

**BUY+SUP** (permintaan pemilik: "gabungkan dengan teknikal untuk ambil posisi"), dibekukan sekarang:
sesudah sinyal BUY, kandidat menunggu **zona support valid** dari `src2/keputusan/support.ts` — valid berarti
**≥ 2 komponen independen** sepakat (komponen pelengkap `tekananBeli`/`emaDinamis` tidak pernah membuat zona valid
sendirian), skor ≥ 40, harga menyentuh zona dalam toleransi 2 %, dengan **konfirmasi 2 bacaan tanpa low baru**
(turun > 1 % di bawah low bacaan sebelumnya mengulang hitungan). **TTL 30 menit** sejak sinyal — bukan 120 detik.
Bar 1 menit dan tape dibentuk dari `rh_swap` token itu sendiri (harga mentah = quote/token, rasionya bebas desimal).
TTL habis tanpa zona valid → baris **`tanpa_support`** ditulis ke ledger sebagai **denominator**; ia tidak boleh
hilang diam-diam. Perbandingan BUY+SUP vs BUY polos dilakukan **berpasangan** lewat `pasangan_id` (token & pemicu
yang sama), sehingga yang diukur adalah selisih **entry**, bukan selisih pemilihan token.

### Filter tambahan — KOLOM TERPISAH, bukan satu gerbang

`f_rank1` (token peringkat 1 menurut pembeli unik pada tick itu), `f_umur` (≤ 24 j), `f_antipump`
(belum +30 % dalam 15 menit), `f_konfirmasi` (2 bacaan berurutan). Semua disimpan sendiri-sendiri di
`kawanan_peluang`, dan laporan `/pm` menampilkan efek **masing-masing**. Bila gabungan filter menghasilkan
nol trade, itu **tidak** boleh dibaca sebagai "mekanismenya kalah".

## 5. Exit — DIBEKUKAN sebelum hasil

* **X1** (utama): TP **+40 %** jual **50 %**, sisa **trailing 25 %**, **SL −25 %**, **time stop keras 60 menit**.
* **X2** (sekunder, ditentukan sekarang): TP **+100 %** jual **100 %**, SL −25 %, **hard stop 30 menit**.
* X2 dibuka pada **entry yang identik** dengan X1 (harga kembar), supaya dua kebijakan exit dibandingkan pada
  entry yang sama — bukan pada trade yang berbeda (kritik Astra §1). BUY+SUP hanya memakai X1: yang diuji di
  lengan itu adalah **entry**-nya.
* Ukuran **$8** per posisi; **rekening virtual $40 per kebijakan** (`src2/alat/lib-portofolio.ts`, dua cabang:
  pusat **dan** stres, keduanya dilaporkan — saldo stres wajib hasil `replaySatuRekening(..., { stres: true })`,
  bukan pengurangan di atas kertas).
* Fill virtual = harga saat keputusan + **latensi tercatat** (`latensi_ms` = jeda pemicu terakhir → keputusan).
  Sensitivitas latensi **1 / 5 / 15 / 45 detik** dilaporkan sebagai skenario, dihitung mundur dari `rh_swap`;
  skenario tercepat tidak boleh dipilih tanpa bukti bisa dieksekusi.

## 6. Pembanding & kontrol

1. **Pembanding setara.** Peluang dibandingkan dengan momen pada token lain yang sebanding dalam:
   momentum SEBELUM sinyal (`mom_pct`), umur, likuiditas/depth, dan jam. Semua kolom itu ditulis pada setiap baris.
2. **Rotasi di atas BUY.** Pertanyaan pokoknya bukan "apakah ROT untung", melainkan **apakah ROT-node/ROT-edge
   menambah sesuatu di atas BUY** pada himpunan peluang dan keadaan harga yang sebanding.
3. **Kontrol acak-sesudah** (diagnostik, bukan kontrol kausal sempurna): momen acak pada token yang sama.
4. **Permutasi identitas wallet**: acak label wallet sambil mempertahankan waktu & aktivitas; bila "kawanan"
   tetap terlihat sekuat aslinya, yang kita ukur adalah intensitas aktivitas, bukan kelompok orang.
5. **Tidak ada fitur sesudah entry** yang boleh dipakai untuk mencocokkan kontrol.
6. Ketidakpastian dilaporkan dengan **pengelompokan token/hari**, bukan menganggap entry berulang token yang
   sama sebagai unit independen; konsentrasi (share token/hari terbesar) selalu ikut dilaporkan.

## 7. Aturan berhenti hari 7 — ditetapkan sekarang

* **≥ 30 token unik terisi** dan net (sesudah biaya) **tidak positif** ATAU **tidak mengalahkan BUY polos**
  → **HENTIKAN** varian rotasi beku ini. Tidak diperpanjang, tidak diubah ambangnya lalu dihitung ulang.
* **< 30 token unik**, data rusak, quote tak tersedia, atau unknown terlalu banyak → **BELUM TERUKUR**.
  Bukan "hampir untung", bukan alasan memperpanjang otomatis.
* n = 30 adalah **batas operasional minimum, bukan jaminan signifikansi**. Lolos ambang jumlah **tidak** pernah
  cukup untuk naik live.
* Untuk BUY+SUP tambahan: bandingkan **berpasangan** dengan BUY pada token yang sama, dan laporkan berapa
  persen sinyal berakhir `tanpa_support` (denominator) — bukan hanya yang berhasil masuk.

## 8. Yang dilaporkan tiap hari (`/pm`)

Peluang per lengan · fill · net per lengan (X1 dan X2 terpisah, biaya nyata & skenario) · token unik ·
`unknown %` · latensi kolektor p50/p95 · jeda pemicu→keputusan · alasan gagal tersering · efek tiap filter
sendiri-sendiri · progres token unik terisi menuju 30.

## 9. Beban & batas operasional

Job `kawanan` **tidak memakai RPC sama sekali** (murni SQL lokal atas `rh_swap`); satu-satunya panggilan jaringan
adalah penyegaran harga DexScreener saat sebuah posisi paper benar-benar dibuka, lewat `bukaPosisiUji` yang
sudah membawa penjaga harga. Kolektor `rh-swap` tetap 2 permintaan/tick (1 req/dtk). Validasi hari 1 memakai
spot-check RPC berjeda ≥ 2,5 dtk (≈ 0,4 req/dtk) dan tidak pernah paralel — RPC publik Robinhood menghukum
**burst**, bukan laju. Kartu dibatasi `maksKartuPerJam` (6); peluang yang melebihi batas **tetap tercatat**.

---

## 10. Tambahan (perintah direktur, 17 Sep 2026 malam): wallet terpantau di tape `rh_swap`

**Bukan lengan uji.** Lengan yang sudah dibekukan di §4 tidak berubah; ini pengamatan + kartu.

Riset KE menemukan **6 dari 8 handle Elit Global nol baris** di semua sumber lama (copyfomo, tape, sumber_china).
Itu **cakupan yang hilang**, bukan bukti mereka tidak berdagang. `rh_swap` merekam seluruh swap chain Robinhood,
jadi alamat EVM handle di `fomo_wallet` (termasuk 6 anggota Elit Global yang baru diimpor: bjornXBT, Friday7th, dll.)
dicocokkan langsung di tape.

* Alamat Fomo adalah **dompet KONTRAK per pengguna**. Alamat kontrak itulah yang diperlakukan sebagai
  **pemilik ekonomi** — bukan pembayar gas, bukan router.
* Logical trade membawa kolom `handle` + `cocok` (`wallet` = kaki Transfer, `pengirim` = `topics[2]`).
* Tabel `wallet_terpantau_trade` (migrasi `069_wallet_terpantau.sql`): handle, wallet, cocok, token, arah, usd,
  blok, tx, waktu blok, waktu diterima, umur token, pembeli unik 8 menit. `UNIQUE(tx, wallet, token, arah)`.
* Kartu **`👑 ELIT GLOBAL beli`** ke `notifySinyal` saat anggota terverifikasi **membeli** token umur ≤ 24 jam:
  CA penuh, ukuran, umur, likuiditas, pembeli unik 8 menit, sisi kecocokan. Maksimum **1 kartu/token/jam**.
  Ukuran `null` bila quote bukan stabil — ditulis "?", tidak pernah ditebak.
* `/pm` menambahkan satu baris: jumlah trade, handle, token; **0 trade dilaporkan sebagai cakupan masih kosong**,
  bukan sebagai bukti mereka tidak berdagang.
