# Hasil riset M — latensi jalur alert & harga satu detik (17 Sep 2026)

Dataset ekspor `bt-data.db`, KINI = 2026-09-16 17:42 UTC, modal $40/posisi, mesin uji `lib-bt.ts` (fee nyata + slippage 1,5 %).
Semua angka di bawah dalam **detik**, kecuali disebut lain.

## Ringkasan (jawaban untuk hipotesis "kita selalu terlambat")

1. **Telegram bukan penyebabnya.** Alert copyfomo datang median **3 dtk** sesudah blok di Solana dan **2 dtk** di Robinhood
   (p90 83 / 8 dtk). Bot membuka posisi paper median **0 dtk** sesudah alert. Jalur relay+bot ≈ 3–5 dtk total.
2. **Kolektor tape kita sendiri justru lebih lambat dari copyfomo**: whobought median 14 dtk (polling), rhtrenches 2 dtk (WS).
   Memakai tape sebagai "jalur cepat" akan MEMPERLAMBAT kita, bukan mempercepat.
3. **Yang tidak bisa dijawab data lama**: hanya 21 % alert Solana punya baris tape padanan, jadi kita tidak tahu berapa banyak beli KOL
   yang copyfomo LEWATKAN sama sekali. Itu justru pertanyaan yang paling bernilai — dan itulah yang direkam `cepat_deteksi` (bagian 5).
4. **Kurva nilai waktu nyata tapi tumpul di bawah 60 dtk**: AP jeda 20 dtk +947.2 → 45 dtk +887.0 → 120 dtk +356.5,
   TAPI 85 % titik masuk 20 dtk memakai SNAPSHOT YANG SAMA dengan 45 dtk. Snapshot berjarak ±60 dtk (bagian 2),
   jadi **backtest ini tidak sanggup membedakan 20 dtk dari 45 dtk**; bedanya datang dari 15 % sisanya. Angka < 60 dtk harus dibaca sebagai indikasi, bukan bukti.
5. Yang kuat: **AP runtuh di paruh 2 begitu jeda ≥ 60 dtk** (-32.7), sedangkan @rugdalio bertahan lolos sampai 180 dtk.
   Artinya "umur edge ±2 menit" hanya berlaku untuk atensi grup alpha (AP), bukan untuk jalur per-trader (PT).


## 1. Latensi jalur — berapa detik kita tertinggal, di potongan mana

| potongan jalur | Solana | Robinhood |
|---|---|---|
| **beli on-chain → alert copyfomo** (beli terakhir sebelum alert) | n 285 · p25 3 · **med 3** · p75 11 · p90 83 · maks 854 | n 969 · p25 2 · **med 2** · p75 4 · p90 8 · maks 158 |
| beli on-chain PERTAMA di token itu → alert | n 285 · p25 3 · **med 15** · p75 249 · p90 610 · maks 874 | n 969 · p25 2 · **med 7** · p75 109 · p90 510 · maks 897 |
| **alert → posisi paper dibuka (bot)** | n 263 · p25 0 · **med 0** · p75 3 · p90 55 · maks 3341 | n 1145 · p25 0 · **med 0** · p75 1 · p90 7 · maks 3533 |
| tape kolektor kita sendiri (diterima − on-chain) | n 133683 · p25 8 · **med 14** · p75 20 · p90 28 · maks 137 (whobought, polling) | n 14814 · p25 1 · **med 2** · p75 9 · p90 15 · maks 597 (rhtrenches, WS) |

Cakupan pencocokan: Solana 285/1386 alert (21 %), Robinhood 969/1812 (53 %).
Sisanya tidak punya baris tape padanan (handle di luar liputan whobought/rhtrenches, atau token di luar jendela tape).

Latensi bot per varian (n ≥ 10):

| varian | n | med | p90 | maks |
|---|---|---|---|---|
| F | 338 | 0 | 1 | 11 |
| F4 | 264 | 0 | 4 | 68 |
| FF | 241 | 0 | 3 | 850 |
| Fb | 183 | 0 | 1 | 14 |
| F4b | 168 | 0 | 2 | 17 |
| F4R | 123 | 1 | 6 | 68 |
| F4S | 80 | 0 | 4 | 17 |
| FW | 78 | -1 | 667 | 2929 |
| AB | 74 | 0 | 4 | 20 |
| F4Sb | 69 | 0 | 3 | 13 |
| W | 65 | 874 | 3201 | 3533 |
| (tanpa varian) | 54 | 1763 | 3205 | 3518 |
| F5 | 21 | 0 | 1 | 6 |

Posisi paper tanpa alert padanan: 276/2063 (varian non-alert: W, MK, M, AP …).
`live_positions` tidak ada di ekspor ini — latensi beli LIVE hanya bisa dibaca di DB produksi (laporan PM sudah mencetak "Latensi alert→beli" tiap hari).

## 2. Batas ukur: resolusi `token_snapshots`

| chain | snapshot pertama ≥ alert | jarak antar-snapshot sesudah alert |
|---|---|---|
| solana | n 397 · p25 13 · **med 34** · p75 53 · p90 67 · maks 572 | n 3493 · p25 58 · **med 61** · p75 64 · p90 77 · maks 349 |
| robinhood | n 399 · p25 14 · **med 28** · p75 49 · p90 62 · maks 221 | n 3594 · p25 59 · **med 61** · p75 64 · p90 76 · maks 436 |
| bsc | n 298 · p25 18 · **med 36** · p75 63 · p90 181 · maks 463 | n 2552 · p25 37 · **med 60** · p75 61 · p90 66 · maks 410 |

## 3. Harga satu detik: PnL setelah fee vs jeda masuk

### AP — post pertama grup alpha fomomulti (Solana) — exit SL25 TP150/50 tr30 ts60, 137 titik masuk

| jeda masuk | n | menang | total | tanpa terbaik | paruh 1 / 2 | lolos | titik masuk sama dengan jeda 45 dtk |
|---|---|---|---|---|---|---|---|
| 20 dtk | 115 | 33 % | +1126.7 | **+947.2** | +725.9 / +92.5 | ✅ | 85 % |
| 45 dtk | 115 | 33 % | +1066.5 | **+887.0** | +688.2 / +70.0 | ✅ | 100 % |
| 60 dtk | 115 | 31 % | +892.3 | **+712.7** | +616.6 / -32.7 | — | 90 % |
| 90 dtk | 115 | 30 % | +722.8 | **+543.3** | +497.8 / -83.3 | — | 69 % |
| 120 dtk | 115 | 29 % | +536.0 | **+356.5** | +555.3 / -327.6 | — | 50 % |
| 180 dtk | 115 | 30 % | +929.9 | **+604.0** | +536.5 / -112.1 | — | 37 % |

Jendela `caller_post`: 2026-09-10 13:11 → 2026-09-16 15:10 (6.1 hari); tengah pecah-waktu memakai rentang titik, bukan `kini − hari/2`.

### PT — @rugdalio Solana (exit mesin edge) — exit SL35 TP150/50 tr45 ts240, 58 titik masuk

| jeda masuk | n | menang | total | tanpa terbaik | paruh 1 / 2 | lolos | titik masuk sama dengan jeda 45 dtk |
|---|---|---|---|---|---|---|---|
| 20 dtk | 48 | 52 % | +668.3 | **+549.3** | +123.6 / +387.6 | ✅ | 79 % |
| 45 dtk | 48 | 46 % | +585.1 | **+466.0** | +75.4 / +352.4 | ✅ | 100 % |
| 60 dtk | 48 | 44 % | +547.1 | **+428.1** | +52.6 / +337.3 | ✅ | 85 % |
| 90 dtk | 48 | 46 % | +539.1 | **+400.4** | +21.6 / +337.0 | ✅ | 48 % |
| 120 dtk | 48 | 50 % | +534.3 | **+395.6** | +24.4 / +329.5 | ✅ | 33 % |
| 180 dtk | 47 | 53 % | +558.9 | **+479.3** | +129.2 / +304.7 | ✅ | 32 % |

### Semua alert beli handle inti Solana (36 handle) — exit terbaik grid pada jeda 45 dtk, dikunci — exit SL25 TP60/50 tr30 ts60, 1039 titik masuk

| jeda masuk | n | menang | total | tanpa terbaik | paruh 1 / 2 | lolos | titik masuk sama dengan jeda 45 dtk |
|---|---|---|---|---|---|---|---|
| 20 dtk | 680 | 23 % | +683.4 | **-555.3** | +432.6 / -1158.7 | — | 75 % |
| 45 dtk | 678 | 21 % | +220.4 | **-1018.2** | +282.8 / -1434.4 | — | 100 % |
| 60 dtk | 678 | 21 % | +12.8 | **-1225.9** | +226.5 / -1585.8 | — | 86 % |
| 90 dtk | 677 | 20 % | -1462.6 | **-2701.3** | -1055.7 / -1804.1 | — | 51 % |
| 120 dtk | 675 | 19 % | -1577.7 | **-2816.4** | -1110.7 / -1864.1 | — | 35 % |
| 180 dtk | 672 | 17 % | -3293.3 | **-3376.3** | -1322.7 / -2086.3 | — | 29 % |

## 4. Verifikasi `wb_tape.ts_ms` = `blockTime` (128 sampel RPC publik, 22 gagal)

|beda| detik: n 128 · p25 0 · **med 0** · p75 0 · p90 0 · maks 0 — 128/128 tepat 0.

## 5. Membaca `cepat_deteksi` sesudah 3–5 hari

Tabel `cepat_deteksi` (migrasi 059) diisi `src2/cepat/pantauWalletCepat.ts`: satu WebSocket Helius
`logsSubscribe` per wallet KOL Solana (fomo_wallet × kv `trader_inti`/`edge_trader_solana`, ≤ `cepat.maksWallet`),
tiap tx → `getTransaction` jsonParsed → beli token disimpan. Job 60 dtk mengisi kolom pasangan dari `kol_alert`.
**Pengukur saja** — tidak ada posisi paper/live dan tidak ada kartu Telegram (satu baris di laporan PM).

```sql
-- (a) BERAPA DETIK YANG BISA DIHEMAT: alert copyfomo dibanding blok, dan kita dibanding blok
SELECT COUNT(*) n,
       CAST(AVG(delta_alert_ms) / 1000 AS INT)        AS rata_blok_ke_alert_dtk,
       CAST(AVG(waktu_deteksi - waktu_blok) / 1000 AS INT) AS rata_blok_ke_kita_dtk
  FROM cepat_deteksi WHERE waktu_alert IS NOT NULL;
-- median (SQLite tanpa fungsi median): urutkan lalu ambil tengah
SELECT delta_alert_ms / 1000 AS dtk FROM cepat_deteksi WHERE waktu_alert IS NOT NULL
 ORDER BY delta_alert_ms LIMIT 1 OFFSET (SELECT COUNT(*) / 2 FROM cepat_deteksi WHERE waktu_alert IS NOT NULL);

-- (b) BERAPA BANYAK BELI KOL YANG COPYFOMO LEWATKAN (pertanyaan yang data lama tidak bisa jawab)
SELECT handle, COUNT(*) n, SUM(tanpa_alert) tanpa_alert,
       ROUND(100.0 * SUM(tanpa_alert) / COUNT(*), 1) pct_dilewatkan
  FROM cepat_deteksi WHERE waktu_alert IS NOT NULL OR tanpa_alert = 1
 GROUP BY handle ORDER BY n DESC;

-- (c) APAKAH DETIKNYA BERHARGA: harga 45 dtk sesudah blok vs harga yang tertulis di alert
SELECT COUNT(*) n, ROUND(AVG(harga_45s / harga_alert), 3) rasio_45s_thd_alert
  FROM cepat_deteksi WHERE harga_45s > 0 AND harga_alert > 0;
-- rasio > 1 = harga sudah naik saat alert terbaca → detik-detik itu memang berharga;
-- rasio ≈ 1 = tidak ada yang bisa dihemat dan pindah ke jalur langsung TIDAK ada gunanya.
```

**Ambang keputusan (tulis dulu, jangan digeser sesudah melihat data):** pindah ke jalur langsung layak
hanya bila (b) > 25 % beli KOL tidak pernah jadi alert, ATAU (a) median blok→alert > 20 dtk, ATAU
(c) rasio harga 45 dtk terhadap harga alert > 1,05 pada n ≥ 50. Bila ketiganya gagal, kesimpulan riset M
berlaku: **keterlambatan kita bukan di Telegram**, dan usaha berikutnya harus ke pemilihan token, bukan ke kecepatan.

Sanitasi yang wajib dilakukan sebelum menyimpulkan: buang baris dengan `waktu_blok IS NULL`, buang tx yang
sama muncul untuk dua wallet (satu transaksi dihitung sekali per token), dan periksa `sumber_harga` — baris
`tokens` memakai harga cache bot, bukan harga saat itu.
