ASTRA_REQUEST
Context:
Pemilik membuat grup Telegram khusus "scan" berisi bot pemindai Rick (RickBurpBot) dan TokenScan, dan memberi izin eksplisit agar kita memakainya:
kirim CA ke grup itu → bot membalas kartu data token. Pemilik meminta Astra diberi tahu. Bot API tidak bisa (bot Telegram tidak menerima pesan bot lain),
jadi jalurnya sesi akun pemilik (GramJS) yang selama ini hanya-baca. Ini pertama kalinya sesi itu MENGIRIM pesan.
Goal:
Memakai Rick/TokenScan sebagai sumber data tambahan untuk menutup celah data kita yang sudah terbukti bolong (holder_count beku 30 jam di kasus ALLINU,
bundle % pada launchpad non-GMGN, riwayat dev, dex paid/boost, sniper/fresh wallet, ATH), tanpa membuka risiko pada akun pemilik dan tanpa menjadikannya gerbang sebelum diukur.
Current approach (sedang dibangun pelaksana, default MATI sampai pemilik memberi judul grup persis):
- Pagar: kirim HANYA ke satu chat whitelist; isi pesan HANYA string CA (regex) atau perintah pindai terdokumentasi; ≤1/20 dtk, ≤150/hari, dedup CA 30 mnt;
  antrean prioritas (/cek pemilik > kandidat kartu > latar); satu klien sesi (tanpa koneksi kedua); semua kiriman/balasan dicatat (tabel scan_bot: teks mentah + json terurai + latensi + gagal).
- Parser toleran kedua bot; field tak terbaca = null (missing ≠ nol).
- Pemakaian: blok Scan di /cek dan 1–2 baris LABEL di kartu (ARC MIKRO, CEK CA, TESIS, WATCHLIST TS, KAWANAN); kolom scan_* di observasi_ledger. Bukan gerbang.
Results/data:
Belum ada (format balasan bot belum kita lihat; uji nyata lewat /scan <CA> setelah deploy).
Question:
1) Risiko yang kulewatkan saat sesi akun pemilik mulai mengirim pesan (pembatasan Telegram, flood-wait, pola yang tampak seperti userbot, kebocoran niat trading
   ke grup bila ada anggota lain)? Pagar tambahan apa yang kamu sarankan?
2) Data pihak ketiga dari bot pemindai: bagaimana memperlakukannya secara as-of (timestamp balasan = source_available_at), dan bagaimana mencegah bias
   "hanya token yang kita curigai yang dipindai" saat nanti dipakai untuk analisis (penyebut)? Perlukah sampel pindai acak pada kandidat yang ditolak?
3) Field mana dari Rick/TokenScan yang paling bernilai untuk keputusan entry/penolakan menurutmu, dan mana yang rawan menyesatkan (mis. skor bawaan bot, label "safe")?
4) Urutan pemakaian yang kamu sarankan: label dulu berapa lama, syarat naik jadi komponen skor, dan kondisi stop.
