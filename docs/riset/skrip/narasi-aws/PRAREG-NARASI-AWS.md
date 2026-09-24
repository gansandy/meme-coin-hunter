# PRAREGISTRASI — NARASI JALAN × CALL AWSNUM (25 Sep 2026, dibekukan sebelum data maju)

Pemilik: "kalau ada narasi yang sedang berlangsung coba di-aped… kita bisa lebih early dari noid".
noid rata-rata memanggil ±16 mnt SESUDAH awsnum dengan harga median ±1,6× harga awsnum (sampai 5×).

## Aturan (kode: src2/belajar/narasiAws.ts, hook di ujiKertas.catatBarisUji)
Call awsnum (pesan "🎯") di-ape di harga call bila, dengan data SEBELUM pesan saja:
- E: nama atau simbol SAMA sudah keluar ≥1 token lain dalam 6 jam (call awsnum lain, radar katalis_token, alert beli KOL Solana), atau
- B: satu kata nama/simbol muncul di ≥3 token berbeda dalam 6 jam (tema, mis. "cat"), atau
- A: klaster katalis simbol sama terdeteksi ≤24 jam sebelum call.
Nama, simbol & MC dibaca dari teks pesan awsnum; tanpa saringan lain.

## Grup paper (tanpa SL, horizon 7 hari, harga akhir = hari ke-7)
| Grup | Syarat tambahan | Exit |
|---|---|---|
| aws_narasi_2x | — | jual semua 2× |
| aws_narasi20k_2x | MC call ≥ $20K | jual semua 2× |
| aws_narasi20k_tp30 | MC call ≥ $20K | jual semua 1,3× |
Pembanding: grup `awsnum` (semua call) yang sudah berjalan.

## Kriteria (dinilai saat grup ≥ 30 posisi tutup ATAU 2 Okt 2026, mana yang duluan)
Lulus bila, setelah biaya 3 %/posisi: rata-rata per posisi > 0, KEDUA paruh waktu > 0, tanpa 2 terbaik ≥ 0,
DAN lebih baik dari call awsnum tanpa narasi pada periode yang sama. Gagal = grup dimatikan, tidak diutak-atik.

## Backtest 24–25 Sep (bt-narasi-aws.cjs, 513 call, puncak & harga terakhir uji_kertas, median terpantau 13,6 jam)
| Himpunan | n | TP30 | 2× | 3× |
|---|---|---|---|---|
| semua call | 513 | −10,8 % | −16,7 % | −26,0 % |
| tanpa narasi | 399 | −11,3 % | −18,4 % | −27,1 % |
| narasi | 114 | −8,9 % | −10,8 % | −22,4 % |
| narasi + MC ≥ $20K | 45 | +1,3 % | +2,0 % (paruh −12,3/+15,7) | −18,6 % |
| nama sama ≥2 | 23 | −6,6 % | −6,7 % | +7,2 % (5×: +26 %, tanpa 2 terbaik −8 %) |
Kesimpulan jujur: narasi mengangkat ±10 poin dan MC ≥ $20K mengangkat ke sekitar impas — BELUM untung terbukti; data 1 hari.
