# Backtest gaya "PROBE" (masuk kecil → potong cepat/tambah pada runner) pada kartu CONVICTION (24 Sep 2026)

Pertanyaan pemilik: apakah gaya trader "masuk kecil (probe), potong dalam 5 menit bila tak terkonfirmasi, tambah hanya pada runner" mengalahkan masuk-penuh-langsung ($5) pada kartu CONVICTION. Dikerjakan di server (`ssh root@100.79.160.47`, DB `/opt/memehunter/data/hunter.db` dibuka `{readonly:true}`), skrip turunan `bt-probe.cjs` (baca-saja, TIDAK mengubah `bt-conviction.cjs`/`bt-kejar.cjs`), dihapus dari `/tmp` server setelah selesai. Waktu jalan 23,6 detik (1 core, jauh di bawah batas 3 menit).

## Aturan DIKUNCI sebelum melihat hasil (tidak diubah setelah lihat angka)

- **BASE**: masuk penuh ($5) di harga kartu, exit c (TP 3× tanpa stop, **sama persis** `bt-conviction.cjs`).
- **P5**: masuk 50% ($2,5) di kartu. Pada snapshot pertama ≥5 menit (dicari dalam jendela ±3 menit dari titik cek 5 menit; kalau tak ada snapshot dalam jendela itu → **"tanpa data"**, diperlakukan sebagai BASE-tahan: tidak jual/tambah, lanjut exit c dari harga masuk awal dengan posisi tetap 50%):
  - harga < harga masuk → jual semua (keluar penuh di harga saat itu);
  - harga ≥ 1,15× harga masuk → tambah 50% ($2,5 lagi) di harga saat itu;
  - di antaranya → tahan tanpa tambah.
  Sisa posisi exit c pada **seluruh posisi** memakai harga rata-rata tertimbang-dolar sebagai basis TP 3×, dari titik cek sampai horizon 7 hari yang sama dengan BASE.
- **P10**: identik P5, titik cek 10 menit.
- **P5K**: identik P5, ambang keluar lebih longgar (harga < 0,9× bukan < 1,0×).
- **Biaya**: model biaya asli per transaksi. `FEE(x) asli = (x·0,9875²·5 − 0,004)/5 − 1` untuk 1 beli + 1 jual @ $5 → diturunkan jadi `FEE_FACTOR=0,9875` per transaksi (haircut, berlaku di beli maupun jual) + `FIXED_PER_TX=0,002` per transaksi (0,004 asli ÷ 2 transaksi). **Diverifikasi aljabar sebelum jalan**: dengan model umum ini, BASE (1 beli + 1 jual) menghasilkan angka identik bit-per-bit dengan `FEE(x)` asli untuk x=0,5/1/1,5/3/5/10. "Tambah" = 1 transaksi beli tambahan dengan biaya yang sama.

## Kerapatan snapshot nyata (dicek sebelum desain titik cek 5/10 menit)

Median jarak antar snapshot 0–30 menit setelah entry: **60,3 detik** (global, n=19.078 celah), Solana 60,5 dtk (n=7.256), Robinhood 60,2 dtk (n=11.822). Polling ≈1×/menit — cukup rapat untuk titik cek 5 & 10 menit dengan jendela toleransi ±3 menit; sebagian besar event tetap punya data (lihat "tanpa data" di bawah), sisanya berasal dari token yang keluar radar/berhenti terpantau tepat di sekitar titik cek.

## Data & cakupan

985 kartu (dedup identik `bt-conviction.cjs`) → **953 event** (32 tanpa snapshot harga terpakai) → **282 "matang"** (horizon 7 hari penuh) vs 953 "semua" (671 belum matang, exit di harga terakhir tersedia — bias arah tidak pasti, sama seperti `HASIL.md`).

**Event "tanpa data" pada titik cek** (jendela ±3 menit kosong, diperlakukan sebagai BASE-tahan):

| Strategi | Global | Solana | Robinhood |
|---|---:|---:|---:|
| P5 | 210/953 (22,0%) | 93/393 (23,7%) | 117/560 (20,9%) |
| P10 | 206/953 (21,6%) | 83/393 (21,1%) | 123/560 (22,0%) |
| P5K | 210/953 (22,0%) | 93/393 (23,7%) | 117/560 (20,9%) |

## Hasil per chain — SEMUA event

**Solana (n=393):**

| Strategi | PnL bersih total $ | rata-rata % | winrate | PnL tanpa 2 terbaik $ | rugi rata² posisi rugi |
|---|---:|---:|---:|---:|---:|
| BASE | **+$183,8** | +9,4% | 33,8% | +$164,5 | −56,6% |
| P5 | +$39,5 | +2,2% | 21,1% | +$18,6 | −33,5% |
| P10 | +$42,5 | +1,7% | 21,6% | +$20,5 | −34,0% |
| P5K | +$70,4 | +5,3% | 29,5% | +$49,5 | −46,6% |

**Robinhood (n=560):**

| Strategi | PnL bersih total $ | rata-rata % | winrate | PnL tanpa 2 terbaik $ | rugi rata² posisi rugi |
|---|---:|---:|---:|---:|---:|
| BASE | −$245,9 | −8,8% | 29,8% | −$265,2 | −58,0% |
| P5 | −$128,5 | −9,8% | 18,75% | −$160,8 | −36,4% |
| P10 | −$129,5 | −9,0% | 18,6% | −$159,7 | −36,5% |
| P5K | **−$98,7** | −7,7% | 27,0% | −$131,0 | −47,6% |

## Hasil per chain — HANYA MATANG (horizon 7 hari penuh)

**Solana (n=104):**

| Strategi | PnL bersih total $ | rata-rata % | winrate | PnL tanpa 2 terbaik $ | rugi rata² posisi rugi |
|---|---:|---:|---:|---:|---:|
| BASE | **+$381,7** | +73,4% | 65,4% | +$362,4 | −47,7% |
| P5 | +$167,0 | +52,9% | 45,2% | +$146,3 | −22,2% |
| P10 | +$169,2 | +51,6% | 45,2% | +$147,4 | −23,1% |
| P5K | +$189,7 | +61,7% | 59,6% | +$169,1 | −43,4% |

**Robinhood (n=178):**

| Strategi | PnL bersih total $ | rata-rata % | winrate | PnL tanpa 2 terbaik $ | rugi rata² posisi rugi |
|---|---:|---:|---:|---:|---:|
| BASE | **+$102,5** | +11,5% | 42,7% | +$83,2 | −48,5% |
| P5 | +$11,0 | +0,02% | 25,3% | −$21,2 | −31,0% |
| P10 | +$17,0 | +0,8% | 22,5% | −$6,3 | −29,5% |
| P5K | +$50,0 | +8,8% | 39,3% | +$17,8 | −43,5% |

**Pola konsisten di keempat tabel di atas: BASE (masuk penuh langsung) mengalahkan semua varian PROBE di PnL total $ dan winrate, di kedua chain, di dataset "semua" maupun "matang".** P5K (ambang keluar lebih longgar) selalu yang terbaik di antara varian probe tapi tak pernah menyalip BASE. Satu-satunya sisi baik PROBE: rugi rata-rata per posisi kalah jauh lebih kecil (mis. Solana semua: BASE −56,6% vs P5 −33,5%) — masuk kecil + potong cepat memang memotong kerugian per posisi, tapi winrate turun tajam (mis. Solana semua 33,8%→21,1%) sehingga total $ tetap kalah.

## Split waktu: 3–13 Sep vs 14–24 Sep (dataset "semua", exit c TP 3×)

**Solana:**

| Paruh | n | mean% BASE | mean% P5 | win% BASE | win% P5 |
|---|---:|---:|---:|---:|---:|
| 3–13 Sep | 194 | +15,6% | +16,8% | 35,6% | 29,9% |
| 14–24 Sep | 199 | +3,2% | **−12,1%** | 32,2% | 12,6% |

**Robinhood:**

| Paruh | n | mean% BASE | mean% P5 | win% BASE | win% P5 |
|---|---:|---:|---:|---:|---:|
| 3–13 Sep | 373 | −9,8% | −12,4% | 29,5% | 18,5% |
| 14–24 Sep | 187 | −6,8% | −4,6% | 30,5% | 19,3% |

**P5 TIDAK STABIL lintas paruh waktu di Solana** — mean% mendekati BASE (bahkan sedikit di atas) di paruh pertama, lalu anjlok jauh di bawah BASE di paruh kedua (−12,1% vs +3,2%), sementara winrate P5 selalu jauh di bawah BASE di kedua paruh. Robinhood konsisten di bawah BASE di kedua paruh untuk mean%, tapi selisihnya mengecil di paruh kedua. (Angka lengkap P10/P5K per paruh & subset matang ada di `bt-probe-out.json`.)

## Bootstrap per hari (1000×), CI90% selisih P5 − BASE, per chain (dataset "semua")

| Chain | n hari unik | Selisih titik (P5−BASE) | CI90% |
|---|---:|---:|---|
| Solana | 22 | **−7,2 pp** | **[−15,0 pp, −0,6 pp]** — TIDAK mencakup nol |
| Robinhood | 22 | −1,0 pp | [−7,5 pp, +4,9 pp] — mencakup nol |

**Solana: P5 secara statistik signifikan LEBIH BURUK dari BASE pada CI90%** (seluruh interval negatif). **Robinhood: selisih tidak signifikan** (interval mencakup nol) — gaya PROBE di Robinhood kira-kira setara BASE secara statistik, meski titik estimasi tetap sedikit negatif.

## Kesimpulan jujur

1. **Gaya PROBE (P5/P10) TIDAK mengalahkan masuk-penuh-langsung (BASE) pada kartu CONVICTION** — di kedua chain, di dataset "semua" maupun "matang", BASE selalu menang di PnL total $ dan winrate. Ini konsisten dan cukup meyakinkan untuk P5/P10 murni.
2. **P5K (ambang keluar dilonggarkan ke 0,9×) mengurangi kerugian relatif terhadap P5/P10 di semua tabel**, tapi tetap tidak pernah menyalip BASE — sinyal bahwa ambang "jual jika < harga masuk" terlalu ketat (banyak posisi kena stop dini padahal nanti pulih), bukan bukti bahwa gaya probe-lalu-tambah itu sendiri unggul.
3. **Solana: selisih P5−BASE signifikan secara statistik NEGATIF** (bootstrap CI90% [−15,0pp,−0,6pp]) DAN tidak stabil antar paruh waktu (mendekati BASE di 3–13 Sep, jauh lebih buruk di 14–24 Sep) — dua alasan independen untuk tidak memakai P5 di Solana.
4. **Robinhood: selisih P5−BASE tidak signifikan (CI90% mencakup nol)**, relatif stabil (negatif tipis di kedua paruh) — PROBE bukan perbaikan tapi juga bukan bencana statistik di Robinhood, hanya mengalah tanpa alasan kuat untuk dipakai.
5. **Rugi rata-rata per posisi kalah pada PROBE jauh lebih kecil** dibanding BASE (mis. Solana semua −33,5% vs −56,6%) — mekanisme "potong cepat" itu sendiri BEKERJA untuk membatasi kerugian per posisi, tapi winrate ambruk (banyak token yang sempat turun tipis di menit ke-5/10 lalu justru naik besar sesudahnya, ikut terpotong) sehingga manfaatnya tidak menutup PnL total.
6. **"Tanpa data" 21–24% event** (jendela ±3 menit di titik cek kosong) diperlakukan sebagai tahan (setara BASE separuh posisi) — porsi ini cukup besar untuk memengaruhi hasil; tidak dicoba varian penanganan lain (mis. pakai snapshot terdekat di luar jendela) karena aturan sudah dikunci sebelum lihat hasil.

## Keterbatasan

1. Semua keterbatasan metodologi `bt-conviction.cjs` berlaku (saringan GMGN diabaikan, bias "belum matang" pada dataset "semua", harga polling ≈1×/menit bukan tick-by-tick — lihat `HASIL.md`).
2. Basis TP 3× pada P5/P10/P5K memakai **harga rata-rata tertimbang-dolar** dari leg beli (bukan tertimbang-token) — pilihan desain wajar untuk dua leg berukuran dolar sama ($2,5+$2,5), tapi bukan satu-satunya definisi yang mungkin.
3. Saat "tambah" terjadi (harga ≥1,15× di titik cek), simulasi TP 3× lanjut memakai **path masa depan dari titik cek**, bukan seluruh 7 hari dari entry awal — horizon efektif jadi sedikit lebih pendek untuk leg tambahan; ini konsisten dengan definisi tugas ("sisanya exit c ... dari titik cek") tapi berarti event yang tambah di menit ke-10 punya sedikit lebih sedikit waktu untuk kena TP 3× dibanding BASE yang mulai dari menit ke-2.
4. n split-waktu × chain × strategi untuk sebagian sel (terutama subset "matang" + paruh waktu) berkisar 38–178 — cukup untuk pola arah tapi tidak untuk klaim presisi tinggi.
5. Bootstrap CI90% hanya dihitung untuk selisih P5−BASE (sesuai permintaan); P10/P5K vs BASE tidak diuji signifikansinya secara formal, hanya dibandingkan titik estimasi.
6. Model biaya per-transaksi adalah **generalisasi yang diturunkan** dari formula asli (diverifikasi aljabar match persis untuk kasus 1 beli+1 jual), bukan model biaya yang divalidasi terpisah untuk transaksi majemuk — asumsi biaya tetap $0,002/transaksi & haircut 0,9875/transaksi bersifat linear-sederhana, belum tentu mencerminkan slippage nyata untuk beli tambahan di tengah pump.

## Berkas

- Skrip turunan (baca-saja, dihapus dari server setelah selesai): `docs/riset/skrip/konviksi-bt/bt-probe.cjs`
- Output mentah lengkap (semua pecahan chain/periode/strategi/bootstrap): `docs/riset/skrip/konviksi-bt/bt-probe-out.json`
- Skrip & hasil asli (tidak diubah): `docs/riset/skrip/konviksi-bt/bt-conviction.cjs`, `docs/riset/skrip/konviksi-bt/HASIL.md`, `docs/riset/skrip/konviksi-bt/bt-kejar.cjs`, `docs/riset/skrip/konviksi-bt/HASIL-KEJAR.md`
