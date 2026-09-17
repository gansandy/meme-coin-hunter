# Rancangan Riset RR (ride-rug) — pra-registrasi

Ditulis **sebelum** hasil apa pun dihitung, 2026-09-17. Pertanyaan pemilik: *"cek bagaimana wallet-wallet
rugpull ini bekerja. ikut beli waktu mereka beli kemudian profit langsung jual semua. tapi ini harus dicek
bahaya tidaknya."*

Cakupan: **analisis + simulasi saja.** Tidak ada varian paper, tidak ada live, tidak ada kartu/sinyal,
tidak ada transaksi dikirim, tidak ada perubahan pada `src2/belajar/arc*.ts` (sedang diedit agen lain).
Skrip riset tunggal: `src2/alat/bt-rr.ts`.

## 1. Hipotesis yang diuji

**H1 (anatomi).** Pool rug di Arc berasal dari sedikit *peluncur* (klaster skrip identik) dengan urutan
waktu yang dapat diprediksi: likuiditas masuk → swap skrip pertama (8–9 dtk) → pembeli luar → penarikan LP.

**H2 (edge).** Membeli beberapa detik **setelah swap skrip pertama** lalu menjual **seluruh** posisi pada
target kenaikan atau batas waktu pendek memberi ekspektasi **positif setelah biaya dan setelah batas
eksekusi jual**.

**H3 (bahaya).** Persentase posisi yang **terjebak** (LP ditarik sebelum jual kita terisi) cukup kecil
sehingga kerugian ekor tidak memakan seluruh keuntungan.

Hipotesis nol yang dipakai sebagai pembanding: entry acak 0–60 dtk sesudah lahir pada pool yang sama
("acak-sesudah") tidak lebih buruk dari entry bersyarat swap-skrip.

## 2. Data (ditetapkan di muka)

| sumber | isi | peran |
|---|---|---|
| `scratchpad/arc-lahir.db` | `arc_init_riset` 21.583 pool, `arc_swap_riset` 107.522 swap (blok 21238275–21292781, ±6,7 jam), `arc_lik_riset`, `arc_tx_riset` (tx→pengirim, parsial) | jendela utama simulasi |
| `scratchpad/audit30/modliq.db` (`ml`) | 42.318 event ModifyLiquidity **termasuk delta negatif**, dengan `sender` dan `tx` | likuiditas aktif & waktu penarikan |
| produksi `arc_swap`/`arc_pool_liq`/`arc_pool`/`arc_peluncur` (ssh) | jendela 24 jam, kolom `pengirim` | validasi luar-sampel + identitas wallet skrip |

Bila server produksi tidak dapat dihubungi dalam jatah 4 percobaan, riset tetap dilaporkan atas data lokal
dan keterbatasannya ditulis eksplisit (pertanyaan "wallet yang sama tiap pool" dijawab dari `ml.sender`
LP + `arc_tx_riset` yang ada, dengan cakupan disebutkan).

## 3. Definisi operasional

- **lahir (t0)**: blok event ModifyLiquidity delta positif pertama pool (Initialize satu blok, 99,1 %).
- **swap skrip (s1)**: swap pertama pool.
- **klaster peluncur**: `(sender LP, fee, tickSpacing, tickLower..tickUpper, nilai ΔL)`. Dilaporkan per
  klaster dengan **n ≥ 10 pool**; klaster lebih kecil digabung ke "ekor".
- **t_kirim** (parameter, bukan hasil): waktu deteksi WSS + susun + tanda tangan + masuk blok,
  diuji pada **1, 2, 3, 5 detik**. Ini **belum pernah diukur** (Riset W §3) — seluruh hasil bersyarat padanya.
- **blok entry**: blok pertama dengan `t ≥ t(s1) + t_kirim` (blok Arc 0,5 dtk).
- **urutan dalam blok**: baku **pesimistis** — tx kita dieksekusi *setelah* semua swap lain di blok itu
  (beli lebih mahal, jual lebih murah). Varian optimistis (pertama di blok) hanya sebagai sensitivitas.
- **likuiditas aktif L**: jumlah ΔL seluruh posisi LP (positif **dan** negatif) yang rentang ticknya
  mencakup tick saat itu, dihitung sampai blok keputusan. `L = 0` → **tidak fill**, bukan trade.
- **harga isi**: rumus V4 eksak `harga rata-rata = spot·(1 + M$/L$)` untuk beli, cermin untuk jual
  (sah karena 147/168 pool template berentang penuh, L konstan).
- **terjebak**: penarikan LP (ΔL negatif ≥ 90 % L aktif) terjadi pada/ sebelum blok exit kita → nilai jual 0.
- **executability jual**: hasil jual dibatasi `min(keluaran rumus, USDC nyata di rentang aktif pada blok exit
  + setoran USDC kita sendiri)`. Sisa token yang tidak terserap **bernilai 0** (bukan ditandai ke harga).

## 4. Grid simulasi (dikunci sebelum hasil)

- **entry**: +1 / +2 / +3 / +5 dtk sesudah s1 (via t_kirim yang sama).
- **modal**: $8 dan $20.
- **exit, mana yang lebih dulu**:
  - target jual-semua: **+20 % / +30 % / +50 % / +100 %** atas harga isi;
  - batas waktu: **10 / 20 / 30 / 45 dtk** sejak entry;
  - alarm: swap **jual** pertama dari wallet skrip (pengirim s1) **atau** jual pertama dari siapa pun
    (dua varian terpisah), **atau** penurunan likuiditas parsial.
  - exit juga terkena latensi `t_kirim` (kita tidak bisa keluar seketika).
- **biaya**: fee pool sesuai `fee_ppm` pada beli dan jual + gas `$0,01`/tx × 2 (premi prioritas untuk balapan;
  audit mengukur gas nyata $0,003–$0,010). **Tanpa** fee pelaksana (kita eksekutor sendiri).
  Sensitivitas tambahan: pajak jual tersembunyi 1 % dan 10 %.

## 5. Uji ketahanan (wajib, ditetapkan di muka)

1. **tanpa-terbaik**: buang posisi dengan PnL tertinggi; tanda harus bertahan.
2. **dua paruh**: jam ganjil vs jam genap (jendela < 1 hari); tanda harus sama di keduanya.
3. **acak-sesudah**: 200 seed, entry acak 0–60 dtk sesudah lahir; hasil nyata harus mengalahkan
   ≥ 190 dari 200 seed (p ≤ 0,05) untuk disebut bukan kebetulan.
4. **per klaster**: hasil dilaporkan per klaster peluncur; klaster dominan dikeluarkan dan sisanya dilihat.
5. **sensitivitas rug dipercepat**: seluruh waktu penarikan LP dimajukan **30 dtk**; ekspektasi harus tetap positif.
6. **sensitivitas t_kirim**: PnL dilaporkan bersyarat 1/2/3/5 dtk berdampingan, tidak dirata-ratakan.

## 6. Syarat lolos (diputuskan sekarang, bukan setelah melihat angka)

RR boleh **direkomendasikan untuk dibangun** hanya bila SEMUA terpenuhi:

- E[PnL]/posisi > 0 setelah biaya pada **t_kirim = 2 dtk**, dan tetap > 0 setelah uji **tanpa-terbaik**;
- **% terjebak < 10 %** pada t_kirim = 2 dtk;
- tanda sama pada kedua paruh waktu;
- mengalahkan ≥ 190/200 seed acak-sesudah;
- `n ≥ 30` posisi terisi, dan edge terlihat pada **≥ 2 klaster peluncur independen** — bila hanya satu
  klaster, laporan wajib menyebutnya sebagai **satu operator**, bukan edge pasar;
- tetap positif pada sensitivitas rug dipercepat 30 dtk.

Gagal satu saja → putusan **"jangan bangun"**, dan laporan menyebut syarat mana yang gagal.

## 7. Yang akan dilaporkan apa pun hasilnya

- Anatomi per peluncur (§1 pertanyaan pemilik) lengkap dengan p10/p50/p90 waktu penarikan, jumlah pembeli
  luar, USD pembeli luar, dan ada/tidaknya **tanda peringatan 5–10 dtk** sebelum rug.
- Tabel bahaya: skenario terburuk realistis + % modal hilang per kejadian + Kelly kasar.
- **Catatan etika yang wajib ditulis**: keuntungan strategi ini berasal dari pembeli yang datang **sesudah**
  kita di pool yang pasti di-rug — kita menjual ke calon korban. Ini juga balapan melawan operator penipuan
  yang bisa mengubah skrip, waktu, atau menambahkan pajak jual kapan saja tanpa pemberitahuan.
- Rancangan (tanpa implementasi) hanya bila syarat §6 lolos.

Keluaran: `docs/riset/hasil-rr.md` + `docs/riset/hasil-rr.json`.
