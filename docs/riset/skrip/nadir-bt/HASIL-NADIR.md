# NADIR REVIVAL — backtest drawdown dalam + "siapa yang membeli" (25 Sep 2026)

Sumber hipotesis: Ga__ke "Of nadirs and bidding death" (token lama drawdown 70–90% yang komunitasnya masih
hidup = peluang; tanya siapa pembeli berikutnya) digabung sinyal konfluensi KOL (satu-satunya sinyal terbukti
di riset kita, `docs/riset/skrip/konviksi-bt/HASIL.md`). Dijalankan di server (readonly
`/opt/memehunter/data/hunter.db`), 1 proses, selesai ~32 detik. Skrip: `bt-nadir.cjs` (pola diturunkan dari
`docs/riset/skrip/konviksi-bt/{bt-conviction.cjs,bt-kejar.cjs,bt-probe.cjs}` dan `docs/riset/skrip/leg2-bt/bt-leg2.cjs`,
dibaca sebelum menulis, tidak diubah). Bacaan wajib sebelum menjalankan: `docs/riset/skrip/leg2-bt/HASIL-LEG2.md`
(L2 gagal) dan `docs/riset/runner-dip-24sep.md` (r80 OOS gagal, tapi arah relatif "tunggu kapitulasi" bertahan).

## ATURAN DIKUNCI (sebelum melihat hasil, tidak diubah sesudahnya)
- Semesta: token Solana & Robinhood dengan alert KOL **pertama** 3–21 Sep 2026.
- A = harga eksekusi 2 menit sesudah alert pertama (konvensi latensi realistis, sama seperti skrip lain).
- NADIR: runMax(t) causal sejak A; "pump" = runMax(t) ≥ 3×A pertama kali; NADIR = snapshot **pertama** sesudah
  itu dengan price/runMax(t) di [10%, 30%] (drawdown 70–90% dari P = runMax dikunci saat itu). Lompat zona
  antar-snapshot → tidak dihitung nadir (keterbatasan granularitas, lihat di bawah).
- "Masih hidup": ada snapshot ≥ 24 jam sesudah titik nadir.
- PEMICU: BUY alert (SEMUA handle kol_alert) dalam 7 hari sesudah nadir, harga saat alert (snapshot causal
  ≤ waktu alert) ≤ 40%×P. R1 = alert kualifikasi pertama (1 KOL). R2 = alert kualifikasi pertama yang bersama
  alert lain dalam mundur 6 jam mencakup ≥2 handle berbeda.
- N0 = masuk otomatis di titik nadir sendiri (tanpa syarat KOL) — pembanding utama.
- Entry = snapshot pertama ≥ (waktu pemicu + 2 menit). Exit E3 = jual semua 3×, tanpa stop, horizon 7 hari.
  Exit ET = 50% di 2×, 25% di 4×, sisa trailing −40% dari puncak sejak masuk, stop −60% (hanya sebelum 2×),
  horizon 7 hari. Biaya: model per-transaksi asli (FEE_FACTOR 0,9875 + FIXED_PER_TX 0,002/transaksi),
  posisi $5.

## Cakupan (funnel)
| Tahap | n | % dari tahap sebelumnya |
|---|---:|---:|
| Universe (alert pertama 3–21 Sep) | 1630 (solana 722, robinhood 908) | — |
| Lolos dasar (ada token row + harga A) | 1401 | 86% (91 tanpa token row, 138 tanpa snapshot A) |
| Pump tercapai (≥3× A) | 240 | 17% |
| **Zona nadir tersentuh (10–30% P)** | 191 | 80% dari pump |
| **Nadir "hidup" (≥24j data sesudah) — semesta backtest** | **137** | 72% dari zona; **28% (54 token) dibuang** karena data berhenti <24j — lihat Batasan #1 |
| Pemicu R1 (≥1 KOL, ≤40%P, 7 hari) | 77 (76 dapat harga masuk) | 56% dari 137 |
| Pemicu R2 (≥2 handle/6 jam, ≤40%P, 7 hari) | 23 (23 dapat harga masuk) | 17% dari 137 |
| Pump tapi TIDAK pernah tercatat masuk zona | 49 (240−191) | 20% — kemungkinan lompat zona antar-snapshot |

## Hasil utama — per chain & gabungan ($5/posisi, net biaya)
| chain | varian | exit | n | winrate | rata % | total $ | total $ tanpa 2 terbaik | median tahan (jam) |
|---|---|---|---:|---:|---:|---:|---:|---:|
| solana | N0 | E3 | 80 | 41,3% | **+21,8%** | +87,35 | +68,10 | 50,9 |
| solana | N0 | ET | 80 | 55,0% | +18,1% | +72,53 | +48,50 | 43,0 |
| solana | R1 | E3 | 45 | 33,3% | +9,5% | +21,38 | +2,14 | 43,4 |
| solana | R1 | ET | 45 | 42,2% | −0,3% | −0,77 | −19,66 | 28,7 |
| solana | R2 | E3 | 13 | 30,8% | +26,8% | +17,45 | −1,80 | 73,9 |
| solana | R2 | ET | 13 | 38,5% | −10,3% | −6,71 | −17,17 | 45,7 |
| robinhood | N0 | E3 | 57 | 43,9% | **+30,0%** | +85,57 | +66,32 | 64,3 |
| robinhood | N0 | ET | 57 | 49,1% | +32,5% | +92,62 | +54,79 | 39,1 |
| robinhood | R1 | E3 | 31 | 29,0% | +7,0% | +10,77 | −8,47 | 71,5 |
| robinhood | R1 | ET | 31 | 29,0% | +1,1% | +1,65 | −17,36 | 35,0 |
| robinhood | R2 | E3 | 10 | 30,0% | **−19,5%** | −9,74 | −21,82 | 99,0 |
| robinhood | R2 | ET | 10 | 30,0% | −15,1% | −7,55 | −20,10 | 26,6 |
| **gabungan** | **N0** | **E3** | **137** | **42,3%** | **+25,2%** | **+172,92** | **+153,67** | 51,7 |
| **gabungan** | **N0** | **ET** | **137** | **52,6%** | **+24,1%** | **+165,15** | **+125,93** | 42,2 |
| gabungan | R1 | E3 | 76 | 31,6% | +8,5% | +32,16 | +12,91 | 52,7 |
| gabungan | R1 | ET | 76 | 36,8% | +0,2% | +0,88 | −18,88 | 29,8 |
| gabungan | R2 | E3 | 23 | 30,4% | +6,7% | +7,71 | −11,54 | 73,9 |
| gabungan | R2 | ET | 23 | 34,8% | **−12,4%** | −14,26 | −30,78 | 31,2 |

**N0 (nadir tanpa syarat KOL) jelas terbaik di kedua chain & kedua exit.** Menambahkan syarat KOL (R1, lalu R2)
menurunkan hasil secara monoton; R2 di Robinhood malah negatif di kedua exit.

## Split waktu masuk (gabungan, rata-rata %)
| varian/exit | 3–12 Sep | 13–24 Sep |
|---|---:|---:|
| N0 E3 | +34,0% (n49) | +20,4% (n88) |
| N0 ET | +17,9% (n49) | +27,6% (n88) |
| R1 E3 | −3,6% (n25) | +14,4% (n51) |
| R1 ET | −20,5% (n25) | +10,4% (n51) |
| R2 E3 | +16,5% (n10) | −0,8% (n13) |
| R2 ET | −11,9% (n10) | −12,8% (n13) |

N0 positif di kedua paruh waktu (konsisten). R1/R2 lebih lemah di paruh pertama.

## Split jam masuk WIB (gabungan, rata-rata %)
| varian/exit | malam 18–04 | siang 04–18 |
|---|---:|---:|
| N0 E3 | +17,0% (n59) | **+31,5%** (n78) |
| N0 ET | +11,8% (n59) | +33,4% (n78) |
| R2 E3 | **+39,3%** (n10) | −18,4% (n13) |
| R2 ET | +1,6% (n10) | −23,1% (n13) |

Pola tidak konsisten arah antara N0 (lebih baik siang WIB) dan R2 (lebih baik malam WIB) — n R2 per pecahan
terlalu kecil (10–13) untuk disimpulkan.

## Bootstrap per hari (1000×), CI90%
| chain | R2−N0 (E3) | R2−N0 (ET) | R2 vs 0 (E3) | R2 vs 0 (ET) |
|---|---|---|---|---|
| solana | −32,5pp [−95,0; +32,5] | −47,1pp [−100,9; +3,0] | +26,8pp [−12,0; +66,2] | −10,3pp [−36,5; +23,3] |
| robinhood | −23,1pp [−63,5; +13,6] | −21,7pp [−54,5; +11,3] | −19,5pp [−52,3; +12,5] | −15,1pp [−50,5; +19,8] |
| **gabungan** | −28,4pp [−68,2; +11,7] | **−36,0pp [−69,0; −3,3]** | +6,7pp [−23,8; +36,1] | −12,4pp [−30,7; +7,6] |

Hanya **R2−N0 gabungan (exit ET)** yang CI90-nya TIDAK memuat nol — negatif signifikan pada level ini. Semua
kombinasi lain memuat nol (tidak konklusif secara statistik), tapi **titik estimasi R2−N0 negatif di SEMUA 6
kombinasi chain×exit yang diuji** — arah konsisten meski n kecil (R2 n=23 gabungan, 13/10 per chain).

## 5 contoh R2 terbaik & terburuk (exit E3, x = kelipatan realisasi)
**Terbaik** (semua kena tutup TP 3× — x maksimum aturan E3): LEVERHEDGE (solana, masuk 7 Sep, x=3,0×);
ALLINU (solana, 12 Sep, x=3,0×); ANTHROPIG (robinhood, 12 Sep, x=3,0×); ELON (solana, 16 Sep, x=3,0×);
LinkedInu (solana, 20 Sep, x=3,0×).

**Terburuk**: FRONTIER (robinhood, 12 Sep, x=0,056×, −94% net); Tulip (solana, 12 Sep, x=0,092×);
🕯️ (solana, 9 Sep, x=0,182×); FLYBRAIN (robinhood, 14 Sep, x=0,194×); AGRIPPA (robinhood, 21 Sep, x=0,276×).

## Kesimpulan (jujur)
1. **NADIR saja (N0) positif kuat di data ini**: +25,2% (E3) / +24,1% (ET) rata-rata bersih per posisi,
   winrate 42–53%, positif di KEDUA chain dan KEDUA paruh waktu, total +$173/+$165 dari 137 posisi $5.
   Sejalan dengan klaim Ga__ke (kapitulasi dalam pada token yang masih hidup = peluang mean-reversion) dan
   dengan arah relatif r80/runner-dip sebelumnya (`docs/riset/runner-dip-24sep.md`), walau metodologi beda.
2. **Menambah syarat "siapa yang membeli" (R1, lalu R2) TIDAK memperbaiki hasil — malah memperburuk secara
   konsisten**: N0 → R1 → R2 turun monoton di hampir semua pecahan; R2 Robinhood negatif di kedua exit;
   R2−N0 gabungan (ET) signifikan negatif (CI90 tak memuat nol); 5/6 kombinasi lain arah titiknya negatif
   meski tak signifikan. **Hipotesis gabungan ("nadir + konfluensi KOL lebih baik dari nadir saja") DITOLAK
   oleh data ini** — berlawanan arah dari premis awal request.
3. Dugaan mekanisme (belum dibuktikan): KOL yang beli SETELAH kapitulasi dalam mungkin memasuki dead-cat-bounce
   yang sudah kehabisan tenaga (mirip temuan LEG2: masuk telat = lebih buruk), atau alert KOL menaikkan harga
   tepat sebelum kita entry (delay 2 menit dari alert ke-2, sudah "telat" dibanding entry murni-nadir N0) —
   konsisten arah dengan `docs/riset/skrip/leg2-bt/HASIL-LEG2.md` (masuk lebih lambat = lebih buruk) dan
   catatan memori "ikut wallet rugi (latensi)" 24 Sep.

## Batasan (jujur, ringkas)
1. **Filter "masih hidup ≥24 jam" adalah SURVIVORSHIP FILTER, bukan sinyal trading** — 54/191 (28%) token
   yang menyentuh zona nadir dibuang karena data snapshot berhenti dalam 24 jam. Token yang benar-benar rug/
   didrop dari radar tepat setelah nadir (kemungkinan kandidat TERBURUK) kemungkinan besar justru masuk grup
   yang dibuang ini → **hasil N0/R1/R2 di atas kemungkinan bias OPTIMIS**, sama arah dengan bias "belum
   matang" di riset conviction sebelumnya tapi mekanismenya beda (di sini exclusion langsung, bukan sensor
   di harga terakhir).
2. Granularitas snapshot: 49/240 (20%) token yang pump ≥3× tidak pernah tercatat masuk zona 10–30% sama
   sekali (bisa jadi memang tidak drawdown sedalam itu, ATAU melompati zona antar-sampel) — tidak bisa
   dibedakan dari data snapshot per-beberapa-menit.
3. Tanpa saringan GMGN (rug/honeypot/bundler/top10/scam-transfer-in) — di luar cakupan riset ini, sama seperti
   `bt-conviction.cjs` dkk; hasil kemungkinan melebih-lebihkan performa versi produksi nyata.
4. Satu periode in-sample (3–21 Sep), tidak digrid/dituning ulang (parameter dikunci sebelum dijalankan), TAPI
   juga belum divalidasi out-of-sample — beda dengan validasi holdout runner-dip yang sudah dilakukan dan
   GAGAL. Jangan pakai N0/R2 di atas untuk keputusan live tanpa OOS terpisah.
5. n R2 kecil (23 gabungan, 13/10 per chain) → interval bootstrap lebar; kesimpulan #2 (R2 tak memperbaiki N0)
   bersandar pada KONSISTENSI ARAH di 6/6 pecahan + 1 hasil signifikan, bukan dari satu angka signifikan saja.
6. Definisi P (puncak) memakai runMax CAUSAL saat titik nadir dikunci, bukan puncak absolut sepanjang riwayat
   token (yang bisa lebih tinggi sesudahnya) — pilihan desain agar tidak look-ahead, konsisten dengan pola
   H1(t) di `bt-leg2.cjs`.
7. Split jam WIB memakai tanggal ISO UTC untuk batas hari pada split waktu (bukan tanggal WIB) — konvensi yang
   sama dipakai semua skrip backtest lain di repo ini.

## Berkas
- Skrip (dijalankan di server via SSH, DB readonly, tanpa tulis apa pun, file sementara di server sudah
  dihapus): `docs/riset/skrip/nadir-bt/bt-nadir.cjs`
- Output mentah lengkap (semua pecahan per chain/varian/exit/periode/jam + bootstrap + 5 contoh):
  `docs/riset/skrip/nadir-bt/bt-nadir-out.json`

---

# v2 — tanpa survivorship look-ahead (25 Sep 2026, koreksi atas Batasan #1 di atas)

Koreksi Astra: syarat kelayakan semesta v1 "masih ada snapshot ≥24 jam sesudah titik nadir" memakai informasi
MASA DEPAN relatif ke titik keputusan (entry) sebagai gerbang SELEKSI sampel — token yang rug/didrop dari radar
tepat sesudah nadir (kandidat terburuk) sistematis DIBUANG dari semesta, bukan dinilai rugi. Itu look-ahead pada
level sampel, bukan pada level harga per-baris. Diulang dengan `bt-nadir-v2.cjs` (turunan `bt-nadir.cjs`, TIDAK
diubah), 1 proses server, ~21 detik, file sementara sudah dihapus.

## Yang diubah (dikunci sebelum dijalankan)
- **Semesta N0 v2** = SEMUA token yang pump ≥3× lalu menyentuh zona 10–30% dari P (deteksi causal identik v1),
  **TANPA** filter "hidup ≥24 jam" (191 token, sama persis dengan `zonaNadirTersentuh` v1 SEBELUM filter alive
  dibuang → 189 dapat harga masuk+path, 2 tanpa data).
- Masuk N0 = snapshot pertama ≥ (waktu sentuh zona + 2 menit) — sama seperti v1, konvensi latensi eksekusi
  (bukan look-ahead: eksekusi SESUDAH sinyal, bukan mengintip masa depan).
- **Valuasi bila data snapshot berhenti sebelum horizon 7 hari** (rug/didrop dari radar/likuiditas hilang),
  dikunci SEBELUM dijalankan:
  `diamMs = min(horizonAkhir, waktuSkripDijalankan) − ts_snapshot_terakhir_yang_ada`
  `matiNol = diamMs > 24 jam DAN harga_terakhir/harga_masuk < 5%` → **nilai = 0** (dianggap rug, tak bisa
  dijual, TIDAK ada biaya transaksi jual dihitung untuk bagian ini).
  Selain itu (termasuk kasus wajar "horizon belum lewat saat skrip dijalankan") → **nilai = harga snapshot
  terakhir yang tersedia** (mark-to-last, sama seperti "close7h"/"trunc" di skrip lain repo ini).
  Aturan ini hanya memakai data yang tersedia PADA WAKTU BACKTEST DIJALANKAN (`nowMs` dikunci sekali di awal
  run, sama untuk semua token) — bukan mengintip nasib token relatif ke titik entry-nya masing-masing.
- Hanya varian **N0** dilaporkan (R1/R2 di luar cakupan permintaan ulang ini), ditambah **N0-malam** (masuk
  18–04 WIB) sebagai pecahan tersendiri.

## Hasil N0 v2 — per chain & gabungan ($5/posisi, net biaya)
| chain | exit | n | winrate | rata % | total $ | total $ tanpa 2 terbaik | median tahan (jam) |
|---|---|---:|---:|---:|---:|---:|---:|
| solana | E3 | 101 | 37,6% | +12,6% | +63,63 | +44,38 | 37,9 |
| solana | ET | 101 | 49,5% | +11,3% | +57,05 | +33,03 | 24,1 |
| robinhood | E3 | 88 | 37,5% | +11,2% | +49,18 | +29,93 | 23,0 |
| robinhood | ET | 88 | 43,2% | +15,9% | +69,80 | +31,96 | 17,3 |
| **gabungan** | **E3** | **189** | **37,6%** | **+11,9%** | **+112,81** | **+93,56** | 34,6 |
| **gabungan** | **ET** | **189** | **46,6%** | **+13,4%** | **+126,85** | **+87,63** | 21,6 |

6/189 posisi (E3) ditandai `mati_nilai_nol` (rug/nilai 0); 0 kasus untuk sisa posisi ET (TP sempat tersentuh
atau data belum cukup diam sebelum ditulis nol).

## Split waktu masuk & jam WIB (gabungan, rata-rata %)
| pecahan | E3 | ET |
|---|---:|---:|
| masuk 3–12 Sep | +13,3% (n74) | +3,3% (n74) |
| masuk 13–24 Sep | +11,0% (n115) | +19,9% (n115) |
| malam 18–04 WIB | +1,0% (n83) | +0,2% (n83) |
| siang 04–18 WIB | +20,5% (n106) | +23,8% (n106) |

**N0-malam (varian diminta terpisah)**: gabungan E3 +1,0% (n83, CI90 [−10,4%; +13,7%] memuat nol), ET +0,2%
(n83, CI90 [−13,6%; +16,9%] memuat nol) — **tidak ada edge malam WIB**, jauh lebih lemah dari siang WIB
(+20,5%/+23,8%). Per chain: solana-malam E3 +13,5%/ET +6,8% (n44); robinhood-malam E3 **−13,1%**/ET −7,3%
(n39, negatif).

## Bootstrap per hari (1000×), CI90% vs 0
| chain | E3 | ET |
|---|---|---|
| solana | +12,6% [−1,1%; +26,8%] — memuat nol | **+11,3% [+3,1%; +20,2%]** — signifikan positif |
| robinhood | +11,2% [−5,6%; +26,5%] — memuat nol | **+15,9% [+1,0%; +32,6%]** — signifikan positif |
| **gabungan** | **+11,9% [+0,1%; +24,0%]** — signifikan positif (tipis, batas bawah ~0) | **+13,4% [+4,9%; +22,0%]** — signifikan positif |

## Bandingkan dengan v1 (kuantifikasi bias survivorship)
| | v1 (dgn filter hidup, BIAS) | v2 (tanpa filter, dikoreksi) | selisih |
|---|---:|---:|---:|
| n posisi N0 | 137 | 189 | +52 (token mati/rug kini ikut dinilai) |
| rata % E3 | +25,2% | +11,9% | **turun ~53%** |
| rata % ET | +24,1% | +13,4% | **turun ~44%** |
| total $ E3 | +172,92 | +112,81 | −60,11 |
| total $ ET | +165,15 | +126,85 | −38,30 |
| winrate E3 | 42,3% | 37,6% | −4,7pp |

**Filter survivorship v1 melebih-lebihkan edge NADIR (N0) sekitar 2×.** Sesudah dikoreksi, N0 TETAP net positif
dan bootstrap ET signifikan di kedua chain + gabungan (CI90 tak memuat nol) — jadi arah kesimpulan utama
("kapitulasi dalam pada token yang masih hidup = peluang") **bertahan**, tapi magnitudonya jauh lebih kecil
dari klaim v1, dan exit E3 gabungan hanya signifikan tipis (batas bawah CI ~0,1%). Kesimpulan #2 v1 (menambah
syarat KOL R1/R2 memperburuk hasil) TIDAK diuji ulang di v2 (di luar cakupan permintaan ini) — nilai R1/R2 v1
kemungkinan juga terpengaruh bias yang sama dan perlu diulang terpisah bila dipakai untuk keputusan.

## Batasan tambahan v2
- Ambang "mati" (diam >24 jam & harga <5%) adalah pilihan desain, bukan fakta on-chain (tidak mengecek
  likuiditas pool nyata) — token yang datanya berhenti karena bot screener berhenti memantau (bukan karena
  rug) bisa salah ditandai berbeda; n=6 kasus di E3 relatif kecil sehingga dampak ke rata-rata terbatas.
  Sebaliknya token yang datanya diam tapi harga terakhir masih ≥5% dinilai mark-to-last (bisa terlalu optimis
  bila sebenarnya sudah rug tapi harga terakhir tercatat belum sempat jatuh).
- `nowMs` dikunci ke waktu run (25 Sep 2026) — token dengan nadir sangat baru masih "belum matang" (horizon
  belum lewat) dinilai mark-to-last (wajar, sama seperti "trunc" v1), BUKAN ditandai mati.
- Tetap tanpa saringan GMGN, tetap satu periode in-sample, tetap belum OOS (sama seperti Batasan v1 #3–#4).

## Berkas v2
- Skrip (dijalankan di server via SSH, DB readonly; TIDAK dikomit — hanya laporan & output JSON yang dikomit
  sesuai permintaan): `docs/riset/skrip/nadir-bt/bt-nadir-v2.cjs`
- Output mentah lengkap v2: `docs/riset/skrip/nadir-bt/bt-nadir-v2-out.json`

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
