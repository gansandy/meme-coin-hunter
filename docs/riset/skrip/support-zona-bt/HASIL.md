# Masuk di zona SUPPORT 4H vs level persen vs beli penuh: kartu conviction Solana (25 Sep 2026)

Ditulis 25 Sep 2026 21:16 WIB. Ini riset saja: tidak ada commit, deploy, perubahan config, atau tulis DB, dan src2 tidak diubah.
Server hanya dipakai untuk dua hal:
- membaca DB secara readonly (`ekspor-kartu.cjs`, 3,6 detik);
- menarik lilin GMGN (`tarik-lilin.ts.txt`, 198 token, ±17 menit, jeda 1,1 detik, `nice 15`, dijalankan sesudah tarikan agen lain selesai).

Skrip dan data sementara di server sudah dihapus. Angka lengkap ada di `data/ringkasan.md`, dan hasil per kartu di `data/hasil.json`.

## Jawaban singkat

1. **Aturan "tanpa zona = tidak masuk" mematikan hampir semua kartu.** 157 dari 194 kartu (81 %) tidak punya zona support 4H di bawah harga kartu: 116 dari 144 di in-sample dan 41 dari 50 di holdout. Penyebabnya, token kartu conviction masih sangat muda. Median lilin 4H yang sudah tutup sebelum kartu hanya **1** (p75 15), jadi grafik 4H-nya belum ada. Rincian alasannya:
   - 79 kartu: belum ada lilin 4H yang tutup;
   - 37 kartu: belum ada titik swing;
   - 26 kartu: support di bawah harga ada, tetapi kekuatannya < 2;
   - 13 kartu: support kuat hanya ada lebih dalam dari 0,4×;
   - 2 kartu: harga berada di bawah semua zona.

   Runner terbesar (KNOTS 181×, PAID 55×, LinkedInu) semuanya kartu **tanpa zona**, jadi cara (a) tidak pernah membelinya.
2. **Kartu yang punya zona (token lebih tua, 28 in-sample) lemah dengan cara masuk apa pun.** Hasil per modal penuh:

   | Masuk | Keluar E3 | Keluar RES |
   |---|---:|---:|
   | zona | +8,2 % (median −1,4 %, CI90 [−20; +40], 22 masuk) | −16,4 % |
   | persen | −6,0 % | −12,0 % |
   | penuh | −11,4 % | −28,8 % |

   Zona − persen (E3, kartu yang sama) = +14,2 %, CI90 [−3,0; +33,9]: **tidak signifikan**. Di holdout (9 kartu, umur 1,3 hari) selisihnya +0,3 %.
3. **Keluar (i), jual 25 % di tiap resistance dengan bag inti 44 %, tidak lebih baik dari E3.**
   - Mediannya lebih buruk dan "tanpa 2 terbaik" lebih buruk untuk semua cara masuk.
   - Rata-ratanya kadang lebih tinggi hanya karena bag inti menahan KNOTS dan PAID. Penuh+RES +142 % turun menjadi **−21,4 %** tanpa 2 terbaik.
   - Di holdout, RES lebih buruk dari E3 untuk semua cara masuk.
4. **Tidak ada varian yang siap live.** Level persen lama (b)+E3 adalah yang terbaik di in-sample (+12,0 %, median −10,8 %) dan positif di kedua paruh. Namun hasilnya negatif di holdout (−2,9 %, belum matang), dan level 0,7×/0,5× tetap karangan. Hasil ini tidak membenarkan level itu. Hasil ini hanya menunjukkan bahwa pengganti "zona 4H" seperti yang diminta sebagian besar akan diam di kas.

## Tabel utama (hasil bersih per MODAL PENUH per kartu; kartu tanpa masuk = 0)

| masuk | keluar | in-sample n 144: rata-rata | median | tanpa 2 terbaik | matang 14 h (n 80) | paruh 1 4–11 Sep (72) | paruh 2 11–19 Sep (72) | HOLDOUT ≥20 Sep (50, umur median 2,5 h) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| (a) zona | (i) RES | −3,2 % | 0,0 % | −3,6 % | −2,4 % | −2,7 % | −3,7 % | −2,4 % |
| (a) zona | (ii) E3 | +1,6 % | 0,0 % | −1,1 % | +5,6 % | +3,0 % | +0,2 % | +1,0 % |
| (b) persen 1/0,7/0,5 | (i) RES | +17,5 % | −42,1 % | −13,7 % | +19,2 % | +24,2 % | +10,7 % | −12,0 % |
| (b) persen | (ii) E3 | +12,0 % | −10,8 % | +9,4 % | +11,8 % | +16,6 % | +7,4 % | −2,9 % |
| (c) penuh di harga kartu | (i) RES | +142,1 % | −68,9 % | −21,4 % | +212,1 % | +238,0 % | +46,1 % | −35,5 % |
| (c) penuh | (ii) E3 | −1,2 % | −81,4 % | −6,2 % | +15,0 % | +17,5 % | −19,9 % | +13,9 % |

Catatan tabel:
- **(a) zona in-sample:** masuk hanya 22 dari 144 kartu. Rata-rata modal terisi 14 % dari modal penuh (72 % pada kartu yang punya zona). Hasil per modal terpakai: RES −22,8 %, E3 +11,7 %.
- **Median (a) = 0** karena sebagian besar kartu tidak masuk.
- **CI90** (bootstrap per kartu) untuk semua baris in-sample mencakup 0, kecuali zona RES yang negatif: [−5,0; −1,7].
- **Kedalaman level zona** (median, × harga kartu): terdekat 0,78, tengah 0,61, terdalam 0,52. Angkanya mirip 0,7/0,5, tetapi level terdekat berada di bawah harga kartu, bukan di harga kartu. Rata-rata 1,36 level terisi per kartu yang punya zona; 6 dari 28 tidak terisi sama sekali dalam 7 hari.

Subset kartu TANPA zona (116 in-sample):
- persen+E3 +16,3 %, CI90 [−1,5; +34,1];
- penuh+RES +183 % (tanpa 2 terbaik −19,6 %);
- penuh+E3 +1,3 %.

Edge kecil yang pernah terlihat pada conviction (T1/E3) berasal dari token muda ini, yaitu token yang tidak punya support 4H.

## Sensitivitas (dipilih sebelum melihat hasil; tidak dipakai untuk memilih)

- **(a') kekuatan zona ≥ 1** (bawaan `supportDiBawah`): kartu tanpa zona hanya turun dari 157 ke 152. Hasil in-sample: E3 +4,0 % dan RES −2,4 %. Kesimpulannya sama.
- **(i') RES+**, hanya menjual di resistance ≥ 1,25 × modal rata-rata (parameter lama sim-sr-swing): hasilnya ≈ RES atau lebih buruk (zona −3,7 %, persen +17,8 %, penuh +140,4 %).

## Cara kerja (supaya bisa diperiksa)

**Kartu.** Generator disalin persis dari `gabungan-bt/bt-gabungan.cjs`, yang terbukti identik dengan produksi (40/40, VERIFIKASI-MAJU-25SEP.md). Hasilnya 425 kejadian kartu Solana. Satu posisi per token diambil dari kartu **pertama**, sama seperti live (198 token). 4 token dibuang karena harga snapshot tidak berada di rentang lilin GMGN jam kartu (TULIP, BAG, SCRIBE, BLUF), jadi yang dinilai 194.

Saringan GMGN, `/mute`, dan cache tolak produksi tidak direplikasi, sama seperti backtest sebelumnya.

**Harga kartu**, berurutan:
1. snapshot ≤ 10 menit sesudah kartu (147 kartu);
2. snapshot ≤ 10 menit sebelum kartu (4 kartu);
3. open lilin 1H pertama sesudah kartu (43 kartu).

**Masuk.** Porsi 10/20/70 berurutan dari level terdekat ke terdalam.
- (a) Zona dihitung dengan `zonaSr()` hanya dari lilin 4H yang **sudah tutup** saat kartu. Dipilih ≤ 3 support terkuat dengan parameter BAKU `sr-swing/sim-sr-swing.ts` (tidak diubah): kekuatan ≥ 2, batas atas zona ≤ 0,97 × harga, dan ≥ 0,4 × harga. Limit beli dipasang di batas atas zona.
  - Bila hanya ada 2 zona, porsinya 30/70; bila 1 zona, 100. Porsi zona yang tidak ada digabung ke level terdekat. **Ini pilihan saya**, karena spesifikasi tidak mengatur kasus kurang dari 3 zona.
- (b) 10 % langsung di harga kartu, 20 % di 0,7×, 70 % di 0,5×.
- (c) 100 % di harga kartu.
- Limit berlaku 7 hari (`berlakuHari: 7` di hook live), lalu batal bila posisi sudah dijual habis.

**Keluar.**
- (i) Pada tiap tutup 4H, zona dihitung ulang dari lilin 4H ≤ saat itu. Order jual dipasang di batas bawah tiap resistance dengan kekuatan ≥ 2 di atas harga acuan. Tiap zona yang disentuh menjual 25 % dari sisa, tetapi sisa tidak boleh turun di bawah 44 % dari puncak jumlah token. Zona yang sudah dipakai baru aktif lagi sesudah ada tutup 4H ≤ 0,8 × level.
- (ii) Jual semua di 3 × rata-rata modal.
- Horizon 14 hari. Sisa dinilai di close lilin 1H terakhir. Token yang mati (lilin terakhir > 24 jam sebelum akhir dan harga < 5 % modal) dinilai 0.

**Eksekusi.**
- Memakai lilin 1H GMGN, mulai dari lilin pertama yang dibuka ≥ waktu kartu. Sisa jam kartu dilewati untuk limit.
- Urutan dalam lilin: beli dulu ("low dulu"). Beli terisi di min(open, level).
- Di lilin yang ada pembelian tidak ada penjualan. Jual terisi di max(open, level).

**Biaya.** 3 % × modal yang masuk, ditambah 1 % × nilai tiap kaki jual. Penilaian sisa di akhir horizon dihitung sebagai satu kaki.

**Holdout.** Kartu sejak 20 Sep 00:00 WIB tidak dipakai untuk memilih apa pun. Umur median holdout 2,5 hari, dan untuk subset berzona 1,3 hari. **Holdout belum matang dan belum bisa menguatkan atau menolak apa pun.**

## Keterbatasan

1. Ukuran sampel kecil: hanya 22 kartu in-sample yang masuk lewat zona. Selisih zona vs persen tidak signifikan di subset mana pun.
2. Hanya 80 dari 144 kartu in-sample yang matang 14 hari. Sisanya dinilai di lilin terakhir (25 Sep ±20:55 WIB).
3. Lilin 1H membuat urutan intrajam tidak diketahui. Melewati sisa jam kartu sedikit merugikan tangga (a)/(b) dibanding (c).
4. Pembagian porsi untuk kartu dengan kurang dari 3 zona (30/70, 100) adalah pilihan saya. Kartu 1 zona berarti 100 % di satu level.
5. **Level yang ditulis manusia** ("atau di level yang ditulis manusianya") tidak diuji, karena tidak ada data level tertulis untuk kartu conviction.
6. Rata-rata hasil RES sangat bergantung pada 2 token (KNOTS dan PAID). Lihat kolom "tanpa 2 terbaik".

## Berkas

| Berkas | Isi |
|---|---|
| `ekspor-kartu.cjs` | Generator kartu (salinan bt-gabungan) + snapshot harga, DB readonly (server) |
| `tarik-lilin.ts.txt` | Tarik lilin GMGN 4H/1H (server, disalin sementara ke `src2/zz-szbt-lilin.ts`, sudah dihapus) |
| `bt-support-zona.ts` | Simulasi (laptop): `ACUAN_MS=<ms> npx tsx docs/riset/skrip/support-zona-bt/bt-support-zona.ts`; mengimpor `src2/belajar/zonaSr.ts` tanpa mengubahnya |
| `data/kartu.json`, `data/lilin.json` | Data mentah (198 token) |
| `data/hasil.json`, `data/ringkasan.md` | Hasil per kartu dan semua tabel, termasuk subset dan selisih berpasangan dengan CI90 |

## Tambahan 25 Sep 21:58 WIB: aturan jual yang DIPASANG di live TJ, diuji persis (RESLIVE)

Varian keluar `resLive` ditambahkan ke `bt-support-zona.ts` dan dijalankan ulang dengan `ACUAN_MS` yang sama (20:55 WIB). Angka varian lain tidak berubah sama sekali. Aturan `resLive` sama dengan `src2/dagang/liveTj.ts` sesudah perbaikan review:
- jual hanya di resistance di atas close 4H, kekuatan ≥ 2;
- `lo` harus > modal rata-rata × 1;
- zona yang bertumpang dengan level masuk posisi itu (pita ±2 %) tidak dijual;
- tiap zona hanya sekali per posisi;
- potongan dijual hanya bila untung bersihnya > 0 menurut model biaya backtest ini (live memakai gas nyata).

| Kelompok | zona + RESLIVE (per modal penuh) | zona + E3 | Keterangan |
|---|---:|---:|---|
| In-sample, semua 144 kartu | **−3,7 %**, CI90 [−7,0; −0,8] | +1,6 % | per modal terpakai: RESLIVE −26,0 %, E3 +11,7 % |
| In-sample, hanya 28 kartu yang punya zona | **−18,8 %**, CI90 [−32,2; −4,6] | +8,2 % | |
| Holdout, 50 kartu | **−3,4 %**, CI90 [−6,3; −1,0] | +1,0 % | |
| Masuk penuh + RESLIVE, in-sample | +131,3 % | | median −80,7 %; tanpa 2 terbaik −22,7 % |
| Masuk penuh + RESLIVE, holdout | −35,9 %, CI90 [−58,8; −12,5] | +13,9 % | |

Kesimpulan: aturan yang dipasang tidak lebih baik dari RES, dan kalah dari E3 dengan CI negatif, baik di in-sample maupun holdout. Syarat tambahan (di atas rata-rata, bukan level tangga, untung bersih) tidak mengubah hasil itu.

Cara menjalankan tanpa menimpa `data/`: `SZBT_OUT=<folder> ACUAN_MS=1790344500000 npx tsx docs/riset/skrip/support-zona-bt/bt-support-zona.ts`.
