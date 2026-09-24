# Praregistrasi: arm paper "np_katalis"

Ditulis SEBELUM data hasil terkumpul, mengunci aturan yang akan dinilai. Dasar: keputusan direktur 24 Sep 2026 —
detektor katalis (`src2/belajar/katalis.ts`, job "katalis" 60 dtk) memilih pemimpin klaster JIRACHI (`HMD6LV9…`)
pada MC $21,6K pukul 17:42; arm paper `np_bayang` (`src2/belajar/risetNp.ts`) *kebetulan* masuk pada 17:46 (putusan
riset Claude pertama untuk token itu) dan puncaknya 40×. Riset manual terlambat (masuk mendekati puncak). Keputusan:
arm paper tersendiri yang masuk **OTOMATIS** pada pemimpin klaster, tanpa menunggu putusan riset.

## Aturan (dikunci)

- **Pemicu**: setiap tick `katalisTick` (60 dtk), untuk tiap klaster katalis dengan `pertama_pada` ≤ 30 menit lalu
  DAN belum punya keputusan `np_katalis` (kolom `katalis_klaster.np_katalis_status` masih NULL):
  1. Pemimpin klaster saat ini (hasil `pilihPemimpin`) harus **BUKAN pool anomali** — holder ≥ 20
     (`HOLDER_ANOMALI_PEMIMPIN`, sama dengan gerbang pemilihan pemimpin kartu).
  2. Pemimpin harus **lolos gerbang keamanan keras riset** (`nilaiGerbangRisetNp`: umur wajar, ada harga, bukan
     honeypot, mint/freeze sudah dilepas, bukan wash trading, ada X/website). **Data keamanan yang UNKNOWN (kolom
     kosong, termasuk tanpa harga) dianggap TIDAK lolos**, bukan lolos — sama seperti semesta riset lain.
  3. Bila kedua syarat lolos → buka **SATU** posisi `np_katalis` pada CA pemimpin itu. Harga masuk = quote Jupiter
     nyata (sama seperti arm `np_mek`/`np_bayang`/`np_riset`, lewat `bukaPosisiKatalis`), bukan harga kartu.
  4. **Satu posisi per klaster** (keputusan masuk/lewat dicatat SEKALI per klaster, tidak dievaluasi ulang) DAN
     **satu posisi per CA** (bila CA yang sama sudah punya posisi `np_katalis` dari klaster lain, dilewati).
  5. **Maks 4 posisi baru per jam** (dihitung dari `masuk_pada` baris `riset_np_kertas` arm `np_katalis`). Klaster
     yang lolos gerbang tapi kena batas tetap dicatat "lewat: batas 4/jam" — tidak dievaluasi ulang di tick
     berikutnya (supaya penyebut/denominator tetap terukur, bukan retry tanpa batas).
  6. Klaster berumur > 30 menit saat pertama dievaluasi → dicatat "lewat: klaster > 30 mnt", tidak masuk (di luar
     tujuan "cepat", riset Claude biasa yang menangani token lama).
- **Exit**: `langkahKeluarNp` yang SAMA dengan arm np lain, TIDAK diubah — jual 50 % di 2×, 25 % di 4×, trailing
  40 % dari puncak, stop −40 % sebelum TP tercapai, horizon 48 jam. Dikelola otomatis oleh `kertasNpTick` (job
  60 dtk yang sama, tidak memfilter per arm untuk posisi aktif).
- **Modal**: sama dengan config modal arm np yang ada (`ujiKertas.modalUsd`, dicatat per baris seperti arm lain).
- **Rekening**: `np_katalis` mengikuti perilaku `np_bayang` — **TIDAK diblokir** kas/slot rekening (supaya setiap
  pemimpin klaster yang lolos gerbang tetap terukur, tidak hilang karena kas bayang habis). Ringkasan tetap
  menampilkan rekening $50 / 10 slot seperti arm lain (dihitung, hanya tidak dipakai sebagai gerbang buka posisi).
- **Pencatatan keputusan**: setiap keputusan (masuk/lewat + alasan) dicatat di `katalis_klaster.np_katalis_status`
  (`masuk` | `lewat`), `np_katalis_alasan`, `np_katalis_pada` (migrasi `136_np_katalis.sql`) — satu baris per
  klaster, bukan jurnal, supaya penyebut ("berapa klaster dievaluasi, berapa masuk, berapa lewat & kenapa") mudah
  dihitung dari `ringkasKatalis()`.
- **Saklar**: `NP_KATALIS_AKTIF` (konstanta di `src2/belajar/katalis.ts`, baku `true`), tunduk pada `risetNp.aktif`
  (gate `katalisTick` yang sudah ada — MODE HANYA DATA 23 Sep berarti arm ini juga mati sampai `risetNp.aktif` mati).

## Pembanding

- **np_bayang** — SEMUA kandidat yang diberi putusan riset (apa pun isinya), masuk saat putusan PERTAMA. `np_katalis`
  masuk lebih cepat (saat pemimpin klaster terdeteksi, bukan menunggu putusan Claude) tapi lebih sempit (hanya
  pemimpin klaster katalis, bukan semua kandidat radar). Perbandingan langsung: untuk token yang jadi pemimpin
  klaster DAN diriset Claude, `np_katalis` (masuk ~saat klaster terdeteksi) vs `np_bayang` (masuk saat putusan
  pertama Claude) mengukur nilai kecepatan "otomatis vs tunggu riset" — pola fakta pemicu JIRACHI di atas.
- **np_riset** — hanya ENTRY/LIMIT Claude; np_katalis tidak menunggu ini sama sekali.

## Metrik

PnL bersih (`pnlPosisiNp`, kontrak paper v2: kotor − biaya per transaksi nyata) per posisi `np_katalis`, dan
selisih rata-rata vs `np_bayang` untuk token yang sama (subset pemimpin klaster yang juga diriset Claude).

## Evaluasi paling awal

Yang **lebih dulu tercapai** dari:

1. ≥ 20 posisi **tutup** (status `tutup`, bukan `aktif`/`tidak_terisi`/`belum_selesai`) di `np_katalis`, ATAU
2. **24 Oktober 2026**.

Sebelum itu, angka boleh dilihat (transparansi via `ringkasRisetNp`/`ringkasKatalis`), tapi tidak dipakai untuk
keputusan go/no-go (mis. menaikkan modal, mematikan arm lain, atau memicu live).

## Kriteria lulus

`np_katalis` PnL bersih rata-rata per posisi > 0 DAN > `np_bayang` PnL bersih rata-rata per posisi pada subset
token yang sama (pemimpin klaster yang juga diriset Claude) — bukan cuma "untung", tapi untung LEBIH dari menunggu
riset. Bila sampel subset terlalu kecil (< 5) untuk paruh-waktu, pakai gabungan periode saja (dicatat sebagai
keterbatasan, bukan alasan menunda evaluasi tanpa batas).

## Tanggal mulai

Hari `NP_KATALIS_AKTIF` (dan `risetNp.aktif`) berjalan nyata di server, BUKAN tanggal dokumen ini ditulis.

## Kode

- Fungsi murni: `nilaiPemicuNpKatalis`, `poolAnomali`, `pilihPemimpin` (`src2/belajar/katalis.ts`);
  `nilaiGerbangRisetNp`, `langkahKeluarNp` (`src2/belajar/risetNp.ts`).
- Titik pakai: blok `np_katalis` di `katalisTick()` (`src2/belajar/katalis.ts`), setelah klaster
  di-insert/diperbarui dan sebelum kartu dikirim.
- Buka posisi: `bukaPosisiKatalis` (`src2/belajar/risetNp.ts`, wrapper `bukaPosisi("np_katalis", …)`).
- Exit & rekening: `kertasNpTick`, `rekeningNp`, `ringkasRisetNp` (`src2/belajar/risetNp.ts`) — arm `np_katalis`
  ditambahkan ke daftar arm yang diringkas, TIDAK diblokir rekening (sama seperti `np_bayang`).
- Migrasi: `src2/db/migrations/136_np_katalis.sql` (kolom `katalis_klaster.np_katalis_status/np_katalis_alasan/np_katalis_pada`).
- Uji: `src2/alat/uji-katalis.ts` (klaster baru → 1 posisi; kedua kali tidak; pool anomali/holder < 20/gerbang
  gagal/UNKNOWN → lewat dengan alasan; klaster > 30 mnt → tidak; batas 4/jam; exit TP 2× lewat `kertasNpTick`).
