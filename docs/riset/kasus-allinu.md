# Kasus ALLINU — apa yang kita lihat, apa yang kita tolak, apa yang bisa dipetik (18 Sep 2026)

Pemicu: pemilik menunjukkan grafik ALLINU (Solana, CA `4MMQY9bwkxxTtsK3W227Q5ABT6yFY8Pmn9Ze7wmAXKY8`,
pair `7VKhbFtk…XNbQ`, launchpad **stonkfun**) dan berkata: *"kita pernah dapat sinyalnya, sampai turun di 200k,
dan ada trader F4 akumulasi sampai 10× tidak jual."* Dokumen ini memeriksa klaim itu dengan data kita sendiri.

Sumber data (HANYA BACA):

- produksi `162.243.55.229:/opt/memehunter/data/hunter.db` — 3 sesi `ssh … nice node -`, potret **18 Sep 2026 02:30 WIB**
  (`tokens`, `kol_alert`, `kol_fomo_events`, `keputusan`, `sinyal`, `positions`, `trades`, `proposals`,
  `tesis_ledger`, `x_sebut`, `holder_snapshots`, `caller_ca`, `kv`);
- dataset ekspor 15 hari `BT_DB=…/bt-data.db` (snapshot 2 Sep 00:44 → 17 Sep 00:42 WIB, 1.682.737 baris `token_snapshots`)
  untuk seluruh simulasi `src2/alat/lib-bt.ts`;
- `data/hunter.db` lokal **basi** (hanya s/d 2 Sep) — tidak dipakai.

Semua jam **WIB**. Simulasi memakai mesin jujur `lib-bt.ts` pasca-perbaikan Riset S (tanpa look-ahead, fee Solana nyata
`2,25 % + $0,207/tx + 1,5 % slip`, TTL masuk, kebijakan gap tetap).

---

## 0. Jawaban singkat untuk pemilik (≤ 8 kalimat)

1. Ya, kita dapat sinyalnya — lebih awal dari yang Anda ingat: tiga caller alpha memposting di **mcap $77 rb** (12 Sep 03:03),
   dan paper **F4S masuk di $230 rb** 13 menit kemudian lalu keluar **+365 %** ($21,43 → $99,61) dalam 27 menit.
2. Dasar sesungguhnya bukan 12 Sep melainkan **13 Sep 23:29 di mcap $240.342** (−94,4 % dari puncak hari-1), dan harga
   sudah **2× hanya 27 menit** sesudahnya.
3. Trader F4 yang Anda maksud adalah **RugDalio**: **32 beli, $54.064, NOL jual** dari $305 rb sampai $26,6 jt —
   dan alat kita sudah menamainya waktu itu ("RugDalio beli ke-19 tanpa jual" tercatat 13 Sep 23:53 pada mcap $304,6 rb).
4. Jadi kita tidak buta: bot menilai ALLINU **134 kali**, tetapi **68 kali ditolak gerbang `distribusi` dengan alasan
   "Bundle 40–68 %"** — token stonkfun memang bundled, dan aturan itu menutup pintu selama empat hari.
5. Satu-satunya **LOLOS** (14 Sep 02:39, skor 76, mcap $644 rb) gagal karena **rem anti-kejar**: harga 180 % di atas base
   → seluruh $16,07 dipasang sebagai limit 12,4 % di bawah harga, tidak pernah tersentuh, order kedaluwarsa 24 jam kemudian.
6. Kalau order itu dibeli di pasar, dengan exit AP hasilnya **+$590 dari $40** (+1.476 %); masuk di conviction ke-19
   (mcap $305 rb) dan hanya memegang memberi **+$2.782 dari $40** — itu harga sebenarnya dari kedua aturan tadi.
7. Pola "KOL beli ≥3× tanpa jual saat drawdown ≥70 %" memang **bukan kebetulan**: 15 hari terakhir ada **24 kejadian**,
   **46 % mencapai ≥2×** dalam 48 jam vs **18 %** pada 390 token dengan drawdown sama tanpa pola (≥5×: 13 % vs 4 %).
8. Tapi jujur: sebagai aturan dagang **belum lolos** — dengan exit dan biaya kita, **seluruh untung datang dari ALLINU
   saja** (59 % dari jumlah kelipatan; tanpa ALLINU grid terbaik −$34), jadi ini **hipotesis untuk TS/MP, bukan aturan hidup**.

---

## 1. Kronologi ALLINU

### 1.1 Titik waktu inti

| waktu (WIB) | peristiwa | mcap |
|---|---|---|
| 12 Sep 03:02:25 | `tokens.first_seen_at` (sumber `gmgn:stonkfun`) | $77 rb |
| 12 Sep 03:03 | **3 caller alpha** (`fomo 1610`, `fomo 3051`, `smol_intern`) posting serentak — `caller_ca`, harga $0,0000772 | ~$77 rb |
| 12 Sep 03:07 | sinyal `alpha-konfluensi`: "3 caller alpha dalam 1 mnt" | $108 rb |
| 12 Sep 03:16:41 | **alert KOL pertama**: soby0x beli $1.900 | **$257,9 rb** |
| 12 Sep 03:16:42 | **paper `UJI_F4S` masuk** @ $0,00022953 | ~$230 rb |
| 12 Sep 03:21:54 | `UJI_F4Sb` masuk @ $0,00088959; SolSwizzle beli $5.000 | $961 rb |
| 12 Sep 03:22:10 | `tokens.pair_created_at` (pool resmi) | — |
| 12 Sep 03:43 / 03:47 | **kedua posisi paper ditutup THESIS_STOP** ("holder beku, volume naik → distribusi") | $1,9–3,2 jt |
| 12 Sep 04:33 | **puncak hari-1** $0,0043121 | **$4,45 jt** |
| 12 Sep 04:33 → 14:54 | **umpan putus 621 menit** (lihat §4.3) | — |
| 13 Sep 23:29 | **DASAR** $0,0002403 — drawdown **−94,4 %** dari puncak hari-1 | **$240.342** |
| 13 Sep 23:53 | RugDalio beli $313 @ $304,6 rb → sinyal `conviction` "beli ke-19 **tanpa jual**" | $304,6 rb |
| 13 Sep 23:56 | **2× dari dasar** — 27 menit sesudah dasar | $610 rb |
| 14 Sep 02:39 | **satu-satunya keputusan LOLOS** (skor 76) → proposal 736 → posisi 3641 | $644 rb |
| 14 Sep 03:01 / 04:09 | **5× / 10×** dari dasar (3,5 j / 4,7 j sesudah dasar) | $1,27 jt / $2,80 jt |
| 14 Sep 22:45 – 15 Sep 14:52 | konsolidasi $0,97–3,07 jt (dip terakhir $974 rb) | — |
| 15 Sep 17:00 → 16 Sep 22:14 | **kaki besar**: $1,15 jt → **$29,11 jt ATH** | ×25 |
| 16 Sep 05:09 / 05:41 | paper `UJI_PT` & `UJI_MK` masuk di $19,9 jt / $18,4 jt — keduanya rugi kecil (THESIS_STOP "volume mati") | — |
| 18 Sep 02:30 | keadaan sekarang | **$22,23 jt** |

**Dari dasar ke ATH = 121×.** Dari entry paper pertama ($0,00022953) ke ATH = **127×**.

### 1.2 Tabel akumulasi per handle

Kolom "15 hari" = `kol_alert` di dataset ekspor (s/d 16 Sep 23:00); kolom "s/d 18 Sep 02:30" = produksi.

| handle | beli | $ beli | jual | $ jual | mcap beli min..maks | beli pertama | beli terakhir | jual pertama |
|---|---|---|---|---|---|---|---|---|
| **RugDalio** | **28 → 32** | $43.264 → **$54.064** | **0** | **$0** | $305 rb .. $26,6 jt | 12 Sep 03:30 | 17 Sep 23:13 | **TIDAK PERNAH JUAL** |
| NotARandomUser | 15 | $38.600 | 12 | $75.200 | $1,92 jt .. $14,7 jt | 12 Sep 03:43 | 16 Sep 09:31 | 12 Sep 04:52 |
| Eagle_0X | 12 | $53.010 | 2 | $12.500 | $1,31 jt .. $4,7 jt | 12 Sep 03:47 | 15 Sep 17:32 | 12 Sep 15:12 |
| SolSwizzle | 8 → 12 | $21.000 → $51.000 | 2 | $4.500 | $645 rb .. $23,0 jt | 12 Sep 03:21 | 18 Sep 01:23 | 12 Sep 07:00 |
| notanicecat69 | 10 | $42.496 | 2 → 7 | $11.100 → $21.200 | $791 rb .. $7,2 jt | 12 Sep 03:50 | 16 Sep 04:13 | 12 Sep 07:14 |
| Binkieee | 7 | $43.265 | 4 | $14.600 | $1,36 jt .. $5,6 jt | 12 Sep 03:44 | 12 Sep 09:00 | 12 Sep 03:52 |
| SpicyPeruvian_ | 6 | $23.600 | 2 | $8.900 | $1,48 jt .. $6,6 jt | 12 Sep 03:26 | 16 Sep 02:41 | 12 Sep 04:24 |
| **ventikohi** | 4 → **6** | $20.000 → **$30.000** | **0** | **$0** | $3,87 jt .. $25,1 jt | 12 Sep 04:35 | 17 Sep 05:06 | **TIDAK PERNAH JUAL** |
| Tsukikage | 4 | $43.300 | 3 → 9 | $6.200 → $24.500 | $13,1 jt .. $18,5 jt | 16 Sep 09:09 | 16 Sep 14:05 | 16 Sep 14:30 |
| cryptochi3f_ | 3 | $5.000 | 6 | $10.371 | $2,31 jt .. $3,3 jt | 12 Sep 03:50 | 12 Sep 03:50 | 12 Sep 03:56 |
| frankdegods | 2 | $50.000 | 2 | $27.100 | $6,01 jt .. $7,4 jt | 12 Sep 03:56 | 12 Sep 03:56 | 12 Sep 04:18 |
| **m0f0** | 1 | $1.000 | **0** | $0 | $17,55 jt | 16 Sep 09:51 | — | **TIDAK PERNAH JUAL** |
| soby0x / Samisa_btc / Rowdy | 1 | $1.900 / $2.000 / $10.000 | 1 | $5.100 / $2.400 / $9.900 | — | 12 Sep 03:16–03:55 | — | 3–16 mnt sesudah beli |

**RugDalio adalah trader F4 yang dimaksud pemilik.** Rincian pembeliannya di zona dasar (semua tanpa satu pun jual):

| # | waktu | $ | mcap | catatan |
|---|---|---|---|---|
| 16 | 12 Sep 20:28 | $695,58 | $1,30 jt | sesudah −70 % dari puncak hari-1 |
| 17–18 | 13 Sep 02:07 (×2) | $500 + $500 | $832 rb / $784 rb | |
| **19** | **13 Sep 23:53** | **$313,44** | **$304,6 rb** | **24 menit sesudah DASAR $240 rb** |
| 20 | 13 Sep 23:56 | $314,61 | $389,7 rb | |
| 21 | 14 Sep 01:34 | $942,72 | $447,0 rb | |
| 22 | 14 Sep 02:04 | $1.400 | $485,1 rb | |
| 23 | 14 Sep 02:18 | $678,66 | $685,8 rb | |
| 24–25 | 14 Sep 04:00 / 04:30 | $2.500 + $283 | $2,00 jt / $2,65 jt | |
| 26–32 | 15–17 Sep | $1.000 … $5.200 | $5,44 jt … $26,56 jt | menambah sampai 87× dari dasar |

Konteks penting: RugDalio **bukan** trader yang "tidak pernah jual". Dalam 16 hari dia mencatat **170 beli / 140 jual**
($354.770 / $332.825). Pada PONS dia jual 33×, pada SHROOM 27×, pada NEARKAT 15×. **ALLINU adalah satu-satunya token
dengan 32 beli dan nol jual** — itulah yang membuat sinyalnya berarti.

### 1.3 Kartu & sinyal yang kita hasilkan

`sinyal` untuk ALLINU: **306 baris** — `fomo-alert` 112, `konfluensi-keluar` 85, `telegram` 54, `fomo-konfluensi` 26,
`conviction` 17, `absorpsi` 5, `alpha-konfluensi` 1, `proposal` 1, `posisi` 1, `uji:F4S/F4Sb/PT/MK` 4.

**Kartu absorpsi (5)** — memori `absorpsi-allinu.md` benar, kartunya memang terbit:

| waktu | mcap | isi |
|---|---|---|
| 12 Sep 20:48 | $1,60 jt | dd 63 %, jual 1 j 219 vs beli 228, rentang 9 % |
| 13 Sep 04:49 | $783 rb | dd 52 %, jual 96 vs beli 56, rentang 12 % |
| 14 Sep 13:25 | $2,17 jt | dd 37 %, jual 60 vs beli 60, rentang 11 % |
| 16 Sep 16:33 | $18,25 jt | dd 30 %, jual 133 vs beli 40, rentang 12 % |
| 17 Sep 21:55 | $19,06 jt | dd 38 %, jual 46 vs beli 57, rentang 11 % |

**Konfluensi**: 26 kartu `fomo-konfluensi`. Yang relevan di zona dasar — 13 Sep 02:07 "2 trader dalam 38 mnt,
**sudah jual 0**, MC $645.100→$832.100"; 14 Sep 02:57 "2 trader dalam 83 mnt, sudah jual 0"; 14 Sep 03:30 "3 trader
dalam 116 mnt, sudah jual 0"; 14 Sep 03:37 "4 trader dalam 93 mnt, sudah jual 0".

**Conviction** (deteksi akumulasi tanpa jual) menyala persis pada RugDalio: beli ke-16 (12 Sep 20:28), ke-17
(13 Sep 02:08), **ke-19 (13 Sep 23:53, mcap $304,6 rb)**, ke-21, ke-23, ke-24, ke-25.

**`tesis_ledger`**: 3 tesis, semuanya **backfill tanggal 17 Sep** (mcap $15,96–26,94 jt), `kartu = 0` — tidak ada kartu
tesis yang dikirim sebelum kenaikan. **`x_sebut`**: 22 sebutan, seluruhnya tertangkap **17 Sep 14:11–21:47** (backfill
nitter) — konfluensi 4 handle yang dicatat x-scan 17 Sep adalah **sesudah** 100× terjadi, bukan sinyal awal.
**`semesta30`, `runner_kandidat`, `mclaren_kandidat`, `leakme_sinyal`, `saran_alpha`: kosong untuk ALLINU.**

### 1.4 Posisi paper

| id | varian | masuk | harga masuk (mcap) | keluar | alasan | modal | realized |
|---|---|---|---|---|---|---|---|
| 3133 | `UJI_F4S` | 12 Sep 03:16:42 | $0,00022953 (~$230 rb) | 12 Sep 03:43:18 @ $0,0018072 (7,9×) | TP+80 % lalu **THESIS_STOP** | $21,43 | **+$78,18 (+365 %)** |
| 3134 | `UJI_F4Sb` | 12 Sep 03:21:55 | $0,00088959 (~$890 rb) | 12 Sep 03:47:20 @ $0,0026115 | TP+80 % lalu **THESIS_STOP** | $21,43 | **+$27,52 (+128 %)** |
| 3641 | proposal 736 (AUTO) | 14 Sep 02:39:38 | — | 15 Sep 02:39:36 | **"Tidak pernah terisi — semua order kedaluwarsa"** | $16,07 | **$0** |
| 4388 | `UJI_PT` | 16 Sep 05:21 | $0,019959 ($20,0 jt) | 16 Sep 06:59 | THESIS_STOP "volume mati" | $21,43 | −$1,73 |
| 4395 | `UJI_MK` | 16 Sep 05:52 | $0,018413 ($18,4 jt) | 16 Sep 06:59 | THESIS_STOP "volume mati" | $21,43 | −$0,15 |

Total paper ALLINU: **+$103,82**. Tidak ada posisi live (`live_positions` kosong) — memang chain Solana live
sedang menunggu saldo (`helius-solana-terpasang.md`).

Catatan jujur untuk 3133/3134: **THESIS_STOP hari-1 bukan kesalahan.** Ia menjual di 7,9× dan 2,9×; 20 jam kemudian
token turun ke −94 %. Kesalahan yang sesungguhnya terjadi **sesudahnya** — kita tidak pernah masuk lagi.

### 1.5 Holder

`token_snapshots.holder_count` untuk ALLINU **beku di 4240 dari 12 Sep 14:54 sampai 14 Sep 20:47** (≈ 30 jam),
lalu 3526 (14 Sep 22:48) → 3236 (15 Sep 16:53) → tetap 3236 sampai sekarang. Umpan holder **turun** sepanjang
kenaikan 12× — jadi "holder naik" **tidak** terlihat sebagai sinyal, dan justru dipakai gerbang untuk menolak
(15 Sep 17:35: "Holder BEKU di 3236 … indikasi distribusi sebelum rug", ≈ 29 jam sebelum ATH).
`holder_snapshots` hanya menyimpan nilai USD top-holder, bukan jumlah holder: holder teratas naik
$30 rb (12 Sep) → $37,7 rb (13 Sep 23:56, dasar) → $718 rb (17 Sep).

---

## 2. Apa yang terlewat — dan aturan mana yang menutup pintu

### 2.1 Yang SUDAH terlihat di data kita pada 13–14 Sep (tanpa look-ahead)

Pada 14 Sep 02:39, saat gerbang akhirnya LOLOS, jejak keputusan sendiri mencatat semuanya:

| bukti | nilai saat itu | tersedia? |
|---|---|---|
| akumulasi KOL tanpa jual | RugDalio beli ke-23, **0 jual**, total $34,7 rb | ✅ sinyal `conviction` ×7 |
| konfluensi ≥2 sumber | 4 trader dalam 93 mnt, **sudah jual 0** | ✅ `fomo-konfluensi` ×4 di zona dasar |
| absorpsi (jual banyak, harga tahan) | 13 Sep 04:49 "dd 52 %, jual 96 vs beli 56, rentang 12 %" | ✅ kartu terbit |
| zona support valid | jejak gerbang `struktur`: **"BULLISH, 5 support"**, "S1 disentuh 2×" | ✅ |
| likuiditas / volume | $78,1 rb liq (12,1 % mcap), vol 24 j 104 % mcap, tekanan beli 239:195 | ✅ |
| distribusi wallet | 4240 holder, 117 smart money, 9 KOL, **top trader 100 % hold**, 14 wallet jago | ✅ |
| **holder naik?** | **TIDAK** — "holder 0 (stagnan/turun)" | ❌ umpan beku |
| **narasi X** | **TIDAK** — seluruh 22 `x_sebut` baru masuk 17 Sep | ❌ backfill |

Jadi dari enam bukti yang biasa kita minta, **lima ada** pada 13–14 Sep. Yang tidak ada justru dua yang datanya rusak.

### 2.2 Aturan kita yang menolak / menutup

134 keputusan ALLINU (12–18 Sep): **72 TOLAK**, 61 TAHAN, **1 LOLOS**.

| penahan | n | alasan |
|---|---|---|
| `distribusi` (TOLAK) | **68** | **seluruhnya "Bundle 40–68 % — supply dikuasai pembelian bundel saat launch"** |
| `aliran` (TOLAK) | 4 | 3× "Volume 24 j 97–125× likuiditas — pola distribusi/wash sebelum rug", 1× "Holder BEKU di 3236" (15 Sep 17:35) |
| `syaratPasar` (TAHAN) | 36 | mcap > batas $2 jt sesudah 14 Sep 09:35 |
| `struktur` (TAHAN) | 19 | seluruhnya 15 Sep 10:48–16:45, tepat di dip terakhir sebelum kaki besar |
| `risikoImbalan` (TAHAN) | 6 | skor 52–71 < ambang 65 |

**Penahan nomor satu adalah gerbang bundle** (`src2/keputusan/gerbang/distribusi.ts:93`, `if (bundle > 40)`).
GMGN melaporkan `bundlerRate` ALLINU **0,4313**; nilainya meluruh 68 % → 40 % selama lima hari, jadi ALLINU berada
tepat di sisi salah ambang selama empat hari. Ironisnya keputusan 14 Sep 02:39 LOLOS bukan karena bundle turun,
melainkan karena `gmgn_json` tidak tersedia pada tick itu — **satu-satunya pintu yang terbuka adalah cegukan data.**

**Penahan nomor dua adalah rem anti-kejar** (`src2/dagang/strategi.ts:112`, `antiKejarNaikPct = 40`).
Rencana proposal 736 berbunyi persis:

> ⚠️ Harga sudah naik 180 % dari base (> 40 %) — porsi market TIDAK dibeli sekarang, dialihkan ke support (anti-kejar).
> Rung S1 dipasang 1 level lebih dalam + 2 % di bawah support. Total 50 % modal tidak dipasang.

Seluruh $16,07 menjadi satu limit di **$0,00056414** (12,4 % di bawah $0,000644). Harga terendah sesudah itu sampai
order kedaluwarsa adalah **$0,000817** — limit tidak pernah dalam jangkauan. **ALLINU tidak pernah menengok ke belakang.**

Yang **bukan** penyebab: umur (48 j baru terlewat pada 14 Sep 04:00, sesudah LOLOS); batas alert $450 (RugDalio memang
beli $313 & $315 di dasar, tetapi beli $942 dan $1.400 pada 14 Sep 01:34/02:04 di mcap $447–485 rb sudah di atas batas);
SL −30/−35 (posisi tidak pernah terisi, jadi tidak pernah kena SL); time-stop (idem).
`alertFomoSolana: false` juga tidak relevan — jalur yang memberi paper F4S/F4Sb adalah jalur uji, bukan alert-fomo.

### 2.3 Simulasi jujur — harga dari kedua aturan itu

Modal **$40**, fee Solana nyata, entry = snapshot pertama ≥ waktu sinyal + 45 dtk (TTL 15 mnt), `lib-bt.ts`.

**Titik masuk yang benar-benar tersedia saat itu:**

- **A** = sinyal `conviction` ke-19, 13 Sep 23:53 → masuk 23:54 @ $0,000316 (mcap $316 rb)
- **B** = beli RugDalio $1.400 (≥ batas $450), 14 Sep 02:04 → masuk 02:06 @ $0,000539 (mcap $539 rb)
- **C** = proposal 736 LOLOS, 14 Sep 02:39, **dibeli di pasar** alih-alih limit anti-kejar → masuk 02:40 @ $0,00086 (mcap $860 rb)
- **D** = `fomo-konfluensi` 3 trader tanpa jual, 14 Sep 03:30 → masuk 03:32 @ $0,002047 (mcap $2,2 jt)

| exit | A ($316 rb) | B ($539 rb) | C ($860 rb) | D ($2,2 jt) |
|---|---|---|---|---|
| **AP** SL35 / TP+500 jual 50 % / trail 45 / time-stop 6 j | **+$164,75** (+412 %) | **+$134,49** (+336 %) | **+$590,56** (+1.476 %) | +$0,56 (+1 %) |
| AP dengan time-stop **keras** 6 j | +$164,75 | +$116,20 | +$46,65 | +$11,68 |
| F4 baku SL50 / TP80 jual 50 % / trail 51 / 4 j | +$11,50 | +$49,14 | +$28,31 | −$0,25 |
| Rencana 736 apa adanya SL35 / TP100 jual 60 % / trail 45 | +$20,21 | +$48,06 | +$31,82 | −$0,25 |
| **"tahan sampai holder turun ≥10 % dari puncak"** | **+$2.781,73** (+6.954 %)¹ | **+$1.614,21** (+4.036 %)¹ | **+$997,05** (+2.493 %)¹ | +$8,31 |
| struktural SL −50 tanpa TP | sama dengan baris di atas¹ | sama¹ | sama¹ | +$8,31 |

¹ **Peringatan kejujuran.** Pemicu "holder turun" **tidak pernah menyala** dengan umpan holder yang beku, jadi exit ini
setara "tahan sampai akhir data" (17 Sep 00:42). Dengan `gapMaksDetik` baku 180 dtk, ketiganya berhenti sebagai
`unresolved` pada putus umpan 14 Sep 21:39 (A +$274, B +$144, C +$75). Angka besar di tabel adalah **sensitivitas
`gapMaksDetik = 24 j`** — sah untuk membaca berapa yang ditinggalkan, **tidak sah** sebagai bukti strategi.

Bacaan: **rem anti-kejar sendirian memakan +$590 pada posisi $40** (selisih C-AP vs $0 yang sebenarnya terjadi).
Exit AP menangkap 412 % di A tetapi melepas sisa 92× — trailing 45 % memotong pada 14 Sep 05:53, dua hari sebelum kaki besar.

### 2.4 Kontrol acak (token seumur)

209 token Solana ber-alert lahir 8–14 Sep; entry acak pada umur ≈ 44 ± 6 jam, exit sama.
Hanya **26** masih punya quote pada umur itu (183 sudah tidak diikuti/mati — itu sendiri base rate-nya).

| exit | n | total | rata | median | menang | tanpa-terbaik |
|---|---|---|---|---|---|---|
| AP SL35/TP500/tr45/6 j | 26 | −$0 | −$0,02 | −$4,16 | 8 % | −$141 |
| AP keras 6 j | 26 | +$45 | +$1,71 | −$3,44 | 19 % | −$96 |
| F4 baku | 26 | −$47 | −$1,80 | −$4,16 | 15 % | −$111 |
| tahan tanpa SL | 26 | +$81 | +$3,13 | −$4,16 | 15 % | −$111 |

Median acak **negatif di semua exit, menang 8–19 %**. ALLINU di titik A/B/C ada di ekor kanan jauh — tetapi
ekor itulah yang harus dibuktikan bisa dipilih di muka, dan itu isi §3.

---

## 3. Hipotesis lintas token untuk TS / MP

**Definisi pola (dapat dihitung di muka, tanpa look-ahead):** pada alert beli ke-n (n ≥ 3) oleh satu handle pada satu
token, (a) handle itu **belum pernah** mencatat alert jual pada token itu, (b) jarak beli pertama → beli ini **≥ 24 jam**,
(c) harga saat itu **≤ 30 % dari ATH-sejauh-ini** (drawdown ≥ 70 %, ATH dihitung hanya dari snapshot ≤ saat itu).
Satu kejadian per token, yang pertama memenuhi syarat.

**Baseline pembanding:** token ber-alert yang **pertama kali** turun ≥ 70 % dari ATH-sejauh-ini, minimal 24 jam sesudah
alert pertamanya, **tanpa** pola di atas.

Dataset 15 hari: 14.946 alert, **1.494 token ber-alert**, **414 token** pernah drawdown ≥ 70 % (≥24 j setelah alert pertama).

| kelompok | n | ≥2× | ≥5× | median kelipatan | maks | tersensor |
|---|---|---|---|---|---|---|
| **pola akumulasi**, horizon 48 j | **24** | **11 (46 %)** | **3 (13 %)** | **1,93×** | 24,9× | 4 |
| baseline, horizon 48 j | 371 | 66 (**18 %**) | 14 (**4 %**) | 1,22× | (artefak) | 115 |
| pola akumulasi, horizon 7 hari | 24 | 11 (46 %) | 3 (13 %) | 1,93× | **100,8×** | 21 |
| baseline, horizon 7 hari | 373 | 77 (**21 %**) | 22 (**6 %**) | 1,24× | (artefak) | 322 |

Kelipatan = harga maksimum sesudah kejadian ÷ harga saat kejadian. "Tersensor" = horizon melewati akhir data
(16 Sep 17:42 UTC), jadi angka 7 hari **kurang-lapor** untuk kejadian setelah 10 Sep. Maks baseline (14.582×) adalah
artefak harga mendekati nol, bukan runner — median jauh lebih informatif.

**Ke-24 kejadian:**

| waktu | chain | token | handle | beli ke- | rentang | dd | 48 j | 7 hari |
|---|---|---|---|---|---|---|---|---|
| 06 Sep 11:59 | robinhood | ZORDI | Binkieee | 4 | 48 j | 76 % | 4,87× | 4,87× |
| 09 Sep 06:41 | solana | 🕯️ | SolSwizzle | 5 | 25 j | 83 % | 10,70× | 10,91× |
| 09 Sep 19:28 | bsc | Max | ether_monk | 6 | 129 j | 71 % | 1,15× | 1,15× |
| 10 Sep 05:35 | robinhood | SHROOM | AvgJoesCrypto | 9 | 150 j | 71 % | 1,58× | 1,58×* |
| 10 Sep 09:03 | bsc | BNC4 | NachSOL | 4 | 35 j | 82 % | 1,02× | 1,03×* |
| 10 Sep 09:16 | robinhood | Hound | NachSOL | 6 | 45 j | 75 % | 1,43× | 1,43×* |
| 10 Sep 11:30 | robinhood | microduck | bluntz_capital | 8 | 141 j | 72 % | 1,21× | 1,22×* |
| 10 Sep 13:14 | bsc | BREW | ether_monk | 6 | 41 j | 70 % | 3,34× | 3,34×* |
| 10 Sep 21:41 | robinhood | RKST | AvgJoesCrypto | 10 | 92 j | 73 % | 3,01× | 3,01×* |
| 11 Sep 14:32 | robinhood | FAB | lordarbiter | 8 | 51 j | 74 % | 3,02× | 4,04×* |
| 12 Sep 16:58 | solana | EMBERCAT | m0f0 | 3 | 24 j | 80 % | 2,90× | 2,90×* |
| 12 Sep 20:16 | solana | ROCK | pianches | 16 | 24 j | 78 % | 2,79× | 2,79×* |
| 12 Sep 21:43 | solana | WC | pianches | 7 | 43 j | 74 % | 1,52× | 1,52×* |
| 13 Sep 00:19 | robinhood | FATCOIN | twaptops | 4 | 25 j | 91 % | 0,75× | 0,75×* |
| 13 Sep 09:17 | robinhood | ANTHROPIG | m0f0 | 11 | 26 j | 83 % | 1,39× | 1,39×* |
| **13 Sep 23:53** | **solana** | **ALLINU** | **RugDalio** | **19** | **44 j** | **93 %** | **24,91×** | **100,76×*** |
| 14 Sep 02:10 | bsc | 牛梦 | sadcrissy | 3 | 46 j | 71 % | 1,17× | 1,17×* |
| 14 Sep 12:09 | robinhood | FLYBRAIN | corleonefnf | 18 | 75 j | 74 % | 1,05× | 1,05×* |
| 14 Sep 20:32 | solana | DFC | pianches | 7 | 50 j | 87 % | 14,46× | 14,46×* |
| 15 Sep 00:41 | bsc | うさぎ | soby0x | 7 | 137 j | 76 % | 1,93× | 1,93×* |
| 15 Sep 01:01 | robinhood | LIGMA | brrrgrrrz | 3 | 262 j | 94 % | 3,89×* | 3,89×* |
| 15 Sep 02:09 | bsc | FLORK | cryptochi3f_ | 7 | 150 j | 75 % | 1,22×* | 1,22×* |
| 15 Sep 22:21 | robinhood | ZZZ | Rowdy | 8 | 253 j | 72 % | 0,98×* | 0,98×* |
| 17 Sep 00:00 | robinhood | RSI | NotARandomUser | 3 | 45 j | 80 % | 2,30×* | 2,30×* |

`*` = tersensor oleh akhir data.

**Konsentrasi (angka yang menentukan).** ALLINU sendirian menyumbang **59 %** dari jumlah kelipatan 7 hari (n = 24);
tanpa ALLINU median turun 1,93× → **1,58×**, dan ≥2× menjadi 10/23 = 43 % (masih di atas baseline 21 %).

**Uji dagang sesungguhnya** — grid exit baku `lib-bt` (24 exit + AP + dua exit tahan), modal $40, fee per chain:

| kelompok | n sinyal | masuk | exit terbaik | total | tanpa-terbaik | menang | putusan |
|---|---|---|---|---|---|---|---|
| pola akumulasi | 24 | 16 | SL25 TP150/50 tr30 ts240 | **+$62** | **−$34** | 38 % | **TIDAK LOLOS** |
| pola akumulasi **tanpa ALLINU** | 23 | 15 | SL25 TP60/50 tr30 ts60 | **−$34** | −$56 | 33 % | **TIDAK LOLOS** |
| baseline dd ≥70 % | 390 | 354 | SL35 TP100/50 tr45 ts60 | **−$728** | −$876 | 20 % | **TIDAK LOLOS** |

Delapan dari 24 sinyal **tidak bisa dimasuki** (`tanpa_quote`) — untuk token yang sudah drawdown 70 %, umpan harga
sering sudah jarang. Itu bagian dari biaya pola ini, bukan detail teknis.

### 3.1 Yang bisa dan tidak bisa disimpulkan

**Bisa:** pola "akumulasi berulang KOL tanpa jual saat drawdown ≥70 %" adalah **penyaring yang nyata** — ia menaikkan
peluang ≥2× dari 18–21 % menjadi 46 % dan ≥5× dari 4–6 % menjadi 13 %, dengan penyaringan yang keras (24 dari 414 token
ber-drawdown, 5,8 %). Pola ini muncul di **keempat chain** dan bukan milik satu handle (12 handle berbeda).

**Tidak bisa:** menjadikannya aturan hidup. n = 24 dengan seluruh untung dari satu token, tanpa-terbaik negatif di semua
exit, dan dua dari tiga syarat lolos `lib-bt` gagal. Estimasi 46 % punya interval kepercayaan ±20 poin pada n = 24.

**Usul untuk TS / MP (hipotesis, bukan aturan):**

1. **`konvComittedKOL`** — fitur skor, bukan gerbang: `beliTanpaJual ≥ 3 ∧ rentang ≥ 24 j ∧ dd ≥ 70 %` → bonus skor
   (nilainya sudah dihitung `conviction`; yang belum ada hanyalah **konsumennya**).
2. **Pengecualian anti-kejar untuk konteks dasar**: bila dd dari ATH ≥ 70 %, "180 % di atas base" mengukur pantulan dari
   dasar, bukan pengejaran puncak. Usul: rem anti-kejar dibandingkan terhadap **ATH**, bukan base lokal; atau porsi market
   minimum 25 % tetap dibeli saat dd ≥ 70 % (uji A/B, jangan langsung dipasang — `jangan-tambah-aturan-dulu.md`).
3. **Gerbang bundle bukan gerbang, tapi skor** untuk token launchpad (stonkfun/pump): `bundlerRate` meluruh alami;
   ambang keras 40 % memblokir seluruh kelas token selama 3–5 hari pertama. Perlu uji terpisah: berapa PnL token
   bundle 40–70 % yang lolos saringan lain, dibanding bundle < 40 %.
4. **Jangan pakai `holder_count` untuk thesis stop** pada token Solana sebelum umpan holder diperbaiki. ALLINU membuktikan
   pembacaan beku memicu "distribusi sebelum rug" dua kali (12 Sep, 15 Sep) — sekali benar, sekali 24 jam sebelum ATH.
5. **Exit**: trailing 45 % memotong runner ini pada 412 % dari 9.200 % yang tersedia. Bila pola `konvComittedKOL` ada,
   layak diuji **moonbag tanpa trailing** untuk sisa setelah TP1 (sejalan `f4r-tp2-moonbag.md`).

---

## 4. Batas & catatan kejujuran

1. **Sensor waktu.** Dataset ekspor berhenti 17 Sep 00:42 WIB; kenaikan ALLINU 15–16 Sep hanya sebagian tercakup, dan
   21 dari 24 kejadian pola tersensor pada horizon 7 hari. Semua angka 7 hari adalah **batas bawah**.
2. **Satu token = satu cerita.** Tabel §3 punya n = 24. Ini bukan bukti; ini alasan untuk merancang uji, dan uji dagangnya
   sudah dijalankan di atas — gagal.
3. **Putus umpan.** Jalur ALLINU punya 19 gap > 180 dtk, dua di antaranya **621 menit (12 Sep 04:33–14:54)** dan
   **339 menit (14:54–20:34)** — persis menutupi seluruh jatuh dari puncak hari-1. Setiap angka "tahan lama" karena itu
   diberi dua versi (baku 180 dtk vs sensitivitas 24 j), dan yang dipakai sebagai kesimpulan adalah yang **baku**.
4. **Mcap dari umpan, bukan on-chain.** `penjaga-harga.md` berlaku: angka mcap di sini berasal dari umpan DexScreener/Gecko
   yang sudah terbukti bisa salah 19× pada kasus ROI. Kronologi di §1.1 konsisten dengan grafik pemilik, tetapi setiap
   keputusan nyata tetap perlu last-look ke pool.
5. **Tidak ada eksekusi live.** Seluruh dokumen ini hanya-baca; tidak ada order, tidak ada perubahan konfigurasi.
   Usul di §3.1 sengaja tidak dipasang — sesuai `jangan-tambah-aturan-dulu.md`.

**Skrip reproduksi** (semua di scratchpad sesi, hanya-baca):
`sim.ts` (§2.3 & §2.4), `sim2.ts` (gap & sensitivitas), `pola.ts` (§3 kelipatan), `pola2.ts` (§3 uji dagang),
dijalankan dengan `BT_DB=…/bt-data.db npx tsx <skrip>`.
