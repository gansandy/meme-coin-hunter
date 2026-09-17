# Kasus musebook — "ini juga kok dia bisa dapat?"

Tanggal: 17 Sep 2026. Hanya-baca dari DB produksi (`162.243.55.229:/opt/memehunter/data/hunter.db`, 2 query)
dan jalur harga 1.450 snapshot token yang sama. Tidak ada berkas ditulis di server, tidak ada trade dipicu.

- Token: **musebook**, chain `robinhood`, CA `0x91a2dae9699f0b82540b5886b0d8759c22820ba3`, `tokens.id = 4322975`,
  launchpad **bankr** (`source = gmgn:bankr`), pasangan `musebook/META`.
- Tweet pemilik: @alytcihuy, mcap $18,24 jt, **+8.346 %**, likuiditas $2,35 jt, 7,43k holder.
  **+8.346 % = 84,5×** → harga masuknya ≈ **mcap $216 rb**. Di jalur harga kita, mcap $219.172 tercatat
  tepat pada **16 Sep 12:59:36 WIB**, yaitu **8 menit sesudah pool lahir**. Jadi dia bukan "masuk lebih awal
  dari alert" — dia masuk **di menit-menit pertama peluncuran**, bukan dari sinyal KOL mana pun.

Semua jam di bawah **WIB**.

---

## 1. Kronologi

### 1.1 Lahir & deteksi

| Peristiwa | Waktu | Nilai |
| --- | --- | --- |
| `tokens.pair_created_at` (pool lahir) | **16 Sep 12:51:12** | — |
| `tokens.first_seen_at` (kita melihat) | **16 Sep 12:52:19** | **+67 detik**, mcap **$161.811**, liq $74.5 rb, 291 holder |
| Keputusan gerbang pertama | 16 Sep 12:57:14 | skor **87/100**, hasil **TAHAN** @ `syaratPasar` — *"umur 6 menit < 30 (gelombang sniper belum mereda)"*, mcap $190.646 |

Deteksi kita **tidak terlambat**: 67 detik sesudah pool lahir. Yang menahan adalah aturan kita sendiri.

### 1.2 Jalur mcap (ringkas)

| Waktu | mcap | Catatan |
| --- | --- | --- |
| 16/09 12:52 | $162 rb | first_seen |
| 16/09 12:58 | $332 rb | puncak lokal pertama |
| 16/09 **12:59:36** | **$219 rb** | ≈ harga masuk pemosting tweet |
| 16/09 13:01 | $130 rb | dasar |
| 16/09 13:10 | $1,79 jt | impuls pertama |
| 16/09 13:16 | $420 rb | −77 % dari impuls |
| 16/09 15:00 | **$10,2 jt** | puncak hari-1 |
| 16/09 18:30 | $4,86 jt | konsolidasi |
| 16/09 21:00 | $11,5 jt | puncak kedua |
| 17/09 01:30 | **$2,87 jt** | dasar semalam (−75 % dari puncak) |
| 17/09 09:00 | $3,79 jt | **zona support valid** (lihat §2) |
| 17/09 10:30 | $7,86 jt | impuls terakhir mulai |
| 17/09 **12:56:52** | **$24,4 jt** | puncak tertinggi di data kita |
| 17/09 20:01 | $14,4 jt | terakhir |

### 1.3 Alert KOL copyfomo — 58 baris, 8 handle

**Alert beli pertama BUKAN frankdegods $6,25 jt.** Riset x-scan hanya melihat jendela 24 jam, jadi melewatkan
alert hari sebelumnya:

| # | Waktu | Handle | Arah | Ukuran | mcap @ alert | Umur token |
| --- | --- | --- | --- | --- | --- | --- |
| **1** | **16/09 13:10:49** | **loganlim_x** | beli | $3,5 rb | **$1,83 jt** | **19 mnt** |
| 2 | 16/09 13:11:25 | loganlim_x | beli | $5,0 rb | $1,48 jt | 20 mnt |
| 3 | 16/09 13:12:56 | loganlim_x | beli | $4,7 rb | $1,34 jt | 21 mnt |
| 4 | 16/09 13:15:36 | loganlim_x | **jual** | $5,9 rb | $666 rb | 24 mnt |
| 5 | 16/09 19:28:16 | frankdegods | beli | $24,9 rb | $6,25 jt | 6 j |
| 6 | 16/09 19:28:47 | NotARandomUser | beli | $12,4 rb | $7,43 jt | 6 j |
| 7 | 16/09 19:40:57 | Eagle_0X | beli | $9,4 rb | $8,92 jt | 6 j |
| 8 | 16/09 20:50:36 | NachSOL | beli | $5,8 rb | $9,47 jt | 7 j |
| 9 | 17/09 10:28:53 | ether_monk | beli | $28,7 rb | $5,73 jt | 21 j |
| 10 | 17/09 11:02:37 | frankdegods | beli (tambah) | $34,5 rb | $7,24 jt | 22 j |
| 11 | 17/09 12:51:23 | SpicyPeruvian_ | beli | $23,6 rb | $13,01 jt | 1 h |
| 12 | 17/09 17:52:47 | m0f0 | beli | $5,1 rb | $17,68 jt | 1 h |

Jual besar: Eagle_0X & NotARandomUser 16/09 22:09–22:12 ($59 rb, mc ~$6,2 jt), frankdegods 17/09 00:03
($37,9 rb, mc ~$5,0 jt) lalu **beli lagi** 17/09 11:02 di harga lebih tinggi, ether_monk distribusi
17/09 12:20–13:23 ($164 rb, mc $13–19 jt) tepat di puncak.

### 1.4 Tesis / posting caller

`caller_post` **kosong** untuk CA ini (musebook robinhood, bukan grup fomomulti Solana). Yang ada adalah
tesis lewat Telegram copyfomo, tercatat di `sinyal`:

- 16/09 13:14:42 — loganlim_x posted a thesis, mc **$1,36 jt**, bag $13,1 rb (tautan `x.com/wyn_eth/status/…`)
- 16/09 15:29:08 — Pasterniq posted a thesis, mc $8,98 jt, bag $40,7 rb ("we are making the bot the largest holder")
- 17/09 10:35:13 — ether_monk, mc $5,46 jt, bag $48,4 rb
- 17/09 11:58, 13:10, 13:14, 13:27, 13:34 — pembaruan tesis ether_monk & frankdegods, mc $13,5–18,0 jt

### 1.5 `rh_tape` (147 wallet)

159 baris, 110 beli, rentang 16/09 13:10:45 → 17/09 18:13. **Beli pertama di tape = loganlim_x
16/09 13:10:45**, `new_position=1`, $3.486 @ harga 0,0000183 (mc $1,83 jt) — 19,5 menit sesudah pool lahir,
**4 detik lebih cepat dari alert copyfomo-nya**. Beli non-KOL pertama: `downhorrndously` 13:23:18 $1.993
@ mc $197 rb — lalu dia **jual** tiga kali dalam 3 menit di mc $675–918 rb.

### 1.6 `semesta30`

**Tidak ada baris sama sekali** untuk musebook. Token ini tidak pernah masuk semesta 30 — tidak pernah
diberi peringkat, tidak pernah dirapor.

### 1.7 Kartu yang kita kirim — 73 baris `sinyal`

| Waktu | Sumber | mcap saat kartu |
| --- | --- | --- |
| 16/09 **12:58:25** | **uji:W** (bandarmology, 2 wallet dikenal masuk <60 mnt) | **$332 rb** |
| 16/09 13:10:49 | **uji:FF** + fomo-alert loganlim_x | $1,56 jt |
| 16/09 13:14:42 | conviction (beli ke-3 loganlim_x) | $1,36 jt |
| 16/09 19:28:47 | **fomo-konfluensi k=2** | $6,46 jt |
| 16/09 19:37:02 | konfluensi-keluar #1 | $7,69 jt |
| 16/09 19:40:57 | fomo-konfluensi k=3 | $7,90 jt |
| 16/09 20:50:36 | fomo-konfluensi k=4 | $9,04 jt |
| 16/09 21:15:36 | **uji:FWT** (songz beli on-chain $14,4 rb) | $9,67 jt |
| 16/09 22:54 – 23:23 | **runner-watch:SETUP** ×3 (skor 68–72) | $6,3–6,9 jt |
| 17/09 00:20, 00:56 | **runner-watch:KANDIDAT** ×2 (skor 66–71) | $4,2–4,3 jt |
| 17/09 11:02:37 | fomo-konfluensi k=2 (ether_monk+frankdegods) | $6,52 jt |
| 17/09 12:51:23 | fomo-konfluensi k=3 | $12,4 jt |
| 17/09 12:58:09 | konfluensi-keluar #4 (ether_monk jual) | $24,4 jt |
| 17/09 16:01:28 | **absorpsi** (dd 42 %, jual1j 471 vs beli1j 329) | $14,2 jt |
| 17/09 16:52, 18:29 | runner-watch:KANDIDAT (skor 77, 67) | $13,6 / $17,5 jt |

Tidak ada kartu **MP**, **Semesta**, maupun **kawanan** untuk token ini.
Kolom `terlambat` bernilai **1** pada semua kartu sampai 17/09 13:00 — mesin sendiri menandai "sudah telat"
di setiap kartu sepanjang perjalanan, lalu berhenti menandainya justru saat harga di puncak.

### 1.8 Posisi paper yang dibuka — 3, semuanya stop-loss

| Varian | Buka | Harga masuk | mcap masuk | Tutup | PnL | Alasan |
| --- | --- | --- | --- | --- | --- | --- |
| **W** | 16/09 12:58:25 | 0,0000031595 | **$332 rb** | 16/09 12:59:09 (**44 dtk**) | **−$7,03** (−32,8 %) | Stop-loss |
| **FF** | 16/09 13:10:49 | 0,0000189 | $1,89 jt | 16/09 13:14:52 (4 mnt) | **−$14,53** (−67,8 %) | Stop-loss |
| **FWT** | 16/09 21:15:36 | 0,00010577 | $10,6 jt | 17/09 00:03:19 | **−$11,33** (−52,9 %) | Stop-loss |

Total paper: **−$32,89** pada modal 3 × $21,43. Puncak sesudah entry W adalah **73,6×**.

### 1.9 Gerbang live

36 keputusan tercatat. Tidak ada satu pun **LOLOS**:

| Hasil | Gerbang penahan | Jumlah | Pertama |
| --- | --- | --- | --- |
| TAHAN | `syaratPasar` | 28 | 16/09 12:57:14 — *umur 6 mnt < 30* |
| TAHAN | `risikoImbalan` | 2 | 16/09 13:31:45 |
| TOLAK | `distribusi` | 6 | 16/09 15:20:51 |

`reject_reason` terakhir: **"Skor 80/100 — TAHAN @syaratPasar: MCAP $16.169.123 > batas $2.000.000"**.
Gerbang keamanan & distribusi sempat **LOLOS** pada 12:57 (bukan honeypot, LP 95 % terkunci, 280 holder,
top-10 10,1 %, 54 smart money, 13 wallet jago). Yang menahan hanya **umur** lalu **mcap**.

### 1.10 `rh_swap` — pembeli unik per 8 menit

**Tidak mencakup jendela yang diminta.** Kolektor `rh_swap` baru hidup dan seluruh tabel hanya berisi
**28.197 baris, blok 65.285.156–65.301.916, 17 Sep 17:11:25 → 17:39:47 WIB** — ±28 menit, **5 jam sesudah
pump 10:00–12:30 selesai**. Jadi pertanyaan "pembeli unik per 8 menit sekitar 10:00–12:30" **tidak bisa
dijawab** dari data yang ada.

Yang bisa dilihat, untuk musebook di jendela yang tercakup (406 swap, 183 wallet unik):

| Ember 8 mnt | swap | pembeli unik | penjual unik |
| --- | --- | --- | --- |
| 17/09 17:08 | 170 | 12 | 48 |
| 17/09 17:16 | 120 | **29** | 39 |
| 17/09 17:24 | 70 | 22 | 13 |
| 17/09 17:32 | 46 | 18 | 17 |

Penting untuk kalibrasi: di 28 menit itu kolektor melihat **938 token berbeda**, dan musebook **bukan
peringkat 1** — dua token lain punya 800 dan 697 pembeli unik. `kawanan_peluang` masih **0 baris**.

---

## 2. Cara masuk yang masuk akal

### 2.1 Di mcap berapa orang bisa "tahu"

- **Tahu paling awal yang sah:** first_seen kita **12:52:19 @ mcap $162 rb**, 67 detik sesudah pool lahir.
  Pemosting tweet masuk di **~$216–219 rb**, yaitu **7 menit sesudah kita sudah melihat tokennya**.
  Dia tidak punya informasi yang tidak kita punya — dia hanya **tidak punya gerbang umur 30 menit**.
- **Sinyal KOL pertama** datang di **$1,83 jt** (loganlim_x, umur 19 mnt) — sudah **8,5×** di atas harga
  pemosting tweet. Alert yang dipakai riset x-scan ($6,25 jt frankdegods) sudah **29×** di atasnya.
- Kesimpulan: **jalur alert tidak pernah bisa memberi entry $216 rb.** Satu-satunya jalur ke sana adalah
  **jalur peluncuran** (pool baru + kualitas holder), yang memang sudah kita lihat dan kita tolak sendiri.

### 2.2 Apakah ada dip ke zona support valid sesudah alert pertama

Dijalankan dengan `src2/keputusan/support.ts` (`deteksiSupport` + `zonaAktif(skor ≥ 40, tol 2 %)`),
hanya memakai bar ≤ waktu evaluasi (tanpa look-ahead):

| Evaluasi | Harga / mcap | Struktur | Zona teratas | Harga **di dalam** zona? |
| --- | --- | --- | --- | --- |
| 16/09 13:20 | $680 rb | BOS_NAIK | 0,00000416–0,00000424 skor 46 valid | tidak (+61,8 %) |
| 16/09 13:30 | $913 rb | BOS_TURUN | skor 29 | tidak |
| 16/09 14:00 | $1,57 jt | BOS_NAIK | skor 56 valid | tidak (+128 %) |
| 16/09 20:00 | $8,57 jt | CHOCH_TURUN | 0,0000700–0,0000825 skor **75** valid | tidak (+12,4 %) |
| **17/09 00:00** | **$5,92 jt** | BOS_TURUN | 0,0000543–0,0000607 skor **62** valid | **YA** |
| 17/09 02:00 | $3,86 jt | CHOCH_TURUN | skor 40 valid | tidak (+29 %) |
| **17/09 09:00** | **$3,79 jt** | CHOCH_TURUN | 0,0000345–0,0000388 skor **50** valid | **YA** |
| **17/09 10:00** | **$4,43 jt** | CHOCH_TURUN | 0,0000345–0,0000441 skor **57** valid | **YA** |

Jadi **ya, ada dua** jendela entry-di-support yang sah sesudah alert pertama: **17/09 00:00 @ $5,92 jt**
(jebakan — harga jatuh terus ke $2,87 jt) dan **17/09 09:00–10:00 @ $3,79–4,43 jt** (1,5 jam sebelum
alert ether_monk, dan tepat sebelum kaki terakhir ke $24,4 jt).

### 2.3 Hasil simulator jujur — token ini saja

Modal $21,43 (sama dengan paper), entry = quote pertama ≥ sinyal **+45 detik** (TTL 120 dtk), fee Robinhood
(2 % + $0,27 + slip 1,5 %), mesin exit `bt-r` apa adanya. **AP-o** = SL35 / TP+500 jual 100 % / time stop 6 j.
**RHv2** = SL30 / TP+80 jual 50 % / TP+150 jual 50 % sisa / trailing 40 / time stop 4 j.

| Titik masuk | Masuk @ mcap | AP-o | RHv2 | buy & hold sampai puncak |
| --- | --- | --- | --- | --- |
| **Alert #1 loganlim_x** 16/09 13:10 | $1,60 jt | **−$12,52 (−58,4 %)** SL 13:15 | **−$12,52 (−58,4 %)** SL 13:15 | **15,25×** |
| Alert frankdegods 16/09 19:28 | $7,48 jt | −$9,69 (−45,2 %) SL 17/09 00:04 | −$3,00 (−14,0 %) time stop | 3,27× |
| Alert ether_monk 17/09 10:28 | $5,97 jt | **+$24,98 (+116,6 %)** | **+$20,94 (+97,7 %)** | 4,10× |
| Dip support 17/09 00:00 | $5,85 jt | −$9,83 (−45,9 %) SL | −$8,06 (−37,6 %) SL | 4,18× |
| **Dip support 17/09 09:00** | **$3,79 jt** | **+$98,37 (+459 %)** TP @ 12:56 | **+$33,92 (+158,3 %)** | 6,45× (drawdown sebelum puncak hanya **−0,7 %**) |
| **Entry ala @alytcihuy** 16/09 12:59 | **$219 rb** | **−$9,96 (−46,5 %)** SL 13:01 | **−$9,96 (−46,5 %)** SL 13:01 | **111,55×** |
| Entry paper W kita 16/09 12:58 | $332 rb | −$8,70 (−40,6 %) SL 12:59 | −$8,70 (−40,6 %) SL 12:59 | 73,57× |

**Angka paling penting di halaman ini:** dengan harga masuk yang **persis sama** dengan pemosting tweet,
kedua exit kita **membuang posisi dalam 90 detik di −46 %**, padahal posisi itu akhirnya **111×**.
Drawdown terdalam sebelum puncak dari titik itu adalah **−40,4 %** — lebih dalam dari SL35 maupun SL30.
Masalahnya **bukan penemuan, bukan kecepatan, bukan alert. Masalahnya exit.**

Sebaliknya, satu-satunya entry yang menang besar dengan aturan kita apa adanya adalah **dip ke zona support
17/09 09:00** (+459 % AP-o), karena drawdown sesudah entry hanya −0,7 % sehingga SL tidak pernah tersentuh.

---

## 3. Jawaban untuk pemilik (≤ 10 kalimat)

1. Ya, kita melihatnya — **67 detik sesudah pool lahir**, 16 Sep 12:52:19 WIB di **mcap $162 rb**, dan
   gerbang bahkan memberi skor **87/100**.
2. Orang itu masuk di **mcap ~$216 rb** (+8.346 % = 84,5× dari harga masuknya), yaitu **8 menit** sesudah
   peluncuran dan **7 menit sesudah kita sudah melihat token itu** — dia tidak tahu apa pun yang kita
   tidak tahu.
3. Yang menghalangi kita **bukan penemuan**, melainkan aturan sendiri: gerbang `syaratPasar` menahan
   28 kali karena **umur < 30 menit**, lalu karena **mcap > $2 jt** (dan live memang dibatasi ≤ $500 rb);
   keamanan dan distribusi justru **LOLOS**.
4. Kita bahkan **membuka posisi paper varian W di mcap $332 rb pada 12:58:25** — praktis harga yang sama
   dengan dia — lalu **stop-loss membuangnya 44 detik kemudian di −33 %**; harga itu naik **73×** sesudahnya.
5. Dengan simulator jujur, entry di harga **persis** miliknya menghasilkan **−46 % dalam 90 detik** pada
   AP-o maupun exit v2 RH, padahal buy-and-hold-nya **111×** — jadi yang menghancurkan kita adalah **exit,
   bukan entry**.
6. Alert KOL tidak akan pernah bisa memberi harga itu: alert beli pertama (loganlim_x) baru datang di
   **$1,83 jt**, sudah 8,5× di atasnya, dan alert frankdegods yang dicatat riset x-scan di **$6,25 jt**
   sudah 29× di atasnya.
7. Sesudah alert pertama memang ada **dua dip ke zona support valid** menurut `support.ts`: 17/09 00:00
   @ $5,9 jt (jebakan, −38…−46 %) dan **17/09 09:00 @ $3,79 jt**, yang dengan aturan kita apa adanya
   menghasilkan **+459 % (AP-o)** karena drawdown sesudah entry hanya −0,7 %.
8. Token ini **tidak pernah masuk `semesta30`** dan tidak pernah dapat kartu MP/kawanan — yang terkirim
   hanya W, FF, konfluensi 2–4, FWT, runner-watch, dan absorpsi, dan **semuanya bertanda `terlambat = 1`**
   sampai harga sudah di puncak.
9. Kolektor `rh_swap` yang baru hidup **belum menolong di kasus ini**: seluruh tabel hanya berisi 28 menit
   (17/09 17:11–17:39), lima jam **sesudah** pump, dan `kawanan_peluang` masih 0 baris.
10. Bila `rh_swap` sudah berjalan penuh, yang akan berbeda adalah kita bisa melihat **pembeli unik per menit
    sejak blok pertama pool** — tetapi catatan kejujurannya: di 28 menit yang tercakup, musebook **bukan
    peringkat 1** dari 938 token, jadi "kawanan" saja belum tentu memilihnya; **yang harus diperbaiki lebih
    dulu adalah SL pada menit-menit pertama**, bukan sensor baru.

---

## 4. Catatan kejujuran & batasan

- mcap dari `token_snapshots` (DexScreener/GMGN) berbeda 5–15 % dari angka di tangkapan tweet; semua
  perbandingan di atas memakai sumber kita sendiri secara konsisten.
- Jalur harga bukan OHLC: 1.450 snapshot dengan jarak tidak tetap (rapat di menit-menit awal, ±30–60 dtk
  sesudahnya). SL pada jendela paling volatil bisa terpicu oleh satu quote buruk; ini **tidak** diperiksa
  ulang ke pool on-chain di sini.
- Semua simulasi adalah **satu token**, dipilih **sesudah** kita tahu ia runner. Angka di §2.3 **tidak
  boleh** dipakai sebagai bukti untuk mengubah aturan exit — nilainya hanya sebagai diagnosis kasus.
  Perubahan SL harus diuji pada populasi penuh lewat `bt-r` / uji-exit-grid.
- `rh_swap` tidak mencakup jendela yang diminta pemilik; bagian itu dijawab "tidak bisa dijawab", bukan
  ditambal dengan sumber lain.
