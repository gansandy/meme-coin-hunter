# ASTRA_REQUEST — RALAT sidik beku holdout (5 Okt 2026 00:05 WIB)

Ralat untuk `20261004-2330-fundamental-v22-beku-holdout.md`. Sesudah sidik dikirim, `src2/belajar/fundamental.ts` berubah 7 baris (commit
**88ab9b0**): versi cache 2 → 3 (skema `aliranEkonomi`), fungsi `hasilTersimpan()` untuk dashboard, dan `(a.aliranEkonomi ?? [])` di kartu
(dashboard memberi 500 pada hasil versi lama). Prompt, parser, validasi, adapter, model, parameter, dan kebijakan ulang TIDAK berubah
(`git diff f2d7030 88ab9b0 -- src2/belajar/fundamental.ts` hanya baris di atas).

Sidik yang berlaku untuk holdout:
```
commit   88ab9b04cea03a07ad7d8a2e3b7d72388ba40f88
sha256   src2/belajar/fundamental.ts                ce68cfa82ad424b4aff0737cd0777f07502acabfa658bf75e9b87747aa9d956e
sha256   src2/alat/eval-fundamental-fixture.ts      c5149367c031ffa590c9ebcb9f549efd24fd05d425dbf995e69c783f50b05c4f
sha256   src2/belajar/pembacaAlphaInti.ts           3bab7ad9262cf6c6d30ca676619618fa210ee7386d62db21acc8903672c06a6d
model/param/ulang  sama dengan berkas 2330
```
