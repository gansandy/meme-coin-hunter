# Support 1H untuk token muda: kartu conviction Solana (25 Sep 2026)

Ditulis 25 Sep 2026 21:35 WIB. Ini riset di laptop saja: tanpa ssh, tanpa commit, dan tanpa perubahan pada config maupun src2. Skrip lama `support-zona-bt/` tidak diubah.

**Pertanyaan (dipra-registrasi):** apakah membaca support di timeframe 1H untuk token muda memberi titik masuk yang lebih baik?

## Jawaban singkat

1. **1H tidak menyelesaikan masalah token muda.**
   - 108 dari 194 kartu hanya punya ≤ 4 lilin 1H yang sudah tutup sebelum kartu, dan 45 kartu tidak punya sama sekali. Tidak satu pun dari 108 kartu itu mendapat zona 1H.
   - Ke-79 kartu yang belum punya lilin 4H tutup juga tetap tanpa zona (0 dari 79). KNOTS, PAID, dan LinkedInu tetap tidak dibeli.
   - Zona 1H ada di 55 kartu. Semua 37 kartu yang punya zona 4H juga punya zona 1H, jadi fallback hanya menambah **18 kartu**, yaitu token berumur ±12–72 jam.
2. **(a1) fallback 4H→1H menaikkan jumlah masuk dari 22 menjadi 36 dari 144 kartu in-sample.** Modal terisi naik dari 14 % menjadi 23 %.
   - Dengan keluar E3, hasilnya **+6,3 %** per modal penuh (CI90 [−1,1; +14,0]), dibanding (a) +1,6 %.
   - Selisih berpasangan a1 − a = +4,7 %, CI90 [−1,3; +10,3]: **tidak signifikan**.
   - Seluruh kenaikannya ada di paruh 1 (+12,1 %). Paruh 2 hanya +0,5 %, dan holdout −1,9 % (holdout belum matang).
3. **Tidak lebih baik dari pembanding.**
   - a1 − b (E3) = −5,7 % [−21,4; +10,8], dan a2 − b = −7,5 % [−22,7; +8,7].
   - a1 − c (E3) = +7,5 % [−9,8; +22,0].
   - Semua selisih ini tidak signifikan. Dengan keluar RES, a1 dan a2 negatif dengan CI90 di bawah 0 (−3,1 % dan −2,1 %).
4. **Subset kartu yang hanya punya zona 1H (16 in-sample, 14 masuk) tampak bagus tetapi tipis.**
   - a1 = a2 + E3 menghasilkan **+42,6 %** (median 0,0 %, tanpa 2 terbaik +20,9 %, CI90 [−7,6; +93,4]). Isinya 6 kartu kena 3× (ditambah NEARKAT yang hanya terisi 10 %), 7 kartu rugi 48–93 %, dan 2 kartu tidak terisi.
   - Selisih dengan (b) = +29,5 % [−7,8; +70,7]: tidak signifikan.
   - Di holdout, subset ini hanya 2 kartu (GHOSTCAT, JIRACHI), dan keduanya rugi (−73,5 %).
5. **Kesimpulan: tidak ada bukti bahwa support 1H memberi masuk yang lebih baik, jadi belum siap live.** Bila pemilik tetap ingin uji $20 "conviction + support", a1+E3 adalah varian support yang paling tidak buruk. Namun varian ini hanya membeli ±1 dari 4 kartu dan edge-nya belum terbukti.

## Tabel utama (hasil bersih per MODAL PENUH per kartu; kartu tanpa masuk = 0)

| masuk | keluar | n masuk (in-s.) | modal terisi /kartu | modal /kartu masuk | in-sample n 144: rata-rata | CI90 | median | tanpa 2 terbaik | paruh 1 (72) | paruh 2 (72) | matang 14 h (80) | HOLDOUT ≥20 Sep (50) *belum matang* |
|---|---|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|---:|
| (a) zona 4H | RES | 22 | 14 % | 92 % | −3,2 % | [−5,0; −1,7] | 0,0 % | −3,6 % | −2,7 % | −3,7 % | −2,4 % | −2,4 % (6 masuk) |
| (a) zona 4H | E3 | 22 | 14 % | 89 % | +1,6 % | [−4,9; +7,0] | 0,0 % | −1,1 % | +3,0 % | +0,2 % | +5,6 % | +1,0 % (6) |
| **(a1) 4H→1H** | RES | 36 | 23 % | 93 % | −3,1 % | [−5,3; −1,1] | 0,0 % | −4,1 % | −0,3 % | −6,0 % | −0,7 % | −4,1 % (8) |
| **(a1) 4H→1H** | **E3** | 36 | 23 % | 91 % | **+6,3 %** | [−1,1; +14,0] | 0,0 % | +3,7 % | +12,1 % | +0,5 % | +12,8 % | −1,9 % (8) |
| (a2) zona 1H | RES | 35 | 23 % | 95 % | −2,1 % | [−4,3; −0,4] | 0,0 % | −3,2 % | +1,0 % | −5,1 % | +0,3 % | −3,0 % (8) |
| (a2) zona 1H | E3 | 35 | 22 % | 89 % | +4,5 % | [−2,6; +11,6] | 0,0 % | +1,9 % | +9,5 % | −0,4 % | +8,7 % | −1,8 % (8) |
| (b) persen 1/0,7/0,5 | RES | 144 | 88 % | 88 % | +17,5 % | [−16,8; +52,1] | −42,1 % | −13,7 % | +24,2 % | +10,7 % | +19,2 % | −12,0 % |
| (b) persen | E3 | 144 | 79 % | 79 % | +12,0 % | [−4,7; +27,4] | −10,8 % | +9,4 % | +16,6 % | +7,4 % | +11,8 % | −2,9 % |
| (c) penuh | RES | 144 | 100 % | 100 % | +142,1 % | [−22,4; +389,2] | −68,9 % | −21,4 % | +238,0 % | +46,1 % | +212,1 % | −35,5 % |
| (c) penuh | E3 | 144 | 100 % | 100 % | −1,2 % | [−16,8; +16,4] | −81,4 % | −6,2 % | +17,5 % | −19,9 % | +15,0 % | +13,9 % |

Catatan tabel:
- **Kontrol:** baris (a), (b), dan (c) identik dengan `support-zona-bt/data/hasil.json`. Dari 1164 nilai yang dicek, 0 berbeda.
- **Konsistensi a1:** per kartu, a1 = a untuk kartu yang punya zona 4H, dan a1 = a2 untuk kartu lainnya (0 beda).
- **Hasil per modal terpakai (in-sample):**

  | Varian | RES | E3 |
  |---|---:|---:|
  | a1 | −13,6 % | +27,9 % |
  | a2 | −8,9 % | +21,0 % |
  | a | −22,8 % | +11,7 % |

- **Matang 14 h:** CI90 a1+E3 [+1,5; +24,4] tidak mencakup 0. Namun ini satu irisan dari banyak irisan, jadi **tidak dijadikan dasar keputusan**.

### Selisih berpasangan (kartu yang sama, CI90 bootstrap per kartu)

| selisih | in-sample RES | in-sample E3 | holdout RES | holdout E3 |
|---|---|---|---|---|
| a1 − b | −20,6 % [−55,7; +13,3] | −5,7 % [−21,4; +10,8] | +7,9 % [−27,1; +38,0] | +1,0 % [−22,0; +24,1] |
| a1 − c | −145,2 % [−393,3; +19,1] | +7,5 % [−9,8; +22,0] | +31,4 % [+7,9; +53,2] | −15,8 % [−62,0; +27,4] |
| a2 − b | −19,5 % [−54,5; +14,1] | −7,5 % [−22,7; +8,7] | +9,0 % [−26,0; +39,0] | +1,1 % [−21,9; +24,1] |
| a1 − a *(tambahan, efek fallback)* | +0,1 % [−1,6; +1,5] | +4,7 % [−1,3; +10,3] | −1,7 % [−3,8; 0,0] | −2,9 % [−6,8; 0,0] |

Satu-satunya CI yang tidak mencakup 0 adalah a1 − c RES di holdout. Itu terjadi karena (c)+RES jatuh −35,5 % di holdout yang belum matang, bukan karena a1 bagus: a1 sendiri −4,1 %.

### Subset: kartu yang HANYA punya zona 1H (tanpa zona 4H)

Di subset ini (a) tidak masuk, dan a1 = a2.

| subset | masuk | E3 | RES |
|---|---|---:|---:|
| in-sample n 16 (14 masuk, modal terisi 82 %) | a1 = a2 | **+42,6 %** [−7,6; +93,4], median 0,0 %, tanpa 2 terbaik +20,9 % | +0,5 % [−13,2; +16,4] |
| | (b) persen | +13,1 % | +13,4 % |
| | (c) penuh | +19,2 % | +24,0 % |
| | a1 − b | +29,5 % [−7,8; +70,7] | −12,9 % [−42,6; +14,2] |
| | a1 − c | +23,4 % [−33,2; +82,1] | −23,5 % [−87,7; +26,7] |
| holdout n 2 (belum matang) | a1 = a2 / b / c | −73,5 % / −65,7 % / −82,1 % | −42,5 % / −65,7 % / −82,1 % |

**Cakupan zona menurut umur token** (jumlah lilin 1H yang tutup sebelum kartu):

| lilin 1H sebelum kartu | kartu | punya zona 1H | punya zona 4H |
|---|---:|---:|---:|
| 0 | 45 | 0 | 0 |
| 1–4 | 63 | 0 | 0 |
| 5–11 | 11 | 1 | 0 |
| 12–23 | 9 | 5 | 1 |
| 24–71 | 20 | 11 | 4 |
| ≥ 72 | 46 | 38 | 32 |

Alasan kartu tanpa zona 1H (139 kartu):
- 45: belum ada lilin tutup;
- 48: belum ada titik swing;
- 24: support ada tetapi kekuatannya < 2;
- 20: support kuat hanya ada lebih dalam dari 0,4×;
- 2: harga di bawah semua zona.

Kedalaman level zona 1H (median, × harga kartu): terdekat 0,69, tengah 0,61, terdalam 0,50.

## Cara kerja

**Data baru.** Data lama `lilin.json` hanya berisi lilin 1H mulai kartu − 1 jam, dan **tidak ada satu pun lilin 1H yang tutup sebelum kartu**. Tanpa data tambahan, zona 1H tidak bisa dihitung.
- `tarik-1h-pra.ts` menarik lilin GMGN 1H **dari laptop** (25 Sep 21:19–21:31 WIB, jeda 1,1 detik) untuk 198 token. Rentangnya dari open lilin 4H pertama di data lama sampai waktu kartu, sehingga jendela sejarahnya sama dengan zona 4H. **Ini pilihan saya.**
- Cek skala: pada 193 kartu, lilin jam kartu dari tarikan baru sama dengan data lama (0 beda > 2 %).
- Cek cakupan: tiap satu dari 7583 lilin 4H pra-kartu punya ≥ 1 lilin 1H.

**Zona 1H.** Dihitung dengan `zonaSr()` pada lilin 1H yang **sudah tutup** sebelum kartu (t + 1 j ≤ kartu). Parameternya persis parameter 4H: kekuatan ≥ 2, batas atas ≤ 0,97 × harga, ≥ 0,4 × harga, dan ≤ 3 zona terkuat. Limit dipasang di batas atas zona dan berlaku 7 hari.
- Porsinya 10/20/70. Bila hanya ada 2 zona porsinya 30/70, dan bila 1 zona 100, sama dengan (a).
- Lilin eksekusi dan harga kartu tetap memakai data lama, jadi (a), (b), dan (c) identik dengan skrip lama.

**Keluar RES** dihitung ulang tiap tutup lilin pada timeframe zona masuk:
- 4H untuk (a), (b), dan (c);
- 1H untuk (a2);
- untuk (a1), 4H bila kartu masuk lewat zona 4H dan 1H bila lewat zona 1H.

Aturan "zona terpakai aktif lagi sesudah tutup ≤ 0,8 × level" juga dicek pada tutup lilin timeframe itu. **Ini pilihan saya:** mesinnya satu, hanya timeframe-nya yang diganti.

**E3, biaya, horizon 14 hari, dan token mati** sama persis dengan skrip lama. Acuan waktunya 25 Sep 20:55 WIB (`ACUAN_MS=1790344500000`), sama dengan skrip lama.

**Tambahan informatif (bukan varian baru):**
- selisih a1 − a, untuk mengukur efek fallback;
- selisih a2 − c di `data/ringkasan.md`.

## Keterbatasan

1. **Sampel kecil.** Fallback hanya menambah 14 kartu yang masuk di in-sample, dan subset "hanya 1H" berisi 16 kartu. Tidak ada selisih yang signifikan terhadap (a), (b), atau (c).
2. **Kenaikan a1 tidak stabil.** Kenaikannya ada di paruh 1 dan hilang di paruh 2 (+0,5 %) serta di holdout (−1,9 %, 8 masuk).
3. **Holdout belum matang** (umur median 2,5 hari). Holdout belum bisa menguatkan atau menolak apa pun.
4. **Lilin 1H pra-kartu ditarik sesudah kejadian.** Data GMGN historis sama seperti lilin 4H lama. Revisi lilin oleh GMGN tidak bisa dicek.
5. **Urutan harga di dalam satu jam tidak diketahui**, karena eksekusi memakai lilin 1H. Keluar RES 1H juga memasang ulang order tiap jam, jadi lebih sensitif terhadap urutan ini dibanding 4H.
6. **Banyak irisan dilaporkan** (7 kelompok × 10 baris). Satu CI yang kebetulan tidak mencakup 0 (matang a1+E3) tidak boleh dipakai untuk memilih.
7. **Batasan dari riset lama tetap berlaku:** saringan GMGN, `/mute`, dan cache tolak produksi tidak direplikasi, dan level yang ditulis manusia tidak diuji.

## Berkas

| Berkas | Isi |
|---|---|
| `tarik-1h-pra.ts` | Tarik lilin GMGN 1H pra-kartu (laptop), memakai `fetchKlineOpenRentang` dari src2 tanpa mengubahnya |
| `bt-support-zona-1h.ts` | Simulasi: `npx tsx docs/riset/skrip/support-zona-1h-bt/bt-support-zona-1h.ts`. Salinan mesin skrip lama, dengan deret zona keluar sebagai parameter, plus cek kontrol |
| `data/lilin1h-pra.json` | Lilin 1H pra-kartu (198 token) |
| `data/hasil.json` | `kontrol`, `ringkasan` (per kelompok × varian × keluar, termasuk selisih berpasangan dengan CI90), dan `perKartu` |
| `data/ringkasan.md` | Semua tabel lengkap per kelompok |
