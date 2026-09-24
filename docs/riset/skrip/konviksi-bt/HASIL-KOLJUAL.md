# Backtest EXIT "ikut keluar saat KOL pemicu kartu menjual" pada kartu CONVICTION (24 Sep 2026)

Pertanyaan pemilik: pada kartu CONVICTION, apakah keluar mengikuti alert **JUAL** dari KOL yang tadinya ikut memicu/membeli kartu itu mengalahkan exit BASE (TP 3× tanpa stop, exit c persis skrip asli). Dikerjakan di server (`ssh root@100.79.160.47`, DB `/opt/memehunter/data/hunter.db` dibuka `{readonly:true}`), skrip turunan `bt-koljual.cjs` (baca-saja, **tidak mengubah** `bt-conviction.cjs`/`bt-probe.cjs`/`bt-kejar.cjs`), dihapus dari `/tmp` server setelah selesai. Waktu jalan ≈19,7 detik (1 core, jauh di bawah batas 3 menit).

## Bahan skema yang dicek dulu

`kol_alert.arah` hanya berisi dua nilai persis: `beli` (10.847 baris) dan `jual` (10.321 baris) — tidak ada nilai lain. Tidak ada kolom persentase posisi yang dijual; `size_usd` adalah nilai dolar transaksi jual dan `kelipatan` adalah teks "sold at Nx", bukan % dari posisi — karena itu J50 didefinisikan berbasis **jumlah KOL unik yang jual** (bukan $ atau %), sesuai kunci aturan di bawah.

## Aturan DIKUNCI sebelum melihat hasil (tidak diubah setelah lihat angka)

- **BASE**: exit c (TP 3× tanpa stop), **persis** `bt-conviction.cjs`.
- **J1**: seperti BASE, tapi begitu ADA alert jual dari salah satu KOL yang ikut memicu/beli kartu (KOL di `h.kol` dengan `nBeli>0` sebelum kartu, dari `evaluasiPemicu`) **setelah** waktu kartu → jual seluruh sisa posisi di snapshot pertama ≥2 menit setelah alert jual itu (latensi realistis).
- **J50**: jual seluruh sisa hanya bila ≥50% KOL pembeli kartu (kumulatif, KOL unik) sudah mengirim alert jual; dieksekusi di snapshot pertama ≥2 menit setelah alert yang menyebabkan ambang tercapai.
- **JH**: jual SETENGAH sisa posisi pada alert jual KOL pertama (trigger sama seperti J1, eksekusi dgn latensi sama), sisanya lanjut aturan BASE (hasil `xBase` BASE apa adanya — konsisten karena bila TP xBase terjadi, ia terjadi pada/sesudah titik pemicu di cabang ini).
- Untuk ketiga varian J: **TP 3× yang tercapai lebih dulu (ts TP < ts eksekusi jual-KOL) tetap berlaku** dan menutup seluruh posisi di TP → variannya = BASE pada kasus itu ("urut waktu" dijaga eksplisit lewat perbandingan timestamp).
- **Biaya**: model per-transaksi dari `bt-probe.cjs` (diverifikasi setara `FEE(x)` asli untuk 1 beli+1 jual): `FEE_FACTOR=0,9875` haircut/transaksi + `FIXED_PER_TX=0,002`/transaksi. BASE/J1/J50 selalu 2 transaksi (1 beli+1 jual). JH melakukan 3 transaksi (1 beli + 2 jual) saat trigger aktif.

## Data & cakupan

985 kartu (dedup identik `bt-conviction.cjs`) → **953 event** (32 tanpa snapshot harga) → **282 "matang"** (horizon 7 hari penuh) vs 953 "semua" (671 belum matang, exit di harga terakhir tersedia — bias arah tidak pasti, sama seperti `HASIL.md`/`HASIL-PROBE.md`).

**Kartu yang punya ≥1 alert jual dari KOL pembelinya dalam 7 hari, dan median menit kartu→jual pertama:**

| Chain | n dengan alert jual | total kartu | % | median menit ke jual pertama |
|---|---:|---:|---:|---:|
| Solana | 339 | 393 | 86,3% | 100,5 mnt (≈1j41m) |
| Robinhood | 511 | 560 | 91,3% | 80,6 mnt (≈1j21m) |

Mayoritas besar kartu memang diikuti alert jual dari salah satu KOL pembelinya, cukup cepat (median ~1,3–1,7 jam).

## Deskriptif tambahan: harga saat eksekusi jual-KOL vs harga kartu, dan arah sesudahnya

| Chain | rasio harga eksekusi÷harga kartu (median) | Δ 60 mnt sesudah jual (median) | % kasus turun |
|---|---:|---:|---:|
| Solana | 0,996 | −4,05% | 59,2% |
| Robinhood | 0,973 | −1,95% | 59,0% |

Saat KOL pembeli mengirim alert jual, harga rata-rata sudah **mendekati datar** relatif harga kartu (median hampir 1,0×). Sesudahnya harga **sedikit cenderung turun** (median −2% s/d −4%, ~59% kasus turun) — arah benar tapi tipis, bukan sinyal dump besar.

## Hasil per chain — SEMUA event

**Solana (n=393):**

| Varian | PnL bersih total $ | rata-rata % | winrate | tanpa 2 terbaik $ | n terpicu |
|---|---:|---:|---:|---:|---:|
| BASE | **+$186,7** | +9,5% | 33,8% | +$167,4 | 0 |
| J1 | +$71,6 | +3,6% | 30,0% | +$52,3 | 311 |
| J50 | +$97,8 | +5,0% | 30,8% | +$78,5 | 235 |
| JH | +$128,5 | +6,5% | 35,1% | +$109,3 | 311 |

**Robinhood (n=560):**

| Varian | PnL bersih total $ | rata-rata % | winrate | tanpa 2 terbaik $ | n terpicu |
|---|---:|---:|---:|---:|---:|
| BASE | −$246,7 | −8,8% | 29,6% | −$266,0 | 0 |
| J1 | **−$201,8** | −7,2% | 21,3% | −$221,0 | 459 |
| J50 | −$278,8 | −10,0% | 25,5% | −$298,0 | 344 |
| JH | −$225,2 | −8,0% | 27,9% | −$244,4 | 459 |

## Hasil per chain — HANYA MATANG (horizon 7 hari penuh)

**Solana (n=104):**

| Varian | PnL bersih total $ | rata-rata % | winrate | tanpa 2 terbaik $ | n terpicu |
|---|---:|---:|---:|---:|---:|
| BASE | **+$381,7** | +73,4% | 65,4% | +$362,4 | 0 |
| J1 | +$149,5 | +28,8% | 50,0% | +$130,3 | 89 |
| J50 | +$222,9 | +42,9% | 55,8% | +$203,7 | 52 |
| JH | +$265,4 | +51,0% | 66,3% | +$246,2 | 89 |

**Robinhood (n=178):**

| Varian | PnL bersih total $ | rata-rata % | winrate | tanpa 2 terbaik $ | n terpicu |
|---|---:|---:|---:|---:|---:|
| BASE | **+$102,4** | +11,5% | 42,1% | +$83,1 | 0 |
| J1 | +$4,1 | +0,5% | 16,3% | −$15,1 | 160 |
| J50 | −$1,7 | −0,2% | 30,9% | −$21,0 | 119 |
| JH | +$52,9 | +5,9% | 38,8% | +$33,7 | 160 |

**Pada subset "matang" (yang paling bisa dipercaya karena horizon 7 hari selesai), BASE menang telak di KEDUA chain, di semua ukuran (PnL $, rata-rata %, winrate).** JH (jual separuh) selalu di antara BASE dan J1 seperti diharapkan dari desain blend, tapi tak pernah menyalip BASE.

## Split waktu: 3–13 Sep vs 14–24 Sep (dataset "semua", exit c TP 3×)

**Solana:**

| Paruh | n | totalUSD BASE | totalUSD J1 | totalUSD J50 | totalUSD JH |
|---|---:|---:|---:|---:|---:|
| 3–13 Sep | 194 | +$151,7 | +$101,3 | +$123,7 | +$126,2 |
| 14–24 Sep | 199 | +$35,0 | **−$29,7** | −$25,9 | +$2,3 |

**Robinhood:**

| Paruh | n | totalUSD BASE | totalUSD J1 | totalUSD J50 | totalUSD JH |
|---|---:|---:|---:|---:|---:|
| 3–13 Sep | 373 | −$182,2 | −$118,7 | −$191,0 | −$151,0 |
| 14–24 Sep | 187 | −$64,5 | −$83,1 | −$87,8 | −$74,1 |

Solana: J1/J50 berbalik dari untung tipis di paruh pertama menjadi rugi di paruh kedua — tidak stabil. Robinhood: J1 lebih baik dari BASE di paruh pertama tapi lebih buruk di paruh kedua — juga tidak konsisten arahnya.

## Bootstrap per hari (1000×), CI90% selisih varian − BASE, per chain (dataset "semua")

| Chain | Selisih | n hari | Titik (pp) | CI90% |
|---|---|---:|---:|---|
| Solana | J1−BASE | 22 | −5,9 | [−16,1, +4,2] — mencakup nol |
| Solana | J50−BASE | 22 | −4,5 | [−12,9, +3,1] — mencakup nol |
| Robinhood | J1−BASE | 22 | +1,6 | [−6,5, +8,1] — mencakup nol |
| Robinhood | J50−BASE | 22 | −1,1 | [−6,3, +3,4] — mencakup nol |

**Tidak ada satu pun selisih yang signifikan secara statistik pada CI90%** — seluruh interval mencakup nol, di kedua chain, untuk J1 maupun J50.

## Kesimpulan jujur

1. **Tidak ada bukti bahwa keluar mengikuti alert jual KOL pemicu (J1/J50/JH) mengalahkan BASE (TP 3× tanpa stop).** Pada subset "matang" (paling dipercaya), BASE menang telak di kedua chain, semua ukuran. Pada dataset "semua", Robinhood J1 sedikit di atas BASE secara $ (−$201,8 vs −$246,7) tapi bootstrap menunjukkan selisih ini **tidak signifikan** (CI90% mencakup nol) — dan Solana J1/J50 malah lebih buruk.
2. **JH (jual separuh, sisanya lanjut BASE) konsisten berada di antara J1 dan BASE**, sesuai desain blend, tapi tidak pernah menyalip BASE murni pada subset matang di kedua chain — memotong separuh posisi saat KOL jual justru memotong upside yang lebih sering terealisasi daripada downside yang dihindari.
3. **86–91% kartu memang diikuti alert jual dari salah satu KOL pembelinya dalam 7 hari**, cukup cepat (median 80–100 menit) — sinyal ini SERING muncul, tapi harga saat alert jual median sudah mendekati harga kartu (rasio 0,97–1,0×) dan penurunan sesudahnya tipis (median −2% s/d −4%, hanya ~59% kasus benar-benar turun) — bukan sinyal dump besar yang layak dijadikan exit tunggal.
4. **Ketidakstabilan lintas waktu** (Solana J1/J50 untung tipis di 3–13 Sep lalu rugi di 14–24 Sep; Robinhood J1 unggul di paruh pertama tapi kalah di paruh kedua) menambah alasan untuk tidak memakai aturan ini sebagaimana adanya — polanya tidak konsisten, bukan hanya tidak signifikan.
5. **n terpicu tinggi** (J1/JH terpicu di 79–82% event yang punya jual dalam horizon path; J50 di ~50–67% event tsb) menunjukkan aturan ini AKTIF pada mayoritas kartu, jadi hasil di atas bukan artefak sampel kecil yang jarang terpicu.

## Keterbatasan

1. Semua keterbatasan metodologi `bt-conviction.cjs` berlaku (saringan GMGN diabaikan, bias "belum matang" pada dataset "semua", harga polling ≈1×/menit bukan tick-by-tick — lihat `HASIL.md`).
2. n split-waktu × chain untuk sebagian sel berkisar 187–373 (cukup untuk pola arah, bukan presisi tinggi); subset matang per paruh waktu tidak dipecah lagi (n sudah kecil di level matang: 104/178).
3. Bootstrap CI90% hanya dihitung untuk J1−BASE dan J50−BASE (sesuai permintaan); JH−BASE tidak diuji signifikansinya secara formal, hanya dibandingkan titik estimasi.
4. JH memakai kombinasi harga dua leg jual (separuh di eksekusi jual-KOL, separuh di harga akhir BASE) sebagai satu definisi blend yang wajar tapi bukan satu-satunya cara mendefinisikan "jual separuh lalu lanjut BASE" — mis. separuh sisa bisa juga diberi horizon TP 3× yang dihitung ulang dari titik potong (bukan hasil BASE utuh); tidak dicoba karena aturan sudah dikunci sebelum lihat hasil.
5. Latensi eksekusi tetap flat 2 menit untuk semua kasus (J1/J50/JH) — tidak memodelkan variasi latensi nyata scraping alert atau kepadatan snapshot per token.
6. Model biaya per-transaksi adalah **generalisasi yang diturunkan** dari formula asli (diverifikasi aljabar match persis untuk kasus 1 beli+1 jual di `bt-probe.cjs`), bukan model biaya yang divalidasi terpisah untuk 3-transaksi (JH) — asumsi biaya tetap $0,002/transaksi & haircut 0,9875/transaksi bersifat linear-sederhana.
7. "Deskriptif harga saat jual / Δ60 menit" dihitung dari eksekusi jual-KOL pertama saja (dasar trigger J1/JH), bukan dipecah lagi per subset matang/split waktu.

## Berkas

- Skrip turunan (baca-saja, dihapus dari server setelah selesai): `docs/riset/skrip/konviksi-bt/bt-koljual.cjs`
- Output mentah lengkap: `docs/riset/skrip/konviksi-bt/bt-koljual-out.json`
- Skrip & hasil asli (tidak diubah): `docs/riset/skrip/konviksi-bt/bt-conviction.cjs`, `docs/riset/skrip/konviksi-bt/HASIL.md`, `docs/riset/skrip/konviksi-bt/bt-probe.cjs`, `docs/riset/skrip/konviksi-bt/HASIL-PROBE.md`, `docs/riset/skrip/konviksi-bt/bt-kejar.cjs`, `docs/riset/skrip/konviksi-bt/HASIL-KEJAR.md`
