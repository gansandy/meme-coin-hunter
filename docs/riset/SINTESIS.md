# Sintesis riset masuk — enam keluarga (17 Sep 2026)

Enam agen Opus, satu per keluarga, dataset ekspor 15 hari (`bt-data.db`, KINI = 2026-09-16 17:42 UTC), mesin uji tunggal
`src2/alat/lib-bt.ts` (fee nyata + slippage 1,5 % + biaya tetap, modal $40/posisi, jeda masuk 45 dtk, jendela 6 jam).
Lolos = tanpa-posisi-terbaik > 0, kedua paruh > 0 (n ≥ 8), ≥ 3/4 exit tetangga > 0, satu hari ≤ 60 % untung, n ≥ 30.

## Hasil per keluarga

| | apa yang diuji | kombinasi | lolos |
|---|---|---|---|
| **A** trader × kondisi | per handle × umur/MC/ukuran/alert ke-n/jam + exit "ikut jual trader" | 639 aturan (879 baris) | 3 — tapi hanya **@rugdalio Solana** bertahan di jeda 120 dtk; `RH mcap < 150k` runtuh ke −321 |
| **B** konfluensi & atensi | 2–3 handle berbeda dalam 5/10/30 mnt, laju alert, urutan pembeli, `caller_post` grup alpha | 70 aturan × 36 exit ≈ 2.500 | 1 keluarga — **post pertama token di grup alpha fomomulti (Solana)**. Semua bentuk konfluensi KOL RUGI, makin banyak syarat makin buruk |
| **C** struktur on-chain | likuiditas/holder naik, rasio beli-jual, absorpsi, volume vs likuiditas, masuk N mnt sesudah alert | 333 | **0**. Sesudah menunggu, edge alert ≈ nol dan seluruh kerugian adalah ongkos (+$99 tanpa fee vs −$3.916 dengan fee, n 1.185) |
| **D** tape wallet lebih awal | `wb_tape`/`rh_tape`, jeda tape → alert, masuk pada beli tape, edge per wallet | 38 kandidat | **0**. Premisnya gugur: tape dan alert praktis peristiwa yang sama (jeda median 0 dtk Solana, 2 dtk RH) |
| **E** rekayasa exit & sizing | tangga 25/25/25/25, trailing bertingkat, jual saat trader jual, re-entry, simulasi saldo | ~60 titik × mesin exit | **0 titik baru**. Kontrol "tahan sampai jendela habis" mengalahkan semua mesin exit di rugdalio (+$1.134 vs +$651); simulasi saldo $40 hanya sanggup menjalankan E1 |
| **F** Arc radar | breakout jam pertama, pullback, wallet terpantau (fee pool ≤ 1 %) | 90 aturan / 4.764 kombinasi n ≥ 30 | **0**. Jalur harga Arc di ekspor hanya **1 j 50 mnt** — datanya belum bisa menjawab |

## Bantahan varian AP: **BERTAHAN DENGAN CATATAN** (detail: `bantah-ap.md` / `.json`)

Klaim tereproduksi lewat replikasi kode live (bukan `bt-b.ts`): n 115, menang 33 %, total **+1066,5**, tanpa terbaik
**+887,0**, paruh +688,2/+70,0. Tujuh serangan: **115 token unik** (1 trade/token; top3 hanya 40 % net, tanpa 5 teratas masih
+432) · "data putus" cuma 4,6 % net, dibuang tetap LOLOS · **9/9 kombinasi SL 20/25/30 × TP 100/150/200 lolos** · hari terbesar
28 % NET, ketujuh hari positif · plasebo masuk 3 jam sesudah post −238 · bootstrap P(total ≤ 0) = 0,009.
Saringan "token sudah dilacak" **tidak** menyelundupkan masa depan (`first_seen_at` hanya ditulis saat INSERT) dan bukan
"alert copyfomo dulu": hanya 33 % titik punya alert lebih dulu **dan subset itu RUGI −153**, yang untung justru subset tanpa
alert sebelumnya (n 82, +912) — konsisten dengan B7 yang rugi. **Catatan yang membatasi:** jeda 60/90/120/180 dtk semuanya
gagal paruh 2 (+712 / +543 / +356 / +604), jadi margin hanya ada di 45 dtk dan `ap.maksLatensiDetik = 60` sudah di tepi;
paruh 2 cuma +70 atas n 56; 33 % net dari 5 posisi yang "dijual" karena jendela 6 jam habis; 22/137 sinyal tanpa snapshot
dibuang diam-diam; dan `caller_post` hanya **6,28 hari** (10–16 Sep) sehingga tiap paruh ≈ 3,1 hari.

## Bias data yang ditemukan (berlaku untuk semua klaim di repo ini)

1. **Liputan jalur harga tidak penuh** — hanya 63–80 % alert punya snapshot; titik tanpa snapshot dibuang diam-diam oleh `indeksMasuk`, di live posisi tetap dibuka.
2. **Jendela sumber ≠ jendela uji** — `caller_post` 6,3 hari, `wb_tape` Solana padat baru sejak 14 Sep (2,6 hari), `arc_pool_5m` 1,8 jam. Memakai `hari = 14` membuat seluruh sampel jatuh di paruh 2 dan uji pecah-waktu jadi palsu.
3. **Exit "data putus" & "akhir data" adalah aturan pengukuran, bukan aturan dagang** — di E3 menyumbang +$2.345 dari +$3.066; di AP 4,6 % + 33 % net.
4. **`n` = jumlah posisi, bukan token unik** — rugdalio 58 posisi / 10 token, 71 % untung dari satu token (ALLINU).
5. **Konfluensi KOL = sinyal negatif**, bukan konfirmasi: handle ke-2 datang setelah harga lari.
6. **Fee mendominasi edge tipis** — ≈ $3,3/trade (8 % bolak-balik) pada $40; pada $8 ≈ 10 %/posisi.

## Perbaikan `lib-bt.ts` yang disarankan agen (belum dikerjakan — lib sengaja dibekukan selama riset)

1. **`nToken`** (token unik) di `Evaluasi` + syarat minimal token unik (mis. ≥ 15), supaya `n` tidak menipu.
2. **Kriteria jeda 120 dtk wajib** — setiap kandidat harus diulang pada jeda masuk 120 dtk dan tetap lolos; ini satu-satunya uji yang membunuh mayoritas kandidat palsu.
3. **`hariTerbesarPct` terhadap NET**, bukan terhadap jumlah hari untung saja (dan jangan dipaksa 0 saat total ≤ 0).
4. **`tengah` eksplisit** di `ujiKeluarga`/`evaluasi` (atau dihitung dari rentang titik), bukan `kini − hari/2`.
5. **`jendelaJam` eksplisit & dilaporkan** — ia diam-diam menetapkan lama tahan maksimum; tambahkan `maksJedaMasuk` dan laporan **net per alasan keluar** (% net dari "data putus"/"akhir data").
6. Kecil tapi menyesatkan: `GRID_EXIT` berisi **36** exit (bukan 24); `sl: null` tanpa `slStruktur` = SL −30 % tersembunyi; `tanpaFee` sebenarnya tanpa fee **dan** tanpa slippage; `tetanggaDari` dinilai pakai `total`, bukan `tanpaTerbaik`.

## Keputusan operasional yang sudah berlaku

- **Paper saja, dua varian:** **PT** (mesin edge trader — rugdalio Solana dkk., fee nyata & pecah-waktu) dan **AP** (post pertama grup alpha fomomulti, Solana, jalur cepat regex CA di `sesiPengguna.ts`, batas latensi 60 dtk).
- **Gerbang otomatis paper → live** (`edgeTrader.ptSiapTick`, `varianGerbang: ["PT", "AP"]`): ≥ **8 posisi tutup**, PnL total > 0, menang ≥ **35 %**. **Live MATI sampai gerbang terbuka** — tidak ada pengecualian manual.
- **Sizing live = 25 % saldo wallet** (min $6), SL maksimum 35 %, rem harian $8.
- Semua keluarga selain A/B tidak menyumbang varian baru; C, D, F ditutup sampai datanya lebih panjang (Arc ≥ 1 hari jalur harga, tape ≥ 7 hari padat).
