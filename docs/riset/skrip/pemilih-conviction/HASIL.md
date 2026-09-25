# Saringan pemilih kartu conviction Solana: apakah memisahkan kartu bagus dari buruk? (25 Sep 2026)

## PRA-REGISTRASI (ditulis 25 Sep 2026 22:30 WIB, SEBELUM data ditarik dan skrip dijalankan; bagian ini tidak diubah sesudah melihat hasil)

**Latar.** Pemilik: "kamu harus bisa memilih — di bagian conviction Gan Crypto bisa dipilih yang bagus". Riset `siklus-swing-conviction/HASIL.md` menguji siklus S/R Jewawut pada SEMUA 194 kartu conviction Solana (4–25 Sep) → rugi (S1 −6 %, median −21 %). Riset `support-zona-1h-bt/` (a2 zona 1H + E3) → +4,5 % in-sample, tidak signifikan. Hipotesis: nilai metode ada pada PEMILIHAN token. Riset ini menguji apakah saringan pemilih yang ditetapkan di bawah memisahkan kartu bagus dari buruk.

**Perubahan pemilik sebelum hitung (masuk 22:20 WIB, sebelum data ditarik):** "support pakai 1 jam saja". F1 memakai lilin/zona **1H**; F1 versi 4H dilaporkan sebagai pembanding. Ukuran hasil S/R utama = varian **(a2) zona 1H** (E3 dan RES) dari `support-zona-1h-bt/data/hasil.json`; S1/S2 4H dari `siklus-swing-conviction` hanya pembanding.

**Data (semuanya sudah ada di laptop, kecuali yang ditandai DB):**
- 194 kartu conviction Solana (kartu pertama per token) + harga kartu: `support-zona-bt/data/kartu.json` dan `perKartu` di `support-zona-1h-bt/data/hasil.json` (`hargaKartu`, `lilin1Sebelum`, `nZona1`, `lilin4Sebelum`, `nZona4` — dihitung skrip lama dengan `zonaSr()` baku, kekuatan ≥ 2, hi ≤ 0,97 × harga, hi ≥ 0,4 × harga; saya pakai apa adanya, tidak dihitung ulang).
- Lilin 1H sebelum kartu: `support-zona-1h-bt/data/lilin1h-pra.json`; lilin 1H/4H sesudah kartu (≤ kartu + 14 hari): `support-zona-bt/data/lilin.json`.
- Hasil per kartu: `support-zona-1h-bt/data/hasil.json` (a2_e3, a2_res, a_e3, a_res, c_e3), `siklus-swing-conviction/data/hasil.json` (S1.roi, S2.roi, BH, MEK1.roi).
- **DB server (readonly, satu sesi ssh, kueri ringan, nice 15):** `kol_alert` chain solana untuk 198 CA kartu (caller, arah, teks, waktu); `buku_call` + `buku_call_hasil` sejak 21 Ags (rekonstruksi rapor KOL as-of); `skor_rug` untuk token_id kartu; `token_snapshots` MAX(price_usd) 7 hari sebelum kartu; `kol_alert` + `kol_fomo_events` semua chain sejak 3 Sep (meta tema as-of); `tokens.name` untuk 198 token. Tidak menulis apa pun di server.

**Acuan waktu** = 25 Sep 20:55 WIB (`ACUAN_MS = 1790344500000`, sama dengan riset sebelumnya). **In-sample** = kartu < 20 Sep 00:00 WIB (144 kartu). **HOLDOUT** = kartu ≥ 20 Sep (50 kartu, belum matang, umur median ± 2 hari — hanya ditandai, bukan dasar keputusan). **Matang** = kartu + 14 hari ≤ acuan.

**Definisi "caller kartu"** (sama dengan daftar KOL yang muncul di kartu produksi, `h.kol` di `evaluasiPemicu`): semua handle `kol_alert` chain solana dengan alert BELI pada CA itu dalam 14 hari ≤ waktu kartu (termasuk handle pemicu).

**Saringan — tiap syarat dinilai AS-OF waktu kartu (tanpa data sesudahnya):**

| kode | syarat | sumber & aturan persis |
|---|---|---|
| **F1** grafik terbentuk (**1H, utama**) | `lilin1Sebelum` ≥ 5 DAN `nZona1` ≥ 1 | field dari `support-zona-1h-bt/data/hasil.json` (zonaSr baku pada lilin 1H yang sudah tutup sebelum kartu) |
| F1-4H (pembanding) | `lilin4Sebelum` ≥ 5 DAN `nZona4` ≥ 1 | field yang sama, versi 4H |
| **F2** KOL berkualitas | ≥ 1 caller kartu dengan rapor as-of: `nDinilai` ≥ 5 (BATAS_RAPOR.minN) DAN `pct2x` ≥ **acuan populasi as-of** | rapor = `hitungRaporKol(nowMs = waktu kartu, 14 hari)` dari `src2/belajar/kolRapor.ts` dijalankan ulang di laptop atas ekspor `buku_call`/`buku_call_hasil` (logika `susunEpisode` + aturan "hasil hanya untuk beli ≥ 24 j sebelum now" disalin persis). Acuan populasi as-of = % episode ≥ 2× dari SEMUA episode yang dinilai dalam jendela 14 hari itu (gabungan, bukan rata-rata per KOL). F2b (informatif) = ≥ 1 caller berlabel `bagus` menurut `labelKol` (pct2x ≥ 40 % dan median ≥ 1,5×). |
| **F3** KOL masih pegang | TIDAK ADA caller kartu yang punya alert JUAL (arah jual/sell) pada CA itu sebelum waktu kartu dengan `infoJualAlert(teks).porsi` ≥ 1 **atau** porsi tidak terbaca (null → dianggap jual habis, konservatif) | `kol_alert` solana; F3b (informatif, longgar) = hanya porsi ≥ 1 yang menggugurkan |
| **F4** tidak di pucuk | `hargaKartu` ≤ 0,7 × puncak 7 hari sebelum kartu | puncak 7 hari = maks dari: high lilin 1H yang **sudah tutup** ≤ kartu dan buka ≥ kartu − 7 hari (`lilin1h-pra.json`), high lilin 4H yang sudah tutup ≤ kartu dan buka ≥ kartu − 7 hari (`lilin.json`), MAX(price_usd) `token_snapshots` dengan ts ∈ [kartu − 7 hari, kartu]. Bila tidak ada satu pun → puncak = harga kartu → **tidak lolos** (token baru lahir = di pucuk). |
| **F5** holder sehat | baris `skor_rug` terakhir dengan `pada` ≤ kartu (konteks apa pun) punya `skor` ≤ 55 | tidak ada baris → **UNKNOWN**: dilaporkan terpisah, tidak dianggap lolos. Tabel `skor_rug` baru ada sejak Profit v1 (± 15–17 Sep), jadi mayoritas kartu in-sample diperkirakan UNKNOWN. |
| F6 narasi (bonus, bukan syarat) | keluarga meta kartu (`cocokKeluarga(symbol, tokens.name)`) termasuk meta "ramai" as-of kartu | meta ramai = `hitungMetaTema(now = waktu kartu)` disalin ke laptop atas ekspor `kol_alert` (semua chain) + `kol_fomo_events` buy 24 jam sebelum kartu, memakai ambang config bawaan (nAlert6j ≥ 8, momentum ≥ 1,8, nToken24j ≥ 4). Penyimpangan: `dm_pantau` fomomulti dan lookup `tokens` per alert TIDAK ikut (kueri berat); keluarga dicocokkan dari symbol/nama alert sendiri. |

**Gabungan yang diuji (ditetapkan sekarang):** G1 = F1 ∧ F2 ∧ F3 ∧ F4 ∧ F5 (F5 UNKNOWN = tidak lolos); G2 = F1 ∧ F3 ∧ F4; G3 = F1 ∧ F2. Ditambah versi 4H: G1-4H, G2-4H, G3-4H (F1 diganti F1-4H). F6 hanya dilaporkan sebagai pemecah tambahan atas kartu lolos G2.

**Ukuran hasil per kartu (dari data yang sudah ada, tidak dihitung ulang kecuali puncak 14 hari):**
1. `P14` = puncak 14 hari ÷ harga kartu: maks high lilin 1H `lilin.json` dengan buka ≥ kartu − 1 jam dan buka < kartu + 14 hari, dibagi `hargaKartu`. Dilaporkan median dan % ≥ 2×.
2. `a2_e3`, `a2_res` (zona 1H, ukuran utama S/R); `S1.roi`, `S2.roi` (siklus 4H, pembanding); `BH` beli-tahan 14 hari (net, fee 3 %+3 %).
3. Untuk tiap syarat sendiri dan tiap gabungan: n lolos / tidak lolos / UNKNOWN, dan untuk kelompok lolos vs tidak lolos: median P14, % P14 ≥ 2×, rata-rata & median a2_e3, a2_res, S1, S2, BH. Selisih lolos − tidak lolos (rata-rata) dengan **CI90 bootstrap** (5000 iterasi, seed 7, resampling masing-masing kelompok) untuk P14 (dalam log2), % ≥ 2×, a2_e3, S1, BH. In-sample utama; holdout ditandai belum matang.

**Aturan keputusan (ditetapkan sekarang):** sebuah saringan/gabungan dianggap "memisahkan" hanya bila, in-sample, (i) selisih lolos − tidak lolos untuk **a2_e3** > 0 dengan CI90 di atas 0, **dan** (ii) selisih % P14 ≥ 2× > 0 dengan CI90 di atas 0, **dan** (iii) arah selisih di holdout tidak berlawanan (holdout hanya pengecekan arah). Selain itu = tidak terbukti. Jumlah irisan yang dilaporkan banyak (6 syarat + 6 gabungan × 5 ukuran), jadi satu CI yang kebetulan tidak mencakup 0 tidak dijadikan dasar. Tidak ada usulan live dari riset ini; paling jauh usulan paper.

**Contoh untuk pemilik:** 5 kartu lolos G1 (bila < 5, ditambah dari G2) dipilih mekanis: diurutkan menurut waktu kartu, diambil merata (indeks 0, n/4, n/2, 3n/4, n−1). Ditulis nama token, alasan lolos tiap syarat (angka), dan hasil (P14, a2_e3, S1, BH).

**Keterbatasan yang sudah diketahui sebelum hitung:** rapor KOL as-of adalah rekonstruksi (job `kol_rapor` produksi baru ada sejak 23 Sep; `buku_call` bisa berisi backfill yang tidak tersedia real-time); F5 mayoritas UNKNOWN; 194 kartu dengan ±40 % lolos F1 → subset kecil, CI lebar; holdout belum matang.

**AMANDEMEN 22:40 WIB (sesudah inspeksi cakupan data ekspor, SEBELUM satu pun saringan dihitung).** `buku_call_hasil` hanya berisi penilaian untuk call ≥ 20 Sep (dinilai 23–25 Sep; 2 648 baris dari 128 465 buy). Jadi rekonstruksi `hitungRaporKol` as-of menghasilkan `nDinilai = 0` untuk semua caller pada kartu < 21 Sep → **F2 (definisi kolRapor) = UNKNOWN untuk seluruh in-sample** dan hanya bisa dinilai di holdout. `buku_call` sendiri baru mulai 3 Sep 16:48, jadi jalur "rapor dari alert sebelum 4 Sep" juga kosong. Supaya F2 tetap teruji, ditambah **F2-ALT** (proksi as-of, hanya dari `kol_alert` chain solana, 7 764 baris 25 Ags–25 Sep): episode = beli pertama per (handle, CA) dengan `pada` ∈ [kartu − 14 hari, kartu − 24 jam] dan `mcap_usd` ada; **hit** = ada alert lain (handle mana pun, beli/jual) pada CA yang sama dalam 24 jam sesudahnya dengan `mcap_usd` ≥ 2 × mcap beli itu. Per caller: `nDinilai` ≥ 5 dan pct hit ≥ acuan populasi as-of (gabungan semua episode dalam jendela itu). Proksi ini **kurang-hitung** 2× yang tidak disertai alert lain, tetapi sama untuk semua KOL. G1/G3 dihitung dengan F2-ALT sebagai pengganti F2 (G1 menuntut F2-ALT lolos); F2 asli tetap dilaporkan (UNKNOWN in-sample, dinilai di holdout). Juga dilaporkan **F2-NOW** (INFORMATIF, BUKAN as-of: rapor `kv kol_rapor` produksi 25 Sep 22:31 WIB dipakai untuk semua kartu — mengandung look-ahead, tidak dipakai untuk keputusan).

---

## HASIL (ditulis 25 Sep 2026 22:40 WIB, sesudah skrip dijalankan)

Riset di laptop. Server hanya dibaca satu kali (readonly, `nice -n 15`, 12 dtk + 0,4 dtk; berkas /tmp dihapus). Tidak ada perubahan `src2/`, config, atau commit. Skrip: `pemilih.cjs`; ekspor: `ekspor-server.cjs`; keluaran: `data/hasil.json`, `data/ringkasan.md` (tabel lengkap in-sample / holdout / matang + tabel per kartu).

### Jawaban singkat

**Tidak ada saringan atau gabungan yang memisahkan kartu bagus dari buruk menurut aturan keputusan pra-registrasi (0 dari 22 yang diuji).** Angka in-sample (144 kartu, 4–19 Sep):

| saringan | lolos / tidak / ? | ≥ 2× dalam 14 h: lolos vs tidak (Δ, CI90) | a2_e3 rata-rata: lolos vs tidak (Δ, CI90) | S1 | beli-tahan 14 h | holdout ≥ 2× (n lolos) |
|---|---|---|---|---|---|---|
| **F1 grafik 1H** (≥ 5 lilin, ≥ 1 zona) | 44 / 100 | **50 % vs 61 %** (−11, [−25,4; +0,6]) | +14,8 % vs 0,0 %* (+14,8, [−10,8; +39,0]) | −18,6 % vs −0,7 % | −18,7 % vs +120,6 % | 27 % vs 67 % (11) |
| F1-4H (pembanding) | 28 / 116 | **39 % vs 62 %** (−23, [−39,8; −6,2]) | −1,0 % vs +5,9 % | −23,4 % vs −2,1 % | −43,6 % vs +107,5 % | 33 % vs 63 % (9) |
| F2 rapor kolRapor as-of | 0 / 0 / **144** | tidak bisa dinilai in-sample | | | | 58 % vs 53 % (19; 14 ?) |
| F2-ALT proksi hit as-of | 90 / 51 / 3 | 57 % vs 59 % (−2, [−18,1; +10,1]) | +2,9 % vs +4,7 % ([−20,1; +15,6]) | −15,1 % vs +8,1 % | −12,7 % vs +241,1 % | 61 % vs 50 % (36) |
| **F3 KOL masih pegang** | 122 / 22 | **61 % vs 41 %** (+20, **[+0,7; +38,3]**) | **+1,2 % vs +22,8 %** ([−56,7; +9,5]) | −3,5 % vs −21,2 % | +103,5 % vs −62,7 % [+28; +377] | 61 % vs 50 % (38) |
| F4 tidak di pucuk (≤ 0,7 × puncak 7 h) | 46 / 98 | 59 % vs 57 % ([−14,4; +16,1]) | +5,7 % vs +4,0 % ([−15,7; +20,8]) | −6,3 % vs −6,2 % | −16,7 % vs +122,5 % | 58 % vs 58 % (19) |
| F5 skor rug ≤ 55 | 25 / **0** / 119 | tidak ada kartu gagal: skor as-of maks 44 | | | | 24 / 0 / 26 |
| F6 meta ramai (bonus) | 10 / 134 | 60 % vs 57 % | −9,0 % vs +5,5 % ([−33,7; −0,4]) | +12,1 % vs −7,6 % | +85,9 % vs +77,5 % | 33 % vs 61 % (6) |
| **G1 = F1∧F2-ALT∧F3∧F4∧F5** | **1** / 24 / 119 | GB: P14 1,96×, a2_e3 −48,5 % | | | | 1 (GHOSTCAT: −83 %) |
| **G2 = F1∧F3∧F4** | 15 / 129 | 60 % vs 57 % ([−18,9; +23,7]) | **−11,5 % vs +6,4 %** ([−53,5; +25,4]) | −9,2 % vs −5,9 % | +12,6 % vs +85,7 % | **0 % vs 62 %** (3) |
| **G3 = F1∧F2-ALT** | 18 / 123 / 3 | **28 % vs 62 %** (−34, **[−51,6; −14,1]**) | +14,6 % vs +1,9 % ([−30,6; +55,3]) | −3,8 % vs −7,1 % | −0,6 % vs +90,8 % | 0 % vs 60 % (2) |
| G2-4H | 9 / 135 | 56 % vs 58 % | −12,9 % vs +5,7 % | −23,7 % vs −5,0 % | −25,7 % vs +85,0 % | 0 % vs 59 % (1) |
| G3-4H | 12 / 129 / 3 | 25 % vs 60 % ([−56,0; −13,6]) | +7,0 % vs +3,2 % | −10,9 % vs −6,3 % | −48,2 % vs +91,0 % | 0 % vs 59 % (1) |

\* Kartu tanpa zona 1H tidak pernah masuk a2, jadi a2_e3 "tidak lolos F1" = 0 menurut definisi; perbandingan a2_e3 untuk F1 tidak informatif. Untuk saringan lain, a2_e3 dibandingkan pada kartu yang sama-sama bisa masuk a2 hanya di analisis pasca-hasil (di bawah).

**Pembacaan:**
1. **Grafik yang terbentuk (F1) memilih token yang lebih tua dan LEBIH JARANG naik 2×** — 1H: 50 % vs 61 %; 4H: 39 % vs 62 % (CI90 di bawah 0). Umur token median saat kartu hanya 2,5 jam; yang sudah punya grafik adalah sisa yang tidak/belum meledak. Versi 1H "kurang buruk" daripada 4H (50 % vs 39 % runner; a2_e3 +14,8 % vs −1,0 %) tetapi tetap tidak mengangkat hasil S/R di atas nol dengan CI. Holdout 1H: 27 % vs 67 % (11 kartu, umur median 2,5 hari, belum matang).
2. **F3 (tidak ada KOL yang sudah jual habis) adalah satu-satunya yang memisahkan runner:** 61 % vs 41 % naik 2× (CI90 [+0,7; +38,3]), S1 −3,5 % vs −21,2 %, beli-tahan +103,5 % vs −62,7 % (CI [+28; +377]; tanpa 2 terbaik −33 % vs −77 %; KNOTS & PAID ada di kelompok lolos). Holdout searah (61 % vs 50 %). **Tetapi gagal syarat (i):** hasil S/R a2_e3 justru **+1,2 % (lolos) vs +22,8 % (tidak lolos)**. Alasannya di bawah (pasca-hasil): kartu yang KOL-nya sudah jual adalah kartu yang harganya sudah turun ke support, sehingga tangga zona 1H terisi dan memantul. Jadi F3 memilih runner untuk BELI-TAHAN, bukan untuk metode S/R.
3. **F2 (rapor KOL) tidak bisa diuji as-of di in-sample** (`buku_call_hasil` hanya menilai call ≥ 20 Sep). Di holdout (36 kartu yang bisa dinilai) rapor asli tidak memisahkan: 58 % vs 53 % naik 2×, a2_e3 −6,3 % vs +1,8 %. Proksi F2-ALT (as-of dari aliran `kol_alert`) juga tidak memisahkan (57 % vs 59 %), dan **G3 = F1∧F2-ALT justru signifikan lebih buruk** untuk runner (28 % vs 62 %, CI [−51,6; −14,1]). KOL dengan hit tinggi 14 hari terakhir tidak menandai kartu yang naik.
4. **F4 tidak memisahkan** (59 % vs 57 %). 45 kartu tidak punya lilin sebelum kartu (42 di antaranya masih punya snapshot); rasio harga/puncak 7 h median 0,94 — mayoritas kartu memang di pucuk, tetapi yang tidak di pucuk tidak lebih baik. Beli-tahan malah lebih rendah (−16,7 % vs +122,5 %: runner KNOTS/PAID dibeli di pucuk momentum).
5. **F5 tidak bisa memisahkan apa pun:** dari 49 kartu yang punya `skor_rug` as-of (semua ≥ 14 Sep), skor tertinggi 44; tidak satu pun > 55. Di kartu conviction, skor rug bukan pemisah — semua token yang sampai jadi kartu sudah "bersih" menurut skor itu. 119 dari 144 in-sample UNKNOWN.
6. **F6 (meta ramai) negatif** untuk S/R (−9,0 % vs +5,5 %, CI [−33,7; −0,4]) — satu dari banyak irisan, tidak dijadikan dasar; tetapi jelas bukan bonus.
7. **Gabungan G1 hanya meloloskan 1 kartu in-sample (GB, rugi) dan 1 holdout (GHOSTCAT, rugi).** G2 (15 kartu) a2_e3 −11,5 % vs +6,4 %; holdout 3 kartu semuanya tidak naik 2×. Semakin banyak syarat, semakin buruk — bukan semakin baik.

### Contoh untuk diperiksa pemilik (mekanis: semua kartu G1, lalu G2 diambil merata menurut waktu; harga = harga kartu, MC = mcap alert)

| token | CA | kartu (WIB) | MC | lolos karena | hasil 14 h |
|---|---|---|---|---|---|
| **GB** (G1) | `9GEUA6pXNmf1c8nujWRoJDq17K8gfMyWBNp5d9cfw8xG` | 18 Sep 05:53 | 332k | F1: 31 lilin 1H, 1 zona · F2-ALT: inyourwalls 30 % (n 10) ≥ acuan 26,6 % · F3: 2 caller, 0 jual · F4: harga 37 % dari puncak 7 h · F5: skor rug 6 (31 j sebelum) | puncak 1,96× · a2_e3 **−48,5 %** · a2_res −22,8 % · S1 −53,6 % · beli-tahan −74,5 % |
| **GHOSTCAT** (G1, HOLDOUT) | `BVdbH7PLTSQxBssqvWTxVDoA8qfsztdVtMsZQSS9CScZ` | 22 Sep 23:34 | 586k | F1: 17 lilin 1H, 2 zona · F2-ALT: the__solstice 40 % (n 10) ≥ 22,3 % · F3: 2 caller, 0 jual · F4: 54 % dari puncak · F5: skor 36 · F6: kucing (tidak ramai) | puncak 1,54× · a2_e3 **−83,3 %** · S1 −24,1 % · beli-tahan −87,1 % |
| CTO (G2) | `8K5X85PAJHAAVSvYaAzgVPPAPsqqHmvx16ZyBiscYF8L` | 04 Sep 00:45 | 5,74M | F1: 57 lilin, 1 zona · F3: 1 caller, 0 jual · F4: 56 % dari puncak · F5 UNKNOWN | puncak 3,44× · a2_e3 **+194 %** (3×) · a2_res −35,3 % · S1 −89,1 % · beli-tahan −95,5 % |
| REDACTED (G2) | `Ga5ErptAQ5oHwB7G195UEq9FeJ5UNDoV9SCRCpebFeG7` | 07 Sep 01:43 | 661k | F1: 250 lilin, 3 zona · F3: 3 caller, 0 jual · F4: 26 % dari puncak | puncak 1,17× · a2_e3 **−87,5 %** · S1 −85,8 % · beli-tahan −93,4 % |
| 2he (G2) | `7LNfxxMAu5sNbg4uY5Kuu5Tvg6CsQGUo4ASkD79Xpump` | 11 Sep 07:01 | 292k | F1: 1 434 lilin, 3 zona · F3: 2 caller, 0 jual · F4: 61 % dari puncak | puncak 2,13× · a2_e3 0 (tangga tidak terisi 7 hari) · beli-tahan −42,1 % |
| STAR (G2) | `StargWr5r6r8gZSjmEKGZ1dmvKWkj79r2z1xqjFstar` | 16 Sep 07:05 | 1,98M | F1: 242 lilin, 3 zona · F3: 1 caller, 0 jual · F4: 39 % dari puncak | puncak 1,00× · a2_e3 **−51,1 %** · S1 −48,1 % · beli-tahan −71,0 % |
| JIRACHI (G2, HOLDOUT) | `HMD6LV9hj6SdSKF4oTd7dYTVUhVL8MzYvPZYgb7BQSrW` | 25 Sep 09:12 | 389k | F1: 16 lilin, 1 zona · F3: 1 caller, 0 jual · F4: 44 % dari puncak | puncak 1,04× (baru 12 jam) · a2_e3 −63,7 % · beli-tahan −73,2 % |

Daftar lengkap 15 kartu G2 in-sample: CTO (+194 %), CATE (0, tidak terisi; beli-tahan +284 %), SOLCAT (−90 %), AGI (−87 %), REDACTED (−87 %), AGENTHQ (−12 %), NEARKAT (+19 %; beli-tahan +782 %), INCOGINU (+194 %), 2he (0), SAILOR (−71 %), CRUISE (−70 %), DREGG (0), STAR (−51 %), TACZ (−64 %), GB (−48 %). Tiga menang, delapan rugi, tiga tidak terisi, satu kecil.

### PASCA-HASIL (tidak dipra-registrasi; informasi, bukan dasar memilih)

**Di dalam 44 kartu in-sample yang lolos F1 (satu-satunya kelompok yang bisa masuk a2)** — 35 terisi, a2_e3 rata-rata +14,8 % (masuk saja +18,6 %), 15 untung:

| pemecah dalam F1 | lolos / tidak | a2_e3 lolos vs tidak (CI90) | untung | ≥ 2× | S1 | beli-tahan |
|---|---|---|---|---|---|---|
| F3 KOL masih pegang | 30 / 14 | **+5,0 % vs +35,9 %** [−88,8; +25,0] | 8 / 7 | 60 % vs 29 % | −21,0 % vs −13,6 % | −6,1 % vs −45,7 % |
| F4 tidak di pucuk | 25 / 19 | +10,4 % vs +20,6 % | 8 / 7 | 48 % vs 53 % | −7,0 % vs −33,9 % | −7,4 % vs −33,5 % |
| F2-ALT | 18 / 24 | +14,6 % vs +10,0 % | 7 / 7 | 28 % vs 67 % | −3,8 % vs −25,7 % | −0,6 % vs −27,2 % |
| F6 meta ramai | 3 / 41 | −29,9 % vs +18,1 % | 0 / 15 | 33 % vs 51 % | | |
| F3∧F4 (= G2) | 15 / 29 | **−11,5 % vs +28,5 %** [−86,4; +13,8] | 3 / 12 | 60 % vs 45 % | −9,2 % vs −23,5 % | +12,6 % vs −34,8 % |

- **Kebalikan hipotesis F3 untuk S/R:** 7 dari 14 kartu F1 yang KOL-nya sudah jual habis menang di a2_e3 (STONK, 🎒, RAYCAT, METCAT, AMBA, biketyson, KNOB — semuanya 3× atau resistance), sementara 8 dari 30 yang KOL-nya masih pegang. Mekanismenya masuk akal: KOL jual → harga turun ke zona → tangga terisi → pantulan. Ini bukan sinyal untuk dipakai (tidak dipra-registrasi, CI mencakup 0, holdout kecil), hanya menunjukkan bahwa "KOL masih pegang" bukan pemilih untuk metode support.
- **F3 memilih runner beli-tahan, bukan swing:** kartu tanpa jual KOL sebelum kartu memuat KNOTS (+13 617 %), PAID, LinkedInu; rata-rata beli-tahan +103,5 % vs −62,7 %. Tanpa 2 terbaik −33 % vs −77 %.
- **KOL "hit tinggi" (F2-ALT) di dalam F1 justru lebih jarang 2× (28 % vs 67 %).** Kemungkinan: KOL yang sedang panas memicu kartu di token yang sudah naik.

### Keterbatasan

1. **F2 tidak teruji as-of di in-sample.** `buku_call_hasil` hanya menilai call ≥ 20 Sep. Proksi F2-ALT bukan definisi kolRapor (hit hanya terdeteksi bila ada alert lain ≥ 2× mcap dalam 24 j; acuan populasi 27–38 %, median 32 %). F2-NOW (rapor produksi 25 Sep, look-ahead) juga tidak memisahkan (8 lolos; 63 % vs 57 %) — hanya konteks.
2. **F5 hanya ada untuk 49 kartu (≥ 14 Sep) dan tidak pernah gagal.** Skor rug tidak bisa dipakai memilih di antara kartu conviction.
3. **Subset kecil, CI lebar:** F1 44 kartu, G2 15, G3 18, G1 1. Dengan 22 saringan × 6 ukuran × 3 irisan, beberapa CI yang tidak mencakup 0 (F3 ≥ 2×, F6 a2_e3, G3 ≥ 2×, F1-4H ≥ 2×) diharapkan muncul kebetulan; hanya F3 yang searah di holdout, dan ia gagal pada ukuran utama S/R.
4. **a2_e3 = 0 untuk tangga yang tidak terisi 7 hari** (9 dari 44 kartu F1 in-sample). Rata-rata a2_e3 mencampur "tidak masuk" dan "masuk". Median a2_e3 hampir selalu 0 karena itu.
5. **Holdout belum matang** (umur median 2,5 hari; JIRACHI baru 12 jam). Arah holdout hanya pengecekan tanda.
6. **Meta F6** tanpa `dm_pantau` fomomulti dan tanpa lookup `tokens` per alert (kueri berat di server 1 core); 57 dari 194 kartu punya keluarga meta.
7. **Puncak 14 hari** dari lilin 1H GMGN (high), bukan harga yang bisa dijual; 2× "tersentuh" ≠ 2× terealisasi.
8. **Contoh:** pra-registrasi meminta 5; karena G1 hanya 2 kartu, ditambah G2 pada indeks merata (0, n/4, n/2, 3n/4, n−1) sehingga totalnya 7 — semuanya ditampilkan, tidak dipilih tangan.

### Kesimpulan & rekomendasi (MODE HANYA DATA tetap; tidak ada yang dinyalakan)

1. **Kelima saringan yang diusulkan tidak memilih kartu conviction yang bagus untuk metode S/R 1H.** Yang paling dekat dengan "memilih" (F3: tidak ada KOL yang sudah jual) memilih runner untuk beli-tahan, dan justru berlawanan untuk masuk di support. Gabungan semua syarat meloloskan 1 kartu, dan kartu itu rugi.
2. **Grafik terbentuk (1H maupun 4H) menyaring KELUAR runner** karena runner conviction lahir 2–3 jam sebelum kartu. 1H lebih longgar (44 vs 28 kartu, 50 % vs 39 % runner) tetapi tidak mengubah kesimpulan.
3. Pemilihan "yang bagus" oleh pemilik di grup Gan Crypto, bila memang berhasil, memakai informasi yang **tidak ada di lima syarat ini** (narasi, komunitas, gaya KOL, konteks X). Cara mengujinya bukan menambah syarat mekanis lagi, melainkan **mencatat pilihan manusia** (kartu mana yang pemilik anggap bagus, saat kartu muncul) dan mengukurnya dengan cara yang sama 14 hari kemudian — sesuai catatan `pola-harga-gagal.md` (meniru manusia = ukur dengan horizon dan exit MEREKA).
4. Tidak ada usulan paper/live dari riset ini.

### Berkas

| berkas | isi |
|---|---|
| `ekspor-server.cjs` | ekspor readonly (dijalankan sekali di server via /tmp, lalu dihapus): `kol_alert` per CA, `token_snapshots` puncak 7 h, `skor_rug`, `tokens.name`, `buku_call` + `buku_call_hasil` sejak 21 Ags, `kol_alert` + `kol_fomo_events` semua chain untuk meta |
| `pemilih.cjs` | `node docs/riset/skrip/pemilih-conviction/pemilih.cjs` — salinan fungsi murni `kolRapor` (susunEpisode/hitungRaporKol/labelKol), `infoJualAlert`, `cocokKeluarga`/`hitungMetaTema` (tanpa dm_pantau); saringan, gabungan, bootstrap CI90 (5000, seed 7), aturan keputusan, contoh mekanis |
| `data/hasil.json` | `cakupan`, `ringkasan` (per saringan × in-sample/holdout/matang: n, median, % ≥ 2×, rata-rata a2_e3/a2_res/S1/S2/BH, selisih + CI90), `keputusan`, `contoh`, `perKartu` (semua bendera, alasan per syarat, caller, jual sebelum kartu, puncak 7 h, skor rug, meta, hasil) |
| `data/ringkasan.md` | tabel lengkap + tabel per kartu (bendera F1…F6, P14, a2_e3, S1, BH) |
| `data/ekspor-server.json.gz` (5,7 MB; 38 MB terurai), `data/alert-solana.json.gz` (0,3 MB), `data/kartu-min.json` | ekspor mentah; `pemilih.cjs` membaca langsung dari `.gz` (rerun dari gz dicek: keputusan & angka utama sama) |
