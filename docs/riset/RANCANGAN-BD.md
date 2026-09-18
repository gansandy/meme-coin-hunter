# RANCANGAN BD — alur MEMEBADI dikodekan apa adanya (pra-registrasi, 18 Sep 2026)

**Ditulis SEBELUM satu pun angka backtest dilihat.** Sumber: `docs/riset/memebadi-cara-kerja.md` (commit 0640ec9),
khususnya §2 (provenance gerbang dengan ambang tersurat), §3 (alur ujung ke ujung), §5 (pelajaran entri), §6 (tiga pola).
Pembekuan ambang: `src2/keputusan/aturanVersi.ts` → **BD-2** (`BD_DIP2TAHAP`). `BD-1` yang sudah ada adalah ambang
**naik-status sumber** (`BD_SUMBER`, docs/riset/sumber-badi.md) dan TIDAK disentuh rancangan ini.

Perintah pemilik: *"pelajari cara kerja bot mereka, lalu pakai."* Karena itu BD **bukan** varian hasil optimasi kami —
BD adalah **alur mereka**, dengan **angka mereka**, diuji dengan mesin uji dan model biaya kami. Setiap kali dokumen
studi tidak menyebut sebuah angka, angka penggantinya ditandai **"angka kami"** di bawah dan tidak boleh disetel ulang
setelah hasil terlihat (kalau meleset → **BD-3**, bukan edit di tempat).

---

## 0. Pengakuan bias — kasus desain yang SUDAH dilihat

Kronologi §4 dokumen studi memuat **12 token** yang hasilnya sudah kami baca sebelum ambang ini dikarang. Semuanya
**BUKAN validasi out-of-sample** untuk BD:

| # | token | yang sudah kami lihat |
|---|---|---|
| 1 | **XP** | beli dip −80 % dari ATH, umur 36 mnt, ringkasan 🟢 24× |
| 2 | **GB** | forensik → area entri → "kejemput" (limit order) → 🟢 2,5× |
| 3 | **RYLO** | breakout + retest, DCA di support, 🟢 4× lalu −87 % dari ATH |
| 4 | **HUHCAT** | MC $498k dekat batas, momentum −31 %, 🟢 4× |
| 5 | **S** | asal dari anggota, bukan mesin, 🟢 5× |
| 6 | **FATPARROT** | MC $4,25k, perilaku dev (dex paid, LP kunci), ATH $5 jt |
| 7 | **CMDT** | alert 🟡 81 % → forensik bundler/sniper → "skip" |
| 8 | **WIFBIKE** | contoh dua tahap bekerja: tersentuh → jebol −3 % → END OF RUN |
| 9 | **SPORTS** | kontrak bersih tetapi volume 1 j mati → SKIP |
| 10 | **MOBI** | skor 88 % tetap ditolak kurator manusia |
| 11 | **NUT** | kartu breakout dipakai sebagai pemicu → 🔴 |
| 12 | **LCAT** | "Entry Area 28k–30k" ditulis prospektif lalu dilanggar sendiri → 🔴 |
| 13 | **ZEREBLAST** | syarat reclaim tidak terpenuhi → tidak ada entri |
| 14 | **BIKETYSON** | kartu "−50 %" bukan akhir cerita → 🟢 6,7× |

Ditambah kasus desain repo yang berlaku untuk semua ambang: **ARGUS, OPTIMUS, MUSEBOOK**.

Konsekuensi yang ditegakkan: **evaluasi BD hanya sah dari baris `observasi_ledger` varian `BD` yang dicatat SESUDAH
waktu pembekuan BD-2.** Backtest 15 hari di §6 adalah **eksplorasi desain**, bukan bukti out-of-sample — ia dipakai
untuk memutuskan apakah varian ini layak dipasang sebagai paper, dan vonisnya wajib dicetak di kartu pertama.

---

## 1. Semesta kandidat (Solana saja)

Dokumen §3 sumber A/B/C. Padanan kita, **sumber tiap kandidat WAJIB dicatat**:

| kode sumber | padanan kita | padanan mereka |
|---|---|---|
| `baru` | `tokens.first_seen_at` dalam 72 j (pair baru) | A. pemindai pasangan baru BADIDOG tiap menit |
| `trending` | `dex_trending` (DexScreener/GMGN) | A/B. hot-searches GMGN |
| `xsebut` | `x_sebut` — **≥ 3 akun X unik** menyebut CA dalam ≤ 72 j | B. X-SHILL RADAR (≥ 3 akun X unik) |
| `kol` | `kol_alert` arah beli | C. setoran anggota / call |
| `badi` | `badi_pesan` dengan `backfill = 0` (pesan live) | grup mereka sendiri |

Syarat semesta (ambang MEREKA):
- chain **solana**;
- umur pool **≤ 72 jam** (`pair_created_at`; kalau kosong → `first_seen_at`, ditandai `umurSumber`);
- **MC $40.000–$500.000** as-of (gerbang `marketcap_range` mereka sekaligus batas semesta).

Ambang shill alternatif mereka ("1 akun ≥ 50k follower") **TIDAK dikodekan**: kami tidak menyimpan jumlah follower →
`❔`, dan `x_sebut` hanya dipakai lewat jalur ≥ 3 akun unik.

---

## 2. Delapan gerbang fast (ambang tersurat mereka)

Provenance: `[General/2099, 15 Sep]` + `[CA grade A/341 & /354, 6 Sep]`. Satu **❌ = REJECT**.

| # | gerbang | ambang MEREKA | modul kita | jenis |
|---|---|---|---|---|
| 1 | `likuiditas` | hard **$10k** (kartu 15 Sep; versi 6 Sep: $6k), soft **$20k** | `token_snapshots.liquidity_usd` | **WAJIB** |
| 2 | `rasio liq/MC` | **≥ 3 %** | snapshot liq ÷ mcap | **WAJIB** |
| 3 | `marketcap_range` | **$40k–$500k** | snapshot mcap | **WAJIB** |
| 4 | `top10 konsentrasi` | **warn > 30 %** | `skorRug`/`distribusi` (komponen top-10) | **WARN** |
| 5 | `churn_bot` | **> 5 swap/holder/jam** ATAU **vol24/MC > 10×** | snapshot vol24 ÷ mcap; swap/holder dari tape bila ada | **WAJIB** |
| 6 | `renounced` | mint/freeze authority Solana harus sudah dilepas | `skorRug` komponen "mint/freeze authority Solana aktif" | **WAJIB** |
| 7 | `extensions` | tidak ada extension berbahaya (pajak/hook/freeze) | `skorRug` komponen pajak + `security_json` | **WAJIB** |
| 8 | `rugcheck` | bersih | `skorRug`: `keras = true` ATAU **skor ≥ 60** (*angka kami*) | **WAJIB** |

**Aturan UNKNOWN (ditegakkan, bukan basa-basi).** Gerbang WAJIB yang tidak terukur = `❔` → kandidat **tidak pernah
lolos**; statusnya `observasi` di `observasi_ledger` dan **tidak boleh** menghasilkan entry. Gerbang WARN (#4) yang
tidak terukur dicatat `❔` dan **tidak memblokir** — sebuah gerbang yang di sistem mereka pun hanya memperingatkan
tidak boleh menolak lewat pintu belakang.

**Gerbang OR (#5, #7).** Bila ≥ 1 limb terukur dan tidak melanggar → gerbang **lolos dengan cakupan parsial**
(dicatat `cakupanLimb`). Bila **tidak satu pun** limb terukur → `❔`. Ini ditulis di muka supaya "cakupan buruk"
tidak diam-diam berubah menjadi "lolos".

**Yang sengaja TIDAK dikodekan** (dokumen menyebut, kita tak punya kolomnya): DEEP 5 pemeriksaan (fresh48h, top10
exit, saldo < 2 SOL, fresh-rel, fee dev vs patokan), `pump_ekstrem` (di dokumen bukan gerbang bernama), dan "patokan
fee dev ≈ MC ÷ 10 SOL". Semuanya dicatat sebagai `❔ deep` di kartu, tidak pernah sebagai lolos.

**Modul yang dipakai apa adanya, tanpa duplikasi:** `keputusan/skorRug.ts`, `keputusan/gerbang/distribusi.ts` (label),
`keputusan/bundleSkor.ts` (label), `keputusan/kualitasVolume.ts` (label), `belajar/scanGrup.ts` (bila aktif).

---

## 3. Entry — Pola 1 + Pola 2 digabung (satu-satunya jalur entry BD)

Dokumen §6 Pola 1 (dip 50–80 % dari ATH pada volume yang masih hidup) **dan** Pola 2 (support dua tahap dengan batas
batal tegas). BD menuntut **keduanya**, berurutan — itulah gabungan yang bisa diuji tanpa kurator manusia.

**(a) Syarat dip** — ambang MEREKA:
- `dipPct = (ATH_asof − harga) / ATH_asof × 100`, dengan **ATH teramati as-of** = harga tertinggi pada jalur snapshot
  sejak titik pengamatan pertama sampai saat keputusan. **Tidak pernah** memakai ATH yang baru terjadi belakangan.
- **50 % ≤ dipPct ≤ 80 %** → lanjut. **dipPct > 80 % → BATAL** (eksplisit di dokumen: "momentum habis").

**(b) Volume 1 jam masih hidup** — *angka kami* (dokumen hanya menulis "volume 1 jam masih ada"):
- `vol1j(t) ≥ 25 % × max(vol1j)` sejak lahir (as-of).
- Sumber `vol1j` per lingkungan, **dilabeli**: `snapshot` (kolom `vol1h_usd`, jalur produksi) ·
  `kumulatif` (selisih `vol24h_usd` untuk token **berumur < 24 j** — di bawah 24 jam `vol24h` adalah kumulatif sejak
  lahir sehingga selisihnya **eksak**) · `tape` (jumlah USD `wb_tape` 60 mnt) · `❔`.
- Selisih `vol24h` untuk token **> 24 j** BUKAN volume interval → `❔`, bukan angka.

**(c) Support dua tahap** — ambang MEREKA (+3 % / −3 %, `[BADI ALPHA/1995–1996]`):
1. **SENTUH**: harga menyentuh zona support **valid** dari `keputusan/support.ts` (`zonaAktif`, skor ≥ 40, ≥ 2 komponen
   dari ≥ 2 keluarga, toleransi 2 %). **Kalau tidak ada zona valid** → zona pengganti = **low dip as-of** (harga
   terendah sejak ATH as-of), ditandai `zonaSumber = "lowDip"` dan dilaporkan terpisah. → kartu **🟠 jangan beli dulu**.
2. **TUNGGU**. Tidak ada pembelian pada tahap ini — ini inti aturan mereka.
3. **VALID** bila harga **≥ hargaSentuh × 1,03** DAN konfirmasi volume 5 menit: **dua bar 5 mnt berturut** sesudah
   sentuhan dengan `vol5m ≥ median vol5m 60 menit sebelum sentuhan` (*angka kami* untuk definisi "bar hidup";
   rencana XP mereka memakai ">$15k per candle 5 m" — ambang dolar tetap tidak bisa dipindah lintas token, jadi
   kami memakai baseline token sendiri).
   Konfirmasi volume `❔` → **bukan VALID**; kandidat tetap `observasi` (lengan sensitivitas terpisah di §6).
4. **BATAL** bila harga **≤ hargaSentuh × 0,97** lebih dulu.
5. **Kadaluarsa**: 6 jam sesudah sentuhan tanpa valid/batal → `KADALUARSA` (*angka kami*; dokumen menulis "level token
   muda basi cepat" tanpa angka).

**(d) Isian (limit order mereka ditiru)**:
- entry = **harga tersedia berikutnya** sesudah VALID, TTL **120 dtk**;
- **isi hanya bila harga ≤ hargaPemicu × 1,01** — ini tiruan "kejemput"/"antri di 30k nggak kejemput"
  `[General; LCAT/3296]`. Gagal isi = **no_fill** yang DICATAT, bukan dibuang.

**TANPA AVERAGING / TANPA DCA.** Pemilik sendiri memperingatkan DCA "jangan ditiru" `[General, 17 Sep 21:10]`.

---

## 4. Exit

**Lengan B1 — `mereka` (exit MEMEBADI apa adanya):**
- **TP 2×** (+100 %) → jual **75 %**; sisa **25 % moonbag**;
- moonbag: **trailing 40 % dari puncak** (*angka kami*; dokumen hanya "ditahan 2–3 hari, CL kalau volume mati");
- **CL −50 %** dari harga masuk, dikonfirmasi **dua bacaan**, diisi pada **harga terburuk** (min harga snapshot, batas SL);
- **churn exit**: `vol24/MC > 20×` → jual semua (ambang exit mereka);
- **likuiditas ditarik**: likuiditas < **50 %** puncak likuiditas sejak masuk (*angka kami*) → jual semua;
- **horizon maksimum 7 hari**.

**Lengan B2 — `pw` (pembanding BEKU, ENTRY YANG SAMA):** TP **+50 %** jual **50 %**, sisa **trailing 30 %**,
**time-stop KERAS 6 jam**, CL −50 % sama. Dipakai untuk menjawab satu pertanyaan saja: *apakah yang membayar adalah
entry mereka atau exit mereka?* Dua lengan **tidak pernah dijumlahkan** — dua rekening $40 terpisah.

---

## 5. Ukuran, rekening, dan model biaya

- **$38 satu slot**, rekening **$40** (`dagang/rekeningPaper.ts`), cadangan gas $2, maks 1 posisi per chain;
- kebijakan: **`BD:dip2tahap:mereka`** dan **`BD:dip2tahap:pw`**;
- pembanding sizing: **$8** (untuk memperlihatkan lantai biaya tetap).

**Klaim biaya 1–2 % di dokumen studi DITOLAK.** `docs/riset/kurva-quote.md` §2 mengukur quote nyata Solana:
pada likuiditas **$17k–$37k** (justru pita semesta BD) rugi roundtrip quote adalah **5,12 %–9,78 %** pada $38, dan
biaya total (termasuk $0,414 biaya tetap) **6,21 %–10,87 %**. Model biaya BD:

| pita likuiditas | roundtrip quote (dipakai) | dasar |
|---|---|---|
| < $15k | 7,15 % | *ekstrapolasi konservatif* dari pita terukur terdekat (tidak ada pengukuran $1k–$17k) |
| $15k – < $50k | **7,15 %** | median SOURCE 9,78 / LinkedInu 5,30 / ETAC 9,17 / SALAMI 5,12 |
| $50k – < $500k | **1,62 %** | median lockinu 2,16 / ELON 1,07 |
| ≥ $500k | **0,53 %** | PAID |

Plus **$0,207 biaya tetap per transaksi** (Solana), ditagih pada tiap kaki jual termasuk TP parsial. Hasil dengan
`FEE_DEFAULT` bawaan `lib-bt` dilaporkan berdampingan sebagai pembanding lintas riset.

---

## 6. Uji (`src2/alat/bt-bd.ts`) — ditetapkan di muka

Dataset `scratchpad/bt-data.db` (ekspor 15 hari), `BT_DB`, `lib-bt` versi 17 Sep (unresolved terpisah, ledger no-fill,
TTL 120 dtk, gap 180 dtk) + `lib-portofolio.replayDuaCabang`. **Aturan lolos `evaluasi()` TIDAK diubah.**

Yang wajib dilaporkan: n kandidat semesta · **% REJECT per gerbang** · n sinyal dip · n entry valid / batal / no-fill ·
net pusat & stres @ $38 dan @ $8 · tanpa-terbaik · dua paruh · token unik · konsentrasi (hari terbesar).

**Kontrol yang dibekukan sekarang:**
1. **acak-sesudah** — pada token yang SAMA, masuk pada snapshot acak di dalam jendela pengamatan yang sama,
   exit BD yang sama, **200 seed berpasangan**;
2. **"dip tanpa 2 tahap"** — beli saat harga menyentuh zona (tahap 1), tanpa menunggu +3 %;
3. **"2 tahap tanpa syarat dip"** — pantulan +3 % dari support, tanpa menuntut dip 50–80 %.

**Lengan sensitivitas (diberi label, bukan pengganti aturan beku):** (a) likuiditas hard $6k (versi 6 Sep) vs $10k
(versi 15 Sep); (b) UNKNOWN gerbang diizinkan lewat — untuk mengukur berapa banyak yang hilang karena cakupan data,
bukan karena aturan; (c) konfirmasi volume 5 mnt dimatikan.

**Cakupan data yang sudah diketahui dan wajib dicetak apa adanya:** ekspor 15 hari **tidak memuat** `dex_trending`,
`x_sebut`, maupun `badi_pesan` → tiga dari lima sumber kandidat **tidak bisa diuji sama sekali**; `mikro_token` tidak
memuat satu pun token Solana; `token_snapshots` ekspor tidak punya kolom `vol1h_usd`; `wb_tape` hanya ±6,5 hari dari 15.

---

## 7. Pemasangan (`src2/belajar/bd.ts`)

- Job **60 detik**, ringan, `yield` antar batch (server 1 core).
- Setiap perubahan status kandidat → `observasi_ledger` varian **`BD`** + `peluang_percobaan` (rekening $40).
- Posisi paper lewat `bukaPosisiUji` (harga segar). **BD TIDAK ada di `pt.varianGerbang`** → tidak pernah naik live otomatis.
- Kartu ke `notifySinyal`, **maksimum 6 per jam**:
  `🟡 BD PANTAU` (lolos gerbang, menunggu dip) · `🟠 BD SENTUH SUPPORT — jangan beli dulu` ·
  `🟢 BD VALID (+3 %)` · `⚪ BD BATAL (−3 %)` · `🎯 BD TP` / `🔴 BD KELUAR`.
  Tiap kartu memuat: **CA penuh** dalam `<code>`, MC, likuiditas, **dip % dari ATH**, zona, gerbang yang **lolos/❔**,
  **sumber kandidat**. Kartu pertama memuat **vonis backtest**.
- Config `bd` (`aktif: true`, ambang beku di atas).

## 8. Anggaran berhenti (ditulis di muka)

- **≥ 30 entry terisi** DAN **≥ 15 token unik** DAN net lengan `mereka` > 0 DAN lengan `mereka` > kontrol acak median
  → LANJUT dan baru boleh dibicarakan sebagai kandidat live.
- net ≤ 0 pada n ≥ 30 → **TUTUP BD**, jangan turunkan ambang.
- n < 30 pada 21 hari → **BELUM CUKUP DATA**; tinjau cakupan sumber (bukan ambang).
- Sinyal ganda pada token yang sama tidak menambah unit independen (episode token, `rekeningPaper.episodeToken`).

---

## 9. Hasil (ditambahkan SESUDAH dokumen ini dibekukan — ambang TIDAK disetel ulang)

`docs/riset/hasil-bd.md` + `.json`, dijalankan sesudah §0–§8 di atas ditulis dan sesudah BD-2 dibekukan.
**Vonis: BELUM CUKUP DATA.** Dari 367 token semesta: 44,4 % REJECT gerbang fast (`marketcap_range` 42,5 %
sendirian), 48,9 % UNKNOWN (`renounced`/`extensions`/`rugcheck` tanpa baris `skor_rug` as-of), 6,7 % lolos 8/8.
Corong entry: 20 sentuhan zona → **3 VALID (+3 %)**, 15 BATAL (−3 %), 2 kadaluarsa; hanya **n 2** entry terisi pada
aturan beku (n 3 bila UNKNOWN diizinkan). n < 30 → tidak ada klaim untung/rugi, dan **ambang BD-2 sengaja tidak
diturunkan** untuk mengejar n.

Yang sudah terbaca dari kontrol: "dip tanpa 2 tahap" (beli saat sentuh, n 39) → paruh kedua −$60 dan skenario
stres −$245; "2 tahap tanpa syarat dip" (n 21) → −$259 dengan 0/4 exit tetangga positif. Keduanya konsisten dengan
klaim mereka bahwa **menunggu tahap kedua** dan **syarat dip** sama-sama menyaring — tetapi pada n sekecil ini itu
belum bukti. Tabel gerbang: `docs/riset/hasil-bd.md` §2.
