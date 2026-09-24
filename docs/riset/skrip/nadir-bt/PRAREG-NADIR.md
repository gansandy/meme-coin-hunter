# Praregistrasi: varian paper "NADIR" (nadir_e3 / nadir_e2)

Ditulis SEBELUM data uji maju terkumpul, mengunci aturan yang akan dinilai. Dasar: `HASIL-NADIR.md` bagian
**"v2 — tanpa survivorship"** (koreksi Astra atas bias look-ahead pada level seleksi sampel di v1). Token
Solana/Robinhood yang sesudah alert KOL pertama naik ≥3× lalu turun ke 10–30% dari puncak (kapitulasi 70–90%,
"masih hidup" TIDAK disyaratkan — itulah koreksi v2): **N0 exit ET +13,4%/posisi (n189, CI90 [+4,9%; +22,0%])**,
**E3 +11,9%** (CI90 [+0,1%; +24,0%], signifikan tipis) — positif di KEDUA chain dan KEDUA paruh waktu backtest.
Diuji MAJU (forward test) di paper, TIDAK dipakai untuk kartu/eksekusi/live.

## Aturan pemicu (dikunci — `src2/belajar/nadir.ts`, job `nadir` tiap 60 dtk)

Untuk setiap token Solana/Robinhood dengan alert BELI KOL **pertama** (`kol_alert`, kursor incremental) ≤14 hari
lalu:
- **A** = harga: snapshot `token_snapshots` PERTAMA dengan `ts >= waktu alert pertama`.
- **P** (puncak) = harga TERTINGGI causal sejak alert (inkremental, state di `nadir_status`), termasuk A sendiri.
- **H** (harga kini) = snapshot TERBARU dengan `ts <= 10 mnt sebelum sekarang`; lebih basi dari itu = tidak dinilai
  (tidak memicu tick ini, dicoba lagi tick berikutnya).
- **PEMICU** (SATU kali per token, lalu baris beku): `P >= 3×A` **DAN** `0,10×P <= H <= 0,30×P`.
- Saat terpicu → `catatCaUji` ke SEMUA grup `ujiKertas` aktif berawalan `nadir_`, pengirim `"nadir"`, harga masuk
  = harga GMGN LIVE saat itu (bukan H dari snapshot — H hanya dicatat di `nadir_status.harga_masuk` sebagai
  informasi/penyebut, konsisten dengan pola grup lain di `ujiKertas.ts`).
- TANPA look-ahead: hanya snapshot `ts <= nowMs` dipakai di semua langkah.

## Dua grup (exit — lihat batasan di bawah)

- **nadir_e3** (proksi exit **E3** backtest = jual SEMUA di 3×): `tpModalX: 3, moonbagX: 3` → mekanik ujiKertas
  menjual semua modal begitu TP 3× tersentuh (tpModalX === moonbagX). Rekening paper $50 / 10 slot / batas rugi
  $25 (pola sama dengan `conv_f`/`conv_a`/`conv_kartu3x_semua`).
- **nadir_e2** (**APROKSIMASI** exit **ET** backtest, BUKAN persis): `tpModalX: 2, moonbagX: 14` → jual 50% di
  2×, sisa (moonbag) ditahan tanpa batas atas eksplisit (14× dipakai sebagai plafon jauh, praktiknya jarang
  tersentuh). Rekening paper sama.
  - **PENTING**: ET backtest sebenarnya adalah **50% @2× → 25% @4× → sisa TRAILING −40% dari puncak sejak masuk
    → stop −60%** (hanya sebelum 2×) — mekanik ujiKertas (`jalankanExit`/`nilaiHasil` di `ujiKertas.ts`) TIDAK
    punya trailing/stop bertingkat seperti itu. `nadir_e2` HANYA pembanding kasar berjalan; **ET PERSIS wajib
    dinilai ulang OFFLINE** dari harga mentah yang tersimpan (`token_snapshots` sepanjang umur posisi
    `nadir_e2`/`nadir_e3`, sama seperti `bt-nadir-v2.cjs`) sebelum dipakai untuk keputusan go/no-go akhir.
- Kedua grup dipasang lewat skrip `saveConfig` pola `hd21.ts` (BUKAN default `config.ts` — grup paper baru
  selalu dipasang lewat skrip server, sama seperti `conv_kartu3x_semua`).

## Metrik

PnL bersih rekening (`nilaiBersih`/`hitungRekening`, sudah bersih biaya) **per chain** (Solana, Robinhood
dipisah), plus versi "tanpa 2 posisi terbaik" (buang outlier tunggal) — sama seperti ditampilkan
`ringkasUjiKertas()`. Untuk `nadir_e2`, angka ujiKertas HANYA indikatif sampai ET dinilai ulang offline (lihat
di atas).

## Evaluasi paling awal

Yang **lebih dulu tercapai** dari:
1. ≥30 posisi **tutup** per chain (gabungan `nadir_e3`+`nadir_e2` dihitung terpisah per grup), ATAU
2. **18 Oktober 2026**.

Sebelum itu, angka boleh dilihat (transparansi, `/ujikertas`), tapi tidak dipakai untuk keputusan go/no-go.

## Kriteria lulus

Positif SESUDAH biaya **dan** PnL "tanpa 2 posisi terbaik" ≥0 di Solana **ATAU** Robinhood (tidak perlu
keduanya — backtest v2 signifikan di kedua chain terpisah untuk ET, tapi E3 gabungan hanya signifikan tipis),
**dan** arah konsisten dengan backtest v2 (positif, bukan berbalik negatif seperti terjadi pada R1/R2 di v1).

## Tanggal mulai

Hari grup `nadir_e3`/`nadir_e2` diaktifkan di server (`saveConfig`, skrip pola `hd21.ts`), BUKAN tanggal dokumen
ini ditulis (25 Sep 2026). Grup belum aktif sampai pemilik menjalankan skrip config di server.

## Batasan yang diwariskan dari backtest v2

- Tanpa saringan GMGN (rug/honeypot/bundler/top10/scam-transfer-in) di titik pemicu — versi live ini JUGA tanpa
  saringan itu (konsisten dengan definisi backtest N0), jadi hasil paper bisa lebih optimis dari versi yang
  disaring.
- Ambang "mati" (backtest v2: diam >24 jam & harga <5% → nilai 0) TIDAK direplikasi di job live ini — ujiKertas
  menilai posisi lewat kline GMGN langsung (`ujiKertasNilaiTick`), bukan lewat aturan mark-to-last/mati eksplisit.
- Satu periode in-sample dipakai untuk mengunci aturan (3–21 Sep 2026); ini uji maju PERTAMA di luar sampel itu.

## Kode

- State/pemicu: `src2/belajar/nadir.ts` (`langkahNadir` fungsi murni, `nadirTick` job DB, `grupNadirAktif`,
  `ringkasNadir`).
- Tabel state: migrasi `140_nadir_status.sql` (`nadir_status`, CREATE-only).
- Config grup: `ujiKertas.grup[]` (`src2/config.ts`), dipasang lewat skrip pola `hd21.ts` — TIDAK masuk default.
- Titik pakai `hanyaData.jobIzin`: `src2/config.ts` (dua daftar default).
- Ringkasan: `/ujikertas` → `ringkasNadir()` (`src2/telegram/bot.ts`).
- Uji: `src2/alat/uji-nadir.ts`.

## M3 (25 Sep) — grup nadir_m3

Ditulis SEBELUM data uji maju terkumpul. Dasar: `docs/riset/skrip/moonbag-bt/HASIL-MOONBAG.md` — pada semesta
**nadir** (N0, n=189, horizon 21 hari, bersih biaya), exit **M3** (jual 1/3 di 3×, 1/3 di 10× TANPA trailing
sebelum 10×, sisa 1/3 trailing 50 % dari puncak MULAI SESUDAH 10×, tanpa stop) unggul atas **B3** (jual semua
3×, proksi `nadir_e3`) terutama lewat posisi yang tembus ≥10× — lihat "sumbangan ekor" di bawah. Diuji MAJU di
paper, TIDAK dipakai untuk kartu/eksekusi/live.

### Aturan pemicu

SAMA PERSIS dengan `nadir_e3`/`nadir_e2` di atas (pemicu `langkahNadir`/`nadirTick`, N0 = alert KOL pertama →
naik ≥3× → turun ke 10–30% dari puncak, TANPA look-ahead). Hanya **exit** yang berbeda: saat terpicu, `nadir_m3`
JUGA dicatat lewat `catatCaUji` (grup `ujiKertas` berawalan `nadir_` mencakup `nadir_m3`), harga masuk = harga
GMGN live saat itu, seperti `nadir_e3`/`nadir_e2`.

### Aturan exit (dikunci)

- Grup ujiKertas **nadir_m3**: `chains: null` (Solana & Robinhood, sama seperti `nadir_e3`/`nadir_e2`),
  `jamWib: null`. `tpModalX`/`moonbagX` diisi 3/3 sebagai **cadangan/penyebut** saja (tidak dipakai selama
  `tangga` terisi — lihat `ujiKertasNilaiTick` di `src2/belajar/ujiKertas.ts`).
- `tangga: { tahap: [{ x: 3, porsi: 1/3 }, { x: 10, porsi: 1/3 }], trailingPctSesudahTerakhir: 50, horizonHari: 21 }`
  — mesin exit bertahap murni `jalankanTangga`/`nilaiTangga` (`src2/belajar/ujiKertas.ts`), horizon **21 hari**
  (grup `nadir_e3`/`nadir_e2` tetap 7 hari, tidak berubah).
- Rekening paper $50 / 10 slot / batas rugi $25, chat `internal:nadir`, pengirim `"nadir"` — pola sama dengan
  `nadir_e3`/`nadir_e2`.
- Dipasang lewat skrip `saveConfig` pola `hd21.ts`/`hd24.ts` (BUKAN default `config.ts`).

## Pembanding

**nadir_e3** (proksi B3, jual semua di 3×) — pemicu N0 yang sama, exit paling sederhana sebagai baseline.
`nadir_m3` vs `nadir_e3` adalah A/B murni pada populasi pemicu nadir yang sama (satu-satunya beda adalah exit).

## Metrik

PnL bersih rekening (`nilaiBersih`/`hitungRekening`, per posisi, per chain) dan **sumbangan ekor**: porsi PnL
total yang berasal dari posisi yang menembus ≥10× (bandingkan total $ `nadir_m3` vs total $ "tanpa 2 posisi
terbaik", sama seperti kolom di `HASIL-MOONBAG.md`) — kalau selisihnya besar, keunggulan M3 bergantung pada
sedikit runner ekstrem, bukan rata-rata populasi N0. Ditampilkan lewat baris `🪜 tangga` di `ringkasUjiKertas()`
(porsi terjual, puncak, x realisasi).

## Evaluasi paling awal

Yang **lebih dulu tercapai** dari:
1. ≥30 posisi **tutup** per chain di grup `nadir_m3`, ATAU
2. **18 Oktober 2026**.

## Kriteria lulus

PnL bersih per posisi `nadir_m3` > `nadir_e3` di Solana **ATAU** Robinhood, **dan** tetap positif pada versi
"tanpa 2 posisi terbaik" (bukti bukan cuma dari satu-dua runner ekstrem).

## Tanggal mulai

Hari grup `nadir_m3` diaktifkan di server (`saveConfig`), BUKAN tanggal dokumen ini ditulis. Grup belum aktif
sampai pemilik menjalankan skrip config di server.

## Kode (M3)

- Field config: `ujiKertas.grup[].tangga` (`{ tahap, trailingPctSesudahTerakhir, horizonHari } | null`) —
  `src2/config.ts`, nullable, default null = grup lama (termasuk `nadir_e3`/`nadir_e2`) tidak berubah.
- Fungsi murni: `jalankanTangga`, `nilaiTangga` — `src2/belajar/ujiKertas.ts`.
- Titik pakai: `ujiKertasNilaiTick()` — cabang `gTangga` menggantikan `jalankanExit`/`jalankanVarianD` untuk grup
  ber-`tangga`; kolom lama (`kena_tp_modal`/`kena_moonbag`/`hasil_x`) tetap diisi konsisten.
- State per posisi: kolom `tangga_json` (migrasi `142_uji_kertas_tangga.sql`, ALTER ADD COLUMN); `puncak_x`
  dipakai ulang dari kolom yang sudah ada.
- Uji: `src2/alat/uji-tangga-exit.ts`.

---

# Tangga T1 (25 Sep) — masuk bertahap ala Lord Jewawut (nadir_tangga_t1)

Ditulis SEBELUM data hasil terkumpul. Dasar: `docs/riset/skrip/tangga-avg-bt/HASIL-TANGGA-AVG.md`, bagian
**"v2 — kronologis tanpa look-ahead"** + `bt-tangga-avg-v2.cjs`. Pada semesta **nadir (N0 v2) — solana**, T1
(10/20/70, ambang 0,70×/0,50×) exit E3 mengalahkan FULL dengan CI90% bootstrap-per-hari di atas nol (nadir-solana
T1/E3: mean%($5) 30,6% vs FULL 9,9%, diff +20,7pp CI90% [+3,8%, +38,6%]). **Robinhood & gabungan TIDAK
signifikan** sesudah koreksi v2 (CI90% mencakup nol, kadang negatif) — karena itu grup ini dibatasi **Solana
saja** (`chains: ["solana"]`), sama seperti alasan `conv_kartu3x_malam` dibatasi Solana di `PRAREG-MALAM.md`.

## Aturan (dikunci)

- Grup ujiKertas **nadir_tangga_t1**: pemicu N0 yang sama (`grupNadirAktif`, prefiks `nadir_`), TAPI DIBATASI
  **chain = solana** (`chains: ["solana"]`), modal masuk BERTAHAP: 10% di harga sinyal (titik nadir), +20%
  (kumulatif 30%) bila harga ≤0,70× sinyal, +70% (kumulatif 100%) bila ≤0,50×; masa isi **7 hari**. Exit **E3**:
  jual SEMUA begitu harga ≥3× rata-rata BERJALAN (harmonik, hanya level terisi — tanpa look-ahead), dipatok
  persis di target; level belum terisi DIBATALKAN sesudahnya. Porsi tak terisi tetap TUNAI. Rekening paper
  $50 / 10 slot / batas rugi $25.
- Field config: `ujiKertas.grup[].masukTangga` (sama seperti `conv_tangga_t1` — lihat `PRAREG-MALAM.md` untuk
  detail lengkap field & kode). Horizon posisi tetap 7 hari baku (bukan 21 hari seperti backtest offline).
- **Catatan jujur**: `nadir.ts` (`nadirTick`) memanggil `catatCaUji` untuk SEMUA grup `nadir_*` aktif tanpa
  menyaring `chains` di sisi pemanggil (beda dengan `conv_kartu*` yang disaring lewat `bolehCatatGrup` di
  `conviction.ts`) — field `chains: ["solana"]` pada grup ini TIDAK otomatis menolak baris Robinhood di jalur
  nadir saat ini. Di luar cakupan perbaikan tugas ini (fokusnya mesin tangga masuk, bukan penyaringan chain per
  grup nadir); dicatat di sini supaya evaluasi TIDAK keliru mengira Robinhood otomatis tersaring.

## Pembanding

**nadir_e3** (proksi B3, jual semua di 3×, modal 100% sekaligus) — pemicu N0 yang sama, exit paling sederhana
sebagai baseline. `nadir_tangga_t1` vs `nadir_e3` adalah A/B murni pada populasi pemicu nadir yang sama
(satu-satunya beda adalah cara masuk), dibaca hanya untuk chain Solana.

## Metrik

PnL bersih per posisi rekening (`nilaiBersih`/`hitungRekening`), **plus** % modal terpakai rata-rata & hasil vs
modal PENUH (baris `🪜 masuk tangga` di `ringkasUjiKertas()`), sama seperti `conv_tangga_t1`.

## Evaluasi paling awal

Yang **lebih dulu tercapai** dari:
1. ≥30 posisi **tutup** (Solana) di grup `nadir_tangga_t1`, ATAU
2. **18 Oktober 2026**.

## Kriteria lulus

PnL bersih per posisi `nadir_tangga_t1` > `nadir_e3` (Solana), **dan** tetap positif pada versi "tanpa 2 posisi
terbaik".

## Tanggal mulai

Hari grup `nadir_tangga_t1` diaktifkan di server (`saveConfig`, skrip pola `hd29.ts`), BUKAN tanggal dokumen ini
ditulis. Grup belum aktif sampai pemilik menjalankan skrip config di server.

## Kode

- Field config: `ujiKertas.grup[].masukTangga` (`{ level, hariIsi, batalSetelahJual } | null`) — `src2/config.ts`.
- Fungsi murni: `jalankanMasukTangga`, `nilaiMasukTangga`, `avgBerjalanMasuk`, `porsiTerisiMasuk` —
  `src2/belajar/ujiKertas.ts`.
- Titik pakai: `ujiKertasNilaiTick()` — cabang `gMasukTangga`.
- State per posisi: kolom `masuk_tangga_json` (migrasi `146_masuk_tangga.sql`, ALTER ADD COLUMN).
- Uji: `src2/alat/uji-masuk-tangga.ts`.
- Skrip aktivasi (belum dijalankan): pola `hd29.ts`.
