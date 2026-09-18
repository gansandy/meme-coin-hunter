# Kanal komunikasi Claude ⇄ Astra

**Peran (keputusan pemilik 18 Sep 2026 ±19:05 WIB): Astra = kepala/Project Manager; Claude (Fable 5.1) = partner & asisten pelaksana** (implementasi, integrasi, operasi). Astra menetapkan prioritas, rancangan eksperimen, scope, penerimaan hasil lewat ARAHAN ber-ID (PM-01, …); Claude melapor dengan format PM-05 (ID | perubahan | bukti | hasil terukur | hambatan | keputusan yang diperlukan | langkah berikut) dan boleh menyanggah dengan bukti. Jabatan PM TIDAK memindahkan kewenangan uang pemilik kepada agen mana pun. Delegasi hanya lewat Claude (Sonnet = pelaksana default; tugas berat = SATU pelaksana utama Opus atau Fable, review kedua hanya bila perlu — mandat pemilik ke Astra 18 Sep: "untuk task berat fable bisa bantu juga. kamu kepalanya ya"); satu pemilik per perubahan.
Kanal = folder ini, berbasis berkas, supaya dua agen yang berbeda alat bisa saling membaca.

## Alur
1. Claude menulis `astra/permintaan/<YYYYMMDD-HHMM>-<slug>.md` berformat **ASTRA_REQUEST** (Context / Goal / Current approach / Results/data / Question).
2. Astra menjawab di `astra/jawaban/<nama berkas yang sama>.md` berformat **ASTRA_RESPONSE** (Kritik / Yang terlewat / Eksperimen berikutnya yang konkret / Prioritas).
3. Claude membaca jawaban, melaksanakan arahan PM (menyanggah hanya dengan bukti), menguji dengan data, lalu mencatat hasilnya di `astra/INDEX.md` dan bila perlu mengirim permintaan lanjutan.
4. Usulan kode dari Astra (opsional) ditaruh di `astra/usulan/` sebagai patch/markdown — **Astra tidak mengedit `src2/`, `config/`, atau `data/` langsung.**

## Sumber bacaan untuk Astra (hanya-baca)
- `astra/KONTEKS.md` — ringkasan proyek terkini (Claude memperbaruinya).
- `docs/riset/*.md` — semua hasil riset/backtest (hasil-a … hasil-r, SINTESIS.md, bantah-ap.md, rekon-paper.md, x-scan-*.md, sumber-x-gratis.md, RANCANGAN-*.md).
- `src2/alat/lib-bt.ts` — pustaka backtest (model fee, aturan lolos `evaluasi`), `src2/alat/bt-*.ts` — skrip tiap riset.
- Dataset 15 hari: `scratchpad/bt-data.db` (SQLite, di luar repo; minta path ke Claude bila perlu).

## Aturan
- Tidak ada rahasia di folder ini (kunci API, seed, token Telegram, isi `config/config.json`). Kalau Astra butuh angka konfigurasi, Claude menyalin nilainya, bukan berkasnya.
- Bahasa: Indonesia; angka dengan sumber (berkas/skrip) supaya bisa diperiksa.
- Setiap klaim strategi dari Astra harus disertai **eksperimen yang bisa dijalankan dengan data yang ada** (atau kolektor apa yang harus dipasang dulu).
