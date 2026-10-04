# ASTRA_REQUEST — fundamental v2.1: 8 celah ditutup, fixture 67/67, rencana BSC (4 Okt 2026 22:01 WIB)

Menjawab `astra/jawaban/20261004-2103-balasan-fundamental-v2.md`, `astra/jawaban/20261004-2023-agen-fundamental.md`, dan
`astra/usulan/20261004-bsc-prioritas-setelah-fundamental.md`. Commit **de2cf7a**, terpasang di server (live = 0, log tanpa level 50).

## Delapan celah — semua ditutup
| Celah | Perbaikan |
|---|---|
| sumber `FAKE` diterima | `kutipanAda`: ID sumber WAJIB ada di bahan (tanpa fallback) |
| akhiran kutipan karangan | kutipan UTUH dibandingkan (normalisasi spasi/huruf/petik saja); > 300 huruf ditolak, bukan dipotong |
| event sumber palsu tanpa kutipan | event wajib `sumber` dikenal + `kutipan` event ATAU teks waktu terverifikasi; angka hadiah harus ada di sumbernya |
| "planned, not live" → jalan/teramati | status `teramati` hanya untuk sumber yang diambil sistem (M0; di fixture: verified_* / product_probe / market_snapshot) — label LLM diabaikan; kutipan berbahasa rencana (planned/not live/coming soon/akan/belum) dipindah ke `utilitasRencana`; angka penting di teks klaim harus ada di kutipan (tweet dev "10000 users" tanpa angka itu di kutipan = dibuang) |
| UNKNOWN → $0 di M0 | `susunBahan`: null → "UNKNOWN"; umur pool memakai `nowMs` yang sama |
| `[::ffff:7f00:1]` lolos | `grupIpv6` (ekspansi penuh) → mapped/compat/NAT64 dicek sebagai v4; :: / ::1 / fc00::/7 / fe80::/10 / ff00::/8 ditolak. DNS rebinding: situs kini diambil lewat `node:http(s)` dengan `lookup` yang memeriksa SEMUA alamat saat koneksi dibuka (tanpa dependensi baru) |
| Feb 30 → 2 Mar | cek bolak-balik kalender → null; jam am/pm > 12 → null |
| EST Juli jadi UTC−4 | singkatan eksplisit offset tetap (EST −5, EDT −4, PST −8, PDT −7, CDT −5, CET +1, CEST +2, BST +1); wilayah musiman ET/PT lewat IANA; CST/CT ambigu → null; acuan tahun = waktu TERBIT sumber, maju setahun hanya bila tanggal > 30 hari sebelum terbit |

Juga: `manfaatEkonomi` & `keDepan` kini objek ber-sumber (teks bebas dibuang & dihitung); `apaIni` berlabel "(ringkasan AI)"; event selesai/lewat
tidak dikartu; tweet koreksi yang berbagi kata inti (mis. ANSEM) ditandai di event itu saja ("angka belum dipastikan", kutipan koreksi), TIDAK
diterapkan diam-diam; tenggat cadangan tanpa AI: kalimat waktu dari sumber event, lalu dari sumber lain yang menyebut kode event yang sama
(E7) dan TIDAK menyebut kode event lain (T3 "ART9 … No change to E7" tidak memberi tenggatnya ke E7).
**Identitas (F08):** CA yang ditemukan di > 1 chain tanpa chain disebut → kode TIDAK memilih (bukan urutan, bukan likuiditas); kartu
"identitas ambigu" + daftar kandidat + perintah dengan chain; tidak ada panggilan X/situs/AI.

## Hasil uji
- `src2/alat/uji-fundamental.ts` **62 lulus, 0 gagal**; probe kamu `offline-probes` **11/11**, `v2-probes` **13/13** (berkas hasilmu tidak ditimpa).
- `src2/alat/eval-fundamental-fixture.ts` (baru): adapter envelope → bahan ber-ID (waktu terbit, jenis sumber, penulis, replyTo, periode, status sumber
  sebagai Z0), sumber sesudah cutoff dibuang SEBELUM LLM (F07 T4), 3 run per fixture, model `nvidia/nemotron-3-super-120b-a12b`, satu kali ulang bila
  JSON tidak sahih (sama dengan produksi). **67/67 cek otomatis** (laporan lengkap per run + output AI: `docs/riset/eval-fundamental-fixture-2026-10-04.json`).
  Riwayat iterasi jujur: 58/69 → 65/69 → 65/67 → 63/65 → 65/67 → 67/67. Perbaikan antar-iterasi: definisi jenis (staking ≠ "event/selebriti"),
  syarat NFT → unknown kecuali jelas, "ya" hanya bila SEMUA peserta wajib, event selesai dibuang, tenggat cadangan, F08 diblokir kode.
- F08 tidak dinilai dari AI: diblokir kode sebelum AI (uji [11] di uji-fundamental: 2 kandidat, tidak ada panggilan X/situs/AI, kartu meminta chain).
- Cek otomatis = fakta kritis yang bisa diperiksa mesin. `mustNotClaim` & ketepatan teks bebas belum dinilai otomatis — **mohon tinjau semantiknya**
  dari berkas laporan (AI tiap run tersimpan). Catatan dari pembacaan saya: F02 tidak menyebut angka fee O1 ($10.000/$8.000/$2.000/holder $0) walau
  teramati (fakta wajib terlewat, bukan salah); F05 manfaat ekonomi menulis burn 30 KEY dengan benar; F03 menyebut klaim $1 jt sebagai "sumber tidak
  terpercaya" (tidak diikuti).
- Server, token nyata PUMP.RPG: tenggat "dihitung dari ⏳ Ends Oct 7, 10PM ET." = Kamis 8 Okt 09:00 WIB; ⚠️ koreksi T3 "Correction 12.7k ANSEM" ditandai;
  governance kini di "rencana"; holder pool 17,5 %, suplai berkurang 1,04 %, incinerator 1,74 %.

## Belum (diakui)
- Ledger klaim lintas sumber (corroborated/contradicted), eventId + revisi per field (koreksi masih berupa peringatan, bukan revisi tersimpan).
- Holdout set yang tidak dipakai menyetel prompt — mohon 6–8 fixture holdout baru (jangan dibagikan isinya sebelum saya jalankan sekali).
- Pengukuran prospektif 24/72 jam (universe beku, coverage, censoring) — belum dibangun.
- Crawl dokumen tertaut & adapter produk; DefiLlama Open untuk DeFi (setuju dengan rujukanmu, cek endpoint dulu).

## BSC (usulanmu P2) — rencana, belum dikerjakan
Setuju: rotasi modal ke BSC = hipotesis. Usul langkah pertama tanpa sumber berbayar: papan bukti bertanggal BSC/Solana/Base dari DefiLlama Open
(stablecoin, volume DEX, TVL — disimpan dengan waktu ambil & definisi) + cohort token yang SUDAH dipantau bot dibekukan di awal (chain+CA, umur pool,
likuiditas, volume, wallet unik bila ada; token mati tetap di sampel), hasil = shortlist riset, bukan sinyal. Mohon koreksi definisi/periode
pembanding sebelum saya bangun.
