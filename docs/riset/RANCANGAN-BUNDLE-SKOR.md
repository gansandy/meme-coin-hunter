# RANCANGAN BUNDLE-SKOR-1 — bundle dari gerbang keras menjadi skor + label

Tanggal: **18 Sep 2026**. Versi aturan: **`BUNDLE-SKOR-1`** (`src2/keputusan/aturanVersi.ts`), dibekukan
**2026-09-17 19:00 UTC = 18 Sep 02:00 WIB**. Kode: `src2/keputusan/bundleSkor.ts` (murni) dipakai
`src2/keputusan/gerbang/distribusi.ts`. Uji: `src2/alat/uji-bundle-skor.ts`.

> **Pengakuan bias, ditulis lebih dulu.** Rancangan ini dibuat **SESUDAH** melihat ALLINU dan **sesudah**
> menjalankan retro §3 di bawah. ALLINU dan retro 15 hari itu karena itu **BUKAN validasi out-of-sample** —
> keduanya adalah *kasus desain*, tercatat di `aturanVersi.kasusDesainDilihat`. Evaluasi yang sah hanya
> datang dari baris `observasi_ledger` varian `BG` yang tertulis **setelah** waktu pembekuan di atas.

---

## 1. Hipotesis

**H1 (utama).** `bundlerRate` adalah ciri **cara token lahir**, bukan ciri **apa yang sedang terjadi pada
supply**. Memakainya sebagai gerbang keras membuang satu kelas token (launchpad bonding-curve: stonkfun,
pump-style) tanpa memisahkan pemenang dari rug — sehingga penolakan itu adalah biaya bersih.

**H2.** Bundle tinggi baru berbahaya bila **disertai bukti distribusi nyata** (honeypot, LP ditarik,
dev/insider besar, rat wallet, top-10 terkonsentrasi, farming/holder didebu, scam transfer-in, semua
nyangkut, trader kabur, rug-ratio) atau bila **peluncurnya berstatus hitam**. Kombinasi itulah yang boleh
menolak — bukan angkanya sendirian.

**H3.** Pada launchpad yang mem-bundle **secara struktural**, `bundlerRate` tinggi tidak membawa informasi
tambahan di atas fakta "token ini lahir di launchpad". Menghukumnya penuh = **hukuman ganda**.

**H4 (pembatas).** Ada pita di mana bundle memang menandakan bahaya. Retro §3 menunjukkan pita **≥ 70 %**
rug 42,9 % (n = 14) vs 15,5 % pada seluruh kelompok yang ditolak → pita atas mendapat **bobot besar**, tetap
bukan gerbang (n terlalu kecil untuk gerbang).

Tiga bukti yang memicu rancangan ini:

| bukti | isi |
|---|---|
| `docs/riset/kasus-allinu.md` | ALLINU 121×: **68 dari 134** keputusan TOLAK `distribusi` dengan alasan "Bundle 40–68 %"; pemilik tidak pernah menerima kartu di mcap $240–640 rb. `bundlerRate` meluruh 68 % → 40 % selama 5 hari, jadi token berada di sisi salah ambang selama 4 hari. |
| `docs/riset/hasil-j.md` §ablasi | Dari sepuluh saringan higiene, **bundler paling merusak: −2,11 pp**. `bundler ≤ 10 %` (−1,35 pp) maupun `≤ 40 %` sama-sama gagal membalik tanda. |
| retro §3 dokumen ini | Token yang ditolak karena bundle berperilaku **seperti token yang lolos semua gerbang**. |

---

## 2. Ambang LAMA vs BARU

| | LAMA (sampai 17 Sep 2026) | BARU (`BUNDLE-SKOR-1`) |
|---|---|---|
| bundle < 20 % | tidak ada apa-apa | tidak ada apa-apa |
| bundle 20–40 % | bendera + −8 skor | **sama** (−8; launchpad struktural −6) |
| bundle 40–68 % | **TOLAK** (`distribusi.ts:93`) | label kartu **"Bundle 40–68 %"** + **−12 skor** (launchpad struktural **−6**). TIDAK menolak sendirian. |
| bundle ≥ 68 % | **TOLAK** | label **"Bundle ≥ 68 %"** + **−25 skor** (launchpad struktural −13, dipotong separuh saja). TIDAK menolak sendirian. |
| bundle ≥ 40 % + ≥ 1 bukti distribusi nyata | (sudah TOLAK) | **TOLAK**, alasan menyebut buktinya |
| bundle ≥ 40 % + peluncur HITAM (`arcPeluncur`) | (sudah TOLAK) | **TOLAK** |
| bundle tidak diketahui | tidak menolak | tidak menolak, **tanpa label & tanpa penalti** (UNKNOWN ≠ buruk) |
| launchpad mem-bundle struktural | tidak dicatat | `bundle_struktural = 1`, penalti dipotong (tanpa hukum ganda) |

**Yang TIDAK berubah — disengaja:**

1. **Jalur LIVE.** `eksekutorLive` tidak memakai modul ini sama sekali; cermin live hanya menyalin varian
   yang terdaftar di `gmgnTrade.varian*`, dan `"PROPOSAL"` (jalur pipa) bukan salah satunya. Perubahan ini
   **hanya** menyentuh jalur KARTU/paper.
2. **Lajur EARLY** (`earlyCall.maksBundlePct = 30`) tetap gerbang keras. Semestanya berbeda (umur ≤ 60 mnt,
   tanpa chart, tanpa riwayat) dan seluruh bukti di atas berasal dari lajur NORMAL. Kalau mau dilonggarkan
   juga, itu versi terpisah `BUNDLE-SKOR-EARLY-1`, bukan efek samping.
3. **Gerbang lain** (top-10, rat, farming, scam transfer-in, keamanan) tetap menolak sendiri seperti semula.
4. `BUNDLE_TINGGI` dikeluarkan dari `BUKTI_BURUK_TERBUKTI` — bendera label tidak boleh lagi mengubah
   "holder sedikit pada token 20 menit" dari TAHAN menjadi TOLAK.

---

## 3. Retro dari data yang ada (EKSPLORASI, bukan validasi)

### 3.1 Produksi, 15 hari — ukuran yang paling sejalan dengan keputusan

Sumber: `162.243.55.229:/opt/memehunter/data/hunter.db`, **satu sesi ssh hanya-baca** (`nice node -`,
`query_only = ON`), potret **2026-09-17 19:50 UTC**. Jendela 15 hari. Acuan harga `p0` = snapshot pertama
pada/ sesudah keputusan (maks +15 mnt); tanpa `p0` → **tidak dihitung**, bukan nol. "Lengkap" = jendela
48 j / 7 hari benar-benar sudah lewat di dalam data (censoring dihormati).

Corong 15 hari: **193.786 keputusan**; `TOLAK @distribusi` **27.147**, dan **2.493 (9,2 %)** di antaranya
beralasan "Bundle …" → **1.891 token unik ditolak karena bundle**. Token unik LOLOS semua gerbang: **718**.

| kelompok | jendela | n (lengkap) | ≥2× | ≥5× | ≥10× | rug −90 % | median puncak |
|---|---|---|---|---|---|---|---|
| **DITOLAK karena BUNDLE** | 48 j | 174 | **25,3 %** | 7,5 % | 4,6 % | **15,5 %** | 1,16× |
| | 7 hari | 96 | 21,9 % | 7,3 % | 5,2 % | 15,6 % | 1,15× |
| **LOLOS semua gerbang** (kontrol) | 48 j | 659 | **28,5 %** | 8,8 % | 4,6 % | **16,8 %** | 1,32× |
| | 7 hari | 528 | 30,7 % | 10,6 % | 5,7 % | 23,7 % | 1,32× |
| DITOLAK `distribusi` sebab LAIN | 48 j | 506 | 9,9 % | 4,2 % | 1,2 % | 7,3 % | 1,00× |
| | 7 hari | 103 | 13,6 % | 7,8 % | 2,9 % | 4,9 % | 1,01× |

> **LABEL WAJIB (18 Sep 2026, perintah Astra).** Seluruh §3.1 adalah **deskripsi subset teramati dengan
> coverage 10,8 %** — *bukan* kesimpulan bahwa gerbang bundle berguna atau tidak berguna. Retro ini
> **inconclusive**; yang menentukan adalah follow-up prospektif §4 pada baris `BG` sesudah pembekuan.

**Rekonsiliasi penyebut (diminta Astra: "1.891 − 1.686 = 205, tetapi n analisis 174; jelaskan 31 sisanya").**

| tahap | n | arti |
|---|---|---|
| token unik ditolak karena bundle | 1.891 | penyebut **coverage** |
| − tanpa harga acuan `p0` (±15 mnt) | −1.686 | kolektor berhenti memotret token yang sudah ditolak |
| = punya `p0` | **205** | kandidat yang secara prinsip bisa diukur |
| − **31 belum terklasifikasi** | −31 | **dugaan pending** (censoring) — *belum diukur, lihat di bawah* |
| = n analisis 48 j | **174** | penyebut **return terukur** |

**31 belum terklasifikasi; dugaan pending.** Koreksi 18 Sep 2026 atas permintaan Astra: versi lama tabel ini
menulis "*censoring*" sebagai **arti** baris tersebut. Itu melampaui bukti. Yang benar-benar kita punya hanya
`1.891 − 1.686 − 174 = 31`; **pengurangan aritmetika tidak membuktikan penyebab missing.** Dugaan yang paling
masuk akal tetap censoring (keputusan terjadi < 48 j sebelum potret, jadi jendelanya belum lengkap — pola yang
sama membuat kolom 7 hari turun ke n = 96), tetapi ada penyebab lain yang belum disingkirkan: `p0` ada tetapi
harga acuan keluar hilang, token rug sebelum jendela selesai, atau baris ganda yang lolos dedup.

Yang pasti: 31 baris itu **tidak dibuang dan tidak dihitung kalah**.

**Kueri BOUNDED untuk menjalankannya pada snapshot konsisten di laptop** (read-only; salin `hunter.db` dulu,
jangan dijalankan sebagai sesi riset panjang di server):

```sql
-- POTRET = 1789674600000 (17 Sep 2026 19:50 UTC). Ganti bila memakai potret lain.
WITH p AS (SELECT 1789674600000 AS potret),
     tolak AS (   -- token unik yang DITOLAK karena bundle, dengan harga acuan p0
       SELECT DISTINCT o.token_id, MIN(o.pada) AS keputusan_pada
         FROM observasi_ledger o, p
        WHERE o.varian = 'BG' AND o.alasan_tolak LIKE '%bundle%'
          AND o.entry_harga IS NOT NULL AND o.pada <= p.potret
        GROUP BY o.token_id)
SELECT
  SUM(CASE WHEN keputusan_pada >  (SELECT potret FROM p) - 48*3600000 THEN 1 ELSE 0 END) AS dugaan_censoring,
  SUM(CASE WHEN keputusan_pada <= (SELECT potret FROM p) - 48*3600000 THEN 1 ELSE 0 END) AS jendela_lengkap,
  COUNT(*) AS total_punya_p0
FROM tolak;
```

Baris `dugaan_censoring` harus keluar **31** kalau dugaan itu benar. Selisih apa pun **wajib ditulis apa
adanya** di sini, bukan dibulatkan ke penjelasan yang sudah terlanjur dipakai. Sampai kueri ini dijalankan,
angka 31 adalah **rekonsiliasi aritmatika**, bukan pengukuran. Dua penyebut itu kini dipisah di kode juga
(`observasi_ledger` → `penyebutCoverage` vs `penyebutTerukur`).

**Bacaan.** Yang ditolak karena bundle **hampir tidak bisa dibedakan** dari yang lolos semua gerbang:
≥2× 25,3 % vs 28,5 %, ≥10× 4,6 % vs 4,6 %, rug 15,5 % vs 16,8 % (bundle malah **sedikit lebih jarang rug**).
Sebagai perbandingan, penolakan `distribusi` karena sebab LAIN memang memisahkan (≥2× hanya 9,9 %) — jadi
gerbang distribusi secara keseluruhan bekerja; **komponen bundle-nya yang tidak**. Ini H1.

Sebaran per pita (yang ditolak, jendela 48 j lengkap):

| pita bundle | n | ≥2× | ≥5× | rug −90 % |
|---|---|---|---|---|
| 40–50 % | 96 | 22,9 % | 8,3 % | 12,5 % |
| 50–60 % | 47 | 27,7 % | 6,4 % | 10,6 % |
| 60–70 % | 17 | 41,2 % | 5,9 % | 23,5 % |
| **70–100 %** | **14** | **14,3 %** | 7,1 % | **42,9 %** |

**Ini yang mengecilkan perubahan (H4).** Pita ≥ 70 % memang lebih sering rug — hampir 3× lipat kelompoknya
sendiri. Karena itu ambang pita atas dipasang di **68 %** dengan penalti **−25** (dua kali penalti pita
40–68 %), bukan dibiarkan sama. Ia **tidak** dijadikan gerbang keras lagi karena n = 14: selang kepercayaan
95 % untuk 42,9 % pada n = 14 kira-kira **18–71 %**, terlalu lebar untuk memblokir sebuah kelas token.

### 3.2 Dataset ekspor 15 hari (semesta ber-alert KOL) — pembanding

Sumber: `bt-data.db` (1 Sep 17:44 → 16 Sep 17:42 UTC, 1.682.737 baris `token_snapshots`), **lokal, tanpa
membebani server**. `t0` = snapshot pertama berharga > 0 (dekat kelahiran token, jadi angka dasarnya jauh
lebih tinggi daripada §3.1 — jangan dibandingkan silang). 1.257 token punya `bundlerRate` + deret harga;
**44 (3,5 %)** ber-bundle ≥ 40 %.

| kelompok | jendela | n | ≥2× | ≥5× | rug −90 % |
|---|---|---|---|---|---|
| bundle ≥ 40 % | 48 j | 37 | 86,5 % | 62,2 % | 2,7 % |
| bundle < 40 % | 48 j | 1.080 | 70,7 % | 55,2 % | 5,3 % |
| bundle ≥ 40 % | 7 hari | 13 | 76,9 % | 69,2 % | 0,0 % |
| bundle < 40 % | 7 hari | 637 | 76,0 % | 60,9 % | 2,7 % |

Arahnya sama: bundle tinggi **tidak** lebih sering rug di semesta ini (2,7 % vs 5,3 %). ALLINU sendiri:
bundle 43,1 %, puncak 48 j **55,8×** dari snapshot pertama.

### 3.3 Batas kejujuran retro ini

1. **Survivorship pada §3.1.** Dari 1.891 token yang ditolak karena bundle, **1.686 tidak punya harga acuan
   ±15 mnt** — kolektor berhenti memantau token yang sudah ditolak. Yang terukur (174) adalah token yang
   tetap dipantau, biasanya karena punya alert/likuiditas. Angka ≥2× kelompok "ditolak" karena itu
   **kemungkinan terlalu tinggi**; kontrol LOLOS (hanya 28 dari 718 tanpa harga) hampir tidak terkena bias
   ini. Dengan kata lain: perbandingan di §3.1 **menguntungkan kelompok yang ditolak** — ini disebut di muka,
   dan itulah alasan aturan baru tetap memberi **penalti skor**, bukan pembebasan penuh.
2. **`bundlerRate` yang tersimpan meluruh.** Di §3.2 angka bundle diambil dari `tokens.gmgn_json` terkini,
   bukan nilai pada `t0`. ALLINU membuktikan nilainya turun 68 % → 40 % dalam lima hari. §3.1 tidak kena ini
   (angka diambil dari `bukti.bundlePct` pada jejak keputusan itu sendiri).
3. **Sensor waktu.** Jendela 7 hari hanya lengkap untuk sebagian token; baris yang belum lengkap dikeluarkan,
   tidak dihitung sebagai kalah.
4. **MAX/MIN harga ≠ PnL.** Retro ini mengukur *peluang* (≥2× / rug), bukan hasil dagang dengan biaya dan
   exit kita. Hasil dagang yang sah datang dari shadow §4.

---

## 4. Apa yang diukur sesudah pembekuan

Setiap keputusan pipa yang menyentuh bundle — LOLOS maupun TOLAK, dikirim sebagai kartu maupun tidak —
menulis satu baris `observasi_ledger` varian **`BG`** (`src2/keputusan/pipa.ts` → `catatShadowBundle`,
dedup 6 jam per token). Kolom baru (migrasi `082_observasi_bundle.sql`):

- `bundle_pct` — angka bundle **pada saat keputusan** (bukan yang sudah meluruh belakangan);
- `alasan_tolak` — penahan sebenarnya, `NULL` bila lolos;
- `vonis_lama` — `tolak`/`lolos` menurut aturan **LAMA** (`bundle > 40 % → TOLAK`);
- `bundle_struktural` — 1 bila token lahir di launchpad yang mem-bundle.

Hasil ke depan diisi mesin shadow yang sudah ada (`SHADOW-EXIT-1`, horizon beku **48 jam** untuk `BG`,
ukuran hipotetis $8, fee+slip per chain, `no_fill`/`unpriced` tidak pernah menjadi return). Rapor:
`raporBundleShadow()` / `teksBundleShadow()`, ikut tampil di `/observasi`.

Empat kelompok yang dibandingkan:

| kelompok | arti |
|---|---|
| **dulu TOLAK → KINI LOLOS** | kartu yang dulu tidak pernah ada. **Inti pengukuran.** |
| dulu TOLAK → tetap TOLAK | bundle tinggi + bukti distribusi nyata / peluncur hitam |
| dulu lolos → kini TOLAK | seharusnya ~0; kalau banyak, aturan baru justru mengetatkan diam-diam |
| dulu lolos → tetap lolos | garis dasar |

**FOLLOW-UP PROSPEKTIF KANDIDAT DITOLAK (18 Sep 2026).** Cacat yang membuat §3.1 tidak bisa disimpulkan —
kolektor berhenti memotret token yang sudah ditolak — ditutup di jalur produksi, bukan sekadar dicatat:

- `daftarTokenTindakLanjut()` (`observasiLedger.ts`) mengembalikan token kandidat shadow yang horizonnya
  **belum lewat, termasuk yang berstatus `ditolak`**, dan `refreshPanasTick()` (`mesin/pengamatan.ts`) tetap
  memotretnya (batas 60 token/tick supaya beban umpan terkendali). Kandidat ditolak dan diterima karena itu
  memakai **cadence dan horizon yang sama**.
- Keputusan "kandidat ini diikuti" **deterministik dari hash `chain|ca`** dan diambil **sejak keputusan**
  (`ikutSampling()`, `FOLLOWUP_P = 1` untuk sekarang), lalu disimpan apa adanya di `observasi_ledger.sampling_p`
  / `sampling_diikuti`. Tidak ada pemilihan sesudah outcome terlihat; kalau `p` nanti diturunkan karena beban,
  itu **versi baru** dan baris lama tetap membawa `p` lamanya.
- Horizon `BG` tetap 48 jam. Astra benar bahwa 48 jam **menjawab pertanyaan 48 jam**, bukan Day Phase 7 hari;
  keduanya tidak boleh disambung sebagai satu eksperimen.
- Perubahan bundle dari **gerbang** menjadi **skor** tetap berstatus **hipotesis versi baru** (`BUNDLE-SKOR-1`),
  belum disahkan oleh retro yang missing-nya besar.

Metrik per kelompok: `n`, bundle median, jumlah `≥2×` (MFE ≥ 100 %, **diagnostik**), `rug` (MAE ≤ −90 %),
`net_usd` pada horizon beku, serta `pending` (censoring, **bukan kalah**) dan `tak_terukur`.

---

## 5. Kondisi membatalkan (ditulis SEBELUM hasil)

Perubahan ini **dibatalkan atau dikecilkan** — dan itu berarti **versi baru `BUNDLE-SKOR-2`, bukan edit di
tempat** — bila salah satu terjadi pada baris `BG` yang matang **sesudah 18 Sep 02:00 WIB**:

1. **Rug lebih sering.** Kelompok "dulu TOLAK → KINI LOLOS" mencatat rug (MAE ≤ −90 %) **≥ 1,5×** kelompok
   "dulu lolos → tetap lolos", dengan **n ≥ 40** baris matang di kelompok baru. → kembalikan gerbang keras di
   ambang 40 %.
2. **Tidak ada nilai.** `net_usd` kelompok "dulu TOLAK → KINI LOLOS" **negatif** dengan **n ≥ 60** matang,
   sementara kelompok garis dasar tidak negatif. → kembalikan gerbang keras.
3. **Pita atas terbukti.** Pita ≥ 68 % mencapai **n ≥ 40** dengan rug ≥ 35 %. → gerbang keras **hanya**
   untuk ≥ 68 %, pita 40–68 % tetap skor.
4. **Banjir kartu.** Kartu per jam naik > 2× rata-rata 7 hari sebelum pembekuan karena token bundled.
   → naikkan penalti skor sampai kuota kembali normal (mengubah **bobot**, bukan mengembalikan gerbang).
5. **Pemilik menolaknya.** Perintah pemilik mengalahkan semua angka di atas.

Yang **tidak** dianggap membatalkan: satu token bundled yang rug (anekdot), baris `pending` yang belum
matang, dan `unpriced`/`no_fill` (itu kehilangan data, bukan kekalahan).

---

## 6. Catatan operasional

- Nilai ambang hidup di **satu tempat**: `AMBANG_BUNDLE` (`bundleSkor.ts`) dan didaftarkan identik di
  `ATURAN_BEKU`. Uji `uji-bundle-skor.ts` membandingkan hash keduanya, jadi pergeseran diam-diam langsung
  gagal; kalau tetap digeser tanpa menaikkan versi, `versiEfektif()` memberi label `+drift` pada baris hasil.
- `bundlerRate` yang **tidak diketahui** tetap tidak diketahui: tanpa label, tanpa penalti, tanpa baris `BG`.
- Modul `bundleSkor.ts` murni (tanpa DB/jaringan/config) — pembacaan peluncur hitam dilakukan di gerbang dan
  dibungkus `try/catch`: kegagalan DB berarti "belum", bukan "tolak".
