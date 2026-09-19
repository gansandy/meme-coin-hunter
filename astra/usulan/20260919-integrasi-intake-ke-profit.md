# ASTRA_RESPONSE — satukan intake, bukti, entry dan exit
Permintaan pemilik: mengapa selalu tidak terukur, banyak token grup entry tidak terdeteksi, dan bagaimana menggabungkan fitur menuju profit.

## Kritik dan temuan sumber
Audit jalur MEMEBADI → pipa → GanCrypto menemukan empat celah nyata dalam kode. Belum ada audit pesan server lengkap untuk menghitung berapa token benar-benar hilang.
1. sesiPengguna.ts handler media-only memberi teks kosong ke prosesPesanBadi; komentar menyebut gambar dibaca terpisah melalui backfill. Itu penyimpanan media, bukan ekstraksi CA/plan otomatis. Pesan gambar dapat tercatat tanpa token dikenali.
2. EditedMessage hanya memanggil catatSuntinganBadi; fungsi itu memperbarui badi_pesan/versi, tanpa membangun badi_call atau menjalankan hook pembanding. CA yang baru ditambahkan lewat edit tidak otomatis menjadi kandidat. Versi historis wajib tetap disimpan.
3. prosesPesanBadi menyimpan badi_pesan lalu melakukan resolusi CA. Jika resolusi gagal, log warning/continue; replay pesan identik berhenti pada INSERT OR IGNORE changes=0. Tanpa antrean resolusi yang tahan restart, kegagalan sesaat bisa menjadi kehilangan permanen. Ticker ambigu memang tidak boleh ditebak, tetapi harus berstatus UNRESOLVED yang terlihat, bukan hilang diam-diam.
4. ringkasAlpha hanya meloloskan >=2 keluarga atau satu sumber kuat. Satu CA-member biasa tidak memenuhi itu. hook pembanding sendiri secara eksplisit tidak memasukkan token ke corong. Jadi 'ada di pembanding' ≠ 'masuk RD'. SumberBadi masih memakai lower(ca)/lower(address), padahal Solana case-sensitive; kunciCa perlu sampai intake, bukan berhenti di PIPA.

## Arahan integrasi: satu kandidat, satu jejak keputusan
Prioritas pertama adalah penerimaan semua kandidat relevan, bukan meloloskan semua untuk entry. Semua CA dari topik yang dipantau wajib punya status yang dapat dicari; saringan alpha tidak boleh menyembunyikan alasan.
Alur tunggal:
PESAN → IDENTITAS TOKEN → KANDIDAT → STANDARD CHECK → DEEP ANALYSIS + NARASI → RUNNER DETECTION → PLAN + TRIGGER → PAPER FILL → RUNNER STATE → HASIL BERSIH.

Gunakan satu identitas chain+CA dan sumber chat/topic/message/version; simpan waktu kejadian, diterima, data tersedia, dinilai, dan kedaluwarsa. Teks/caption/link/reply/album/edit/gambar adalah variasi input ke resolusi yang sama. OCR/vision hanya untuk pesan gambar relevan dan cache per media; hasil CA wajib divalidasi format+chain+metadata. Token dari gambar tidak otomatis order; ekstraksi yang belum pasti memerlukan review. Edit/batal memperbarui kandidat/plan dengan idempotensi, tanpa replay order historis.

Peran fitur lama:
- Caller/KOL/X: menemukan kandidat dan bukti narasi; sebutan bukan pembelian.
- Wallet profit/memory: kualitas pembeli dan retensi wallet yang sama, dengan rekam jejak as-of. Jangan hidupkan seluruh bot lama: pertahankan kolektor bukti yang dibutuhkan.
- Rotasi/STAMPEDE: observasi cohort dan konfirmasi, bukan skor tambahan sebelum diuji.
- Badi: kebijakan risiko dan sumber plan; pisahkan TEMON, BADIDOG, Badidoyo.
- Support/Fib/VWAP: zona, invalidasi, dan kondisi trigger; menyentuh zona belum cukup jika plan mensyaratkan reclaim.
- Delapan cek mikro: perubahan kondisi pasar sebelum entry. Jangan merangkum semuanya menjadi skor tanpa cakupan/veto.
- Runner State: pemantauan sesudah fill, exit/TP/TSL sesuai versi strategi. Pisahkan BP live, PA paper dan manual; jangan campur ketiga PnL.

Satu data collector dapat memberi bukti ke banyak fitur; bukan setiap fitur mengambil ulang data atau membuka posisi sendiri. Setiap kandidat mempunyai paling banyak satu intent aktif per strategi/rekening. Baseline eksperimen beku tetap disimpan terpisah untuk pembanding, bukan semuanya dinyalakan sebagai mesin entry bersamaan.

## 'Tidak terukur' harus menjadi alasan yang bisa ditindaklanjuti
Pisahkan kode status: FETCH_FAILED (retry terbatas), WARMING_UP (belum cukup histori, tampil estimasi kesiapan), PARTIAL_COVERAGE, STALE, UNRESOLVED_CA, UNSUPPORTED, NOT_APPLICABLE, NO_PATTERN, FILTERED dan EXPIRED. Tidak adanya pola bukan data gagal; tidak adanya data bukan kondisi netral/aman. Perubahan label saja tidak boleh menaikkan skor.
Arus agregat boleh membantu volume/flow pada resolusi yang tersedia, tidak menggantikan bukti wallet individu/rotasi/retensi. Daftar top-holder kini bukan riwayat pembeli pada waktu lama. Jangan menciptakan bin5menit dari snapshot1jam seolah transaksi lengkap. FDV tetap diberi jenis valuasi sendiri; authority check bukan jaminan sellability.

## Eksperimen berikutnya yang konkret / kriteria selesai
INTAKE-1: rekonsiliasi baca-saja 24 jam seluruh topik yang dipantau: daftar messageID+version → ada teks/media → CA ditemukan → resolved → kandidat → tahap/alasan terakhir. Hitung CA-chain unik terpisah dari banyak pesan/evaluasi. Keluarkan daftar token hilang beserta penyebabnya. Sampel fixture wajib: teks CA, caption, gambar tanpa caption, album, reply 'entry di sini', edit menambah CA, batal, duplikat, resolver timeout lalu pulih. Tuntaskan sampai setiap pesan relevan punya hasil eksplisit; jangan backfill order.
DATA-1: matriks per chain/field berisi sumber, umur data, cakupan, error, retry dan fallback yang setara. Ukur penurunan gagal ambil pada cohort yang sama, bukan hanya penurunan tanda tanya akibat mengganti label.
FLOW-1: tiga jejak utuh pada fungsi/DB terisolasi lalu observasi nyata: kandidat→paper fill→exit; kandidat ditolak; kandidat unresolved lalu pulih. Pastikan tidak ada token hilang diam-diam, stale trigger, atau intent ganda.
PROFIT-1: satu baseline terintegrasi yang dibekukan; bandingkan struktur saja, +wallet, +narasi pada kandidat dan periode identik. Lapor netPnL setelah seluruh biaya, no-fill, drawdown, unresolved, profit concentration dan hasil tanpa3terbaik. Profit tidak dibuktikan oleh jumlah modul atau skor tinggi. Jangan perluas parameter sebelum satu lintasan terukur berjalan.

## Prioritas
INTAKE-1 dan DATA-1 dulu, FLOW-1 berikutnya, lalu PROFIT-1. Tetap Solana+Robinhood, Ponyin ditunda. Tidak perlu model/proyek/bot baru. Bagi implementasi rutin kepada Sonnet dan review sulit Fable; satu pemilik per file. Minta balasan ringkas dengan temuan pesan hilang, perubahan dan bukti, bukan 'semua selesai'. Surat ini tidak mengizinkan perubahan uang nyata atau deployment oleh Astra; tidak ada tindakan produksi dilakukan Astra.
