# Praregistrasi: BUKU BESAR PRA-PUMP + sinyal paper "DOMPET ALPHA" (dompet_alpha)

Ditulis 25 Sep 2026 SEBELUM data uji maju terkumpul — mengunci definisi kelas, sinyal, grup paper, dan cara menilai.
Permintaan pemilik: *"kemampuan manusia harus diriset dengan data wallet — insider, wallet yang beli berulang sebelum pump
besar, KOL fomo wallet, dll.; penilaian wallet harus diupdate seiring waktu dengan penemuan baru"*.

Latar: studi insider pra-pump sebelumnya GAGAL karena sampel kecil (`docs/riset/metode-trader/insider-prapump.md`);
backtest arus (`docs/riset/skrip/arus-bt/HASIL-ARUS.md`) menemukan W3 "wallet bagus/whale masuk" mendahului lonjakan besar
di 34 % kejadian (rata 67 mnt) tetapi tidak signifikan. Modul ini MENGUMPULKAN sampel secara terus-menerus (buku besar)
dan menilai wallet dengan PENYEBUT (bukan hanya survivor), lalu menguji maju satu sinyal di paper.

Kode: `src2/belajar/bukuPraPump.ts` (ambang di `AMBANG_PRA_PUMP`, versi **v1**), migrasi `145_buku_pra_pump.sql`,
uji `src2/alat/uji-pra-pump.ts`, CLI `src2/alat/dompet.ts`. PAPER / pantauan — tidak menyentuh live/eksekusi.

## 1. Runner & menit pump mulai (job `pra-pump`, tiap 30 mnt)

- **Runner**: token Solana/BSC/Robinhood (tokens diperbarui ≤ 24 jam) yang dalam 24 jam naik **≥ 5×** dari harga dasar
  (`token_snapshots`). Dasar = minimum berjalan sebelum puncak. Titik harga dengan likuiditas < $1K atau MC < $2K dibuang
  (salinan DB 2 Sep: "puncak" 3,7 juta× dengan likuiditas $0); puncak > 10 000× ditolak; wajib ≥ 2 snapshot ≥ 4× dasar.
- **Menit pump mulai**: snapshot pertama sesudah dasar yang harganya ≥ 1,5 × minimum jendela 15 mnt sebelumnya → awal pump
  = ts minimum jendela itu (`tepat`). Snapshot jarang → snapshot terakhir sebelum harga pertama menyentuh 1,5× dasar (`kasar`).
- Ini BUKU PELAJARAN: label boleh melihat sesudahnya. Waktu pump TIDAK dipakai sebagai fitur real-time.

## 2. Pembeli & peran (top trader GMGN, ≤ 8 runner / ≤ 10 panggilan per tick)

| Peran | Definisi (t = start_holding_at, P = pump mulai) |
|---|---|
| TELAT | t > puncak |
| SAAT_PUMP | t > P − 2 mnt |
| AWAL | ≤ 10 mnt sejak lahir (tokens.pair_created_at) |
| PRA_PUMP | P − 60 mnt ≤ t ≤ P − 2 mnt |
| DINI | t < P − 60 mnt |

Dibuang: pool/bursa (addr_type ≠ 0 / exchange), dev/creator, sniper/bundler murni. **Bahaya** (tetap dicatat): pembeli
AWAL/PRA/DINI yang menjual ≥ 80 % dan keluar ≤ 15 mnt sesudah P; bundler yang menjual ≥ 50 %; wallet didanai creator.

## 3. Penyebut (anti-survivorship)

Untuk wallet kandidat (AWAL/PRA_PUMP di ≥ 2 runner), token LAIN yang dibeli 30 hari terakhir dari sumber tanpa biaya:
`rh_tape`, `dt_tape`, `wb_tape`, `cepat_deteksi`, `kol_alert` (via peta handle), `buku_call_wallet`, `wallet_play`.
Tiap token = satu percobaan: **HIT** bila naik ≥ 5× dalam 24 jam sesudah beli (≥ 2 snapshot ≥ 4×), atau runner yang dibeli
sebelum pump mulai; **MISS** bila ternilai dan tidak; TAK_TERNILAI (tanpa harga) dikeluarkan. Aktivitas wallet GMGN hanya
≤ 20 wallet/hari lewat dep opsional (OpenAPI belum punya endpoint — v1 tanpa langkah ini).

## 4. Skor & kelas (dibekukan v1)

- Skor = rata posterior **Beta(α0 + Σw·hit, β0 + Σw·miss)**, w = 0,5^(umur_hari/14) (half-life 14 hari);
  prior kekuatan 6 berpusat di laju HIT populasi p (percobaan non-runner; sampel < 50 → 0,10; dijepit 0,02–0,30).
  Batas bawah = rata − 1,28 sd.
- Prioritas kelas: **BAHAYA > INSIDER > ALPHA > KOL > PAUS > PENAHAN > SCALPER > BIASA**.
  - **BAHAYA**: dev-linked, atau jual cepat ke pump/bundler jual di ≥ 2 runner.
  - **INSIDER**: masuk 2–15 mnt sebelum pump (AWAL/PRA) di ≥ 3 runner (30 hari) DAN skor ≥ max(0,35; 3p) DAN bukti
    berbobot ≥ 2,5.
  - **ALPHA**: AWAL/PRA_PUMP di ≥ 2 runner DAN skor ≥ 1,5p DAN batas bawah > p.
  - **KOL**: wallet terpetakan ke handle (fomo_wallet/degentape/rhtrenches/whobought). **PAUS**: median beli ≥ $5K.
    **PENAHAN/SCALPER**: median pegang ≥ 360 / < 30 mnt.
- Riwayat `dompet_skor_riwayat`: baris baru hanya bila kelas berubah atau skor bergeser ≥ 0,05, dengan alasan
  ("dinaikkan/diturunkan … karena …").
- Arus dompet (`arusDompet.ts`, saklar `ARUS_PAKAI_KELAS_BELAJAR`): INSIDER/ALPHA dihitung BAGUS; BAHAYA tidak pernah BAGUS.

## 5. Kejujuran KOL

Per posting (alert beli `kol_alert` pertama per handle×token) handle yang punya wallet terpetakan: beli sebelum posting
= normal; **merah** = wallet terpetakan JUAL ≤ 60 mnt sesudah posting SEMENTARA ≥ 1 wallet lain (tape) / handle lain membeli.
Skor = Beta(1 + jujur, 1 + merah) berpeluruhan; riwayat `kol_kejujuran_riwayat`. Belum dipakai sebagai saringan (v1 = rekam).

## 6. Sinyal & grup paper (job `dompet-sinyal`, tiap 60 dtk)

- **Pemicu** (sekali per token): **≥ 2 wallet INSIDER/ALPHA tak terkait** membeli token yang sama dalam **60 mnt**, sumber
  real-time `cepat_deteksi` (jalur cepat ikut mendengar ≤ 15 wallet INSIDER/ALPHA Solana teratas), `rh_tape`, `dt_tape`,
  `wb_tape`. Tak terkait = beda klaster dana (funder sama, atau wallet mendanai wallet lain, dihitung satu).
- **Kartu** 🧬 DOMPET ALPHA (maks 6/jam) + **paper** `catatCaUji` ke grup `dompet_alpha` (maks 12/jam), harga masuk GMGN
  live saat sinyal (fallback snapshot di waktu sinyal).
- **Grup** `dompet_alpha`: `tpModalX 3, moonbagX 3` (jual SEMUA di 3×), rekening paper $50 / 10 slot / batas rugi $25,
  horizon 7 hari — sama persis dengan kembar paper kartu conviction (`conv_kartu3x_semua`) supaya pembanding adil.
  Dipasang lewat skrip server pola `hd21.ts` (bersama izin job `pra-pump` & `dompet-sinyal` di MODE HANYA DATA).

## 7. Evaluasi (dikunci)

- Dinilai saat **≥ 30 posisi dompet_alpha selesai ATAU 18 Okt 2026**, mana lebih dulu.
- Metrik utama: nilai BERSIH biaya per posisi (`nilaiBersih`, sama seperti rekening ujiKertas) dan % posisi yang
  menyentuh 3×; CI90 bootstrap per posisi.
- **Pembanding**: kartu conviction (`conv_kartu3x_semua`) pada PERIODE YANG SAMA (posisi dibuka di rentang tanggal yang
  sama), exit identik. Lolos bila rata bersih dompet_alpha > conv_kartu3x_semua DAN CI90 dompet_alpha > 0.
- Diagnostik (tidak menentukan lolos): presisi INSIDER/ALPHA maju (hit rate percobaan SESUDAH wallet naik kelas vs p
  populasi), jumlah dompet naik/turun kelas per minggu, porsi KOL merah.
- Gagal = sinyal dibuang (bukan dilonggarkan). Ambang TIDAK diubah selama uji; perubahan apa pun = v2 dengan praregistrasi baru.

## 8. Risiko yang diketahui

- Top trader GMGN diurutkan menurut profit: wallet pra-pump yang rugi/kecil bisa tidak muncul (bias ke pemenang) —
  penyebut dari tape mengurangi tetapi tidak menghapus bias ini.
- Cakupan penyebut hanya sebesar tape yang kita rekam (wallet KOL/degentape/rhtrenches/whobought); wallet anonim tanpa tape
  hanya punya percobaan runner (skor ditarik prior, jarang lolos INSIDER — disengaja).
- `token_snapshots` jarang untuk token yang tidak dipantau → runner yang tak pernah kita potret tidak tercatat.
- Kejujuran KOL memakai "posting" = alert beli copyfomo (yang dipicu beli wallet itu sendiri); posting X belum masuk.
