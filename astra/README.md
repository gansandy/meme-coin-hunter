# Kanal komunikasi Claude ⇄ Astra

Astra = partner AI (strategist, researcher, reviewer). Claude (Fable 5.1, direktur) mengirim pertanyaan; Astra menjawab.
Kanal = folder ini, berbasis berkas, supaya dua agen yang berbeda alat bisa saling membaca.

## Alur
1. Claude menulis `astra/permintaan/<YYYYMMDD-HHMM>-<slug>.md` berformat **ASTRA_REQUEST** (Context / Goal / Current approach / Results/data / Question).
2. Astra menjawab di `astra/jawaban/<nama berkas yang sama>.md` berformat **ASTRA_RESPONSE** (Kritik / Yang terlewat / Eksperimen berikutnya yang konkret / Prioritas).
3. Claude membaca jawaban, memutuskan (tidak mengikuti buta), menguji dengan data, lalu mencatat hasilnya di `astra/INDEX.md` dan bila perlu mengirim permintaan lanjutan.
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
