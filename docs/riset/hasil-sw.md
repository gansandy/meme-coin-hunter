# Hasil SW — Second-Wave Hunter (uji setia PDF)

**Vonis: TIDAK LOLOS.** Dijalankan 17 Sep 2026, hanya-baca.
Aturan: `docs/riset/RANCANGAN-SW.md` (ekstraksi PDF per halaman) · Alat: `src2/alat/bt-sw.ts` ·
Data mentah: [`hasil-sw.json`](hasil-sw.json) · Uji sintetis: `npx tsx src2/alat/uji-sw.ts` (24/24 lulus).

Dataset: `bt-data.db` 15 hari (1 Sep 20:28 – 16 Sep 17:42 UTC), chain Solana, 325 token berjalur ≥ 40 snapshot.
Fee nyata `FEE_DEFAULT.solana` (2,25 % + $0,207/tx) + slippage 1,5 %/sisi. `evaluasi()` `lib-bt` tidak diubah.

---

## 0. Satu paragraf

Pipeline PDF dijalankan **apa adanya** — 13 stage, gate keras, tabel skor 6×(0–2), ambang 8/12, batas keluaran 8,
entry base-dip/reclaim, invalidation lantai akumulasi, TP1 resistance / TP2 prior high — pada semesta yang PDF
tentukan (Solana, mcap 80k–3M, liq ≥ $25k, umur ≥ 24 j). Pipeline **menemukan setup**: 98 kandidat pada 98 token
unik dalam 15 hari, skor 8–12/12. Tetapi hasil dagangnya **negatif di setiap potongan**: n 89, menang 7 %,
total **−$96,7** pada modal $8 dan **−$300,8** pada $38; replay satu rekening $40 → **$7,17** (MDD −82 %).
Tidak satu pun dari **36 exit grid baku**, **3 panjang jendela basis**, **3 subset entry** (termasuk bacaan
paling ketat "hanya band drawdown 50–85 %"), **30 goyangan sensitivitas ±20 %**, atau varian "safety hanya field
tetap" yang menghasilkan `tanpaTerbaik > 0`. Berbeda dengan uji lama, kali ini vonis **benar-benar tentang PDF**:
semesta, gate, skor, dan rencana profitnya adalah milik PDF, bukan milik kami.

**Data CUKUP** — 98 token unik ≥ 20 dan n 89 ≥ 30, jadi ini bukan "BELUM CUKUP DATA".

---

## 1. Apa yang lolos pipeline

| | |
|---|---|
| Kandidat lolos 13 stage | **98** (98 token unik, 1 entry/token) |
| Mode entry | base-dip **95** · reclaim **3** |
| Sebaran skor | 8/12: 34 · 9: 40 · 10: 19 · 11: 3 · 12: 2 |
| Sebaran drawdown | < 50 %: 53 · 50–70 %: 22 · 70–85 %: 15 · > 85 %: 8 |
| Sebaran prior run | 2–3×: 11 · 3–10×: 25 · > 10×: 62 (median 23,9×) |

Catatan: 53 dari 98 punya drawdown < 50 %. Itu **sesuai PDF** — hal. 2 menyebut < 50 % sebagai *"lower priority"*,
bukan REJECT, dan dimensi B tetap bisa 1. Bacaan paling ketat (band 50–85 % sebagai gate) diuji terpisah di §3.

## 2. Hasil dagang

| varian | modal | n / sinyal | menang | total $ | tanpaTerbaik $ | unresolved (eksposur, stres) | lolos |
|---|---:|---:|---:|---:|---:|---|---|
| **SW setia PDF** | 8 | 89/98 | 7 % | **−96,7** | −107,9 | 19 ($131,8 · −225,8) | ❌ |
| **SW setia PDF** | 38 | 89/98 | 10 % | **−300,8** | −357,6 | 19 ($639,4 · −942,4) | ❌ |
| safety hanya field tetap | 8 | 91/100 | 7 % | −98,8 | −110,0 | 19 | ❌ |

Alasan keluar (89 posisi): **invalidation lantai basis 42** · lantai impas/trailing 17 · **unresolved (gap) 19** ·
TP2 **7** · akhir data 4. Hanya 7 dari 89 mencapai TP2 (prior high).

**Replay satu rekening $40** (`lib-portofolio.ts`, 25 % saldo, min $6, 1 posisi/chain):
$40 → **$7,17** (realized −32,83; skenario stres $−55,69), MDD −$33,50 (**−82,4 %**), fee $39,91,
masuk 40/89, lewat slot 45, lewat modal 4, unresolved 9 (eksposur $57,84).
Fee $39,91 ≈ sebesar seluruh modal awal — lantai biaya memakan strategi ini hidup-hidup.

**Grid exit baku `lib-bt` pada titik masuk yang sama**: **0 dari 36** kombinasi positif; yang terbaik
(SL50 TP60/50 tr30 ts60) tetap −$86,9. Jadi bukan exit PDF yang salah — titik masuknya yang tidak punya edge.

## 3. Kontrol

| kontrol | n | total $ | vonis |
|---|---:|---:|---|
| **SW setia PDF** | 89 | **−96,7** | — |
| (a) PDF **tanpa syarat akumulasi** (stage 5–7 dilucuti, C/D/E dipaksa 1) | 18 | −25,7 | tidak lolos (n < 30) |
| (b) **momentum bodoh** (mean5/mean20 > +0,3 %), semesta sama | 249 | −410,3 | tidak lolos |
| (c) **acak-sesudah** 200 seed berpasangan (token yang sama, waktu acak) | 89/seed | median **−103,1** (p5 −131,2 · p95 −10,3) | 0/200 seed lolos |

* Terhadap acak-sesudah: SW −96,7 vs median acak −103,1 → **p = 0,385**. SW **tidak dapat dibedakan dari
  memasuki token yang sama pada waktu acak.** (Rata-rata acak +1141,5 hanya karena satu seed menangkap ekor
  memecoin — median adalah angka yang benar untuk dibaca.)
* Per posisi: SW −$1,09/trade vs momentum bodoh −$1,65/trade. Saringan PDF **mengurangi kerugian per trade
  sekitar sepertiga** dan memangkas jumlah sinyal 282 → 98, tetapi tidak membalik tandanya.
* Kontrol (a) menunjukkan syarat akumulasi memang mengikat (98 → 23 kandidat), jadi stage 5–7 bukan hiasan —
  tetapi yang tersisa pun tetap rugi.

## 4. Jendela basis, mode entry, band drawdown

`basisMenit` tidak diberi PDF, dan ±20 % terlalu sempit untuk menguji konsepnya, jadi diuji lebar (dilaporkan
sebagai kerapuhan, **bukan dipilih**):

| varian | n | total $ | lolos |
|---|---:|---:|---|
| jendela basis 60 mnt (baku) | 89 | −96,7 | ❌ |
| jendela basis 120 mnt | 81 | −83,4 | ❌ |
| jendela basis 240 mnt | 76 | −84,2 | ❌ |
| jendela basis 720 mnt | 67 | −72,7 | ❌ |
| **hanya band dd 50–85 %** (bacaan paling ketat) | 34/37 | **−23,6** | ❌ (menang 9 %) |
| hanya RECLAIM entry | 3 | −3,4 | ❌ (n terlalu kecil) |
| hanya BASE-DIP entry | 86 | −93,3 | ❌ |

Jendela basis yang lebih panjang memperbaiki hasil secara monoton (−96,7 → −72,7) tanpa pernah menyeberang nol.
Band 50–85 % memperbaiki per-trade (−$0,69/trade) tetapi hanya menyisakan 37 kandidat dan tetap negatif.
**RECLAIM entry — mode yang PDF anggap paling meyakinkan — hanya terpicu 3 kali dalam 15 hari.**

## 5. Sensitivitas ±20 % (bukan optimasi)

30 goyangan (15 parameter × dua arah), satu per kali. **Nol** yang menghasilkan `tanpaTerbaik > 0`.
Rentang total: **−$121,0 sampai −$41,4**. Yang paling menggerakkan:

| parameter | −20 % | +20 % |
|---|---:|---:|
| `umurJamMin` (24 j) | n 97, −110,4 | n 75, −77,6 |
| `skorMin` (8/12) | n 90, −101,5 | n 60 (ambang 10), −60,5 |
| `dipAtas` (1,15) | n 28, −41,4 | n 90, −109,7 |
| `liqMin` ($25k) | n 91, −99,1 | n 83, −83,9 |
| `runJelas`, `top10Maks`, `volKeringMaks`, `volKembaliMin`, `bufferSl` | tidak mengubah hasil sama sekali | idem |

Arah yang konsisten: **setiap pengetatan mengurangi kerugian tanpa pernah membalikkannya**, dan ekstrapolasinya
adalah "jangan berdagang", bukan "ada parameter yang benar".

## 6. Mengapa strategi ini rugi di data kami — mekanismenya

1. **Rasio risiko struktural PDF terbalik oleh biaya.** Invalidation PDF = lantai akumulasi. Dengan jendela
   basis 60 menit, lantai itu hanya 3–18 % di bawah harga entry base-dip, sementara biaya pulang-pergi Solana
   pada $8–$38 adalah **8–10 %** (`docs/riset/kurva-quote.md`). Artinya stop yang "ketat dan jelas" menurut PDF
   hampir seluruhnya dimakan biaya + slippage sebelum tesisnya sempat diuji: 42/89 keluar lewat lantai basis.
2. **TP1 jarang tercapai, TP2 lebih jarang lagi.** Resistance terdekat di atas entry sering sudah puluhan persen
   jauhnya (median prior run 23,9× → prior high sangat tinggi), jadi "take partial at TP1" praktis tidak pernah
   mengamankan modal: hanya 7/89 mencapai TP2.
3. **Reclaim nyaris tidak pernah terjadi.** 3 dari 98. Yang sebenarnya diperdagangkan adalah base-dip (95/98) —
   yaitu membeli dip dengan stop rapat, persis pola yang biaya kami hukum paling berat.
4. **Holder flat-to-up bukan tanda absorpsi yang cukup kuat.** E = 2 menjadi syarat base-dip, tapi `holder_count`
   di data kami bergerak lamban (interval ±60 dtk, banyak token stagnan) — indikator ini lolos terlalu mudah.
   PDF sendiri memperingatkan (hal. 3) untuk tidak mempercayai label smart-money; kami tidak punya penggantinya
   per menit, jadi dimensi E sebagian besar bertumpu pada holder saja.

## 7. Keterbatasan yang jujur

* **Price impact diabaikan** (sama seperti riset A–S) → hasil ini sudah optimistis.
* **`security_json` / `gmgn_json` tidak bercap waktu** (keadaan saat ekspor). Varian "safety hanya field tetap"
  (honeypot/pajak/mint/freeze saja) dilaporkan terpisah: −$98,8, tidak mengubah vonis.
* **`vol24h_usd` adalah agregat 24 jam bergulir**, bukan volume per menit → dimensi D (volume tape PDF) kasar.
* **Smart money per menit tidak ada** → komponen itu UNKNOWN dan tidak pernah menaikkan skor (perintah PDF hal. 7).
* **Bias bertahan hidup**: tabel `tokens` hanya memuat token yang pernah masuk semesta pantau kami; token yang
  mati sebelum 1 Sep tidak ada. Bias ini membuat hasil condong **lebih baik** dari kenyataan.
* **19/89 posisi `unresolved`** (jalur putus > 180 dtk saat posisi terbuka, eksposur $131,8). Skenario stres
  (sisa −100 %) memberi −$225,8. Keduanya negatif, jadi vonis tidak bergantung pada perlakuan gap.
* **15 hari bukan satu siklus pasar.** Second wave adalah tesis multi-hari; 15 hari memberi n yang cukup untuk
  menolak, tetapi tidak cukup untuk menyatakan "tidak akan pernah bekerja".
* `simSW` vs `lib-bt.simulasi`: 59/143 jalur cocok ke sen; sisanya berbeda **karena disengaja** (simSW menuntut
  konfirmasi 2 bacaan di bawah lantai, lib hanya 1 — pelajaran `hasil-r`).

## 8. Keputusan

1. **Varian paper SW dipasang dengan `sw.aktif = false`** (`src2/belajar/secondWave.ts`, job `second-wave` 60 dtk,
   config `sw`). `sw.pindai = true` → pipeline tetap dinilai tiap menit dan kartu `🌊 SECOND WAVE` dikirim ke
   `notifySinyal` dengan CA penuh + alasan sesuai PDF, **tanpa membuka posisi**. SW **tidak** ada di
   `pt.varianGerbang` → tidak bisa naik live otomatis.
2. **Yang harus direkam supaya bisa diuji ulang 7 hari lagi** (kelemahan data, bukan kelemahan vonis):
   * jalur harga **berhari-hari** untuk token bekas runner yang **keluar** dari semesta pantau alert —
     `sw.pindai` menjaga token kandidat tetap dinilai dan tercatat lewat `catatSinyal("second-wave:…")`;
   * **volume per interval pendek** (bukan `vol24h_usd`) agar dimensi D (dry-up → renewed demand) bisa diukur
     seperti yang PDF maksud;
   * **jumlah wallet pintar / pembeli dip berkualitas per menit** untuk dimensi E — saat ini UNKNOWN;
   * **holder_count dengan interval yang sama untuk seluruh kandidat** (sekarang 97,4 % tetapi tidak merata).
3. **Uji ulang**: jalankan `npx tsx src2/alat/bt-sw.ts` lagi pada ekspor berikutnya (≥ 22 Sep). Menyalakan
   `sw.aktif` hanya bila uji ulang itu `lolos` menurut `evaluasi()` **dan** mengalahkan acak-sesudah (p ≤ 0,05).
4. **Yang TIDAK dilakukan**: mencari parameter yang membuat SW positif. Sensitivitas sudah menunjukkan tidak ada
   arah yang menyeberang nol; mengejarnya akan menjadi pemilihan-atas-pemenang, bukan riset.
