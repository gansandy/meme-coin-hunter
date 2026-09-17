# Riset PW — rekayasa balik **wallet pemenang terbanyak** (17 Sep 2026)

Perintah pemilik: *"cek masing-masing wallet pemenang terbanyak. pelajari cara dia entry dan keluar, mengapa dia
entry di sana dan keluar di mana, dan sebagainya."* Ini **bukan** riset copy-trade — ikut mentah sudah divonis rugi
(`hasil-u.md` U-1: Solana top-20 −$298/131 kesempatan, RH top-20 −$917/641; `riset-beli-kecil`). Yang dicari:
**aturan** di balik trade mereka, lalu diuji apakah aturan itu bertahan dengan latensi & biaya kita.

| | |
|---|---|
| Skrip | `src2/alat/bt-pw.ts` (`tsc --noEmit` bersih) |
| Angka mentah | `docs/riset/hasil-pw.json` |
| Perintah ulang | `BT_DB=<bt-data.db> npx tsx src2/alat/bt-pw.ts --uji 1 --out docs/riset/hasil-pw` |
| Data | `bt-data.db` (ekspor 15 hari); **tape hanya 6,5 hari** (10–16 Sep) |
| Simulator uji | `lib-bt.ts` versi riset S (TTL 120 dtk, `unresolved`, ledger sinyal penuh) + kontrol acak-sesudah **200 seed paired** |

Tidak ada kode produksi disentuh, tidak ada deploy, tidak ada transaksi.

---

## 0. Cakupan — batas yang wajib dibaca sebelum angka

| sumber | baris | terpakai | kenapa |
|---|---:|---:|---|
| `wb_tape` (Solana) | 133.683 | **52.701 (39 %)** | 53.264 token tidak ada di `tokens`; 27.718 tidak punya snapshot dalam ±90 dtk |
| `rh_tape` (Robinhood) | 14.825 | **14.825 (100 %)** | punya `price`+`amount` asli per trade → PnL eksak |
| `arc_trader` | 4.043 baris | **tidak dipakai untuk arketipe** | agregat per *jendela*, bukan per swap; satu wallet muncul berkali-kali; rentang < 1 hari; `arc_swap_riset` tidak punya kolom wallet |

`wb_tape` **tidak memuat jumlah token** (hanya `amountNative` SOL + USD), jadi harga tiap trade Solana = snapshot
token **TERDEKAT** dalam ±90 dtk (kadens snapshot p50 = 60 dtk). Konsekuensi yang terlihat di data: beberapa
"harga jual" jatuh **di atas** puncak jalur snapshot (baca: "jual pertama +38 % dari puncak berjalan") — itu galat
atribusi harga, bukan wallet yang menjual di atas pasar. **Semua angka Solana adalah perkiraan; Robinhood eksak.**

PnL = **FIFO atas beli yang teramati saja**. Jual tanpa beli teramati (posisi dibuka sebelum tape mulai) tidak
dihitung untung; sisa posisi terbuka (unrealized) tidak dihitung sama sekali. Wallet bot dibuang (>25 tx / 60 mnt) —
itu membuang 4 wallet ber-PnL besar (ZdunkABC $38k, dreamloaderxo $25k, Lion $17k, fym_88 $4k) yang memang 26–160
tx/jam. Populasi: 3.434 wallet Solana, 124 wallet Robinhood; lolos saringan pemenang **132 Solana, 4 Robinhood**.

---

## 1. Pemenang Solana (top 10 dari 30) — tiga trade masing-masing, dalam bahasa manusia

Kolom `1trade%` = berapa persen seluruh PnL wallet itu datang dari **satu** trade terbaiknya.
`pos1j` = posisi harga masuk pada rentang [low,high] 1 jam (>1 = menembus ke atas, <0 = menembus ke bawah).

| handle | net$ | tok +/− | gaya masuk | gaya keluar | umur masuk | dd ATH6j | pos1j | tangga | alert60% | pegang | irisan | fraksi puncak | 1trade% |
|---|---:|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| rasmr | 33.602 | 5/2 | pullback-ringan | hari-sama | 308 m | −13 % | 0,70 | 1 | 20 % | 62 m | 3 | 0,70 | 62 % |
| Zevry | 15.827 | 3/2 | pullback-ringan | hari-sama | 52 m | −18 % | 0,30 | 2 | 67 % | 122 m | 2 | 0,60 | **111 %** |
| retasoprano | 15.262 | 3/1 | pullback-ringan | hari-sama | 304 m | −23 % | 0,70 | 2 | 25 % | 146 m | 1 | 0,40 | 70 % |
| xbrazilzz | 13.729 | 15/6 | breakout-puncak | kilat | 45 m | −14 % | 0,90 | 1 | 67 % | 11 m | 1 | 0,70 | **38 %** |
| superdupercycle | 13.222 | 4/0 | pullback-ringan | kilat | 333 m | −22 % | 0,60 | 2 | 50 % | 11 m | 2 | 0,50 | 90 % |
| the_villain | 12.371 | 3/1 | pullback-ringan | pegang-lama | 14 hari | −12 % | 0,50 | 1 | 33 % | 18 j | 2 | 0,80 | 100 % |
| TheNightOwl888 | 10.435 | 3/2 | breakout-puncak | hari-sama | 50 m | −6 % | 0,90 | 3 | 67 % | 79 m | 6 | 0,50 | 89 % |
| Icarus_Capital | 8.896 | 3/5 | pullback-ringan | hari-sama | 321 m | −22 % | 0,60 | 2 | 63 % | 26 m | 2 | 0,70 | 80 % |
| Yogchill | 8.315 | 5/2 | pullback-ringan | hari-sama | 113 m | −24 % | 0,60 | 2 | 80 % | 183 m | 2 | 0,60 | 103 % |
| Jklaub81 | 7.654 | 5/0 | breakout-puncak | pegang-lama | 41 j | −9 % | 0,80 | 3 | 40 % | 21 j | 4 | 0,90 | **43 %** |

Tabel 30 wallet lengkap + 3 contoh trade tiap wallet ada di `hasil-pw.json` (`pemenangSolana[].contoh[].cerita`).
Contoh yang paling menjelaskan:

* **rasmr / PAID (+$20.816)** — masuk saat token berumur 2,1 jam, **−21 % dari puncak 6 jam**, di 72 % rentang 1 jam,
  **6 alert KOL dalam 60 menit terakhir (terakhir 25 menit lalu)**, dan justru **saat tape trader lain net JUAL −33 %**;
  $54.941 dalam **12 beli** (tangga). Keluar setelah 4,2 jam dalam **9 irisan**, jual pertama hanya −8 % dari puncak
  berjalan; menangkap **66 % puncak 6 jam**, 5,38× harga masuk.
* **rasmr / ELON (+$15.660)** — masuk −24 % dari puncak, **SEBELUM alert KOL** (alert baru 8 menit kemudian),
  ikut arus beli tape (+56 %), $23.181 dalam 6 beli; keluar 1,0 jam, 6 irisan, jual pertama **0 % dari puncak**
  (tepat di pucuk), **dijual ke kerumunan yang masih beli**; 2,46×.
* **Zevry / PAID (+$17.563)** — masuk 52 menit setelah lahir, **−45 % dari puncak 6 jam**, 13 alert KOL dalam 60 menit,
  **saat tape net jual −33 %**, $45.684 dalam **43 beli**; keluar 5,4 jam, **12 irisan**, jual pertama −28 % dari puncak,
  volume tape 5 menit turun 22 %; 13,55× harga masuk, menangkap 49 % puncak.
* **retasoprano / ELON (+$10.726)** — masuk **−72 % dari puncak 6 jam**, 9 % rentang 1 jam, **sebelum alert KOL**
  (12 menit kemudian), **saat tape net jual −100 %** (tak ada pembeli lain sama sekali); keluar 2,4 jam, 8 irisan,
  jual pertama −4 % dari puncak, ke kerumunan; 4,22×.
* **xbrazilzz / TIFFANY (+$2.507)** — masuk **4 detik setelah pool lahir**, $493 satu beli; keluar 5 menit, 4 irisan,
  19,52×. Ini arketipe yang **tidak bisa kita tiru** (lihat §5).
* **TheNightOwl888 / HUHCAT (+$9.302)** — masuk 50 menit setelah lahir, **tepat di puncak 6 jam, 100 % rentang 1 jam**
  (breakout), tape net-beli +100 %, $7.404 dalam **10 beli**; keluar 1,3 jam, 7 irisan, jual pertama −26 % dari puncak;
  5,35×, menangkap 48 % puncak.

## 2. Pemenang Robinhood (seluruh 4)

| handle | net$ | tok +/− | gaya masuk | gaya keluar | umur | dd ATH6j | pegang | irisan | 1trade% |
|---|---:|---|---|---|---:|---:|---:|---:|---:|
| airtightfish | 14.520 | 3/3 | dip-dalam | pegang-lama | 10 m | −28 % | 22 j | 3 | 101 % |
| orangie | 8.204 | 9/10 | breakout-puncak | hari-sama | 81 m | −7 % | 18 m | 1 | **284 %** |
| downhorrndously | 7.190 | 9/12 | dip-dalam | kilat | 32 m | −50 % | 6 m | 1 | 87 % |
| 0xVantaa | 1.721 | 6/3 | dip-dalam | pegang-lama | 73 m | −64 % | 36 j | 1 | 168 % |

* **airtightfish / CATGPT (+$14.689)** — masuk 8 menit setelah lahir, −27 % dari puncak 6 jam, 2 alert KOL dalam
  60 menit; $5.993 dalam 2 beli; **pegang 36 jam dan keluar dalam 23 irisan**, jual pertama −2 % dari puncak; 3,69×.
* **downhorrndously / musebook (+$6.281)** — masuk 32 menit setelah lahir, **−89 % dari puncak 6 jam** (dasar
  kapitulasi), 3 alert KOL dalam 60 menit; keluar **3 menit** kemudian dalam 3 irisan; 4,15×.
* **orangie / VALE (+$23.263)** — $35.383 dalam 26 beli, pegang 5,6 hari, 12 irisan, **115,67×**. Satu trade ini =
  284 % PnL wallet; sisa portofolionya rugi.

---

## 3. Arketipe & share PnL (34 wallet, $263.266 PnL terealisasi)

**Gaya masuk**

| arketipe | n | PnL | share | chain |
|---|---:|---:|---:|---|
| pullback-ringan (masuk −5…−25 % dari puncak 6 j) | 13 | $135.175 | **51 %** | solana 13 |
| breakout-puncak (masuk di ≥80 % rentang 1 j) | 10 | $68.868 | 26 % | solana 9, rh 1 |
| dip-dalam (masuk ≤ −25 % dari puncak 6 j) | 11 | $59.223 | 23 % | solana 8, rh 3 |
| sniper-blok-lahir | 0 wallet *sebagai gaya utama* | — | — | muncul sebagai trade tunggal (TIFFANY 4 dtk, 19,5×) |

**Gaya keluar**

| arketipe | n | PnL | share |
|---|---:|---:|---:|
| hari-sama (15 m – 6 j) | 21 | $165.217 | **63 %** |
| kilat (< 15 m) | 6 | $49.144 | 19 % |
| pegang-lama (> 6 j) | 7 | $48.905 | 19 % |

---

## 4. **Temuan utama: entry mereka tidak berbeda dari populasi; exit-nya berbeda**

Median fitur per episode (posisi bulat beli→flat). Kolom 3–4 = seluruh wallet non-bot **lain** (sampel 4.966 episode).

| fitur | pemenang-untung (198) | pemenang-rugi (139) | populasi non-bot (4.966) | populasi-untung (2.064) |
|---|---:|---:|---:|---:|
| umur token saat beli (mnt) | 249,6 | 243,2 | 753,2 | 373,1 |
| **dd dari ATH 6 j** | **−18,7 %** | −9,2 % | −12,8 % | −14,7 % |
| posisi rentang 1 j | 0,70 | 0,70 | 0,70 | 0,70 |
| posisi rentang 6 j | 0,70 | 0,80 | 0,70 | 0,70 |
| beli bertangga (n beli) | 2 | 1 | 2 | 2 |
| ada alert KOL ≤60 mnt | 48,5 % | 46,8 % | 47,9 % | 50,2 % |
| menit sejak alert | 34,9 | 31,8 | 39,4 | 34,0 |
| net tape 5 mnt sebelum beli | +0,40 | +0,50 | +0,30 | +0,40 |
| beli saat tape net JUAL | 12,6 % | 15,8 % | 17,6 % | 16,8 % |
| **lama pegang (mnt)** | **45,7** | **23,6** | 85,6 | 71,7 |
| **irisan jual** | **2** | **1** | **1** | **1** |
| fraksi puncak 6 j tertangkap | 0,60 | 0,50 | 0,70 | 0,70 |
| **jual pertama vs puncak berjalan** | **−5,7 %** | **−33,3 %** | −15,9 % | −6,3 % |
| jual ke kerumunan yang masih beli | 29,8 % | 25,9 % | 27,6 % | 29,7 % |
| ukuran beli pertama | $597 | $499 | $460 | $402 |

Baca kolom 1 vs kolom 3. **Seluruh fitur MASUK praktis identik**: posisi harga 0,70 di semua kelompok, persentase
alert KOL 47–50 % di semua kelompok, arah tape +0,3…+0,5 di semua kelompok. Satu-satunya fitur masuk yang bergerak
adalah **dd dari ATH 6 jam** (−18,7 % saat menang vs −9,2 % saat rugi) — pemenang membeli **lebih dalam di tarikan**.
Itu satu sinyal, dan §5 mengukurnya.

Yang benar-benar memisahkan menang dari rugi adalah **KELUAR**:
* **jual bertahap**: median **2 irisan** saat menang vs **1 irisan** saat rugi dan di seluruh populasi;
* **jual dekat pucuk berjalan**: −5,7 % dari puncak saat menang vs **−33,3 %** saat rugi — trade yang rugi adalah
  trade yang *dibiarkan* turun sepertiga dari puncaknya sebelum irisan pertama;
* **pegang lebih lama saat benar** (45,7 vs 23,6 menit) — kebalikan dari "potong cepat".

**Peringatan terpenting tentang tabel 1–2: mereka tidak terbukti punya keahlian berulang.** Median share PnL dari
satu trade terbaik = **89 %**; **19 dari 34** pemenang mendapat ≥80 % seluruh untungnya dari satu trade, dan **11 wallet**
melewati 100 % (artinya seluruh trade lain mereka **rugi**). Median hari aktif = 3. Dengan 3.434 wallet Solana dan
6,5 hari data, sebaran seperti ini adalah yang diharapkan dari keberuntungan saja. Jadi angka $33.602 rasmr bukan
bukti aturan; yang bisa dipakai hanyalah **pola yang muncul berulang di 198 episode untung sekaligus**.

---

## 5. Aturan yang diturunkan dan hasil ujinya (modal $40, jeda 45 dtk, fee nyata, penyebut = SELURUH pemicu)

Kontrol = masuk **acak 45 dtk–60 mnt sesudah pemicu yang sama**, 200 seed, paired. `tanpaFee` = net bila biaya nol.

### 5a. Aturan MASUK "DIP" (turunan pemenang dip-dalam/pullback): sesudah alert KOL, tunggu harga turun ≥X % dari puncak sejak alert

| aturan | n masuk / pemicu | menang | net | tanpa-terbaik | **stres** | tanpa fee | kontrol (median) | seed ≥ sinyal | lolos |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| DIP-20 % | 1.905/2.309 | 20 % | −6.585 | −7.315 | −14.395 | −470 | −3.345 | 93/200 | ✗ |
| DIP-30 % | 1.587/1.955 | 27 % | −3.709 | −4.798 | −12.177 | +1.467 | −5.268 | 2/200 | ✗ |
| DIP-40 % | 1.175/1.459 | 27 % | −538 | −1.627 | −5.649 | +3.719 | −3.345 | 0/200 | ✗ |
| **DIP-50 %** | 891/1.123 | 28 % | **+529** | −560 | −2.643 | +3.898 | −2.753 | 0/200 | ✗ |
| **DIP-60 %** | 665/796 | 37 % | **+1.432** | −75 | −3.259 | +3.933 | −538 | 8/200 | ✗ |
| DIP-70 % | 435/497 | 46 % | +118 | −98 | −1.440 | +1.609 | −894 | 0/200 | ✗ |
| DIP-40 % + holder tak turun | 1.110/1.393 | 28 % | −96 | −1.185 | −5.207 | +3.977 | −2.953 | 0/200 | ✗ |
| DIP-50 % + holder tak turun | 816/1.045 | 27 % | +851 | −237 | −2.143 | +3.984 | −2.248 | 0/200 | ✗ |
| **DIP-60 % + holder tak turun** | 629/756 | 38 % | **+1.829** | **+323** | −2.738 | +4.250 | −290 | 7/200 | ✗ (paruh 1 ≤ 0) |
| DIP-60 % + tape net-beli ≥0,2 | 45/45 | 24 % | +1.197 | +860 | +1.060 | +1.452 | +763 | 0/200 | ✗ (99 % dari satu hari) |
| DIP-60 % modal $100 | 665/796 | 37 % | +4.149 | +366 | −7.653 | +9.833 | −858 | 8/200 | ✗ |
| DIP-60 % modal $300 | 665/796 | 37 % | +13.205 | +1.835 | −22.301 | +29.498 | −1.933 | 8/200 | ✗ |

**Tiga hal yang dibuktikan tabel ini.**
1. **Ada sinyal nyata dan monoton**: makin dalam dip, makin baik — −6.585 → −3.709 → −538 → +529 → +1.432; dan di
   DIP-30…DIP-70 kontrol acak dikalahkan telak (0–8 dari 200 seed, p ≤ 0,04). Jadi "beli lebih dalam di tarikan
   sesudah atensi KOL" **bukan ilusi**.
2. **Biayalah yang memakannya, bukan pemicunya.** DIP-40 kotor +$3.719, bersih −$538 → biaya ≈ $4.257 untuk 1.175
   posisi = **$3,6/posisi pada modal $40 (≈9 %)**, persis lantai biaya Solana. Menaikkan modal **tidak menolong**:
   $300 memberi net $13.205 tapi itu 3,3 % modal ditempatkan — sama saja dengan versi $40 (3,6 %), karena yang
   dominan adalah persentase (2,25 % fee + 1,5 % slippage per sisi), bukan biaya tetap $0,21.
3. **Tidak satu pun lolos gerbang kejujuran.** Yang paling dekat, DIP-60 % + holder tak turun, punya tanpa-terbaik
   **+$323** tetapi **paruh 1 ≤ 0** dan **skenario stres −$2.738** (94 posisi `unresolved`; bila sisa posisi saat data
   putus dinilai −100 %, aturan ini rugi besar). DIP-60 %+tape juga positif di stres tapi **99 % untungnya dari satu
   hari** dan n hanya 45.

### 5b. Aturan MASUK "BO" (turunan pemenang breakout-puncak): tembus tertinggi 60 menit + tape 5 menit net-beli

| aturan | n masuk/pemicu | menang | net | tanpa fee | kontrol | lolos |
|---|---:|---:|---:|---:|---:|---|
| BO high-1j + tape net ≥0,2 | 1.073/1.117 | 21 % | −3.929 | −206 | −4.981 | ✗ |
| BO high-1j + tape net ≥0,4 | 1.060/1.101 | 21 % | −3.892 | −209 | −4.955 | ✗ |

**Breakout mati bahkan tanpa biaya** (−$206 kotor). Sesuai riset O: alert KOL & tembusan mendarat di puncak lokal.
Yang dilakukan xbrazilzz/TheNightOwl888 bukan "beli tembusan" melainkan "beli tembusan **dan keluar dalam menit
dengan tangan sendiri**" — bagian kedua itulah yang tidak tertangkap aturan otomatis 45 detik.

### 5c. Aturan KELUAR — pelajaran yang **bisa** ditiru, diuji pada titik masuk yang IDENTIK

| titik masuk | exit | n | menang | net | tanpa-terbaik | stres |
|---|---|---:|---:|---:|---:|---:|
| alert KOL polos (3.226 masuk/6.397 pemicu) | 1 irisan: TP+100 jual 100 % | 3.226 | 25 % | −8.198 | −10.665 | −42.940 |
| | 1 irisan: TP+60 jual 100 % | 3.226 | 27 % | −6.905 | −9.372 | −36.552 |
| | **2 irisan: TP+100 jual 50 % + trail 51** | 3.226 | 25 % | **−4.976** | −7.443 | −41.195 |
| | 2 irisan: TP+60 jual 50 % + trail 30 | 3.226 | 27 % | −5.710 | −8.177 | −36.838 |
| | **2 irisan: TP+60/50 + trail 30 + time-stop KERAS 60 mnt** | 3.226 | 27 % | **−3.978** | −6.445 | **−26.934** |
| DIP-50 % sesudah alert (891 masuk/1.123) | 1 irisan: TP+100 jual 100 % | 891 | 29 % | −2.186 | −2.241 | −6.775 |
| | 1 irisan: TP+60 jual 100 % | 891 | 30 % | −3.500 | −3.555 | −7.361 |
| | **2 irisan: TP+100 jual 50 % + trail 51** | 891 | 29 % | **+171** | −918 | −4.657 |
| | 2 irisan: TP+60/50 + trail 30 | 891 | 30 % | −2.697 | −2.891 | −6.656 |

Pada **titik masuk yang sama persis**, mengganti exit satu-irisan menjadi dua-irisan bernilai **+$3.222 atas 3.226
posisi (+$1,00/posisi)** pada alert polos dan **+$2.357 atas 891 posisi (+$2,64/posisi)** pada DIP-50. Ini persis
pelajaran §4 (median 2 irisan saat menang, 1 saat rugi) dan **satu-satunya bagian perilaku pemenang yang bertahan
di tangan kita**. Time-stop **keras** 60 menit menambah +$998 lagi dan memangkas eksposur stres sepertiga.
Catatan: semua baris masih negatif pada alert polos — exit yang lebih baik **memperkecil kerugian, tidak membalikkannya**.

---

## 6. Aturan yang **TIDAK** bisa ditiru, dan mengapa

| perilaku pemenang | kenapa tidak bisa |
|---|---|
| **Sniper blok-lahir** (xbrazilzz TIFFANY masuk **4 detik** sesudah pool lahir → 19,5×; rasmr TIFFANY **−3 detik**, yaitu blok yang sama dengan pembuatan pool) | Fill kita 45–165 dtk di Solana (riset U: mayoritas mendarat 60–90 dtk). Pada detik ke-45 harga sudah berpindah berkali lipat. Beberapa entri bahkan **mendahului** pool lahir versi data kita = orang dalam / bundling peluncuran. |
| **Tangga besar 12–43 beli** (rasmr $54.941 dalam 12 beli; Zevry $45.684 dalam 43 beli) | Tiap irisan membayar biaya tetap + slippage penuh. Pada modal $40 (atau $300), 12–43 tx memakan 30–100 % modal sebelum harga bergerak. Ukuran mereka juga menggerakkan pasar ke arah mereka; kita tidak. |
| **Ukuran $597 median (dan $54.941 pada trade terbaik)** | Modal rekening kita $40–$450. Konsekuensinya bukan sekadar skala: mereka boleh salah 10 kali dan tetap menang lewat satu posisi $50k; kita tidak punya penyebut untuk itu (`lib-portofolio` membuang mayoritas sinyal karena batas 1 posisi/chain). |
| **Keluar 9–46 irisan mengikuti rasa "kerumunan masih beli"** (rasmr 9 irisan, Yogchill 46, airtightfish 23) | Butuh penilaian order flow real-time per detik. Kita hanya punya snapshot 60 dtk; aturan otomatisnya (trailing) sudah diuji di §5c dan menangkap sebagian kecil saja. |
| **"Beli saat trader lain net jual"** (rasmr −33 %, retasoprano −100 %) | Terlihat menarik di contoh, tetapi di 198 episode untung hanya **12,6 %** memenuhi itu — **lebih jarang** dari populasi (17,6 %). Ini seleksi cerita, bukan aturan. |
| **Pegang 22–36 jam menembus drawdown** (airtightfish CATGPT, 0xVantaa) | Skenario stres di §5 menunjukkan posisi panjang kita tidak terukur: 94 posisi `unresolved` pada DIP-60 sudah membalik hasil. Memegang semalam tanpa quote rapat = risiko yang tidak bisa kita hitung, bukan strategi. |

---

## 7. Kesimpulan & usul

1. **Jangan pasang varian PW berbasis masuk.** Tidak ada satu pun aturan masuk turunan yang lolos gerbang
   `evaluasi`; yang paling dekat (DIP-60 % + holder tak turun) gagal pecah-waktu dan gagal total di skenario stres.
2. **Satu sinyal masuk yang terbukti nyata dan layak disimpan untuk riset lanjutan: kedalaman dip sesudah atensi KOL.**
   Monoton pada enam ambang, mengalahkan 200 seed kontrol acak, kotor +$3.700…+$4.250 — tetapi **lantai biaya
   Solana 8,8 % memakannya**. Ini masalah yang sama dengan riset U-2 V1 (lift nyata +2,3 % vs lantai 8,8 %).
   Pertanyaan berikutnya bukan "pemicu apa lagi", melainkan **"bisakah biaya putaran turun di bawah 4 %"**
   (Arc ≈4 % adalah kandidat; quote roundtrip nyata per ukuran belum pernah direkam — lihat daftar riset U).
3. **Usul perubahan konkret & murah: ganti exit satu-irisan menjadi dua-irisan di keluarga mana pun yang masih
   memakai "TP jual 100 %".** Diuji pada 3.226 posisi alert polos dan 891 posisi DIP dengan titik masuk identik:
   +$1,00 dan +$2,64 per posisi, konsisten dengan perilaku pemenang (median 2 irisan saat menang, 1 saat rugi).
   Tambahan **time-stop keras 60 menit** memberi +$998 lagi dan memangkas eksposur stres sepertiga. Ini tidak
   membuat keluarga yang rugi jadi untung — hanya memperkecil kebocoran.
4. **Berhenti memperlakukan daftar "wallet pemenang" sebagai daftar ahli.** Median 89 % PnL dari satu trade,
   19/34 di atas 80 %, median 3 hari aktif. Untuk membedakan keahlian dari keberuntungan pada populasi 3.434 wallet
   dibutuhkan **jendela tape jauh lebih panjang dari 6,5 hari**, dan tape Solana harus mulai merekam **jumlah token
   per trade** (sekarang 61 % baris terbuang dan harga dipinjam dari snapshot ±90 dtk).
5. **Arc belum bisa ikut riset ini**: `arc_trader` agregat per jendela (median 1 token / 1 tx per baris, wallet
   berulang), `arc_swap_riset` tanpa kolom wallet, rentang < 1 hari. Agar Arc bisa dinilai dengan cara yang sama,
   kolektor swap harus menyimpan **pembeli/penjual per swap**.
