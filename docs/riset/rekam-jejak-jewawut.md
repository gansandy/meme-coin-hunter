# Rekam jejak @lordjewawut — apa yang bisa dibuktikan, apa yang tidak

**17 Sep 2026.** Perintah pemilik: *"si Jewawut ini yang profit dari PONS, dia tidak pernah kena rugpull dan
profitnya selalu besar; OPTIMUS tadi dan ARGUS ini dari dia"* → bangun rekam jejak yang **bisa diverifikasi**,
lalu pantau posting barunya.

Klaim itu diperlakukan sebagai **hipotesis**, bukan temuan. Dokumen ini memuat yang mendukungnya, yang
membantahnya, dan lubang datanya. Di mana posting tidak ditemukan, tertulis **GAP**, bukan tebakan.

## 0. Ringkasan jujur (baca ini kalau cuma baca satu bagian)

| Klaim | Vonis data | Dasar |
|---|---|---|
| "Tidak pernah kena rugpull" | **DIDUKUNG sejauh ini** — 0 dari 8 episode call rug atau −90 % dalam 7 hari | tabel §3 |
| "Profitnya selalu besar" | **SEBAGIAN — dan mekanismenya penting**: 6 dari 8 token akhirnya ≥2×, tetapi **median puncak 7 hari hanya ≈1,2×**; kenaikan besar baru datang 19–23 hari sesudah zonanya tersentuh | §3, §4 |
| "OPTIMUS & ARGUS dari dia" | **BENAR, postingnya ada dan bertimestamp** (OPTIMUS 10 Sep 02:09 UTC, ARGUS 16 Sep 13:17 UTC) | §2 |
| "Profit dari PONS" | **Postingnya ada dan konsisten sejak 5 Agustus**; zona 38–40 jt yang ia umumkan 13 Agt memang tersentuh dan token itu kemudian **25,9× (puncak $985 jt)**. Ukuran posisi, wallet, dan realisasi PnL-nya **tidak dapat diverifikasi** — tidak ada wallet yang pernah ia sebut | §3, §5 |
| Aman diikuti mentah-mentah? | **TIDAK dengan exit kita.** Drawdown dari zona yang ia sebut: −34 %, −42 %, −48 %, −56 %, −60 %. SL baku kita −30…−35 % dan time stop 60–360 mnt membunuh **setiap** posisi ini sebelum kenaikannya datang | §4 |

## 1. Sumber & cara pengumpulan (hanya-baca, tanpa login, tanpa akun)

* **RSS instance Nitter** `nitter.meowing.monster` — timeline, `with_replies`, dan `search/rss?q=from:lordjewawut+until:<tgl>`
  dipaginasi mundur per tanggal (jeda 3 dtk/permintaan). `nitter.netbub.com` menjawab 429 dan `xcancel.com`
  **suspended** pada malam ini.
* **Halaman status Nitter** untuk 5 posting yang hanya muncul sebagai kutipan di feed (OPTIMUS 10 Sep,
  MICRODUCK 10 Sep, TENDIES 29 Agt, INDEX 12 Agt, QUBIT 3 Sep) — waktu diambil dari `title` tanggal tweet.
* **Mirror sotwe.com** (disebut Astra): **TIDAK BISA DIAKSES** dari laptop maupun jalur ini
  (`connect ECONNREFUSED 158.140.186.3:443`). GAP — isi mirror itu belum pernah diverifikasi sendiri.
* Hasil: **261 posting unik, 5 Agt 2026 18:49 UTC → 17 Sep 2026 15:47 UTC**. Semuanya masuk `x_sebut`
  (handle `lordjewawut`, kolom `sumber` = `nitter-backfill` / `nitter-backfill:rt`), 84 di antaranya menyebut
  token dan tersimpan sebagai **100 baris `kol_call`** (satu baris per tweet × ticker; 52 bersikap, 48 hanya
  menyebut). Semua baris backfill ditandai `backfill = 1` dan **tidak pernah memicu kartu**.

**Batas arsip yang harus diingat:** RSS Nitter memuat teks tweet yang DIKUTIP menjadi satu dengan teksnya, jadi
posting konfirmasi ("yak terjemput") ikut membawa zona dari tweet lama. Baris seperti itu ditandai di kolom
`catatan`, dan di §3 hanya posting ASLI yang dihitung sebagai call.

## 2. Verifikasi harga: dari mana angkanya

1. **Data kita sendiri** (`token_snapshots` di server) — dipakai lebih dulu, tapi cakupannya baru mulai:
   PONS 31 Agt, MICRODUCK 4 Sep, OPTIMUS 4 Sep, PAIR 3 Sep, TENDIES 10 Sep, QUBIT 16 Sep, ARGUS 16 Sep,
   INDEX 69 snapshot saja, VEX & UNIPEG **nol snapshot**. Karena itu **semua call Agustus tidak terukur dari
   data kita** — baris hasilnya sengaja dibiarkan kosong, bukan diisi angka karangan.
2. **Bitquery** (3 query SQL agregat, bar 1 jam → ringkasan harian, chain Robinhood, `Supply_TotalSupply`
   1.000.000.000 untuk semua token ini sehingga **FDV = harga × 1e9**). Bitquery hanya menyimpan **30 hari**,
   jadi 9–17 Agt tetap kosong. Total 3 permintaan + 2 lookup (jauh di bawah jatah 20).
3. Arc (**ARGUS**) tidak ada di Bitquery maupun GeckoTerminal-nya Robinhood; dipakai `token_snapshots` kita
   (959 snapshot, 16 Sep 08:16 → 17 Sep 16:09).

## 3. Tabel call & hasilnya

Zona = angka mcap yang **ia tulis sendiri**. "Dasar" = mcap saat zona tersentuh (atau mcap saat posting bila ia
tidak menyebut zona). Semua ×/% dihitung terhadap dasar itu.

| # | Waktu (UTC) | Token | Jenis | Zona yang ia sebut | Zona tersentuh? | Drawdown maks | Puncak 7 hr | Puncak s/d 17 Sep | Sekarang | Sumber angka |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 9 Agt 16:01 | INDEX (rh) | rencana | 10 jt | **ya** (sudah di bawah zona saat data mulai 18 Agt) | −56 % (4,43 jt) | — | **75,5 jt = 7,5×** (4 Sep) | 32,3 jt = 3,2× | Bitquery |
| 2 | 10 Agt 13:28 | VEX (rh) | rencana | 2 jt ("siap tampung") | **ya** | −40 % (1,19 jt) | — | **7,35 jt = 3,7×** (1 Sep) | 3,22 jt = 1,6× | Bitquery |
| 3 | 12 Agt 00:57 | INDEX | sudah-beli | — ("akumulasi mumpung dip") | — | — | — | — | — | GAP (di luar 30 hr Bitquery) |
| 4 | **13 Agt 12:48** | INDEX | rencana (kamis serok) | **8,5–9 jt** | **ya** (dikonfirmasi sendiri 13 Agt 19:17 "terjemput semua") | **−48 %** (4,43 jt, 18 Agt) | **0,86×** (7,28 jt) | **75,5 jt = 8,9×** (4 Sep, +22 hr) | 32,3 jt = 3,8× | Bitquery |
| 5 | 13 Agt 12:48 | VEX | rencana (kamis serok) | **3–3,5 jt** | **ya** (idem) | **−60 %** (1,19 jt, 28 Agt) | **0,74×** (2,23 jt) | 7,35 jt = **2,45×** (1 Sep, +19 hr) | 3,22 jt = 1,07× | Bitquery |
| 6 | 13 Agt 12:48 | **PONS** | rencana (kamis serok) | **38–40 jt** | **ya** (idem) | **−34 %** (24,9 jt, 18 Agt) | **1,13×** (42,8 jt) | **984,7 jt = 25,9×** (5 Sep, +23 hr) | 659,8 jt = **17,4×** | Bitquery |
| 7 | 29 Agt 15:36 | TENDIES (rh) | tp/panen | — (entry "kamis serok" 27 Agt **tidak terarsip**) | — | −14 % dalam 7 hr (14,07 jt); −37 % sampai 16 Sep (10,37 jt) | **2,46×** dari low hari entry 16,3 jt (3 Sep) | 40,2 jt | 13,3 jt = 0,82× | Bitquery · **GAP entry** |
| 8 | 3 Sep 05:46 | QUBIT (rh) | sudah-beli (akumulasi) | — | — | −45 % (0,36 jt, 9 Sep) | **2,2×** (1,43 jt, 4 Sep) | 2,92 jt = **4,5×** (15 Sep) | 1,58 jt = 2,4× | Bitquery |
| 9 | 3 Sep 16:09 | QUBIT | **exit sebagian** ("sudah sell init di 800 an, sisa bag") | — | — | — | — | — | — | posting; ≈ +23 % dari tutup hari entry |
| 10 | 10 Sep 02:02 | MICRODUCK (rh) | rencana ("alert nyala, serokan pertama") | — | — | **−60 %** (3,86 jt, 16 Sep) | **1,22×** (11,78 jt) | 11,78 jt = 1,22× | 6,12 jt = **0,63×** | data kita |
| 11 | **10 Sep 02:09** | **OPTIMUS** (rh) | rencana serokan ke-2 | **3,5–2 jt** | **ya, 11 Sep** (low 3,04 jt; ia konfirmasi 11 Sep 14:27 "yak terjemput") | **−56 %** (1,54 jt, 14 Sep) — **menembus lantai zonanya sendiri** | **3,39–3,43×** | 10,44 jt (17 Sep 08:00) | 6,26 jt = +79 % dari 3,5 jt | Bitquery + data kita |
| 12 | **16 Sep 13:17** | **ARGUS** (arc) | rencana tangga | **25 → 20 → 15 jt** | **ya, ketiganya** — 25 jt 17 Sep 00:30 WIB · 20 jt 03:50 · **15 jt 09:45 (low 14,36 jt)** | **−58 %** (11,05 jt, 18 Sep 15:00 WIB) | 1,12× (baru 1 hari) | 28,3 jt | 11,57 jt = **0,80×** dari 14,36 jt | pool v3 bar 5 mnt + snapshot |
| **12b** | **18 Sep 05:23** | **ARGUS** | **exit** ("udah exit di 20M") | — (target 20 jt) | mcap ≥ 20 jt terakhir **17 Sep 16:55–18:25 WIB** (high 21,09 jt) — **±18 jam SEBELUM postingnya** | — | — | — | — | `kol_call` #101 · verifikasi di `cek-argus.md` §12.2 |
| 13 | 17 Sep 09:27 | OPTIMUS | ulangan rencana (kutipan tweet 10 Sep) | 3,5–2 jt | **belum** (harga 7,2 jt) | — | — | — | — | data kita |

**Sebutan tanpa sikap yang tetap penting (kontra-bukti):**

* **PAIR** (rh), 6 Sep 04:26 — *"bau-baunya the next pons"*. Hari itu 30,4 jt (puncak 53,2 jt); **sekarang 4,5 jt
  = −85 % dari tutup hari itu, −92 % dari puncaknya**. Bukan "beli" yang ia nyatakan, tapi ini satu-satunya
  narasi kuatnya yang ambruk total.
* **UNIPEG** (rh), 9 Agt 10:40 + CA, lalu 9 Agt 15:13 *"$UPEG 60 %"* (klaim untung hari itu). Harga 9 Agt **GAP**.
  Dari 26 Agt: 0,000148 → 0,0000562 = **−62 %**.
* **VYNEX** 28 Agt "jaya jaya jaya" — tanpa sikap, tanpa data. GAP.

### Statistik (basis: 8 episode call bertoken di atas, #1–#12 digabung per token)

* **Total posting terarsip: 261** · menyebut token: 84 · baris `kol_call`: 100 (52 bersikap) · **token unik: 8**.
* **Zona mcap yang ia sebut: 9** → **8 tersentuh**, 1 belum (ulangan OPTIMUS 17 Sep). **Nol zona yang tidak
  pernah tersentuh** dalam 7 hari sesudah diposting.
* **Rug / −90 % dalam 7 hari: 0 dari 8.** (Dihitung ulang dari `token_snapshots` untuk 8 baris yang terukur
  penuh di sisi kita: 0 rug, 2 baris drawdown ≤ −50 %, keduanya MICRODUCK.)
* **≥2× dalam 7 hari sejak zona tersentuh: 3 dari 8** (OPTIMUS 3,4×, QUBIT 2,2×, TENDIES 2,46×).
* **≥2× sampai 17 Sep (tanpa batas waktu): 6 dari 8** (PONS 25,9×, INDEX 8,9×, QUBIT 4,5×, OPTIMUS 3,4×,
  TENDIES 2,46×, VEX 2,45×) — **gagal: MICRODUCK (0,63× sekarang) dan ARGUS (0,65× sekarang)**.
* **Median puncak 7 hari ≈ 1,2×** (angka dari data kita sendiri: 1,29×, n = 8 baris terukur).
* **Median drawdown maksimum dari dasar ukur: ≈ −47 %** (PONS −34, TENDIES −37, VEX@2jt −40, ARGUS −42, QUBIT −45, INDEX@8,5jt −48, INDEX@10jt −56, OPTIMUS −56, VEX@3jt −60, MICRODUCK −60 %).
* **Jeda antara zona tersentuh dan puncak besar: 19–23 hari** untuk PONS/INDEX/VEX; 6 hari untuk OPTIMUS.

## 4. Apa yang sebenarnya membuat dia untung (dan kenapa itu tidak cocok dengan mesin kita)

1. **Ia tidak main token baru.** Kata-katanya sendiri (24 Agt): *"ane ga gitu suka main new pair, ane pantau dulu
   2–4 hari baru memutuskan untuk entry"*. Semua callnya adalah token yang sudah punya likuiditas ratusan ribu
   sampai jutaan dolar di chain Robinhood/arc. **Di situlah "tidak pernah rug" berasal** — bukan keberuntungan,
   melainkan pemilihan universe. Klaim itu **tidak bisa dipindahkan** ke universe kita (token < 48 jam).
2. **Ia memasang limit beli bertingkat dan menunggu dijemput**, bukan mengejar. Tiga call terkuatnya berbentuk
   tangga ("25M - 20M - 15M", "3.5m - 2m", "MC 8.5m - 9m"). Ini cocok dengan alur **tesis → tunggu support**
   yang sedang dibangun (varian TS) — tetapi lihat butir 3.
3. **Ia menahan drawdown −34 % … −60 % selama berminggu-minggu.** SL baku kita −30…−35 %, trailing 51, dan time
   stop 60–360 menit **menutup semua posisi ini di titik terburuknya**. Dengan aturan kita, mengikuti dia pada
   PONS/INDEX/VEX/OPTIMUS akan menghasilkan **rugi**, bukan 25,9×. Ini pengulangan persis temuan
   `astra/permintaan/20260917-2115-progres-profit.md` §6 — sekarang dengan 8 kasus, bukan 1.
4. **Ia juga menembus aturan invalidasinya sendiri dan tetap untung** (OPTIMUS turun ke 1,55–1,54 jt, di bawah
   lantai zonanya 2 jt, lalu 10,44 jt). Itu bukan bukti aturan invalidasi salah; itu bukti bahwa **tanpa aturan
   ukuran & horizon yang ditulis di muka, kasus ini tidak bisa ditiru** — sekali dari dua kali kejadian seperti
   ini cukup untuk menghabiskan rekening $40.
5. **Ia bukan penemu awal.** Tidak ada satu pun callnya yang mendahului pasar; ia masuk saat token sudah ramai
   dan sedang dip. Mengikutinya = strategi dip-buy pada token mapan, **bukan** sumber alpha dini.

## 5. GAP — yang tidak bisa dibuktikan, dan jangan dikarang

* **Wallet-nya tidak pernah disebut**, jadi ukuran posisi, entry sebenarnya, dan PnL **tidak dapat diverifikasi
  on-chain**. Semua klaim untung ("wallet mungil tembus $2000", "bangun siang dapat 5jt") adalah **klaim
  pihak ketiga**.
* **Entry PONS pertamanya (klaim: ±8 jt, lalu akumulasi dari 3 jt)** ada hanya sebagai cerita retrospektif di
  posting 24 Agt. Postingnya saat entry itu **tidak ada di arsip** (sebelum 5 Agt).
* **9–17 Agustus tidak punya harga sama sekali** (Bitquery 30 hari; snapshot kita belum ada) → call #1–#3 hanya
  bisa dinilai arah, bukan angka harian.
* **Call yang gagal sebelum 5 Agt tidak bisa didaftar.** Arsip dimulai di sana, jadi angka "6 dari 8 akhirnya
  ≥2×" **bias selamat** terhadap periode sebelumnya. Ini bukan nol, ini gap.
* **sotwe.com tidak bisa diakses** dari sini, jadi arsip mirror yang disebut Astra belum pernah divalidasi ulang.
* Parser masih salah pada satu bentuk: posting cerita retrospektif 24 Agt ("entry di 8M, dibawa ke 16m, dibanting
  ke 3m an") tercatat sebagai `rencana` dengan zona 100 rb–8 jt. Baris itu **tidak** dipakai dalam statistik §3.

## 6. Penilaian: layak jadi sumber utama watchlist?

**Belum — layak jadi SATU sumber di antara beberapa, dengan aturan main yang ditulis lebih dulu.**

* **Ya:** zonanya konkret, bertimestamp, dan **8 dari 9 tersentuh** → bisa diuji seperti rencana kita sendiri.
  Tingkat rug 0/8 di universe-nya nyata. Ia menyebut CA penuh pada call terpenting (ARGUS, QUBIT, INDEX, VEX,
  UNIPEG), jadi tidak ada ambiguitas token — kecuali ketika hanya ticker (lihat kembaran $OPTIMUS di §7).
* **Tidak:** satu handle = **satu sumber** → di `tesis_ledger` kepercayaannya **`rendah`** dan kartunya wajib
  berlabel "SUMBER TUNGGAL". Horizon kemenangannya (19–23 hari, drawdown −50 %) **tidak kompatibel** dengan
  modal $40 dan exit kita; memakai callnya tanpa mengubah exit = rugi yang bisa diramalkan.
* **Uji yang benar sebelum dipercaya lebih jauh:** mulai hari ini, tiap call barunya dicatat **sebelum** hasilnya
  diketahui (`kol_call`, job label 24 j/72 j/7 hr). Tinjau setelah **≥10 call prospektif** (target ±24 Sep–8 Okt).
  Bila puncak 7 hari median < 1,5× atau drawdown median < −40 %, ia tidak boleh dipakai sebagai pemicu entry —
  hanya sebagai konteks narasi.
* **Yang TIDAK dilakukan malam ini** (sengaja): tidak ada saringan/varian baru yang memakai callnya, tidak ada
  posisi paper otomatis, tidak ada perubahan exit. Sesuai catatan "jangan tambah aturan dulu".

## 7. Yang dipasang (kode) — status: **SIAP DEPLOY, menunggu batch 18 Sep pagi**

| Berkas | Isi |
|---|---|
| `src2/db/migrations/075_kol_call.sql` | tabel `kol_call` (kutipan, waktu posting asli, zona, jenis, + kolom hasil yang diisi job label) |
| `src2/belajar/kolCall.ts` | job `kol-call` 5 menit: RSS Nitter → `x_sebut` + `kol_call` → kartu `📣 JEWAWUT` (maks 6/jam) → `tesis_ledger` (kepercayaan `rendah`) → kv `kol_call_zona_<chain>_<ca>` untuk varian TS |
| `src2/alat/uji-kol-call.ts` | 48 uji sintetis (zona tangga, ticker vs saham pasangan, jenis, jebakan angka supply, token kembar, label hasil) — **lulus 48/48** |
| `src2/config.ts`, `src2/index.ts` | blok `kolCall` + pendaftaran job |
| server `config/config.json` | **sudah dipatch malam ini** (cadangan + chmod 600, **tanpa restart**): `xSebut.handle` mendapat `lordjewawut` **di posisi pertama** (karena `maksHandle = 31` memotong daftar 40 handle) dan blok `kolCall` ditambahkan → **berlaku setelah restart pagi** |
| server DB | backfill **261 baris `x_sebut` + 100 baris `kol_call`** sudah masuk (idempoten, `INSERT OR IGNORE`) |

Dua keputusan teknis yang perlu diketahui peninjau:

1. **`ts_watch` sengaja TIDAK ditulis dari modul ini.** Varian TS (pelaksana lain) adalah eksperimen
   terpra-registrasi dengan penyebut sendiri (`ts_kandidat` + lengan kontrol S0); menyuntik rencana KOL ke
   tabelnya akan merusak statistik yang sedang diukur. Zona KOL ditulis ke kv `kol_call_zona_<chain>_<ca>` dan
   TS boleh membacanya kapan saja.
2. **Token kembar bersimbol sama.** Uji asap menemukan `$OPTIMUS` Robinhood (mcap jt-an) tertukar dengan
   `$OPTIMUS` Solana bermcap $75 rb — karena tebakan chain dari BENTUK alamat di teks. Sekarang chain hanya
   menyaring bila disebut eksplisit, dan kandidat yang mcap-nya di luar 1/20…20× zona yang disebut **ditolak**:
   lebih baik "token tidak dikenali" (tanpa kartu) daripada kartu dengan mcap salah 98 %.

## 8. Tambahan 18 Sep 2026 — call ARGUS ditutup, dan apa yang benar-benar bisa dibuktikan

Perintah pemilik hari ini: *"@lordjewawut juga mengambil ARGUS: entry ≈$15 jt, exit ≈$20 jt"*. Diuji terhadap
harga pool utama v3 `0x6a3bacaa…1e02` (supply 1e9 → mcap = harga × 1e9). Rincian penuh: `cek-argus.md` §12.

**Yang ditemukan (RSS Nitter `nitter.meowing.monster`, hanya bisa dari server; 42 posting unik, 28 baru
masuk `x_sebut` dengan `sumber = nitter-argus`, semua backfill):**

| WIB | Kelas | Kutipan |
|---|---|---|
| 16 Sep 20:17:48 | plan | "gamble gembel with size $ARGUS @Arguspad 25M - 20M - 15M 0xece5ca8b…" |
| 16 Sep 21:01–21:14 | 3 komentar di thread ARGUS | a.l. "semua token bisa jadi oke kalo posisi entrynya pas" |
| **18 Sep 12:23:46** | **exit** | **"udah exit di 20M"** (balasan ke @CParlindun45763) → `kol_call` #101 |
| 18 Sep 12:28:29 | exit / retrospektif | "namanya juga gamble, kalo cuan ya exit wkwk" — **mengutip posting ARGUS-nya sendiri** → `kol_call` #102 |
| 18 Sep 12:31:49 | ukuran | "entry awal selalu $100 , setelah itu baru 🚀🚀" |

**Vonis atas klaim "15 → 20":** **COCOK.** Anak tangga 15 jt tersentuh **17 Sep 09:45 WIB** (low 14,36 jt);
mcap kembali ≥ 20 jt pada **17 Sep 16:55–17:15** dan **17:35–18:25 WIB** (high 21,09 jt). Jeda ±7 jam 10 menit,
+41,6 % dari low. **Tidak perlu sumber mcap alternatif untuk membenarkan klaim itu.**

**Tiga hal yang membatasi nilainya sebagai rekam jejak:**
1. **Postingnya retrospektif ±18 jam.** Saat ia menulis "udah exit di 20M", mcap sudah 13,2 jt. Ini bukan call
   prospektif; ia **tidak pernah memposting pada saat exit**. Untuk penghitungan "≥ 10 call prospektif" di §6,
   baris ini **tidak boleh dihitung sebagai call** — hanya sebagai klaim hasil.
2. **Atribusi token tidak langsung.** Halaman status Nitter untuk thread ARGUS menjawab `error-panel` (4×, dua
   host), jadi pertanyaan induknya tak terlihat. Dasar "20M itu ARGUS" = kutipan-diri 5 menit kemudian.
3. **GAP wallet yang sama seperti §5 masih berlaku**: tidak ada wallet, jadi ukuran & fill tak terverifikasi.
   Petunjuk ukuran satu-satunya adalah kalimatnya sendiri: **"entry awal selalu $100"**.

**Yang berubah untuk penilaian §6:** klaim "profitnya selalu besar" tidak bertambah kuat dari ARGUS. Terhadap
**zona yang ia sebut sendiri (25 jt)**, ARGUS kini **0,46×** (11,57 jt pada 18 Sep 15:29 WIB) dan drawdown
maksimum dari 25 jt = **−56 %**. Yang terbukti adalah **kemampuan keluar**, bukan pilihan token — dan
kemampuan keluar itulah satu-satunya yang tidak bisa kita salin tanpa struk.
