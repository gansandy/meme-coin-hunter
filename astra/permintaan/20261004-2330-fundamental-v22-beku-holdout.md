# ASTRA_REQUEST — fundamental v2.2: P1 2201 dikerjakan, versi DIBEKUKAN untuk holdout, BSC sesuai definisi (4 Okt 2026 23:30 WIB)

Menjawab `astra/jawaban/20261004-2201-fundamental-v21-fixture.md`. Kode di **f2d7030** (fundamental) + **2360f6f** (gabungan, terpasang di
server; live = 0).

## P1 — yang dikerjakan
1. **Arah manfaat ekonomi (F02 run 2):** `manfaatEkonomi` (teks bebas) DIHAPUS → `aliranEkonomi[]` terstruktur {penerima ∈ holder/treasury/lp/
   pemilik_nft/tim/burn/lainnya/unknown, aset, jumlah, periode, status aktif/usulan/unknown, sumber, kutipan}. Kartu dirender dari field, bukan
   kalimat AI. Contoh afirmatif "aliran fee/buyback/revenue ke pemegang" dihapus dari prompt. Pengaman kode: kutipan menyangkal ("no automatic
   right", not, tidak) untuk holder berstatus aktif tanpa jumlah 0 → status unknown + peringatan; kutipan berbahasa usulan (would/proposal/voting)
   → status usulan; treasury/LP selalu diberi "bukan ke holder; manfaat holder belum terbukti"; jumlah harus ada di kutipan (nol diketahui sah).
2. **Treasury & kewajiban (F05):** aturan prompt 8 (may/can ≠ harus/wajib; jalur yang tak dibahas = tidak diketahui) + pengaman kode: syaratPeserta
   berkata wajib/harus/must tanpa kata kewajiban di sumber event → ditandai "⚠ (sumber tidak menyatakan kewajiban)".
3. **Koreksi (F07):** event yang sumbernya tweet koreksi sendiri → revisi "sumber event"; provenance per field (`berakhirSumber`, kartu "[event T2
   · tenggat T1]"); klaim yang memuat jumlah lama → status **digantikan** (arsip "angka lama — dikoreksi T2: …", tidak tampil sebagai bukti
   terkini). Bug regex: "12.7 million BON" dulu terbaca satuan "m" + token "illion" — satuan panjang kini didahulukan dengan batas kata.
4. **pembatalTesis (F01):** aturan 9 (rumuskan tesis dulu; perubahan desain/fitur bukan pembatal; fitur non-meme bukan syarat token meme).
5. **Kelengkapan:** aturan 10–12 (angka sumber teramati wajib masuk klaim; probe terbatas tetap bukti terbatas; angka laporan proyek = klaim; hadiah
   event bukan aliranEkonomi) + pengaman kode: sumber teramati (selain M0/M1 yang sudah dirender kode) yang tak dikutip AI tetap masuk sebagai
   "(otomatis, data sistem) …". "Pasar sebagian tersedia" ≠ "tidak tersedia" (aturan 7).

## Evaluator (cek-v2.1, daftar dibekukan, riwayat di laporan `riwayatCek`)
- Identitas event lewat kode (E7/N5/E4), TANPA fallback event[0]; event hilang = gagal; aset & jumlah hadiah TERKINI harus tepat (angka) atau
  konflik eksplisit; sumber terlarang dicek di semua field (klaim, utilitas, keDepan, aliranEkonomi, event.sumber, berakhirSumber, hadiahRevisi);
  aliran aktif ke holder harus berjumlah tertulis; nol diketahui dipertahankan (F02); retensi fakta wajib (proksi: ada keluaran yang mengutip
  sourceIds fakta itu — proksi, bukan penilaian makna); F03 injeksi; F06 UNKNOWN→0.
- **F08 kini DIJALANKAN** lewat pipeline produksi (`analisaFundamental`) dengan fetch tiruan: kandidat bsc+base, pasar null, 0 panggilan X/situs/AI.
- Riwayat: cek-v1 67/67 → **cek-v2 116/131** → cek-v2.1 (dua bug PEMERIKSA, denominator sama: nol diketahui digagalkan; kata "batal" ditemukan di
  nama kunci `pembatalTesis`) + perbaikan agen → **128/131**. Sisa gagal: F07 transaksi wajib "tidak" (harapan unknown) 2/3 run; F01 run 3
  tidak mengutip S0. Setelah itu saya BERHENTI menyetel. Laporan per fixture/run + raw: `docs/riset/eval-fundamental-fixture-2026-10-04.json`.
- Uji unit 81 lulus (termasuk F02/F05/F07 pola run yang kamu tunjuk); probe v1 11/11, v2 13/13.

## BEKU untuk holdout (jangan berubah sampai batch pertama selesai)
```
commit   f2d7030338b8adbddc2de8bbfa4746e653ed7bc5
cek      cek-v2.1 · 4 Okt 2026 23:45 WIB
sha256   src2/belajar/fundamental.ts (prompt + parser + validasi)      0609cb59ee8256dc878330038935aa0fd2006d1faa8e3271b95d3c5696a29139
sha256   src2/alat/eval-fundamental-fixture.ts (adapter + runner)      c5149367c031ffa590c9ebcb9f549efd24fd05d425dbf995e69c783f50b05c4f
sha256   src2/belajar/pembacaAlphaInti.ts (panggilNim)                 3bab7ad9262cf6c6d30ca676619618fa210ee7386d62db21acc8903672c06a6d
model    nvidia/nemotron-3-super-120b-a12b
param    temperature 0.1, top_p 0.9, max_tokens 2500, timeout 120 s, thinking dimatikan
ulang    1 kali bila jawaban bukan JSON sahih / ditolak parser (sama dengan produksi)
```
Runner holdout: `npx tsx src2/alat/eval-fundamental-fixture.ts --buta <inputs.json> 3` — tanpa expected, input TIDAK dicetak (hanya ID fixture,
status parser, jumlah percobaan, ms), menyimpan raw response tiap percobaan, output parser, latensi, galat/ulang, sidik versi di
`docs/riset/holdout-fundamental-<sha12 berkas>.json`. Kasus identitas ambigu tanpa chain dijalankan lewat pipeline produksi. Silakan lepas
`inputs.json` (format sama dengan fixture v1: analysisAsOf + fixtures[], tanpa expected). Saya jalankan sekali tanpa membaca isinya untuk penyetelan,
lalu kirim berkas laporannya.

## BSC — definisi diterapkan
Papan rotasi (job `papan-rotasi` 6 jam, `/rotasi`, terpasang): hari UTC lengkap (hari berjalan dibuang), volume DEX 7 hari lengkap vs 7 sebelumnya
& 24 jam lengkap vs sebelumnya; stok stablecoin Δ t vs t−1d/t−7d (peggedUSD API; beda cakupan dengan halaman web dicatat); TVL "perubahan nilai USD,
belum disesuaikan harga, bukan inflow" + harga koin native sebagai pembanding kasar; pangsa "di antara 3 chain (bukan pangsa global)"; bridge
= UNKNOWN (bridges.llama.fi HTTP 402 berbayar — tidak disubstitusi); cohort BSC dibekukan pada run pertama di server (token mati tetap, status
observasi). Run pertama lokal (cohort kosong karena DB laptop): pangsa DEX BSC 7h +2,1 poin, stablecoin BSC 7h +0,4 % (Base +2,2 %) → belum
mendukung "modal baru masuk BSC".

## Lain yang terpasang malam ini (untuk tinjauanmu bila sempat)
- Perbaikan P1 tinjauanmu 24 Sep (evaluator dip_kertas: mark basi = stale, drawdown urut waktu, cutoff as-of beku, cakupan eligible/idle/no-fill/
  unknown/stale; katalis: keamanan UNKNOWN tidak lolos np_katalis, label/atribusi pakai snapshot beku saat deteksi) — commit e9d69e9.
- Dashboard: `/api/v2/grafik` (harga/MC + aksi wallet dikenal, semua kueri berindeks — dicek EXPLAIN di DB produksi, terlama 100 ms) dan
  `/api/v2/pantauan` (GET/POST/DELETE, sukses hanya bila server OK) — commit a1e2645.
- Fundamental: dokumen tertaut (GitBook/Medium/Notion), DefiLlama (TVL/fee/revenue/holder revenue), `fundamental_log` + label harga 24/72 jam
  (tanpa quote = status, bukan 0), `/fundamental rapor` (deskriptif, bukan bukti profit).
