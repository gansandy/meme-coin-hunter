# Keluarga K — "impuls → tarikan pertama → tertahan" (pola user, 17 Sep 2026)

Pelaksana: agen Opus. Skrip: `src2/alat/bt-k.ts` (typecheck `npx tsc --noEmit -p tsconfig.json` → 0 error).
Data: `bt-data.db` (ekspor 15 hari), `KINI = MAX(kol_alert.pada) = 1789580556571` (2026-09-16T17:42:36Z), 15 hari,
`tengah` pecah-waktu = `KINI − 7,5 hari` untuk snapshot; untuk Arc tengah **eksplisit di dalam jendela data** (lihat batas).

```
BT_DB="C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db" \
  npx tsx --max-old-space-size=6144 src2/alat/bt-k.ts        # ±3,5 mnt; menulis docs/riset/hasil-k.json
```

## Ringkasan — VONIS: GAGAL

**Pola ini bukan mesin "±50 % sekali trade". Dari 134.712 kombinasi (100.260 dengan n ≥ 30) hanya 24 (0,024 %) lolos uji
ketat, semuanya sel yang sama: Solana, semesta kotor, kap LOW, modal $40, `imp ≥ 5× tarikan ≥ 30 % target ×1,2` —
dan ke-24-nya runtuh begitu 3 posisi terbaik dibuang (tanpa-3-terbaik −$20…−$67) karena satu token menyumbang 71–77 %
seluruh untung.** Tiga tembok yang tidak bisa dilewati:

1. **Semesta bersih = nol.** Dengan syarat wajar (bukan honeypot, pajak ≤ 5 %, likuiditas ≥ $20k, holder ≥ 100 saat masuk),
   **0 dari 3.384 baris Solana dan 0 dari 4.968 baris Robinhood** punya tanpa-terbaik > 0. Sel juara Solana berbalik dari
   **+$718 menjadi −$37** begitu semesta dibersihkan. Untung pola ini hidup **hanya** di token yang tipis/tak terverifikasi.
2. **Kontrol acak menyamai pola.** Pada token yang sama dengan bentuk exit identik tapi waktu masuk acak, sel terbaik
   Solana kap LOW mencapai **+$689 (tanpa-terbaik +$172)** vs pola **+$718 (+$219)** — praktis seri. Di Robinhood acak
   **mengalahkan** pola: acak LOW terbaik +$1.509 (tanpa-terbaik +$956) vs pola +$665 (+$134). Setelah 648 sel dicoba
   per irisan, "sel terbaik" pola tidak lebih baik daripada "sel terbaik" kebetulan.
3. **Rapuh terhadap latensi dan ukuran.** Sel juara dengan jeda 120 dtk (bukan 45): tanpa-terbaik **+$219 → +$32**.
   Pada modal $10: **+$151 total, tanpa-terbaik +$29, tanpa-3-terbaik −$21** — pada $10 biaya tetap memakan segalanya.
   Tidak ada satu pun baris LOLOS pada modal $10.

Yang **nyata tetapi tidak cukup**: pola memang menaikkan peluang lari +50 %. Porsi trade yang menyentuh **+50 % kotor
sebelum stop** adalah **26 % (Solana kap LOW)** vs **15,3 %** untuk masuk acak pada token yang sama; di sel juara 33,8 %.
Tetapi menang hanya 28,4 %, **median per trade −$12,17 pada modal $40**, dan ongkos memakan ≈ $4,0/trade (10 % bolak-balik):
sel juara +$718 dengan fee vs **+$1.018 tanpa fee**.

Arc tidak bisa dinilai: jalur harga `arc_pool_5m` di ekspor ini hanya **110 menit** (16 Sep 15:50–17:40 UTC).
Semua 144 baris Arc dengan n ≥ 30 **rugi** (terbaik −$202, rata −$251), tetapi itu bukan bantahan yang sah — datanya terlalu pendek.

## Metode — pola yang diuji, persis (tanpa look-ahead)

Pada tiap titik waktu `t` di jalur harga token, dengan jendela pandang ke belakang `W` (**120 mnt** untuk `token_snapshots`,
**60 mnt** untuk Arc karena datanya cuma ±2 jam):

1. **Puncak impuls `P`** = harga tertinggi di `[t−W, t]` (Arc: `harga_maks` ember).
2. **Dasar `B`** = harga terendah di `[t−W, P]`, harus sebelum `P`. **IMPULS** = `harga(P)/harga(B) ≥ X`, X ∈ {2, 3, 5}.
3. **Terendah tarikan `L`** = harga terendah di `[P, t]`, harus sesudah `P` dan sebelum `t`.
   **TARIKAN** = `1 − harga(L)/harga(P) ≥ D`, D ∈ {30, 40, 50 %}, **dan ≤ 75 %** (di atas itu kolaps/rug, bukan tarikan).
4. **TERTAHAN** = `harga(t)/harga(L) − 1 ≥ H` (H ∈ {3 %, 5 %}) **dan** `t − L ≥ M` menit (M ∈ {3, 5}).
   Karena `L` minimum sejak puncak, syarat "tidak membuat dasar baru" otomatis terpenuhi.
5. **TARIKAN PERTAMA**: hanya sinyal pertama untuk tiap puncak `P`; ditambah satu posisi per token pada satu waktu
   (sinyal yang jatuh sebelum posisi sebelumnya keluar dilewati).
6. Penjaga bacaan gila: puncak harus didukung ≥ 2 bacaan ≥ 80 % puncak di dalam jendela (Arc juga membuang ember maks/min > 50×).
7. **MASUK** = snapshot pertama ≥ waktu sinyal **+ 45 dtk** (varian **+ 120 dtk**); Arc = **pembukaan ember berikutnya**
   (sinyal dinilai saat ember tutup — harga pertama yang benar-benar bisa dieksekusi).
8. **KELUAR** = target `harga(P) × mult`, mult ∈ {0,9 | 1,0 | 1,2}, diubah jadi `tp1 %` di atas harga masuk; jual 50 % di
   target lalu **trailing 30 %** dari puncak dengan lantai impas (mesin `simulasi()` lib-bt). **SL** −15 % / −25 %.
   **Time stop** 30/60/120 mnt bila belum +10 %. Bila harga masuk sudah di atas target, `tp1` dijepit ke +5 % (5,7 % kasus).

**Kisi**: 36 aturan masuk (3 impuls × 3 tarikan × 2 tertahan × 2 menit) × 18 exit (2 SL × 3 target × 3 time stop)
× 2 modal ($40/$10) × 2 jeda (45/120 dtk) × 2 model slippage × {kotor, bersih, ACAK} × 4 kelas kap
= **134.712 baris**, **24.659.516 simulasi posisi**. Evaluasi seluruhnya lewat `evaluasi()` lib-bt (tanpa-terbaik,
kedua paruh n ≥ 8, ≥ 3/4 exit tetangga, satu hari ≤ 60 % untung, n ≥ 30) + tambahan saya: tanpa-2/3-terbaik,
token unik, porsi untung dari satu token, likuiditas median, porsi "data putus", porsi trade yang mencapai +50 %.

**Semesta**: *kotor* = semua token ber-alert; *bersih* = `security_json` ada & bukan honeypot & pajak beli+jual ≤ 5 %,
**dan** saat masuk likuiditas ≥ $20.000 **dan** holder ≥ 100 (dua terakhir dari snapshot titik masuk, jadi point-in-time).
**Kap** (mcap di snapshot masuk): LOW < $300k, MID $300k–$1M, HIGH ≥ $1M.
**Kontrol acak**: untuk tiap sinyal nyata dibuat satu titik masuk acak **pada token yang sama** dengan **bentuk exit identik**
(rasio puncak/harga-masuk disalin), RNG berbenih tetap.

## Cakupan data & batas yang harus diketahui

| | Solana | Robinhood | Arc |
|---|---|---|---|
| token/pool ber-alert | 492 | 742 | 803 pool fee ≤ 3 % |
| punya jalur harga ≥ 20 titik | 357 | 588 | 34 pool yang menghasilkan sinyal |
| sinyal pola (36 aturan) | 6.410 | 12.567 | 816 |
| sinyal yang punya harga masuk | 6.294 (jeda 45) | 12.424 | 748 |
| rapat data | `token_snapshots` ±70 dtk | ±70 dtk | ember 5 mnt, 5.202 ember (16 dibuang) |
| rentang | 15 hari | 15 hari | **110 menit** (16 Sep 15:50–17:40 UTC) |

- **Arc**: karena datanya 110 menit, (a) jendela impuls dipendekkan ke 60 mnt, (b) `tengah` pecah-waktu dipakai **eksplisit**
  = titik tengah jendela ember (`1789577100000`, 16:45 UTC) — bukan `KINI − 7,5 hari`, karena kalau memakai rumus lib
  seluruh trade masuk paruh 2 dan uji pecah-waktu jadi palsu; (c) semua trade jatuh pada **satu hari kalender**, jadi syarat
  "satu hari ≤ 60 % untung" otomatis gagal untuk aturan apa pun yang untung. Ini batasan struktural, bukan pilihan saya.
  Kesimpulan Arc di sini **tidak sah** sebagai bantahan; ulangi setelah radar mengumpulkan ≥ 5–7 hari (sama seperti keluarga F).
- **Pajak Arc tidak diketahui di dataset** → diasumsikan **2 % beli / 2 % jual** (sesuai contoh user), ditambahkan ke fee pool
  asli `arc_pool.fee_ppm/1e6` per sisi, + gas $0,004/tx + slippage 1,5 %/sisi. Hanya pool `fee_ppm ≤ 30000` (≤ 3 %).
  Kapitalisasi Arc hanya bisa dihitung untuk 628 dari 2.082 pool (`supply` kosong) → tidak ada baris kap Arc yang mencapai n ≥ 30.
- **`security_json` adalah keadaan sekarang, bukan point-in-time** (honeypot/pajak praktis statis, tapi tetap sebuah asumsi).
  Likuiditas & holder untuk semesta bersih **memang** point-in-time.
- **Semesta = token yang dilacak bot** (punya snapshot karena pernah ber-alert KOL). Pola ini pada token yang tidak pernah
  masuk radar tidak bisa diuji dari dataset ini.
- **"Data putus"** (jarak antar-snapshot > 15 mnt → posisi dilikuidasi di harga terakhir): 5,7 % trade Solana, 4,2 % Robinhood,
  3,0 % Arc pada rata-rata baris; pada baris LOLOS justru lebih tinggi, **11–13 %**.

## Dampak harga ($40 pada pool $10k) dan bagaimana ia masuk ke slippage

Produk konstan `x·y = k`, `dx` quote masuk: harga efektif = `(x+dx)/y`, spot = `x/y` → **dampak = dx/x**.
Likuiditas DexScreener ≈ 2× cadangan sisi quote, jadi pool $10.000 ⇒ cadangan ≈ $5.000.

| pool (likuiditas total) | cadangan quote | dampak $40 satu sisi | bolak-balik | dampak $10 satu sisi | bolak-balik |
|---|---|---|---|---|---|
| **$10.000 (contoh user)** | $5.000 | **0,80 %** | **1,60 %** | 0,20 % | 0,40 % |
| $20.000 | $10.000 | 0,40 % | 0,80 % | 0,10 % | 0,20 % |
| $47.673 (median likuiditas titik masuk) | $23.836 | 0,17 % | 0,34 % | 0,04 % | 0,08 % |
| $148.000 (median kap HIGH) | $74.000 | 0,05 % | 0,11 % | 0,01 % | 0,03 % |

(Kalau "pool $10k" berarti cadangan quote $10k, angkanya separuh: 0,40 % per sisi untuk $40.)
Artinya **slippage 1,5 %/sisi yang dipakai lib sudah ± 2× lebih konservatif daripada dampak harga murni** untuk $40 pada
pool $10k, dan 9× lebih konservatif pada likuiditas median. Untuk berjaga-jaga saya tetap menjalankan **seluruh kisi dua kali**:
slippage rata 1,5 %/sisi, dan `slippage = 1,5 % + modal/cadangan` per sisi (dampak dijumlahkan, dibatasi 10 %).
Pengaruhnya kecil dan tidak mengubah vonis: sel juara **+$718,3 → +$698,5** (tanpa-terbaik +$219,1 → +$204,7);
9 dari 24 baris LOLOS adalah baris dengan dampak harga sudah dihitung (15 sisanya slippage rata).

## Hasil per sumber × semesta × kelas kapitalisasi (modal $40, jeda 45 dtk, slippage rata)

648 baris per sel = 36 aturan masuk × 18 exit. "maks" = baris terbaik dari sel itu.

| sumber | semesta | kap | baris n≥30 | n median | token median | menang % rata | total $ rata | **maks total $** | **maks tanpa-terbaik $** | LOLOS | **% trade capai +50 %** | data putus % | likuiditas median |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| solana | kotor | SEMUA | 648 | 161 | 102 | 21,4 | −96,8 | +771,6 | +272,5 | 0 | 22,6 | 5,7 | $36.170 |
| solana | kotor | **LOW** | 648 | 110 | 71 | 24,6 | **+195,9** | **+718,3** | **+219,1** | **6** | **26,0** | 6,8 | $28.069 |
| solana | kotor | MID | 412 | 42 | 35 | 16,3 | −235,4 | +59,8 | −90,2 | 0 | 14,5 | 4,3 | $66.079 |
| solana | kotor | HIGH | 72 | 51 | 28 | 15,5 | −353,0 | −278,0 | −301,5 | 0 | 10,6 | 4,5 | $148.451 |
| solana | **bersih** | SEMUA | 648 | 130 | 83 | 18,7 | −564,7 | +52,1 | **−97,9** | 0 | 19,8 | 4,7 | $41.527 |
| solana | **bersih** | LOW | 576 | 88 | 58 | 21,1 | −300,0 | +41,6 | **−64,4** | 0 | 22,7 | 5,3 | $31.756 |
| solana | bersih | MID | 396 | 42 | 35 | 16,3 | −237,3 | +59,8 | −90,2 | 0 | 14,6 | 4,4 | $66.079 |
| solana | bersih | HIGH | 72 | 51 | 28 | 15,5 | −353,0 | −278,0 | −301,5 | 0 | 10,6 | 4,5 | $148.451 |
| solana | *ACAK* | SEMUA | 648 | 160 | 102 | 18,7 | −411,3 | +489,0 | +51,8 | 0 | 14,9 | 2,9 | $27.060 |
| solana | *ACAK* | LOW | 648 | 125 | 78 | 18,6 | −222,5 | **+689,4** | **+171,5** | 0 | 15,3 | 3,2 | $19.084 |
| robinhood | kotor | SEMUA | 648 | 321 | 210 | 20,6 | −977,2 | +87,0 | −433,4 | 0 | 22,2 | 4,2 | $55.816 |
| robinhood | kotor | LOW | 648 | 167 | 124 | 19,7 | −255,5 | +665,2 | +134,2 | 0 | 22,7 | 4,4 | $32.014 |
| robinhood | kotor | MID | 648 | 101 | 79 | 22,5 | −365,7 | +15,3 | −159,2 | 0 | 24,9 | 4,4 | $68.308 |
| robinhood | kotor | HIGH | 568 | 55 | 44 | 19,5 | −381,0 | −115,6 | −193,1 | 0 | 15,1 | 2,4 | $126.419 |
| robinhood | **bersih** | SEMUA | 648 | 261 | 175 | 20,6 | −1.077,7 | −257,4 | −535,4 | 0 | 21,4 | 4,3 | $60.257 |
| robinhood | bersih | LOW | 648 | 132 | 99 | 19,2 | −467,2 | +187,5 | −90,5 | 0 | 21,3 | 4,3 | $36.876 |
| robinhood | bersih | MID | 648 | 92 | 74 | 23,7 | −269,3 | +82,9 | −101,4 | 0 | 24,8 | 4,8 | $67.980 |
| robinhood | bersih | HIGH | 540 | 52 | 41 | 18,6 | −370,3 | −109,2 | −185,6 | 0 | 15,4 | 2,6 | $129.934 |
| robinhood | *ACAK* | SEMUA | 648 | 309 | 208 | 17,9 | −854,4 | +1.012,4 | +460,0 | 0 | 14,5 | 3,2 | $44.543 |
| robinhood | *ACAK* | LOW | 648 | 198 | 141 | 18,3 | −265,6 | **+1.508,8** | **+956,4** | 0 | 15,4 | 3,4 | $29.530 |
| **arc** | kotor | SEMUA | 144 | 36 | 29 | 27,0 | −250,9 | **−201,6** | −223,1 | 0 | 20,8 | 3,0 | n/a |
| arc | *ACAK* | SEMUA | 81 | 34 | 29 | 29,1 | −135,6 | +42,3 | −94,7 | 0 | 30,5 | 0,7 | n/a |

Ringkasan kekokohan (modal $40, slippage rata, kedua jeda digabung):

| irisan | baris n≥30 | total $ rata | baris total > 0 | tanpa-terbaik > 0 | **tanpa-3-terbaik > 0** | LOLOS |
|---|---|---|---|---|---|---|
| solana / kotor | 3.578 | −12,4 | 1.706 | 619 | **2** | 15 |
| solana / bersih | 3.384 | −402,8 | 66 | **0** | 0 | 0 |
| solana / ACAK | 3.042 | −295,1 | 553 | 63 | 0 | 0 |
| robinhood / kotor | 4.996 | −597,3 | 240 | 17 | **0** | 0 |
| robinhood / bersih | 4.968 | −585,6 | 106 | **0** | 0 | 0 |
| robinhood / ACAK | 4.872 | −468,8 | 430 | 73 | **12** | 0 |
| arc / kotor | 144 | −250,9 | 0 | 0 | 0 | 0 |
| arc / ACAK | 81 | −135,6 | 6 | 0 | 0 | 0 |

Baca baris Robinhood: **acak lebih kokoh daripada pola** (12 vs 0 baris yang bertahan setelah 3 posisi terbaik dibuang).

### Baris TERBAIK tiap irisan (aturan masuk + exit persis, dengan pecah paruh)

Baris dengan tanpa-terbaik tertinggi di tiap sel (modal $40, jeda 45 dtk, slippage rata; Arc: kedua jeda tidak berlaku).

| sumber/semesta/kap | aturan masuk | exit | n | token | menang % | total $ | tanpa terbaik | tanpa 3 | paruh 1 (n) / paruh 2 (n) | 1 token % | % capai +50 % | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| solana/kotor/SEMUA | imp≥3× tarikan≥50 % tertahan+3 %/5m | SL25 ×1,2 tr30 ts60 | 100 | 74 | 25,0 | +771,6 | +272,5 | +16,6 | −14,6 (19) / +137,2 (81) | 64,7 | 31,0 | GAGAL — paruh 1 ≤ 0 |
| solana/kotor/LOW | imp≥3× tarikan≥50 % tertahan+3 %/5m | SL25 ×1,2 tr30 ts60 | 74 | 58 | 28,4 | +718,3 | +219,1 | +12,1 | +48,8 (13) / +64,3 (61) | 69,5 | 33,8 | GAGAL — satu hari 61 % |
| solana/kotor/MID | imp≥2× tarikan≥50 % tertahan+3 %/5m | SL25 ×1,2 tr30 ts60 | 35 | 27 | 25,7 | +59,8 | −90,2 | −181,1 | −89,3 (10) / −34,4 (25) | — | 17,1 | GAGAL |
| solana/kotor/HIGH | imp≥2× tarikan≥30 % tertahan+3 %/3m | SL15 ×1,2 tr30 ts30 | 54 | 30 | 13,0 | −278,0 | −301,5 | −325,8 | −37,8 (5) / −259,1 (49) | — | 9,3 | GAGAL |
| solana/bersih/SEMUA | imp≥5× tarikan≥50 % tertahan+3 %/5m | SL25 ×1,2 tr30 ts60 | 48 | 44 | 20,8 | +52,1 | −97,9 | −241,6 | −118,8 (12) / +12,8 (36) | — | 25,0 | GAGAL |
| solana/bersih/LOW | imp≥5× tarikan≥40 % tertahan+3 %/5m | SL15 ×1,2 tr30 ts60 | 40 | 33 | 22,5 | +9,6 | −64,4 | −185,9 | −76,6 (10) / −34,6 (30) | — | 22,5 | GAGAL |
| solana/*ACAK*/SEMUA | imp≥5× tarikan≥40 % tertahan+5 %/5m | SL25 ×1,0 tr30 ts60 | 79 | 65 | 30,4 | +456,4 | +51,8 | −151,3 | +40,8 (9) / −144,0 (70) | 88,6 | 24,1 | GAGAL |
| solana/*ACAK*/LOW | imp≥3× tarikan≥50 % tertahan+3 %/5m | SL25 ×1,2 tr30 ts120 | 78 | 58 | 26,9 | **+689,4** | **+171,5** | −112,6 | −8,2 (5) / +5,0 (73) | 75,1 | 24,4 | GAGAL |
| robinhood/kotor/SEMUA | imp≥3× tarikan≥50 % tertahan+5 %/3m | SL15 ×0,9 tr30 ts120 | 263 | 193 | 19,4 | +87,0 | −433,4 | −837,6 | −248,5 (82) / −462,9 (181) | — | 22,4 | GAGAL |
| robinhood/kotor/LOW | imp≥3× tarikan≥40 % tertahan+5 %/3m | SL15 ×1,2 tr30 ts60 | 178 | 136 | 20,8 | +665,2 | +134,2 | −276,0 | +77,0 (64) / −220,8 (114) | 79,8 | 25,8 | GAGAL — paruh 2 ≤ 0 |
| robinhood/kotor/MID | imp≥5× tarikan≥50 % tertahan+5 %/3m | SL15 ×0,9 tr30 ts120 | 51 | 49 | 21,6 | −33,0 | −159,2 | −294,4 | −20,5 (16) / −176,1 (35) | — | 21,6 | GAGAL |
| robinhood/kotor/HIGH | imp≥5× tarikan≥40 % tertahan+3 %/3m | SL25 ×1,2 tr30 ts120 | 38 | 35 | 28,9 | −116,7 | −193,1 | −280,1 | −45,7 (17) / −176,2 (21) | — | 26,3 | GAGAL |
| robinhood/bersih/SEMUA | imp≥3× tarikan≥50 % tertahan+5 %/3m | SL15 ×0,9 tr30 ts120 | 219 | 162 | 21,0 | −257,4 | −535,4 | −782,5 | −96,9 (69) / −543,5 (150) | — | 23,3 | GAGAL |
| robinhood/bersih/LOW | imp≥3× tarikan≥40 % tertahan+5 %/3m | SL15 ×1,2 tr30 ts60 | 139 | 108 | 20,9 | +187,5 | −90,5 | −350,9 | +20,9 (55) / −239,5 (84) | — | 25,9 | GAGAL |
| robinhood/*ACAK*/LOW | imp≥3× tarikan≥50 % tertahan+3 %/3m | SL15 ×1,2 tr30 ts30 | 174 | 137 | 17,2 | **+1.508,8** | **+956,4** | **+107,1** | +923,6 (37) / −269,0 (137) | 36,6 | 18,4 | GAGAL — paruh 2 ≤ 0 |
| **arc**/kotor/SEMUA | imp≥2× tarikan≥40 % tertahan+3 %/3m | SL25 ×0,9 tr30 ts30 | 30 | 24 | 30,0 | −205,3 | −223,1 | −242,2 | −12,7 (7) / −220,1 (23) | — | 23,3 | GAGAL |
| arc/*ACAK*/SEMUA | imp≥2× tarikan≥30 % tertahan+5 %/3m | SL25 ×1,2 tr30 ts30 | 34 | 29 | 41,2 | +42,3 | −94,7 | −177,5 | −66,3 (14) / −83,7 (20) | — | 38,2 | GAGAL |

Perhatikan baris `robinhood/ACAK/LOW`: masuk **acak** menghasilkan +$1.509 dengan tanpa-3-terbaik **+$107** —
lebih kokoh daripada baris terbaik pola mana pun di Robinhood. Itu ukuran seberapa besar 648 sel mampu "menemukan"
hasil bagus dari kebisingan pada jendela 15 hari ini.

## Aturan juara ditelusuri ke semua dimensi

Aturan: **Solana, `impuls ≥ 3× · tarikan ≥ 50 % · tertahan +3 % selama ≥ 5 mnt`, exit `SL−25 · target = puncak ×1,2 · trailing 30 · time stop 60 mnt`.**

| semesta | kap | modal | jeda | dampak harga | n | token | menang % | total $ | tanpa terbaik | tanpa 2 | tanpa 3 | 1 token = % untung | hari terbesar | % capai +50 % | vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| kotor | SEMUA | 40 | 45 | tidak | 100 | 74 | 25,0 | **+771,6** | +272,5 | +122,6 | +16,6 | 64,7 | 51,4 | 31,0 | GAGAL — paruh 1 ≤ 0 |
| kotor | SEMUA | 40 | 45 | ya | 100 | 74 | 25,0 | +749,5 | +255,7 | +106,1 | +1,7 | 65,9 | 51,6 | 30,0 | GAGAL — paruh 1 ≤ 0 |
| kotor | LOW | 40 | 45 | tidak | 74 | 58 | 28,4 | +718,3 | +219,1 | +113,2 | +12,1 | 69,5 | 60,9 | 33,8 | GAGAL — satu hari 61 % |
| kotor | LOW | 40 | 45 | ya | 74 | 58 | 28,4 | +698,5 | +204,7 | +100,3 | +0,4 | 70,7 | 61,2 | 32,4 | GAGAL — satu hari 61 % |
| kotor | LOW | 40 | **120** | tidak | 75 | 58 | 25,3 | +530,9 | **+31,8** | −74,2 | −163,5 | 94,0 | 52,2 | 34,7 | GAGAL — paruh 1 ≤ 0 |
| kotor | LOW | **10** | 45 | tidak | 74 | 58 | 23,0 | +151,0 | **+28,7** | +3,1 | −21,3 | 81,0 | 63,1 | 33,8 | GAGAL — paruh 2 ≤ 0; hari 63 % |
| kotor | SEMUA | 10 | 45 | tidak | 100 | 74 | 21,0 | +155,1 | +32,8 | −3,6 | −29,2 | 78,8 | 53,5 | 31,0 | GAGAL — paruh 1 ≤ 0 |
| **bersih** | SEMUA | 40 | 45 | tidak | 82 | 62 | 19,5 | **+16,8** | **−133,2** | −207,5 | −281,4 | — | 56,6 | 25,6 | GAGAL |
| **bersih** | LOW | 40 | 45 | tidak | 56 | 46 | 21,4 | **−36,6** | **−110,9** | −184,8 | −254,6 | — | — | 26,8 | GAGAL |
| *ACAK* | SEMUA | 40 | 45 | tidak | 101 | 74 | 19,8 | +442,8 | −75,1 | −249,8 | −355,8 | — | 74,0 | 19,8 | GAGAL |
| *ACAK* | LOW | 40 | 45 | tidak | 78 | 58 | 21,8 | **+616,8** | **+99,0** | −75,8 | −181,7 | 84,0 | 68,1 | 20,5 | GAGAL |

Rincian sel juara (kotor/LOW/$40/45 dtk): median per trade **−$12,17**, DD **−$346,8**, tanpa fee **+$1.017,5**
(fee memakan ≈ $299 ≈ **$4,0/trade ≈ 10 % bolak-balik pada $40**), tetangga lib `[+587,2 +654,1 +892,3 +623,9]` (4/4 positif),
alasan keluar: SL 39, time stop 16, trailing 12, data putus 5, akhir data 2.

## 24 baris LOLOS — dan kenapa tetap saya sebut GAGAL

Semua 24 adalah **solana / kotor / LOW / modal $40**, aturan `imp ≥ 5× · tarikan ≥ 30 % · tertahan +3 % atau +5 %/5 mnt`,
target ×1,2 (22 baris) atau ×1,0 (2 baris), SL −15 (18) / −25 (6), time stop 30/60/120, jeda 120 dtk (16) / 45 dtk (8),
slippage rata (15) / dampak harga dihitung (9) — yaitu **satu sel dengan gangguan kecil, bukan 24 penemuan**.
Rentang: n 60–63, token 46–48, menang 27,0–39,3 %, total +$633,9…+$699,5, tanpa-terbaik +$147,8…+$200,4,
**tanpa-2-terbaik +$38,0…+$85,5**, **tanpa-3-terbaik −$20,5…−$66,3**, **satu token = 71,4–76,7 % dari seluruh untung**,
data putus 11,1–13,1 %, capai +50 % 27,0–36,1 %.

Alasan menolak:
1. **Uji lib hanya membuang SATU posisi terbaik.** Di sini posisi terbaik ≈ $500 pada modal $40 (12×). Buang tiga → **semua 24 negatif**.
2. **Konsentrasi token 71–77 %**: `Evaluasi` tidak punya syarat token, dan syarat "satu hari ≤ 60 %" lolos karena
   token juara itu berjalan beberapa hari.
3. **24 dari 24 hilang pada modal $10** (tidak ada satu pun baris LOLOS di $10), dan **0 bertahan di semesta bersih**.
4. **Kontrol acak mencapai angka sekelas** pada irisan yang sama (maks +$689,4 / tanpa-terbaik +$171,5 vs +$718,3 / +$219,1).
5. 24 dari 100.260 baris n ≥ 30 = 0,024 % — sesuai kebisingan, dan semuanya bertetangga di satu sudut kisi.
6. Porsi **"data putus" 11–13 %** pada baris-baris ini (dua kali rata-rata Solana): seperdelapan posisi ditutup karena
   snapshot berhenti > 15 menit, bukan oleh aturan. Itu justru ciri token tipis.

## Kontrol acak — apa yang sah dan apa yang tidak

Sah: perbandingan **besaran** (PnL sel terbaik, $/trade, porsi capai +50 %) karena token, bentuk exit, fee dan modal identik.
Hasilnya: pada Solana kap LOW pola memang membawa **informasi** — porsi trade yang mencapai +50 % **26,0 % vs 15,3 %** acak,
dan rata-rata total per baris **+$195,9 vs −$222,5** (648 sel masing-masing) — tetapi **sel terbaik** pola (+$718,3 /
tanpa-terbaik +$219,1) dan sel terbaik acak (+$689,4 / +$171,5) tidak bisa dibedakan, dan di Robinhood acak menang telak
(+$1.508,8 / +$956,4 vs +$665,2 / +$134,2).

**Tidak** sah: menganggap "ACAK 0 LOLOS" sebagai bukti. Titik acak tersebar merata di umur pelacakan token, sehingga
sebarannya di dua paruh berbeda dari sinyal nyata dan ACAK sering gagal di kriteria "paruh terlalu kecil". Jadi 0 LOLOS
pada kontrol **bukan** ukuran tingkat positif-palsu di sini; yang saya pakai adalah perbandingan maksimum di atas.

## Jawaban langsung atas klaim user (±50 % sekali trade)

- **Berapa sering +50 % benar-benar kena sebelum stop?** 26 % (Solana kap LOW) / 22,7 % (Robinhood kap LOW) / 20,8 % (Arc),
  vs 15,3 % / 15,4 % / 30,5 % untuk masuk acak. Di sel terbaik 33,8 %. Jadi **1 dari 3–4 trade**, bukan tiap trade.
- **Win rate**: 19–28 % pada kebanyakan sel; sel juara 28,4 %. Median trade **−$12,17 pada $40** (SL −25 % + biaya).
- **Target di puncak lama (×1,0) kalah dari ×1,2.** Semua baris teratas memakai target **di atas** puncak impuls —
  jadi yang menghasilkan uang bukan "jual di puncak sebelumnya (+40–60 %)" melainkan **runner yang menembus puncak**.
  Dengan target ×0,9 dan ×1,0 tidak ada satu pun baris yang lolos kecuali 2 dari 24 (target ×1,0).
- **Contoh user (MC $23k, pool $10k)** ada di kelas LOW — kelas yang satu-satunya pernah positif, sekaligus kelas yang
  hilang begitu syarat likuiditas ≥ $20k/holder ≥ 100 dipasang. Itu inti masalahnya, bukan detail.

## Pelajaran

1. **Kap kecil vs besar adalah pemisah terkuat di seluruh uji ini**: Solana kotor LOW rata +$196/baris vs MID −$235 dan
   HIGH −$353; porsi capai +50 % 26 % → 14,5 % → 10,6 %. Pola tarikan hanya punya arti di token yang masih bisa 2–3×.
2. **Tetapi "kecil" di sini berarti "tidak bisa disaring bersih".** Begitu likuiditas ≥ $20k & holder ≥ 100 dipasang,
   keunggulan hilang total di dua chain. Untuk modal $40 syarat itu **tidak** membatasi eksekusi (dampak harga cuma 0,17 %),
   jadi ini bukan kompromi ukuran — ini pertanda untungnya berasal dari token yang datanya paling rapuh.
3. **Latensi 75 detik memakan 85 % keunggulan** (tanpa-terbaik +$219 → +$32 saat jeda 45 → 120 dtk). Pola "tertahan"
   memberi kesan santai, padahal harga masuknya sangat sensitif — sama seperti temuan anti-kejar yang sudah ada di bot.
4. **Biaya tetap membunuh modal $10**: sel yang sama +$718 pada $40 menjadi +$151 pada $10 (×0,21, bukan ×0,25),
   dan tanpa-3-terbaik jadi negatif. Konsisten dengan brief: pada modal kecil ongkos ≈ 10 %/posisi.
5. **Dampak harga bukan hambatan pada ukuran ini** — 0,80 % satu sisi pada pool $10k, 0,17 % pada likuiditas median.
   Yang membunuh adalah fee + slippage eksekusi 1,5 %/sisi (total ≈ 10 % bolak-balik pada $40) di atas edge yang tipis.
6. **Arc harus diulang.** 110 menit data tidak bisa menjawab apa pun; ini pengulangan pelajaran keluarga F.

## Catatan `lib-bt.ts` (tidak diubah)

1. **`GRID_EXIT` berisi 36 exit, bukan 24** seperti di komentar (sudah dicatat keluarga C). Saya memakai grid sendiri
   (18 exit) karena target keluarga K bergantung pada puncak impuls, jadi `tp1` berbeda tiap posisi.
2. **`evaluasi()` hanya membuang satu posisi terbaik dan tidak punya `nToken`.** Di keluarga K itu menentukan vonis:
   24 baris "LOLOS" semuanya ditopang satu token (71–77 % untung). Saran: tambahkan `tanpa2/tanpa3` dan konsentrasi token
   ke `Evaluasi` supaya semua agen memakai ukuran yang sama (keluarga G juga menghitungnya sendiri).
3. `hariTerbesarPct` memakai penyebut "jumlah hari untung saja" dan dipaksa 0 saat `total ≤ 0` — baris rugi otomatis
   "lolos" kriteria (d). Sudah dicatat C & G; masih berlaku.
4. `tetanggaDari()` `ts: x.ts <= 60 ? 240 : 60` — dengan grid time stop 30/60/120 menit, tetangga pertama melompat ke
   240 menit, rezim yang sangat berbeda (sudah dicatat F & G).
5. `simulasi(..., pakaiFee=false)` menolkan `slip` juga, jadi kolom "tanpa fee" sebenarnya **tanpa fee dan tanpa slippage**.
6. Tidak ada bug yang membuat hasil keluarga K salah.

## Yang TIDAK dikerjakan / batas

- Tidak menyentuh server, tidak mengubah `lib-bt.ts`/config/kode bot; hanya `docs/riset/hasil-k.*` dan `src2/alat/bt-k.ts` yang di-commit.
- Jendela impuls tetap 120 mnt (snapshot) / 60 mnt (Arc); varian 60 mnt untuk snapshot tidak diuji.
- Porsi jual di target tetap 50 % dan trailing tetap 30 % (trailing 45 % ikut diuji sebagai exit tetangga).
- Tangga TP, re-entry sesudah TP, dan "jual saat KOL jual" tidak diuji di sini (itu wilayah keluarga E).
- Keluaran mentah: `docs/riset/hasil-k.json` — `info` (cakupan, dampak harga, ringkasan per irisan, `perTier`,
  `perTierTerbaik`, `fokus` = aturan juara di semua dimensi), `kandidat` (semua baris LOLOS + semua baris
  tanpa-terbaik > 0 + seluruh irisan kanonik kap SEMUA), `lolos` (24 baris).
