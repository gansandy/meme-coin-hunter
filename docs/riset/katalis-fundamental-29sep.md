# Katalis: siapa penulis tweetnya (29 Sep 2026)

Perintah boss: "kejar cara fundamental dulu". Pertanyaan: dari pemimpin klaster katalis yang dibeli otomatis (np_katalis),
apa yang membedakan pemenang dari yang gagal bila dilihat secara fundamental (siapa yang memicu, apa yang dikatakan), bukan angka on-chain?

## Data
- 261 posisi np_katalis `tutup` (24–29 Sep), $5 per posisi, quote Jupiter nyata, exit PDF bab 9 (stop −40 %, 50 % di 2×, 25 % di 4×, trailing 40 %).
- Total +$1.476, tetapi **tanpa satu posisi −$500** (−38 %/posisi). Menang 26/261, median 0,40×. Satu posisi KARDASHEV (@beffjezos, masuk MC ±$9K
  26 Sep 14:20, keluar bertahap sampai 16:25 di MC ±$1,5 jt) = $1.982.
- Tautan X token (`katalis_token.twitter`, URL status) → api.fxtwitter.com (publik, tanpa login): follower penulis, jenis akun, waktu tweet, view.
  217 dari 253 tweet terbaca.

## Hasil (posisi tutup, tweet segar < 6 jam saat masuk)

| Penulis tweet | n | puncak ≥2× | puncak ≥3× | tanpa pemenang terbesar |
|---|---|---|---|---|
| < 1K follower | 71 | 4 % | 0 % | −62 %/pos |
| 1K–10K | 41 | 15 % | 7 % | −33 %/pos |
| 10K–100K | 15 | 0 % | 0 % | −62 %/pos |
| **100K–1 jt** | 23 | **30 %** | **22 %** | **±0 %/pos** |
| ≥ 1 jt | 34 | 12 % | 6 % | −51 %/pos |

- Tweet lama (> 1 hari, mis. akun Pumpfun/litecoin/grass lama): 0/10 bernilai.
- Penulis ≥ 100K dengan MC pemimpin ≥ $30K saat terdeteksi: median 0,21×.
- Bacaan: pemenang = **persona menengah yang menamai hal baru** (beffjezos "It's going to be called Kardashev Research", zooko "p(doom)",
  cremieux "Cream", ericbolling bertanya soal fee = penulis terlibat). Yang kalah: berita akun media raksasa (DailyMail, Forbes, nypost,
  PEOPLEPets), balasan Elon (terlalu banyak tiruan), akun organisasi/launchpad, dan tweet lama.

## Praregistrasi F1 (dipasang 29 Sep, arm paper `np_katalis_f1`)
Masuk bersama np_katalis (tick yang sama, quote sendiri) HANYA bila:
1. penulis tweet sumber pemimpin 100K ≤ follower < 1 jt,
2. jenis akun bukan organization/business/government,
3. tweet ≤ 1 jam sebelum klaster pertama terlihat,
4. MC pemimpin < $30K (tak diketahui = tidak menolak).
Exit sama dengan np_katalis. Tidak diblok rekening (setiap peluang terukur).

**Ini in-sample (n 23, satu jackpot).** Retro kasar tanpa KARDASHEV ±+17 %/posisi pada 12 posisi — terlalu kecil untuk bukti.
Uji maju: nilai sesudah **≥ 30 posisi F1 tutup**; lulus bila (a) total tanpa pemenang terbesar ≥ 0 dan (b) lebih baik dari np_katalis
pada periode sama. Gagal → F1 dibuang, jangan disetel ulang pada data yang sama.

## Yang juga dipasang
- Kartu ⚡ KATALIS menampilkan baris ✍️ penulis tweet (handle, follower, jenis akun, umur tweet, kutipan) + status F1 — bahan riset boss.
- Tabel `tweet_penulis` (cache per tweet), kolom `katalis_klaster.f1_status/f1_alasan` (migrasi 160).
- Skrip analisis: `docs/riset/skrip/katalis-fundamental/`.
