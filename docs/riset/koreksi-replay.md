# Koreksi replay rekening: cabang stres dijalankan ULANG, bukan dikurangi di akhir

**17 Sep 2026.** Temuan partner Astra (`astra/jawaban/20260917-1745-banting-setir.md` §3, probe `astra/usulan/probe-portofolio.mjs`).

## 1. Cacatnya

`src2/alat/lib-portofolio.ts` selalu punya opsi `stres: true` yang benar: posisi `unresolved` dianggap hilang **pada saat terjadi**, sehingga kas mengecil dan sinyal berikutnya bisa ditolak karena modal kurang. Tapi sebagian besar skrip `bt-*` memanggil replay **tanpa** opsi itu dan membaca field `ekuitasStres`, yang isinya cuma:

```
ekuitasStres = saldoAkhir − Σ(net − netStres)
```

— pengurangan di atas kertas. Modal yang hangus tidak pernah mengecilkan kas, jadi **jumlah entry tetap sama** dan angkanya bisa **negatif**, yang mustahil untuk rekening tunai $40 tanpa margin.

Probe Astra (6 sinyal $8 tetap, semua unresolved), direproduksi apa adanya:

| | saldo akhir | entry | ditolak modal |
|---|---:|---:|---:|
| lama, `{}` + `ekuitasStres` | **−8,00** | 6 | 0 |
| replay stres sebenarnya | **8,00** | 4 | 2 ($16) |

## 2. Perbaikannya

- Field `ekuitasStres` **DIHAPUS** dari `HasilPortofolio`.
- `replayDuaCabang(sinyal, opsi)` baru mengembalikan `{ pusat, stres }` — **dua replay penuh** atas sinyal yang sama. Tiap cabang punya saldo akhir, realized, ekuitas mark-to-market, fee, MDD dari kurva ekuitasnya sendiri, eksposur unresolved, jumlah entry, dan `modalDilewati` (nominal `skipped_capital`) sendiri. Tiap hasil menandai dirinya lewat field `cabang`.
- Probe Astra di-port jadi uji regresi `src2/alat/uji-portofolio.ts` (3 blok, 17 asersi, tanpa DB/jaringan) — termasuk asersi bahwa `ekuitasStres` sudah tidak ada dan bahwa tanpa posisi unresolved kedua cabang wajib identik.
- Semua skrip pemakai (`bt-sw`, `bt-s`, `bt-dipliq`, `bt-mp`, `bt-stampede`) mencetak dan menulis JSON **dua cabang**. `tsc --strict` bersih; `uji-lib-bt.ts` & `uji-portofolio.ts` lulus.

## 3. Sebelum vs sesudah (dataset sama, `bt-data.db`)

Kolom "stres lama" = angka yang ditulis riset sebelumnya. Kolom "stres baru" = replay penuh.

| riset | sel / varian | pusat (tetap) | stres LAMA | stres BARU | entry pusat → stres | vonis berubah? |
|---|---|---:|---:|---:|---|---|
| **SW** | SW setia PDF, $40 | $7,17 (MDD −82,4 %) | **−$55,69** | **$7,11** (MDD −82,2 %) | 40 → **11** (78 ditolak modal, $468) | **TIDAK** — tetap TIDAK LOLOS |
| **DIPLIQ** | solana DIP-40 semua tier | $30,81 (−52,0 %) | **−$97,60** | **$7,57** (−81,9 %) | 75 → **23** | **TIDAK** — tetap tidak lolos |
| **DIPLIQ** | solana DIP-40 150–500k | $59,22 (−18,6 %) | $50,91 | **$45,95** (−31,0 %) | 23 → 23 | **TIDAK** |
| **DIPLIQ** | solana ALERT 150–500k (tanpa DIP) | $12,95 (−76,1 %) | **−$115,05** | **$6,94** (−82,7 %) | 56 → **11** | **TIDAK** |
| **DIPLIQ** | solana DIP-50 50–150k | $54,80 (−39,2 %) | $0,80 | **$7,44** (−83,7 %) | 27 → 26 | **TIDAK** |
| **DIPLIQ** | solana DIP-60 50–150k | $88,87 (−26,6 %) | $62,55 | **$42,93** (−48,5 %) | 19 → 19 | **TIDAK** |
| **DIPLIQ** | solana DIP-50 semua tier | $29,73 (−62,0 %) | **−$47,25** | **$6,37** (−84,7 %) | 52 → **13** | **TIDAK** |
| **MP** | MP utama, $40 | $6,60 (−86,9 %) | $6,60 | **$6,60** (−86,9 %) | 27 → 27 | **TIDAK** — 0 unresolved, dua cabang identik |
| **S / AP** | $40 25 % saldo | $522,32 (−57,9 %) | $3,61¹ | **$3,61** (−92,8 %) | 65 → **6** (63 ditolak) | **TIDAK** |
| **S / AP** | $40 $8 tetap | $222,50 (−11,8 %) | $7,02¹ | **$7,02** (−85,5 %) | 65 → **5** | **TIDAK** |
| **S / RUG** | $40 25 % saldo | $228,86 (−27,2 %) | $41,00¹ | **$41,00** (−60,4 %) | 14 → 14 | **TIDAK** |
| **S / RUG** | $40 $8 tetap | $106,73 (−17,8 %) | $54,65¹ | **$54,65** (−46,0 %) | 14 → 14 | **TIDAK** |
| **STAMPEDE** | solana ROT-10 (rotasi ≥5) | $42,73 (−8,1 %) | $32,64¹ | **$32,64** (−27,2 %) | 3 → 3 | **TIDAK** |

¹ `bt-s.ts` dan `bt-stampede.ts` **sudah** memanggil `stres: true` secara terpisah, jadi angka stres kedua riset itu memang sudah benar sejak awal; yang berubah hanya bentuk laporannya (field `ekuitasStres` yang menyesatkan ikut hilang dari JSON-nya). Cacat pelaporan yang nyata ada di **SW**, **DIPLIQ**, dan **MP**.

## 4. Jujur: apa yang berubah dan apa yang tidak

- **Tidak ada satu pun vonis riset yang berbalik.** SW, DIPLIQ, MP, S dan STAMPEDE semuanya sudah TIDAK LOLOS sebelum koreksi ini, dan tetap TIDAK LOLOS sesudahnya. Koreksi ini tidak menyelamatkan maupun menjatuhkan strategi mana pun.
- **Yang berubah adalah besaran dan arah kesalahannya.** Untuk SW dan tiga sel DIPLIQ, angka stres lama **negatif** — mustahil, dan membuat skenario stres terbaca jauh lebih buruk daripada yang bisa terjadi. Untuk dua sel DIPLIQ lain (DIP-50 50–150k, DIP-60 50–150k) angka lama justru **terlalu optimistis** ($0,80 → $7,44 tapi MDD memburuk −39 % → −84 %; $62,55 → $42,93). Jadi cacatnya bukan bias satu arah — nilainya sekadar tidak berarti.
- **Temuan baru yang sebelumnya tidak terlihat:** di bawah stres, jumlah entry runtuh. SW 40 → 11, DIPLIQ DIP-40 75 → 23, S/AP 65 → 6. Artinya sebagian besar "n" yang dipakai menilai riset-riset itu **tidak akan pernah terjadi** di rekening $40 nyata bila posisi unresolved memang hangus — sampel efektifnya jauh lebih kecil daripada yang dilaporkan. Ini alasan tambahan (independen dari PnL) untuk tidak mempercayai sel dengan `unresolved` tinggi.
- **Tidak diuji ulang:** `bt-pw.ts`, `bt-klan.ts`, `bt-klan-exit.ts`, `bt-r.ts` — keempatnya **tidak pernah** memakai `lib-portofolio.ts` sama sekali (diverifikasi dengan grep), jadi tidak ada bagian replay rekening untuk dijalankan ulang di sana. Riset PW yang diminta karena itu tidak punya angka "sebelum vs sesudah"; yang ada hanya diagnostik exit PW di dalam `bt-dipliq.ts`, yang tidak menyentuh replay.
- Tidak ada deploy. Bot produksi tidak disentuh.
