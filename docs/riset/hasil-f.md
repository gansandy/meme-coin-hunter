# Hasil keluarga F — Arc radar (17 Sep 2026)

Pelaksana: agen Opus keluarga F. Skrip: `src2/alat/bt-f.ts` (typecheck `npx tsc --noEmit -p tsconfig.json` → 0 error).

```
BT_DB="C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db" npx tsx src2/alat/bt-f.ts            # modal $40 (kanonik, menulis hasil-f.json)
BT_DB="…/bt-data.db" npx tsx src2/alat/bt-f.ts --modal 10    # pembanding sizing 25 %
```

## Ringkasan

**Tidak ada satu pun aturan keluarga F yang lolos, dan datanya memang terlalu pendek untuk bisa lolos.** Jalur harga Arc
(`arc_pool_5m`) di ekspor ini hanya mencakup **1 jam 50 menit** (16 Sep 2026, 15:50–17:40 UTC, 24 stempel ember 5 menit) —
bukan ±1 hari. Konsekuensinya bersifat struktural, bukan pilihan saya: (a) seluruh trade jatuh pada **satu hari kalender**,
sehingga syarat "satu hari ≤ 60 % untung" otomatis 100 % → GAGAL untuk setiap aturan yang untung; (b) posisi paling lama
hanya bisa dipegang ±2 jam, jadi exit `ts240` dari `GRID_EXIT` praktis tidak pernah aktif dan saya menambah grid pendek
(ts 15/30 menit) — total 72 exit per aturan masuk; (c) "pecah paruh" saya hitung terhadap tengah jendela data Arc
(16:45 UTC), bukan tengah 15 hari, karena kalau memakai 15 hari seluruh trade masuk paruh 2 dan uji pecah-waktu jadi palsu.
Dari **90 aturan masuk** (54 breakout, 16 pullback, 20 wallet terpantau), 67 mencapai n ≥ 30 dan 23 tidak. Dari
**4.764 kombinasi aturan × exit** yang mencapai n ≥ 30, hanya **1 (0,02 %)** yang positif setelah membuang posisi terbaik —
dan kombinasi tunggal itu pun ditopang 2 trade: total +$95,6, tanpa 1 terbaik +$11,0, tanpa 2 terbaik **−$56,1**.
Pada modal $10 gambarnya identik (+$23,3 / +$2,2 / −$14,6). Pullback (F2) rugi tanpa kecuali: 13 aturan dengan n ≥ 30,
**0 positif**, terburuk −$517,6 pada 91 trade. Wallet terpantau (F3) tidak bisa diuji: jendela `arc_trader` yang beririsan
dengan jendela harga hanya 10 dari 79, sinyalnya 0–21 per aturan (n maksimum 13 trade) — **jauh di bawah n ≥ 30**.
Fee memakan rata-rata **$2,19 per trade pada modal $40 (5,5 %)**; 20 dari 67 aturan untung sebelum fee+slippage tetapi rugi
sesudahnya — Arc bukan tempat yang mahal seperti dugaan (fee pool ≤ 1 % dipilih), yang membunuh adalah slippage 1,5 % × 2 sisi
plus 1 % pelaksana × 2 sisi di atas edge yang tipis.

## Metode (tanpa look-ahead)

- Semesta: pool `arc_pool` dengan `token IS NOT NULL`, `fee_ppm ≤ 10000` (≤ 1 %), simbol ≠ USDC → **773 pool** dengan ember,
  4.875 ember dipakai, 12 ember dibuang (maks/min > 50× = satu bacaan gila).
- Sinyal dinilai **pada penutupan ember** (data ember baru ada saat ember tutup). **Harga masuk = pembukaan ember berikutnya**
  × (1 + 1,5 % slippage) — harga pertama yang benar-benar bisa dieksekusi sesudah sinyal, ≤ 5 menit kemudian. Bila pool berhenti
  berdagang > 10 menit sesudah ember sinyal, sinyal dibuang (harga masuk basi).
- Jalur harga sintetis per ember dibuat **merugikan**: buka → min → maks → tutup. Jadi bila SL dan TP tersentuh pada ember
  yang sama, SL menang. Simulasi & evaluasi memakai `simulasiLengkap()` + `evaluasi()` dari `src2/alat/lib-bt.ts`.
- Fee: `FEE_DEFAULT.arc` dengan `pct` diganti **per pool** = `arc_pool.fee_ppm/1e6 + 1 % pelaksana` per sisi, gas $0,004/tx,
  slippage 1,5 % per sisi. Modal $40 (dan $10 sebagai pembanding).
- Satu posisi per pool pada satu waktu; sinyal yang jatuh sebelum posisi sebelumnya keluar dilewati.
- F3: riwayat wallet (berapa jendela terlihat, net terealisasi) **hanya dari jendela `arc_trader` yang lebih awal**; pool token
  dipilih sebagai pool fee ≤ 1 % dengan volume terbesar **sebelum** waktu masuk.

## Tabel kandidat (modal $40, n ≥ 30, urut PnL tanpa posisi terbaik)

| Nama | Aturan masuk PERSIS | Exit | n | Menang % | Total $ | Tanpa terbaik $ | Paruh 1/2 $ (n) | Tetangga $ | Hari terbesar % | DD $ | Tanpa fee $ | Vonis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F1 umur≤6j vol15≥5k naik15≥20% | pool Arc fee ≤ 1 %; pada penutupan ember ke-i: umur pool ≤ 6 jam, volume 3 ember terakhir ≥ $5.000, (tutup_i / buka_{i−2} − 1) ≥ 20 %; masuk pada pembukaan ember i+1 | SL50 TP150/50 tr30 ts30 | 87 | 36 | **+95,6** | **+11,0** | −69,0 / +12,9 (34/53) | +13 −155 −38 +116 | 100 | −190,5 | +282,0 | **GAGAL** — paruh 1 ≤ 0; tetangga 2/4; satu hari 100 % |
| F1 umur≤1j vol15≥5k naik15≥20% | idem, umur pool ≤ 1 jam | SL50 TP150/50 tr30 ts30 | 54 | 35 | +58,6 | −26,0 | −128,2 / +67,9 (19/35) | −20 −77 −42 +88 | 100 | −168,4 | +175,5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; tetangga 1/4 |
| F1 umur≤6j vol15≥5k naik15≥20% beli>jual | idem + n_beli 3 ember > n_jual 3 ember | SL50 TP150/50 tr30 ts30 | 79 | 35 | +51,5 | −33,1 | −32,8 / −67,4 (31/48) | −21 −199 −58 +69 | 100 | −190,5 | +214,9 | GAGAL — kedua paruh ≤ 0; tetangga 1/4 |
| F1 umur≤1j vol15≥5k naik15≥20% beli>jual | idem, umur ≤ 1 jam | SL50 TP150/50 tr30 ts30 | 51 | 35 | +26,9 | −57,7 | −128,8 / +36,8 (18/33) | −22 −60 −50 +57 | 100 | −146,5 | +133,5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; tetangga 1/4 |
| F1 umur≤3j vol15≥5k naik15≥20% | idem, umur ≤ 3 jam | SL50 TP150/50 tr30 ts30 | 76 | 34 | +2,6 | −82,0 | −184,1 / +46,4 (29/47) | −91 −220 −105 +32 | 100 | −238,3 | +155,5 | GAGAL — tanpa terbaik ≤ 0; paruh 1 ≤ 0; tetangga 1/4 |
| F1 umur≤1j vol15≥2k naik15≥20% beli>jual | volume 15 mnt ≥ $2.000 | SL50 TP150/50 tr30 ts15 | 59 | 31 | −0,3 | −84,9 | −113,1 / −6,1 (20/39) | −62 −151 −74 +30 | 0 | −128,9 | +137,1 | GAGAL — total ≤ 0; kedua paruh ≤ 0 |
| F2 lari≥50% turun 30-60% hijau vol≥1k | 6 ember sebelum i: (maks/min − 1) ≥ 50 %; tutup_i 30–60 % di bawah puncak 6 ember itu; tutup_i > buka_i; vol ember i ≥ $1.000; masuk pada pembukaan ember i+1 | SL35 TP60/50 tr30 ts15 | 48 | 31 | −146,0 | −191,6 | −98,0 / −104,5 (11/37) | −228 −153 −146 −152 | 0 | −157,1 | −35,1 | GAGAL — rugi di semua irisan, 0/4 tetangga |
| F2 lari≥100% turun 30-60% vol≥1k | idem, lari ≥ 100 %, tanpa syarat hijau | SL50 TP100/50 tr45 ts30 | 73 | 29 | −422,4 | −475,6 | −79,7 / −436,1 (20/53) | −447 −561 −461 −425 | 0 | −431,9 | −244,3 | GAGAL — rugi besar, juga tanpa fee |
| F2 lari≥50% turun 15-40% vol≥1k | idem, turun 15–40 %, tanpa syarat hijau | SL50 TP60/50 tr45 ts15 | 91 | 24 | **−517,6** | −554,8 | −220,4 / −358,0 (24/67) | −547 −605 −466 −536 | 0 | −556,2 | −324,0 | GAGAL — terburuk dari seluruh keluarga F |

Kolom "tetangga" = total $ pada 4 exit tetangga (`tetanggaDari`: ts ganti, SL +15, TP ×1,5, trailing ganti).
"Tanpa fee" pada `lib-bt` berarti **tanpa fee DAN tanpa slippage** (`simulasi(..., pakaiFee=false)` menolkan `pct`, `tetap`, dan `slip`).

### F3 — beli wallet terpantau: tidak cukup data untuk dinilai

Semua 20 aturan F3 di bawah n ≥ 30 (maksimum 13 trade). Sebabnya jelas: `arc_trader` punya 79 jendela (08:46–17:24 UTC)
tetapi jalur harga hanya ada 15:50–17:40, jadi hanya 10 jendela yang bisa dipakai, dan 3.147 baris-beli dilewati karena
tokennya tak punya pool fee ≤ 1 % dengan volume sebelum waktu masuk. Angkanya dilaporkan apa adanya (bukan klaim):

| Saringan wallet | Sinyal | Trade maks | Total terbaik $ |
|---|---|---|---|
| semua, beli ≥ $200, ≥1 wallet | 21 | 13 | −3,9 |
| nonBot, beli ≥ $200, ≥1 wallet | 21 | 13 | −3,9 |
| semua/nonBot, beli ≥ $1.000, ≥1 wallet | 17 | 10 | −36,7 |
| berulang (≥2 jendela lalu), beli ≥ $200, ≥2 wallet | 15 | 9 | +41,0 |
| untung (net jendela lalu > 0), beli ≥ $200, ≥1 wallet | 13 | 7 | +28,4 |
| untung, beli ≥ $200, ≥2 wallet | 8 | 7 | +29,1 |
| kolFomo (wallet ada di `fomo_wallet`), beli ≥ $200 | 2 | 2 | −21,4 |

Yang bertanda plus (berulang/untung) **tidak boleh dibaca sebagai edge**: n 6–9 trade pada 1,8 jam, angka terbaik dari 72 exit.
Catatan kecil yang memang nyata: hanya **16 wallet Arc** yang cocok dengan `fomo_wallet` (corleonefnf 18 jendela, NotARandomUser 12,
Binkieee 17 gabungan RH+BSC), dan di jendela yang beririsan dengan harga cuma 1–2 sinyal. Jalur "ikut KOL fomo di Arc" belum ada isinya.

## Pelajaran

1. **Datanya yang kurang, bukan idenya yang sudah terbukti mati.** 1,8 jam jalur harga tidak bisa memenuhi syarat
   "satu hari ≤ 60 %" apa pun isinya. Sebelum radar Arc mengumpulkan **minimal 5–7 hari** ember 5 menit, keluarga F tidak
   bisa menghasilkan kandidat yang sah. Rekomendasi: biarkan `arc_pool_5m` jalan, uji ulang setelah ekspor berikutnya.
2. **Arah hasilnya tetap sejalan dengan temuan sebelumnya**: breakout & pullback Arc rugi (brief sudah mencatat "momentum Arc,
   pullback/breakout: rugi semua"), dan uji ini tidak menemukan apa pun yang membalikkannya — 1 dari 4.764 kombinasi positif
   adalah persis yang diharapkan dari kebisingan murni.
3. **Fee bukan lagi alasan utama di Arc bila pool disaring ≤ 1 %.** $2,19/trade pada $40 (5,5 %) — lebih murah daripada
   Solana/RH pada $8. Tetapi 25 aturan untung sebelum biaya dan hanya 5 yang bertahan sesudahnya: edge kotornya sendiri tipis.
4. **Breakout membutuhkan SL lebar dan TP jauh untuk sekadar mendekati nol.** Satu-satunya kombinasi positif memakai
   SL50 TP150 tr30 ts30; tetangganya (SL35 → −155, TP100 → −38) langsung negatif. Win rate 31–36 % dengan median −$6,2:
   sebaran hasilnya sepenuhnya bergantung pada ekor kanan, dan ekor kanan itu 2 trade.
5. **Alasan keluar pada kandidat teratas**: SL 26, time stop 25, akhir data 22, trailing 14. "Akhir data" 25 % adalah gejala
   jendela pendek — seperempat posisi dilikuidasi paksa di ujung data, bukan oleh aturan.
6. **Umur pool longgar lebih baik dari "jam pertama".** umur ≤ 6 jam (+$95,6) mengalahkan umur ≤ 1 jam (+$58,6) pada exit yang
   sama; menit-menit pertama peluncuran Arc adalah bagian yang paling merugikan.

## Catatan tentang `lib-bt.ts` (tidak diubah)

Tidak ada bug yang membuat hasil salah. Tiga hal yang perlu diketahui pemakai berikutnya:

1. `evaluasi().hariTerbesarPct` memakai hari kalender. Dataset satu hari → nilainya otomatis 100 % dan syarat (d) selalu gagal.
   Untuk chain yang datanya < 2 hari, syarat ini tidak bisa dipenuhi secara prinsip; perlu varian "per jam" bila Arc mau dinilai
   sebelum datanya panjang. Saya melaporkannya sebagai GAGAL, bukan mengakalinya.
2. `tetanggaDari()` untuk time stop: `x.ts <= 60 ? 240 : 60`. Bila memakai grid pendek (ts 15/30 menit seperti di sini),
   tetangganya melompat ke 240 menit — pada data 1,8 jam itu setara "tanpa time stop", jadi kolom tetangga pertama selalu
   membandingkan dua rezim yang sangat berbeda. Bukan bug, tapi bikin uji tetangga lebih galak dari yang dimaksud.
3. `simulasi(..., pakaiFee=false)` juga menolkan `slip`, sehingga `Evaluasi.tanpaFee` sebenarnya "tanpa fee **dan** tanpa
   slippage". Nama kolomnya mudah salah baca saat membandingkan antar-agen. (Kosmetik: variabel `pct` di `evaluasi()`
   sebenarnya berisi net dolar, bukan persen.)

Keluaran mentah: `docs/riset/hasil-f.json` (`info`, `kandidat` 67 baris, `kurangN` 23 baris).
