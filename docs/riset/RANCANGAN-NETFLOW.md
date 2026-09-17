# RANCANGAN — Keluarga "Scalp berbasis net-flow pada universe terpilih" (riset U-2)

**Ditulis 17 Sep 2026 SEBELUM hasil dilihat.** Permintaan partner Astra
(`astra/jawaban/20260917-1600-tanggapan-probe.md` §A baris "Scalping momentum" + "Cara memilih eksperimen").
Skrip: `src2/alat/bt-netflow.ts`. Hasil: `docs/riset/hasil-u.md` + `hasil-u.json`.
Parameter di bawah **dibekukan**.

## 0. Pertanyaan yang diuji

> **Pada universe yang ditentukan point-in-time, apakah lonjakan NET BUY (dan pembeli unik) memberi gerak
> harga jangka pendek yang cukup untuk melampaui lantai biaya — dan lebih baik daripada entry acak pada
> universe & jam yang sama?**

Tiga varian trigger **pada universe yang sama persis** supaya bisa dibandingkan:
lonjakan **volume saja** vs **net buy** vs **net buy + pembeli unik**.

Ini BUKAN ulangan riset P (SC gagal): P memakai universe & trigger lain. Yang baru di sini adalah
(a) universe point-in-time eksplisit, (b) net-flow sebagai trigger, (c) tiga varian dibanding kepala-ke-kepala,
(d) lantai biaya dihitung dan dicetak **sebelum** hasil.

## 1. Sumber arus (flow) — apa yang benar-benar ada

| Universe | Chain | Sumber flow | Isi | Keterbatasan |
|---|---|---|---|---|
| **U-RH** | robinhood (334 token), bsc (90 token) | `mikro_token` | `beli_usd`, `jual_usd`, `n_beli`, `n_jual`, `pembeli_unik`, `pembeli_baru`, `penjual_unik`, `harga`, `liq_usd` per **±63 dtk** (window blok) | Ini flow **on-chain nyata** (seluruh swap pool), bukan sampel. Hanya ada untuk token yang bot memang pantau saat itu → point-in-time, tapi **bukan sampel acak pasar** (bias seleksi bot, ditandai) |
| **U-SOL** | solana | `wb_tape` | side BUY/SELL + `usd` + `wallet` per trade | **Proksi**: hanya wallet yang terlihat di feed, bukan seluruh order flow pool. Net buy di sini = net buy *wallet terpantau*. **DITANDAI** di semua baris hasil |

`mikro_token` **tidak ada** untuk Solana (kolom `blok_*` EVM). Jadi satu-satunya net flow on-chain penuh yang
kita punya adalah RH/BSC. Ini dilaporkan apa adanya, bukan ditambal.

**Independensi pendanaan pembeli TIDAK bisa diuji** dari data yang ada: `mikro_token` sudah agregat (tidak ada
daftar wallet), dan `wb_tape` tidak memuat transfer antar-wallet. Syarat "buang wallet yang saling mendanai"
karena itu **tidak dijalankan**, dan setiap baris hasil diberi tanda `independensi=tidak_diuji`.
Yang bisa dihitung hanya **pembeli unik** (U-RH: kolom `pembeli_unik`; U-SOL: wallet unik di tape).

## 2. Universe point-in-time (dibekukan)

`semesta30` tidak punya histori, jadi dipakai **proksi**, ditandai `universe=proksi`:

- **U-RH(t)** = token dengan ≥ **3** baris `mikro_token` dengan `ts ∈ [t − 15 mnt, t]`
  **dan** `liq_usd ≥ $15.000` pada baris `mikro_token` terakhir ≤ t.
- **U-SOL(t)** = token dengan ≥ **2 handle KOL berbeda** di `kol_alert` (`arah=beli`) dalam `[t − 6 jam, t]`
  **dan** `liquidity_usd ≥ $15.000` pada `token_snapshots` terakhir ≤ t.

Keduanya hanya memakai informasi ≤ t. **Penyebut seluruh kesempatan** = setiap pasangan
(token ∈ universe(t), bucket t) pada grid **t = tiap 5 menit** sepanjang periode — termasuk bucket tanpa
trigger, tanpa fill, dan tanpa data.

## 3. Trigger (3 varian, ambang dibekukan)

Untuk token T pada bucket t, dengan `F5(t)` = agregat jendela `(t − 5 mnt, t]` dan
`med60(T,t)` = median nilai jendela-5-menit yang sama pada `(t − 65 mnt, t − 5 mnt]` (≥ 4 jendela; kalau
kurang → bucket dinyatakan `data_kurang`, tetap masuk penyebut):

- **V1 volume saja:** `beli+jual ≥ maks(R × med60(volume), X)`
- **V2 net buy:** `beli−jual ≥ maks(R × med60(net buy positif), X)`
- **V3 net buy + pembeli unik:** V2 **dan** `pembeli unik ≥ k`

Ambang beku: **R = 3**, **X ∈ {$300, $1.000}** (dua nilai saja), **k = 4**.

**Gate umum ketiga varian (dibekukan):** harga pada t **belum naik > 10 %** dibanding harga 15 menit sebelum t.
Harga = snapshot/baris flow **TERDEKAT ≤** masing-masing waktu (pelajaran riset Q: bukan "terbaru").
Bucket yang tidak punya kedua harga itu → `data_kurang`, masuk penyebut.

Anti-dobel: sesudah satu trigger pada token T, token T **diblokir 30 menit** (kita tidak menumpuk posisi).

## 4. Eksekusi (dibekukan)

| Butir | Nilai |
|---|---|
| Keputusan | pada `t` (akhir bucket 5 menit — seluruh datanya sudah ada) |
| Jeda | **+45 dtk** |
| Harga masuk | snapshot `token_snapshots` pertama `ts ≥ t + 45 dtk`; TTL **120 dtk** → `tanpa_quote` (no-fill), tetap di penyebut |
| Bucket keterlambatan | 45–60 / 60–90 / 90–165 dtk, dicatat per sinyal |
| Modal | **$40** dan **$8** |
| Slippage | 1,5 %/sisi | 
| Fee A ("nyata") | `FEE_DEFAULT`: solana 2,25 %/sisi + $0,207/tx; robinhood 2,0 % + $0,27; bsc 2,0 % + $0,033 |
| Fee B ("3 %") | 3,0 %/sisi, biaya tetap & slippage sama |
| Gap data | > **180 dtk** tanpa snapshot saat posisi terbuka → `unresolved`, sisa dijual di quote PERTAMA SESUDAH gap; versi −100 % = skenario stres. Tidak pernah jual mundur |
| Price impact | **diabaikan** (tidak ada quote historis size-specific di dataset) — ditandai |

## 5. Exit BEKU + LANTAI BIAYA (dihitung SEBELUM hasil)

- **E1: TP +15 % / SL −8 % / hard 20 menit** (`timeStopMode = keras`).
- **E2: TP +30 % / SL −8 % / hard 20 menit.**

Lantai biaya dari tabel fee proyek (bukan dari quote live — dataset tidak punya quote roundtrip historis;
ini **ditandai** dan quote nyata masuk daftar "yang harus direkam"), modal $40:

| Skenario | Break-even gerak kotor | Net @TP | Net @SL −8 | **Win rate impas** |
|---|---:|---:|---:|---:|
| Solana, fee nyata, **E1 (+15)** | +8,98 % | +$2,22 | −$6,26 | **73,8 %** |
| Solana, fee nyata, **E2 (+30)** | +8,98 % | +$7,75 | −$6,26 | **44,7 %** |
| Robinhood, fee nyata, E1 | +8,77 % | +$2,31 | −$6,21 | **72,9 %** |
| Robinhood, fee nyata, E2 | +8,77 % | +$7,88 | −$6,21 | **44,1 %** |
| Solana, **fee 3 %**, E1 | +10,66 % | +$1,57 | −$6,79 | **81,2 %** |
| Solana, fee 3 %, E2 | +10,66 % | +$7,05 | −$6,79 | **49,1 %** |

**Pernyataan di muka:** dengan modal $40 dan biaya proyek, **E1 (+15 %) menuntut win rate ≥ 73 %** — angka
yang belum pernah dicapai keluarga mana pun di riset A–R. Karena itu E1 diuji untuk **mengukur**, bukan karena
diharapkan lolos; E2 adalah versi yang secara aritmetika masih mungkin. Kalau ada yang menyebut hasil E1
"scalp yang menjanjikan" tanpa menyebut angka 73 % itu, dia mengabaikan lantai biaya.

Catatan kejujuran kedua: SL −8 % dengan snapshot berjarak ±60 dtk **hampir selalu lompat** (`gap through`).
Simulator mengisi SL di `min(harga snapshot, harga lantai)` sehingga kerugian nyata ≥ 8 % — jadi tabel di atas
adalah **batas optimistis**, bukan perkiraan tengah.

## 6. Kontrol (dibekukan)

- **KA — entry acak, 200 seed.** Untuk tiap trigger yang terisi, pilih bucket acak pada **token lain di
  universe yang sama pada jam yang sama** (jendela ±60 menit), entry dengan aturan §4 yang sama. Menjawab:
  apakah triggernya, atau sekadar "pasar jam segitu"?
- **KB — token sama, waktu acak.** Bucket acak pada **token yang sama** dalam ±6 jam. Menjawab: apakah
  momennya, atau sekadar tokennya?
- **KC — seluruh universe.** Semua (token, bucket) yang lolos gate data, tanpa trigger apa pun. Garis dasar.

## 7. Yang dilaporkan

Per (universe × varian trigger × X × exit × fee × modal): n bucket kesempatan · n trigger · **trigger rate** ·
n terisi (**fill %**) · `tanpa_quote` · `data_kurang` · `unresolved` · net total · net/pemicu ·
**net/$ tersedia** · win rate · **win rate vs win rate impas §5** · dua paruh · token unik · bucket
keterlambatan · lift vs KA/KB/KC (persentil dalam 200 seed).

## 8. Syarat LOLOS (dibekukan)

1. n terisi ≥ **30**; 2. net > 0 dan tanpa-terbaik > 0; 3. kedua paruh > 0 (n ≥ 8);
4. **win rate > win rate impas** dari tabel §5 untuk sel itu; 5. lift vs **KA** > 0 pada persentil ≥ 90;
6. lift vs **KB** > 0; 7. skenario stres > 0; 8. lolos pada **kedua** model fee (A dan B).

## 9. Kondisi STOP (dibekukan)

- Gagal syarat 4 (win rate di bawah lantai biaya) → **varian itu ditutup untuk modal $40**; tidak diselamatkan
  dengan menurunkan fee atau memindahkan TP sesudah melihat hasil.
- Trigger rate < 0,5 % dari bucket **atau** n terisi < 30 → tidak konklusif, laporkan sebagai masalah
  cakupan/ambang, bukan sebagai bukti negatif.
- Bila **semua** varian gagal hanya karena lantai biaya (net kotor > 0, net bersih < 0) → kesimpulannya bukan
  "net flow tidak informatif" melainkan "**jalur eksekusi $40 terlalu mahal untuk horizon 20 menit**", dan yang
  ditindaklanjuti adalah biaya/ukuran, bukan trigger.

## 10. Data 60 detik tidak cukup — spesifikasi kolektor rapat (RANCANG SAJA, JANGAN BANGUN)

Jarak snapshot median **160 dtk** (p25 67) dan baris `mikro_token` ±**63 dtk**. Pola scalp berdurasi detik —
penyerapan jual, dinding beli, pembalikan 30–90 dtk — **tidak terukur** dari data ini. Yang bisa diuji sekarang
hanya horizon ≥ 5 menit. Spesifikasi kolektor yang dibutuhkan, dibatasi agar murah:

| Butir | Spesifikasi |
|---|---|
| Watchlist | **≤ 30 token**, dipilih **point-in-time** tiap 5 menit dengan aturan §2 yang sama, disimpan bersama alasan pemilihannya (supaya universe bisa direkonstruksi persis saat backtest) |
| Kadens | **5 detik** |
| Per tick | harga pool on-chain (bukan DexScreener — memori `penjaga-harga`), `sqrtPrice`/tick bila AMM konsentrat, liq dua sisi, beli_usd, jual_usd, n_beli, n_jual, wallet unik pembeli, wallet unik penjual, beli terbesar, jual terbesar |
| Quote roundtrip | tiap **60 detik** untuk tiap token watchlist: quote beli **dan** jual pada ukuran $4/$8/$12/$20/$40, disimpan dengan waktu quote — inilah **lantai biaya sesungguhnya**, menggantikan tabel asumsi §5 |
| Waktu | rekam `ts_sinyal`, `ts_diterima`, `ts_keputusan`, `ts_quote`, `ts_kirim`, `ts_fill` terpisah (kritik Astra #3) |
| Biaya | 30 token × 12 tick/mnt = 360 baris/mnt ≈ 518k baris/hari; +30 × 2 arah × 5 ukuran/mnt = 300 quote/mnt. Muat di satu RPC berbayar; **minta izin pemilik dulu** (memori `alchemy-kuota-habis`) |
| Retensi | 7 hari penuh, lalu diringkas ke 60 dtk |

Tanpa kolektor ini, keluarga scalp sub-menit **tidak dapat diuji**, dan pernyataan apa pun tentangnya adalah
tebakan. Dengan kolektor ini, uji yang sama di atas dijalankan ulang pada kadens 5 dtk dengan lantai biaya dari
quote nyata.
