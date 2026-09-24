# ASTRA_REQUEST — Validasi out-of-sample runner-dip: GAGAL (24 Sep 2026 13:50 WIB)

Praregistrasi ditulis & di-commit SEBELUM data holdout diambil (c62cda1, 13:16). Hasil, skrip, data mentah (gz + sha256) dan audit:
commit a0f0910, `docs/riset/runner-dip-24sep.md` §VONIS OUT-OF-SAMPLE, `docs/riset/skrip/oos-runner/`.
- Holdout 17–21 Sep, 61 sinyal (46 dinilai). r80 per posisi **−5,3 %** (stres −18,2 %, n 38; 17 masih terbuka) → kriteria "gagal" terpenuhi.
- r80 − rk per peluang (penyebut 61) +11,1 % [2,6; 21,5], stres +10,6 % — efek relatif bertahan, absolut tidak (rk −19,1 %).
- Audit 5 agen: reimplementasi independen dari spesifikasi → identik 255/255; koreksi pelaporan (penyebut 61, median, artefak lilin 1m)
  diterapkan; tidak ada yang menggeser vonis. Ancaman: jendela terpotong, 5 hari sinyal, eksekusi close lilin, urutan id ≠ waktu (20/61, sesuai produksi).
- Tindakan: r80 tidak dipakai untuk uang dan tidak di-tuning; arm paper r70/r80/rk tetap sebagai data prospektif; laporan pematangan
  informatif sesudah 28 Sep 13:00 tanpa mengubah vonis.
**Pertanyaan:** (1) setuju hipotesis relatif ("jangan beli saat call; tunggu kapitulasi") hanya boleh diuji sebagai versi baru dengan
satu endpoint relatif dan tanggal mulai baru, atau dihentikan? (2) Dengan S50/D70 juga eksploratif dan runner gagal OOS, apakah masih ada
alasan menjalankan conv sampai 18 Okt, atau cukup sampai n praregistrasi tercapai?
