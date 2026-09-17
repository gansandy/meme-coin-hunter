# RANCANGAN STAMPEDE — pra-registrasi (17 Sep 2026, ditulis SEBELUM hasil dilihat)

Pemilik mengirim promosi alat **STAMPEDE** (Robinhood chain). Klaim alat itu, apa adanya:

> tiap beberapa detik membaca **semua** trade launchpad; mendeteksi wallet yang JUAL koin A lalu BELI koin B
> dalam beberapa menit; menghitung **kawanan** = ≥ N wallet BERBEDA melakukan rotasi yang sama dalam jendela
> 8 menit (satu wallet beli 9× = noise); memeringkat koin menurut jumlah wallet yang masuk dan laju
> pertumbuhannya. Replay: $100 → $2.640 dalam 41 menit.

Angka $100 → $2.640 adalah **replay satu jam terpilih** — diperlakukan sebagai promosi, bukan bukti.
Yang diuji di sini hanya **mekanismenya**: apakah "wallet berotasi keluar dari koin A ke koin B secara
serempak" mendahului kenaikan harga koin B, pada data yang kita punya sendiri.

**Hipotesis H1.** Rotasi serempak (jual A → beli B oleh banyak wallet berbeda dalam jendela pendek) adalah
sinyal yang berbeda dari sekadar "banyak pembeli", dan mendahului kenaikan harga B cukup jauh untuk
menutup biaya putaran.

**Hipotesis nol yang ingin dibunuh.** Tidak ada konfigurasi (N × exit × chain) yang sekaligus (a) lolos
`evaluasi` `lib-bt` apa adanya, (b) mengalahkan kontrol acak-sesudah pada token yang sama, (c) mengalahkan
kawanan **tanpa** syarat rotasi (sekadar N pembeli unik/8 mnt), dan (d) mengalahkan rotasi dari **satu**
wallet saja.

Pelajaran yang membentuk rancangan ini: **hasil-u** (net-flow per token gagal; "volume saja" punya lift
+2,3 % — di bawah lantai biaya), **hasil-pw/mp** (yang memisahkan pemenang adalah exit bertahap dan
volume mengering, bukan momen masuk), **kurva-quote** (biaya putaran ditentukan likuiditas pool).
Karena hasil-u sudah menghukum "volume saja", kontrol (ii) adalah kontrol yang paling penting di sini:
kalau rotasi tidak mengalahkan hitungan pembeli unik biasa, STAMPEDE hanyalah penghitung volume mahal.

---

## 0. Batas data — ditulis di muka supaya hasil tidak dibaca berlebihan

| sumber | isi | batas keras |
|---|---|---|
| `rh_tape` | Robinhood, **124 wallet** aktif (dari 147 terdaftar), 14.825 trade, 1.099 token, 10–16 Sep | **BUKAN seluruh chain.** STAMPEDE mengaku membaca *semua* trade launchpad; kita hanya melihat lubang kunci ±124 wallet. Kawanan N = 5 pada 124 wallet ≈ 4 % populasi kita, tetapi porsi tak diketahui dari populasi chain. |
| `wb_tape` | Solana, 5.697 wallet terpantau, 133.683 trade, 3.538 token | ada `usd`, **tidak ada harga token** → rotasi bisa dihitung, PnL harus dari `token_snapshots`. |
| `token_snapshots` | harga ±60 dtk (20 dtk saat berposisi) | hanya token yang pernah masuk semesta kita. **Coverage rendah**: dari 1.099 token `rh_tape` hanya 437 punya baris `tokens`, 425 punya snapshot; Solana 330 dari 3.538. Semua hasil PnL karena itu **bersyarat pada token yang kebetulan kita pantau** — dilaporkan sebagai bias seleksi, bukan disembunyikan. |

Rentang data efektif **6,5 hari** (10–16 Sep 2026). Uji "kedua paruh" dan "satu hari ≤ 60 %" tetap dipakai,
tetapi dengan 6,5 hari keduanya lemah — dicatat di vonis.

## 1. Definisi sinyal (dikunci)

**Rotasi.** Wallet `W` melakukan rotasi `A → B` pada waktu `t` bila:
1. `W` **jual** token `A` pada `t_jual`, dengan nilai jual ≥ **$100** **atau** ≥ **50 %** dari total USD yang
   `W` pernah belikan untuk `A` di dalam tape (proksi "≥ 50 % posisinya"; tape tidak menyimpan saldo, jadi
   posisi direkonstruksi dari `Σbeli − Σjual` di dalam jendela data — keterbatasan ini ditulis di hasil);
2. `W` **beli** token `B ≠ A` pada `t = t_beli`, dengan `0 < t_beli − t_jual ≤ 10 menit`;
3. pasangan (jual terdekat sebelum beli) dipakai — satu beli hanya boleh diklaim oleh **satu** rotasi.

**Kawanan.** `kawanan(B, t)` = jumlah wallet **berbeda** yang membeli `B` dalam `[t − 8 mnt, t]`, dengan
syarat sedikitnya `k` di antaranya adalah **rotasi** dari token lain. Beli berulang oleh wallet yang sama
dihitung **satu** (aturan "satu wallet beli 9× = noise" dipatuhi eksplisit).
`k` dikunci = `ceil(N/2)`.

**Wallet berbeda tidak saling mendanai.** Kita **tidak punya** data transfer wallet-ke-wallet di `rh_tape` /
`wb_tape`, dan Bitquery (kredit habis 17 Sep) tidak tersedia. Jadi syarat ini **tidak dapat diperiksa** dan
sinyal **ditandai** `pendanaan: tidak diperiksa` di keluaran. Proksi lemah yang tetap dipakai: wallet dengan
handle yang sama di tape digabung menjadi satu (satu orang = satu suara).

**Peringkat.** `skor(B, t) = kawanan(B, t) × (1 + Δ4mnt)`, `Δ4mnt = kawanan(B,t) − kawanan(B, t−4 mnt)`
(laju pertumbuhan, seperti klaim promosi). Evaluasi tiap **60 detik**.

**Trigger.** `B` **masuk peringkat 1** pada `t` dengan:
* `kawanan(B,t) ≥ N`, `N ∈ {5, 10}` untuk Robinhood (124 wallet) dan `N ∈ {5, 10, 20}` untuk Solana
  (5.697 wallet — skala berbeda, ditetapkan di muka agar tidak dipilih setelah melihat hasil);
* umur `B` ≤ **24 jam** (dari `tokens.pair_created_at`, atau `rh_tape.pair_created_at`; tidak diketahui → dibuang);
* **anti-beli-pucuk**: harga `B` belum naik > **30 %** dalam 15 menit terakhir (dari `token_snapshots`);
* satu trigger per token (yang pertama saja).

**Entry.** Snapshot tersedia berikutnya sesudah `t + jeda 45 dtk`, TTL **120 dtk**, konfirmasi **2 bacaan**
(pola riset R/DIPLIQ: harga bacaan ke-2 dan ke-3 tidak membuat low baru di bawah bacaan pertama).

## 2. Exit — DIBEKUKAN sebelum hasil

| kode | aturan |
|---|---|
| X1 | TP1 **+40 %** jual 50 % · **trailing 25 %** sisa · SL **−25 %** · **time-stop KERAS 60 mnt** |
| X2 | sama, tetapi keluar juga saat **kawanan berbalik**: ≥ `N/2` wallet berbeda **jual** B dalam 5 menit |

`timeStopMode: "keras"` ditulis eksplisit (pelajaran lib-bt: "time stop 60 mnt" mode bersyarat bukan batas
satu jam). Lantai impas diwarisi `lib-bt.simulasi`. Exit tetangga untuk uji `evaluasi` diambil dari
`tetanggaDari()` apa adanya.

Ukuran **$8** dan **$38**; replay satu rekening **$40** (`lib-portofolio.ts`) untuk konfigurasi terbaik.
Biaya: Solana per tier likuiditas dari `docs/riset/kurva-quote.md`; Robinhood `FEE_DEFAULT.robinhood`
(1 % + 1 % + $0,27/tx) apa adanya — tidak ada kurva quote Robinhood.

## 3. Kontrol (dikunci)

1. **(i) acak-sesudah paired, 200 seed** — token & exit & biaya identik, waktu masuk acak seragam di
   `[trigger, trigger + 6 jam]`. Menguji apakah **momen kawanan** lebih baik dari momen sembarang.
2. **(ii) kawanan tanpa syarat rotasi** — `k = 0`: sekadar N pembeli unik dalam 8 menit. Ini kontrol utama.
3. **(iii) rotasi satu wallet** — trigger saat **satu** wallet berotasi ke B (N = 1, k = 1). Noise.

## 4. Vonis — aturan lolos TIDAK diubah

`evaluasi` `lib-bt` apa adanya (n ≥ 30 · tanpa-terbaik > 0 · kedua paruh > 0 dengan n ≥ 8 · ≥ 3/4 exit
tetangga > 0 · tidak ada satu hari > 60 % untung), **dan** lolos skenario **stres** (unresolved −100 %),
**dan** mengalahkan ketiga kontrol. Sinyal/hari dan token unik wajib dilaporkan; kedua chain **terpisah**.
Beban banyak-perbandingan: 2–3 N × 2 exit × 2 modal × 2 chain = ≤ 24 sel utama.

## 5. Bagian deskriptif (BUKAN uji — tidak boleh dibaca sebagai bukti)

**(a) Distribusi kawanan.** Sebaran `kawanan(B,t)` pada seluruh tape: berapa sering N ≥ 5 / 10 / 20 terjadi,
berapa token unik, berapa per hari. Ini yang menentukan apakah alat semacam STAMPEDE punya bahan sama sekali.

**(b) Retro 10 runner Robinhood 48 jam.** Perintah pemilik 17 Sep: untuk 10 runner terbesar, tarik jejak
trade jam pertama dari GMGN dan cari wallet yang hadir awal di ≥ 2 runner berbeda, kapan mereka masuk
relatif terhadap puncak, dan berapa lama sebelum harga +50 %.
**Peringatan yang dikunci di muka:** runner dipilih **sesudah** kita tahu mereka runner. Wallet yang muncul
awal di runner terpilih **pasti** terlihat hebat — itu look-ahead struktural, bukan temuan. Angka ini hanya
boleh dipakai untuk **membuat** hipotesis (daftar kandidat wallet), tidak untuk mengklaim edge. Supaya tidak
menyesatkan, hasil wajib menyertakan **penyebut**: berapa banyak token **bukan**-runner yang wallet-wallet
itu juga masuki lebih awal, diukur dari `rh_tape`/semesta kita sendiri. Tanpa penyebut itu, temuan ditulis
sebagai "belum bernilai".

**(c) Kelayakan kolektor seluruh-chain.** Ukur RPC Robinhood: ada/tidak `wss` + `eth_subscribe logs`, laju
event Swap per detik pada jam sibuk (ukur 5 menit), rate limit, dan cara termurah mendapat `tx.from`.
Bangun kolektor minimal `rh_swap` **hanya bila** beban ≤ 3 req/dtk. **Tanpa deploy** (direktur yang deploy).

## 6. Yang TIDAK dilakukan

Tidak mengubah `src2/belajar/*` yang ada, `index.ts`, `config.ts`, `lib-bt.ts`. Tidak ada deploy, tidak ada
transaksi, tidak menyentuh bot produksi. Kunci API tidak dicetak.

Keluaran: `src2/alat/bt-stampede.ts` → `docs/riset/hasil-stampede.md` + `hasil-stampede.json`.
