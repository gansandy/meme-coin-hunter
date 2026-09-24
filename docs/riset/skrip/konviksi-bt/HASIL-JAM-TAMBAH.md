# Backtest lanjutan: pola JAM kartu (WIB) & varian ADD60 (masuk saat ada beli susulan) — 24 Sep 2026

Turunan `bt-conviction.cjs`/`bt-koljual.cjs` (evaluasiPemicu, dedup kartu, harga, `FEE(x)` identik, TIDAK diubah). Skrip baca-saja `bt-jam-tambah.cjs`, dijalankan di server (`ssh root@100.79.160.47`, DB `/opt/memehunter/data/hunter.db` `{readonly:true}`), 1 proses, nice -19, waktu ≈64 detik. File dihapus dari `/tmp` server setelah selesai.

## Aturan DIKUNCI sebelum melihat hasil
- **(a) JAM**: exit c (TP3× tanpa stop, persis `c_tp3_nostop` asli) dikelompokkan per jam kartu **WIB (UTC+7)**, blok4 06-12/12-18/18-24/00-06 dan blok2 21-07 vs 07-21 (uji hipotesis trader BSC: token terbaik muncul jam China 21:00-07:00 WIB). Per chain, semua & matang: n, rata²%, winrate, tanpa-2-terbaik. Bootstrap per **hari WIB** (1000×) CI90% selisih (21-07 − 07-21).
- **(b) ADD60**: masuk hanya bila dalam 60 menit setelah kartu ada alert BELI lagi (dari KOL pembeli kartu atau KOL baru — keduanya sama-sama "beli susulan") pada token yang sama; harga masuk = snapshot pertama ≥2 menit setelah alert itu; exit c dari harga itu, horizon tetap `pada_kartu+7hari`. Kartu tanpa beli susulan = tidak masuk (dihitung). Dibandingkan BASE-semua-kartu, BASE-subset-sama (memisahkan efek seleksi), dan ADD60 (memisahkan efek harga masuk). Per chain, split 3-13 vs 14-24 Sep, bootstrap per hari WIB CI90% (ADD60 − BASE-subset).
- Biaya: `FEE(x)` asli persis (1 beli + 1 jual @$5), BASE maupun ADD60 sama-sama transaksi tunggal.

## Data
987 kartu → 955 event (32 tanpa snapshot) → 283 matang (horizon 7 hari penuh).

## (a) Pola JAM WIB — exit c

**Solana** (n=395 semua / 104 matang total, dipecah per blok):

| Blok | n (semua) | rata² % | winrate | tanpa2 | n (matang) | rata² % | winrate |
|---|---:|---:|---:|---:|---:|---:|---:|
| 06-12 | 118 | −2,1% | 29,7% | −5,4% | 41 | +53,9% | 56,1% |
| 12-18 | 46 | −7,8% | 30,4% | −16,9% | 12 | +36,0% | 66,7% |
| 18-24 | 63 | +16,7% | 39,7% | +10,9% | 12 | +20,8% | 41,7% |
| 00-06 | 168 | +24,3% | 40,5% | +22,2% | 39 | **+121,6%** | 82,1% |

Blok2: **21-07 WIB** n=226 rata² **+26,5%** (matang n=46 **+121,2%**, win 82,6%) vs **07-21 WIB** n=169 rata² **−8,7%** (matang n=58 +35,5%).

**Bootstrap 21-07 − 07-21 (Solana, dataset semua)**: titik **+35,3 pp**, CI90% **[+18,6, +53,8]** — **tidak mencakup nol, signifikan positif.**

**Robinhood** (n=560 semua / 179 matang):

| Blok | n (semua) | rata² % | winrate | n (matang) | rata² % | winrate |
|---|---:|---:|---:|---:|---:|---:|
| 06-12 | 182 | +3,0% | 34,1% | 65 | +18,5% | 49,2% |
| 12-18 | 73 | −17,1% | 20,5% | 15 | −2,0% | 20,0% |
| 18-24 | 109 | −12,7% | 29,4% | 40 | +13,1% | 42,5% |
| 00-06 | 196 | −12,2% | 29,1% | 59 | +6,0% | 40,7% |

Blok2: 21-07 WIB n=310 rata² **−14,7%** (matang n=97 +12,3%) vs 07-21 WIB n=250 rata² **+0,25%** (matang n=82 +10,4%).

**Bootstrap 21-07 − 07-21 (Robinhood, semua)**: titik **−14,9 pp**, CI90% **[−31,5, +6,5]** — **mencakup nol, tidak signifikan** (dan arahnya berlawanan dari hipotesis di dataset "semua"; di "matang" hampir rata, +12,3% vs +10,4%).

**Kesimpulan (a)**: hipotesis "jam China 21-07 WIB lebih baik" **terbukti kuat untuk Solana** (CI90% positif, tidak menyentuh nol, di kedua ukuran semua & matang blok 00-06 mendominasi). **Tidak terbukti untuk Robinhood** — CI90% mencakup nol dan pada dataset "semua" arahnya justru terbalik; hanya pada subset matang kedua blok nyaris sama.

## (b) ADD60 — masuk saat ada beli susulan ≤60 menit

**Solana:**

| Potongan | n | BASE-semua-kartu | BASE-subset-sama | ADD60 |
|---|---:|---:|---:|---:|
| Keseluruhan | 239/395 (152 tanpa susulan, 4 tanpa snapshot) | +11,5% (win 36%) | **+15,9%** (win 38,9%) | +11,5% (win 37,7%) |
| 3-13 Sep | 119/194 | +15,6% | +20,7% | +13,7% |
| 14-24 Sep | 120/201 | +7,4% | +11,0% | +9,3% |

Bootstrap ADD60−BASEsubset (per hari WIB): 3-13 Sep titik **−7,1 pp**, CI90% **[−13,5, −2,2]** (signifikan negatif); 14-24 Sep titik −1,8 pp, CI90% [−7,8, +3,5] (mencakup nol).

**Robinhood:**

| Potongan | n | BASE-semua-kartu | BASE-subset-sama | ADD60 |
|---|---:|---:|---:|---:|
| Keseluruhan | 351/560 (206 tanpa susulan, 3 tanpa snapshot) | −8,0% (win 29,6%) | −8,9% (win 29,1%) | −9,0% (win 28,8%) |
| 3-13 Sep | 248/373 | −9,8% | −9,4% | −7,4% |
| 14-24 Sep | 103/187 | −4,5% | −7,7% | **−12,8%** |

Bootstrap ADD60−BASEsubset: 3-13 Sep titik **+2,1 pp**, CI90% **[+0,6, +4,5]** (signifikan positif, tapi kecil & tetap net negatif); 14-24 Sep titik **−5,1 pp**, CI90% **[−9,9, −1,1]** (signifikan negatif).

**Kesimpulan (b)**:
1. **Efek seleksi** (BASE-subset vs BASE-semua): kartu Solana yang mendapat beli susulan ≤60 menit sedikit LEBIH BAIK secara rata² (+15,9% vs +11,5%) — beli susulan cepat berkorelasi dengan kartu yang memang lebih kuat. Di Robinhood efeknya nyaris nol/negatif tipis (−8,9% vs −8,0%).
2. **Efek harga masuk** (ADD60 vs BASE-subset): di KEDUA chain, menunda masuk sampai konfirmasi beli susulan **tidak pernah menang secara konsisten** — Solana turun dari +15,9% ke +11,5% (persis balik ke level BASE-semua, kehilangan seluruh keunggulan seleksi); Robinhood turun tipis (−8,9%→−9,0%) lalu bervariasi per periode.
3. **Tidak stabil lintas waktu & tidak ada satu selisih signifikan yang konsisten menguntungkan ADD60** — 2 dari 4 sel bootstrap signifikan negatif (Solana 3-13Sep, Robinhood 14-24Sep), 1 signifikan positif tapi magnitudo kecil dan tetap di wilayah rugi (Robinhood 3-13Sep +2,1pp dari −9,4%→−7,4%, masih rugi), 1 tidak signifikan.
4. **358 kartu (Solana+Robinhood) tidak pernah dapat beli susulan dalam 60 menit** — mayoritas kartu (358/955 ≈37%) tidak memenuhi syarat ADD60 sama sekali.

**Kesimpulan gabungan**: tidak ada dasar untuk mengganti aturan masuk-di-kartu dengan menunggu konfirmasi beli susulan (ADD60) — keunggulan yang tampak (seleksi kartu ber-beli-susulan lebih kuat) justru hilang begitu entry ditunda ke harga susulan. Pola jam WIB hanya kuat & signifikan untuk Solana (blok 21-07/00-06), belum untuk Robinhood.

## Keterbatasan
1. Semua keterbatasan metodologi `bt-conviction.cjs` berlaku (saringan GMGN diabaikan, bias dataset "semua" belum-matang, harga polling ≈1×/menit).
2. "Hari" untuk SEMUA bootstrap di skrip ini = tanggal kalender WIB kartu, berbeda dari `bt-koljual.cjs`/`bt-probe.cjs` yang pakai tanggal UTC untuk split periode (dipertahankan agar konsisten dengan tema `blok2`/`blok4` WIB; split periode 3-13/14-24 Sep tetap pakai tanggal UTC kartu, sama seperti skrip sebelumnya).
3. n per sel blok4/matang cukup kecil di beberapa baris (mis. Solana matang 12-18/18-24 n=12) — pola arah, bukan presisi tinggi; blok2 & bootstrap lebih dapat diandalkan.
4. ADD60 tidak dipecah matang/semua (di luar cakupan aturan terkunci) — angka ADD60 memakai seluruh event (termasuk yang horizon belum matang), sama seperti dataset "semua" pada skrip-skrip sebelumnya.
5. Definisi "beli susulan" mencakup SIAPA SAJA (termasuk KOL yang sama menambah beli) — tidak dipecah lagi menjadi "KOL lama menambah" vs "KOL baru" karena tidak diminta dan aturan sudah dikunci sebelum lihat hasil.

## Berkas
- Skrip turunan (baca-saja, dihapus dari server setelah selesai): `docs/riset/skrip/konviksi-bt/bt-jam-tambah.cjs`
- Output mentah lengkap: `docs/riset/skrip/konviksi-bt/bt-jam-tambah-out.json`
- Skrip & hasil asli (tidak diubah): `bt-conviction.cjs`/`HASIL.md`, `bt-koljual.cjs`/`HASIL-KOLJUAL.md`, `bt-probe.cjs`/`HASIL-PROBE.md`, `bt-kejar.cjs`/`HASIL-KEJAR.md`
