# Hasil BD — alur MEMEBADI dikodekan apa adanya (18 Sep 2026)

Dataset `bt-data.db`, KINI = 2026-09-16 17:42 UTC, jendela 15 hari. Pra-registrasi **`docs/riset/RANCANGAN-BD.md`**, ambang beku **BD-2**.
Aturan murni diimpor dari `src2/belajar/bd.ts` — kode yang diuji di sini SAMA dengan kode produksi.
Jeda masuk 45 dtk · TTL 120 dtk · gap 180 dtk · limit ditiru (isi hanya bila harga ≤ pemicu + 1 %).


## Ringkasan

1. **Corong mereka sangat selektif pada data kita.** Dari 367 token semesta, 119 REJECT gerbang fast (44.4 %), 131 UNKNOWN (48.9 % — dicatat `observasi`, tidak pernah lolos), 18 lolos 8/8.
   Corong berikutnya: 23 dip 50–80 % dengan volume hidup → 20 sentuhan zona → **3 VALID (+3 %)**, 15 BATAL (−3 %), 2 kadaluarsa.
2. **Hasil lengan utama** (sensitivitas: UNKNOWN diizinkan · exit MEREKA $38): n 3 (3 token unik), menang 100 %, total +106.3, tanpaTerbaik +64.9, paruh +0.0/+28.3, tanpa fee +121.7.
3. **Kontrol acak**: BD mengalahkan 200/200 seed masuk-acak pada token & jendela yang sama (median acak -36.7).
4. **Biaya**: klaim "1–2 %" di dokumen studi DITOLAK. Model yang dipakai mengikuti quote terukur `kurva-quote.md` — 7,15 % roundtrip pada pita likuiditas $15–50k (pita semesta BD) plus $0,207/tx; lengan `FEE_DEFAULT` dilaporkan berdampingan.
5. **Batas data**: 3 dari 5 sumber kandidat (`dex_trending`, `x_sebut`/X-SHILL RADAR, `badi_pesan`) tidak ada di ekspor; volume 1 jam hanya bisa dihitung untuk token < 24 jam (rezim `vol24h` kumulatif); tidak ada tape swap Solana penuh sehingga limb `churn_bot` "swap/holder/jam" selalu ❔.
6. **Vonis: BELUM CUKUP DATA.**

> **Ini EKSPLORASI DESAIN, bukan validasi out-of-sample.** 14 token kronologi §4 `memebadi-cara-kerja.md` sudah dilihat
> saat ambang BD-2 dikarang. Evaluasi yang sah hanya dari `observasi_ledger` varian BD sesudah waktu pembekuan BD-2.

## 1. Semesta kandidat & cakupan data

| tahap | token |
|---|---|
| CA terkumpul dari sumber yang ADA di ekspor | 486 |
| − tidak ada di tabel `tokens` (chain lain / tak dikenal) | 0 |
| − `pair_created_at`/`first_seen_at` kosong | 0 |
| − snapshot < 16 titik | 119 |
| **semesta BD** | **367** |

Sumber kandidat yang benar-benar terpakai: `baru` 354 · `kol` 322.

**Lubang cakupan yang wajib dibaca bersama seluruh angka di bawah** (bukan nol, melainkan TIDAK ADA):

- `dex_trending`: **TIDAK ADA di ekspor** · `x_sebut`: **TIDAK ADA di ekspor** · `badi_pesan`: **TIDAK ADA di ekspor**
  → **3 dari 5 sumber kandidat BD tidak bisa diuji sama sekali** (X-SHILL RADAR mereka termasuk di dalamnya).
- `token_snapshots.vol1h_usd`: **TIDAK ADA di ekspor** → volume 1 jam hanya dari rezim `kumulatif` (token < 24 j, selisih `vol24h` EKSAK).
- `mikro_token` Solana: 0 token (tidak ada) · `wb_tape` Solana: 330 token, rentang 6.5 hari dari 15.
- `skor_rug` (padanan rugcheck/renounced/extensions kita) adalah baris AS-OF `pada` — bukan snapshot terkini.

## 2. Corong gerbang → dip → dua tahap (aturan BEKU, UNKNOWN ditegakkan)

| tahap | n | % semesta |
|---|---:|---:|
| token dinilai (punya snapshot as-of) | 268 | 73.0 % |
| **REJECT gerbang fast** (≥ 1 ❌) | 119 | 44.4 % |
| **UNKNOWN gerbang wajib** (→ `observasi`, tidak boleh entry) | 131 | 48.9 % |
| LOLOS 8/8 gerbang | 18 | 6.7 % |
| dip > 80 % → BATAL (aturan mereka) | 2 | |
| dip 50–80 % & volume 1 j hidup | 23 | |
| − volume 1 j MATI (< 25 % puncak) | 5 | |
| − volume 1 j ❔ tidak terukur | 1 | |
| zona tersentuh (tahap 1) | 20 | |
| − zona dari `support.ts` valid | 2 | |
| − zona pengganti `lowDip` as-of | 18 | |
| **VALID +3 % dengan konfirmasi volume** | **3** | |
| BATAL −3 % | 15 | |
| KADALUARSA 6 j | 2 | |
| masih menunggu / konfirmasi volume ❔ | 0 | |

**% REJECT per gerbang** (penyebut = 268 token dinilai, dihitung pada evaluasi PERTAMA tiap token):

| gerbang | ❌ REJECT | ❔ UNKNOWN |
|---|---:|---:|
| `likuiditas` | 31 (11.6 %) | 0 (0.0 %) |
| `liq/MC` | 5 (1.9 %) | 0 (0.0 %) |
| `marketcap_range` | 114 (42.5 %) | 0 (0.0 %) |
| `churn_bot` | 21 (7.8 %) | 0 (0.0 %) |
| `renounced` | 0 (0.0 %) | 131 (48.9 %) |
| `extensions` | 0 (0.0 %) | 131 (48.9 %) |
| `rugcheck` | 0 (0.0 %) | 131 (48.9 %) |

`top10` sengaja tidak ada di tabel ini: di sistem MEREKA ia hanya **warn > 30 %**, jadi di sini ia tidak pernah menolak.

Jumlah sinyal: **BD beku 3** · UNKNOWN diizinkan 12 · +liq hard $6k 12 · +tanpa konfirmasi volume 12 · kontrol "dip tanpa 2 tahap" 99 · kontrol "2 tahap tanpa syarat dip" 43.

## 3. Hasil tiap lengan (biaya pita likuiditas kurva-quote.md, kecuali yang ditandai)

- — **BD BEKU (UNKNOWN menolak) · exit MEREKA $38** · n 2/3 (2 token) · menang 100 % · total +69.7 · tanpaTerbaik +28.3 · paruh +0.0/+0.0 (n 1/1) · hari terbesar 59 % · tanpaFee +78.5 · DD +0.0 · unres 0 · stres +69.7 · n 2 < 30; paruh terlalu kecil; paruh 1 ≤ 0; paruh 2 ≤ 0
- — **BD BEKU · exit MEREKA $8** · n 2/3 (2 token) · menang 100 % · total +13.4 · tanpaTerbaik +5.3 · paruh +0.0/+0.0 (n 1/1) · hari terbesar 60 % · tanpaFee +16.5 · DD +0.0 · unres 0 · stres +13.4 · n 2 < 30; paruh terlalu kecil; paruh 1 ≤ 0; paruh 2 ≤ 0; satu hari 60 % dari untung
- — **BD BEKU · exit pw (B2) $38** · n 2/3 (2 token) · menang 100 % · total +59.9 · tanpaTerbaik +10.0 · paruh +0.0/+0.0 (n 1/1) · hari terbesar 83 % · tanpaFee +69.0 · DD +0.0 · unres 0 · stres +59.9 · n 2 < 30; paruh terlalu kecil; paruh 1 ≤ 0; paruh 2 ≤ 0; satu hari 83 % dari untung
- — **sensitivitas: UNKNOWN diizinkan · exit MEREKA $38** · n 3/12 (3 token) · menang 100 % · total +106.3 · tanpaTerbaik +64.9 · paruh +0.0/+28.3 (n 1/2) · hari terbesar 39 % · tanpaFee +121.7 · DD +0.0 · unres 0 · stres +106.3 · n 3 < 30; paruh terlalu kecil; paruh 1 ≤ 0
- — **sensitivitas: UNKNOWN diizinkan · exit MEREKA $8** · n 3/12 (3 token) · menang 100 % · total +20.4 · tanpaTerbaik +12.4 · paruh +0.0/+5.3 (n 1/2) · hari terbesar 39 % · tanpaFee +25.6 · DD +0.0 · unres 0 · stres +20.4 · n 3 < 30; paruh terlalu kecil; paruh 1 ≤ 0
- — **sensitivitas: UNKNOWN diizinkan · exit pw (B2) $38** · n 3/12 (3 token) · menang 100 % · total +86.1 · tanpaTerbaik +36.2 · paruh +0.0/+10.0 (n 1/2) · hari terbesar 58 % · tanpaFee +100.9 · DD +0.0 · unres 0 · stres +86.1 · n 3 < 30; paruh terlalu kecil; paruh 1 ≤ 0
- — **sensitivitas: UNKNOWN diizinkan · exit MEREKA $38 (fee FEE_DEFAULT lib-bt)** · n 3/12 (3 token) · menang 67 % · total +71.8 · tanpaTerbaik +29.8 · paruh +0.0/-7.4 (n 1/2) · hari terbesar 53 % · tanpaFee +121.7 · DD -7.4 · unres 1 · stres +41.1 · n 3 < 30; paruh terlalu kecil; paruh 1 ≤ 0; paruh 2 ≤ 0
- — **sensitivitas: likuiditas hard $6k (versi 6 Sep) · exit MEREKA $38** · n 3/12 (3 token) · menang 100 % · total +106.3 · tanpaTerbaik +64.9 · paruh +0.0/+28.3 (n 1/2) · hari terbesar 39 % · tanpaFee +121.7 · DD +0.0 · unres 0 · stres +106.3 · n 3 < 30; paruh terlalu kecil; paruh 1 ≤ 0
- — **sensitivitas: tanpa konfirmasi volume 5 mnt · exit MEREKA $38** · n 3/12 (3 token) · menang 100 % · total +106.3 · tanpaTerbaik +64.9 · paruh +0.0/+28.3 (n 1/2) · hari terbesar 39 % · tanpaFee +121.7 · DD +0.0 · unres 0 · stres +106.3 · n 3 < 30; paruh terlalu kecil; paruh 1 ≤ 0
- — **kontrol (ii) "dip tanpa 2 tahap" (beli saat sentuh) $38** · n 39/99 (39 token) · menang 49 % · total +234.3 · tanpaTerbaik +110.9 · paruh +118.7/-60.1 (n 19/20) · hari terbesar 36 % · tanpaFee +377.9 · DD -137.9 · unres 9 · stres -245.2 · paruh 2 ≤ 0
- — **kontrol (iii) "2 tahap tanpa syarat dip" $38** · n 21/43 (21 token) · menang 19 % · total -259.4 · tanpaTerbaik -299.9 · paruh -131.3/-185.5 (n 10/11) · hari terbesar 0 % · tanpaFee -225.9 · DD -264.9 · unres 9 · stres -514.7 · n 21 < 30; tanpa terbaik ≤ 0; paruh 1 ≤ 0; paruh 2 ≤ 0; exit tetangga 0/4 positif

Lengan yang dipakai untuk kontrol & replay: **sensitivitas: UNKNOWN diizinkan · exit MEREKA $38** — lengan BEKU hanya punya n 2, jadi diagnostik dijalankan pada lengan sensitivitas dan ini BUKAN hasil aturan beku.

Isian (tiruan limit order): **3** sinyal gagal "kejemput" (harga tersedia > pemicu + 1 %), **6** tanpa quote dalam TTL 120 dtk.
Alasan keluar (sensitivitas: UNKNOWN diizinkan · exit MEREKA $38): moonbag trailing 3
Net per alasan keluar: moonbag trailing +106.3
Konsentrasi: 3 token unik · token terbaik menyumbang 39 % dari seluruh untung · hari terbesar 39 %.

## 4. Kontrol (i) — masuk ACAK sesudah sinyal, exit BD yang sama (200 seed berpasangan)

sensitivitas: UNKNOWN diizinkan · exit MEREKA $38 total +106.3 vs sebaran acak pada TOKEN & JENDELA yang sama:
p10 -50.2 · median -36.7 · p90 +9.9 → BD mengalahkan **200/200** seed (persentil 100).

## 5. Replay satu rekening $40 (lib-portofolio, dua cabang penuh)

Sumber sinyal replay = lengan **sensitivitas UNKNOWN-diizinkan** (lengan beku terlalu kecil — bukan hasil aturan beku).

- **BD:dip2tahap:mereka** PUSAT: [pusat] saldo $40.00 → $72.76 (realized +32.76) | MDD -25.68 (-27.0 %) terendah $39.44 | fee $4.84 | masuk 3/3, lewat modal 0 ($0.00), lewat slot 0, unresolved 0 (eksposur $0.00)
- **BD:dip2tahap:mereka** STRES: [stres] saldo $40.00 → $72.76 (realized +32.76) | MDD -25.68 (-27.0 %) terendah $39.44 | fee $4.84 | masuk 3/3, lewat modal 0 ($0.00), lewat slot 0, unresolved 0 (eksposur $0.00)
- **BD:dip2tahap:pw** PUSAT: [pusat] saldo $40.00 → $64.33 (realized +24.33) | MDD -10.31 (-13.8 %) terendah $39.44 | fee $4.53 | masuk 3/3, lewat modal 0 ($0.00), lewat slot 0, unresolved 0 (eksposur $0.00)
- **BD:dip2tahap:pw** STRES: [stres] saldo $40.00 → $64.33 (realized +24.33) | MDD -10.31 (-13.8 %) terendah $39.44 | fee $4.53 | masuk 3/3, lewat modal 0 ($0.00), lewat slot 0, unresolved 0 (eksposur $0.00)

## 6. Vonis: **BELUM CUKUP DATA**

n posisi 3 (< 30) atau token unik 3 (< 15) → anggaran §8 RANCANGAN-BD: **BELUM CUKUP DATA**.
Ambang BD-2 **TIDAK** diturunkan untuk mengejar n — itu justru yang dilarang pra-registrasi.

Apa pun vonis ini, paper BD tetap dipasang (`src2/belajar/bd.ts`) karena pemilik meminta alur mereka dipakai dan diamati;
BD **tidak** ada di `pt.varianGerbang` sehingga tidak pernah naik live otomatis, dan kartu pertamanya memuat vonis ini.
