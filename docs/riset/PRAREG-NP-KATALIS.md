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

## v2, 24 Sep ±19:30 — perbaikan banjir kartu & pemimpin salah pilih

Ditulis SESUDAH data server 24 Sep 17:10–19:11 terkumpul: 21 baris `katalis_klaster`, 9 di antaranya `sym:JIRACHI`
(17:42, 18:02, 18:14, 18:34×2, 18:41, 18:43×2, 18:46), tiap baris mengirim kartu (`kartu_terkirim` 4–9) — banjir
kartu di topik Telegram. Posisi/keputusan SEBELUM v2 dianggap **pra-registrasi v1** dan dipisah di laporan dari v2
(lihat "Pencatatan keputusan" di bawah); tidak diubah/dihapus, hanya tidak dipakai untuk evaluasi kriteria lulus.

**Akar masalah (v1)**:
1. `klasterKatalis` berjangkar (anchor-window) pada token PERTAMA dalam cache 60 mnt yang dilihat tiap tick. Tiruan
   sym:JIRACHI terus lahir → jendela geser maju tiap tick → kombinasi (kunci, pertama_pada) berbeda tiap kali →
   dianggap klaster "baru" walau kuncinya sama → baris baru + kartu baru tiap kali.
2. `pilihPemimpin` memakai laju pertumbuhan holder/menit sebagai pemecah seri UTAMA (setelah gerbang anomali).
   Token ASLI JIRACHI (`HMD6LV9…`, MC $21,6K–$851K, holder ribuan) sudah besar SAAT PERTAMA terlihat → laju
   holder/menitnya KECIL (pertumbuhannya terjadi sebelum terpantau) → kalah dari tiruan MC $7–23K yang holdernya
   baru bertambah cepat (laju tinggi).
3. `np_katalis` sempat masuk ke klaster `sym:USD` — kata umum, bukan sinyal katalis.

**Aturan v2 (dikunci)** — menggantikan bagian terkait di atas, sisanya (exit, modal, rekening, saklar) TIDAK berubah:

1. **Satu klaster aktif per kunci**: bila sudah ada baris `katalis_klaster` dengan `kunci` sama dan
   `diperbarui_pada` ≤ 6 jam lalu (`KLASTER_AKTIF_MS`) → GABUNGKAN ke baris itu (`gabungTokenKlaster`): `n_token` =
   jumlah token UNIK gabungan (bukan cuma jendela 30 mnt tick ini), `token_json` gabungan, `pertama_pada` TETAP
   nilai lama (tidak pernah berubah lagi setelah baris pertama tercatat). Tidak pernah membuat baris baru untuk
   kunci yang masih aktif.
2. **Kartu**: kirim saat klaster baru (baris baru), lalu HANYA bila `n_token` naik ≥ 3 sejak kartu terakhir
   (`NAIK_MIN_KARTU`) DAN jeda ≥ 30 menit sejak kartu terakhir kunci itu (`JEDA_KARTU_MS`, kolom baru
   `kartu_terkirim_pada`). Maks 8 kartu katalis per jam TOTAL lintas semua klaster (`MAKS_KARTU_KATALIS_PER_JAM`,
   dihitung dari tabel baru `katalis_kartu_log`).
3. **`pilihPemimpin`**: kandidat = bukan pool anomali (holder ≥ `HOLDER_ANOMALI_PEMIMPIN`) & holder ≥ 20; urut (1)
   bukan anomali, (2) HOLDER terbanyak, (3) volume tertinggi, (4) laju holder/menit HANYA pemecah seri terakhir
   (dibalik dari v1). Tambahan `pilihPemimpinStabil`: pemimpin klaster yang sedang berjalan TIDAK diturunkan ke
   kandidat dengan holder < 50 % holder pemimpin lama (cegah "berkedip" akibat data sesaat).
4. **`SIMBOL_UMUM`** ditambah: `USD, USDC, USDT, SOL, WSOL, BTC, ETH, BNB, IP, PACK, TEST, TOKEN, COIN, MEME` (yang
   sudah ada sebelumnya tidak diduplikasi — lihat konstanta di `katalis.ts`).
5. **np_katalis**: "klaster > 30 mnt" tetap dihitung dari `pertama_pada` baris (kini stabil, tidak lagi bergeser).
   Posisi/keputusan LAMA (sebelum v2 berjalan nyata di server) TIDAK diubah. Setiap keputusan baru (masuk/lewat)
   yang dibuat sesudah v2 mencatat `np_katalis_alasan` diawali `"v2:"` supaya laporan (`ringkasKatalis`,
   `ringkasRisetNp`) bisa memisahkan hitungan v1/v2 (query `np_katalis_alasan LIKE 'v2:%'`).

**Migrasi**: `137_katalis_v2.sql` — kolom `katalis_klaster.kartu_terkirim_pada` + tabel `katalis_kartu_log`.

**Kode**: `gabungTokenKlaster`, `pilihPemimpinStabil` (baru, `src2/belajar/katalis.ts`); `pilihPemimpin` diurutkan
ulang; `katalisTick` memakai `cariAktif` (kunci + `diperbarui_pada` ≤ 6 jam) menggantikan `cariBaris` (kunci +
`pertama_pada` persis).

**Uji**: `src2/alat/uji-katalis.ts` — tiruan terus lahir 90 mnt → tetap 1 baris & kartu terbatas; token asli holder
tinggi vs tiruan laju tinggi holder rendah → pemimpin = asli; simbol USD tidak membentuk klaster; kartu katalis
≤ 8/jam lintas banyak klaster; np_katalis tidak dievaluasi/masuk dua kali untuk kunci yang sama.

## Kode

- Fungsi murni: `nilaiPemicuNpKatalis`, `poolAnomali`, `pilihPemimpin` (`src2/belajar/katalis.ts`);
  `nilaiGerbangRisetNp`, `langkahKeluarNp` (`src2/belajar/risetNp.ts`).
- Titik pakai: blok `np_katalis` di `katalisTick()` (`src2/belajar/katalis.ts`), setelah klaster
  di-insert/diperbarui dan sebelum kartu dikirim.
- Buka posisi: `bukaPosisiKatalis` (`src2/belajar/risetNp.ts`, wrapper `bukaPosisi("np_katalis", …)`).
- Exit & rekening: `kertasNpTick`, `rekeningNp`, `ringkasRisetNp` (`src2/belajar/risetNp.ts`) — arm `np_katalis`
  ditambahkan ke daftar arm yang diringkas, TIDAK diblokir rekening (sama seperti `np_bayang`).
- Migrasi: `src2/db/migrations/136_np_katalis.sql` (kolom `katalis_klaster.np_katalis_status/np_katalis_alasan/np_katalis_pada`);
  `src2/db/migrations/137_katalis_v2.sql` (kolom `kartu_terkirim_pada` + tabel `katalis_kartu_log`, lihat "v2" di atas).
- Uji: `src2/alat/uji-katalis.ts` (klaster baru → 1 posisi; kedua kali tidak; pool anomali/holder < 20/gerbang
  gagal/UNKNOWN → lewat dengan alasan; klaster > 30 mnt → tidak; batas 4/jam; exit TP 2× lewat `kertasNpTick`).
