# RANCANGAN SW — Second-Wave Hunter (ekstraksi setia dari PDF)

Sumber: `C:\Users\Sandy\Downloads\mage-cli_Solana_Second_Wave_Hunter.pdf`
("mage-cli · SOLANA SECOND-WAVE HUNTER — deterministic decision pipeline · momentum recovery strategy",
penulis: mage, x.com/magersih; 7 halaman). Ditulis 17 Sep 2026.

Dokumen ini punya dua bagian:

1. **§1–§4 aturan PDF apa adanya** (dikutip per halaman, tanpa tafsir; tafsir dipisahkan ke kolom "operasionalisasi").
2. **§5 tabel banding** PDF vs tiga artefak lama (`backtest-gelombang2.ts`, `runnerWatch.ts`/F4R,
   `docs/RENCANA-RUNNER-ENGINE.md`) — dan mengapa hasil lama **tidak** membuktikan PDF gagal.

---

## 1. Tujuan & ruang lingkup (hal. 1)

> "Find Solana tokens that were previously proven runners, experienced a significant pullback, formed a healthy
> accumulation/base structure, and are now showing evidence that a second momentum wave may be starting."

> "The edge is not 'token is down a lot'. The edge is: proven prior demand + quality of reset + structure + flow +
> safety + liquidity + current momentum."

Urutan prioritas (hal. 1): PROVEN PRIOR DEMAND → QUALITY OF RESET → STRUCTURE → FLOW → SAFETY → LIQUIDITY →
CURRENT MOMENTUM.

**OUT OF SCOPE** (hal. 1, semuanya REJECT): peluncuran baru / snipe gelombang pertama · lotre low-cap acak ·
token mati / investasi jangka panjang · token tanpa ekspansi sebelumnya yang bisa diverifikasi.

Sifat pipeline (hal. 1): *"Every stage is a hard gate. FAIL at any gate → immediate REJECT."*

---

## 2. Parameter angka — SEMUA yang ada di PDF

| # | Parameter | Nilai di PDF | Halaman | Operasionalisasi di `bt-sw.ts` |
|---|---|---|---|---|
| P1 | Chain | Solana | hal. 1 (Stage 1), hal. 6 (order 02) | `chain = 'solana'` (RH/BSC hanya sebagai lampiran, ditandai di luar-PDF) |
| P2 | Market cap | `80 000 ≤ mcap ≤ 3 000 000` USD | hal. 1 | `token_snapshots.mcap_usd` pada waktu keputusan |
| P3 | Likuiditas | `≥ 25 000` USD | hal. 1, hal. 3 (Stage 8), hal. 6 | `token_snapshots.liquidity_usd` |
| P4 | Umur token | `≥ 24 jam` | hal. 1, hal. 6 | `pair_created_at` (cadangan `first_seen_at`) |
| P5 | Drawdown zona sehat | `50–70 %` | hal. 2 (Stage 3) | `dd = (priorHigh − now)/priorHigh` |
| P6 | Drawdown risiko tinggi | `70–85 %` — *"require stronger structure + flow"* | hal. 2 | wajib `struktur = 2` **dan** `flow = 2` |
| P7 | Drawdown < 50 % | *"Not sufficiently reset → lower priority"* (bukan reject) | hal. 2 | `B = 1`, tidak ditolak |
| P8 | Drawdown > 85 % | *"Potential corpse → exceptional re-accumulation or REJECT"* | hal. 2 | ditolak kecuali `struktur = 2` **dan** `flow = 2` |
| P9 | Pajak beli/jual | REJECT bila `> 5 %` | hal. 2 (Stage 4) | `security_json.buyTaxPct/sellTaxPct` |
| P10 | Honeypot | REJECT | hal. 2 | `security_json.isHoneypot` |
| P11 | Mint authority | REJECT bila aktif/berisiko | hal. 2 | `security_json.mintAuthority` / `isMintable` |
| P12 | Freeze authority | REJECT bila aktif/berisiko | hal. 2 | `security_json.freezeAuthority` |
| P13 | Konsentrasi top-holder | REJECT bila "extreme" (tanpa angka) | hal. 2 | ambang kami: `top10HolderPct > 60 %` (**angka kami, bukan PDF**) |
| P14 | Bundle / sniper | REJECT bila "extreme" (tanpa angka) | hal. 2 | ambang kami: `bundlerRate > 60 %` atau `sniperRate > 60 %` (**angka kami**) |
| P15 | Skor per dimensi | `0–2`, enam dimensi, maks `12` | hal. 4 (Stage 9) | A prior · B drawdown · C struktur · D volume · E flow · F safety |
| P16 | Ambang lolos | `skor ≥ 8/12`; di bawah 8 → REJECT | hal. 4, hal. 6 (order 12) | `skorTotal >= 8` |
| P17 | Hard-safety fail | REJECT **berapa pun skornya** | hal. 4 | gate sebelum skor |
| P18 | Batas keluaran | maksimum `5–8` kandidat, urut skor → SM flow → struktur → likuiditas | hal. 5 (Stage 10), hal. 6 | maks 8 posisi baru per tick pindai |
| P19 | Ambang tidak boleh diturunkan | *"Never lower the threshold to fill the list."* | hal. 5 | tidak ada grid/optimasi ambang |

**Yang PDF sengaja TIDAK beri angka** (dan karena itu tidak boleh dikarang):
ukuran posisi, jarak TP1/TP2 dalam persen, trailing stop, time stop, besar "prior run" dalam kelipatan ×,
lama konsolidasi dalam menit/jam, ambang "extreme" untuk top-holder/bundle, dan jumlah wallet smart-money.
Setiap angka di kolom kanan yang tidak ada di kolom PDF ditandai **"angka kami"** dan diuji sensitivitasnya ±20 %.

---

## 3. Dimensi skor (hal. 4, Stage 9) — apa adanya

| Dimensi | 0 | 1 | 2 |
|---|---|---|---|
| A Prior Run | no meaningful prior run | moderate prior run | clear prior expansion |
| B Drawdown Quality | broken / dead | acceptable reset | clean 50–85 % + absorption |
| C Structure | lower lows / broken | unclear | base / HL / compression / reclaim |
| D Volume Behavior | distribution | mixed | dry-up + renewed demand |
| E Smart-Money Flow | distribution | mixed / unknown | quality accumulation |
| F Safety | major risk | acceptable but imperfect | clean / verified |

Bukti positif/negatif per dimensi (hal. 2–3), dipakai apa adanya:

* **Struktur (Stage 5)** — POSITIF: higher lows · basis horizontal/kompresi · merebut kembali support sebelumnya ·
  absorpsi berulang di lantai yang sama · tekanan jual menurun · volume kering saat pullback · aktivitas naik dekat basis.
  NEGATIF: lower lows terus · volume jual menanjak · jebol berulang · likuiditas menghilang · tak ada lantai stabil ·
  volume ambruk + holder hilang · reclaim gagal → langsung dump.
* **Volume (Stage 6)** — urutan yang diinginkan: `PRIOR RUN → VOLUME EXPANSION → PULLBACK → VOLUME DRY-UP →
  BASE/COMPRESSION → BUYING RETURNS → RECLAIM`.
* **Flow (Stage 7)** — *"Do not treat the generic label 'smart money' as sufficient evidence."* POSITIF: holder
  datar-ke-naik selama pullback · wallet berkualitas membeli dip · jumlah wallet pintar naik · holder kuat bertahan ·
  tekanan jual diserap pembeli baru. NEGATIF: holder ambruk · wallet profitable distribusi · top holder dumping ·
  konsentrasi supply naik.
* **Likuiditas (Stage 8)** — `≥ $25k` "necessary but never sufficient"; periksa stabilitas, tren, rasio ke mcap,
  dan apakah likuiditas hilang atau diisi ulang selama pullback.

Catatan PDF sendiri (hal. 7): *"Because on-chain labels and 'smart money' tags can lag or be noisy, the pipeline
deliberately treats flow as a scored dimension rather than a binary gate. When in doubt, mark UNKNOWN and do not
inflate the score."* → dimensi tanpa data **tidak boleh** diberi 2. Kami memberi 1 ("mixed / unknown"), sesuai tabel.

---

## 4. Entry, invalidation, profit plan (hal. 5)

**Stage 11 — ENTRY (dua mode, PDF tidak memberi angka):**

* `BASE-DIP ENTRY` — token masih di dalam zona akumulasi/basis · support bertahan · tekanan jual menurun ·
  akumulasi SM ada. Entry dekat zona akumulasi yang sudah terbentuk.
* `RECLAIM ENTRY` — resistance/support sebelumnya direbut kembali · volume mengembang · pembeli kembali ·
  aktivitas DEX nyata. Entry pada reclaim atau retest terkendali.
* *"Do not recommend entry solely because the token is down heavily."*

**Stage 12 — INVALIDATION:** *"Preferred: loss of accumulation floor."* Bentuk yang diterima: jebol basis
terkonfirmasi · lower low dengan volume jual mengembang · likuiditas ambruk · distribusi smart-money besar ·
kondisi safety berubah · reclaim gagal dan harga kembali di bawah level kunci.
*"Avoid vague statements such as 'if sentiment turns bearish'."*
→ **SL PDF adalah struktural (lantai basis), bukan persentase tetap.**

**Stage 13 — PROFIT PLAN:** *"This is not a long-term hold. Default behavior: take partial at TP1, protect capital,
scale at TP2. Do not marry the position."*

* `TP1` = resistance terdekat / supply sebelumnya / zona ekspansi bermakna pertama. Tujuan: ambil untung awal dan
  mengamankan modal.
* `TP2` = puncak runner sebelumnya / resistance besar sebelumnya / measured extension. Tujuan: menangkap ekspansi
  gelombang kedua.

**Tidak ada time stop dan tidak ada trailing stop di PDF.** Keduanya kami tandai sebagai penambahan bila dipakai.

---

## 5. PDF vs yang pernah diuji

### 5.1 Tabel perbandingan

| Aspek PDF | PDF | `backtest-gelombang2.ts` (17 Sep) | `runnerWatch.ts` / F4R (10–12 Sep) | `RENCANA-RUNNER-ENGINE.md` |
|---|---|---|---|---|
| Semesta | seluruh Solana, mcap 80k–3M, liq ≥25k, umur ≥24 j | **hanya token ber-alert KOL** (`kol_alert` arah beli) | **hanya posisi F4** (entry = alert trader inti) | posisi F4 terbuka |
| Chain | Solana | solana + robinhood | robinhood + bsc (+solana menyusul) | robinhood/bsc |
| Umur token | **≥ 24 jam** | tidak ada saringan umur — alert KOL biasanya token **< 1 jam** | umur token alert (menit–jam) | — |
| mcap / liq gate | 80k–3M / ≥25k | tidak ada | tidak ada | tidak ada |
| Prior run | wajib, ekspansi terverifikasi | "puncak dalam 6 jam sesudah alert" = **spike intraday**, bukan runner terbukti | tidak dipakai sebagai gate | tidak dipakai sebagai gate |
| Drawdown | **50–85 %** dari prior high | grid **70 / 80 / 90 %** dari puncak 6 jam | tidak dipakai (drawdown eksplisit "bukan sinyal") | "drawdown bukan sinyal" |
| Safety gates (12 butir) | keras, sebelum skor | **tidak ada** | thesis stop sesudah masuk (rug/turnover), bukan gate masuk | ada di daftar A1 tapi tidak jadi gate |
| Struktur | skor 0–2 (HL / basis / kompresi / reclaim) | proksi satu baris: `tutup ≥ min 30 mnt × 1,05` | swing low / higher-low (ada, pasca-entry) | ada (pasca-entry) |
| Volume tape | dry-up → permintaan kembali | **tidak dipakai** | volume efficiency (pasca-entry) | ada (pasca-entry) |
| Holder / flow | skor 0–2, holder datar-ke-naik | **tidak dipakai** | rotasi holder, smart wallet (pasca-entry) | ada (pasca-entry) |
| Likuiditas | skor 0–2 | **tidak dipakai** | rezim likuiditas (pasca-entry) | ada (pasca-entry) |
| Skor & ambang | 6 × 0–2, **lolos ≥ 8/12** | tidak ada skor | Runner Score 0–100, bobot 30/20/15/15/10/10 (**bobot PDF LAIN**, yaitu PDF "Runner Detection") | sama, PDF lain |
| Entry | base-dip **atau** reclaim | "harga jatuh ≥ X % dari puncak 6 j + tunggu ≥ Y mnt" | entry = entry F4 (alert KOL), tidak diubah | entry = entry F4 |
| SL | **struktural** (lantai akumulasi) | grid `−30 / −50 %` tetap | struktural + lantai keras −50 % | struktural + lantai −50 % |
| TP | TP1 resistance terdekat, TP2 prior high | grid `+50/+100/+200 %`, jual 50 % | TP1 +43 % jual 40 % | TP1 +43 % jual 40 % |
| Trailing | **tidak ada di PDF** | grid `30 / 50 %` | TSL struktural | TSL struktural |
| Time stop | **tidak ada di PDF** | `120 / 360` mnt | 240 mnt | 240 mnt |
| Horizon jalur | jam–hari | jalur dipotong **30 jam** sesudah alert | umur posisi + 60 mnt | umur posisi |
| Mesin uji | — | mesin sendiri, **sebelum** perbaikan 17 Sep (jual mundur sebelum gap, seleksi jalur bertahan, tanpa TTL) | — | — |

### 5.2 Kenapa hasil lama TIDAK membuktikan PDF gagal

1. **Semesta salah.** PDF memburu *former runner berumur ≥ 24 jam dengan mcap 80k–3M*. Kedua artefak lama
   hanya melihat token yang baru saja dapat alert KOL — yaitu justru kategori yang PDF **tolak secara eksplisit**
   ("REJECT brand-new launches / first-wave snipes", "REJECT primarily first-wave / sub-24h launch").
   `backtest-gelombang2.ts` menguji *dip-buy sesudah spike alert*, bukan second wave.
2. **"Prior run" diganti "spike 6 jam".** Puncak dalam 6 jam sesudah alert KOL bukan "proven prior demand"; PDF
   menuntut ekspansi nyata di harga/mcap **+ volume + likuiditas** (Stage 2 STRONG).
3. **Zona drawdown terbalik.** PDF: 50–85 %, dengan > 85 % = "potential corpse". Grid lama: 70/80/**90 %** —
   dua dari tiga nilai berada di zona yang PDF tolak atau syaratkan bukti luar biasa.
4. **Lima dari enam dimensi skor tidak diuji.** Struktur hanya proksi satu baris; volume, flow, likuiditas, dan
   safety sama sekali tidak ada. Yang diuji sebenarnya cuma "harga sudah turun sekian persen lalu naik 5 %" —
   persis kalimat yang PDF larang: *"A token being down 70 % is not an edge."*
5. **Exit diganti total.** PDF: SL struktural di lantai basis, TP1 resistance terdekat, TP2 prior high, tanpa
   trailing dan tanpa time stop. Yang diuji: grid SL/TP/trailing/time-stop persen-tetap. Ini menguji keluarga
   exit kami, bukan rencana profit PDF.
6. **Horizon terlalu pendek.** Second wave berskala jam–hari; jalur dipotong 30 jam sesudah alert, dan F4R hanya
   melihat umur posisi + 60 menit.
7. **Mesin uji lama punya lima cacat** yang baru diperbaiki 17 Sep (jual mundur sebelum data putus, seleksi jalur
   yang bertahan, tanpa TTL entry, cache rentang tidak presisi, biaya ganda TP 100 %) — lihat kepala `lib-bt.ts`
   dan `docs/riset/hasil-s.md`. Angka apa pun dari mesin lama tidak sebanding.
8. **`mesin-runner-pra-entry.md`** membandingkan "entry PDF" vs "alert KOL" (38 % vs 74 % mencapai ≥1,43×/24 j).
   Itu perbandingan **hit-rate pada semesta alert KOL**, bukan uji pipeline PDF pada semesta PDF; dan yang disebut
   "entry PDF" di sana adalah entry dari PDF *Runner Detection* (state machine pasca-entry), **PDF yang berbeda**
   dari Second-Wave Hunter ini.

**Kesimpulan §5:** tidak ada satu pun uji lama yang menjalankan pipeline PDF ini. Vonis "gelombang kedua gagal"
berlaku untuk *dip-buy sesudah alert KOL*, bukan untuk Second-Wave Hunter.

---

## 6. Cakupan data (jujur)

Dataset ekspor 15 hari `bt-data.db` (1 Sep 17:44 – 16 Sep 17:42 UTC, 1 682 737 snapshot ±60 dtk).

| Chain | token | jalur ≥ 20 snap | durasi median | durasi p90 | ≥ 24 j | ≥ 48 j | prior run ≥ 2× | + dd 50–85 % | + sisa jalur ≥ 6 j |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| solana | 492 | 357 | 36,5 j | 211,8 j | 243 | 157 | 279 | 232 | **191** |
| robinhood | 742 | 588 | 36,4 j | 260,6 j | 369 | 256 | 462 | 392 | **265** |
| bsc | 196 | 154 | 25,1 j | 235,7 j | 81 | 56 | 125 | 108 | **70** |

* **Kekhawatiran "jalur median 17–24 j" tidak terbukti untuk semesta ini.** Semesta PDF bukan token ber-alert
  (yang memang dipantau pendek) melainkan token yang tetap di semesta pemantauan; durasi median 36,5 j dan p90
  211,8 j. Jadi horizon jam–hari **tersedia**.
* `holder_count` terisi pada 97,4 % snapshot → dimensi E (flow) bisa dinilai dari holder; **smart-money per menit
  tidak ada** → sesuai perintah PDF, komponen itu UNKNOWN dan tidak menaikkan skor.
* `vol24h_usd` adalah agregat 24 jam bergulir, bukan volume per menit → dimensi D (volume tape) hanya bisa
  mengukur *dry-up / renewed demand* secara kasar. Ditandai sebagai keterbatasan, bukan ditutupi.
* `security_json` (451/492 token Solana) dan `gmgn_json` (465/492) **tidak bercap waktu** — nilainya keadaan
  saat ekspor. Field yang praktis tetap (honeypot, pajak, mint/freeze authority) aman; `top10HolderPct`,
  `bundlerRate`, `sniperRate` berubah seiring waktu → uji sensitivitas menjalankan versi "safety hanya field tetap".
* **Bias bertahan hidup:** `tokens` hanya memuat token yang pernah masuk semesta pemantauan kami. Token yang mati
  total sebelum 1 Sep tidak ada. Ini membuat hasil condong optimistis dan disebut di laporan.

---

## 7. Rancangan uji `src2/alat/bt-sw.ts`

* **Semesta & tick pindai:** tiap 30 menit, untuk tiap token Solana, evaluasi 13 stage PDF **hanya dengan data
  ≤ waktu tick** (prior high = maksimum harga pada `[awal jalur, tick]`, bukan maksimum global).
* **Satu entry per token** (PDF memburu satu setup; re-entry tidak dijelaskan).
* **Batas keluaran:** maks 8 kandidat baru per tick, urut skor → flow → struktur → likuiditas (Stage 10).
* **Exit setia PDF** (`simSW`, mesin sendiri karena `lib-bt.Exit` tidak bisa menyatakan dua TP + SL absolut):
  SL = lantai basis − buffer (**angka kami: 3 %**), konfirmasi **2 bacaan** berturut di bawah lantai
  (pelajaran `hasil-r`: cekungan satu titik menipu); TP1 = resistance basis, jual 50 % (**"partial", persen kami**);
  TP2 = prior high, jual sisa; sesudah TP1 lantai naik ke impas ("protect capital", hal. 5);
  **tanpa trailing, tanpa time stop.** Invarian kejujuran sama persis dengan `lib-bt.simulasi`:
  fee `FEE_DEFAULT` per chain + slippage 1,5 %/sisi + biaya tetap tiap beli dan tiap jual; SL terisi di
  `min(harga snapshot, harga SL)`; gap > 180 dtk → `unresolved` (tidak dijual mundur), `netStres` = sisa −100 %.
* **Evaluasi:** `evaluasi()` `lib-bt` **tanpa perubahan** (tanpa-terbaik > 0, kedua paruh > 0 dengan n ≥ 8,
  ≥ 3/4 exit tetangga > 0, satu hari ≤ 60 % untung, n ≥ 30).
* **Modal:** $8 dan $38 per posisi; replay satu rekening $40 lewat `lib-portofolio.ts`.
* **Kontrol wajib:**
  1. *acak-sesudah* — 200 seed berpasangan: token bekas-runner yang **sama**, waktu masuk acak setelah token itu
     pertama memenuhi semesta (bukan jam acak di token acak);
  2. *momentum bodoh* — BUY bila `mean5/mean20 > +0,3 %` pada semesta yang sama (garis nol);
  3. *PDF tanpa syarat akumulasi* — stage 5–7 dilucuti (skor C/D/E dipaksa 1), sisanya identik → memisahkan
     "turun banyak" dari "turun banyak + basis + absorpsi".
* **Sensitivitas ±20 %** pada tiap parameter PDF satu per satu (bukan grid, bukan optimasi): mcap bawah/atas,
  liq minimum, umur, batas dd 50/85, ambang skor 8, buffer SL, porsi TP1.
* **Laporan terpisah** untuk posisi `unresolved` dan skenario stres, sesuai aturan `lib-bt`.

### 7.1 Peta "4 exit tetangga" untuk exit SW

`evaluasi()` menuntut ≥ 3 dari 4 exit tetangga positif dan membangkitkannya lewat `tetanggaDari(x)`, yang
menggeser satu field `Exit` (`sl`, `tp1`, `trail`, `ts`). Exit PDF tidak punya field itu, jadi tiap tetangga
dipetakan ke satu perturbasi exit SW — dan pemetaan ini ditulis di muka, bukan dipilih sesudah melihat hasil:

| tetangga `lib-bt` | perturbasi exit SW |
|---|---|
| `sl` digeser | buffer lantai basis digeser sebesar selisihnya (lantai naik/turun) |
| `tp1` digeser | level TP1 digeser: `entry + (TP1 − entry) × (tp1baru / tp1basis)` |
| `trail` digeser | trailing stop **dinyalakan** pada persen itu sesudah TP1 (PDF tidak punya trailing) |
| `ts` digeser | time stop keras **dinyalakan** pada menit itu (PDF tidak punya time stop) |

Selain itu seluruh titik masuk yang sama juga dijalankan lewat `GRID_EXIT` baku `lib-bt` (36 kombinasi) supaya
hasilnya sebanding dengan seluruh riset A–S.
