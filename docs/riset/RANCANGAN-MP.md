# RANCANGAN MP — "cara pemilik", pra-registrasi (17 Sep 2026)

**Ditulis SEBELUM satu pun hasil dilihat.** Setiap angka ambang di bawah ditetapkan di muka; bila nanti hasilnya jelek,
angka-angka ini TIDAK diubah untuk memperbaiki hasil (yang boleh: melaporkan sensitivitas lewat exit tetangga yang juga
sudah ditetapkan di muka).

Kalimat pemilik yang dikodekan apa adanya:

> "cek narasi. cek holder, cari support buy, sell jika sudah naik dan volume berkurang, holder berkurang semua exit."

Plus urutan PDF/`docs/RENCANA-RUNNER-ENGINE.md`: **Attention → Catalyst → Flow → Structure → Entry**.

Yang membuat MP berbeda dari 20 riset sebelumnya (A–U): **universe-nya bukan alert KOL**. Alert KOL hanya salah satu
dari beberapa sumber atensi, dan sebuah token baru masuk universe kalau atensinya **independen ≥ 2 sumber**. Riset
sebelumnya selalu memakai satu alert sebagai pemicu masuk; di MP alert hanya membuka pengamatan, yang memicu masuk
adalah **holder + zona support**, dan yang menutup adalah **volume + holder** — bukan TP/SL persen.

---

## 0. Mesin uji & kejujuran

- `src2/alat/lib-bt.ts` versi 17 Sep (riset S): ledger sinyal (`masuk`/`tanpa_quote`/`data_hilang`/`unresolved`),
  TTL entry 120 dtk, tanpa jual-mundur sebelum gap, cache rentang eksak, fee TP tidak ditagih dua kali.
- Fee nyata `FEE_DEFAULT` per chain + slippage 1,5 % + biaya tetap per tx. Tanpa fee dilaporkan terpisah.
- `evaluasi()` dipakai **tanpa perubahan definisi**. Lolos = tanpa-posisi-terbaik > 0 **dan** kedua paruh > 0 (n ≥ 8)
  **dan** ≥ 3/4 exit tetangga > 0 **dan** satu hari ≤ 60 % untung **dan** n ≥ 30.
- `tengah` (batas paruh) = **median waktu masuk**, bukan `kini − hari/2` (bias data §2 SINTESIS: sumber atensi hanya
  6,3 hari sehingga `kini − hari/2` menaruh seluruh sampel di satu paruh).
- Posisi `unresolved` (data putus > 180 dtk) dilaporkan terpisah: jumlah, eksposur, dan total skenario stres.
- Replay satu rekening $40 dengan `lib-portofolio.ts` (25 % saldo, min $6, cadangan gas $2, maks 1 posisi/chain).
- `tsc --strict` dijalankan atas skrip riset (pelajaran riset U: `tsx` tidak mengecek tipe).

## 1. Universe — NARASI / ATENSI (Attention)

Sebuah token masuk universe pada saat `t` bila **dalam 6 jam terakhir ada ≥ 2 sumber atensi INDEPENDEN**. Satu sumber =
satu identitas yang berbeda:

| kelas | identitas | tabel |
|---|---|---|
| KOL | `kol:<handle>` | `kol_alert` (arah = beli) |
| grup alpha | `alpha:<caller>` | `caller_post` |
| tape trader | `tape:<handle>` | `rh_tape` / `wb_tape` (side = buy) |

`t` = waktu sumber **ke-2 yang berbeda** muncul (itulah momen "narasi terbentuk"). Sumber yang sama berulang tidak
dihitung dua kali. Syarat tambahan pada `t`:

- umur pool ≤ **48 jam** (`tokens.pair_created_at`); tanpa `pair_created_at` → dibuang (dicatat sebagai tak layak);
- likuiditas snapshot terakhir ≤ `t` ≥ **$15.000**;
- bukan honeypot: tidak ada `skor_rug.keras = 1` dengan `pada ≤ t`;
- chain ∈ {solana, robinhood, bsc, base}. **Arc dikecualikan** (hanya 4 token punya deret holder ≥ 2 jam).

**Batas jujur yang sudah diketahui sebelum menjalankan:** `x_sebut`, `semesta30`, dan `metaTema` **tidak ada** di
dataset ekspor, jadi dua dari lima sumber atensi yang disebut pemilik tidak bisa diuji — hanya bisa dipasang di paper.
`caller_post` dan kedua tape mulai 10 Sep → jendela efektif MP ≈ **6,3 hari**, bukan 15 hari.

## 2. Konfirmasi HOLDER (Catalyst)

Pada setiap snapshot `t` sesudah token masuk universe (pemindaian per snapshot, ± 60 dtk):

- `holder(t) ≥ holder(t − 30 mnt) × 1,10` — naik **≥ 10 %** dalam 30 menit (ambang X ditetapkan **10 %** di muka);
- `holder(t) ≥ holder(t − 10 mnt)` — tidak sedang turun;
- kedua pembanding harus benar-benar ada (toleransi ± 5 mnt); bila `holder_count` kosong → token itu **tidak** masuk
  lengan MP utama (masuk hitungan "tak layak", dan ikut lengan kontrol (ii) tanpa syarat holder).

## 3. SUPPORT BUY (Flow + Structure + Entry)

- Bar = `token_snapshots` 1 menit (harga + volume turunan §5) sampai `t` saja; tape = `wb_tape`/`rh_tape` token itu
  sampai `t` saja.
- `deteksiSupport(bar, tape, t)` lalu `zonaAktif(hasil, minSkor = 40, tolPct = 2)` — zona **valid** berarti
  ≥ 2 komponen independen (pelengkap `tekananBeli`/`emaDinamis` tidak dihitung). **Bukan** "% dari ATH".
- Konfirmasi: **2 bacaan berurutan tidak membuat low baru** — `min(harga 5 mnt terakhir)` pada `t` ≥ nilai yang sama
  pada `t − 1 mnt` ≥ nilai yang sama pada `t − 2 mnt` (dikurangi toleransi 0,5 %).
- Masuk: jeda 45 dtk sesudah `t` (dan diulang penuh pada **120 dtk** — syarat wajib SINTESIS), TTL 120 dtk, harga masuk
  = snapshot tersedia pertama. Tidak ada quote → `tanpa_quote` (masuk ledger, bukan dibuang).
- Satu posisi per token (sinyal MP berikutnya untuk token yang sama dalam 6 jam diabaikan).

## 4. EXIT — volume & holder, bukan TP persen

Dievaluasi tiap snapshot selama posisi terbuka:

- **(a) naik + volume kering** — `harga ≥ masuk × 1,20` **DAN** volume 5 menit turun **dua interval berturut-turut**
  di bawah **60 %** puncak volume 5 menit sejak masuk → jual 100 %;
- **(b) holder berkurang** — `holder ≤ puncak holder sejak masuk × 0,98` (turun ≥ **2 %**) → jual 100 %, kapan pun;
- **(c) SL struktur** — harga ≤ `max(zona.lo × 0,98, masuk × 0,75)` → jual 100 % (SL paling dalam **−25 %**);
- **(d) hard exit 6 jam** — jual 100 % apa pun keadaannya (`timeStopMode` keras).

Empat parameter exit dipetakan ke struktur `Exit` supaya `tetanggaDari()` bawaan `lib-bt` memberi exit tetangga yang
bermakna tanpa mengubah definisi `evaluasi`: `sl` = SL maks % (25) · `tp1` = ambang naik % (20) · `trail` = ambang
volume % (60) · `ts` = hard exit menit (360) · `porsi` = 1.

**Lengan kedua — averaging 1-1-2-4** di zona support yang **berbeda** (zona ke-2, ke-3, ke-4 yang valid dan lebih rendah),
plafon total sama dengan lengan tunggal, exit sama. Dibandingkan langsung dengan entry tunggal beralokasi total sama.

## 5. Volume per interval — definisi yang ditetapkan di muka

`token_snapshots` tidak punya volume 5 menit; yang ada `vol24h_usd`. Ditetapkan:

- `vol5m(t) = max(0, vol24h(t) − vol24h(t − 5 mnt))`;
- untuk token **umur < 24 jam** ini **eksak** (tidak ada jendela 24 jam lalu yang keluar dari penjumlahan);
- untuk token umur 24–48 jam ini **proksi berisik** dan akan dilaporkan sebagai subset terpisah;
- **silang-periksa**: token yang punya `mikro_token` (RH + BSC, 424 token sejak 7 Sep) diulang memakai
  `beli_usd + jual_usd` per interval nyata; kalau kesimpulan kedua definisi berbeda, yang dilaporkan adalah
  "tidak dapat disimpulkan".

## 6. Ukuran & biaya

- `$8` dan `$38` per posisi (kurva-quote.md: biaya median 8,8 % vs 6,2 %), fee nyata per chain.
- Replay satu rekening $40 (`lib-portofolio.ts`) untuk lengan utama, termasuk drawdown ekuitas sesungguhnya.

## 7. Kontrol (ditetapkan di muka)

1. **Acak berpasangan** — pada token yang sama, masuk pada snapshot acak dalam 6 jam sesudah sinyal atensi, exit MP yang
   sama, **200 seed**. MP harus mengalahkan sebaran acak (dilaporkan persentil MP di sebaran itu).
2. **MP tanpa syarat holder** (§2 dilewati) — memisahkan sumbangan konfirmasi holder.
3. **MP tanpa exit volume/holder** — masuk sama, exit baku SL25/TP100 jual 50 %/trailing 30/ts 360 — memisahkan
   sumbangan aturan exit pemilik.
4. (turunan) **MP tanpa syarat support** (masuk pada snapshot pertama sesudah holder lolos) — memisahkan sumbangan
   zona support. Ditambahkan di muka karena tanpa ini "komponen mana yang bekerja" tidak terjawab.

## 8. Vonis yang mungkin — dan apa yang dilakukan pada tiap vonis

| vonis | syarat | tindakan |
|---|---|---|
| **LOLOS** | `evaluasi().lolos` pada jeda 45 **dan** 120 dtk, dan mengalahkan ≥ 95 % kontrol acak | paper MP + usul ke gerbang |
| **TIDAK LOLOS** | n ≥ 30 tapi gagal salah satu syarat | paper MP tetap dipasang, vonis ditulis di kartu pertama |
| **BELUM CUKUP DATA** | n < 30 posisi, atau < 15 token unik, atau cakupan holder+volume+support < 30 token | paper MP dipasang sebagai **kolektor**; `hasil-mp.md` menyebut kolektor apa yang harus direkam mulai sekarang |

Apa pun vonisnya, **paper MP tetap dipasang** — ini cara pemilik dan dia ingin mengikutinya manual. MP **tidak** masuk
`pt.varianGerbang` (tidak bisa naik ke live otomatis).
