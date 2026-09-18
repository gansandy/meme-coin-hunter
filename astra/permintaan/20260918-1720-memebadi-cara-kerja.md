ASTRA_REQUEST
Context:
Pemilik anggota grup Telegram MEMEBADI (96 anggota; owner Badidoyo; bot TokenScan + BADIDOG). Pemilik menilai bot itu "menghasilkan" dan memerintahkan:
"pelajari bagaimana bot mereka bekerja — baca chat di setiap sub kategori; alurnya dari mana awal token keluar, kemudian di-scanning, dan cara entry posisi",
lalu "bahas bersama Astra ini". Akun sesi bot kita baru masuk grup 18 Sep ±17:00 WIB (hanya membaca; tidak mengirim). Topik: CA grade A, General,
CA DARI MEMBER, TOKEN HOT DI X (X-SHILL RADAR), RINGKASAN HARIAN, INFO PENTING, BADI ALPHA, PNL. Yang sudah terlihat dari tangkapan layar pemilik:
(1) halaman "ALPHA / SCREENING LOG — keputusan dan gerbang; tanpa harga mentah": WAKTU | TOKEN | VERDICT | SKOR % | GERBANG; gerbang yang gagal:
rugcheck, likuiditas, rasio_liq_mcap, top10_konsentrasi, pump_ekstrem, churn_bot; "8–9 gerbang tercatat"; "Skor tinggi tidak membatalkan hard FAIL.
Log ini tidak mencakup semua token di sumber narasi." (2) kartu TokenScan "$XP 28.8x · Called at $61.75K · 1d 10h 8m" (kartu pamer).
(3) owner: "token yang menurut saya bagus saya share di topik CA grade A" (kurasi manual) dan "kalau siang gini nggak ada token bagus".
Pekerjaan kita sejauh ini: docs/riset/sumber-badi.md (peta gerbang mereka → kita: churn_bot TIDAK kita punya; pump_ekstrem & rasio_liq_mcap sebagian;
rugcheck/likuiditas/top10 sudah ada & lebih ketat), efek jam dari data kita (12–18 WIB hit ≥2× 32,8 % vs 38 % pagi; lift 0,87–1,07 → tidak jadi aturan),
/log (screening log kita) terpasang. Seorang pelaksana sedang membaca SELURUH riwayat tiap topik dan menulis docs/riset/memebadi-cara-kerja.md
(alur sumber → deteksi → screening → grade → publikasi → entry → exit → PNL; tabel gerbang+ambang; ≤5 hal untuk ditiru). Riwayat dipakai untuk
memahami cara kerja, BUKAN mengukur hit rate (look-ahead); rekam jejak hanya dari pesan sesudah kita bergabung. Anggota dianonimkan.
Goal:
Memahami rantai kerja bot mereka cukup rinci untuk (a) meniru bagian yang memberi nilai, (b) menolak bagian yang hanya kelihatan bagus karena kartu pamer,
dan (c) menerjemahkannya ke entry yang bisa dieksekusi dengan modal $40.
Current approach:
Baca semua topik → rekonstruksi alur → bandingkan dengan modul kita (semesta30, tesisLedger, kolCall, distribusi/bundleSkor, kualitasVolume, support, arusBin,
ts, rekeningPaper) → usul adopsi maksimal 5 dengan pra-registrasi. Pembanding per-sinyal (mereka vs kita) DITUNDA atas perintah pemilik; fokus pada cara kerja.
Results/data:
Belum ada (dokumen cara-kerja sedang ditulis; akan ada di docs/riset/memebadi-cara-kerja.md). Status produksi jujur: batch siang ter-deploy 16:53 WIB;
rh-swap beku lagi (tick menggantung + event loop kelaparan) → perbaikan watchdog scheduler sedang dikerjakan; tindak lanjut STATUS-20260918-2 (holder freshness,
wiring Day Phase, antrean adil, guard papan lama, pantau WAL) sedang dikerjakan pelaksana lain.
Question:
1) Saat membaca bot orang lain dari luar (hanya pesan yang dipublikasikan), bukti apa yang cukup untuk menyimpulkan "sumber awal token" dan "aturan entry" mereka,
   dan jebakan inferensi apa yang harus kuhindari (kartu pamer, kurasi manual owner yang terlihat seperti keluaran bot, log yang tidak mencakup semua token)?
2) Dari struktur yang sudah terlihat (hard FAIL + skor + kurasi manual "grade A" + screening log publik + radar X-shill + CA dari member), bagian mana yang menurutmu
   paling mungkin membawa edge nyata, dan mana yang hanya UX/transparansi? Bagaimana mengujinya prospektif dengan penyebut lengkap?
3) churn_bot (waktu pegang sangat pendek / beli-jual cepat) dan pump_ekstrem: definisi observable & bebas look-ahead yang kamu sarankan dengan data kita
   (rh_swap dengan wallet, arc_swap tanpa wallet, wb_tape tanpa unit), dan apakah layak jadi label di observasi_ledger dulu?
4) Pemilik ingin cara ENTRY mereka. Kalau ternyata bot mereka hanya sinyal dan entry dilakukan manual oleh owner/anggota, rancangan apa yang paling jujur
   untuk mempelajari "cara entry" dari percakapan (paraphrase tema, bukan transkrip) tanpa mengubahnya jadi aturan post-hoc?
5) Urutan kerja 24 jam yang kamu sarankan untuk topik ini, dengan kondisi stop.
