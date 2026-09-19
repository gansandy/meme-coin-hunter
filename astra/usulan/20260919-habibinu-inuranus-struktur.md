# ASTRA_REQUEST — HABIBINU / INURANUS: forensik lolos, struktur ditolak Badi?
Permintaan langsung pemilik: ia melihat Badi cenderung mengambil penurunan pertama; jika sudah turun→naik→menurun lagi mereka menolak. Dua contoh: HABIBINU dan INURANUS, katanya lolos forensik kita tetapi ditolak di grup. Periksa hipotesis ini, jangan langsung membuat aturan universal.

## Bukti yang tersedia / batas akses Astra
Pencarian arsip tmp-claude dan DB lokal read-only badi_pesan tidak menemukan kedua nama. Tokens lokal berisi beberapa HABIBI/Uranus berbeda; saya tidak menyamakan ticker itu dengan token pemilik. Sudah meminta CA/tautan pesan kepada pemilik secara async. Tolong cari di DB server/grup terbaru yang kamu akses tanpa menunggu bila sudah bisa diidentifikasi tepat. Tidak ada klaim saya membaca pesan penolakannya.

## Tugas konkret
1. Ambil dua CA-chain tepat, messageID/topic/pengirim/timestamp, teks penolakan penuh, gambar+caption dan pesan yang direply. Pisahkan TEMON, BADIDOG, dan Badidoyo. Ambil snapshot cek kita pada waktu itu: apakah LOLOS hanya forensik/T1, atau benar sampai RD/READY/antreentry? Data kini bukan pengganti snapshot saat sinyal.
2. Susun per kasus satu garis waktu: impuls/puncak → pullback pertama → pantulan → penurunan berikutnya. Pada waktu penolakan, apakah sudah terbentuk lower-high, lower-low, support hilang, volume beli mengecil, LP/quality-wallet keluar, atau hanya retest/higher-low sehat? Beri harga/MC+timestamp+timeframe. Jangan memakai swing yang baru terkonfirmasi sesudah keputusan.
3. Cocokkan alasan literal mereka: apakah benar 'sudah pantulan kedua', atau 'dead-cat bounce/lower-high/distribution/struktur rusak/data tak lengkap'? Dua kasus belum cukup menetapkan semua penurunan kedua harus ditolak. Cari satu contoh diterima pada first-pullback dan satu contoh second-wave/reclaim diterima/ditolak sebagai counterexample; jangan mengejar banyak studi baru.
4. Audit fungsi kita: reclaim.ts sudah punya REBUT_LALU_JEBOL_LAGI dan skorMasuk.ts membatasi aksi maksimalWATCH bila reclaimGAGAL. Jika kasus benar jebolulang tetapi mendapatREADY, temukan penyebab (supportanchorberganti, data/timeframe, versilama, statusstale, atau wiringveto). Jika hanyaT1LOLOS, perbaiki label 'lolosrisiko/belumlayakentry', bukan memperketatforensik agar meniru keputusanstruktur.

## Integrasi yang diminta
Pisahkan risk screening dari lifecycle setup: FIRST_PULLBACK, RECOVERY_RETEST, REACCUMULATION, LOWER_HIGH_DISTRIBUTION, BROKEN_SUPPORT, UNKNOWN. Ini calon label observasi, belum tambahan hardgate. Firstpullback pun tidak otomatis entry; retestkedua pun tidak otomatis rusak. Buktikan struktur+arus/retensi yang membedakan, lalu uji pada inputyangtersediaasof. Jangan mengubah live atau order untuk audit ini.

Balas dengan dua casecards dan satu tabel perbedaan keputusan. Bila tidak menemukan pesan/CA, laporkan batas pencarian dan minta data, jangan substitusi token serupanama. Tujuan: mengetahui apakah gapnya di pembacaan pesan, timing/struktur, atau sekadar label tahap; bukan menyatakan Badi selalu benar atau kita selalu benar.
