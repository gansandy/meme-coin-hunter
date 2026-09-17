# RANCANGAN — Keluarga "Wallet follower PnL" (riset U-1)

**Ditulis 17 Sep 2026 SEBELUM hasil dilihat.** Permintaan partner Astra
(`astra/jawaban/20260917-1600-tanggapan-probe.md` §A baris "Wallet follower" + "Cara memilih eksperimen").
Skrip: `src2/alat/bt-follower.ts`. Hasil: `docs/riset/hasil-u.md` + `hasil-u.json`.
Semua parameter di bawah **dibekukan**; kalau nanti diubah, perubahannya ditulis sebagai putaran baru, bukan
menimpa putaran ini.

## 0. Pertanyaan yang diuji

Bukan "wallet mana yang untung" (itu riset Q — skor akhir-periode, Spearman 0,23/0,11, tidak stabil), tetapi:

> **Setelah keterlambatan kita (+45 dtk), biaya nyata, dan exit beku — apakah meniru wallet yang PERINGKAT
> FOLLOWER-PnL-nya tinggi KEMARIN menghasilkan net positif HARI INI, lebih baik daripada wallet acak sepadan
> dan daripada "flow saja" pada token yang sama?**

Perbedaan dari Q: (a) yang diskor adalah **PnL follower** (PnL yang bisa kita raih), bukan ROI wallet;
(b) ranking **rolling harian** (hanya informasi hari-hari sebelumnya), bukan skor akhir periode;
(c) penyebut = **seluruh kesempatan**, termasuk no-fill.

## 1. Data & periode

| | |
|---|---|
| Dataset | `bt-data.db` (ekspor 15 hari), `BT_DB` |
| Tape Solana | `wb_tape` — 133.683 baris, 5.697 wallet, rentang **1789017893000 – 1789580565000** (≈ 6,5 hari) |
| Tape Robinhood | `rh_tape` — 14.825 baris, 124 wallet, rentang ≈ sama (6,5 hari) |
| Harga | `token_snapshots` (jarak median 160 dtk untuk token ber-tape; p25 67 dtk, p75 549 dtk) |
| Periode uji | seluruh rentang tape; hari 1–2 = **burn-in** skor, hari uji = hari ke-3 s/d terakhir |

**Keterbatasan yang sudah diketahui sebelum uji (wajib dilaporkan apa adanya):**

1. Tape hanya **6,5 hari**, bukan 15. Dengan burn-in 2 hari, hari uji tinggal ±4. n hari kecil → uji
   stabilitas ranking (Spearman D vs D+1) hanya punya ±3 pasang hari. Ini dilaporkan, bukan disembunyikan.
2. `wb_tape` **tidak menyimpan jumlah token** (hanya `amountNative` SOL + `usd`) → tidak ada harga per trade
   untuk Solana. Harga masuk/keluar **selalu** dari `token_snapshots` (snapshot TERDEKAT ≥ waktu, bukan
   terbaru — pelajaran riset Q). `rh_tape` punya `price` per trade, dipakai hanya sebagai **cek silang**
   harga sinyal, tidak sebagai harga eksekusi kita.
3. Cakupan token: dari 3.538 token `wb_tape` hanya **321** punya snapshot (60,1 % baris); dari 1.099 token
   `rh_tape` hanya **425** punya snapshot (64,0 % baris). Sinyal pada token tanpa snapshot dihitung
   `data_hilang` dan **tetap masuk penyebut**.
4. Tape = feed trade, **bukan** feed transfer. Airdrop/alokasi tidak muncul sebagai `BUY`, jadi masalah
   "transfer masuk ≠ beli" (memori `fw-verifikasi-beli`) tidak berlaku di sini; tetapi kita **juga tidak bisa**
   memverifikasi bahwa BUY yang tercatat benar-benar swap. Ditandai, tidak diklaim terverifikasi.
5. Tape adalah sampel wallet yang **dipantau feed**, bukan seluruh pasar. Semua kesimpulan hanya berlaku
   untuk populasi wallet yang memang terlihat di feed itu.

## 2. Definisi sinyal (trigger)

- **Sinyal** = satu baris tape `side = BUY` (Solana) / `side = buy` (Robinhood) dari wallet W pada token T,
  waktu `ts_ms`.
- **first-entry** = tidak ada baris BUY W-T lain dengan `ts_ms` lebih kecil **di dalam dataset**. Selebihnya
  = **tambah posisi**. (Batas jujur: dataset mulai 6,5 hari lalu, jadi "first-entry" berarti "pertama yang
  terlihat", bukan "pertama seumur hidup wallet". Ditandai.)
- **Saringan bot (dibekukan):** wallet dibuang seluruhnya bila ada jendela 60 menit mana pun dengan
  **≥ 25 tx** (beli+jual) wallet itu. Dihitung sekali dari seluruh tape, dipakai baik untuk skoring maupun
  untuk sinyal — bukan informasi masa depan yang spesifik-outcome (ini sifat wallet, bukan hasil trade),
  tetapi tetap dicatat sebagai keputusan yang memakai data seluruh periode.
- **Dedup:** beberapa BUY wallet yang sama pada token yang sama dalam **120 dtk** dihitung **satu** sinyal
  (kita tidak akan membeli dua kali dalam jendela eksekusi yang sama).

## 3. Eksekusi kita (dibekukan)

| Butir | Nilai beku |
|---|---|
| Jeda keputusan | **+45 dtk** sesudah `ts_ms` sinyal |
| Harga masuk | snapshot **pertama** dengan `ts ≥ sinyal + 45 dtk` |
| TTL entry | **120 dtk**. Tidak ada snapshot sampai `sinyal + 45 + 120` dtk → **`tanpa_quote`** (no-fill), TIDAK dibeli, TETAP masuk penyebut |
| Bucket keterlambatan | dicatat per sinyal: 45–60 / 60–90 / 90–165 dtk (kritik Astra #3 — fill detik-160 tidak boleh dilabeli "hasil +45 dtk") |
| Modal | **$40** (utama) dan **$8** (pembanding ukuran) |
| Slippage | 1,5 % tiap sisi | 
| Fee | `FEE_DEFAULT` proyek: Solana 2,25 %/sisi + $0,207/tx; Robinhood 2,0 %/sisi + $0,27/tx |
| Gap data | tidak ada snapshot > **180 dtk** saat posisi terbuka → **`unresolved`**; sisa dijual di quote PERTAMA SESUDAH gap (skenario pusat) dan versi −100 % dicatat sebagai skenario stres. **Tidak pernah dijual mundur** |

## 4. Exit BEKU — satu, dipilih sebelum uji

> **SL −30 % / TP +60 % jual 100 % / hard exit 60 menit (`timeStopMode = keras`).**

Dipilih karena: SL −30 dan TP +60 adalah exit baku keluarga F4\* proyek (memori `tp2-bsc-100`), dan hard exit
60 menit adalah horizon "follow" terpendek yang masih memberi ruang naik. **Hard**, bukan bersyarat — supaya
"60 menit" benar-benar berarti 60 menit. Tidak ada grid exit, tidak ada trailing, tidak ada TP2. Satu exit.

Lantai biaya exit ini pada modal $40 (dihitung di muka, aritmetika fee di atas):

| Chain | Break-even gerak kotor | Net bila TP +60 kena | Net bila SL −30 kena | Win rate impas |
|---|---:|---:|---:|---:|
| Solana | **+8,98 %** | +$18,5 | −$13,3 | **41,8 %** |
| Robinhood | **+8,77 %** | +$18,6 | −$13,2 | **41,5 %** |

Artinya keluarga ini **hanya perlu ±42 % sinyal terisi kena TP** untuk impas — jauh lebih ramah biaya
daripada scalp (bandingkan `RANCANGAN-NETFLOW.md` §5). Itu sebabnya exit ini yang dibekukan.

## 5. Skor rolling harian (ranking)

Untuk wallet W dan hari uji D (batas hari = UTC):

1. Ambil **semua sinyal W dengan `ts_ms < awal hari D`** (expanding window, tidak pernah melihat hari D atau
   sesudahnya).
2. Simulasikan tiap sinyal dengan §3 + §4. Sinyal `tanpa_quote`/`data_hilang` **tidak** menyumbang PnL tapi
   **menyumbang penyebut** skor.
3. **skor(W, D) = median follower-PnL per $** = median atas sinyal **terisi** dari `net / modal`.
4. **Syarat kelayakan (dibekukan):** ≥ **5** sinyal terisi, ≥ **2 token berbeda yang untung**, aktif di
   ≥ **3 hari berbeda**, bukan bot (§2). Wallet yang tidak memenuhi tidak diperingkat.
5. Peringkat = urut skor menurun. **Top-20** dipakai hari D.

Median (bukan rata-rata) dipilih supaya satu runner tidak membuat wallet naik peringkat — pelajaran
`tanpaTerbaik` proyek. Per $ (bukan USD) supaya $40 dan $8 bisa dibandingkan.

## 6. Uji utama

Pada tiap hari uji D: ikuti **seluruh** sinyal dari wallet peringkat ≤ 20 menurut skor(D). Dipisah:
Solana vs Robinhood, first-entry vs tambah posisi, modal $40 vs $8.

## 7. Kontrol (dibekukan sebelum uji)

- **K1 — wallet acak sepadan, 200 seed.** Untuk tiap wallet terpilih, pasangkan satu wallet acak dari populasi
  non-bot yang **tidak** terpilih, sepadan dalam ±50 % pada tiga besaran yang dihitung dari hari < D saja:
  (a) beli per hari, (b) median USD per beli, (c) median umur token saat dibeli (`ts_ms − pair_created_at`,
  dari `tokens`). Bila tidak ada pasangan dalam ±50 %, ambil tetangga terdekat pada jarak log-ruang tiga
  besaran itu dan tandai barisnya `sepadan=longgar`.
- **K2 — "flow saja".** Token & jam yang sama persis dengan sinyal terpilih, tetapi dipicu oleh **wallet mana
  pun** (non-bot) yang membeli token itu dalam jendela ±5 menit dari sinyal terpilih. Menjawab: apakah nilai
  ada pada **wallet** atau pada **token/momen**?
- **K3 — semua wallet non-bot.** Rata-rata populasi; garis dasar terbawah.

Lift = net/$ tersedia (terpilih) − net/$ tersedia (kontrol). Untuk K1 dilaporkan sebagai persentil terpilih
di dalam 200 seed (uji permutasi satu sisi).

## 8. Yang dilaporkan (penyebut = SELURUH kesempatan)

n sinyal · n terisi (**fill %**) · n `tanpa_quote` · n `data_hilang` · n `unresolved` (+ eksposur) ·
net total · **net per pemicu** (`total ÷ n sinyal`) · **net per $ tersedia** (`total ÷ (n sinyal × modal)`) ·
median · win rate · dua paruh waktu (masing-masing tanpa trade terbaiknya sendiri) · token unik ·
hari-terbesar % · bucket keterlambatan · **lift vs K1/K2/K3** · **Spearman skor(D) vs skor(D+1)**.

## 9. Syarat LOLOS (dibekukan)

Semua harus benar:
1. n sinyal terisi ≥ **30**;
2. net total > 0 **dan** net tanpa trade terbaik > 0;
3. kedua paruh waktu > 0 (tanpa-terbaik masing-masing), n ≥ 8 per paruh;
4. tidak ada satu hari menyumbang > 60 % dari untung;
5. **lift vs K1 > 0** dengan terpilih di persentil ≥ 90 dari 200 seed;
6. **lift vs K2 > 0** (nilai ada pada wallet, bukan hanya pada token/momen);
7. skenario stres (unresolved = −100 %) tetap > 0.

## 10. Kondisi STOP (dibekukan)

- Gagal syarat 2 **atau** 5 → keluarga ditutup untuk versi ini; tidak diulang dengan exit/ambang lain di
  putaran yang sama.
- Fill % < 25 % → hasil dinyatakan **tidak konklusif** (bukan gagal): masalahnya cakupan harga, dan yang
  dilaporkan adalah spesifikasi kolektor, bukan putusan strategi.
- Spearman skor(D) vs skor(D+1) < **0,30** → ranking tidak bisa dipakai live walaupun uji retrospektifnya
  positif; laporkan sebagai gagal stabilitas (ulangan riset Q pada skor yang berbeda).
- n hari uji < 3 → tidak konklusif.

## 11. Yang harus MULAI DIREKAM sekarang (apa pun hasilnya)

Ditulis di sini supaya tidak jadi rasionalisasi sesudah hasil: lihat `hasil-u.md` §"yang direkam".
