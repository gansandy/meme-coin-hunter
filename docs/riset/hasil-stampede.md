# Hasil riset ST / STAMPEDE — rotasi kawanan (jual A → beli B serempak), 17 Sep 2026

Pra-registrasi: `docs/riset/RANCANGAN-STAMPEDE.md` (commit `fc00ab6`, ditulis & di-commit SEBELUM satu angka hasil dilihat).
Mesin: `lib-bt.ts` apa adanya (TTL masuk 120 dtk, gap > 180 dtk → unresolved + netStres, ledger no-fill penuh);
`evaluasi` TIDAK diubah. Biaya Solana per tier likuiditas (`kurva-quote.md`), Robinhood `FEE_DEFAULT` (1 %+1 %+$0,27/tx).
Jeda masuk 45 dtk + konfirmasi 2 bacaan; jendela pegang 6 jam; 200 seed kontrol acak.

## 1. Data yang dipakai dan batasnya

| chain | tape | trade | wallet | token | rentang | hari |
|---|---|---:|---:|---:|---|---:|
| robinhood | `rh_tape` | 10616 | 120 | 1052 | 2026-09-10T04:53 → 2026-09-16T17:42 | 6.5 |
| solana | `wb_tape` | 133683 | 5697 | 3538 | 2026-09-10T05:24 → 2026-09-16T17:42 | 6.5 |

`rh_tape` dibersihkan dari **4209 baris `is_stock = 1`** (saham tokenisasi seperti HOOD — bukan koin launchpad).

**Batas keras yang menentukan cara membaca seluruh laporan ini:**

1. `rh_tape` **bukan seluruh chain** — hanya 120 wallet trader Fomo. STAMPEDE mengaku membaca *semua* trade launchpad.
   Kawanan N = 5 di sini artinya 5 dari 120 wallet yang kebetulan kita pantau, bukan 5 dari seluruh chain.
2. **Harga hanya ada untuk token yang pernah masuk semesta kita**: 412/1052 token Robinhood (39 %) dan
   330/3538 token Solana (9 %) punya baris `tokens`. Semua angka PnL karena itu **bersyarat** pada subset itu.
3. Syarat "wallet berbeda tidak saling mendanai" **tidak dapat diperiksa** (tidak ada data transfer wallet-ke-wallet;
   Bitquery kredit habis 17 Sep). Ditandai, tidak diklaim. Di `rh_tape` pemetaan wallet↔handle 1:1, jadi tidak ada
   penggabungan handle yang perlu dilakukan.
4. Rentang efektif 6.5 hari → uji "kedua paruh" dan "satu hari ≤ 60 %" lemah. Dicatat di vonis.

## 2. Apakah mekanisme STAMPEDE punya bahan? (deskriptif)

### 2a. Rotasi (jual A → beli B ≤ 10 mnt, jual ≥ $100 atau ≥ 50 % posisi)

| chain | beli | jual sah | **rotasi** | % beli yang rotasi | wallet yang pernah rotasi |
|---|---:|---:|---:|---:|---:|
| robinhood | 7176 | 2917 | **791** | 11 % | 72/120 |
| solana | 70819 | 62864 | **27509** | 39 % | 1794/5697 |

### 2b. Distribusi kawanan — berapa sering "≥ N wallet berbeda beli token yang sama dalam 8 mnt" terjadi

Sapuan tiap 60 dtk atas seluruh tape; wallet berulang dihitung **satu** (aturan "beli 9× = noise" dipatuhi).

| chain | langkah | kawanan maks | ≥3 | ≥5 | ≥10 | ≥20 | token unik ≥N (N chain) | rotasi ≥ ceil(N/2) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| robinhood | 9409 | 21 | 3511 | 2052 | 834 | 9 | 58 (N=5) | 13 |
| solana | 9378 | 96 | 37876 | 15090 | 3577 | 1007 | 221 (N=5) | 13730 |

Angka di kolom "≥N" adalah **(token × langkah 60 dtk)**, bukan kejadian unik — satu kawanan yang bertahan 8 menit
dihitung ±8 kali. Kolom "token unik" adalah yang menentukan apakah ada bahan untuk dagang.

## 3. Uji utama — trigger rotasi vs tiga kontrol

Pemicu = token **peringkat 1** menurut `kawanan × (1 + Δ4mnt)` dengan kawanan ≥ N, rotasi ≥ ceil(N/2),
umur ≤ 24 j, harga belum +30 % dalam 15 mnt. Satu pemicu per token.

### 3.0 Ledger semua keluarga pemicu (termasuk yang 0 posisi)

| chain | keluarga | pemicu | token unik | punya baris tokens | tolak: tanpa token | tanpa snapshot | umur > 24 j | pucuk +30 % | tanpa quote | gagal konfirmasi | **masuk** |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| robinhood | robinhood ROT-5 (rotasi ≥3) | 1 | 1 | 1 (100 %) | 0 | 0 | 1 | 0 | 0 | 0 | **0** |
| robinhood | robinhood BUY-5 (kontrol ii: tanpa rotasi) | 58 | 58 | 5 (9 %) | 53 | 0 | 3 | 1 | 0 | 1 | **0** |
| robinhood | robinhood ROT-10 (rotasi ≥5) | 1 | 1 | 1 (100 %) | 0 | 0 | 1 | 0 | 0 | 0 | **0** |
| robinhood | robinhood BUY-10 (kontrol ii: tanpa rotasi) | 22 | 22 | 1 (5 %) | 21 | 0 | 1 | 0 | 0 | 0 | **0** |
| robinhood | robinhood ROT-1 (kontrol iii: satu wallet) | 202 | 202 | 122 (60 %) | 80 | 1 | 48 | 32 | 10 | 22 | **9** |
| solana | solana ROT-5 (rotasi ≥3) | 132 | 132 | 71 (54 %) | 61 | 0 | 34 | 13 | 5 | 14 | **5** |
| solana | solana BUY-5 (kontrol ii: tanpa rotasi) | 221 | 221 | 90 (41 %) | 131 | 0 | 42 | 15 | 11 | 15 | **7** |
| solana | solana ROT-10 (rotasi ≥5) | 54 | 54 | 31 (57 %) | 23 | 0 | 12 | 8 | 2 | 5 | **4** |
| solana | solana BUY-10 (kontrol ii: tanpa rotasi) | 103 | 103 | 51 (50 %) | 52 | 0 | 19 | 11 | 6 | 9 | **6** |
| solana | solana ROT-20 (rotasi ≥10) | 16 | 16 | 9 (56 %) | 7 | 0 | 1 | 7 | 1 | 0 | **0** |
| solana | solana BUY-20 (kontrol ii: tanpa rotasi) | 42 | 42 | 23 (55 %) | 19 | 0 | 6 | 11 | 2 | 4 | **0** |
| solana | solana ROT-1 (kontrol iii: satu wallet) | 301 | 301 | 119 (40 %) | 182 | 1 | 64 | 13 | 16 | 17 | **8** |

### 3a. robinhood

| sel | exit | modal | pemicu | masuk | token | sinyal/hari | menang | total | tanpaTerbaik | stres | paruh1/2 | tetangga | vonis |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---|
| robinhood ROT-1 (kontrol iii: satu wallet) | X1 | $38 | 202 | 9 | 9 | 30.92 | 44 % | +32.6 | -28.8 | +32.6 | -34.6/-30.8 | 4/4 | n 9 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| robinhood ROT-1 (kontrol iii: satu wallet) | X2 | $38 | 202 | 9 | 9 | 30.92 | 44 % | +15.6 | -21.0 | +15.6 | -20.2/-30.8 | 3/4 | n 9 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| robinhood ROT-1 (kontrol iii: satu wallet) | X1 | $8 | 202 | 9 | 9 | 30.92 | 44 % | +2.1 | -9.8 | +2.1 | -8.6/-8.0 | 3/4 | n 9 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| robinhood ROT-1 (kontrol iii: satu wallet) | X2 | $8 | 202 | 9 | 9 | 30.92 | 44 % | -1.4 | -8.2 | -1.4 | -5.7/-8.0 | 2/4 | n 9 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |

Ledger tolak (kenapa pemicu tidak jadi posisi), keluarga robinhood ROT-1 (kontrol iii: satu wallet): tanpa_token 80 · tanpa_snapshot 1 · umur 48 · pucuk 32 · tanpa_quote 10 · konfirmasi 22.

### 3b. solana

| sel | exit | modal | pemicu | masuk | token | sinyal/hari | menang | total | tanpaTerbaik | stres | paruh1/2 | tetangga | vonis |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---|
| solana ROT-5 (rotasi ≥3) | X1 | $38 | 132 | 5 | 5 | 20.27 | 40 % | -17.9 | -26.7 | -53.5 | +0.0/-26.7 | 1/4 | n 5 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana ROT-5 (rotasi ≥3) | X2 | $38 | 132 | 5 | 5 | 20.27 | 20 % | -30.4 | -30.7 | -30.4 | +0.0/-30.7 | 0/4 | n 5 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana ROT-5 (rotasi ≥3) | X1 | $8 | 132 | 5 | 5 | 20.27 | 20 % | -5.5 | -6.9 | -12.7 | +0.0/-6.9 | 1/4 | n 5 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana ROT-5 (rotasi ≥3) | X2 | $8 | 132 | 5 | 5 | 20.27 | 0 % | -7.9 | -7.5 | -7.9 | +0.0/-7.5 | 0/4 | n 5 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana BUY-5 (kontrol ii: tanpa rotasi) | X1 | $38 | 221 | 7 | 7 | 33.94 | 43 % | -43.8 | -56.1 | -43.8 | +0.0/-56.1 | 0/4 | n 7 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana BUY-5 (kontrol ii: tanpa rotasi) | X2 | $38 | 221 | 7 | 7 | 33.94 | 29 % | -38.0 | -44.2 | -38.0 | +0.0/-44.2 | 0/4 | n 7 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana BUY-5 (kontrol ii: tanpa rotasi) | X1 | $8 | 221 | 7 | 7 | 33.94 | 14 % | -11.6 | -13.7 | -11.6 | +0.0/-13.7 | 0/4 | n 7 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana BUY-5 (kontrol ii: tanpa rotasi) | X2 | $8 | 221 | 7 | 7 | 33.94 | 14 % | -10.1 | -11.0 | -10.1 | +0.0/-11.0 | 0/4 | n 7 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana ROT-10 (rotasi ≥5) | X1 | $38 | 54 | 4 | 4 | 8.29 | 50 % | +23.5 | +4.1 | -12.1 | +0.0/+4.1 | 4/4 | n 4 < 30; paruh terlalu kecil; paruh 1 ≤ 0; satu hari 83 % d |
| solana ROT-10 (rotasi ≥5) | X2 | $38 | 54 | 4 | 4 | 8.29 | 25 % | -3.0 | -7.0 | -38.6 | +0.0/-7.0 | 0/4 | n 4 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana ROT-10 (rotasi ≥5) | X1 | $8 | 54 | 4 | 4 | 8.29 | 50 % | +3.3 | -0.2 | -3.9 | +0.0/-0.2 | 4/4 | n 4 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana ROT-10 (rotasi ≥5) | X2 | $8 | 54 | 4 | 4 | 8.29 | 25 % | -1.8 | -2.4 | -9.1 | +0.0/-2.4 | 0/4 | n 4 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana BUY-10 (kontrol ii: tanpa rotasi) | X1 | $38 | 103 | 6 | 6 | 15.82 | 50 % | +3.6 | -15.8 | -32.0 | +0.0/-15.8 | 2/4 | n 6 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana BUY-10 (kontrol ii: tanpa rotasi) | X2 | $38 | 103 | 6 | 6 | 15.82 | 50 % | -1.3 | -13.1 | -36.9 | +0.0/-13.1 | 1/4 | n 6 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana BUY-10 (kontrol ii: tanpa rotasi) | X1 | $8 | 103 | 6 | 6 | 15.82 | 33 % | -1.5 | -5.1 | -8.7 | +0.0/-5.1 | 0/4 | n 6 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana BUY-10 (kontrol ii: tanpa rotasi) | X2 | $8 | 103 | 6 | 6 | 15.82 | 50 % | -2.4 | -4.4 | -9.6 | +0.0/-4.4 | 0/4 | n 6 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana ROT-1 (kontrol iii: satu wallet) | X1 | $38 | 301 | 8 | 8 | 46.22 | 38 % | -62.8 | -75.1 | -62.8 | +0.0/-75.1 | 0/4 | n 8 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana ROT-1 (kontrol iii: satu wallet) | X2 | $38 | 301 | 8 | 8 | 46.22 | 38 % | -46.9 | -59.2 | -46.9 | +0.0/-59.2 | 0/4 | n 8 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana ROT-1 (kontrol iii: satu wallet) | X1 | $8 | 301 | 8 | 8 | 46.22 | 13 % | -15.8 | -17.9 | -15.8 | +0.0/-17.9 | 0/4 | n 8 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |
| solana ROT-1 (kontrol iii: satu wallet) | X2 | $8 | 301 | 8 | 8 | 46.22 | 13 % | -12.5 | -14.6 | -12.5 | +0.0/-14.6 | 0/4 | n 8 < 30; tanpa terbaik ≤ 0; paruh terlalu kecil; paruh 1 ≤  |

Ledger tolak (kenapa pemicu tidak jadi posisi), keluarga solana ROT-5 (rotasi ≥3): tanpa_token 61 · tanpa_snapshot 0 · umur 34 · pucuk 13 · tanpa_quote 5 · konfirmasi 14.

## 3.5 Uji waktu — apakah kawanan MENDAHULUI kenaikan? (tenaga jauh lebih besar dari §3)

Uji PnJ di §3 kehabisan tenaga (n = 4–9). Uji ini memakai **semua pemicu yang punya harga**, tanpa saringan
umur/pucuk/konfirmasi dan **tanpa biaya/exit**: sesudah kawanan terlihat, seberapa sering harga naik **≥ 50 %**
dalam 60 menit, dan berapa **jeda**-nya? Pembanding = 20 momen **acak** pada token yang SAMA (matched).

| chain | keluarga | n pemicu berharga | capai +50 % | **jeda median (mnt)** | maks naik median | acak: n | acak capai +50 % | acak jeda median | acak maks naik median | z (sinyal vs acak) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| robinhood | robinhood ROT-5 (rotasi ≥3) | 1 | 1 (100 %) | **2** | 93 % | 5 | 0 (0 %) | NaN | 3.2 % | — |
| robinhood | robinhood BUY-5 (kontrol ii: tanpa rotasi) | 5 | 2 (40 %) | **4** | 44 % | 52 | 5 (10 %) | 14.5 | 1.2 % | 2 ✅ |
| robinhood | robinhood ROT-10 (rotasi ≥5) | 1 | 0 (0 %) | **NaN** | 34.9 % | 5 | 0 (0 %) | NaN | 3.2 % | — |
| robinhood | robinhood BUY-10 (kontrol ii: tanpa rotasi) | 1 | 0 (0 %) | **NaN** | 34.9 % | 5 | 0 (0 %) | NaN | 3.2 % | — |
| robinhood | robinhood ROT-1 (kontrol iii: satu wallet) | 80 | 29 (36 %) | **5.1** | 36.1 % | 1485 | 205 (14 %) | 15.1 | 3.5 % | 5.5 ✅ |
| solana | solana ROT-5 (rotasi ≥3) | 49 | 11 (22 %) | **10** | 7.8 % | 985 | 122 (12 %) | 24.4 | 3.5 % | 2.1 ✅ |
| solana | solana BUY-5 (kontrol ii: tanpa rotasi) | 51 | 13 (25 %) | **4.4** | 26.3 % | 1169 | 156 (13 %) | 23.3 | 3.3 % | 2.5 ✅ |
| solana | solana ROT-10 (rotasi ≥5) | 22 | 8 (36 %) | **10** | 16.8 % | 474 | 51 (11 %) | 23.7 | 6.5 % | 3.6 ✅ |
| solana | solana BUY-10 (kontrol ii: tanpa rotasi) | 33 | 11 (33 %) | **4.3** | 10.2 % | 752 | 69 (9 %) | 26.9 | 2.6 % | 4.5 ✅ |
| solana | solana ROT-20 (rotasi ≥10) | 8 | 5 (63 %) | **8.6** | 82.5 % | 147 | 27 (18 %) | 26.6 | 11.2 % | 3 ✅ |
| solana | solana BUY-20 (kontrol ii: tanpa rotasi) | 18 | 7 (39 %) | **8.9** | 34.1 % | 367 | 41 (11 %) | 22.3 | 9.1 % | 3.5 ✅ |
| solana | solana ROT-1 (kontrol iii: satu wallet) | 55 | 12 (22 %) | **4.4** | 13.9 % | 1429 | 159 (11 %) | 27.8 | 3.8 % | 2.4 ✅ |

Bacaan: kolom "capai +50 %" sinyal vs acak adalah **inti hipotesis STAMPEDE**. Kalau keduanya sama, kawanan tidak
mendahului apa pun — ia hanya menandai token yang sedang ramai. "Jeda median" adalah jawaban untuk pertanyaan
"berapa lama sesudah kawanan terlihat sebelum harga naik 50 %" — angka ini hanya bermakna bila kolom sebelumnya menang.

## 4. Kontrol

| chain | sel ROT | total | kontrol (i) acak-sesudah: seed ≥ sel / 200 | median seed | kontrol (ii) BUY-N total | kontrol (iii) ROT-1 total |
|---|---|---:|---:|---:|---:|---:|
| solana | ROT-5 | -17.9 | 148/200 | -7.2 | -43.8 | -62.8 |
| solana | ROT-10 | +23.5 | 5/200 | -4.8 | +3.6 | -62.8 |

Bacaan: "seed ≥ sel" adalah berapa dari 200 masuk-acak pada token & exit yang SAMA menyamai atau mengalahkan
sinyal. Kecil = momen kawanan berarti; besar = momen kawanan tidak berarti.

## 5. Vonis pra-registrasi

- Sel kandidat (ROT, bukan kontrol): **8** · lolos `evaluasi` pusat: **0** · lolos pusat **dan** stres **dan** ketiga kontrol: **0**.
  - **Tidak ada.** H1 tidak terbukti pada data kita.

## 6. Replay satu rekening $40 (sel ROT dengan tanpa-terbaik tertinggi)

**solana ROT-10 (rotasi ≥5) X1** — 4 sinyal. DUA cabang replay penuh:
- PUSAT: $40 → **$42.73**, 3 masuk (1 lewat slot, 0 lewat modal), fee $2.74, MDD -8.05 %, unresolved 1.
- STRES: $40 → **$32.64**, 3 masuk (1 lewat slot, 0 lewat modal $0), fee $2.62, MDD -27.23 %.

## 7. Penilaian jujur klaim promosi STAMPEDE

1. **"$100 → $2.640 dalam 41 menit" = 26,4× dalam 41 menit.** Itu bukan hasil sebuah strategi, itu hasil **satu runner**
   yang kebetulan bergerak 26× dan dipegang penuh. Replay "satu jam terpilih" memilih jamnya **sesudah** tahu jam mana
   yang bagus — sama seperti memilih nomor lotre sesudah undian. Tidak ada informasi tentang 23 jam lain hari itu.
2. **"Tiga beruntun → $1,8 jt" adalah fantasi pemajemukan.** 26,4³ ≈ 18.400× — benar secara aritmetika, mustahil secara
   pasar: (a) likuiditas — keluar $2.640 dari koin mikrocap sudah menggerakkan harga, keluar $70.000 mustahil tanpa
   memakan sendiri seluruh untungnya; (b) tidak ada bukti tiga kejadian 26× berturut-turut pernah terjadi;
   (c) argumen yang sama membuktikan siapa pun bisa jadi triliuner — reductio yang cukup untuk menolaknya.
3. **Angka kita untuk mekanismenya sendiri ada di §3–§5** dan itulah satu-satunya bagian yang bisa dinilai.

## 8. Kelayakan kolektor seluruh-chain Robinhood (`rh_swap`) — diukur, bukan diperkirakan

Dua probe dijalankan **dari VPS produksi** (egress AS) 17 Sep 09:37 & 09:50 UTC. Dari laptop RPC Robinhood
timeout — konsisten dengan catatan di `rpcScanner.ts` ("butuh VPN AS"). Kunci API tidak dicetak.

| yang diukur | hasil | artinya |
|---|---|---|
| chainId / waktu blok | `0x1237` / **0.1 dtk per blok** | 10 blok/dtk — polling per blok mustahil |
| laju event Swap V4 | **19.92/dtk** (5975 log & 4368 tx unik / 5 mnt) | ±1,7 jt swap/hari |
| WebSocket `eth_subscribe` | **tidak ada** (wss://rpc…, /ws, wss://ws… ketiganya non-101) | harus polling |
| laju berkelanjutan 0.5 req/dtk | **20/20 sukses, 0× 429**, median 42 ms | laju pelan AMAN |
| burst 30 paralel | **30/30 → 429** | yang dihukum BURST, bukan laju |
| `topics: [[Swap, Transfer]]` satu panggilan | **bekerja** (271 log / 20 blok) | wallet didapat tanpa panggilan tambahan |
| `eth_getBlockByNumber(full)` | 8 tx, **13 KB**/blok, `from` ada | 10 blok/dtk = 130 KB/dtk → hanya cadangan |

**`tx.from` tidak perlu dibeli per swap.** `topics[2]` event Swap V4 adalah **router** (terukur `0x8876…0904`),
sama untuk ribuan orang — memakainya sebagai "wallet" akan membuat setiap kawanan tampak seperti satu wallet.
Wallet sesungguhnya dibaca dari **kaki Transfer di tx yang sama** (PoolManager → router → wallet), yang sudah
ikut terbawa oleh panggilan `getLogs` gabungan itu.

**Beban rancangan:** 2 permintaan per tick (`eth_blockNumber` + `eth_getLogs` gabungan) tiap 2 dtk =
**1 req/dtk ≤ 3 req/dtk** → syarat pemilik terpenuhi, jadi kolektor **dibangun** (tanpa deploy):

- `src2/db/migrations/066_rh_swap.sql` — tabel `rh_swap` (blok, tx, wallet, pool, token, arah, usd, sqrt/liq)
  dan `rh_swap_tick` (kesehatan per tick: blok tertinggal, req, ms — supaya "kawanan turun" tidak tertukar
  dengan "kolektor tertinggal"). Diuji terpasang di DB scratch: 7 pernyataan, 2 tabel, 6 indeks, 0 gagal.
- `src2/collectors/rhSwap.ts` — job `rh-swap`, satu tick = 2 permintaan, kursor blok di `kv`, retensi 72 jam.
- `src2/alat/jalankan-rh-swap.ts` — penjalan manual untuk uji **tanpa deploy** dan tanpa menyentuh `index.ts`.

**Belum dikerjakan (sengaja):** tidak ada deploy dan job belum didaftarkan di `index.ts` (`registerJob("rh-swap",
() => 2000, jalankanRhSwap)`) — direktur yang memutuskan. Volume 1,7 jt baris/hari berarti retensi 72 jam
(±5 jt baris) harus dipantau; kalau terlalu berat, saring ke token < 7 hari saja.

**Catatan jujur tentang probe:** burst 30 paralel pada probe pertama memang memicu 429 dari IP VPS yang
dipakai bot produksi. Dampaknya sesaat (bot punya jalur cadangan), tetapi itu kesalahan saya — probe kedua
sudah berjeda. `fomoWallet.rpc`/`wss` di config **kosong**: tidak ada RPC berkunci untuk Robinhood sama
sekali, jadi endpoint publik ini satu-satunya pintu dan wajib diperlakukan pelan.

## 9. Ringkasan

1. **Uji PnL pra-registrasi tidak bisa menjawab** — bukan "gagal", tetapi **kehabisan tenaga**: n = 4–9 posisi
   per sel, 0 dari 8 sel kandidat lolos `evaluasi`. Penyebabnya terlihat di ledger §3.0, bukan di hipotesis.
2. **Robinhood: kawanan rotasi ≥ 5 wallet hanya terjadi 1× dalam 6,5 hari.** Dengan 120 wallet, mekanisme
   STAMPEDE praktis tidak punya bahan pada data kita. Itu batas cakupan, bukan bukti mekanismenya salah.
3. **Kerumunan MEMANG mendahului harga** (§3.5, tenaga besar): 22–36 % pemicu mencapai +50 % dalam 60 menit
   vs 9–14 % pada momen acak di token yang sama, z 2,1–5,5. **Jeda median 4–10 menit.**
4. **Tetapi ROTASI tidak menambah apa pun.** ROT-N tidak mengalahkan BUY-N pada N yang sama (Solana 22 % vs
   25 %, 36 % vs 33 %, 63 % vs 39 %). Bahan khas STAMPEDE — "jual A lalu beli B" — tidak membawa informasi
   di atas sekadar menghitung pembeli unik. Ini mengulang pelajaran hasil-u (volume saja: lift < biaya).
5. **Retro 10 runner: tidak ada "wallet pemimpin kawanan".** Wallet hadir di ≥ 2 runner = 13 (3 %), tetapi di
   kelompok pembanding bukan-runner **20 (4 %)** — penyebutnya LEBIH TINGGI. Tarikan pertama bahkan dipimpin
   kontrak PoolManager V4 (9 runner + 10 bukan-runner); alamat infrastruktur kini disaring.
6. **Kolektor seluruh-chain layak dan sudah dibangun** (§8): 1 req/dtk ≤ 3 req/dtk, tanpa deploy.
7. **Vonis: jangan pasang varian STAMPEDE.** Yang layak diteruskan bukan "rotasi", melainkan **kerumunan**
   pada cakupan penuh — dan itu baru bisa diuji jujur sesudah `rh_swap` mengumpulkan data ke depan.

