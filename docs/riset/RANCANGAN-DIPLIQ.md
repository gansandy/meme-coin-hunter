# RANCANGAN DIPLIQ — pra-registrasi (17 Sep 2026, ditulis SEBELUM hasil dilihat)

Satu sel yang muncul dari dua riset hari ini digabung menjadi satu hipotesis yang bisa dibunuh:

* **PW** (`docs/riset/hasil-pw.md`): pemenang **tidak** masuk berbeda dari populasi. Yang memisahkan hanya
  (a) **kedalaman dip** saat masuk (−18,7 % vs −9,2 % dari ATH 6 j) dan (b) **exit** (median 2 irisan, jual
  pertama −5,7 % dari puncak berjalan saat menang vs −33,3 % saat rugi). Aturan "DIP ≥ X % sesudah alert KOL"
  **monoton** pada 6 ambang dan mengalahkan kontrol acak (0–8/200 seed), tetapi **gagal karena biaya**
  ($3,6/posisi ≈ 9 % pada modal $40) dan karena posisi `unresolved`.
* **Kurva quote** (`docs/riset/kurva-quote.md`): biaya putaran Solana ditentukan **likuiditas pool**, bukan
  ukuran posisi. Token $17–37 rb rugi putaran 4,7–9,8 %; pool $2,5 jt hanya 1,62 % pada $38. Jadi lever biaya
  yang tersedia bukan "ganti router" melainkan **memilih token likuid**.
* **MP** (`docs/riset/hasil-mp.md`): dari 59 posisi, 9 yang keluar lewat "sudah naik + volume 5 mnt mengering"
  menyumbang **+$109,7**, sedangkan 50 yang keluar di SL menyumbang **−$409,3**.

**Hipotesis H1.** Ada sel (DIP × tier likuiditas × exit) di mana sinyal dip yang nyata itu bertahan setelah
biaya, karena biaya per putaran di tier likuid (1,1 %–2,2 %) jauh di bawah lantai rata 7,5–9 % yang memakan
DIP-40…DIP-60 di riset PW.

**Hipotesis nol yang ingin dibunuh.** Tidak ada sel yang sekaligus (a) lolos `evaluasi`, (b) mengalahkan
kontrol acak-sesudah pada token yang sama, (c) mengalahkan DIP tanpa syarat tier, dan (d) mengalahkan tier
tanpa syarat DIP.

---

## 1. Definisi sinyal (dikunci)

**Pemicu DIP-X.** Untuk tiap alert KOL beli (`kol_alert.arah='beli'`, chain `solana` & `robinhood`):

1. Jendela pantau = `[pada, pada + 6 jam]`.
2. Puncak berjalan `P` = harga tertinggi snapshot sejak `pada` (**harga di bawah harga alert juga dicatat** —
   puncak dimulai dari snapshot pertama ≥ `pada`, bukan dari harga alert).
3. Kandidat dip = snapshot pertama dengan `p/P − 1 ≤ −X %`, X ∈ {40, 50, 60}.
4. **Konfirmasi entry (pelajaran hasil-r, hindari cekungan satu titik):** dari kandidat di indeks `i`, simpan
   `low = s[i].p`; entry dipicu di `s[i+2]` hanya bila `s[i+1].p ≥ low` **dan** `s[i+2].p ≥ low`
   (2 bacaan berurutan tanpa low baru). Bila ada low baru, `low` diperbarui dan pemindaian diteruskan.
5. Satu pemicu per alert (dip pertama yang terkonfirmasi saja).
6. Umur token ≥ 30 menit saat alert (sama dengan riset PW) bila `pair_created_at` ada.

**Tier likuiditas** diambil dari `liquidity_usd` pada snapshot **konfirmasi** (bukan kemudian):
`<$50k` · `$50–150k` · `$150–500k` · `≥$500k`. Snapshot tanpa `liquidity_usd` → tier `?`, dilaporkan terpisah
dan **tidak** masuk sel tier.

## 2. Exit yang diuji (pada titik masuk yang IDENTIK)

| kode | aturan |
|---|---|
| E1 | TP1 **+30 %** jual 50 %, sisa **trailing 25 %** dari puncak berjalan |
| E2 | TP1 **+50 %** jual 50 %, sisa **trailing 30 %** |
| E3 | TP1 +30 % jual 50 %, sisa dijual saat **volume 5 mnt turun 2 interval berturut < 60 % puncak volume sejak masuk** (hanya bila deret `vol24h_usd` ada) |

× **time-stop KERAS** 60 mnt / 360 mnt (jual apa pun keadaannya; bukan mode "bersyarat")
× **SL** −25 % / −35 %.
Total 12 konfigurasi exit per sel masuk. Lantai impas (trailing tidak boleh di bawah harga masuk sesudah TP1)
diwarisi dari `lib-bt.simulasi`.

Volume 5 menit = `maks(0, vol24h(t) − vol24h(t − 5 mnt))` (cara MP). **Eksak hanya untuk token < 24 jam**;
di atas itu proksi berisik — cakupan dilaporkan.

## 3. Model biaya — per tier, bukan FEE_DEFAULT rata

Dari `kurva-quote.md` §2 (quote Jupiter nyata, `outAmount` sudah termasuk fee AMM), **median rugi putaran per
tier likuiditas**, dipisah per ukuran posisi:

| tier | token contoh (n) | rugi putaran $38 | rugi putaran $8 |
|---|---|---:|---:|
| `<$50k` | ILY, SOURCE, LinkedInu, ETAC, SALAMI (5) | **5,30 %** | **4,76 %** |
| `$50–150k` | lockinu (1) | **2,16 %** | **2,06 %** |
| `$150–500k` | ELON (1) | **1,07 %** | **1,05 %** |
| `≥$500k` | PAID (1) | **0,53 %** | **0,60 %** |

Dipetakan ke `Fee` `lib-bt`: `pct = rugiPutaran/2` per sisi, `slip = 0` (impact & spread sudah ada di quote —
jangan dihitung dua kali), `tetap = $0,207/tx` (= $0,414/posisi, sewa ATA diklaim kembali).
**Keterbatasan yang wajib dibaca bersama hasil:** tiga tier teratas masing-masing hanya **satu token** dan satu
snapshot waktu. Robinhood tidak punya kurva quote → memakai `FEE_DEFAULT.robinhood` apa adanya; angka utama
karena itu **Solana**, Robinhood dilaporkan terpisah.

Modal: **$38** (utama) dan **$8** (pembanding ukuran). Jeda masuk 45 dtk. Simulator `lib-bt.ts` versi riset S
(TTL masuk 120 dtk, gap > 180 dtk → `unresolved` + `netStres`, ledger no-fill penuh). `lib-bt.ts` **tidak diubah**.

## 4. Kontrol (dikunci sebelum hasil)

1. **(i) acak-sesudah paired, 200 seed** — token & tier sama, waktu masuk acak seragam di
   `[alert + 45 dtk, alert + 6 jam]`, exit & biaya identik. Menguji apakah **momen dip** lebih baik daripada
   momen sembarang di jendela yang sama. No-fill tetap di penyebut.
2. **(ii) DIP tanpa syarat tier** — seluruh pemicu DIP-X digabung, biaya tetap per tier masing-masing token.
3. **(iii) tier tanpa syarat DIP** — masuk langsung pada alert KOL di token dengan tier itu (tier dari snapshot
   masuk). Menguji apakah yang membantu hanyalah "pilih token likuid".

## 5. Vonis — aturan lolos TIDAK diubah

`evaluasi` `lib-bt` apa adanya: n ≥ 30 · tanpa-terbaik > 0 · kedua paruh tanpa-terbaik > 0 (n ≥ 8) ·
≥ 3/4 exit tetangga > 0 · tidak ada satu hari > 60 % untung. Sebuah sel disebut **LOLOS** hanya bila
lolos `evaluasi` **dan** lolos di skenario **stres** (unresolved −100 %) **dan** mengalahkan ketiga kontrol.

**Beban banyak-perbandingan ditulis di muka:** 3 DIP × 4 tier × 12 exit × 2 modal = **288 sel**. Pada α = 5 %
diharapkan ±14 sel "menang" hanya karena kebetulan. Karena itu sel yang lolos wajib juga: (a) **monoton**
terhadap tier (tier lebih likuid tidak lebih buruk) atau terhadap ambang DIP, dan (b) punya **≥ 30 posisi**
dengan **≥ 20 token unik**.

## 6. Kelayakan operasional (wajib dilaporkan)

Untuk tiap sel: **sinyal/hari** (n pemicu ÷ rentang hari data) dan **token unik**. Replay satu rekening $40
(`lib-portofolio.ts`, 1 posisi/chain, cadangan gas $2) untuk sel terbaik — sel dengan 0,3 sinyal/hari tidak
dapat dipakai walau positif.

## 7. Yang TIDAK diuji di sini

Arc (tidak ada kurva quote nyata, `arc_swap_riset` tanpa wallet), BSC/Base (tidak ada kurva quote), perubahan
`src2/belajar/*`, `index.ts`, `config.ts`, `lib-bt.ts`. Tidak ada deploy dan tidak ada transaksi.

Keluaran: `src2/alat/bt-dipliq.ts` → `docs/riset/hasil-dipliq.md` + `hasil-dipliq.json`.
