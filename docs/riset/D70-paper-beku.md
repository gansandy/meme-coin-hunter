# Paper conv_d70 — aturan DIBEKUKAN 24 Sep 2026 ±04:17 WIB (sebelum data prospektif)

## Hipotesis (eksplorasi — banyak kombinasi diuji, jadi BUKAN bukti)
Token Solana yang dibeli **KOL ke-2 berbeda ≤ 24 jam** sesudah KOL pertama sering dipompa lalu jatuh dalam. Membeli **sesudah
koreksi dalam** unggul dibanding beli saat sinyal. Backtest paling konservatif (masuk & keluar di CLOSE lilin 15 mnt, slip 2 %,
puncak hanya dari lilin sebelumnya, biaya Jupiter `(x·0,9875²·5 − 0,004)/5 − 1`):

| sumber | n | dip70/tp1,5 avg | tanpa-2 | menang | paruh 1 / 2 |
|---|---|---|---|---|---|
| alert copyfomo 3–23 Sep, semua MC | 148 | +31 % | +25 % | 72 % | +34 / +26 |
| alert copyfomo, MC ≥ $200k | 106 | +31 % | +28 % | 76 % | +39 / +17 |
| on-chain 38 wallet KOL copyfomo 60 hari, MC ≥ $200k | 140 | +25 % | +18 % | 70 % | +13 / +40 |
| on-chain, MC < $200k | 56 | +5 % | −6 % | 55 % | +10 / −5 |
| pembanding: beli LANGSUNG saat sinyal (copyfomo ≥ $200k, 2×) | 108 | +3 % | +1 % | 51 % | — |
| pembanding: 1 KOL saja + dip70/tp1,5 (on-chain ≥ $200k) | 64 | −8 % | −12 % | 53 % | — |
Kelemahan yang diketahui: tetangga dip60/80 & tp2 pada on-chain paruh pertama (sebelum 3 Sep) negatif; lilin 15 mnt (bukan detik);
jendela data 7 hari dari sinyal; banyak pengujian → risiko hasil memilih. Karena itu hanya evaluasi prospektif yang dinilai.

## Aturan beku (`src2/belajar/dipKonfluensi.ts`, `ATURAN_D70`)
- Pemicu: alert beli copyfomo Solana; handle ini beli pertamanya di token itu; ia handle BERBEDA ke-2 (urut beli pertama) dan
  ≤ 24 j sesudah beli pertama handle pertama (riwayat 14 hari). Buang CA berawalan `Xs` (saham tertokenisasi) & MC > $50 jt.
- Pantau lilin GMGN 15 mnt yang sudah TUTUP sejak sinyal + 120 dtk. Puncak = high tertinggi lilin SEBELUM lilin pemicu.
- Masuk: close ≤ 30 % puncak → harga = close × 1,02 (+ quote Jupiter $5 dicatat sebagai bukti).
- Keluar: close ≥ 1,5 × masuk → close × 0,98; atau close terakhir saat sinyal berumur 7 hari. Tanpa SL. Belum masuk dalam 7 hari = kedaluwarsa.
- Rekening: $50 awal, $5/posisi, maks 10 aktif, berhenti buka bila ekuitas ≤ $25 (nilai bersih biaya GMGN konservatif; laporan
  akhir juga dengan biaya Jupiter). Status: pantau / aktif / tutup / kedaluwarsa / tidak_terisi.
- Uji: `src2/alat/uji-dip-kertas.ts` (10 assertion).

## Jadwal (sama dengan conv_f)
Penerimaan data 72 jam → 27 Sep; prospektif 14 hari → 11 Okt; pematangan 7 hari → 18 Okt; evaluasi sekali di akhir.
Laporan wajib: per MC (≥/< $200k), no-fill, kedaluwarsa, rugi terburuk, tanpa pemenang terbesar, drawdown rekening.
Tidak ada live dari hasil ini tanpa keputusan pemilik.

## Arm kedua `conv_s50` — DIBEKUKAN 24 Sep ±04:22 WIB (sebelum data prospektif, migrasi 124)
Kekokohan D70 diuji di Robinhood (alert copyfomo, n170): dip70/TP1,5 −2 % (dip80 +12 %) → angka patokan puncak rapuh antar-chain.
Patokan HARGA SINYAL lebih kokoh di tiga sumber (biaya Jupiter/RH ±2 %/leg): masuk saat close 15m ≤ 50 % close lilin pertama ≥ sinyal+120 dtk,
jual close ≥ 1,5×, 7 hari, tanpa SL — copyfomo SOL n136 **+31 %** (tanpa-2 +28, menang 75 %); on-chain KOL ≥$200k n137 **+23 %** (+18);
Robinhood n167 **+8 %** (+5). Pemicu, rekening terpisah ($50/$5/10 slot/−$25), jadwal & laporan sama dengan conv_d70.
Kode: `ATURAN_S50`, `langkahS50` (uji 13/13). Kedua arm berbagi sinyal (satu baris per arm per token).

## VERSI 2 — 24 Sep 04:28 WIB (arahan Astra jawaban/20260924-0420; masih dalam masa penerimaan data, belum ada sinyal tercatat)
1. **Arm kontrol `k15`**: masuk LANGSUNG pada sinyal konfluensi yang sama (close lilin pertama ≥ sinyal+120 dtk ×1,02), TP 1,5×/7 hari/biaya/rekening sama.
   Backtest (isi di OPEN lilin berikutnya): kontrol copyfomo SOL −11 %, on-chain ≥$200k −12 %, RH −10 % vs S50 +31/+22/+9 %, D70 +31/+25/−2 %.
2. **Fill berbasis quote**: keputusan tetap dari close lilin 15 mnt; harga simulasi = quote Jupiter PERTAMA saat diproses (beli $5 →
   `q_harga_masuk`, token mentah disimpan; keluar = quote jual token itu → `q_harga_keluar`). Quote jual gagal = posisi TIDAK TERBUKTI bisa
   dieksekusi (`q_gagal`), dilaporkan terpisah — tidak diasumsikan cair di close terakhir. Hasil utama evaluasi = berbasis quote;
   berbasis close = sekunder.
3. **Identitas aset**: prefix `Xs` DIHAPUS; kecualikan bila tag Jupiter memuat xstocks/stocks/rwa/stablecoin atau MC sinyal (MC alert) > $50 jt —
   baris tetap dicatat berstatus `dikecualikan` + alasan.
4. Batas waktu: tidak ada entry sesudah sinyal+7 hari; posisi aktif diselesaikan pada lilin pertama sesudah batas (atau saat tidak ada lilin) dengan quote jual.
5. Sinyal KOL lanjutan tidak mereset puncak/jam (UNIQUE arm+chain+CA). Tidak ada penambahan grid selama evaluasi.
Uji: `uji-dip-kertas.ts` 15/15; smoke quote ALLINU putaran $5 0,97 %.

## Catatan 04:33 — populasi GMGN tidak mengulang
Wallet KOL papan GMGN (86, 30 hari): S50 n527 0 %, D70 −5 %, kontrol −15 % → keunggulan relatif ±15 poin ada, untung absolut tidak.
Efek absolut hanya pada KOL copyfomo (pemicu arm prospektif).

## Catatan 04:35 — BSC
copyfomo BSC n60: S50 +10 %, D70 −2 %, kontrol −18 %. Urutan S50 > D70 > kontrol konsisten di 5 populasi.

## Koreksi implementasi 04:43 — resolusi lilin disamakan dengan backtest
Backtest memakai lilin 1 mnt untuk [sinyal−60 dtk, sinyal+1 jam] lalu 15 mnt; implementasi awal memakai 15 mnt sejak awal (patokan S50 &
masuk k15 baru terbentuk 15–30 mnt sesudah sinyal). Diperbaiki sebelum ada baris yang diproses (baris pertama rodotfun belum punya lilin tertutup).

## Eksplorasi 04:47 (tidak mengubah arm) — S50 per waktu masuk & MC sinyal (isi open lilin berikut, biaya Jupiter)
copyfomo SOL: masuk <1 j n53 +26 % · 1–6 j n46 +42 % · 6–24 j n23 +15 % · >24 j n14 +36 %; MC <100k +26 · 100–500k +28 · 0,5–2 jt +30 · ≥2 jt +45.
on-chain KOL: <1 j n89 +12 % · 1–6 j +32 · 6–24 j +30 · >24 j +13; MC <100k n24 **−11 %** · 100–500k +39 · 0,5–2 jt +8 · ≥2 jt +24.
Pemenang kena TP cepat: lama tahan median 1,5–2 j (p75 5–7 j) sesudah masuk.

## VERSI 3 — 24 Sep 04:52 WIB (bug ditemukan saat penerimaan data)
Baris pertama (rodotfun 27XVtv…, sinyal 04:31) diproses v2 pukul 04:49 dalam SATU batch berisi 17 mnt lilin: masuk & keluar ditetapkan dari
lilin yang sudah lewat, quote diambil sesudahnya (harga sudah memantul) → hasil fiktif. Baris itu ditandai `batal_bug` (tidak dihapus).
Perbaikan: fungsi murni BERHENTI pada peristiwa pertama; isi masuk/keluar = quote Jupiter saat diproses (quote beli gagal = tidak_terisi;
quote jual gagal = coba ulang, > 1 jam = dinilai 0 dan dilaporkan); lilin setelah pemicu dalam batch dilewati; job tiap 60 dtk (sebelumnya 5 mnt)
sehingga jeda keputusan ≈ backtest (isi di open lilin 1 mnt berikutnya). Harga lilin pemicu disimpan (`harga_pemicu_masuk/keluar`) sebagai pembanding.
Uji `uji-dip-kertas.ts` 14/14 (termasuk "lilin sesudah pemicu tidak dipakai keluar di batch yang sama").

## VERSI 4 — 24 Sep 04:57 WIB — pra-registrasi endpoint (arahan Astra jawaban/20260924-0430-balasan-d70-v2)
- **Primer (dipilih SEBELUM data prospektif, tidak diganti):** `conv_s50` Solana. **Endpoint primer:** PnL bersih rekening S50 (0, /posisi,
  10 slot, biaya nyata dari quote Jupiter) + drawdown, dan selisih PnL S50 − k15 pada PELUANG YANG SAMA (satu baris per arm per sinyal).
  Keunggulan relatif saja tidak cukup; untung absolut juga dinilai. D70 & semua subgroup (MC, waktu masuk, populasi) = eksploratif.
  Klaim konfirmatori >1 arm/endpoint memakai koreksi Holm; ketidakpastian dengan bootstrap blok per hari/token (pasangan antar-arm dijaga).
  14 hari bisa kurang → dilaporkan "belum konklusif" bila demikian.
- **TP 1,5× = PEMICU HARGA** (close lilin ≥ 1,5 × harga isi quote), bukan jaminan hasil bersih; hasil yang dilaporkan = quote jual nyata.
- **Cap waktu:** lilin_masuk_ts/lilin_keluar_ts (buka lilin pemicu; tutup = +60/900 dtk), masuk_ts/keluar_ts (keputusan), q_masuk_pada/q_keluar_pada
  (quote diterima), dicatat_pada (baris sinyal), tag_jupiter + tag_pada (tag saat sinyal, tidak diubah surut).
- **Quote jual gagal** → posisi tetap terbuka (dicoba ulang); > 1 jam → status `tak_cair` bernilai 0 (bukan tutup normal).
- **Rekening stres:** posisi tanpa harga segar (> 6 j tanpa lilin, atau menunggu quote jual) dinilai 0 untuk syarat buka posisi baru; ringkasan
  menampilkan ekuitas biasa & stres. Kas idle tetap bagian portofolio (bukan trade 0).
- Fixture: `uji-dip-kertas-tick.ts` 9/9 (quote beli gagal, berhenti di pemicu, lilin belum tutup, quote jual gagal → tak_cair, 7 hari, slot penuh);
  `uji-dip-kertas.ts` 14/14.
- **Koreksi narasi:** periode 25 Agu–8 Sep on-chain S50 −2 % vs k15 −1 % → selisih **−1 poin** (bukan "sama"). n antar-arm berbeda (mis. 527 vs 672)
  → selisih rata-rata trade terisi bukan estimasi bersih manfaat menunggu; evaluasi prospektif memakai per-peluang.
- Penerimaan data 72 jam dimulai ulang dari v4 (04:57 24 Sep → 27 Sep 04:57); data v2/v3 sebelumnya tidak dicampur sebagai prospektif.

## VERSI 5 — 24 Sep 05:03 WIB (koreksi Astra lewat pemilik)
- Quote jual gagal ≠ tutup: posisi tetap BELUM TERSELESAIKAN (`aktif` + keluar_ts + q_gagal), `harga_keluar` tetap NULL, dicoba ulang tiap tick;
  7 hari tanpa rute jual → `belum_selesai` (final, dilaporkan terpisah, tetap di penyebut & memakai slot). Status `tak_cair`/nilai 0 v4 DIHAPUS.
  Nilai 0 hanya dipakai di valuasi STRES (skenario rugi penuh), bukan dianggap penjualan.
- Label ringkasan "terbukti bisa dieksekusi" diganti "quote masuk & keluar tersedia (quote ≠ bukti transaksi)".
- Fixture `uji-dip-kertas-tick.ts` 11/11 (tambah: >1 jam tetap terbuka tanpa harga 0; quote muncul kemudian → tutup; 7 hari → belum_selesai).

## Eksplorasi 05:10 — support 50–60 % & Fibonacci (permintaan pemilik; tidak mengubah arm)
Dasar Fib = low 24 j sebelum sinyal; puncak = high sesudah sinyal (lilin sebelumnya); isi open lilin berikut ×1,02; TP close ≥ 1,5× (biaya Jupiter):
| level beli | tercapai (copyfomo / on-chain) | copyfomo SOL avg/tanpa-2 | on-chain avg/tanpa-2 |
|---|---|---|---|
| puncak −50 % | 100 % / 93 % | +7 / +4 | +5 / 0 |
| puncak −60 % | 99 % / 92 % | +17 / +15 | +11 / +6 |
| fib 0,618 | 100 % / 99 % | +18 / +16 | +12 / +6 |
| fib 0,64 | 100 % / 99 % | +18 / +15 | +11 / +5 |
| fib 0,786 | 99 % / 96 % | +25 / +23 | +11 / +8 |
| puncak −70 % (D70) | 98 % / 92 % | +31 / +25 | +19 / +13 |
Zona 50–60 %/fib 0,618 hampir selalu tercapai tetapi lebih dangkal → hasil lebih kecil; TP "kembali ke fib 0,382" lebih buruk dari 1,5×.
Banyak token lahir < 24 j sebelum sinyal → low ≈ 0 → level Fib ≈ % dari puncak.
Kartu Conviction pemicu konfluensi kini memuat baris "Level tunggu S50" (info, label uji kertas) atas permintaan pemilik.

## Eksplorasi 05:15 — S50 untuk pemicu kartu (KOL ke-2 ≤ 30 mnt) vs 30 mnt–24 j (copyfomo SOL, isi open berikut, biaya Jupiter)
≤ 30 mnt: S50 n77/83 terisi +33 % (tanpa-2 +29, menang 77 %) vs beli langsung −14 %. 30 mnt–24 j: S50 +28 % vs −9 %.
→ baris "Level tunggu S50" di kartu konfluensi (30 mnt) konsisten dengan data lama.

## Luar sampel periode tertua 05:34 (tidak mengubah arm; primer tetap S50 sesuai praregistrasi)
Riwayat GMGN 38 wallet KOL copyfomo 27 Apr–27 Jul (3.941 tx; kaki rute dibuang via kuotasi SOL/WSOL/USDC/USDT + daftar aset rute).
Konfluensi (KOL ke-2 ≤ 24 j) sebelum 25 Jul, isi open lilin berikut, biaya Jupiter:
| arm | n | avg | median | tanpa-2 | menang |
|---|---|---|---|---|---|
| S50 | 23 | **−7 %** | −32 % | −17 % | 48 % |
| D70 | 24 | **+37 %** | +55 % | +23 % | 75 % |
| k15 (langsung) | 29 | +1 % | +45 % | −9 % | 59 % |
Rekap on-chain per periode (S50 / D70 / k15): Apr–Jul −7/+37/+1 · 25 Jul–10 Agu +24/+41/−15 · 10–25 Agu +16/+9/−19 · 25 Agu–8 Sep −2/−1/−1 ·
8–20 Sep +38/+29/−11. D70 positif 4/5 periode, S50 3/5. Sampel kecil; primer tidak diganti (Astra); keduanya dilaporkan di evaluasi.
Validasi sumber harga: lilin GMGN vs trade Bitquery (8DPB5j, 9GyRGm) selisih 0–2,5 % di lilin pemicu & keluar.

## Eksplorasi 05:34 — tiru trader swing (median tahan ≥ 1 j, MC ≥ 00k; 6 wallet, 143 posisi termasuk yang belum dijual)
jeda 0 / 60 / 300 dtk: avg +29/+20/+28 %, median −14/−17/−19 %, tanpa-2 +5/+1/+1 %, menang 27–30 % → untung dari 1–2 runner (lotre), bukan kandidat.

## Eksplorasi 05:36 — kawanan wallet top GMGN (228 sinyal ≥ 2 wallet ≤ 10 mnt) dengan aturan yang sama
S50 n128 −11 % · D70 n128 −6 % · langsung n226 −11 % (≥ $200k: −4/−4/−7). Pola "tunggu jatuh" TIDAK berlaku di sini;
positif hanya pada konfluensi KOL copyfomo (KOL manusia berpengikut). Dugaan mekanisme (belum terbukti): arus pengikut masuk lalu keluar → pantulan.

## Eksplorasi 05:39 — konfluensi pengguna Fomo (degentape, ≥ $200k, sinyal 22–23 Sep, horizon terpotong 1–2 hari)
S50 n71 +5 % (tanpa-2 +2, menang 51 %) · D70 n56 +14 % (+8, 59 %) · langsung n140 −19 % (−21, 29 %). $200k–2 jt: +8 / +15 / −17; ≥ $2 jt: −9 / +4 / −24.
Rekap populasi (menunggu − langsung): copyfomo SOL +42, on-chain KOL +34, BSC +28, RH +19, degentape +24…+33, GMGN-KOL +15, kawanan wallet top 0…+5.
Pola relatif konsisten; untung absolut hanya populasi KOL/pengguna Fomo; D70 ≥ S50 di 3 dari 5 populasi (primer tetap S50).

## Eksplorasi 05:41 — simulasi rekening kronologis ($50, $5/posisi, 10 slot, berhenti bila ekuitas ≤ $25; biaya Jupiter; posisi terbuka dinilai di modal)
| sumber | arm | posisi | terlewat (slot/kas) | rekening akhir | max drawdown (realisasi) |
|---|---|---|---|---|---|
| copyfomo SOL 3–23 Sep | S50 | 84 | 52 | $160 | 20 % |
| | D70 | 71 | 77 | $131 | 21 % |
| | k15 | 44 | 107 | $46 | 54 % |
| on-chain KOL 25 Jul–20 Sep | S50 | 154 | 38 | $242 | 20 % |
| | D70 | 148 | 48 | $214 | 31 % |
| | k15 | 40 | 174 | $8 | 88 % |
Slot terkunci oleh posisi tanpa SL (sampai 7 hari) → banyak sinyal terlewat; kapasitas modal ikut menentukan hasil. Drawdown realisasi
meremehkan drawdown mark-to-market (posisi terbuka dinilai di modal).

## Eksplorasi 05:43 — mekanisme S50: status jual 2 KOL pertama saat masuk (copyfomo SOL, kausal)
kedua sudah jual n29 +37 % (menang 79 %) · satu sudah jual n67 +23 % (70 %) · belum ada jual n40 +38 % (80 %) → pantulan tidak bergantung
pada KOL masih memegang. (Pecahan "total KOL ≥ 4 → +61 %" memakai jumlah KOL yang baru diketahui belakangan = LOOK-AHEAD, tidak boleh dipakai.)
Versi kausal (05:44): jumlah KOL yang SUDAH beli saat masuk S50 — 2 KOL n98 +31 % · 3 KOL n27 +29 % · ≥ 4 KOL n11 +33 % → tidak berbeda;
angka "≥ 4 KOL +61 %" sepenuhnya artefak look-ahead.
Eksplorasi 05:45 — ciri kausal saat masuk S50: jatuh ≤ 0,6× dalam 15 mnt terakhir → copyfomo +29 % vs on-chain +11 % (tanpa-2 0); aktivitas ramai
30 mnt pra-masuk sedikit lebih buruk (cf +25 vs +33; oc +12 vs +25). Lemah & tidak konsisten → tidak ada penyaring baru.

## Skrip evaluasi praspesifikasi (05:46, sebelum data prospektif)
`src2/alat/evaluasi-dip-kertas.ts`: status lengkap per arm, hasil per trade (biasa & stres), rugi terburuk, tanpa quote jual, subgroup MC,
selisih S50 − k15 per peluang (kas idle = 0) + bootstrap blok harian 2000× (benih 7), label SEMENTARA sebelum 18 Okt. Rekening & drawdown: /ujikertas.
