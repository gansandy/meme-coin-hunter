# Riset U — dua keluarga baru: **wallet follower PnL** dan **scalp net-flow** (17 Sep 2026)

Permintaan partner Astra (`astra/jawaban/20260917-1600-tanggapan-probe.md` §A + "Cara memilih eksperimen"):
satu rancangan konkret + uji awal murah untuk masing-masing keluarga, dengan trigger, exit, ukuran, **penyebut
seluruh kesempatan (termasuk no-fill)**, kontrol, periode, dan kondisi stop **tertulis sebelum hasil dilihat**.

| | |
|---|---|
| Rancangan (pra-registrasi, commit `f8c5383` **sebelum** uji dijalankan) | `docs/riset/RANCANGAN-FOLLOWER.md`, `docs/riset/RANCANGAN-NETFLOW.md` |
| Skrip | `src2/alat/bt-follower.ts`, `src2/alat/bt-netflow.ts` |
| Simulator | `src2/alat/lib-sim-u.ts` — **mandiri**, tidak mengimpor `lib-bt.ts` (sedang diperbaiki agen lain), ditulis bebas dari kelima cacat riset S; tiap cacat ditandai `[C1]`…`[C5]` di kode |
| Angka mentah | `docs/riset/hasil-u-follower.json`, `docs/riset/hasil-u-netflow.json` |
| Data | `bt-data.db` (ekspor 15 hari); tape `wb_tape`/`rh_tape` hanya **6,5 hari** |
| Perintah ulang | `BT_DB=<bt-data.db> npx tsx src2/alat/bt-follower.ts` · `… bt-netflow.ts` |

Tidak ada kode produksi yang disentuh; tidak ada deploy; tidak ada transaksi.

---

## 1. Keluarga "wallet follower PnL" (U-1)

**Rancangan yang dibekukan** (ringkas; lengkapnya `RANCANGAN-FOLLOWER.md`): skor wallet = **median
follower-PnL per $** atas seluruh belinya pada hari-hari **sebelum** hari uji (expanding, tanpa look-ahead);
syarat ≥5 sinyal terisi, ≥2 token untung, ≥3 hari aktif, bukan bot (≥25 tx/60 mnt dibuang); hari D ikuti
**top-20** menurut skor itu; entry snapshot pertama ≥ sinyal+45 dtk, **TTL 120 dtk** (lewat = no-fill, tetap
di penyebut); **exit beku SL −30 / TP +60 jual 100 % / hard stop 60 menit**; fee nyata per chain.
Periode: 7 hari tape (2026-09-10 … 09-16), burn-in 2 hari, **5 hari uji**.
Populasi: 144.299 baris tape, **133 wallet bot dibuang**, 33.504 sinyal beli non-bot (dedup 120 dtk).

### Hasil — modal $40, penyebut = seluruh kesempatan

| Kelompok | kesempatan | terisi | net | stres | tanpa fee | net/$ tersedia | menang |
|---|---:|---:|---:|---:|---:|---:|---:|
| **Solana top-20** | 131 | 82 (63 %) | **−298** | −590 | +13 | **−0,057** | 23,2 % |
| Solana first-entry | 45 | 23 (51 %) | −119 | −188 | −8 | −0,066 | 17,4 % |
| Solana tambah posisi | 86 | 59 (69 %) | −179 | −403 | +22 | −0,052 | 25,4 % |
| K2 flow saja (token+jam sama) | 1.109 | 899 (81 %) | −3.043 | −4.380 | +597 | −0,069 | 30,4 % |
| K3 semua wallet non-bot | 26.888 | 10.642 (40 %) | −35.965 | −83.515 | −361 | **−0,033** | 21,1 % |
| **Robinhood top-20** | 641 | 210 (33 %) | **−917** | −1.459 | −326 | **−0,036** | 24,3 % |
| RH first-entry | 230 | 82 (36 %) | −413 | −519 | −208 | −0,045 | 32,9 % |
| RH tambah posisi | 411 | 128 (31 %) | −504 | −940 | −118 | −0,031 | 18,8 % |
| K2 flow saja | 1.719 | 247 (14 %) | −975 | −1.609 | −278 | −0,014 | 25,5 % |
| K3 semua non-bot | 3.492 | 769 (22 %) | −2.397 | −4.318 | −26 | **−0,017** | 27,7 % |

Modal $8 sama arahnya dan lebih buruk per dolar (Solana top-20 −0,111, RH top-20 −0,053) — biaya tetap
$0,207/$0,27 per transaksi memakan porsi yang jauh lebih besar.

**Lantai biaya exit ini** (dicetak sebelum hasil): break-even gerak kotor **+8,98 %** (Solana) / **+8,77 %**
(RH); net @TP +$18,8 vs net @SL −$14,4 → **win rate impas 43,3 % / 43,1 %**. Yang terukur: **23–24 %**.

### Putusan U-1

> **TIDAK LOLOS — dan gagal dengan cara yang paling merugikan hipotesisnya: ranking follower-PnL memilih
> wallet yang ke depan LEBIH BURUK daripada rata-rata populasi.**

1. **Gagal syarat 2** (net dan tanpa-terbaik > 0): semua sel negatif, di kedua chain, kedua modal, skenario
   pusat maupun stres. Kondisi stop §10 rancangan terpicu → keluarga **ditutup untuk versi ini**.
2. **Lift vs K3 NEGATIF.** Solana −0,057 vs −0,033; RH −0,036 vs −0,017. Mengikuti top-20 **dua kali lebih
   rugi per dolar** daripada mengikuti sembarang wallet non-bot. Ini bukan "tidak ada edge", ini **anti-edge
   yang bisa diulang**: sama arah dengan riset-beli-kecil dan riset Q.
3. **Lift vs K1** (wallet acak sepadan, 200 seed): Robinhood $40 **persentil 44** (tidak ada lift; K1 median
   −0,034 vs terpilih −0,036). Untuk **Solana K1 tidak dapat dijalankan**: seluruh wallet Solana yang lolos
   syarat kelayakan muat di top-20, jadi kolam pembanding kosong (3.200 pasangan "longgar", kontrol 0 sinyal).
   Ini dilaporkan sebagai **tidak terukur**, bukan sebagai lift.
4. **Bukan soal biaya saja, tapi biaya yang menutup sisa.** Solana top-20 **tanpa fee +$13,2** atas 82 posisi
   = **+$0,16/posisi kotor** — praktis nol; fee memakan −$311. Jadi "turunkan fee" tidak akan menyelamatkan
   keluarga ini: sinyalnya sendiri tidak membawa gerak.
5. **First-entry TIDAK lebih baik dari tambah posisi** (Solana −0,066 vs −0,052; RH −0,045 vs −0,031).
   Hipotesis "beli pertama wallet di token baru lebih bernilai" **tidak didukung** pada data ini.
6. **Stabilitas ranking: angka Spearman 0,93–0,98 TIDAK boleh dibaca sebagai kabar baik.** Skor D dan D+1
   dihitung dari jendela expanding yang **hampir seluruhnya bertumpang tindih**, jadi rho tinggi itu
   mekanis — ia mengukur tumpang tindih data, bukan kestabilan perilaku wallet. Uji stabilitas yang benar
   (jendela **terpisah**: hanya hari D−1 vs hanya hari D) tidak bisa dijalankan pada 5 hari uji. Riset Q
   (Spearman 0,23/0,11 antar paruh) tetap acuan yang berlaku.
7. **Keterbatasan yang tidak boleh dilupakan saat mengutip angka ini:** paruh 1 Solana top-20 **n = 0**
   (wallet baru lolos syarat kelayakan di paruh kedua) → syarat dua-paruh tidak dapat dievaluasi untuk sel
   itu; fill 33 % (RH) sebagian karena hanya 425/1.099 token RH punya snapshot harga.
8. **Keterlambatan fill nyata bukan 45 dtk.** Bucket (Solana top-20): 45–60 dtk **14**, 60–90 dtk **45**,
   90–165 dtk **23**. Mayoritas fill mendarat **60–90 detik** sesudah sinyal. Kritik Astra #3 benar dan
   sekarang terukur; label "hasil +45 dtk" tidak boleh dipakai untuk ledger ini.

### Ringkasan U-1 (12 baris)

1. **TIDAK LOLOS.** Semua sel negatif: Solana top-20 −$298/131 kesempatan, RH top-20 −$917/641.
2. Lift vs **K3 (semua wallet non-bot) NEGATIF** — top-20 rugi 2× lipat per dolar dibanding populasi.
3. Lift vs **K1** (wallet acak sepadan, 200 seed): RH persentil **44** = tidak ada lift; Solana **tidak terukur** (kolam pembanding kosong).
4. Lift vs **K2** ("flow saja") tipis dan tidak menyelamatkan: kedua sisi tetap rugi besar.
5. Win rate **23–24 %** vs **win rate impas 43 %** (lantai biaya exit beku, dihitung sebelum uji).
6. **Tanpa fee pun kotornya ≈ nol** (+$0,16/posisi Solana) → menurunkan biaya TIDAK akan membalikkan ini.
7. **first-entry tidak lebih baik dari tambah posisi** — hipotesis "beli pertama lebih bernilai" tidak didukung.
8. Spearman 0,93–0,98 adalah **artefak jendela expanding**, bukan bukti ranking stabil. Jangan dikutip sebagai kabar baik.
9. Kondisi stop §10 rancangan terpicu → **keluarga ditutup untuk versi ini**; tidak diulang dengan exit/ambang lain.
10. **Direkam mulai sekarang:** untuk tiap beli wallet terpantau — `ts_sinyal`, `ts_diterima`, `ts_keputusan`, `ts_quote`, `ts_fill` terpisah, plus **jumlah token** (bukan hanya USD) supaya harga per-trade Solana ada.
11. **Direkam mulai sekarang:** quote beli **dan** jual pada $4/$8/$12/$20/$40 tiap 60 dtk untuk watchlist — lantai biaya harus dari quote nyata, bukan tabel asumsi.
12. **Yang masih boleh diuji lain kali** (bukan versi ini): skor wallet dari jendela **terpisah** (bukan expanding) begitu ada ≥ 20 hari tape, dan wallet-follower **sebagai veto**, bukan sebagai pemicu.

---

## 2. Keluarga "scalp net-flow pada universe terpilih" (U-2)

**Rancangan yang dibekukan** (lengkapnya `RANCANGAN-NETFLOW.md`): universe point-in-time, grid keputusan tiap
**5 menit**, tiga varian trigger pada universe yang **sama persis**, gate "harga belum naik > 10 % dari 15
menit lalu", blokir 30 menit per token sesudah trigger, entry +45 dtk TTL 120 dtk, **exit beku E1 TP+15/SL−8/
hard 20 mnt** dan **E2 TP+30/SL−8/hard 20 mnt**, fee nyata (A) dan fee 3 %/sisi (B), modal $40 dan $8,
kontrol KA (token lain, jam sama) / KB (token sama, jam acak ±6 j) / KC (seluruh universe) 200 seed.

| Universe | sumber flow | kesempatan | data cukup | token |
|---|---|---:|---:|---:|
| **U-RH** (robinhood + bsc) | `mikro_token` — flow **on-chain nyata** per ±63 dtk | 21.695 | 18.754 | 405 |
| **U-SOL** | `wb_tape` — **proksi** (hanya wallet terpantau) | 2.007 | 1.945 | 41 |

Saringan universe U-SOL: 24.471 bucket → 14.416 (≥3 baris flow/15 mnt) → 13.414 (liq ≥ $15k) → **2.007**
(≥2 handle KOL berbeda dalam 6 jam). Untuk U-RH gate tambahan tidak ada, jadi 22.703 → 21.695.

### Hasil — modal $40, fee nyata

| Universe | trigger | rate | terisi | net | tanpa fee | net/$ tersedia | menang | vs win-impas |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| U-RH **KC seluruh universe** (E1) | 18.754 | 100 % | 92 % | −59.172 | −5.878 | −0,079 | 15,5 % | — |
| U-RH V1 volume X300 (E1) | 945 | 5,04 % | 97 % | −2.781 | **+37** | **−0,074** | 13,8 % | −53,5 pp |
| U-RH V2 net buy X300 (E1) | 1.599 | 8,53 % | 91 % | −5.064 | −330 | −0,079 | 15,8 % | −57,1 pp |
| U-RH V3 net buy+pembeli X300 (E1) | 1.345 | 7,17 % | 90 % | −4.237 | −262 | −0,079 | 16,9 % | −56,0 pp |
| U-RH V1 volume X300 (**E2**) | 945 | 5,04 % | 97 % | −2.678 | **+159** | **−0,071** | 12,9 % | −27,8 pp |
| U-RH V2 net buy X300 (E2) | 1.599 | 8,53 % | 91 % | −4.952 | −129 | −0,077 | 13,0 % | −31,2 pp |
| U-SOL **KC seluruh universe** (E1) | 1.945 | 100 % | 95 % | −7.003 | −937 | −0,090 | 12,1 % | — |
| U-SOL V1 volume X300 (E1) | 138 | 7,10 % | 95 % | −427 | +7 | −0,077 | 18,3 % | −55,5 pp |
| U-SOL V2 net buy X300 (E1) | 234 | 12,03 % | 95 % | −798 | −58 | −0,085 | 10,4 % | −63,5 pp |
| U-SOL V3 net buy+pembeli X300 (E1) | 115 | 5,91 % | 97 % | −429 | −45 | −0,093 | 9,8 % | −64,0 pp |
| U-SOL V1 volume X300 (**E2**) | 138 | 7,10 % | 95 % | −386 | +47 | **−0,070** | 16,0 % | −28,7 pp |

X = $1.000 dan modal $8 dan fee B (3 %/sisi) semuanya lebih buruk; 24 sel trigger, **tidak ada satu pun > 0**.

### Kontrol (200 seed, $40, fee nyata, X300)

| Universe · varian · exit | utama net/$ | KA median (persentil utama) | KB median (persentil) |
|---|---:|---:|---:|
| U-RH V1 volume E2 | −0,0708 | −0,0768 (**85,5**) | −0,0766 (**93**) |
| U-RH V2 net buy E2 | −0,0774 | −0,0757 (30) | −0,0757 (33) |
| U-RH V3 net buy+pembeli E2 | −0,0774 | −0,0752 (34) | −0,0761 (39,5) |
| U-SOL V1 volume E2 | −0,0699 | −0,0925 (**99**) | −0,0827 (**95,5**) |
| U-SOL V2 net buy E2 | −0,0793 | −0,0890 (91) | −0,0855 (85) |
| U-SOL V3 net buy+pembeli E2 | −0,0859 | −0,0913 (72) | −0,0908 (71,5) |

### Putusan U-2

> **TIDAK LOLOS — dan hasil perbandingan tiga varian justru KEBALIKAN dari hipotesisnya.**

1. **Gagal syarat 4 (win rate di bawah lantai biaya) di ke-24 sel.** E1 menuntut **73 %** menang; yang
   terukur **9,8–18,3 %**. E2 menuntut **44 %**; terukur **7,5–16,0 %**. Selisihnya **27–65 poin** — bukan
   jarak yang bisa ditutup dengan penyetelan ambang. Kondisi stop §9 terpicu: varian ini **ditutup untuk
   modal $40**, dan tidak diselamatkan dengan menggeser TP/fee sesudah melihat hasil.
2. **"Net buy" dan "pembeli unik" TIDAK menambah apa pun — malah mengurangi.** Kepala-ke-kepala pada
   universe yang sama: V1 (volume saja) selalu paling tidak rugi, V2 dan V3 lebih buruk, di kedua universe
   dan kedua exit. Jadi jawaban atas pertanyaan Astra ("lonjakan volume saja vs net buy vs pembeli
   independen") adalah: **arah net flow tidak membawa informasi tambahan di atas sekadar ramai**; menyaring
   ke "beli > jual" justru memilih bucket yang lebih buruk (kemungkinan besar karena itu sudah = "sedang
   dikejar").
3. **V1 punya lift NYATA vs kontrol, tetapi lift itu jauh lebih kecil daripada lantai biaya.** U-SOL V1 E2:
   persentil **99** vs KA dan **95,5** vs KB — sinyalnya betul-betul membedakan. Namun angkanya **−0,0699
   vs −0,0925**: lift **+2,3 % modal**, sementara lantai biaya putaran ≈ **8,8 %**. Inilah kasus yang sudah
   ditulis di muka pada §9 rancangan: **bukan "net flow tidak informatif", melainkan jalur eksekusi $40
   terlalu mahal untuk horizon 20 menit.** V2/V3 bahkan tidak punya lift (persentil 30–52 di U-RH).
4. **Berapa persisnya biaya itu.** U-RH KC E1: net −$3,43/posisi, kotor (tanpa fee) −$0,34/posisi →
   **±$3,10 per putaran = 7,7 % dari $40**. Semua varian trigger berada dalam ±0,5 % dari nol secara kotor.
   Artinya gerak harga 20 menit pada universe ini **memang tidak cukup besar**, dengan atau tanpa biaya.
5. **Universe itu sendiri rugi.** KC (beli apa saja di universe, kapan saja) = −0,079 (U-RH) / −0,090
   (U-SOL) per dolar. Jadi tugas trigger bukan "mencari yang lebih baik dari rata-rata" melainkan
   "mengalahkan −8 % lebih dulu"; V1 hanya menutup ¼ jaraknya.
6. **Independensi pendanaan pembeli TIDAK diuji** — `mikro_token` agregat (tanpa daftar wallet) dan
   `wb_tape` tanpa transfer. Semua baris bertanda `independensi=tidak_diuji`. Klaim "pembeli independen"
   tidak boleh dibuat dari uji ini; yang diuji hanya **hitungan** pembeli unik (dan untuk U-RH itu pun
   batas atas, karena `pembeli_unik` dijumlahkan antar-baris ±63 dtk).
7. **SL −8 % dengan snapshot 60–160 dtk hampir selalu lompat** → tabel lantai biaya adalah batas
   **optimistis**; kerugian nyata per SL ≥ 8 %. Hasil sesungguhnya kemungkinan lebih buruk dari tabel ini.
8. **Catatan proses:** putaran pertama skrip ini melaporkan U-SOL = 0 kesempatan karena bug pembacaan field
   handle KOL (`x.handle` pada objek berfield `h`) — ditemukan lewat pemeriksaan silang SQL dan typecheck
   `tsc --strict`, diperbaiki sebelum angka mana pun dilaporkan. `tsx` tidak mengecek tipe: **jalankan
   `tsc --noEmit --strict` pada tiap skrip riset baru.**

### Cek silang dengan quote NYATA (riset kurva-quote, agen lain, commit `77d69ac`)

Tabel lantai biaya di atas berasal dari tabel fee proyek. Sementara riset U berjalan,
`docs/riset/kurva-quote.md` mengukur **80 quote Jupiter dua arah pada 8 token nyata**: rugi roundtrip pada
**$38 median 6,21 %** (terbaik 1,62 %, terburuk 10,87 %). Angka asumsi kita (**8,98 %**) karena itu
**konservatif tetapi seorde** — dan kesimpulan U-2 tidak berubah bila dipakai median nyata:

| | dengan asumsi proyek (8,98 %) | dengan quote nyata median $38 (6,21 %) | terukur |
|---|---:|---:|---:|
| win rate impas **E1 (TP+15)** | 73,8 % | **63,4 %** | 9,8–18,3 % |
| win rate impas **E2 (TP+30)** | 44,7 % | **38,5 %** | 7,5–16,0 % |

Jadi meski biaya ditekan sampai median quote nyata, jarak ke impas tetap **22–45 poin**. Butir "rekam quote
roundtrip nyata" di bawah **sudah sebagian terpenuhi** oleh riset itu; yang belum ada adalah quote
**bertimestamp berkala** (tiap 60 dtk, sepanjang jendela pengamatan) sehingga lantai biaya bisa dipasangkan
ke tiap sinyal, bukan hanya diketahui sebagai satu angka rata-rata.

### Data 60 detik tidak cukup — dan itu jawaban, bukan alasan

Jarak `token_snapshots` median **160 dtk** (p25 67) dan `mikro_token` ±**63 dtk**. Pola scalp berdurasi detik
(penyerapan jual, dinding beli, pembalikan 30–90 dtk) **tidak dapat diuji** dari data ini — yang bisa diuji
hanya horizon ≥ 5 menit, dan pada horizon itu jawabannya negatif. Spesifikasi kolektor rapat (**rancangan
saja, tidak dibangun**) ada di `RANCANGAN-NETFLOW.md` §10: watchlist ≤ 30 token dipilih point-in-time tiap
5 menit, kadens **5 detik** (harga pool on-chain, liq dua sisi, beli/jual USD, wallet unik dua arah, order
terbesar), **quote roundtrip $4/$8/$12/$20/$40 tiap 60 detik**, dan enam cap waktu terpisah
(`sinyal/diterima/keputusan/quote/kirim/fill`). ±518k baris/hari, satu RPC berbayar — **minta izin pemilik
lebih dulu** (memori `alchemy-kuota-habis`).

### Ringkasan U-2 (12 baris)

1. **TIDAK LOLOS** — 24 dari 24 sel trigger negatif, di kedua universe, kedua exit, kedua model fee, kedua ukuran.
2. Win rate terukur **7,5–18,3 %** vs **lantai biaya 44 % (TP+30) / 73 % (TP+15)** — jarak 27–65 poin.
3. **V1 (volume saja) > V2 (net buy) > V3 (net buy + pembeli)** — arah flow dan hitungan pembeli **memperburuk**, tidak memperbaiki.
4. V1 **menang atas kontrol** (U-SOL persentil **99** vs KA, **95,5** vs KB; U-RH 85,5/93) → sinyalnya nyata…
5. …tetapi liftnya **+2,3 % modal** sedangkan **lantai biaya putaran 8,8 %** → tetap rugi. Ini masalah **biaya/horizon**, bukan masalah trigger.
6. V2/V3 **tidak punya lift sama sekali** di U-RH (persentil 30–52).
7. Universe itu sendiri rugi: beli acak di dalamnya = **−7,9 %** (U-RH) / **−9,0 %** (U-SOL) per dolar.
8. Secara **kotor** semua varian ≈ nol (±0,5 %) → gerak 20 menit memang terlalu kecil; menurunkan fee saja tidak cukup.
9. **Independensi pendanaan tidak diuji** (data tidak memuatnya) — jangan mengklaim "pembeli independen".
10. **Direkam mulai sekarang:** kolektor 5 detik untuk watchlist ≤ 30 token yang dipilih point-in-time, **berikut alasan pemilihannya**, supaya universe bisa direkonstruksi persis saat backtest.
11. **Direkam mulai sekarang:** **quote roundtrip nyata** per ukuran tiap 60 dtk — tanpa itu setiap angka "lantai biaya" (termasuk tabel di dokumen ini) adalah asumsi.
12. **Arah yang masih terbuka:** horizon lebih panjang dengan target ≥ +30 % (E2 jelas lebih dekat impas daripada E1), atau jalur eksekusi yang lebih murah — bukan ambang trigger yang lebih ketat.

---

## 3. Apa yang kedua keluarga ini katakan bersama-sama

1. **Dua kali berturut-turut, sinyal yang "memilih lebih baik" ternyata memilih lebih buruk** (top-20 wallet
   kalah populasi; net-buy kalah volume-saja). Pola yang sama muncul di riset-beli-kecil, Q, dan O: **saringan
   yang terdengar cerdas cenderung memilih titik yang sudah dikejar orang.**
2. **Satu-satunya lift yang nyata dan berulang pada uji ini adalah "sedang ramai" (volume), bukan "sedang
   dibeli" (net buy).** Itu arah yang layak diingat, bukan dipasang.
3. **Lantai biaya adalah kendala yang mengikat, bukan catatan kaki.** Pada $40 dengan biaya proyek, satu
   putaran memakan **±7,7–8,8 %**. Setiap keluarga baru harus dimulai dengan angka ini, dan setiap target TP
   di bawah ~+30 % harus dianggap mati sampai ada bukti quote yang lebih murah.
4. **Dua hal yang wajib direkam mulai sekarang, dipakai oleh kedua keluarga:** (a) **quote roundtrip nyata
   per ukuran**, (b) **enam cap waktu terpisah** dari sinyal sampai fill. Tanpa (a) semua putusan
   profit/rugi bergantung pada tabel asumsi; tanpa (b) label "+45 dtk" salah — di uji ini mayoritas fill
   sebenarnya mendarat **60–90 detik** sesudah sinyal.
