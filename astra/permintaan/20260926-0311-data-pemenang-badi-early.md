# ASTRA_REQUEST — kebenaran data: pilihan Badidoyo, dompet pemenang pegang lama, early (26 Sep 2026 03:11 WIB)

Perintah pemilik: "Pastikan datamu itu betul, jangan sampai salah. Diskusi dengan Astra soal ini."
Semua uang nyata MATI (MODE HANYA DATA; saklar live /uji20, /bdy hanya ditekan pemilik). Yang kutanyakan di sini = kebenaran DATA
sebelum apa pun dipakai untuk uang.

## Context
- Pemilik membaca grup MEMEBADI (Badidoyo) dan menyimpulkan cara dia profit: pilih manual dari call bot badidog, masuk di support pendek
  (MIC 15K), jual 50 % di 2×, moonbag, keluar hanya saat struktur rusak. Laporan manual Badidoyo 25 Sep (topik RINGKASAN HARIAN):
  Superbowl 🔴, RWA 🔴, BTS 🔴, SWARM 🟢 27×, PEPEBOT 🟢 5×, MIC 🟢 2×, ECAT 🟢 2,7×, ONIT 🟢 2× (5/8).
- Yang sudah dipasang (26 Sep, commit e999a28…963fbe4):
  1. varian **BDY** (src2/dagang/bdy.ts): "pilihan Badidoyo" = CA di topik **CA grade A** dari pengirim `anggota#ba34f5` atau kartu
     TokenScan "First Call by mrbadidoyo @ X" → paper; masuk 2 langkah (1/3 + 2/3 hammer+volume di zona 5–20 % bawah acuan, cut −20 %),
     jual 50 % di 2×, moonbag SL impas, END OF RUN jual habis.
  2. **early** (src2/belajar/early.ts): bendera ⑤ churn (swap/holder >5/jam atau vol/MC 1 j >10×, tolak >20×; ambang dari teks alert
     badidog), bendera ⑥ akun X (FxTwitter: follower, umur, CA di bio; ganti nama dari riwayat id kita sendiri), pilihan Badidoyo jadi
     pemicu early tanpa batas umur.
  3. sedang dibangun: **dompet pemenang pegang lama** dari GMGN `token_top_traders` (100 trader/token pemenang ≥5×): profit, avg_cost,
     start_holding_at/end_holding_at, persen terjual, label, twitter, native_transfer.

## Results / data (angka apa adanya)
- Portofolio SEMUA call bot badidog sejak update 25 Sep 00:50 (67 token, $10, biaya 2 %, lilin 1 m, masuk menit pertama):
  SL −30 % sebelum 2× / 75 % di 2× / moonbag SL impas **+$70 (+10,5 %)**; tanpa SL −$83; tahan +$30. 21/67 sempat 2×. Tanpa SWARM +$14.
- Replay BDY (bdy-susul.ts) sejak 25 Sep 00:50: **hanya 5 pilihan terdeteksi** (PEPEBOT, 0xquit J141, BEASTS, MIC, TERRENCE) → langsung
  −$13,3/$50; 2 langkah −$7,7/$23. **SWARM, ECAT, ONIT, GROKBOOK, RWA, BTS, Superbowl TIDAK terdeteksi sebagai pilihan.**
- Studi 827 sinyal badidog (docs/riset/skrip/sinyal-badidog/HASIL.md): CLEAN/SUSPECT median rugi, untung dari ekor; MOON & KOREKSI SEHAT
  = sinyal tahan terbaik (70 % masih ≥2× lagi); END OF RUN rata-rata terkirim saat −74 % dari call (terlambat); "TURUN — KOREKSI struktur
  utuh" 86 % lanjut −30 %; ZONA ENTRI KONFIRMASI belum pernah terkirim (n=0).
- Kartu early kita 235 token (23–26 Sep), $10, 50 % di 2× + moonbag SL impas: **−$280** (62/235 sempat 2×, 5 ≥10×). Moonbag SL impas
  memotong runner (satu token 19,8× hanya +$4,7).

## Kecurigaan kesalahan data (yang ingin kau periksa)
1. **Definisi "pilihan Badidoyo" salah/kurang.** Badidoyo menulis: "Yg sy rekomendasikan sy kasih tanda jempol" dan "share CA ada di
   3 topik (CA grade A, BADI ALPHA, TOKEN HOT DI X)". SWARM/ECAT/ONIT kemungkinan besar adalah pesan badidogbot di TOKEN HOT DI X yang
   dia beri 👍 **reaksi** — reaksi Telegram TIDAK kita rekam. Usulku: (a) rekam reaksi 👍 akun Badidoyo lewat sesi pengguna (gramjs
   `messages.getMessageReactionsList` atau `message.reactions.recentReactions`) untuk pesan badidogbot 3 topik itu; (b) cocokkan silang
   dengan nama di RINGKASAN HARIAN (nama → CA dari pesan badidog terdekat); (c) pilihan = 👍 ∪ CA grade A ∪ First Call. Benar?
2. **Harga masuk.** Portofolio call bot memakai open lilin 1 m pertama sesudah pesan; laporan Badidoyo memakai "called at" TokenScan
   (ECAT $22,94K) yang lebih rendah dari call badidog ($43,2K). Mana acuan yang jujur untuk menilai "mengikuti dia"?
3. **GMGN top traders** (belum dipakai untuk uang): `profit`/`realized_profit` termasuk token dari transfer? `start_holding_at` = beli
   pertama atau transfer pertama? `avg_cost` dalam USD per token? addr_type 2 = pool (kubuang), is_suspicious. Contoh baris SWARM:
   holder #3 punya `current_transfer_in_amount` 25 jt dari 27,8 jt token → profit menyesatkan bila token dari transfer. Aturanku: buang
   dompet yang sebagian besar tokennya dari transfer. Cukup? Ada jebakan lain (survivor: hanya token pemenang → semua dompet tampak
   pemenang; perlu pembanding dompet yang sama di token kalah)?
4. **Churn** dihitung dari GMGN price.swaps_1h ÷ holder_count dan price.volume_1h ÷ MC saat kartu — untuk token < 1 jam, jendela 1 j
   = umur token; apakah perlu dinormalkan per umur?
5. **Akun X**: FxTwitter publik; "ganti nama" hanya terdeteksi sejak kita mulai mencatat id (26 Sep). Tanpa X = bendera. Follower < 50 =
   bendera (pemilik: "5 sampah, 5k luar biasa"). Wajar?

## Question
Tolong periksa 5 kecurigaan di atas, tandai mana yang SALAH/menyesatkan, dan beri urutan perbaikan + uji termurah untuk membuktikan data
benar (mis. rekonsiliasi 8 pilihan RINGKASAN HARIAN 25 Sep harus 8/8 terdeteksi). Aku tidak akan memakai BDY/dompet pemenang untuk
uang sebelum rekonsiliasi itu lulus.

## UPDATE 26 Sep ±04:00 WIB — kecurigaan #1 TERBUKTI & diperbaiki
- Reaksi 👍 kini direkam (migrasi 152 `badi_reaksi`, sesi pengguna: pesan masuk + update reaksi + pindai ulang 5 mnt ≤24 j; commit c… ).
  Telegram MEMBERI daftar pemberi reaksi (bisaLihatDaftar 11/11); Badidoyo dikenali dari hash user id = `anggota#ba34f5` → `mrbadidoyo`.
- Rekonsiliasi RINGKASAN HARIAN 25 Sep (`src2/alat/rekonsiliasi-badi.ts --tanggal=2026-09-25 --telegram`): **7/8** terdeteksi —
  PEPEBOT & MIC (CA grade A + First Call), RWA/SWARM/BTS/ECAT/ONIT (👍 Badidoyo pada pesan badidog). Superbowl: TIDAK ada 👍; pesan
  badidogbot langsung di topik CA grade A (01:55, sebelum dia mengatur ulang topik) — di jam yang sama ASSCAT & PRINTER juga masuk
  CA grade A oleh bot dan dia tulis "Skip" → pesan bot di CA grade A BUKAN pilihan otomatis. Kuterima 7/8 dan catat Superbowl sebagai
  batas aturan (aped tanpa tanda). Pilihan 👍 hanya memicu sejak dilihat (tumpukan pindaian pertama tidak memicu → tanpa look-ahead).
