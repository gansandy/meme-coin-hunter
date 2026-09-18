# Cara kerja MEMEBADI — rekonstruksi dari riwayat grup (18 Sep 2026)

Perintah pemilik: *"segera read dan pelajari semuanya termasuk percakapan di dalamnya… pelajari bagaimana
bot mereka bekerja… alurnya dari mana awal token keluar, kemudian di-scanning, dan cara entry posisi."*

Seluruh riwayat ditarik **sekali** lewat sesi pengguna yang sudah ada (hanya membaca — tidak mengirim,
tidak join/leave, tidak menekan tombol) dengan `src2/alat/backfill-badi.ts` → tabel `badi_pesan`,
kolom `backfill = 1`. Chat **-1004366953810** (supergroup forum, 97 anggota, 8 topik).

Anggota dianonimkan konsisten lewat hash id (`anggota#xxxxxx`). Yang disebut apa adanya hanya handle bot
dan pemilik grup: **Badidoyo / `mrbadidoyo`**, `badidogbot` (BADIDOG), `memebadi_bot` (TEMON), TokenScan.
Rujukan bukti ditulis `[topik/msg_id, tanggal]` sehingga bisa dibuka ulang di `badi_pesan`.

---

## 0. Matriks cakupan (apa yang benar-benar terbaca)

Satu lintasan mundur `getMessages(offsetId)` sampai batch kosong; lintasan **mencapai pesan tertua yang
masih dikembalikan server** (msg_id 12). Dibaca 3.062 pesan, tersimpan 2.809 (yang punya teks).

| Topik | id | status | pesan tersimpan | rentang msg_id | rentang waktu (WIB) | pagination |
|---|---|---|---|---|---|---|
| General | 1 | terbuka, pinned | 1.830 | 82–3520 | 3 Sep 23:25 – 18 Sep 17:06 | selesai (sampai awal) |
| BADI ALPHA | 2 | tertutup (hanya admin/bot) | 399 | 12–2256 | 2 Sep 19:51 – 16 Sep 05:10 | selesai |
| CA grade A | 54 | tertutup, pinned | 197 | 73–3516 | 3 Sep 22:22 – 18 Sep 17:06 | selesai |
| CA DARI MEMBER | 2324 | terbuka | 183 | 2325–3453 | 16 Sep 14:02 – 18 Sep 14:32 | selesai (topik baru) |
| TOKEN HOT DI X | 1893 | tertutup | 161 | 1894–3505 | 14 Sep 12:03 – 18 Sep 16:53 | selesai (topik baru) |
| RINGKASAN HARIAN | 220 | terbuka | 26 | 222–3445 | 4 Sep 18:29 – 18 Sep 13:49 | selesai |
| PNL | 8 | terbuka | 10 | 547–923 | 7 Sep 11:50 – 8 Sep 16:01 | selesai (mati sejak 8 Sep) |
| INFO PENTING | 7 | tertutup | 3 | 72–2337 | 3 Sep 22:06 – 16 Sep 14:52 | selesai |

**Gap yang harus diingat saat membaca dokumen ini:**
- `channels.GetForumTopics` (limit 100) mengembalikan **tepat 8 topik**; tidak terlihat topik arsip/tersembunyi
  lain. Kalau ada topik yang dihapus sebelum kita bergabung, ia tidak bisa diketahui.
- Dari rentang id 12–3520 (3.509 id) hanya 2.809 tersimpan → **700 id tidak ada teksnya**: pesan
  media-saja (screenshot chart, kartu PNL, gambar), stiker, pesan layanan (join/leave/pin), dan pesan yang
  sudah dihapus.
- **LINTASAN KEDUA (18 Sep 18:16 WIB, `src2/alat/backfill-badi-media.ts`) menutup sebagian gap itu.**
  3.085 pesan dibaca ulang hanya untuk metadata; 2.812 baris `badi_pesan` diperbarui dengan kolom baru
  migrasi 094 (`edit_date`, `fwd_dari`, `punya_media`, `grouped_id`). Hasil hitungnya: **229 pesan
  ber-media** (212 foto + 9 stiker + 6 gif + 2 video), **266 pesan pernah DISUNTING**, **75 pesan forward**.
  Foto yang benar-benar diunduh: **75** (CA grade A 28, PNL 25, TOKEN HOT DI X 13, BADI ALPHA 9), ukuran
  sedang ≤ 1280 px, ±6,6 MB, tersimpan di `data/badi-media/` yang **gitignored — gambar tidak ikut commit**.
  137 foto di General/CA DARI MEMBER dilewati (media anggota di topik ramai, bukan kiriman pemilik/bot).
  Yang **sudah dibaca dengan mata**: 31 foto CA grade A + TOKEN HOT DI X (11–18 Sep), 12 di antaranya
  dirinci di [`memebadi-buku-besar.md`](memebadi-buku-besar.md) §3.
- **Pesan media-saja tetap bukan baris `badi_pesan`** pada lintasan ini (isinya ada di indeks media), jadi
  angka 2.809 di tabel atas tidak berubah. Pembaca live sekarang mencatatnya (handler media-saja + handler
  suntingan di `sesiPengguna.ts`), berlaku mulai restart berikutnya.
- **Suntingan tidak lagi menimpa diam-diam.** `catatSuntinganBadi()` menyalin versi lama ke
  `badi_pesan_versi` sebelum memperbarui baris — penting karena RINGKASAN HARIAN mereka diedit berkali-kali
  dalam satu hari (HUHCAT sempat ditulis 2X lalu direvisi 4X).
- Topik dipulihkan dari `replyTo`: `replyToTopId`, atau `replyToMsgId` bila `forumTopic`. 103 pesan yang
  menunjuk pesan induk (balasan berantai) ditelusuri rekursif ke topik akarnya. Balasan **dibaca sebagai
  konteks**, bukan hanya regex CA: kronologi di §4 dibangun dari pesan CA **plus** obrolan ±5–20 menit di
  sekitarnya.
- Pesan sebelum 2 Sep 19:51 tidak dikembalikan server (grup dibuat sekitar itu; pemilik juga menyebut
  memindahkan anggota "dari grup lama" [General/126, 4 Sep] — **riwayat grup lama tidak dapat diakses**).
- Riwayat ini dipakai untuk **memahami cara kerja**, bukan mengukur hit rate: kita hanya melihat call yang
  tersisa di layar, lengkap kartu pamernya (look-ahead). Rekam jejak sah hanya dari `backfill = 0`
  (pesan yang kita terima langsung), yang **baru mulai setelah restart bot berikutnya**.

---

## 1. Aktor dan pemisahan peran (jangan dicampur)

| Aktor | Jenis | Peran nyata | Bukti |
|---|---|---|---|
| **BADIDOG** (`badidogbot`) | bot milik mereka | Pemindai otomatis + forensik + pemantau posisi. Menerbitkan alert, laporan forensik, kartu turun/exit, level S/R. **Tidak mengeksekusi order.** | 359 pesan di BADI ALPHA, 75 di TOKEN HOT DI X |
| **TEMON** (`memebadi_bot`) | agen AI (runtime *Hermes*, `/opt/hermes` di VPS pemilik) | Mencari CA viral, audit ulang, menjawab CA anggota dalam bahasa Indonesia. Jejaknya bocor sebagai baris terminal & "model fallback". | [CA DARI MEMBER/2671, 17 Sep], [General/2235–2239, 16 Sep] |
| **Gembot** | bot pengirim | Tahap terakhir sebelum pesan masuk grup | [General/2238, 16 Sep] |
| **Badidoyo** (`mrbadidoyo`) | manusia, pemilik grup | **Kurasi manual** (CA grade A), **eksekusi manual**, penulis rencana entri & buku besar harian | 121 dari 197 pesan CA grade A; semua RINGKASAN HARIAN |
| **TokenScan** + satu bot kartu kedua | bot pihak ketiga (bukan milik mereka) | Membalas tiap CA dengan kartu metrik; menandai **"First Call by mrbadidoyo @ $X"**; perintah `/pnl <CA>` menghasilkan kartu hasil | ada di hampir tiap CA |
| ±90 anggota | manusia | Menyetor CA, melaporkan entri/hasil, bertanya | CA DARI MEMBER, General |

**Arsitektur yang mereka ceritakan sendiri berubah** — catat dua versi, jangan digabung:
- 7 Sep [General/…, 19:35]: *"BADIDOG kirim sinyal, lalu TEMON mengaudit, kalau lolos audit baru dikirim ke grup."*
- 16 Sep [General/2235, 2237, 2238]: *"Tahap 1 = tugas bot TEMON mencari CA yang lagi viral"* → *"BADIDOG
  menganalisa ulang dari TEMON"* → *"tahap terakhir melalui Gembot untuk memastikan dan mengirim ke grup"*.
- 18 Sep [General/…, 15:36]: *"Tiap menit BADIDOG screening; lolos → dikirim, gagal → di-reject."*

---

## 2. Provenance daftar gerbang (bukan dugaan)

Daftar gerbang + ambangnya **ditemukan di riwayat grup**, bukan hanya dari screenshot: dua kartu
`LAPORAN BADIDOG — SCREENING CA/ANALISA MENDALAM` mencetak tabel gerbang lengkap.

- **[General/2099, 15 Sep 18:11, `badidogbot`]** — verdict REJECT, `🚧 GATE FILTER (skor kepatuhan 50 % —
  4✅/1⚠️/3❌)` dengan 8 baris bernama: `likuiditas` (hard $10K, soft $20K) · `rasio liq/mcap` (target ≥3 %) ·
  `top10 konsentrasi` (warn >30 %) · `churn_bot` · `marketcap_range` ($40K–$500K) · `renounced` ·
  `extensions` · `rugcheck`.
- **[CA grade A/341 & /354, 6 Sep, ditempel pemilik]** — versi lebih awal, judul `GATE FAST SCAN
  (analyze_ca.py)`: `Likuiditas` (hard $6k, soft $20k) · `Rasio Liq/MC` (≥3 %) · `Market Cap Range`
  ($40k–$500k) · `Extensions` · `Renounced` · `Top-10 Konsentrasi` (warn >30 %) · `Churn Bot`
  (swaps/holder >5/jam) · `RugCheck`.
- **[TOKEN HOT DI X/2141, 15 Sep]** — `VERDICT: WATCH — skor kepatuhan 88 % (7✅ 1⚠️ 0❌ fast + 3✅ 2⚠️ deep)`
  → membuktikan skor = gabungan **fast (8 gerbang)** dan **deep (5 pemeriksaan)**.

Jadi "screening log" versi mereka **memang milik sistem mereka**, dan ambang di atas tersurat.
Yang masih **dugaan/unknown**: bobot tiap gerbang, definisi persis `pump_ekstrem` (istilah ini hanya muncul
sebagai kalimat "momen pump ekstrem, bukan waktu entri" [TOKEN HOT DI X/2580, 17 Sep], bukan sebagai gerbang
bernama), dan cara "patokan fee dev" dihitung.

---

## 3. Alur ujung ke ujung (berbukti)

```
SUMBER (semua Solana)
 A. Pemindai pasangan baru BADIDOG — tiap menit; semesta = MC $40k–$500k (gerbang marketcap_range)
 B. X-SHILL RADAR — hot-searches GMGN (MC<$500k, umur ≤72 j) → sweep X;
    ambang shill = ≥3 akun X unik menyebut CA, atau 1 akun ≥50k follower
 C. Laporan anggota (CA DARI MEMBER / General) — manual
        │
GERBANG FAST (8) → skor kepatuhan; ❌ apa pun = REJECT, tidak pernah tampil di grup
 likuiditas(hard $6–10k, soft $20k) · liq/MC ≥3 % · MC $40–500k · renounced · extensions ·
 top10 ≤30 % · churn_bot(swaps/holder ≤5/jam; vol/MC ≤10×) · rugcheck
        │
DEEP (5): fresh48h % · top10 exit n/10 · saldo<2SOL n/10 · fresh-rel · fee dev vs patokan
        │
PUBLIKASI → BADI ALPHA  (107 alert: 25 🟢 LAYAK BELI / 82 🟡 AMATI DULU; skor 81 % pada 74 kartu, 100 % pada 25)
        │  ← aturan pemilik: JANGAN beli di sini, tunggu forensik [INFO PENTING/2337, 16 Sep]
FORENSIK TEMON/BADIDOG (menit–puluhan menit): bundler/sniper, creator profile, escrow,
 smart money tersisa, level S/R, verdict (AVOID / WAIT_LIQUIDITY / WAIT_UNLOCK / rencana bersyarat)
        │
KURASI MANUSIA — Badidoyo. 👍 di BADI ALPHA = "sudah saya riset, saya cari entri" [General, 10 Sep].
 CA dipindahkan ke CA grade A + kalimat rencana. "Gas" = **dia sudah beli** [General/2691, 17 Sep].
        │
PEMANTAU POSISI (bot): ⚡ FAST ALERT −30 % dari call (<2 menit) · 🔄 KOREKSI (struktur utuh) ·
 ⚠️ SINYAL CAMPUR · 🩸 END OF RUN (struktur rusak) · 🚨 EXIT IMMEDIATE (vol/MC >20×, liq ditarik) ·
 🚨 FEE WASH · 🛡 SUPPORT TERSENTUH (tahap 1/2) → ❌ SUPPORT JEBOL atau 📈 LEVEL BREAKOUT (+1R/+2R/+3R)
        │
EKSEKUSI MANUSIA (anggota, wallet sendiri: GMGN slippage 10–20 %, Trojan, OKX, BaseBot)
        │
HASIL: `/pnl <CA>` ke TokenScan (acuan = "First Call by mrbadidoyo @ $X", yaitu saat CA ditempel)
        → RINGKASAN HARIAN 🟢 kelipatan / 🔴 / 🟡
```

---

## 4. Kronologi 12 token (CA penuh, lintas hasil)

Format: tahap → `[topik/msg_id, waktu WIB]`. Panah tanpa bukti ditulis **unknown**.
"Pertama teramati" ≠ asal penemuan.

**Catatan lintas-topik:** satu token sering muncul di 2–3 topik (pass ringan X → BADI ALPHA → CA grade A).
Itu **satu sinyal**, bukan tiga.

### A. Sinyal bot → dikurasi → menang

1. **$XP** `pgtgG6UCiyA49ShyETG2wpcMAvtLSvNp22UaJ1FWp3P`
   Pertama teramati: pass ringan X-radar 04:06 [TOKEN HOT DI X/2627, 17 Sep] (XP ada di ranking 52/100,
   prioritas pemeriksaan terakhir) → **30 menit** kemudian pemilik menempel CA di CA grade A
   [/2634, 04:36] saat kartu TokenScan menunjukkan MC $61,75k, **−80 % dari ATH $315k (22 menit lalu)**,
   likuiditas $22k, top-10 30 % (❌), bundled 30,7 % → pemilik menulis "Gas" [/2637, 04:37] = dia beli.
   Anggota melapor ikut dan dapat 1,9× [General/2676, 05:00]. Ringkasan harian mencatat **🟢 Xp 24X**
   [RINGKASAN HARIAN/2693, 05:08]; 18 Sep pemilik menulis moonbag-nya dijual di 16× sementara ATH 28×
   [General, 14:47]. **Pola: beli dip −80 % dari ATH pada token berumur 36 menit yang gagal dua gerbang.**
   Bukti eksekusi: tidak ada (wallet unknown).

2. **$GB (Gigabyte)** `9GEUA6pXNmf1c8nujWRoJDq17K8gfMyWBNp5d9cfw8xG`
   Pass ringan 04:06 → status forensik "GB & SHOEDOG diperiksa serial, ranking 90/100 = urutan periksa,
   bukan peluang profit" [/2631, 04:16] → hasil forensik: **belum direkomendasikan** (bundler besar)
   [/2633, 04:24] → audit creator selesai: 11 token (bukan pabrik), wallet 4 hari, tag fresh/arbitrager
   [/2643, 04:44] → **area entri** diterbitkan bot [/2653, 04:49] → pemilik menempel CA di CA grade A
   dengan kata "Pantau ini" [/2677, 05:00] dan "cari entry area suport garis kuning" [/2686, 05:02]
   (gambar tidak terbaca) → "Udah kejemput, bismilah running" [/2695, 05:51] → "instan langsung cuan 2×"
   [/2697, 05:54] → "nyisahin 25 % buat moonbag" [/2712, 06:07]. Ringkasan: **🟢 Gb 2,5X**.
   Jarak sinyal→entri **±1 jam 45 menit**; entri lewat limit order ("kejemput"), bukan market.

3. **$RYLO** `4ibpLuuz5D7xQpgbkHqG419HFRkTW8JUDE5ASrCi9FK9`
   Pass ringan 12:02 [TOKEN HOT DI X/2294, 16 Sep] → ranking pass ringan 80/100 dengan level support
   MC $45,6k / resistance $61,8k [/2295, 12:04] → pemilik "Gas" [/2296, 12:41] setelah menulis
   "resistance sudah tembus dengan volume naik" [/2297, 12:43] → 2× dalam ±3 menit [/2298] → "tunggu
   retest di area kotak ungu" [/2301–2302] → "td DCA di area suport" [/2319, 13:53]. Malamnya pemilik
   sendiri bertanya ke bot "masih layak hold atau cutloss?" saat MC $59k (−87 % dari ATH $467k)
   [/2478, 22:02]. Ringkasan 16 Sep: **🟢 Rylo 4X**. **Ini pola breakout-lalu-retest, bukan dip.**

4. **$HUHCAT** `A9AHYeqb7nQk7LZUraw7rBCzYRjy2DRvE6NqWfFHKRdH`
   Muncul di run penuh X-radar 16 Sep 23:40 → forensik lanjutan 17 Sep 00:26 menandai 🟡 (MC $498k dekat
   batas $500k, momentum −31 %) [/2580] → bot menerbitkan rekomendasi entri berbasis MC [CA DARI
   MEMBER/2592–2593, 00:54] → pemilik menempel CA [CA grade A/2598, 00:58] → `/pnl` [/2611, 01:45] →
   "Running" [/2616] → 03:58 dia memberi **instruksi prospektif** untuk yang tertinggal: masuk di area
   400-an [/2624] → 17 Sep 06:24 dia melaporkan area itu sudah +50 %. Ringkasan: **🟢 Huhcat 4X**
   (di versi pertama ditulis 2X lalu direvisi — buku besarnya memang diperbarui).

5. **$S** `8jZTEysTtA2f57evMwWyrWXQAnSksGRtCYp6vQUw7L76`
   **Asal bukan bot**: seorang anggota menempel CA di General dengan kata "pantau dulu" [General/3071,
   17 Sep 21:30] pada MC $96k umur 7 menit; kartu bot menandai first-call oleh akun X `sehvc` (anggota
   itu sendiri). Anggota tersebut melaporkan keluar di ±2× [General/3086, 22:01]. Pemilik baru
   memasukkannya ke alur resmi 34 menit kemudian [CA DARI MEMBER/3089, 22:04] lalu ke CA grade A
   [/3103, 22:37] dengan catatan "call dari @sehvc, cari dip, 50/80 % dari ATH" [/3107, 22:38].
   Ringkasan 17 Sep: **🟢 S 5X**. **Penemuan paling awal datang dari anggota, bukan dari mesin.**

6. **$FATPARROT** `CL36KyGaMN8Wcd5VE1RyXdYKsXTva2MigumiMz3npump`
   Tidak ada alert bot sama sekali. Pemilik menempel CA pada **MC $4,25k, umur 58 menit, holder 12,
   DEX belum dibayar** [CA grade A/395, 6 Sep 10:04] → "gas lah tipis2, siapa tau meledak" [/399, 10:12]
   → 26 menit kemudian "barusan dev paid dex" [/401, 10:30] → "LP dikunci 5 tahun, niat bener devnya"
   [/408, 11:40] → `/pnl` [/410, 12:54] → "sisa 25 % moonbag" [General/417, 12:55] → moonbag dijual,
   lalu token ke ATH $5M [General/431, 17:06]. **Pola ketiga: token mikro yang dipegang karena perilaku
   dev (bayar DEX, kunci LP lama), bukan karena metrik.**

### B. Sinyal bot yang TIDAK naik ke grade A (penting: ini mayoritas)

7. **$CMDT** `CuaQE1HxjcMotLWnVJeFHHanDFEkbpkHDwrT4YRDpump`
   Pass ringan 04:01 [TOKEN HOT DI X/2220, 16 Sep] → alert BADI ALPHA 🟡 skor 81 %, umur 29 menit, MC $200k,
   1 j +409 % [/2229, 04:20] → pemilik menahan: "tunggu forensiknya" [/2230, 04:21] → forensik: **5/5
   trader teratas bundler/sniper, smart money kosong**, verdict HIDDEN_SUPPLY_INSIDER 50/100, action
   WAIT_UNLOCK [/2233, 04:33] → kartu turun −36,9 % [/2236, 04:37] → pemilik: **"CMDT skip."** [/2243, 04:46].
   Waktu alert→keputusan skip: **26 menit**. Tidak pernah masuk CA grade A dan tidak masuk ringkasan harian.

8. **$WIFBIKE** `G47yFth1TM5Z6e85R1VFPZQujeBTwHgSLadV1J3Ppump`
   Alert 🟡 skor 81 %, umur 28 menit, fresh48h 45 % [BADI ALPHA/1992, 15 Sep 06:50] → forensik 2 menit
   kemudian [/1993] → **3 menit** setelah alert sudah −37,1 % [/1994, 06:53] → `🛡 SUPPORT TERSENTUH —
   tahap 1/2, JANGAN beli sekarang; menunggu pantulan +3 % atau jebolan −3 %` [/1995, 06:57] →
   `❌ SUPPORT JEBOL` −27 % di bawah support [/1996, 06:59] → END OF RUN [/1997, 07:00].
   **Contoh terbaik mekanisme dua tahap mereka bekerja sebagai penyaring — tanpa ada manusia yang masuk.**

9. **$SPORTS** `DCTZphD7gwDWTTKXyineJZWCNHbUBfB5DLVtmxKVpump`
   Pass ringan 15:04 [TOKEN HOT DI X/2052, 15 Sep] → screening 10 menit kemudian: kontrak bersih tetapi
   volume 1 j $3,15k (mati), 60 swap/jam → **VERDICT: SKIP** [/2059, 15:14] → pemilik mengonfirmasi
   "Skip" [/2061, 15:23]. **Kontrak bersih tidak cukup; aktivitas mati = tolak.**

10. **$MOBI** `3oY5NnNAbnRK4eNzPWZFmtAWVW4RNumpni4XtGarpump`
    Datang dari pertanyaan anggota ("banyak KOL masih hold") [General/2114, 15 Sep 18:48] → screening
    `VERDICT: WATCH — skor kepatuhan 88 %` (liq/MC 32,8 %, vol/MC 0,67× "churn sehat", top-10 21 %)
    [TOKEN HOT DI X/2141, 19:07] → pemilik tetap menolak: **"Skip. Tidak ada rekomendasi posisi"**
    [/2142, 19:09]. **Skor tinggi ≠ entri. Kurasi manusia yang memutus.**

### C. Masuk grade A tetapi merah / dilewatkan

11. **$NUT** `5auB5jWUuZAWvMyWD3uP51LbdNCfcbGe2qrc3sZSpump`
    Pass ringan 01:00 [TOKEN HOT DI X/2210, 16 Sep] → alert BADI ALPHA 🟡 skor 81 %, umur 3 j 48 m, MC $168k,
    top-10 26,4 % [/2211, 03:20] → pemilik: "nunggu forensiknya, jangan aped dulu" [/2212, 03:21] →
    forensik [/2213, 03:22] → **📈 LEVEL BREAKOUT**: resistance tembus, rencana entry/stop/TP1-3
    [/2214, 03:25] → pemilik **5 menit** setelah alert: "Gas sekarang / bisa langsung aped" [/2215–2216].
    Puncak +46 % lalu −36,8 % [/2247, 04:51]; 16 Sep 11:35 pemilik: "belum tak jual, anggap aja loss".
    Ringkasan 16 Sep: **🔴 Nut**. **Kartu breakout bot dipakai sebagai pemicu entri, dan kali ini gagal.**

12. **$LCAT** `AxUwe3ex83MCKvsvhXwW2adw5L4dENwHyy5t5MX7crUV`
    Pass ringan 17 Sep 15:11 → cohort ditutup 18 Sep 01:54 [/3238] → forensik wallet penuh: LCAT
    "terbersih di cohort" (3/15 bundler) [/3248, 02:27] → **TRADING PLAN** berbasis MC dengan struktur
    24 jam dan support [/3250, 02:30] → pemilik menempel CA [CA grade A/3253, 02:46] dan menulis
    **"Entry Area 28k–30k"** [/3256, 02:47] → 36 menit kemudian "ikut rencana B masuk di 38k" [/3296, 03:23]
    → 18 Sep 03:13 "antri di 30k nggak kejemput". Ringkasan 18 Sep: **🔴 Lcat**; seorang anggota mengaku
    tetap dapat +70 % [RINGKASAN HARIAN, 18 Sep]. **Rencana ditulis sebelum kejadian (prospektif) dan
    dilanggar sendiri (masuk di 38k, bukan 28–30k).**

13. **$ZEREBLAST** `4hMvdY7KbsCzHnRE7Js6kNFyTdkqKMeTv9GPYD5ppump`
    Pass ringan 07:50 [/2745, 17 Sep] → forensik: belum ada kandidat entri [/2746, 08:02] →
    **TRADING PLAN BERSYARAT: "tunggu pantulan/reclaim"** [/2755, 08:26] → pemilik menempel CA
    [CA grade A/2778, 09:03] dengan syarat eksplisit: **"kalau bisa reclaim 260k dan bertahan di atas itu
    baru layak entri; kalau tidak, SKIP"** [/2785, 09:05]. Tidak pernah masuk ringkasan harian →
    **syarat tidak terpenuhi, tidak ada entri.** (18 Sep token di $68k, −93 % dari ATH.)

14. **$BIKETYSON** `CbyTNf7UPzvewHh4Zp6umogM2RWahhmGRJWLJnPwpump`
    Alert BADI ALPHA 🟡 MC $399k [/101, 4 Sep 02:01] → 2 menit kemudian pemilik menempel CA dengan
    instruksi **"amati komunitas dan cari dip"** [CA grade A/102, 02:03] → bot menandai −31 % dari call
    [/105, 02:16] lalu −50 % [/110, 02:40] → 16 jam kemudian token di MC $1,24M (ATH $2,73M) dan pemilik
    menulis "masih layak hold, komunitasnya aktif, yang ketinggalan cari dip" [/217, 18:21].
    Ringkasan 3 Sep: **🟢 Biketyson 6,7X**. **Kartu "turun −50 %" dari bot mereka sendiri ternyata bukan
    akhir cerita — ini alasan mereka tidak memakai SL keras.**

---

## 5. Pelajaran entri manual (dipisah menurut jenis pernyataan)

**(a) Instruksi prospektif — ditulis sebelum kejadian, bisa diuji.**
- "Cari dip, 50/80 % dari ATH" [CA grade A/3107, 17 Sep] — batas atas eksplisit: **dip >80 % = jangan
  masuk, momentum habis** [General, 7 Sep 10:29; 8 Sep 01:53].
- "Entry Area 28k–30k" [LCAT, CA grade A/3256; juga TOKEN HOT DI X/3251] · "area entri SATS 80k–90k, di bawah itu jangan entri"
  [TOKEN HOT DI X, 15 Sep 01:30] · "BRAIN area entri 330k–360k" [15 Sep 13:17] — **zona, bukan harga tunggal**.
- Syarat reclaim: "ZEREBLAST reclaim 260k dan bertahan, baru layak" [/2785] · "kalau tembus 80k aped,
  kalau nggak gagal" [PS500, BADI ALPHA, 15 Sep 03:15].
- Syarat konfirmasi volume: rencana XP 18 Sep menuntut **candle 5 m dengan volume >$15k dan harga stabil
  2 candle, atau wick penolakan jelas**, SL = candle 5 m tutup di bawah level, TP1/2/3 = +35/71/100 %
  [CA grade A/3508, 18 Sep 17:04].
- Aturan struktur: **jangan masuk saat harga jebol di bawah support; tunggu harga kembali ke support**
  [TOKEN HOT DI X, 16 Sep 22:27–22:29] — dijelaskan berulang ke anggota yang salah paham.
- Aturan KOL: jangan masuk saat banyak KOL masih di dalam; tunggu mereka keluar [General, 7–8 Sep].
- Aturan fee: cek total fee dev; patokan kasar **fee ≈ MC ÷ 10 dalam SOL** [General, 4 Sep 17:56–17:57].

**(a2) Yang ternyata ada DI GAMBAR, bukan di teks** (18 Sep, sesudah 31 gambar dibaca — rincian di
[`memebadi-buku-besar.md`](memebadi-buku-besar.md) §3). Ini mengoreksi catatan lama "gambar tidak terbaca":

- Rencana entri mereka berbentuk **zona MARKET CAP yang digambar di chart**, bukan angka di kalimat. Teksnya
  hanya menunjuk ("kotak ungu", "garis kuning") — tanpa gambar, instruksinya memang tidak lengkap.
- Dua bentuk yang konsisten: **kotak/zona** (rentang MC, mis. LCAT $28–32k, BRAIN $330–390k, SATS $80–95k,
  DOG $150–180k) dan **garis tunggal** (level reclaim/support, mis. ZEREBLAST $260k, GB $182k).
- Rencana bernama muncul sejak 18 Sep: satu gambar bisa memuat **dua skenario berlabel** —
  `SKENARIO A – BASE RECLAIM` (±$140–150k) vs `SKENARIO B – DEEP DISCOUNT` (±$105–120k) pada $DOG
  [CA grade A/3540, 18 Sep 17:15].
- Zona bisa **di bawah** harga saat itu (tunggu dip/retest — RYLO $50–62k saat harga $89k) atau **di atas**
  (reclaim dulu, baru sah — ZEREBLAST).
- **Kartu klaim hasil TokenScan (`$XP 28.8x · Called at $61.75K`) juga gambar** — parser teks tidak pernah
  melihatnya, jadi `badi_call` `dari_klaim = 1` kurang hitung.
- Ada pula **screenshot eksekusi**: entri LCAT nyata di MC ±$39,7k [CA grade A/3298, 18 Sep 03:25] padahal
  rencananya sendiri $28–30k — pelanggaran rencana terlihat di gambar, bukan di teks.

**(b) Laporan entri saat itu — menunjukkan cara masuk, bukan alasan.**
- "Udah kejemput" / "antri di 30k nggak kejemput" → **limit order**, bukan market.
- "Cicil beli 2×: gas $5 setelah fee & top holder cocok, tambah $5 setelah riset komunitas"
  [General, 6 Sep 22:41; 7 Sep 12:04].
- "Td DCA di area suport" [RYLO] — tetapi ia sendiri memperingatkan DCA = menangkap pisau jatuh,
  "jangan ditiru" [General, 17 Sep 21:10].
- **"Gas" = dia sudah membeli lebih dulu** [General/2691, 17 Sep 05:04]; anggota baru bisa mengikuti
  setelah itu. Jadi harga yang dilaporkan pemilik **bukan** harga yang tersedia bagi penerima sinyal.

**(c) Penjelasan retrospektif — hanya hipotesis.**
"Ternyata dari dip naik 2×", "harusnya kalau nunggu dip 80 % masuk ke 30k" — kalimat semacam ini muncul
setelah harga bergerak dan tidak boleh dipakai sebagai aturan.

**Exit (eksplisit, konsisten sejak INFO PENTING 3 Sep):** auto-sell **2×** menjual **75 %**, sisakan **25 %
moonbag**; moonbag ditahan 2–3 hari dan di-CL kalau volume mati [General, 18 Sep 13:00]; cut loss **−50 %**
dari entri tetapi sering tidak dieksekusi bila masih ada volume [General, 5 Sep 14:40; 8 Sep 00:27];
sebagian posisi sengaja tanpa SL [General, 10 Sep 22:09]. Ukuran: ±10 % modal per posisi, modal harus cukup
20 trade, naik ukuran hanya setelah modal berlipat [INFO PENTING/72; General, 8 Sep 14:36].

---

## 6. Tiga pola yang benar-benar ditemukan

Untuk tiap pola: **aturan mereka (eksplisit)** dipisah dari **usulan adaptasi kita**.
Biaya acuan: modal $40, posisi maks $38 → biaya pulang-pergi Solana **1–2 %** pada likuiditas $20k–$125k
([`kurva-quote.md`](kurva-quote.md)); TP 2× menjual 75 % berarti biaya ±2 % tidak menentukan hasil, tetapi
**dua kali salah entri berturut-turut lebih mahal daripada satu biaya**.

### Pola 1 — Dip 50–80 % dari ATH pada token yang volumenya masih hidup
- **Sumber**: CA dari pass ringan X-radar / alert BADI ALPHA / setoran anggota.
- **Syarat wajib (mereka)**: dip **50–80 %** dari ATH; dip >80 % batal; volume 1 jam masih ada; fee dev
  wajar; top-10 tidak ekstrem; tidak ada KOL besar yang masih memegang.
- **Pemicu entri**: harga masuk zona dip, dipasang sebagai **limit order** ("jemputan").
- **Kadaluarsa**: momentum habis — dinyatakan dari volume 1 jam yang mengering, bukan dari jam dinding.
- **Invalidasi**: dip menembus −80 %, atau likuiditas ditarik.
- **Exit**: TP 2× jual 75 %, moonbag 25 %, CL −50 % (sering ditunda bila volume masih hidup).
- **Contoh sebelum entri**: XP [CA grade A/2634–2637, 17 Sep 04:36] — CA ditempel saat −80 % dari ATH
  berumur 22 menit, lalu "Gas".
- **Data kita**: `token_snapshots` + harga pool sudah cukup menghitung "dip dari ATH" dan "volume 1 jam";
  belum ada label **jarak ke puncak teramati sebelum keputusan** sebagai kolom yang tersimpan.
- **Adaptasi kita (usulan)**: ini bertabrakan dengan `anti-kejar 1,3×` yang sudah ada — pola mereka justru
  *hanya* membeli setelah jatuh. Uji sebagai label deskriptif di `observasi_ledger` dulu: untuk tiap alert
  yang kita terima, catat dip dari ATH pada saat alert dan hasil 24 j/7 h.

### Pola 2 — Reclaim/pantulan support dua tahap (satu-satunya pola dengan batas batal yang tegas)
- **Sumber**: level support dari laporan forensik/trading plan mereka.
- **Syarat wajib (mereka)**: harga menyentuh support → **JANGAN beli**; tunggu **pantulan +3 %** (entri
  valid) atau **jebolan −3 %** (batal); untuk token yang sudah jatuh: tunggu **reclaim** level dan bertahan
  di atasnya.
- **Pemicu**: konfirmasi pantulan/reclaim, ditambah volume (rencana XP: candle 5 m >$15k, stabil 2 candle).
- **Kadaluarsa**: level token muda "basi cepat" — bot mereka sendiri menulis itu [LCAT/3250].
- **Invalidasi**: candle 5 m tutup di bawah level (rencana XP: SL di bawah S3, risiko ±14 %).
- **Exit**: TP1/TP2/TP3 = +1R/+2R/+3R (kartu breakout bot) atau TP 2× versi pemilik.
- **Contoh sebelum entri**: WIFBIKE [BADI ALPHA/1995–1996, 15 Sep] (tahap 1 → jebol → batal) dan
  ZEREBLAST [CA grade A/2785, 17 Sep] (syarat reclaim tidak terpenuhi → tidak ada entri).
- **Data kita**: `support` / zona sudah dihitung di jalur runner; yang belum ada adalah **status dua tahap**
  (tersentuh → menunggu → valid/batal) yang tercatat per token.
- **Adaptasi kita (usulan)**: rekam saja dulu statusnya pada posisi/kandidat yang sudah ada; tidak menambah
  saringan entri baru (sesuai perintah "jangan tambah aturan dulu").

### Pola 3 — Token mikro dengan sinyal perilaku dev (bukan metrik)
- **Sumber**: temuan manual pemilik/anggota, bukan mesin (FATPARROT MC $4,25k; S MC $96k umur 7 menit).
- **Syarat wajib (mereka)**: dev membayar DEX setelah launch, LP dikunci lama, komunitas X hidup dan
  akunnya tidak berganti nama; ukuran kecil ("tipis-tipis").
- **Pemicu**: pembelian kecil segera, lalu ditambah bila perilaku dev terkonfirmasi.
- **Invalidasi**: fee dev jauh di bawah patokan, akun X rename, top-10 membengkak.
- **Exit**: sama (2× / 75 % / moonbag).
- **Data kita**: kita punya `tokens.first_seen_at`, `x_sebut`, dan skor rug; **tidak** punya "dev membayar
  DEX" maupun durasi kunci LP sebagai kolom.
- **Adaptasi kita (usulan)**: paling murah diuji sebagai **dua bendera boolean** di observasi, bukan gerbang.

**Label churn/pump — definisi saja, bukan gerbang** (sesuai arahan Astra):
`churn_bot` mereka = `swaps/holder per jam` dan `volume 24 j / MC`; ambang mereka 5/jam dan 10× (20× untuk
exit). Untuk kita: simpan **nilai mentah + cakupan data + alasan unknown** ke `observasi_ledger`
(jangan jadikan FAIL; pada `arc_swap` tanpa wallet, churn wallet = *unknown*, bukan 0).
`pump_ekstrem` mereka tidak pernah muncul sebagai gerbang bernama, hanya sebagai kalimat penilaian —
untuk kita: simpan return 1/5/15 menit dari harga pool valid, jarak ke puncak teramati **sebelum** keputusan,
umur pool, dan kedalaman likuiditas.

---

## 7. Yang mereka punya dan kita tidak (dan sebaliknya)

**Mereka punya**: kurator manusia yang memveto mesin (MOBI skor 88 % tetap ditolak); komunitas yang
menyetor CA lebih awal daripada mesin (kasus $S); agen AI yang menjawab per token dalam bahasa manusia;
dan rantai status posisi dengan diagnosis sebab.
**Kita punya**: pengukuran hasil otomatis dengan denominator penuh, backtest berbiaya nyata, katalog
wallet/KOL, multi-chain, dan aturan yang dibekukan sebelum melihat hasil.
**Yang belum dimiliki siapa pun**: bukti bahwa rantai mereka menghasilkan **profit bersih setelah biaya**
pada ukuran $40 — kartu kelipatan hanya membuktikan pergerakan harga, bukan fill.

---

## 8. Status & langkah berikutnya

- **Pembaca sudah HIDUP.** Config dipasang 17:05 WIB; bot di-restart oleh agen deploy pukul **17:28:23 WIB
  18 Sep** sehingga config terbaca: `sesi_chat_status.memebadi = ditemukan (supergroup "MEMEBADI")`, dan
  tiga pesan pertama sudah masuk dengan `backfill = 0`. **Jeda terima pertama: 21 s, 36 s, 118 s** (n = 3) —
  angka ini belum boleh dipakai sebagai latensi tetap: pesan pertama kemungkinan besar hasil catch-up
  GramJS setelah restart, bukan pengiriman real-time.
- Dua perbaikan menyusul dari tiga baris live itu, **berlaku pada restart berikutnya** (berkas sudah
  dideploy setelah restart 17:28): (a) pesan tanpa `replyTo` di grup forum kini dipetakan ke General (id 1)
  seperti pada backfill — sebelumnya `kanal` NULL; (b) pembaca live kini memakai `samarkanPengirim()` yang
  sama dengan backfill, sehingga nama anggota tidak pernah masuk DB. Tiga baris yang terlanjur tersimpan
  sudah disamarkan.
- Riwayat 2.809 pesan tersimpan (`backfill = 1`). Migrasi 088 menambah kolom `backfill` (dan menyiapkan
  tabel `badi_banding` yang **tidak dipakai** — pembanding per-sinyal ditunda atas perintah pemilik).
- Belum dijawab: apakah sinyal mereka menguntungkan untuk kita. Itu perlu (a) restart, (b) beberapa hari
  `dari_klaim = 0`, (c) pengukuran lewat `src2/alat/rapor-sumber-badi.ts`.
- Lintasan kedua yang layak dilakukan bila diminta: ambil `fwd_from`/`edit_date` dan **teks di caption
  gambar**, supaya rencana entri yang disampaikan lewat chart tidak hilang dari catatan.
