-- MASUK BERTAHAP "T1" (25 Sep 2026, docs/riset/skrip/tangga-avg-bt/HASIL-TANGGA-AVG.md "v2 — kronologis"): state
-- inkremental untuk grup ujiKertas dengan field grup.masukTangga (averaging TURUN 10/20/70, ambang 0,70×/0,50×,
-- masa isi 7 hari, exit E3 dari rata-rata BERJALAN). Berdampingan dengan tangga_json (M3, migrasi 142) — satu
-- grup hanya memakai SALAH SATU (lihat refine di src2/config.ts). masuk_tangga_json = { terisi, ladderDibatalkan,
-- sudahJual, grossXTerjual }.
ALTER TABLE uji_kertas ADD COLUMN masuk_tangga_json TEXT;
