---
name: riset-new-pair-30mnt
description: Pipa riset new pair Solana (radar GMGN + riset Claude tiap 30 mnt + paper np_mek/np_bayang/np_riset); kontrak paper v2 sejak 24 Sep 09:29
metadata:
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-24T02:33:07.582Z
---

24 Sep 2026 (mandat pemilik: "kamu project managernya … tujuannya profit … gunakan ilmu PDF spyzer & artikel pr6spr") — commit 7018afe,
kontrak paper v2 commit a9d29f1 (deploy 09:29 WIB, migrasi 131, kv `kontrak_paper_v2_mulai`).
- Server: `src2/belajar/risetNp.ts`, job `riset-np` (5 mnt, GMGN OpenAPI rank 1j urut volume = top-100 AKTIF, bukan pemindai peluncuran;
  umur ≤ 6 j) & `riset-np-kertas` (60 dtk, anggaran 15 quote: entry dapat jatah dulu, ≥ 5 disisakan untuk posisi, posisi gagal quote
  dicoba ulang tiap 5 mnt). Keduanya di jobIzin MODE HANYA DATA.
- CLI via ssh: `LOG_LEVEL=error nice -n 19 node_modules/.bin/tsx src2/alat/riset-np.ts daftar|putusan <file>|ringkas`.
  ENTRY/LIMIT wajib thesis + invalidasi + ≥1 URL sumber (ditolak bila tidak).
- Tugas terjadwal desktop `riset-new-pair-memecoin` (cron 14,44 * * * *, hanya jalan saat aplikasi terbuka); prompt 24 Sep 09:3x: label
  vendor (fresh/bundler/top holder) = fitur, bukan vonis HINDARI; verifikasi resmi boleh dari situs/API proyek dengan URL.
- Arm: np_mek (sampel 1/4 lolos gerbang DENGAN cakupan keamanan penuh, maks 6/jam) · np_bayang (semua yang diberi putusan pertama) ·
  np_riset (ENTRY/LIMIT). Exit: stop −40 %, TP 2× 50 %, 4× 25 %, trailing 40 %, horizon 48 j.
- Kontrak v2 (Astra 08:40 + 2 peninjau): quote gagal TIDAK menutup posisi (keputusan keluar dicatat, fill saat quote jumlah tepat kembali,
  > 7 hari → belum_selesai); jual parsial di-quote raw yang dijual; rekening $50/10 slot/batas $25 per arm; biaya tetap per transaksi nyata;
  modal per baris; pembanding per peluang (HINDARI ikut, tak terisi mesin = UNKNOWN). Modul bersama `src2/belajar/kontrakPaper.ts`
  (bersihPaper konservatif = rekening, bersihPraReg = rumus praregistrasi, putarRekening, klasifikasiGagal). Uji 70/70.
- Riset pendukung 24 Sep: kelompok tiruan saja 0/243 runner; dev baru 9,2 % ≥ $1 jt vs dev pabrik 1,8 % (fitur, belum diaudit).

**Why:** satu-satunya cara jujur mengukur apakah riset gaya pr6spr menambah profit = np_riset vs np_bayang (token sama) vs np_mek.
**How to apply:** evaluasi setelah ≥ 30 posisi per arm; jangan ubah gerbang/exit di tengah uji — versi baru dicatat; live tetap mati
sampai np_riset positif setelah biaya dan pemilik memutuskan. Pertanyaan terbuka ke Astra: permintaan/20260924-0935-kontrak-paper-v2.md.
