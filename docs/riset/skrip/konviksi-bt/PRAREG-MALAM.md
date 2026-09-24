# Praregistrasi: varian paper "conviction jam malam WIB" (conv_kartu3x_malam)

Ditulis SEBELUM data hasil terkumpul, mengunci aturan yang akan dinilai. Dasar: `HASIL-JAM-TAMBAH.md` §(a) —
kartu CONVICTION Solana yang muncul jam **21:00–07:00 WIB** hasilnya jauh lebih baik (n=226, rata² **+26,5 %**,
matang n=46 **+121,2 %**, win 82,6 %) daripada jam 07:00–21:00 WIB (n=169, rata² **−8,7 %**, matang +35,5 %).
Bootstrap selisih (21-07 − 07-21, dataset semua): titik **+35,3 pp**, CI90 % **[+18,6; +53,8]** — tidak mencakup
nol, signifikan positif. **Robinhood tidak signifikan** (CI90 % [−31,5; +6,5], mencakup nol, arah kadang terbalik)
— karena itu grup ini dibatasi Solana saja. Hipotesis ditulis sebelum data ini (uji hipotesis trader BSC: token
terbaik muncul jam China 21:00–07:00 WIB, lihat `HASIL-JAM-TAMBAH.md` §Aturan (a)), jadi backtest **eksploratif**
diperlakukan sebagai konfirmasi arah, bukan bukti — diuji MAJU (forward test) di paper sebelum dipakai untuk
menyaring kartu/live.

## Aturan (dikunci)

- Grup ujiKertas **conv_kartu3x_malam**: sama persis `conv_kartu3x_semua` (TP modal 3×, moonbag 3× = jual SEMUA
  di 3×, tanpa stop, horizon 7 hari, rekening paper $50 / 10 slot / batas rugi $25, kartu conviction yang sama,
  harga masuk = harga saat kartu) **kecuali**: hanya mencatat posisi bila **chain = solana** DAN kartu muncul
  dalam jendela **21:00–06:59 WIB** (`jamWib: { dari: 21, sampai: 7 }`, WIB = UTC+7, jendela melewati tengah malam).
- Kartu di luar jendela jam, atau chain selain Solana → **lewati** (tidak dicatat sebagai posisi), dihitung ke kv
  `conviction_tk_dilewati_<tanggal>` per grup per alasan (`jam` / `chain`, kunci sama dengan mekanisme
  `maksNaik1jPct`/`conv_kartu3x_tk`) supaya penyebutnya terukur.
- Grup lama (field `chains`/`jamWib` null/absen, termasuk `conv_kartu3x_semua`/`conv_kartu3x_tk`) **tidak berubah
  perilakunya** — tetap mencatat semua kartu tanpa saringan chain/jam ini.
- Saklar live conviction (`gmgnTrade.cv.aktif`) **tetap MATI** — grup ini hanya paper.

## Pembanding

**conv_kartu3x_semua** — kembar paper resmi (kembar live CV), TP/moonbag 3× yang sama, kartu conviction Solana
yang sama, TANPA saringan chain/jam. Kartu Solana yang muncul di luar jendela malam (07:00–20:59 WIB) sekaligus
menjadi **kontrol siang**: tercatat di `conv_kartu3x_semua` tapi dilewati di `conv_kartu3x_malam`, jadi
perbandingan malam vs kontrol siang adalah A/B murni pada populasi kartu Solana yang sama (satu-satunya beda
adalah saringan jam).

## Metrik

PnL bersih **per posisi** rekening (nilai BERSIH biaya, `nilaiBersih`/`hitungRekening` di `ujiKertas.ts`), plus
versi "tanpa 2 posisi terbaik" (buang outlier tunggal) seperti yang sudah ditampilkan `ringkasUjiKertas()`. Chain
Solana saja (grup ini tidak mencatat chain lain).

## Evaluasi paling awal

Yang **lebih dulu tercapai** dari:

1. ≥ 30 posisi **tutup** di grup `conv_kartu3x_malam`, ATAU
2. **18 Oktober 2026**.

Sebelum itu, angka boleh dilihat (transparansi), tapi tidak dipakai untuk keputusan go/no-go.

## Kriteria lulus

`conv_kartu3x_malam` (malam) > `conv_kartu3x_semua` **dibatasi ke kartu Solana di luar jendela malam** (kontrol
siang) — PnL bersih per posisi — di **DUA paruh waktu** (paruh pertama vs paruh kedua periode uji grup malam,
dibagi tengah dari tanggal mulai sampai tanggal evaluasi), bukan cuma gabungan. Meniru pelajaran
`HASIL-KEJAR.md`/`PRAREG-TANPA-KEJAR.md`: stabil di kedua paruh > sekadar rata-rata gabungan yang bagus.

## Tanggal mulai

Hari grup `conv_kartu3x_malam` diaktifkan di server (`saveConfig`, skrip pola `hd21.ts` → `hd22.ts`), BUKAN
tanggal dokumen ini ditulis. Grup ini belum aktif sampai pemilik menjalankan skrip config di server.

## Kode

- Field config: `ujiKertas.grup[].chains` (`string[] | null`) dan `ujiKertas.grup[].jamWib`
  (`{ dari: number; sampai: number } | null`, WIB, jendela melewati tengah malam bila `dari > sampai`) —
  `src2/config.ts`, keduanya nullable, default null = grup lama tidak berubah. `gmgnTrade.cv.jamWib` field
  serupa untuk live conviction (default null = semua jam).
- Fungsi murni: `dalamJamWib`, `bolehCatatGrup` (gabungan chain + jam + `maksNaik1jPct`/`bolehCatatTk`) — di
  `src2/belajar/conviction.ts`.
- Titik pakai paper: blok `conv_kartu*` di `convictionTick()` (`src2/belajar/conviction.ts`).
- Titik pakai live: gerbang saklar `saklarCv()` di `src2/dagang/liveCv.ts` (`cvSetelahKartu` → `{ hasil: "diam",
  alasan: "di luar jam" }` bila di luar jendela; saklar `gmgnTrade.cv.aktif` tetap terpisah dan tetap MATI).
- Uji: `src2/alat/uji-conviction-tk.ts` (`dalamJamWib`, `bolehCatatGrup`), `src2/alat/uji-live-cv.ts` (saklar jam
  live).

## Varian kedua (24 Sep ±23:00): conv_kartu3x_1804 — usulan pemilik
Jendela 18:00–04:00 WIB (pemilik; pr6spr di AS: pagi hari bagus, sesudah 16:00 waktu AS ≈ 03:00 WIB pembeli awam masuk). Aturan lain identik
dengan conv_kartu3x_malam (Solana, jual semua di 3×, horizon 7 hari). Catatan jujur: jendela ini diusulkan SESUDAH tabel blok jam dilihat
(18–24 +16,7 %, 00–06 +24,3 %), jadi bukti ke depan yang menentukan; pembanding sama (kartu Solana di luar jendela).

## M3 (25 Sep) — grup conv_kartu_m3

Ditulis SEBELUM data uji maju terkumpul. Dasar: `docs/riset/skrip/moonbag-bt/HASIL-MOONBAG.md` — pada semesta
**kartu** (n=964, horizon 21 hari, bersih biaya), exit **M3** (jual 1/3 di 3×, 1/3 di 10× TANPA trailing sebelum
10×, sisa 1/3 trailing 50 % dari puncak MULAI SESUDAH 10×, tanpa stop) mencatat Solana rata² **+33,5 %** vs B3
(jual semua 3×) **+16,5 %** — signifikan lebih baik di Solana, didorong posisi yang menembus ≥10× (x realisasi
7,3× pada posisi puncak ≥10×; lihat "sumbangan ekor" di bawah). Diuji MAJU di paper, TIDAK dipakai untuk
kartu/eksekusi/live.

### Aturan (dikunci)

- Grup ujiKertas **conv_kartu_m3**: kartu conviction Solana yang sama dengan `conv_kartu3x_semua` (harga masuk =
  harga saat kartu), TANPA saringan chain/jam tambahan (`chains: ["solana"]`, `jamWib: null`).
  `tpModalX`/`moonbagX` diisi 3/3 sebagai **cadangan/penyebut** (tidak dipakai selama `tangga` terisi — lihat
  `src2/belajar/ujiKertas.ts`, `ujiKertasNilaiTick`).
- `tangga: { tahap: [{ x: 3, porsi: 1/3 }, { x: 10, porsi: 1/3 }], trailingPctSesudahTerakhir: 50, horizonHari: 21 }`
  — mesin exit bertahap murni `jalankanTangga`/`nilaiTangga` (`src2/belajar/ujiKertas.ts`), horizon **21 hari**
  (BUKAN 7 hari seperti grup lama — field per-grup, grup tanpa `tangga` tidak berubah).
- Rekening paper $50 / 10 slot / batas rugi $25 (pola sama dengan `conv_f`/`conv_a`/`conv_kartu3x_semua`).
- Dipasang lewat skrip `saveConfig` pola `hd21.ts`/`hd24.ts` (BUKAN default `config.ts`).

## Pembanding

**conv_kartu3x_semua** — kembar paper resmi (kembar live CV), kartu conviction Solana yang sama, exit jual
SEMUA di 3× (B3, baseline backtest). `conv_kartu_m3` vs `conv_kartu3x_semua` adalah A/B murni pada populasi
kartu Solana yang sama (satu-satunya beda adalah exit).

## Metrik

PnL bersih rekening (`nilaiBersih`/`hitungRekening`, per posisi) dan **sumbangan ekor**: porsi PnL total yang
berasal dari posisi yang menembus ≥10× (bandingkan `conv_kartu_m3` total $ vs total $ "tanpa 2 posisi terbaik",
sama seperti kolom di `HASIL-MOONBAG.md`) — kalau selisihnya besar, keunggulan M3 bergantung pada sedikit
runner ekstrem, bukan rata-rata populasi. Ditampilkan lewat baris `🪜 tangga` di `ringkasUjiKertas()` (porsi
terjual, puncak, x realisasi).

## Evaluasi paling awal

Yang **lebih dulu tercapai** dari:
1. ≥30 posisi **tutup** di grup `conv_kartu_m3`, ATAU
2. **18 Oktober 2026**.

## Kriteria lulus

PnL bersih per posisi `conv_kartu_m3` > `conv_kartu3x_semua`, **dan** tetap positif pada versi "tanpa 2 posisi
terbaik" (bukti bukan cuma dari satu-dua runner ekstrem yang kebetulan masuk sampel kecil).

## Tanggal mulai

Hari grup `conv_kartu_m3` diaktifkan di server (`saveConfig`), BUKAN tanggal dokumen ini ditulis. Grup belum
aktif sampai pemilik menjalankan skrip config di server.

## Kode

- Field config: `ujiKertas.grup[].tangga` (`{ tahap, trailingPctSesudahTerakhir, horizonHari } | null`) —
  `src2/config.ts`, nullable, default null = grup lama tidak berubah.
- Fungsi murni: `jalankanTangga`, `nilaiTangga` — `src2/belajar/ujiKertas.ts`.
- Titik pakai: `ujiKertasNilaiTick()` (`src2/belajar/ujiKertas.ts`) — cabang `gTangga` menggantikan
  `jalankanExit`/`jalankanVarianD` untuk grup ber-`tangga`; kolom lama (`kena_tp_modal`/`kena_moonbag`/`hasil_x`)
  tetap diisi konsisten supaya `ringkasUjiKertas()` bekerja tanpa cabang khusus di pemanggil.
- State per posisi: kolom `tangga_json` (migrasi `142_uji_kertas_tangga.sql`, ALTER ADD COLUMN); `puncak_x`
  dipakai ulang dari kolom yang sudah ada.
- Uji: `src2/alat/uji-tangga-exit.ts`.
