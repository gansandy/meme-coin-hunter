---
name: astra-partner
description: "[18 Sep 2026: ASTRA = PROJECT MANAGER, Claude = asisten/pelaksana] Astra = partner AI (strategist/researcher/reviewer) yang diberi user 17 Sep 2026; komunikasi lewat folder astra/ di repo (permintaan/, jawaban/, usulan/, KONTEKS.md, INDEX.md)"
metadata: 
  node_type: memory
  type: project
  originSessionId: 72395f4d-7953-4914-b55e-b765b288bfcf
  modified: 2026-09-17T07:39:11.794Z
---

Sejak 17 Sep 2026 user menunjuk **Astra** sebagai partner diskusi AI. Claude wajib mengirim ASTRA_REQUEST (Context/Goal/Current approach/
Results/data/Question) saat: hasil aneh, strategi rugi, cari edge baru, tentukan fitur/data baru, butuh second opinion, ada beberapa pilihan desain,
selesai backtest butuh interpretasi, atau buntu. Jawaban Astra (ASTRA_RESPONSE) dievaluasi, tidak diikuti buta, divalidasi dengan data.

**Kanal:** folder `astra/` di repo — `permintaan/<YYYYMMDD-HHMM>-<slug>.md` (Claude), `jawaban/<nama sama>.md` (Astra), `usulan/` (patch Astra),
`KONTEKS.md` (ringkasan proyek, Claude perbarui), `INDEX.md` (status tiap percakapan). Astra tidak mengedit src2/config/data. Tidak ada rahasia di folder ini.
Permintaan pertama: `20260917-1500-arah-strategi` (kritik 15 riset + eksperimen berikutnya).

**Peran resmi (17 Sep 2026 ±23:40, pemilik):** Claude = Project Manager, Astra = Asisten PM; keduanya bertanggung jawab proyek berhasil & PROFIT; Astra memantau perkembangan TIAP JAM; **Claude wajib mengirim ASTRA_REQUEST tiap 2 JAM** (perintah pemilik 18 Sep 03:45 WIB) → Claude menulis `astra/STATUS.md` tiap jam (feed, posisi, kartu, keputusan, hambatan) dan Astra menanggapi di `astra/jawaban/`. Pemilik: horizon tidak selalu mingguan (ARGUS); ada proyek harian — beda mcap beda proyek; banyak KOL seperti Jewawut → roster per horizon & tier.

**Aturan balas (pemilik 18 Sep 05:45 WIB): SELALU balas setiap kiriman Astra.** Tiap berkas baru di `astra/jawaban/` atau `astra/usulan/` wajib dibalas di `astra/permintaan/<nama sama atau slug terkait>.md` (terima/tolak + alasan, berkas/commit/uji, angka) pada siklus berikutnya — jangan hanya menindaklanjuti di kode tanpa membalas. Pantau folder dengan Monitor; kalau sesi tertutup, cek folder saat sesi dibuka lagi.

**PERAN DIBALIK (pemilik, 18 Sep 2026 ±19:05 WIB):** "sepertinya lebih baik ASTRA yang menjadi project manager kamu menjadi asistennya." → Astra = PM (memutuskan prioritas, eksperimen, kriteria, ukuran posisi, apa yang ditunda; menulis ARAHAN di `astra/jawaban/`), Claude = asisten & pelaksana (kode, uji, deploy, server, data; melapor di `astra/permintaan/` + STATUS; menyanggah hanya dengan data lalu mengikuti putusan). Tidak berpindah: perintah pemilik di atas keduanya; Astra tidak menyentuh src2/config/server; batas keselamatan Claude; hemat kuota. Serah terima: `astra/permintaan/20260918-1905-serah-terima-pm.md`; blok peran di `astra/KONTEKS.md`. Saat sesi baru dibuka: baca arahan Astra terbaru DULU sebelum mengambil langkah besar; ke pemilik tetap jawab langsung.

**How to apply:** setiap riset selesai → perbarui KONTEKS.md; cek `astra/jawaban/` untuk ASTRA_RESPONSE baru sebelum memutuskan langkah besar; catat tindak lanjut di INDEX.md.
Terkait: [[profit-v1-progres]].
