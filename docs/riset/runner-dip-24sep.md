# RUNNER-DIP — beli kepanikan jual token yang pernah ≥ $1 jt (24 Sep 2026, 08:30–08:45 WIB)

## Pertanyaan
Pola eksploratif yang paling menjanjikan sejauh ini = "tunggu turun dulu" (S50 konfluensi) — TIDAK konsisten positif di semua data
(koreksi Astra 24 Sep: periode tua n23 −7 %, −17 % tanpa-2; GMGN ≈ 0). Guide @spyzer juga menyarankan coin di
drawdown 70–90 % selama perhatian/komunitas masih ada. Apakah "beli sesudah jatuh dalam" berlaku umum untuk token yang PERNAH mendapat
perhatian besar, dan apakah syarat "pernah besar" itu yang penting?

## Data (tanpa look-ahead)
- Semesta RUNNER: token Solana di `buku_call` (semua call yang direkam bot, 3–24 Sep) yang di-call pertama kali di MC teks $1–20 jt,
  call pertama ≥ 7 hari lalu (176) → umur token ≤ 30 hari saat call (GMGN `creation_timestamp`) → **112 token**. Keanggotaan ditentukan
  saat call (MC di pesan), bukan dari hasil.
- Semesta PEMBANDING: token yang di-call di MC $200K–$1 jt dan TIDAK PERNAH di-call ≥ $1 jt, sampel acak 150 → umur ≤ 30 hari → 113.
- Harga: lilin 15 mnt GMGN dari 3 hari sebelum call sampai +10 hari. Biaya Jupiter `(x·0,9875²·5 − 0,004)/5 − 1`.
- Konservatif: masuk & keluar pada HARGA TUTUP lilin (bukan sumbu), masuk = close × 1,02, keluar = close × 0,98; token yang berhenti
  diperdagangkan > 24 jam sebelum akhir jendela dinilai 0; puncak berjalan hanya dari lilin sebelum lilin keputusan.

## Hasil utama (puncak dihitung SEJAK call, jual tutup ≥ 1,5×, maks 7 hari, tanpa SL)
| aturan | RUNNER | PEMBANDING |
|---|---|---|
| masuk langsung saat call (kontrol) | −2 % (paruh 1 +14 / paruh 2 −19) | — |
| tunggu tutup ≤ 50 % puncak | +16 % | −21 % |
| tunggu tutup ≤ 30 % puncak (r70) | **+21 %** (tanpa-2 +14, menang 68 %, n104) | 0 % |
| tunggu tutup ≤ 20 % puncak (r80) | **+26 %** (tanpa-2 +20, menang 74 %, n93) | +13 % (tanpa-2 +4) |
Variasi puncak termasuk 3 hari pra-call: r80 jual 1,5× +35 %, jual 2× +33 %; kedua paruh waktu positif (+35/+35).
Latensi: jeda masuk 1 jam → r80 jual 2× +30 %; 4 jam → +18 %; 12 jam → +2 % (pantulan terjadi cepat sesudah kepanikan).
Pecahan "jumlah caller" DIBUANG (dihitung dengan call sesudah masuk = look-ahead). MC $1–3 jt (n85) +38 %; MC ≥ $3 jt (n10) terlalu kecil.


## KOREKSI 24 Sep 09:00 (tinjauan Astra 08:40) — pembanding lama memakai info masa depan
Pembanding "TIDAK PERNAH di-call ≥ $1 jt" dihitung dengan call SESUDAH sinyal → token yang kelak jadi runner terbuang dari pembanding
→ pembanding tampak jauh lebih buruk. Ulang dengan pembanding AS-OF: token yang call PERTAMA-nya (MC apa pun) jatuh di $200K–$1 jt,
tanpa melihat call sesudahnya (n108–121, umur ≤ 30 hari, puncak sejak call, jual tutup ≥ 1,5×):
| aturan | call pertama ≥ $1 jt | call pertama $200K–$1 jt (as-of) |
|---|---|---|
| ≤ 50 % puncak | +16 % | +7 % |
| ≤ 30 % puncak | +21 % | +22 % (tanpa-2 +19) |
| ≤ 20 % puncak | +26 % | +31 % (tanpa-2 +28, menang 75 %) |
**Klaim "syarat pernah ≥ $1 jt yang penting" DICABUT.** Yang tersisa (in-sample, satu periode): token yang sudah di-call di MC ≥ $200K
memantul sesudah kapitulasi 70–80 %; token mikro ($10–50K: call noid, AWSnum) tidak (−20 … −22 %). Arm r70/r80/rk tetap berjalan
sebagai uji semesta ≥ $1 jt (tidak diubah; perluasan ke ≥ $200K = usulan versi baru ke Astra, bukan sekarang).

## Fibonacci & support (permintaan pemilik; PDF bab 7) — eksploratif, tidak jadi arm
Impuls = swing low sejak call → puncak (≥ +50 %); masuk tutup ≤ retracement f; batal bila tutup < swing low.
| aturan (jual 1,5×) | RUNNER | PEMBANDING |
|---|---|---|
| Fib 0,5 / 0,618 / 0,786 | +1 / +3 / +6 % (tanpa-2 −4 / −2 / +3) | −15 / −15 / −16 % |
| Fib + stop di bawah swing low | −2 … −4 % | −6 … −11 % |
| Retest support (kembali ke harga call sesudah ≥ 2×) | +13 % (tanpa-2 +10, n51) | −10 % |
Kesimpulan: retracement dangkal ala tren sehat hampir tanpa edge pada memecoin; edge ada di kepanikan jual DALAM pada token yang
pernah besar. Retest support positif kecil — dicatat, tidak ditambah (Astra: hentikan grid baru).

## Peringatan jujur
Satu periode (3–17 Sep), banyak variasi diuji (k × TP × jeda) → angka in-sample terlalu optimistis. Mekanisme (mean reversion sesudah
kapitulasi vs seleksi caller) belum terbukti. Hanya data prospektif yang dinilai.

## PRAREGISTRASI paper (dibekukan 24 Sep 08:40 WIB, commit 8c4a902, SEBELUM data prospektif)
- Sinyal: call Solana BARU di `buku_call` dengan MC teks $1–20 jt yang merupakan call ≥ $1 jt PERTAMA token itu; token > 30 hari atau
  tag Jupiter non-meme → `dikecualikan` (tetap di penyebut). Sumber: `catatSinyalRunnerTick` (job dip-kertas, saklar `ujiKertas.runner`).
- Arm (mesin `dip_kertas` yang sama dengan S50/D70; quote Jupiter nyata saat diproses; lilin 1 mnt di jam pertama lalu 15 mnt; lilin
  belum tutup diabaikan; quote jual gagal = belum terselesaikan, bukan nol):
  - **r80 = PRIMER**: tutup ≤ 20 % puncak sejak sinyal+120 dtk → jual tutup ≥ 1,5× harga masuk; 7 hari; tanpa SL.
  - r70 = sekunder (≤ 30 % puncak), rk = KONTROL masuk langsung. Rekening per arm $100, 20 slot, batas rugi $50.
- Endpoint primer: PnL bersih rekening r80 + drawdown, dan selisih r80 − rk per PELUANG yang sama (idle = 0). Ketidakpastian: bootstrap
  blok per hari. Semua status dilaporkan (tidak_terisi, kedaluwarsa, belum_selesai, dikecualikan).
- Jadwal: cek kualitas data 72 jam; nilai sesudah ≥ 30 posisi r80 tertutup ATAU 14 hari sinyal + 7 hari pematangan (mana yang lebih akhir).
  Interval memuat 0 → "belum konklusif". Aturan tidak diubah di tengah jalan; perubahan = versi baru dengan tanggal mulai baru.

## VALIDASI OUT-OF-SAMPLE — PRAREGISTRASI (ditulis 24 Sep 13:16 WIB, SEBELUM data holdout diambil)
Tujuan: menguji aturan yang SUDAH dibekukan (r80 primer, r70 sekunder, rk kontrol) pada call yang TIDAK dipakai saat aturan ditemukan.
- **Periode holdout:** call ≥ $1 jt PERTAMA pada 17 Sep 08:30 – 21 Sep 13:00 WIB (in-sample berakhir 17 Sep 08:30; ≥ 3 hari data sesudah
  call terakhir). Eligibility = persis `catatSinyalRunnerTick`: `buku_call` Solana, `mc_jenis = 'mcap'`, MC teks $1–20 jt, tidak ada call
  ≥ $1 jt sebelumnya untuk CA itu; umur token ≤ 30 hari saat call (GMGN `creation_timestamp`); tag Jupiter xstocks/stocks/rwa/stablecoin
  → dikecualikan (dilaporkan, tetap di penyebut peluang).
- **Mesin:** fungsi produksi `langkahRunner` (commit a9d29f1) tanpa modifikasi, lilin GMGN 15 mnt dari sinyal s.d. sekarang (primer,
  sama dengan studi in-sample); sensitivitas: lilin 1 mnt untuk jam pertama lalu 15 mnt (sama dengan mesin paper).
- **Biaya:** praregistrasi `bersihPraReg` (x·0,9875²·5 − 0,004)/5 − 1; sensitivitas `bersihPaper` (GMGN konservatif).
- **Jendela terpotong:** horizon 7 hari tetapi data berhenti di waktu analisis → posisi yang belum TP dan belum 7 hari = TERBUKA: dinilai
  close terakhir (biasa) dan 0 (stres); token tanpa lilin > 24 jam sebelum akhir data = 0 (sama dengan studi in-sample).
- **Endpoint primer:** (1) rata-rata hasil bersih per posisi r80 (biasa & stres); (2) selisih per PELUANG r80 − rk (idle = 0), bootstrap blok
  per hari sinyal 90 %. **Kriteria "terkonfirmasi"**: (1) > 0 pada valuasi stres DAN batas bawah interval (2) > 0. **"Gagal"**: (1) ≤ 0 pada
  valuasi biasa. Selain itu "belum konklusif". Tidak ada varian lain yang diuji di holdout (bukan grid).
- **Sekunder (dilaporkan, bukan kriteria):** r70; semesta as-of call PERTAMA $200K–$1 jt pada periode yang sama dengan aturan r80 yang sama.
- **Audit:** reimplementasi independen oleh agen terpisah dari data lilin mentah + tinjauan adversarial look-ahead sebelum hasil dipakai.

## VONIS OUT-OF-SAMPLE (24 Sep 13:45 WIB) — **GAGAL** menurut kriteria praregistrasi
Holdout 17 Sep 08:30 – 21 Sep 13:00 WIB, 61 sinyal (15 dikecualikan: 13 umur > 30 hari, 2 tag), lilin GMGN 15 mnt diambil 24 Sep 13:21,
mesin `langkahRunner` a9d29f1, biaya praregistrasi. Skrip `src2/alat/validasi-runner-oos.ts`; data & audit `docs/riset/skrip/oos-runner/`.
| | r80 (primer) | r70 | rk (kontrol) |
|---|---|---|---|
| posisi | 38 (TP 20, terbuka 17, hari7 1) | 41 | 46 |
| rata bersih per posisi (biasa / stres) | **−5,3 % / −18,2 %** | −6,9 % / −20,2 % | −19,1 % / −29,0 % |
| median / menang | +43,9 % / 53 % | | −49,4 % / 43 % |
Per peluang (penyebut 61, dikecualikan = 0): r80 − rk **+11,1 %** [bootstrap blok 5 hari 90 %: 2,6; 21,5], stres +10,6 % [7,4; 14,9].
Kriteria: "gagal" bila (1) ≤ 0 pada valuasi biasa → −5,3 % → **GAGAL**. Sekunder as-of $200K–$1 jt: r80 −0,3 % (stres −10,0 %),
r80 − rk +20,1 % (13 token tumpang tindih dengan semesta runner → bukan konfirmasi independen).
**Audit (workflow 5 agen):** reimplementasi independen dari spesifikasi saja → identik (255 posisi-arm, 0 selisih). Koreksi yang diterapkan:
penyebut per peluang 61 (sebelumnya 46: +14,8 %), median tengah, sensitivitas 1m+15m lama (−1,4 %) adalah artefak jangkar pengambilan lilin 1m
per CA → terkoreksi r80 −5,1 %, r80 − rk +18,4 %. Tidak ada temuan yang menggeser vonis. Ancaman validitas: jendela terpotong (median 128 j;
17 posisi r80 terbuka dinilai close terakhir), 5 hari sinyal, eksekusi = close lilin (bukan quote nyata), urutan id `buku_call` ≠ urutan waktu
pada 2 token (dicek terpisah).
**Makna:** aturan r80 TIDAK terbukti menguntungkan secara absolut di luar sampel; yang bertahan hanya efek relatif ("jangan beli saat call
≥ $1 jt; menunggu kapitulasi merugi lebih kecil"). r80 tidak dipakai untuk uang live dan TIDAK di-tuning ulang. Arm paper r70/r80/rk tetap
berjalan sesuai praregistrasi (data prospektif independen). Laporan pematangan informatif sesudah 28 Sep 13:00 (horizon sinyal holdout
terakhir) — vonis holdout tetap GAGAL apa pun hasilnya.
Cek urutan (13:50): 20/61 sinyal punya call ≥ $1 jt lebih AWAL menurut waktu (1–149 mnt) yang masuk DB belakangan (id lebih besar); pemilihan
menurut id = perilaku produksi (`catatSinyalRunnerTick`) sesuai praregistrasi, jadi dipertahankan; 1 token call paling awalnya < 17 Sep 08:30.
